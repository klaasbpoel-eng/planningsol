import * as XLSX from "xlsx";
import html2canvas from "html2canvas";
import { format } from "date-fns";
import { nl } from "date-fns/locale";

// Types for export data
export interface ExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ExportData {
  title: string;
  subtitle?: string;
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
  dateRange?: { from: Date; to: Date };
  location?: string;
}

/**
 * Export data to Excel file
 */
export function exportToExcel(data: ExportData, filename?: string): void {
  const workbook = XLSX.utils.book_new();

  // Create header rows
  const headerRows: (string | number)[][] = [
    [data.title],
    [],
  ];

  if (data.subtitle) {
    headerRows.push([data.subtitle]);
    headerRows.push([]);
  }

  if (data.dateRange) {
    headerRows.push([
      `Periode: ${format(data.dateRange.from, "d MMMM yyyy", { locale: nl })} - ${format(data.dateRange.to, "d MMMM yyyy", { locale: nl })}`,
    ]);
  }

  if (data.location) {
    headerRows.push([`Locatie: ${data.location}`]);
  }

  headerRows.push([]);

  // Add column headers
  headerRows.push(data.columns.map((col) => col.header));

  // Add data rows
  const dataRows = data.rows.map((row) =>
    data.columns.map((col) => row[col.key] ?? "")
  );

  const allRows = [...headerRows, ...dataRows];

  // Create worksheet
  const worksheet = XLSX.utils.aoa_to_sheet(allRows);

  // Set column widths
  const colWidths = data.columns.map((col) => ({
    wch: col.width || Math.max(col.header.length, 15),
  }));
  worksheet["!cols"] = colWidths;

  // Add worksheet to workbook
  XLSX.utils.book_append_sheet(workbook, worksheet, "Rapport");

  // Generate filename
  const exportFilename =
    filename ||
    `${data.title.toLowerCase().replace(/\s+/g, "-")}-${format(new Date(), "yyyy-MM-dd")}.xlsx`;

  // Save file
  XLSX.writeFile(workbook, exportFilename);
}

/**
 * Export data to PDF file (zakelijke SOL-huisstijl)
 */
export async function exportToPDF(data: ExportData, filename?: string): Promise<void> {
  const { SolReport, fmt, safe, fmtDate } = await import("@/lib/pdf/solPdfTheme");
  const landscape = data.columns.length > 7;
  const r = await new SolReport({
    orientation: landscape ? "landscape" : "portrait",
    runningTitle: data.title,
    runningRight: data.location,
  }).init();

  const period = data.dateRange
    ? `${format(data.dateRange.from, "d MMMM yyyy", { locale: nl })} t/m ${format(data.dateRange.to, "d MMMM yyyy", { locale: nl })}`
    : "";
  const subtitle = [data.subtitle, !data.subtitle ? period : ""].filter(Boolean).join("  |  ");
  const meta: [string, string][] = [["Rapportdatum", fmtDate(new Date())]];
  if (period) meta.push(["Periode", format(data.dateRange!.from, "dd-MM-yyyy") + " - " + format(data.dateRange!.to, "dd-MM-yyyy")]);
  if (data.location) meta.push(["Locatie", data.location]);
  r.titleBlock(data.title, subtitle || "SOL Nederland", meta);

  // Kolommen met uitsluitend getallen rechts uitlijnen en opmaken.
  const isPctOrNum = (v: unknown) => typeof v === "number" || /^[+-]?\d[\d.,]*\s?%?$/.test(String(v).trim());
  const numericCols = data.columns.map((col) =>
    data.rows.length > 0 &&
    data.rows.some((row) => row[col.key] != null && row[col.key] !== "") &&
    data.rows.every((row) => row[col.key] == null || row[col.key] === "" || row[col.key] === "-" || row[col.key] === "–" || isPctOrNum(row[col.key]))
  );
  r.section("Gegevens", `${data.rows.length.toLocaleString("nl-NL")} regels`);
  const autoTable = (await import("jspdf-autotable")).default;
  autoTable(r.doc, r.tableDefaults({
    head: [data.columns.map((col) => safe(col.header))],
    body: data.rows.map((row) =>
      data.columns.map((col, i) => {
        const v = row[col.key];
        if (v == null || v === "") return "";
        return numericCols[i] && typeof v === "number" ? fmt(v, Number.isInteger(v) ? 0 : 1) : safe(v);
      })
    ),
    styles: {
      font: "helvetica",
      fontSize: data.columns.length > 12 ? 6.8 : 8,
      cellPadding: { top: 1.6, bottom: 1.6, left: 1.6, right: 1.6 },
      textColor: [30, 41, 59],
      halign: "left",
      valign: "middle",
      overflow: "linebreak",
    },
    didParseCell: (d) => {
      if (numericCols[d.column.index]) d.cell.styles.halign = "right";
      if (d.section === "body") {
        const raw = String(d.cell.raw ?? "").trim();
        if (/^[+-]\d/.test(raw) && raw.endsWith("%")) {
          d.cell.styles.textColor = raw.startsWith("-") ? [185, 28, 28] : [21, 128, 61];
          d.cell.styles.halign = "right";
        }
      }
    },
  }));
  r.afterTable(8);

  const exportFilename =
    filename ||
    `SOL_${data.title.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "")}_${format(new Date(), "yyyy-MM-dd")}.pdf`;
  r.save(exportFilename);
}

/**
 * Export a chart/element to PDF by capturing it as an image
 */
export async function exportChartToPDF(
  elementId: string,
  title: string,
  options?: {
    subtitle?: string;
    dateRange?: { from: Date; to: Date };
    location?: string;
  }
): Promise<void> {
  const element = document.getElementById(elementId);
  if (!element) {
    console.error(`Element with ID "${elementId}" not found`);
    return;
  }

  try {
    // Capture the element as a canvas
    const canvas = await html2canvas(element, {
      scale: 2, // Higher resolution
      backgroundColor: "#ffffff",
      logging: false,
    });

    const { SolReport, fmtDate, MARGIN } = await import("@/lib/pdf/solPdfTheme");
    const r = await new SolReport({
      orientation: canvas.width > canvas.height ? "landscape" : "portrait",
      runningTitle: title,
      runningRight: options?.location,
    }).init();
    const period = options?.dateRange
      ? `${format(options.dateRange.from, "d MMMM yyyy", { locale: nl })} t/m ${format(options.dateRange.to, "d MMMM yyyy", { locale: nl })}`
      : "";
    const meta: [string, string][] = [["Rapportdatum", fmtDate(new Date())]];
    if (options?.dateRange) meta.push(["Periode", `${format(options.dateRange.from, "dd-MM-yyyy")} - ${format(options.dateRange.to, "dd-MM-yyyy")}`]);
    if (options?.location) meta.push(["Locatie", options.location]);
    r.titleBlock(title, [options?.subtitle, period].filter(Boolean).join("  |  ") || "SOL Nederland", meta);

    // Afbeelding passend binnen de pagina, in een dun kader
    const maxWidth = r.contentW - 6;
    const maxHeight = r.bottomLimit - r.y - 6;
    const ratio = Math.min(maxWidth / canvas.width, maxHeight / canvas.height);
    const finalWidth = canvas.width * ratio;
    const finalHeight = canvas.height * ratio;
    const x = MARGIN + (r.contentW - finalWidth) / 2;
    r.draw([226, 232, 240]);
    r.doc.setLineWidth(0.3);
    r.doc.roundedRect(MARGIN, r.y - 2, r.contentW, finalHeight + 6, 1.5, 1.5, "S");
    r.doc.addImage(canvas.toDataURL("image/png"), "PNG", x, r.y + 1, finalWidth, finalHeight);

    const filename = `SOL_${title.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_|_$/g, "")}_${format(new Date(), "yyyy-MM-dd")}.pdf`;
    r.save(filename);
  } catch (error) {
    console.error("Error exporting chart to PDF:", error);
    throw error;
  }
}

/**
 * Helper to format numbers for export
 */
export function formatExportNumber(value: number, decimals = 0): string {
  return value.toLocaleString("nl-NL", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}
