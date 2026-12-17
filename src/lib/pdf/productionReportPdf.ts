import autoTable from "jspdf-autotable";
import {
  SolReport, SOL, MONTHS_FULL, MONTHS_SHORT,
  fmt, fmtPct, fmtShare, fmtSigned, fmtDate, fmtDateLong, pctChange, safe, signColor,
  type RGB,
} from "./solPdfTheme";

/**
 * Zakelijke PDF-rapportages voor de Maand- en Jaarrapportage productie.
 * Opgebouwd uit dezelfde data als het scherm, in de gedeelde SOL-huisstijl.
 */

export interface ProdLocationKPI {
  label: string;
  totalCylinders: number;
  cylinderOrders: number;
  avgCylindersPerOrder: number;
  totalDryIceKg: number;
  dryIceOrders: number;
  topCustomers: { name: string; cylinders: number; dryIceKg?: number }[];
  gasTypeDistribution: { name: string; count: number }[];
  sizeDistribution: { size: string; count: number }[];
  monthlyBreakdown?: { month: number; label: string; cylinders: number; orders?: number }[];
}

interface LocSet {
  emmen: ProdLocationKPI;
  tilburg: ProdLocationKPI;
  total: ProdLocationKPI;
  prevEmmen?: ProdLocationKPI | null;
  prevTilburg?: ProdLocationKPI | null;
  prevTotal?: ProdLocationKPI | null;
}

const SIZE_LABELS: Record<string, string> = {
  small: "Klein",
  medium: "Medium",
  large: "Groot",
  bundle: "Bundel",
};

const isoToDate = (iso: string) => new Date(`${iso}T00:00:00`);
const periodText = (fromIso: string, toIso: string) => {
  const f = isoToDate(fromIso);
  const t = isoToDate(toIso);
  if (f.getFullYear() === t.getFullYear()) {
    if (f.getMonth() === t.getMonth()) return `${f.getDate()} t/m ${fmtDateLong(t)}`;
    return `${f.getDate()} ${MONTHS_FULL[f.getMonth()]} t/m ${fmtDateLong(t)}`;
  }
  return `${fmtDateLong(f)} t/m ${fmtDateLong(t)}`;
};

// ── Gedeelde secties ────────────────────────────────────────────────────────

/** Telt twee lijsten {key, waarde} bij elkaar op. */
function mergeCounts<T extends Record<string, any>>(a: T[], b: T[], key: keyof T, val: keyof T): T[] {
  const map = new Map<string, T>();
  [...a, ...b].forEach((x) => {
    const k = String(x[key]);
    const ex = map.get(k);
    if (ex) map.set(k, { ...ex, [val]: (Number(ex[val]) || 0) + (Number(x[val]) || 0) });
    else map.set(k, { ...x });
  });
  return Array.from(map.values()).sort((p, q) => (Number(q[val]) || 0) - (Number(p[val]) || 0));
}

/**
 * Het totaal op het scherm bevat alleen een top-5 van gastypen/klanten en (vorig jaar) geen
 * verdelingen. Voor de PDF bouwen we het totaal daarom volledig op uit beide locaties.
 */
function mergeLocations(a: ProdLocationKPI, b: ProdLocationKPI, label = "Totaal"): ProdLocationKPI {
  const cyl = a.totalCylinders + b.totalCylinders;
  const orders = a.cylinderOrders + b.cylinderOrders;
  const customers = mergeCounts(a.topCustomers, b.topCustomers, "name", "cylinders").map((c) => ({
    ...c,
    dryIceKg: (a.topCustomers.find((x) => x.name === c.name)?.dryIceKg ?? 0) + (b.topCustomers.find((x) => x.name === c.name)?.dryIceKg ?? 0),
  }));
  const months = a.monthlyBreakdown || b.monthlyBreakdown
    ? Array.from({ length: 12 }, (_, i) => {
        const m = i + 1;
        const ea = a.monthlyBreakdown?.find((x) => x.month === m);
        const eb = b.monthlyBreakdown?.find((x) => x.month === m);
        return { month: m, label: MONTHS_SHORT[i], cylinders: (ea?.cylinders ?? 0) + (eb?.cylinders ?? 0), orders: (ea?.orders ?? 0) + (eb?.orders ?? 0) };
      })
    : undefined;
  return {
    label,
    totalCylinders: cyl,
    cylinderOrders: orders,
    avgCylindersPerOrder: orders > 0 ? Math.round((cyl / orders) * 10) / 10 : 0,
    totalDryIceKg: a.totalDryIceKg + b.totalDryIceKg,
    dryIceOrders: a.dryIceOrders + b.dryIceOrders,
    topCustomers: customers,
    gasTypeDistribution: mergeCounts(a.gasTypeDistribution, b.gasTypeDistribution, "name", "count"),
    sizeDistribution: mergeCounts(a.sizeDistribution, b.sizeDistribution, "size", "count"),
    monthlyBreakdown: months,
  };
}

function normalizeSet<T extends LocSet>(input: T): T {
  return {
    ...input,
    total: mergeLocations(input.emmen, input.tilburg),
    prevTotal: input.prevEmmen && input.prevTilburg ? mergeLocations(input.prevEmmen, input.prevTilburg) : input.prevTotal ?? null,
  };
}

function kpiCards(r: SolReport, s: LocSet, cmpLabel: string) {
  const grand = s.total.totalCylinders;
  const card = (label: string, cur: ProdLocationKPI, prev: ProdLocationKPI | null | undefined, accent: RGB, share: string) => {
    const ch = prev ? pctChange(cur.totalCylinders, prev.totalCylinders) : null;
    return {
      label,
      value: fmt(cur.totalCylinders),
      unit: "cilinders",
      corner: share,
      footnote: prev ? `${cmpLabel}: ${fmt(prev.totalCylinders)}` : undefined,
      delta: prev ? `${fmtPct(ch)}  (${fmtSigned(cur.totalCylinders - prev.totalCylinders)})` : undefined,
      deltaValue: ch,
      accent,
    };
  };
  r.kpiRow([
    card("SOL Emmen", s.emmen, s.prevEmmen, SOL.blue, `Aandeel ${fmtShare(s.emmen.totalCylinders, grand)}`),
    card("SOL Tilburg", s.tilburg, s.prevTilburg, SOL.lightBlue, `Aandeel ${fmtShare(s.tilburg.totalCylinders, grand)}`),
    card("Totaal", s.total, s.prevTotal, SOL.navy, "100,0%"),
  ]);
  r.splitBar([
    { label: "Emmen", value: s.emmen.totalCylinders, color: SOL.blue },
    { label: "Tilburg", value: s.tilburg.totalCylinders, color: SOL.lightBlue },
  ]);
}

function locationOverviewTable(r: SolReport, s: LocSet, opts: { cmpLabel: string; showDryIce: boolean; showAvg: boolean }) {
  const hasPrev = !!s.prevTotal;
  const head = ["Kengetal", "SOL Emmen", "SOL Tilburg", "Totaal", ...(hasPrev ? [`Totaal ${opts.cmpLabel}`, "Verschil %"] : [])];
  const row = (label: string, get: (k: ProdLocationKPI) => number, digits = 0, compare = true) => {
    const cur = get(s.total);
    const prev = s.prevTotal ? get(s.prevTotal) : null;
    return [
      label, fmt(get(s.emmen), digits), fmt(get(s.tilburg), digits), fmt(cur, digits),
      ...(hasPrev ? [compare && prev != null ? fmt(prev, digits) : "-", compare && prev != null ? fmtPct(pctChange(cur, prev)) : "-"] : []),
    ];
  };
  const body: string[][] = [
    row("Gevulde cilinders", (k) => k.totalCylinders),
    row("Productieregels", (k) => k.cylinderOrders),
  ];
  if (opts.showAvg) body.push(row("Gem. cilinders per regel", (k) => k.avgCylindersPerOrder, 1));
  body.push([
    "Aandeel in totaal",
    fmtShare(s.emmen.totalCylinders, s.total.totalCylinders),
    fmtShare(s.tilburg.totalCylinders, s.total.totalCylinders),
    "100,0%",
    ...(hasPrev ? ["", ""] : []),
  ]);
  if (opts.showDryIce) {
    body.push(row("Droogijs orders", (k) => k.dryIceOrders));
    body.push(row("Droogijs (kg)", (k) => k.totalDryIceKg));
  }
  autoTable(r.doc, r.tableDefaults({
    head: [head],
    body,
    columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 52 }, 3: { fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
      if (d.section === "body" && hasPrev && d.column.index === 5) d.cell.styles.textColor = signColor(d.cell.raw);
      if (d.section === "body" && hasPrev && d.column.index === 4) d.cell.styles.textColor = SOL.muted;
    },
  }));
  r.afterTable(8);
}

function gasTypeTable(r: SolReport, s: LocSet, topN: number, cmpLabel: string) {
  const all = [...s.total.gasTypeDistribution].sort((a, b) => b.count - a.count);
  if (!all.length) return;
  const lookup = (list: { name: string; count: number }[] | undefined, name: string) =>
    list?.find((g) => g.name === name)?.count ?? 0;
  const hasPrev = !!s.prevTotal;
  const grand = all.reduce((a, g) => a + g.count, 0);
  const top = all.slice(0, topN);
  const rest = all.slice(topN);
  r.section("Gastypeverdeling", `Top ${top.length} van ${all.length} gastypen, gesorteerd op volume`);
  const head = ["#", "Gastype", "Emmen", "Tilburg", "Totaal", "Aandeel", ...(hasPrev ? [cmpLabel, "Verschil %"] : [])];
  const mk = (rank: string, name: string, e: number, t: number, tot: number, prev: number) => [
    rank, safe(name), fmt(e), fmt(t), fmt(tot), fmtShare(tot, grand),
    ...(hasPrev ? [fmt(prev), fmtPct(pctChange(tot, prev))] : []),
  ];
  const body = top.map((g, i) =>
    mk(String(i + 1), g.name, lookup(s.emmen.gasTypeDistribution, g.name), lookup(s.tilburg.gasTypeDistribution, g.name), g.count, lookup(s.prevTotal?.gasTypeDistribution, g.name))
  );
  const sumBy = (arr: { name: string; count: number }[], f: (n: string) => number) => arr.reduce((a, g) => a + f(g.name), 0);
  if (rest.length) {
    body.push(mk("", `Overige gastypen (${rest.length})`,
      sumBy(rest, (n) => lookup(s.emmen.gasTypeDistribution, n)),
      sumBy(rest, (n) => lookup(s.tilburg.gasTypeDistribution, n)),
      rest.reduce((a, g) => a + g.count, 0),
      sumBy(rest, (n) => lookup(s.prevTotal?.gasTypeDistribution, n))));
  }
  const totalIdx = body.length;
  body.push(mk("", "Totaal",
    sumBy(all, (n) => lookup(s.emmen.gasTypeDistribution, n)),
    sumBy(all, (n) => lookup(s.tilburg.gasTypeDistribution, n)),
    grand,
    (s.prevTotal?.gasTypeDistribution ?? []).reduce((a, g) => a + g.count, 0)));
  autoTable(r.doc, r.tableDefaults({
    head: [head],
    body,
    columnStyles: { 0: { halign: "center", cellWidth: 8, textColor: SOL.muted }, 1: { halign: "left", cellWidth: r.pageW > 250 ? 90 : 58 }, 4: { fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head") {
        if (d.column.index === 1) d.cell.styles.halign = "left";
        if (d.column.index === 0) d.cell.styles.halign = "center";
        return;
      }
      if (d.row.index === totalIdx) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
      else if (rest.length && d.row.index === totalIdx - 1) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
      if (hasPrev && d.column.index === 7) d.cell.styles.textColor = signColor(d.cell.raw);
      if (hasPrev && d.column.index === 6 && d.row.index !== totalIdx) d.cell.styles.textColor = SOL.muted;
    },
  }));
  r.afterTable(8);
}

function sizeTable(r: SolReport, s: LocSet) {
  const sizes = Array.from(new Set([...s.emmen.sizeDistribution, ...s.tilburg.sizeDistribution].map((x) => x.size)));
  if (!sizes.length) return;
  const get = (k: ProdLocationKPI, size: string) => k.sizeDistribution.find((x) => x.size === size)?.count ?? 0;
  const rows = sizes
    .map((size) => ({ size, e: get(s.emmen, size), t: get(s.tilburg, size) }))
    .map((x) => ({ ...x, tot: x.e + x.t }))
    .sort((a, b) => b.tot - a.tot);
  const grand = rows.reduce((a, x) => a + x.tot, 0);
  r.section("Verdeling naar cilindergrootte", "Aantallen gevulde cilinders", 14 + (sizes.length + 1) * 7);
  const body = rows.map((x) => [SIZE_LABELS[x.size] ?? safe(x.size), fmt(x.e), fmt(x.t), fmt(x.tot), fmtShare(x.tot, grand)]);
  body.push(["Totaal", fmt(rows.reduce((a, x) => a + x.e, 0)), fmt(rows.reduce((a, x) => a + x.t, 0)), fmt(grand), "100,0%"]);
  autoTable(r.doc, r.tableDefaults({
    head: [["Cilindergrootte", "Emmen", "Tilburg", "Totaal", "Aandeel"]],
    body,
    columnStyles: { 0: { halign: "left", cellWidth: 60 }, 3: { fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
      if (d.section === "body" && d.row.index === body.length - 1) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
    },
  }));
  r.afterTable(8);
}

function customerTable(r: SolReport, s: LocSet, topN: number, showDryIce: boolean) {
  const list = [...s.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders).slice(0, topN);
  if (!list.length) return;
  const find = (k: ProdLocationKPI, name: string) => k.topCustomers.find((c) => c.name === name)?.cylinders;
  const grand = s.total.totalCylinders;
  r.section("Topklanten", `Top ${list.length} op aantal gevulde cilinders`, 12 + list.length * 7);
  const withDry = showDryIce && list.some((c) => (c.dryIceKg ?? 0) > 0);
  const head = ["#", "Klant", "Emmen", "Tilburg", "Totaal", "Aandeel", ...(withDry ? ["Droogijs (kg)"] : [])];
  const body = list.map((c, i) => [
    String(i + 1), safe(c.name),
    fmt(find(s.emmen, c.name) ?? 0), fmt(find(s.tilburg, c.name) ?? 0),
    fmt(c.cylinders), fmtShare(c.cylinders, grand),
    ...(withDry ? [fmt(c.dryIceKg ?? 0)] : []),
  ]);
  autoTable(r.doc, r.tableDefaults({
    head: [head],
    body,
    columnStyles: { 0: { halign: "center", cellWidth: 8, textColor: SOL.muted }, 1: { halign: "left", cellWidth: r.pageW > 250 ? 100 : 66 }, 4: { fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "left";
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "center";
    },
  }));
  r.afterTable(8);
}

function commonFindings(s: LocSet, cmpLabel: string): string[] {
  const out: string[] = [];
  const grand = s.total.totalCylinders;
  const leader = s.tilburg.totalCylinders >= s.emmen.totalCylinders ? s.tilburg : s.emmen;
  out.push(`In totaal zijn ${fmt(grand)} cilinders gevuld in ${fmt(s.total.cylinderOrders)} productieregels; ${leader.label} realiseert het grootste volume (${fmt(leader.totalCylinders)}, ${fmtShare(leader.totalCylinders, grand)}).`);
  if (s.prevTotal && s.prevTotal.totalCylinders > 0) {
    const ch = pctChange(grand, s.prevTotal.totalCylinders)!;
    const parts = [
      s.prevEmmen ? `Emmen ${fmtPct(pctChange(s.emmen.totalCylinders, s.prevEmmen.totalCylinders))}` : "",
      s.prevTilburg ? `Tilburg ${fmtPct(pctChange(s.tilburg.totalCylinders, s.prevTilburg.totalCylinders))}` : "",
    ].filter(Boolean).join(", ");
    out.push(`Ten opzichte van ${cmpLabel} is het volume ${ch >= 0 ? "gestegen" : "gedaald"} met ${fmtPct(ch)} (${fmtSigned(grand - s.prevTotal.totalCylinders)} cilinders)${parts ? `: ${parts}` : ""}.`);
  }
  const gas = [...s.total.gasTypeDistribution].sort((a, b) => b.count - a.count);
  if (gas.length) {
    const top3 = gas.slice(0, 3);
    out.push(`De drie grootste gastypen (${top3.map((g) => safe(g.name)).join(", ")}) vormen samen ${fmtShare(top3.reduce((a, g) => a + g.count, 0), grand)} van het volume.`);
  }
  const cust = [...s.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders);
  if (cust.length) out.push(`Grootste klant is ${safe(cust[0].name)} met ${fmt(cust[0].cylinders)} cilinders (${fmtShare(cust[0].cylinders, grand)}).`);
  if (s.total.totalDryIceKg > 0) out.push(`Daarnaast is ${fmt(s.total.totalDryIceKg)} kg droogijs geleverd in ${fmt(s.total.dryIceOrders)} orders.`);
  return out;
}

const exclusionNote = (hideDigital?: boolean, hideExternal?: boolean) => {
  const ex = [hideDigital ? "digitale gastypen" : null, hideExternal ? "extern bestelde producten" : null].filter(Boolean);
  return ex.length ? `Uitgesloten van deze rapportage: ${ex.join(" en ")}.` : "Alle gastypen (inclusief digitale en externe) zijn meegenomen.";
};
const SOURCE_NOTE = "Bron: productieregistratie Ramses, gesynchroniseerd naar SOL Planner. Aantallen betreffen geregistreerde gevulde cilinders; een productieregel is een registratieregel per product, klant en dag.";

// ════════════════════════════════════════════════════════════════════════════
// MAANDRAPPORTAGE
// ════════════════════════════════════════════════════════════════════════════

export interface MonthlyReportPdfInput extends LocSet {
  selectedMonth: string; // yyyy-MM
  trendMode: "prev_month" | "prev_year" | "ytd";
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
  toggles: { cylinders: boolean; efficiency: boolean; avgPerOrder: boolean; gasTypes: boolean; sizeDistribution: boolean; dryIce: boolean; topCustomers: boolean };
  hideDigital?: boolean;
  hideExternal?: boolean;
  generatedAt?: Date;
}

export async function generateMonthlyReportPDF(rawInput: MonthlyReportPdfInput): Promise<void> {
  const input = normalizeSet(rawInput);
  const [y, m] = input.selectedMonth.split("-").map(Number);
  const monthName = `${MONTHS_FULL[m - 1]} ${y}`;
  const isYtd = input.trendMode === "ytd";
  const prevFrom = isoToDate(input.prevFromDate);
  const cmpLabel =
    input.trendMode === "prev_month" ? `${MONTHS_FULL[prevFrom.getMonth()]} ${prevFrom.getFullYear()}`
      : input.trendMode === "prev_year" ? `${MONTHS_FULL[prevFrom.getMonth()]} ${prevFrom.getFullYear()}`
        : `YTD ${prevFrom.getFullYear()}`;
  const cmpShort = input.trendMode === "ytd" ? String(prevFrom.getFullYear()) : `${MONTHS_SHORT[prevFrom.getMonth()]} ${prevFrom.getFullYear()}`;
  const now = input.generatedAt ?? new Date();
  const running = now.getFullYear() === y && now.getMonth() + 1 === m;

  const r = await new SolReport({
    orientation: "portrait",
    runningTitle: `Maandrapportage productie - ${monthName}`,
    runningRight: "SOL Emmen  |  SOL Tilburg",
    generatedAt: now,
  }).init();

  r.titleBlock(
    `Maandrapportage productie ${monthName}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${isYtd ? " (year-to-date)" : ""}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Periode", isYtd ? `YTD t/m ${MONTHS_SHORT[m - 1]} ${y}` : monthName],
      ["Vergelijking", cmpLabel],
    ]
  );

  r.section("Kerncijfers", `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}`);
  kpiCards(r, input, cmpShort);

  r.section("Belangrijkste bevindingen");
  const findings = commonFindings(input, cmpLabel);
  if (running) findings.push(`Let op: ${monthName} is de lopende maand; de registratie is nog onvolledig.`);
  r.bullets(findings);

  r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode");
  locationOverviewTable(r, input, { cmpLabel: cmpShort, showDryIce: input.toggles.dryIce, showAvg: input.toggles.avgPerOrder });

  if (input.toggles.gasTypes) gasTypeTable(r, input, 12, cmpShort);
  if (input.toggles.sizeDistribution) sizeTable(r, input);
  if (input.toggles.topCustomers) customerTable(r, input, 10, input.toggles.dryIce);

  r.notes("Toelichting en definities", [
    SOURCE_NOTE,
    `Vergelijkingsperiode: ${periodText(input.prevFromDate, input.prevToDate)} (${input.trendMode === "prev_month" ? "vorige maand" : input.trendMode === "prev_year" ? "dezelfde maand vorig jaar" : "dezelfde periode vorig jaar"}).`,
    "Het locatie-aandeel zegt niets over capaciteit, omzet of efficiency; beide locaties kunnen een ander productassortiment hebben.",
    exclusionNote(input.hideDigital, input.hideExternal),
  ]);

  r.save(`SOL_Maandrapportage_${input.selectedMonth}${isYtd ? "_YTD" : ""}.pdf`);
}

// ════════════════════════════════════════════════════════════════════════════
// JAARRAPPORTAGE
// ════════════════════════════════════════════════════════════════════════════

export interface YearlyReportPdfInput extends LocSet {
  year: number;
  ytdMode: boolean;
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
  toggles: { cylinders: boolean; monthly: boolean; avgPerOrder: boolean; gasTypes: boolean; sizeDistribution: boolean; dryIce: boolean; topCustomers: boolean; multiYearTrend: boolean; newCustomers?: boolean; targets: boolean };
  targets?: { emmen: number; tilburg: number };
  multiYear?: { year: number; emmen: number; tilburg: number; total: number }[];
  hideDigital?: boolean;
  hideExternal?: boolean;
  generatedAt?: Date;
}

export async function generateYearlyReportPDF(rawInput: YearlyReportPdfInput): Promise<void> {
  const input = normalizeSet(rawInput);
  const { year, ytdMode } = input;
  const prevYear = year - 1;
  const now = input.generatedAt ?? new Date();
  const toD = isoToDate(input.toDate);
  const lastMonth = ytdMode ? toD.getMonth() + 1 : 12;
  const tgtE = input.targets?.emmen ?? 0;
  const tgtT = input.targets?.tilburg ?? 0;
  const tgtTotal = tgtE + tgtT;
  const showTargets = input.toggles.targets && tgtTotal > 0;

  const r = await new SolReport({
    orientation: "landscape",
    runningTitle: `Jaarrapportage productie ${year}${ytdMode ? " (YTD)" : ""}`,
    runningRight: "SOL Emmen  |  SOL Tilburg",
    generatedAt: now,
  }).init();

  r.titleBlock(
    `Jaarrapportage productie ${year}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${ytdMode ? " (year-to-date)" : ""}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Rapportjaar", `${year}${ytdMode ? " (YTD)" : ""}`],
      ["Vergelijking", input.prevTotal ? `${prevYear}${ytdMode ? " (YTD)" : ""}` : "geen"],
    ]
  );

  // ── Kerncijfers ──
  r.section("Kerncijfers", input.prevTotal ? `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}` : undefined);
  kpiCards(r, input, String(prevYear));

  // ── Bevindingen ──
  r.section("Belangrijkste bevindingen");
  const findings = commonFindings(input, String(prevYear));
  const months = (input.total.monthlyBreakdown ?? []).filter((x) => x.month <= lastMonth);
  if (months.length) {
    const best = months.reduce((a, b) => (b.cylinders > a.cylinders ? b : a));
    findings.splice(2, 0, `De drukste maand was ${MONTHS_FULL[best.month - 1]} met ${fmt(best.cylinders)} cilinders.`);
  }
  if (showTargets) {
    const expected = ytdMode ? tgtTotal * (dayOfYear(toD) / daysInYear(year)) : tgtTotal;
    const real = input.total.totalCylinders;
    findings.push(`Doelstelling ${year}: ${fmt(tgtTotal)} cilinders. Gerealiseerd ${fmtShare(real, tgtTotal)} van het jaardoel${ytdMode ? `; naar rato van de verstreken tijd ligt de productie ${real >= expected ? "op of boven" : "onder"} schema (${fmtSigned(Math.round(real - expected))} cilinders)` : ""}.`);
  }
  r.bullets(findings);

  // ── Overzicht per locatie ──
  r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode");
  locationOverviewTable(r, input, { cmpLabel: String(prevYear), showDryIce: input.toggles.dryIce, showAvg: input.toggles.avgPerOrder });

  const yearNotes = [
    SOURCE_NOTE,
    ytdMode
      ? `Year-to-date: beide jaren worden vergeleken tot en met dezelfde kalenderdag (${toD.getDate()} ${MONTHS_FULL[toD.getMonth()]}). De lopende maand is daardoor onvolledig.`
      : "Volledig kalenderjaar: alle maanden van het gekozen jaar zijn meegenomen.",
    showTargets ? `Doelstellingen ${year}: Emmen ${fmt(tgtE)}, Tilburg ${fmt(tgtT)} cilinders (maanddoel = jaardoel / 12).` : "",
    exclusionNote(input.hideDigital, input.hideExternal),
  ];
  // Toelichting bij voorkeur op pagina 1 (onder het overzicht) als daar ruimte is.
  let notesDone = false;
  if (r.y + r.notesHeight(yearNotes) <= r.bottomLimit) {
    r.notes("Toelichting en definities", yearNotes);
    notesDone = true;
  }
  if (input.toggles.monthly && months.length) {
    r.addPage();
    const hasPrev = !!input.prevTotal?.monthlyBreakdown?.length;
    r.section("Cilinders per maand", hasPrev ? `${year} (donker) vs ${prevYear} (licht)` : String(year), 80);
    const mv = (k: ProdLocationKPI | null | undefined) => months.map((mm) => k?.monthlyBreakdown?.find((x) => x.month === mm.month)?.cylinders ?? 0);
    const series = hasPrev
      ? [
          { label: `Emmen ${prevYear}`, color: SOL.blueTint, values: mv(input.prevEmmen) },
          { label: `Emmen ${year}`, color: SOL.blue, values: mv(input.emmen) },
          { label: `Tilburg ${prevYear}`, color: SOL.lightBlueTint, values: mv(input.prevTilburg) },
          { label: `Tilburg ${year}`, color: SOL.lightBlue, values: mv(input.tilburg) },
        ]
      : [
          { label: `Emmen ${year}`, color: SOL.blue, values: mv(input.emmen) },
          { label: `Tilburg ${year}`, color: SOL.lightBlue, values: mv(input.tilburg) },
        ];
    r.barChart({ height: 72, categories: months.map((mm) => MONTHS_SHORT[mm.month - 1]), series });
    r.y += 2;

    const head = ["", ...months.map((mm) => MONTHS_SHORT[mm.month - 1]), "Totaal"];
    type Kind = "cur" | "prev" | "delta" | "target";
    const rows: { kind: Kind; total: boolean; cells: string[] }[] = [];
    const block = (label: string, cur: ProdLocationKPI, prev: ProdLocationKPI | null | undefined, isTotal: boolean, target: number) => {
      const c = mv(cur);
      const p = mv(prev);
      const cs = c.reduce((a, b) => a + b, 0);
      const ps = p.reduce((a, b) => a + b, 0);
      rows.push({ kind: "cur", total: isTotal, cells: [`${label} ${year}`, ...c.map((v) => fmt(v)), fmt(cs)] });
      if (hasPrev) {
        rows.push({ kind: "prev", total: isTotal, cells: [`${label} ${prevYear}`, ...p.map((v) => fmt(v)), fmt(ps)] });
        rows.push({ kind: "delta", total: isTotal, cells: ["Verschil %", ...c.map((v, i) => fmtPct(pctChange(v, p[i]))), fmtPct(pctChange(cs, ps))] });
      }
      if (showTargets && target > 0) {
        const mt = target / 12;
        rows.push({ kind: "target", total: isTotal, cells: ["Realisatie doel", ...c.map((v) => fmtShare(v, mt)), fmtShare(cs, (target * months.length) / 12)] });
      }
    };
    block("Emmen", input.emmen, input.prevEmmen, false, tgtE);
    block("Tilburg", input.tilburg, input.prevTilburg, false, tgtT);
    block("Totaal", input.total, input.prevTotal, true, tgtTotal);
    autoTable(r.doc, r.tableDefaults({
      head: [head],
      body: rows.map((x) => x.cells),
      alternateRowStyles: {},
      styles: { font: "helvetica", fontSize: 7.8, cellPadding: { top: 1.5, bottom: 1.5, left: 1.3, right: 1.3 }, textColor: SOL.text, halign: "right" },
      columnStyles: { 0: { halign: "left", cellWidth: 30, fontStyle: "bold" }, [head.length - 1]: { fontStyle: "bold", fillColor: SOL.panel } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section !== "body") return;
        const row = rows[d.row.index];
        if (row.total) d.cell.styles.fillColor = SOL.totalRow;
        if (row.kind === "prev" || row.kind === "target") {
          d.cell.styles.textColor = SOL.muted;
          if (d.column.index === 0) d.cell.styles.fontStyle = "normal";
        }
        if (row.kind === "delta") {
          d.cell.styles.fontSize = 7.3;
          if (d.column.index === 0) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
          else d.cell.styles.textColor = signColor(d.cell.raw);
        }
        if (row.kind === "cur" && row.total) d.cell.styles.fontStyle = "bold";
      },
    }));
    r.afterTable(8);
  }

  // ── Detailtabellen ──
  if (input.toggles.gasTypes) { r.addPage(); gasTypeTable(r, input, 15, String(prevYear)); }
  if (input.toggles.topCustomers) customerTable(r, input, 10, input.toggles.dryIce);
  if (input.toggles.sizeDistribution) sizeTable(r, input);

  // ── Meerjarentrend ──
  const trend = (input.multiYear ?? []).filter((t) => t.total > 0).sort((a, b) => a.year - b.year);
  if (input.toggles.multiYearTrend && trend.length > 1) {
    r.section("Meerjarentrend", "Volledige kalenderjaren; lopend jaar t/m vandaag", 40);
    const body = trend.map((t, i) => {
      const prev = i > 0 ? trend[i - 1] : null;
      const running = ytdMode && t.year === year && year === now.getFullYear();
      return [running ? `${t.year} (lopend)` : String(t.year), fmt(t.emmen), fmt(t.tilburg), fmt(t.total), running ? "lopend jaar" : prev ? fmtPct(pctChange(t.total, prev.total)) : "-", fmtShare(t.emmen, t.total), fmtShare(t.tilburg, t.total)];
    });
    autoTable(r.doc, r.tableDefaults({
      head: [["Jaar", "Emmen", "Tilburg", "Totaal", "Groei t.o.v. vorig jaar", "Aandeel Emmen", "Aandeel Tilburg"]],
      body,
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 26 }, 3: { fontStyle: "bold" } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
      },
    }));
    r.afterTable(8);
  }

  if (!notesDone) r.notes("Toelichting en definities", yearNotes);

  r.save(`SOL_Jaarrapportage_${year}${ytdMode ? "_YTD" : ""}.pdf`);
}

function dayOfYear(d: Date) {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}
function daysInYear(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
}
