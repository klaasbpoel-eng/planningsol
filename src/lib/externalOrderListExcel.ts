import ExcelJS from "exceljs";
import type { ExternalOrderExportLine } from "./pdf/externalOrderListPdf";
import type { ExternalOrderSettings, ExternalOrderUrgency } from "./externalOrderList";
import { slugify } from "./pdf/solPdfTheme";

const URGENCY_LABELS: Record<ExternalOrderUrgency, string> = {
  direct: "Direct bestellen",
  binnenkort: "Binnenkort",
  onderweg: "Onderweg",
  ok: "Op orde",
};

const URGENCY_FILL: Record<ExternalOrderUrgency, string> = {
  direct: "FFFEF2F4",
  binnenkort: "FFFDF9ED",
  onderweg: "FFEEF4FB",
  ok: "FFECFDF5",
};

const URGENCY_TEXT: Record<ExternalOrderUrgency, string> = {
  direct: "FFB4183A",
  binnenkort: "FF9A7209",
  onderweg: "FF1C4A81",
  ok: "FF15803D",
};

export async function exportExternalOrderListExcel(params: {
  lines: ExternalOrderExportLine[];
  settings: ExternalOrderSettings;
  supplier: string;
  orderReference?: string;
}): Promise<string> {
  const { lines, settings, supplier, orderReference } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = "SOL Planner";
  wb.created = new Date();

  const ws = wb.addWorksheet("Bestellijst", {
    views: [{ state: "frozen", ySplit: 4 }],
  });

  // Titel & metadata
  ws.mergeCells("A1:J1");
  const titleCell = ws.getCell("A1");
  titleCell.value = `Bestellijst Externe Producten — ${supplier}`;
  titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C4A81" } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 28;

  ws.mergeCells("A2:J2");
  const subCell = ws.getCell("A2");
  subCell.value = `Levertijd: ${settings.leadTimeWeeks} weken · Bestelcyclus: ${settings.orderCycleWeeks} weken${orderReference ? ` · Referentie: ${orderReference}` : ""} · Aangemaakt: ${new Date().toLocaleDateString("nl-NL")}`;
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5FA" } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 20;

  ws.addRow([]);

  const headerRow = ws.addRow([
    "Status",
    "Product",
    "Inhoud (L)",
    "Type",
    "Druk (bar)",
    "Vestiging",
    "Voorraad",
    "Onderweg",
    "Afname / wk",
    "Te bestellen",
  ]);
  headerRow.height = 22;
  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1C4A81" } };
    cell.alignment = { vertical: "middle", horizontal: "left" };
    cell.border = {
      bottom: { style: "medium", color: { argb: "FFF2CA48" } },
    };
  });

  for (const { item, orderQty } of lines) {
    const row = ws.addRow([
      URGENCY_LABELS[item.urgency],
      item.cleanProduct,
      item.capacityLiters,
      item.isBundle ? "Bundel" : "Cilinder",
      Number(item.pressure),
      item.location,
      item.currentStock,
      item.inTransit,
      Number(item.weeklyDemand.toFixed(1)),
      orderQty,
    ]);
    row.height = 20;
    const statusCell = row.getCell(1);
    statusCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: URGENCY_TEXT[item.urgency] } };
    statusCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: URGENCY_FILL[item.urgency] } };

    const qtyCell = row.getCell(10);
    qtyCell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF002E5D" } };
    qtyCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EEF8" } };
  }

  // Totaalrij
  const totalQty = lines.reduce((s, l) => s + l.orderQty, 0);
  const totalRow = ws.addRow(["Totaal", `${lines.length} regels`, "", "", "", "", "", "", "", totalQty]);
  totalRow.height = 22;
  totalRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF002E5D" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EEF8" } };
    cell.border = { top: { style: "thin", color: { argb: "FF1C4A81" } } };
  });

  ws.columns = [
    { width: 18 },
    { width: 38 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 18 },
    { width: 12 },
    { width: 12 },
    { width: 13 },
    { width: 15 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const filename = `Bestellijst_${slugify(supplier)}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return filename;
}
