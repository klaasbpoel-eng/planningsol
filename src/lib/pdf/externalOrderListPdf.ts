import autoTable from "jspdf-autotable";
import type { ExternalOrderItem, ExternalOrderSettings, ExternalOrderUrgency } from "@/lib/externalOrderList";
import { MARGIN, SOL, SolReport, fmt, fmtDate, fmtDateTime, safe, slugify, type RGB } from "./solPdfTheme";

export interface ExternalOrderExportLine {
  item: ExternalOrderItem;
  orderQty: number;
}

export interface ExternalOrderPdfInput {
  lines: ExternalOrderExportLine[];
  settings: ExternalOrderSettings;
  locationLabel: string;
  supplier: string;
  orderReference?: string;
  notes?: string;
  generatedAt?: Date;
}

const URGENCY_META: Record<ExternalOrderUrgency, { label: string; color: RGB }> = {
  direct: { label: "Direct bestellen", color: SOL.neg },
  binnenkort: { label: "Binnenkort", color: SOL.goldInk },
  onderweg: { label: "Onderweg", color: SOL.blue },
  ok: { label: "Op orde", color: SOL.pos },
};

function fmtWeeks(w: number): string {
  if (!Number.isFinite(w)) return "∞";
  if (w >= 52) return `${(w / 52).toFixed(1).replace(".", ",")} jr`;
  return `${w.toFixed(1).replace(".", ",")} wk`;
}

export async function buildExternalOrderListPdf(
  input: ExternalOrderPdfInput,
): Promise<{ report: SolReport; filename: string }> {
  const now = input.generatedAt ?? new Date();
  const totalCylinders = input.lines
    .filter((l) => !l.item.isBundle)
    .reduce((s, l) => s + l.orderQty, 0);
  const totalBundles = input.lines
    .filter((l) => l.item.isBundle)
    .reduce((s, l) => s + l.orderQty, 0);
  const totalUnits = totalCylinders + totalBundles;

  const rep = await new SolReport({
    orientation: "landscape",
    runningTitle: `SOL Bestellijst Extern · ${input.supplier}`,
    runningRight: input.locationLabel,
    generatedAt: now,
  }).init();

  const subtitleParts = [
    `Leverancier: ${input.supplier}`,
    input.locationLabel,
    `Levertijd ${input.settings.leadTimeWeeks} wk · Bestelcyclus ${input.settings.orderCycleWeeks} wk`,
    input.orderReference ? `Ref.: ${input.orderReference}` : "",
  ].filter(Boolean);

  rep.corporateBanner("Bestellijst Externe Producten", subtitleParts.join("  ·  "), [
    ["Leverancier", input.supplier],
    ["Vestiging", input.locationLabel],
    ["Levertijd / Cyclus", `${input.settings.leadTimeWeeks} wk / +${input.settings.orderCycleWeeks} wk`],
    ["Datum", fmtDateTime(now)],
  ]);

  rep.kpiRow([
    {
      label: "Bestelregels",
      value: fmt(input.lines.length),
      unit: input.lines.length === 1 ? "product" : "producten",
      accent: SOL.blue,
    },
    {
      label: "Totaal te bestellen",
      value: fmt(totalUnits),
      unit: "stuks",
      footnote: `${fmt(totalCylinders)} cilinders · ${fmt(totalBundles)} bundels`,
      accent: SOL.neg,
    },
    {
      label: "Verwachte levertijd",
      value: `${input.settings.leadTimeWeeks}`,
      unit: "weken",
      footnote: `Streeflevering ca. ${fmtDate(new Date(now.getTime() + input.settings.leadTimeWeeks * 7 * 86400000))}`,
      accent: SOL.accent,
    },
  ]);

  rep.section("Te bestellen producten", `${input.lines.length} regels`, 26);

  const body = input.lines.map(({ item, orderQty }) => {
    const capText = `${item.capacityLiters} L ${item.isBundle ? "bundel" : "cil."} · ${item.pressure} bar`;
    const splitNote =
      item.sourceKeys.length > 1
        ? `\n(${item.sourceKeys.map((s) => `${s.location}: ${s.suggestedQty}`).join(" / ")})`
        : "";
    return [
      safe(URGENCY_META[item.urgency].label),
      safe(item.cleanProduct),
      safe(capText),
      safe(item.location),
      safe(fmt(item.currentStock)),
      safe(item.inTransit > 0 ? `+${fmt(item.inTransit)}` : "-"),
      safe(`${item.weeklyDemand.toFixed(1).replace(".", ",")}/wk`),
      safe(fmtWeeks(item.coverageWeeksEffective)),
      safe(`${fmt(orderQty)} ${item.unitLabel}${splitNote}`),
    ];
  });

  autoTable(rep.doc, {
    startY: rep.y,
    margin: { left: MARGIN, right: MARGIN, bottom: 18 },
    head: [[
      "Status",
      "Product",
      "Verpakking",
      "Vestiging",
      "Voorraad",
      "Onderweg",
      "Afname",
      "Dekking",
      "Te bestellen",
    ]],
    body,
    theme: "grid",
    showHead: "everyPage",
    styles: {
      font: "helvetica",
      fontSize: 8.0,
      cellPadding: 2.4,
      textColor: SOL.text,
      lineColor: SOL.border,
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: SOL.blue,
      textColor: SOL.white,
      fontStyle: "bold",
      fontSize: 8.0,
    },
    alternateRowStyles: { fillColor: SOL.zebra },
    columnStyles: {
      0: { cellWidth: 28, fontStyle: "bold" },
      1: { cellWidth: "auto", fontStyle: "bold" },
      2: { cellWidth: 34 },
      3: { cellWidth: 28 },
      4: { cellWidth: 18, halign: "right" },
      5: { cellWidth: 18, halign: "right" },
      6: { cellWidth: 20, halign: "right" },
      7: { cellWidth: 20, halign: "right" },
      8: { cellWidth: 32, halign: "right", fontStyle: "bold", textColor: SOL.navy },
    },
    didParseCell: (hook) => {
      if (hook.section === "body" && hook.column.index === 0) {
        const line = input.lines[hook.row.index];
        if (line) hook.cell.styles.textColor = URGENCY_META[line.item.urgency].color;
      }
      if (hook.section === "body" && hook.column.index === 8) {
        hook.cell.styles.fillColor = SOL.totalRow;
      }
    },
  });

  rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;

  if (input.notes?.trim()) {
    rep.calloutBox("Opmerking bij bestelling", input.notes.trim(), { accent: SOL.gold });
  }

  const filename = `Bestellijst_${slugify(input.supplier)}_${now.toISOString().slice(0, 10)}.pdf`;
  return { report: rep, filename };
}

export async function exportExternalOrderListPdf(input: ExternalOrderPdfInput): Promise<string> {
  const { report, filename } = await buildExternalOrderListPdf(input);
  report.save(filename);
  return filename;
}
