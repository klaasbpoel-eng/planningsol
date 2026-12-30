import type { DataColumn, DataRow } from "@/lib/dataTable";
import { formatColumnValue, formatDateOnlyValue, parseListValue } from "@/lib/dataTable";

export type RamsesColumnGroup = "product" | "afgeboekt" | "retour" | "neutral";

const CODE_OR_TEXT_COLUMN_RE =
  /debiteur|afgeboekt|retour|nrdn|barcode|serial|serienummer|order|zending|syncid|code/i;

export const normalizeColumnToken = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, "");

export function getRamsesColumnGroup(col: Pick<DataColumn, "key" | "label">): RamsesColumnGroup {
  const key = normalizeColumnToken(col.key);
  const label = normalizeColumnToken(col.label);
  const tokens = [key, label];

  if (
    tokens.some(
      (t) =>
        t === "retourvia" ||
        t === "othernrdnnum" ||
        t === "debiteurnummer2" ||
        t === "klant2" ||
        t.includes("retour") ||
        t.startsWith("other"),
    )
  ) {
    return "retour";
  }
  if (
    tokens.some(
      (t) =>
        t === "afgeboektop" ||
        t === "nrdnnum" ||
        t === "debiteurnummer" ||
        t === "klant" ||
        t.startsWith("afgeboekt"),
    )
  ) {
    return "afgeboekt";
  }
  if (
    tokens.some(
      (t) =>
        t === "typecilinder" ||
        t === "type" ||
        t === "capaciteit" ||
        t === "gassoort" ||
        t === "product",
    )
  ) {
    return "product";
  }
  return "neutral";
}

interface GroupPalette {
  headerFill: string;
  headerBottom: string;
  cellFillEven: string;
  cellFillOdd: string;
  accentFill: string;
  accentText: string;
}

const EXCEL_GROUP_PALETTE: Record<RamsesColumnGroup, GroupPalette> = {
  product: {
    headerFill: "FF004B86", // SOL-blauw
    headerBottom: "FF00335C",
    cellFillEven: "FFFFFFFF",
    cellFillOdd: "FFF8FAFC",
    accentFill: "FFE2E8F0", // Capaciteit badge
    accentText: "FF1E293B",
  },
  afgeboekt: {
    headerFill: "FFD95B26", // SOL-koraal/oranje
    headerBottom: "FFB44618",
    cellFillEven: "FFFFFAF5",
    cellFillOdd: "FFFFF3E6",
    accentFill: "FFFFEDD5", // Afgeboekt op badge
    accentText: "FF9A3412",
  },
  retour: {
    headerFill: "FF0F766E", // Teal
    headerBottom: "FF115E59",
    cellFillEven: "FFF5FDFB",
    cellFillOdd: "FFE9FBF6",
    accentFill: "FFCCFBF1", // Retour via badge
    accentText: "FF115E59",
  },
  neutral: {
    headerFill: "FF475569", // Neutraal leigrijs
    headerBottom: "FF334155",
    cellFillEven: "FFFFFFFF",
    cellFillOdd: "FFF8FAFC",
    accentFill: "FFF1F5F9",
    accentText: "FF0F172A",
  },
};

function isAccentBadgeColumn(col: Pick<DataColumn, "key" | "label">): boolean {
  const key = normalizeColumnToken(col.key);
  const label = normalizeColumnToken(col.label);
  return (
    key === "capaciteit" ||
    label === "capaciteit" ||
    key === "afgeboektop" ||
    key === "nrdnnum" ||
    label.startsWith("afgeboekt") ||
    key === "retourvia" ||
    key === "othernrdnnum" ||
    label.startsWith("retour")
  );
}

/**
 * Converteert een celwaarde uit RamsesCorrecties naar een schone Excel-waarde.
 * Debiteur-, zending- en ordernummers blijven tekst zodat Excel geen voorloopnullen stript.
 */
export function toExcelCellValue(col: DataColumn, raw: unknown): string | number {
  if (raw === null || raw === undefined || raw === "") return "";

  const list = parseListValue(raw);
  if (list) {
    return list.filter(Boolean).join("; ");
  }

  if (col.kind === "date") {
    const formatted = formatDateOnlyValue(raw, col.kind);
    return formatted === "—" ? "" : formatted;
  }

  if (typeof raw === "number" && Number.isFinite(raw)) {
    const isCodeCol =
      CODE_OR_TEXT_COLUMN_RE.test(col.key) || CODE_OR_TEXT_COLUMN_RE.test(col.label);
    return isCodeCol ? String(raw) : raw;
  }

  if (col.kind === "number") {
    const str = String(raw).trim();
    const isCodeCol =
      CODE_OR_TEXT_COLUMN_RE.test(col.key) || CODE_OR_TEXT_COLUMN_RE.test(col.label);
    if (!isCodeCol && !/^0\d+/.test(str)) {
      const normalized = str.replace(",", ".");
      const num = Number(normalized);
      if (str !== "" && Number.isFinite(num)) return num;
    }
    return str;
  }

  if (typeof raw === "object") {
    return JSON.stringify(raw);
  }

  const formatted = formatColumnValue(col, raw);
  return formatted === "—" ? "" : formatted;
}

export async function buildRamsesCorrectionsWorkbookBuffer(
  columns: DataColumn[],
  rows: DataRow[],
): Promise<ArrayBuffer> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SOL Planner";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Ramses-correcties", {
    views: [{ state: "frozen", ySplit: 1 }],
  });

  const colGroups = columns.map((c) => getRamsesColumnGroup(c));
  const colAccents = columns.map((c) => isAccentBadgeColumn(c));
  const colBoundaries = columns.map((_c, idx) => idx > 0 && colGroups[idx] !== colGroups[idx - 1]);

  // Koprij met groepskleuren (Cilinder & capaciteit = SOL-blauw, Afgeboekt op = oranje, Retour via = teal)
  const headerValues = columns.map((c) => c.label);
  const headerRow = sheet.addRow(headerValues);
  headerRow.height = 25;
  headerRow.eachCell((cell, colNumber) => {
    const idx = colNumber - 1;
    const palette = EXCEL_GROUP_PALETTE[colGroups[idx] ?? "neutral"];
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: palette.headerFill } };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: false };
    cell.border = {
      bottom: { style: "medium", color: { argb: palette.headerBottom } },
      ...(colBoundaries[idx] ? { left: { style: "medium", color: { argb: "FFFFFFFF" } } } : {}),
    };
  });

  const maxLengths = columns.map((c) => Math.max(c.label.length, 10));

  rows.forEach((row, rowIdx) => {
    const values = columns.map((col, colIdx) => {
      const val = toExcelCellValue(col, row[col.key]);
      const len = String(val).length;
      if (len > maxLengths[colIdx]) maxLengths[colIdx] = len;
      return val;
    });

    const excelRow = sheet.addRow(values);
    excelRow.height = 20;
    const isOdd = rowIdx % 2 === 1;

    excelRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      const idx = colNumber - 1;
      const col = columns[idx];
      const group = colGroups[idx] ?? "neutral";
      const palette = EXCEL_GROUP_PALETTE[group];
      const isAccent = colAccents[idx] && cell.value !== "" && cell.value !== null && cell.value !== undefined;
      const keyToken = normalizeColumnToken(col?.key ?? "");
      const labelToken = normalizeColumnToken(col?.label ?? "");
      const isTypeCol = keyToken === "typecilinder" || keyToken === "type" || labelToken === "typecilinder";

      cell.font = {
        name: "Calibri",
        size: 10.5,
        bold: isAccent || isTypeCol,
        color: { argb: isAccent ? palette.accentText : "FF0F172A" },
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: isAccent
            ? palette.accentFill
            : isOdd
              ? palette.cellFillOdd
              : palette.cellFillEven,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: typeof cell.value === "number" ? "right" : "left",
      };
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        ...(colBoundaries[idx] ? { left: { style: "medium", color: { argb: "FFCBD5E1" } } } : {}),
      };
      if (typeof cell.value === "number" && col?.kind === "number") {
        cell.numFmt = Number.isInteger(cell.value) ? "#,##0" : "#,##0.##";
      }
    });
  });

  // Kolombreedtes automatisch passend maken
  columns.forEach((_col, idx) => {
    sheet.getColumn(idx + 1).width = Math.min(48, Math.max(12, maxLengths[idx] + 4));
  });

  if (columns.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, rows.length + 1), column: columns.length },
    };
  }

  return workbook.xlsx.writeBuffer();
}

export async function exportRamsesCorrectionsExcel(
  columns: DataColumn[],
  rows: DataRow[],
): Promise<void> {
  const buffer = await buildRamsesCorrectionsWorkbookBuffer(columns, rows);
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const datePart = new Date().toLocaleDateString("nl-NL").replace(/\//g, "-");
  link.download = `ramses-correcties-${datePart}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 5000);
}
