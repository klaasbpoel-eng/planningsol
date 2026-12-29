import autoTable from "jspdf-autotable";
import {
  SolReport,
  SOL,
  MARGIN,
  FOOTER_SPACE,
  MONTHS_FULL,
  fmt,
  fmtPct,
  fmtShare,
  fmtSigned,
  fmtDate,
  pctChange,
  safe,
  signColor,
} from "@/lib/pdf/solPdfTheme";

/**
 * Zakelijke PDF-rapportage voor de Locatievergelijking (SOL Emmen vs SOL Tilburg).
 * Gebruikt het gedeelde SolReport-thema zodat alle SOL-directierapportages één huisstijl,
 * scherpe vector-grafieken en consistente voetteksten hebben.
 */

export interface LocationPdfMonth {
  month: number;
  monthName: string;
  emmen: number;
  tilburg: number;
}

export interface LocationPdfGasType {
  gas_type_name: string;
  emmen: number;
  tilburg: number;
  total: number;
  emmen_prev?: number;
  tilburg_prev?: number;
  total_prev?: number;
}

export interface LocationPdfPressureSplit {
  p200: number;
  p300: number;
  prevP200: number;
  prevP300: number;
  top300Products: { name: string; count: number; prevCount?: number }[];
}

export interface LocationComparisonPdfInput {
  year: number;
  ytdMode: boolean;
  showComparison: boolean;
  hideDigital?: boolean;
  hideExternal?: boolean;
  pressureFilter?: "all" | "200" | "300";
  pressureSplit?: LocationPdfPressureSplit;
  months: LocationPdfMonth[];
  prevMonths: LocationPdfMonth[];
  gasTypes: LocationPdfGasType[];
  emmenTotal: number;
  tilburgTotal: number;
  generatedAt?: Date;
}

export async function generateLocationComparisonPDF(input: LocationComparisonPdfInput): Promise<void> {
  const {
    year,
    ytdMode,
    showComparison: cmp,
    hideDigital,
    hideExternal,
    pressureFilter,
    pressureSplit,
    months,
    prevMonths,
    gasTypes,
    emmenTotal,
    tilburgTotal,
  } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const prevYear = year - 1;
  const pFilterLabel = pressureFilter && pressureFilter !== "all" ? ` · ${pressureFilter} bar` : "";
  const hasPressure = Boolean(
    pressureSplit && pressureSplit.p300 > 0 && (!pressureFilter || pressureFilter === "all"),
  );

  const grandTotal = emmenTotal + tilburgTotal;
  const prevEmmen = prevMonths.reduce((s, m) => s + m.emmen, 0);
  const prevTilburg = prevMonths.reduce((s, m) => s + m.tilburg, 0);
  const prevTotal = prevEmmen + prevTilburg;
  const totDelta = cmp ? pctChange(grandTotal, prevTotal) : null;
  const eDelta = cmp ? pctChange(emmenTotal, prevEmmen) : null;
  const tDelta = cmp ? pctChange(tilburgTotal, prevTilburg) : null;
  const p300Delta =
    hasPressure && cmp && pressureSplit!.prevP300 > 0
      ? pctChange(pressureSplit!.p300, pressureSplit!.prevP300)
      : null;

  const lastMonth = months.length ? months[months.length - 1].month : 12;
  const periodText = ytdMode
    ? `1 januari t/m ${generatedAt.getDate()} ${MONTHS_FULL[generatedAt.getMonth()]} ${year} (year-to-date)`
    : `1 januari t/m 31 december ${year}`;

  const r = await new SolReport({
    orientation: "landscape",
    runningTitle: `Locatievergelijking cilindervullingen ${year}${ytdMode ? " (YTD)" : ""}${pFilterLabel}`,
    runningRight: "SOL Emmen  |  SOL Tilburg",
    generatedAt,
  }).init();

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 1 — Banner, Kerncijfers & Managementsamenvatting (luchtig directieblad)
  // ════════════════════════════════════════════════════════════════════════
  r.corporateBanner(
    "Locatievergelijking Productie",
    `SOL Emmen versus SOL Tilburg  |  ${periodText}${pFilterLabel}`,
    [
      ["Rapportdatum", fmtDate(generatedAt)],
      ["Rapportjaar", `${year}${ytdMode ? " (YTD)" : ""}`],
      ["Vergelijking", cmp ? String(prevYear) : "geen"],
      [
        "Scope",
        pressureFilter && pressureFilter !== "all"
          ? `${pressureFilter} bar`
          : hideExternal
            ? "Interne productie"
            : "Alle gastypen",
      ],
    ],
  );

  r.section(
    "Kerncijfers",
    cmp
      ? ytdMode
        ? `Vergeleken met dezelfde periode in ${prevYear}`
        : `Vergeleken met kalenderjaar ${prevYear}`
      : "Zonder vergelijking met voorgaand jaar",
    28,
  );
  r.kpiRow([
    {
      label: "SOL Emmen",
      value: fmt(emmenTotal),
      unit: "cilinders",
      corner: `Aandeel ${fmtShare(emmenTotal, grandTotal)}`,
      footnote: cmp ? `${prevYear}: ${fmt(prevEmmen)}` : undefined,
      delta: cmp ? `${fmtPct(eDelta)} (${fmtSigned(emmenTotal - prevEmmen)})` : undefined,
      deltaValue: eDelta,
      accent: SOL.blue,
    },
    {
      label: "SOL Tilburg",
      value: fmt(tilburgTotal),
      unit: "cilinders",
      corner: `Aandeel ${fmtShare(tilburgTotal, grandTotal)}`,
      footnote: cmp ? `${prevYear}: ${fmt(prevTilburg)}` : undefined,
      delta: cmp ? `${fmtPct(tDelta)} (${fmtSigned(tilburgTotal - prevTilburg)})` : undefined,
      deltaValue: tDelta,
      accent: SOL.lightBlue,
    },
    {
      label: "Totaal SOL NL",
      value: fmt(grandTotal),
      unit: "cilinders",
      corner: "100,0%",
      footnote: cmp ? `${prevYear}: ${fmt(prevTotal)}` : undefined,
      delta: cmp ? `${fmtPct(totDelta)} (${fmtSigned(grandTotal - prevTotal)})` : undefined,
      deltaValue: totDelta,
      accent: SOL.navy,
    },
  ]);
  r.splitBar([
    { label: "SOL Emmen", value: emmenTotal, color: SOL.blue },
    { label: "SOL Tilburg", value: tilburgTotal, color: SOL.lightBlue },
  ]);

  r.section("Managementsamenvatting", "Kernboodschap en belangrijkste verschillen", 36);
  const leader = tilburgTotal >= emmenTotal ? "SOL Tilburg" : "SOL Emmen";
  const leaderVal = Math.max(tilburgTotal, emmenTotal);
  let headline = `${leader} realiseert het grootste volume met ${fmt(leaderVal)} cilinders (${fmtShare(leaderVal, grandTotal)}) op een totaal van ${fmt(grandTotal)}.`;
  if (cmp && prevTotal > 0) {
    if (eDelta != null && tDelta != null && eDelta > 2 && tDelta <= 1.5) {
      headline = `Het totaal steeg met ${fmtPct(totDelta)} (${fmtSigned(grandTotal - prevTotal)} cil.) naar ${fmt(grandTotal)}. De groei wordt gedragen door SOL Emmen (${fmtPct(eDelta)})${p300Delta != null ? ` en 300 bar (${fmtPct(p300Delta)}, uitsluitend in Emmen)` : ""}, terwijl SOL Tilburg stabiliseert of daalt (${fmtPct(tDelta)}).`;
    } else if (eDelta != null && tDelta != null && eDelta > 0 && tDelta > 0) {
      headline = `Het totaal steeg met ${fmtPct(totDelta)} (${fmtSigned(grandTotal - prevTotal)} cil.) naar ${fmt(grandTotal)}. Zowel SOL Emmen (${fmtPct(eDelta)}) als SOL Tilburg (${fmtPct(tDelta)}) groeiden${p300Delta != null ? `; 300 bar versnelde met ${fmtPct(p300Delta)} in Emmen` : ""}.`;
    } else {
      headline = `Het totaal veranderde met ${fmtPct(totDelta)} (${fmtSigned(grandTotal - prevTotal)} cil.) naar ${fmt(grandTotal)}: SOL Emmen ${fmtPct(eDelta)}, SOL Tilburg ${fmtPct(tDelta)}${p300Delta != null ? `, 300 bar ${fmtPct(p300Delta)}` : ""}.`;
    }
  }
  r.calloutBox("Kernboodschap Emmen vs. Tilburg", headline, { accent: SOL.blue, bodySize: 8.6 });

  const bullets: { lead: string; text: string }[] = [];
  if (months.length) {
    const best = months.reduce((a, b) => (b.emmen + b.tilburg > a.emmen + a.tilburg ? b : a));
    bullets.push({
      lead: "Maandpiek",
      text: `${MONTHS_FULL[best.month - 1]} was het drukst met ${fmt(best.emmen + best.tilburg)} cilinders (Emmen ${fmt(best.emmen)}, Tilburg ${fmt(best.tilburg)}).`,
    });
  }
  if (hasPressure && pressureSplit) {
    const pTot = pressureSplit.p200 + pressureSplit.p300;
    bullets.push({
      lead: "300 bar-concentratie (Emmen)",
      text: `${fmt(pressureSplit.p300)} cilinders (${fmtShare(pressureSplit.p300, pTot)}) zijn gevuld op 300 bar (100% Emmen)${p300Delta != null ? `, ${fmtPct(p300Delta)} t.o.v. ${prevYear}` : ""}.`,
    });
  }
  if (cmp && gasTypes.length) {
    const movers = gasTypes
      .map((g) => ({ g, diff: g.total - (g.total_prev ?? 0) }))
      .sort((a, b) => b.diff - a.diff);
    const up = movers[0];
    const down = movers[movers.length - 1];
    if (up && up.diff > 0) {
      bullets.push({
        lead: "Sterkste stijger",
        text: `${safe(up.g.gas_type_name)}: ${fmtSigned(up.diff)} cilinders t.o.v. ${prevYear}.`,
      });
    }
    if (down && down.diff < 0) {
      bullets.push({
        lead: "Sterkste daler",
        text: `${safe(down.g.gas_type_name)}: ${fmtSigned(down.diff)} cilinders t.o.v. ${prevYear}.`,
      });
    }
  }
  r.titledBullets(bullets, { columns: 2, lineSize: 8.1 });

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 2 — Maandgrafiek + Maandoverzicht per locatie op één overzichtspagina
  // ════════════════════════════════════════════════════════════════════════
  r.addPage();
  if (months.length) {
    r.section("Cilinders per maand", cmp ? `${year} (donker) vs ${prevYear} (licht)` : String(year), 62);
    const chartSeries = cmp
      ? [
          { label: `Emmen ${prevYear}`, color: SOL.blueTint, values: months.map((_, i) => prevMonths[i]?.emmen ?? 0) },
          { label: `Emmen ${year}`, color: SOL.blue, values: months.map((m) => m.emmen) },
          { label: `Tilburg ${prevYear}`, color: SOL.lightBlueTint, values: months.map((_, i) => prevMonths[i]?.tilburg ?? 0) },
          { label: `Tilburg ${year}`, color: SOL.lightBlue, values: months.map((m) => m.tilburg) },
        ]
      : [
          { label: `Emmen ${year}`, color: SOL.blue, values: months.map((m) => m.emmen) },
          { label: `Tilburg ${year}`, color: SOL.lightBlue, values: months.map((m) => m.tilburg) },
        ];
    r.barChart({
      height: 54,
      categories: months.map((m) => m.monthName),
      series: chartSeries,
    });
  }

  r.section("Maandoverzicht per locatie", "Aantallen gevulde cilinders", 50);

  const monthHead = ["", ...months.map((m) => m.monthName), "Totaal"];
  type Row = { cells: string[]; kind: "cur" | "prev" | "delta" | "total" | "totalPrev" | "totalDelta" };
  const rows: Row[] = [];
  const addLocBlock = (label: string, key: "emmen" | "tilburg" | "total") => {
    const cur = months.map((m) => (key === "total" ? m.emmen + m.tilburg : m[key]));
    const prev = months.map((_, i) => {
      const pm = prevMonths[i];
      if (!pm) return 0;
      return key === "total" ? pm.emmen + pm.tilburg : pm[key];
    });
    const curSum = cur.reduce((s, v) => s + v, 0);
    const prevSum = prev.reduce((s, v) => s + v, 0);
    const isTotal = key === "total";
    rows.push({ kind: isTotal ? "total" : "cur", cells: [`${label} ${year}`, ...cur.map((v) => fmt(v)), fmt(curSum)] });
    if (cmp) {
      rows.push({ kind: isTotal ? "totalPrev" : "prev", cells: [`${label} ${prevYear}`, ...prev.map((v) => fmt(v)), fmt(prevSum)] });
      rows.push({
        kind: isTotal ? "totalDelta" : "delta",
        cells: ["Verschil %", ...cur.map((v, i) => fmtPct(pctChange(v, prev[i]))), fmtPct(pctChange(curSum, prevSum))],
      });
    }
  };
  addLocBlock("Emmen", "emmen");
  addLocBlock("Tilburg", "tilburg");
  addLocBlock("Totaal", "total");

  autoTable(
    r.doc,
    r.tableDefaults({
      head: [monthHead],
      body: rows.map((x) => x.cells),
      alternateRowStyles: {},
      styles: { font: "helvetica", fontSize: 7.8, cellPadding: { top: 1.65, bottom: 1.65, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
      columnStyles: { 0: { halign: "left", cellWidth: 28, fontStyle: "bold" }, [monthHead.length - 1]: { fontStyle: "bold", fillColor: SOL.panel } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section !== "body") return;
        const row = rows[d.row.index];
        if (row.kind === "prev" || row.kind === "totalPrev") {
          d.cell.styles.textColor = SOL.muted;
          if (d.column.index === 0) d.cell.styles.fontStyle = "normal";
        }
        if (row.kind === "delta" || row.kind === "totalDelta") {
          d.cell.styles.fontSize = 7.2;
          if (d.column.index === 0) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
          else d.cell.styles.textColor = signColor(d.cell.raw);
        }
        if (row.kind.startsWith("total")) {
          d.cell.styles.fillColor = SOL.totalRow;
          if (row.kind === "total") d.cell.styles.fontStyle = "bold";
        }
      },
      didDrawCell: (d) => {
        if (d.section !== "body") return;
        const row = rows[d.row.index];
        if (!cmp || row.kind === "delta" || row.kind === "totalDelta") {
          r.draw(SOL.border);
          r.doc.setLineWidth(0.25);
          r.doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
        }
      },
    }),
  );
  r.afterTable(5.5);

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 3 — Cumulatief verloop, Drukverdeling & Strategische duiding
  // ════════════════════════════════════════════════════════════════════════
  r.addPage();
  if (months.length) {
    r.section("Cumulatief verloop", "Opgeteld volume t/m maand", 38);
    let ce = 0, ct = 0, cep = 0, ctp = 0;
    const cumRows = months.map((m, i) => {
      ce += m.emmen;
      ct += m.tilburg;
      cep += prevMonths[i]?.emmen ?? 0;
      ctp += prevMonths[i]?.tilburg ?? 0;
      return { m: m.monthName, ce, ct, tot: ce + ct, totPrev: cep + ctp };
    });
    const cumBody = [
      ["Emmen", ...cumRows.map((x) => fmt(x.ce))],
      ["Tilburg", ...cumRows.map((x) => fmt(x.ct))],
      [`Totaal ${year}`, ...cumRows.map((x) => fmt(x.tot))],
      ...(cmp
        ? [
            [`Totaal ${prevYear}`, ...cumRows.map((x) => fmt(x.totPrev))],
            ["Verschil %", ...cumRows.map((x) => fmtPct(pctChange(x.tot, x.totPrev)))],
          ]
        : []),
    ];
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["", ...cumRows.map((x) => x.m)]],
        body: cumBody,
        headStyles: { fillColor: SOL.navy, textColor: SOL.white, fontStyle: "bold" },
        styles: { font: "helvetica", fontSize: 7.8, cellPadding: { top: 1.65, bottom: 1.65, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", cellWidth: 28, fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
          if (d.section === "body" && cmp && d.row.index === 3 && d.column.index > 0) d.cell.styles.textColor = SOL.muted;
          if (d.section === "body" && cmp && d.row.index === 4 && d.column.index > 0) d.cell.styles.textColor = signColor(d.cell.raw);
        },
      }),
    );
    r.afterTable(4.5);
  }

  // Drukverdeling (juiste oplopende nummering!)
  if (hasPressure && pressureSplit) {
    const pTot = pressureSplit.p200 + pressureSplit.p300;
    const prevPTot = pressureSplit.prevP200 + pressureSplit.prevP300;
    const top300Summary = pressureSplit.top300Products
      .slice(0, 3)
      .map((item) => `${safe(item.name)} (${fmt(item.count)})`)
      .join(", ");
    r.section("Drukverdeling (200 bar vs. 300 bar)", "Alle 300 bar-vullingen vinden plaats in SOL Emmen", 28);
    const pHead = cmp
      ? ["Drukklasse", "Cilinders", "Aandeel", `Totaal ${prevYear}`, "Verschil %", "Toelichting / topproducten"]
      : ["Drukklasse", "Cilinders", "Aandeel", "Toelichting / topproducten"];
    const pBody = cmp
      ? [
          ["200 bar", fmt(pressureSplit.p200), fmtShare(pressureSplit.p200, pTot), fmt(pressureSplit.prevP200), fmtPct(pctChange(pressureSplit.p200, pressureSplit.prevP200)), "Reguliere cilinders & pakketten (Emmen + Tilburg)"],
          ["300 bar", fmt(pressureSplit.p300), fmtShare(pressureSplit.p300, pTot), fmt(pressureSplit.prevP300), fmtPct(pctChange(pressureSplit.p300, pressureSplit.prevP300)), top300Summary || "Uitsluitend SOL Emmen"],
          ["Totaal", fmt(pTot), "100,0%", fmt(prevPTot), fmtPct(pctChange(pTot, prevPTot)), ""],
        ]
      : [
          ["200 bar", fmt(pressureSplit.p200), fmtShare(pressureSplit.p200, pTot), "Reguliere cilinders & pakketten (Emmen + Tilburg)"],
          ["300 bar", fmt(pressureSplit.p300), fmtShare(pressureSplit.p300, pTot), top300Summary || "Uitsluitend SOL Emmen"],
          ["Totaal", fmt(pTot), "100,0%", ""],
        ];
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [pHead],
        body: pBody,
        styles: { font: "helvetica", fontSize: 8.0, cellPadding: { top: 1.9, bottom: 1.9, left: 2.2, right: 2.2 }, textColor: SOL.text, halign: "right" },
        columnStyles: cmp
          ? { 0: { halign: "left", fontStyle: "bold", cellWidth: 26 }, 1: { fontStyle: "bold", cellWidth: 24 }, 2: { cellWidth: 20 }, 3: { cellWidth: 26 }, 4: { cellWidth: 24 }, 5: { halign: "left" } }
          : { 0: { halign: "left", fontStyle: "bold", cellWidth: 26 }, 1: { fontStyle: "bold", cellWidth: 24 }, 2: { cellWidth: 20 }, 3: { halign: "left" } },
        didParseCell: (d) => {
          if (d.section === "head" && (d.column.index === 0 || d.column.index === pHead.length - 1)) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
          if (cmp && d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
        },
      }),
    );
    r.afterTable(5.5);
  }

  // Strategische duiding Emmen vs. Tilburg
  const shareDiff = emmenTotal > 0 && grandTotal > 0 ? Math.abs(tilburgTotal - emmenTotal) : 0;
  const siteNotes: string[] = hasPressure && pressureSplit
    ? [
        `Verschil in schaal: ${leader} vulde ${fmt(shareDiff)} cilinders meer dan de andere vestiging (${fmtShare(tilburgTotal, grandTotal)} Tilburg vs. ${fmtShare(emmenTotal, grandTotal)} Emmen).`,
        `Ketenconcentratie 300 bar: alle ${fmt(pressureSplit.p300)} cilinders op 300 bar worden in SOL Emmen gevuld, waardoor beide locaties afhankelijk zijn van deze installatie.`,
        "Advies: stem preventief onderhoud, wisselrekken en shuttleritten tussen Emmen en Tilburg expliciet op deze asymmetrie af.",
      ]
    : [
        `Verschil in schaal: ${leader} vulde ${fmt(shareDiff)} cilinders meer dan de andere vestiging (${fmtShare(tilburgTotal, grandTotal)} Tilburg vs. ${fmtShare(emmenTotal, grandTotal)} Emmen).`,
        "Advies: gebruik de maand- en gastypetabellen om productverdeling en voorraadbuffers gericht per vestiging bij te sturen.",
      ];
  r.calloutBox("Strategische duiding voor capaciteits- en ketensturing", siteNotes, { accent: SOL.accent, bg: [255, 247, 243], bodySize: 8.2 });

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 4 — Gastypeverdeling per locatie + Toelichting
  // ════════════════════════════════════════════════════════════════════════
  r.addPage();
  const TOP_N = 14;
  r.section(
    "Gastypeverdeling per locatie",
    `Top ${Math.min(TOP_N, gasTypes.length)} van ${gasTypes.length} gastypen, gesorteerd op volume`,
    48,
  );
  const top = gasTypes.slice(0, TOP_N);
  const rest = gasTypes.slice(TOP_N);
  const sum = (arr: LocationPdfGasType[], k: keyof LocationPdfGasType) =>
    arr.reduce((s, g) => s + (Number(g[k]) || 0), 0);
  const gasGrand = sum(gasTypes, "total") || grandTotal;
  const gasHead = cmp
    ? ["#", "Gastype", "Emmen", "Tilburg", "Totaal", "Aandeel", `Totaal ${prevYear}`, "Verschil", "Verschil %"]
    : ["#", "Gastype", "Emmen", "Tilburg", "Totaal", "Aandeel"];
  const mkGas = (label: string, rank: string, e: number, t: number, tot: number, prev: number) => {
    const base = [rank, safe(label), fmt(e), fmt(t), fmt(tot), fmtShare(tot, gasGrand)];
    if (!cmp) return base;
    return [...base, fmt(prev), fmtSigned(tot - prev), fmtPct(pctChange(tot, prev))];
  };
  const gasBody = top.map((g, i) => mkGas(g.gas_type_name, String(i + 1), g.emmen, g.tilburg, g.total, g.total_prev ?? 0));
  if (rest.length) {
    gasBody.push(mkGas(`Overige gastypen (${rest.length})`, "", sum(rest, "emmen"), sum(rest, "tilburg"), sum(rest, "total"), sum(rest, "total_prev")));
  }
  const gasTotalIdx = gasBody.length;
  gasBody.push(mkGas("Totaal", "", sum(gasTypes, "emmen"), sum(gasTypes, "tilburg"), sum(gasTypes, "total"), sum(gasTypes, "total_prev")));

  autoTable(
    r.doc,
    r.tableDefaults({
      head: [gasHead],
      body: gasBody,
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.25, bottom: 1.25, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "right" },
      columnStyles: {
        0: { halign: "center", cellWidth: 8, textColor: SOL.muted },
        1: { halign: "left", cellWidth: cmp ? 78 : 112 },
        4: { fontStyle: "bold" },
      },
      didParseCell: (d) => {
        if (d.section === "head") {
          if (d.column.index === 1) d.cell.styles.halign = "left";
          if (d.column.index === 0) d.cell.styles.halign = "center";
          return;
        }
        if (d.row.index === gasTotalIdx) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
        else if (rest.length && d.row.index === gasTotalIdx - 1) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
        if (cmp && (d.column.index === 7 || d.column.index === 8)) d.cell.styles.textColor = signColor(d.cell.raw);
        if (cmp && d.column.index === 6 && d.row.index !== gasTotalIdx) d.cell.styles.textColor = SOL.muted;
      },
    }),
  );
  r.afterTable(6);

  const excl = [hideDigital ? "digitale gastypen" : null, hideExternal ? "extern bestelde producten" : null].filter(Boolean);
  r.notes("Toelichting en definities", [
    "Bron: productieregistratie Ramses, gesynchroniseerd naar SOL Planner. Aantallen betreffen geregistreerde gevulde cilinders.",
    "Toelichting locatie-aandeel: het aandeel zegt niets over capaciteit, omzet of efficiency; beide locaties voeren een verschillend productassortiment.",
    ytdMode
      ? `Year-to-date: beide jaren worden vergeleken tot en met dezelfde kalenderdag (${generatedAt.getDate()} ${MONTHS_FULL[generatedAt.getMonth()]}). De lopende maand (${MONTHS_FULL[lastMonth - 1]}) is daardoor onvolledig.`
      : "Volledig kalenderjaar: alle maanden van het gekozen jaar zijn meegenomen.",
    excl.length
      ? `Scope: uitgesloten van deze rapportage zijn ${excl.join(" en ")}${pressureFilter && pressureFilter !== "all" ? ` (gefilterd op ${pressureFilter} bar)` : ""}.`
      : `Scope: alle gastypen (inclusief digitale en externe) zijn meegenomen${pressureFilter && pressureFilter !== "all" ? ` (gefilterd op ${pressureFilter} bar)` : ""}.`,
  ]);

  const pSlug = pressureFilter && pressureFilter !== "all" ? `_${pressureFilter}bar` : "";
  r.save(`SOL_Locatievergelijking_${year}${ytdMode ? "_YTD" : ""}${cmp ? `_vs_${prevYear}` : ""}${pSlug}.pdf`);
}
