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

export interface ReportPressureSplit {
  p200: number;
  p300: number;
  prevP200: number;
  prevP300: number;
  top300Products: { name: string; count: number; prevCount?: number }[];
}

function pressureFindingBullet(
  split: ReportPressureSplit | undefined,
  pressureFilter: "all" | "200" | "300" | undefined,
  cmpLabel: string,
): string | null {
  if (!split || split.p300 <= 0 || (pressureFilter && pressureFilter !== "all")) return null;
  const { p200, p300, prevP300 } = split;
  const pTot = p200 + p300;
  const p300Delta = prevP300 > 0 ? pctChange(p300, prevP300) : null;
  return `Drukverdeling: ${fmt(p300)} cilinders (${fmtShare(p300, pTot)}) zijn gevuld op 300 bar (uitsluitend in SOL Emmen)${p300Delta != null ? `, een ${p300Delta >= 0 ? "groei" : "daling"} van ${fmtPct(p300Delta)} (${fmtSigned(p300 - prevP300)}) t.o.v. ${cmpLabel}` : ""}; overige ${fmt(p200)} cilinders (${fmtShare(p200, pTot)}) betreffen 200 bar.`;
}

function pressureTable(
  r: SolReport,
  split: ReportPressureSplit | undefined,
  pressureFilter: "all" | "200" | "300" | undefined,
  cmpShort: string,
) {
  if (!split || split.p300 <= 0 || (pressureFilter && pressureFilter !== "all")) return;
  const { p200, p300, prevP200, prevP300, top300Products } = split;
  const pTotal = p200 + p300;
  const prevPTotal = prevP200 + prevP300;
  const top300Summary = top300Products
    .slice(0, 3)
    .map((item) => `${safe(item.name)} (${fmt(item.count)})`)
    .join(", ");
  r.section(
    "Drukverdeling (200 bar vs. 300 bar)",
    "Alle 300 bar cilinders en pakketten worden uitsluitend in SOL Emmen gevuld",
    34,
  );
  const pRows: string[][] = [
    [
      "200 bar",
      fmt(p200),
      fmtShare(p200, pTotal),
      prevP200 > 0 ? fmt(prevP200) : "-",
      prevP200 > 0 ? fmtPct(pctChange(p200, prevP200)) : "-",
      "Reguliere cilinders & pakketten (Emmen + Tilburg)",
    ],
    [
      "300 bar",
      fmt(p300),
      fmtShare(p300, pTotal),
      prevP300 > 0 ? fmt(prevP300) : "-",
      prevP300 > 0 ? fmtPct(pctChange(p300, prevP300)) : "-",
      top300Summary || "Uitsluitend SOL Emmen",
    ],
    [
      "Totaal",
      fmt(pTotal),
      "100,0%",
      prevPTotal > 0 ? fmt(prevPTotal) : "-",
      prevPTotal > 0 ? fmtPct(pctChange(pTotal, prevPTotal)) : "-",
      "",
    ],
  ];
  autoTable(
    r.doc,
    r.tableDefaults({
      head: [["Drukklasse", "Cilinders", "Aandeel", `Vorig (${cmpShort})`, "Verschil %", "Toelichting / topproducten"]],
      body: pRows,
      columnStyles: {
        0: { halign: "left", fontStyle: "bold", cellWidth: 24 },
        1: { fontStyle: "bold", cellWidth: 22 },
        2: { cellWidth: 19 },
        3: { cellWidth: 22 },
        4: { cellWidth: 21 },
        5: { halign: "left" },
      },
      didParseCell: (d) => {
        if (d.section === "head" && (d.column.index === 0 || d.column.index === 5)) {
          d.cell.styles.halign = "left";
        }
        if (d.section === "body" && d.row.index === 2) {
          d.cell.styles.fillColor = SOL.totalRow;
          d.cell.styles.fontStyle = "bold";
        }
        if (d.section === "body" && d.column.index === 4) {
          d.cell.styles.textColor = signColor(d.cell.raw);
        }
        if (d.section === "body" && d.column.index === 3 && d.row.index !== 2) {
          d.cell.styles.textColor = SOL.muted;
        }
      },
    }),
  );
  r.afterTable(6);
}

const exclusionNote = (hideDigital?: boolean, hideExternal?: boolean, pressureFilter?: "all" | "200" | "300") => {
  const ex = [hideDigital ? "digitale gastypen" : null, hideExternal ? "extern bestelde producten" : null].filter(Boolean);
  const base = ex.length ? `Uitgesloten van deze rapportage: ${ex.join(" en ")}.` : "Alle gastypen (inclusief digitale en externe) zijn meegenomen.";
  if (pressureFilter && pressureFilter !== "all") {
    return `${base} Gefilterd op vuldruk: uitsluitend ${pressureFilter} bar.`;
  }
  return base;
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
  pressureFilter?: "all" | "200" | "300";
  pressureSplit?: ReportPressureSplit;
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
  const pFilterLabel = input.pressureFilter && input.pressureFilter !== "all" ? ` · ${input.pressureFilter} bar` : "";

  const r = await new SolReport({
    orientation: "portrait",
    runningTitle: `Maandrapportage productie - ${monthName}${pFilterLabel}`,
    runningRight: "SOL Emmen  |  SOL Tilburg",
    generatedAt: now,
  }).init();

  r.titleBlock(
    `Maandrapportage productie ${monthName}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${isYtd ? " (year-to-date)" : ""}${pFilterLabel}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Periode", isYtd ? `YTD t/m ${MONTHS_SHORT[m - 1]} ${y}` : monthName],
      ["Vergelijking", cmpLabel],
      ...(input.pressureFilter && input.pressureFilter !== "all" ? [["Drukfilter", `${input.pressureFilter} bar`] as [string, string]] : []),
    ]
  );

  r.section("Kerncijfers", `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}`);
  kpiCards(r, input, cmpShort);

  r.section("Belangrijkste bevindingen");
  const findings = commonFindings(input, cmpLabel);
  const pBullet = pressureFindingBullet(input.pressureSplit, input.pressureFilter, cmpLabel);
  if (pBullet) findings.push(pBullet);
  if (running) findings.push(`Let op: ${monthName} is de lopende maand; de registratie is nog onvolledig.`);
  r.bullets(findings);

  r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode");
  locationOverviewTable(r, input, { cmpLabel: cmpShort, showDryIce: input.toggles.dryIce, showAvg: input.toggles.avgPerOrder });
  pressureTable(r, input.pressureSplit, input.pressureFilter, cmpShort);

  if (input.toggles.gasTypes) gasTypeTable(r, input, 12, cmpShort);
  if (input.toggles.sizeDistribution) sizeTable(r, input);
  if (input.toggles.topCustomers) customerTable(r, input, 10, input.toggles.dryIce);

  r.notes("Toelichting en definities", [
    SOURCE_NOTE,
    `Vergelijkingsperiode: ${periodText(input.prevFromDate, input.prevToDate)} (${input.trendMode === "prev_month" ? "vorige maand" : input.trendMode === "prev_year" ? "dezelfde maand vorig jaar" : "dezelfde periode vorig jaar"}).`,
    "Het locatie-aandeel zegt niets over capaciteit, omzet of efficiency; beide locaties kunnen een ander productassortiment hebben.",
    exclusionNote(input.hideDigital, input.hideExternal, input.pressureFilter),
  ]);

  const pSlug = input.pressureFilter && input.pressureFilter !== "all" ? `_${input.pressureFilter}bar` : "";
  r.save(`SOL_Maandrapportage_${input.selectedMonth}${isYtd ? "_YTD" : ""}${pSlug}.pdf`);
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
  pressureFilter?: "all" | "200" | "300";
  pressureSplit?: ReportPressureSplit;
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
  const pFilterLabel = input.pressureFilter && input.pressureFilter !== "all" ? ` · ${input.pressureFilter} bar` : "";

  const r = await new SolReport({
    orientation: "landscape",
    runningTitle: `Jaarrapportage productie ${year}${ytdMode ? " (YTD)" : ""}${pFilterLabel}`,
    runningRight: "SOL Emmen  |  SOL Tilburg",
    generatedAt: now,
  }).init();

  r.titleBlock(
    `Jaarrapportage productie ${year}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${ytdMode ? " (year-to-date)" : ""}${pFilterLabel}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Rapportjaar", `${year}${ytdMode ? " (YTD)" : ""}`],
      ["Vergelijking", input.prevTotal ? `${prevYear}${ytdMode ? " (YTD)" : ""}` : "geen"],
      ...(input.pressureFilter && input.pressureFilter !== "all" ? [["Drukfilter", `${input.pressureFilter} bar`] as [string, string]] : []),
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
  const pBullet = pressureFindingBullet(input.pressureSplit, input.pressureFilter, String(prevYear));
  if (pBullet) findings.push(pBullet);
  if (showTargets) {
    const expected = ytdMode ? tgtTotal * (dayOfYear(toD) / daysInYear(year)) : tgtTotal;
    const real = input.total.totalCylinders;
    findings.push(`Doelstelling ${year}: ${fmt(tgtTotal)} cilinders. Gerealiseerd ${fmtShare(real, tgtTotal)} van het jaardoel${ytdMode ? `; naar rato van de verstreken tijd ligt de productie ${real >= expected ? "op of boven" : "onder"} schema (${fmtSigned(Math.round(real - expected))} cilinders)` : ""}.`);
  }
  r.bullets(findings);

  // ── Overzicht per locatie ──
  r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode");
  locationOverviewTable(r, input, { cmpLabel: String(prevYear), showDryIce: input.toggles.dryIce, showAvg: input.toggles.avgPerOrder });
  pressureTable(r, input.pressureSplit, input.pressureFilter, String(prevYear));

  const yearNotes = [
    SOURCE_NOTE,
    ytdMode
      ? `Year-to-date: beide jaren worden vergeleken tot en met dezelfde kalenderdag (${toD.getDate()} ${MONTHS_FULL[toD.getMonth()]}). De lopende maand is daardoor onvolledig.`
      : "Volledig kalenderjaar: alle maanden van het gekozen jaar zijn meegenomen.",
    showTargets ? `Doelstellingen ${year}: Emmen ${fmt(tgtE)}, Tilburg ${fmt(tgtT)} cilinders (maanddoel = jaardoel / 12).` : "",
    exclusionNote(input.hideDigital, input.hideExternal, input.pressureFilter),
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

  const pSlug = input.pressureFilter && input.pressureFilter !== "all" ? `_${input.pressureFilter}bar` : "";
  r.save(`SOL_Jaarrapportage_${year}${ytdMode ? "_YTD" : ""}${pSlug}.pdf`);
}

// ════════════════════════════════════════════════════════════════════════════
// DIRECTIERAPPORTAGE OVERZICHT (OVERZICHT TAB)
// ════════════════════════════════════════════════════════════════════════════

export interface DailyLocationPoint {
  date: string;
  emmen: number;
  tilburg: number;
  emmenOrders?: number;
  tilburgOrders?: number;
}

export interface WeekdayLocationLoad {
  dayIndex: number;
  shortLabel: string;
  fullLabel: string;
  emmenTotal: number;
  emmenDays: number;
  emmenAvg: number;
  tilburgTotal: number;
  tilburgDays: number;
  tilburgAvg: number;
  combinedTotal: number;
  combinedDays: number;
  combinedAvg: number;
  sharePct: number;
}

export interface SiteDayLoadSummary {
  label: string;
  activeDays: number;
  total: number;
  avgPerActiveDay: number;
  medianPerActiveDay: number;
  p90PerActiveDay: number;
  peakDate: string | null;
  peakCount: number;
  minPositiveDate: string | null;
  minPositiveCount: number;
}

export interface PeakDayRow {
  date: string;
  weekdayShort: string;
  emmen: number;
  tilburg: number;
  total: number;
  totalOrders: number;
}

export interface DailyLocationAnalysis {
  weekdays: WeekdayLocationLoad[];
  busiestWeekday: WeekdayLocationLoad | null;
  quietestWeekday: WeekdayLocationLoad | null;
  emmen: SiteDayLoadSummary;
  tilburg: SiteDayLoadSummary;
  total: SiteDayLoadSummary;
  topPeakDays: PeakDayRow[];
}

const WEEKDAY_META: { dayIndex: number; shortLabel: string; fullLabel: string }[] = [
  { dayIndex: 1, shortLabel: "Ma", fullLabel: "Maandag" },
  { dayIndex: 2, shortLabel: "Di", fullLabel: "Dinsdag" },
  { dayIndex: 3, shortLabel: "Wo", fullLabel: "Woensdag" },
  { dayIndex: 4, shortLabel: "Do", fullLabel: "Donderdag" },
  { dayIndex: 5, shortLabel: "Vr", fullLabel: "Vrijdag" },
  { dayIndex: 6, shortLabel: "Za", fullLabel: "Zaterdag" },
  { dayIndex: 0, shortLabel: "Zo", fullLabel: "Zondag" },
];

function percentileSorted(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = Math.min(sortedAsc.length - 1, Math.max(0, Math.ceil(p * sortedAsc.length) - 1));
  return sortedAsc[idx];
}

function summarizeSiteDays(
  label: string,
  entries: { date: string; value: number }[],
): SiteDayLoadSummary {
  const positive = entries.filter((e) => e.value > 0);
  if (positive.length === 0) {
    return {
      label,
      activeDays: 0,
      total: 0,
      avgPerActiveDay: 0,
      medianPerActiveDay: 0,
      p90PerActiveDay: 0,
      peakDate: null,
      peakCount: 0,
      minPositiveDate: null,
      minPositiveCount: 0,
    };
  }
  const total = positive.reduce((s, e) => s + e.value, 0);
  const sortedVals = positive.map((e) => e.value).sort((a, b) => a - b);
  const mid = Math.floor(sortedVals.length / 2);
  const median =
    sortedVals.length % 2 === 1
      ? sortedVals[mid]
      : Math.round((sortedVals[mid - 1] + sortedVals[mid]) / 2);
  let peak = positive[0];
  let minPos = positive[0];
  for (const item of positive) {
    if (item.value > peak.value) peak = item;
    if (item.value < minPos.value) minPos = item;
  }
  return {
    label,
    activeDays: positive.length,
    total,
    avgPerActiveDay: Math.round(total / positive.length),
    medianPerActiveDay: median,
    p90PerActiveDay: percentileSorted(sortedVals, 0.9),
    peakDate: peak.date,
    peakCount: peak.value,
    minPositiveDate: minPos.date,
    minPositiveCount: minPos.value,
  };
}

/**
 * Analyseert productie per weekdag en piekdagen per vestiging (SOL Emmen / SOL Tilburg / Totaal).
 */
export function computeDailyLocationStats(points: DailyLocationPoint[]): DailyLocationAnalysis {
  const normalized = points
    .filter((p) => p.date && (p.emmen > 0 || p.tilburg > 0))
    .map((p) => ({
      date: p.date,
      emmen: Math.max(0, Number(p.emmen) || 0),
      tilburg: Math.max(0, Number(p.tilburg) || 0),
      total: Math.max(0, Number(p.emmen) || 0) + Math.max(0, Number(p.tilburg) || 0),
      totalOrders: (Number(p.emmenOrders) || 0) + (Number(p.tilburgOrders) || 0),
      dayIndex: isoToDate(p.date).getDay(),
    }));

  const grandTotal = normalized.reduce((s, p) => s + p.total, 0);
  const allWeekdays: WeekdayLocationLoad[] = WEEKDAY_META.map((meta) => {
    const dayRows = normalized.filter((r) => r.dayIndex === meta.dayIndex);
    const emmenRows = dayRows.filter((r) => r.emmen > 0);
    const tilburgRows = dayRows.filter((r) => r.tilburg > 0);
    const emmenTotal = emmenRows.reduce((s, r) => s + r.emmen, 0);
    const tilburgTotal = tilburgRows.reduce((s, r) => s + r.tilburg, 0);
    const combinedTotal = emmenTotal + tilburgTotal;
    const combinedDays = dayRows.length;
    return {
      dayIndex: meta.dayIndex,
      shortLabel: meta.shortLabel,
      fullLabel: meta.fullLabel,
      emmenTotal,
      emmenDays: emmenRows.length,
      emmenAvg: emmenRows.length > 0 ? Math.round(emmenTotal / emmenRows.length) : 0,
      tilburgTotal,
      tilburgDays: tilburgRows.length,
      tilburgAvg: tilburgRows.length > 0 ? Math.round(tilburgTotal / tilburgRows.length) : 0,
      combinedTotal,
      combinedDays,
      combinedAvg: combinedDays > 0 ? Math.round(combinedTotal / combinedDays) : 0,
      sharePct: grandTotal > 0 ? (combinedTotal / grandTotal) * 100 : 0,
    };
  });

  // Altijd Ma-Vr tonen; Za/Zo alleen als er daadwerkelijk productie is geregistreerd
  const weekdays = allWeekdays.filter(
    (w) => (w.dayIndex >= 1 && w.dayIndex <= 5) || w.combinedTotal > 0,
  );

  const workdaysWithVolume = weekdays.filter((w) => w.dayIndex >= 1 && w.dayIndex <= 5 && w.combinedAvg > 0);
  const busiestWeekday =
    workdaysWithVolume.length > 0
      ? workdaysWithVolume.reduce((best, cur) => (cur.combinedAvg > best.combinedAvg ? cur : best))
      : null;
  const quietestWeekday =
    workdaysWithVolume.length > 0
      ? workdaysWithVolume.reduce((low, cur) => (cur.combinedAvg < low.combinedAvg ? cur : low))
      : null;

  const weekdayShortByIndex = new Map(WEEKDAY_META.map((w) => [w.dayIndex, w.shortLabel]));
  const topPeakDays: PeakDayRow[] = [...normalized]
    .sort((a, b) => b.total - a.total)
    .slice(0, 5)
    .map((p) => ({
      date: p.date,
      weekdayShort: weekdayShortByIndex.get(p.dayIndex) || "",
      emmen: p.emmen,
      tilburg: p.tilburg,
      total: p.total,
      totalOrders: p.totalOrders,
    }));

  return {
    weekdays,
    busiestWeekday,
    quietestWeekday,
    emmen: summarizeSiteDays("SOL Emmen", normalized.map((p) => ({ date: p.date, value: p.emmen }))),
    tilburg: summarizeSiteDays("SOL Tilburg", normalized.map((p) => ({ date: p.date, value: p.tilburg }))),
    total: summarizeSiteDays("Totaal", normalized.map((p) => ({ date: p.date, value: p.total }))),
    topPeakDays,
  };
}

export function computeQuarterlySeries(
  monthlySeries: { month: number; emmen: number; tilburg: number; total: number; prevTotal: number }[],
) {
  return [1, 2, 3, 4]
    .map((q) => {
      const slice = monthlySeries.filter((m) => Math.ceil(m.month / 3) === q);
      return {
        label: `Q${q}`,
        emmen: slice.reduce((s, m) => s + m.emmen, 0),
        tilburg: slice.reduce((s, m) => s + m.tilburg, 0),
        total: slice.reduce((s, m) => s + m.total, 0),
        prevTotal: slice.reduce((s, m) => s + m.prevTotal, 0),
      };
    })
    .filter((q) => q.total > 0 || q.prevTotal > 0);
}

export interface OverviewReportPdfInput {
  location: "all" | "sol_emmen" | "sol_tilburg";
  locationLabel: string;
  fromDate: string;
  toDate: string;
  prevFromDate: string;
  prevToDate: string;
  comparisonLabel: string;
  isYtd: boolean;
  hideDigital?: boolean;
  hideExternal?: boolean;
  cylinders: number;
  prevCylinders: number;
  cylinderOrders: number;
  prevCylinderOrders: number;
  emmenCylinders: number;
  tilburgCylinders: number;
  prevEmmenCylinders: number;
  prevTilburgCylinders: number;
  dryIceKg: number;
  prevDryIceKg: number;
  dryIceOrders: number;
  dryIceCompleted: number;
  dryIcePlanned: number;
  activeCustomers: number;
  avgPerWorkday: number;
  prevAvgPerWorkday: number;
  workdaysCount: number;
  monthlySeries: {
    month: number;
    label: string;
    emmen: number;
    tilburg: number;
    total: number;
    prevTotal: number;
  }[];
  dailyLocationSeries?: DailyLocationPoint[];
  gasTypes: {
    name: string;
    emmenCount?: number;
    tilburgCount?: number;
    count: number;
    prevCount: number;
  }[];
  sizes: { size: string; count: number }[];
  topCustomers: { name: string; cylinders: number }[];
  digitalCount?: number;
  physicalCount?: number;
  pressureFilter?: "all" | "200" | "300";
  pressureSplit?: {
    p200: number;
    p300: number;
    prevP200: number;
    prevP300: number;
    top300Products: { name: string; count: number; prevCount: number }[];
  };
  generatedAt?: Date;
  logoOverride?: { data: string; ratio: number } | null;
  whiteLogoOverride?: { data: string; ratio: number } | null;
  returnBuffer?: boolean;
}

export async function generateOverviewReportPDF(
  input: OverviewReportPdfInput,
): Promise<ArrayBuffer | void> {
  const now = input.generatedAt ?? new Date();
  const isAll = input.location === "all";
  const showDryIce = input.location !== "sol_tilburg";
  const avgPerRule = input.cylinderOrders > 0 ? input.cylinders / input.cylinderOrders : 0;
  const pacePct = input.prevCylinders > 0 ? Math.round((input.cylinders / input.prevCylinders) * 100) : null;
  const cylDelta = pctChange(input.cylinders, input.prevCylinders);
  const wdDelta = pctChange(input.avgPerWorkday, input.prevAvgPerWorkday);
  const dryDelta = input.prevDryIceKg > 0 ? pctChange(input.dryIceKg, input.prevDryIceKg) : null;
  const fromYear = isoToDate(input.fromDate).getFullYear();
  const prevYear = isoToDate(input.prevFromDate).getFullYear();
  const cmpShort = fromYear !== prevYear ? String(prevYear) : "Vorig";

  const r = await new SolReport({
    orientation: "landscape",
    runningTitle: `Directierapportage productie - ${periodText(input.fromDate, input.toDate)}`,
    runningRight: input.locationLabel,
    generatedAt: now,
    logoOverride: input.logoOverride,
    whiteLogoOverride: input.whiteLogoOverride,
  }).init();

  const dailyStats =
    input.dailyLocationSeries && input.dailyLocationSeries.length > 0
      ? computeDailyLocationStats(input.dailyLocationSeries)
      : null;

  const baseScopeBadge = input.hideExternal
    ? "Interne productie (excl. extern)"
    : "Incl. externe producten";
  const scopeBadge =
    input.pressureFilter && input.pressureFilter !== "all"
      ? `${baseScopeBadge} · ${input.pressureFilter} bar`
      : baseScopeBadge;

  r.corporateBanner(
    "Directierapportage Productie",
    `${input.locationLabel}  |  ${periodText(input.fromDate, input.toDate)}${input.isYtd ? " (year-to-date)" : ""}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Vergelijking", periodText(input.prevFromDate, input.prevToDate)],
      ["Scope", scopeBadge],
      ["Productiedagen", dailyStats ? `${fmt(dailyStats.total.activeDays)} dgn` : `${fmt(input.workdaysCount)} werkdgn`],
    ],
  );

  // ── 1. Kerncijfers (4 directiekaarten) ──
  r.section("Kerncijfers", `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}`);
  const cards = [
    {
      label: input.hideExternal ? "Interne cilinders" : "Gevulde cilinders",
      value: fmt(input.cylinders),
      corner: `${fmt(input.cylinderOrders)} regels`,
      footnote: `${cmpShort}: ${fmt(input.prevCylinders)}`,
      delta: input.prevCylinders > 0 ? `${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)})` : undefined,
      deltaValue: cylDelta,
      accent: SOL.blue,
    },
    ...(showDryIce
      ? [
          {
            label: "Droogijs volume",
            value: fmt(input.dryIceKg),
            unit: "kg",
            corner: `${fmt(input.dryIceOrders)} orders`,
            footnote: `${fmt(input.dryIceCompleted)} klaar · ${fmt(input.dryIcePlanned)} gepland`,
            delta: dryDelta != null ? fmtPct(dryDelta) : undefined,
            deltaValue: dryDelta,
            accent: SOL.accent,
          },
        ]
      : []),
    {
      label: "Gem. per werkdag",
      value: fmt(input.avgPerWorkday),
      unit: "cil./dag",
      corner: `${fmt(input.workdaysCount)} werkdgn`,
      footnote: input.prevAvgPerWorkday > 0 ? `${cmpShort}: ${fmt(input.prevAvgPerWorkday)}/dag` : undefined,
      delta: wdDelta != null ? fmtPct(wdDelta) : undefined,
      deltaValue: wdDelta,
      accent: SOL.lightBlue,
    },
    {
      label: "Klanten & tempo",
      value: fmt(input.activeCustomers),
      unit: "klanten",
      corner: `Gem. ${fmt(avgPerRule, 1)}/regel`,
      footnote: pacePct != null ? `Tempo: ${pacePct}%` : undefined,
      delta: pacePct != null ? (pacePct >= 100 ? "Voor op schema" : "Achter op schema") : undefined,
      deltaValue: pacePct != null ? pacePct - 100 : null,
      accent: SOL.navy,
    },
  ];
  r.kpiRow(cards);

  // ── 2. Managementsamenvatting ──
  r.section("Managementsamenvatting");
  const execBullets: string[] = [];
  if (input.prevCylinders > 0) {
    execBullets.push(
      `In de periode ${periodText(input.fromDate, input.toDate)} zijn ${fmt(input.cylinders)} ${input.hideExternal ? "interne " : ""}cilinders geproduceerd in ${fmt(input.cylinderOrders)} productieregels, een ${cylDelta != null && cylDelta >= 0 ? "stijging" : "daling"} van ${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)} cilinders) ten opzichte van ${input.comparisonLabel}${pacePct != null ? ` (tempo ${pacePct}%)` : ""}.`,
    );
  } else {
    execBullets.push(
      `In de periode ${periodText(input.fromDate, input.toDate)} zijn ${fmt(input.cylinders)} cilinders geproduceerd in ${fmt(input.cylinderOrders)} productieregels.`,
    );
  }
  if (isAll && input.cylinders > 0) {
    const eDelta = pctChange(input.emmenCylinders, input.prevEmmenCylinders);
    const tDelta = pctChange(input.tilburgCylinders, input.prevTilburgCylinders);
    execBullets.push(
      `SOL Tilburg nam ${fmtShare(input.tilburgCylinders, input.cylinders)} van het volume voor zijn rekening (${fmt(input.tilburgCylinders)} cilinders${tDelta != null ? `, ${fmtPct(tDelta)}` : ""}) en SOL Emmen ${fmtShare(input.emmenCylinders, input.cylinders)} (${fmt(input.emmenCylinders)} cilinders${eDelta != null ? `, ${fmtPct(eDelta)}` : ""}).`,
    );
  }
  if (input.monthlySeries.length > 0) {
    const bestMonth = input.monthlySeries.reduce((best, m) => (m.total > best.total ? m : best), input.monthlySeries[0]);
    execBullets.push(
      `De gemiddelde dagproductie lag op ${fmt(input.avgPerWorkday)} cilinders per werkdag${input.prevAvgPerWorkday > 0 ? ` (tegen ${fmt(input.prevAvgPerWorkday)} vorig jaar, ${fmtPct(wdDelta)})` : ""}; de hoogste maandproductie was in ${MONTHS_FULL[bestMonth.month - 1]} (${fmt(bestMonth.total)} cilinders).`,
    );
  }
  const sortedGas = [...input.gasTypes].sort((a, b) => b.count - a.count);
  if (sortedGas.length > 0) {
    const top3 = sortedGas.slice(0, 3);
    const top3Sum = top3.reduce((s, g) => s + g.count, 0);
    execBullets.push(
      `De drie belangrijkste gassoorten (${top3.map((g) => safe(g.name)).join(", ")}) vertegenwoordigen samen ${fmtShare(top3Sum, input.cylinders)} van het totaalvolume.`,
    );
  }
  if (input.topCustomers.length > 0) {
    const top1 = input.topCustomers[0];
    execBullets.push(
      `Er zijn ${fmt(input.activeCustomers)} actieve klanten beleverd; grootste afnemer is ${safe(top1.name)} met ${fmt(top1.cylinders)} cilinders (${fmtShare(top1.cylinders, input.cylinders)}).`,
    );
  }
  if (showDryIce && input.dryIceKg > 0) {
    const completionPct = input.dryIceOrders > 0 ? Math.round((input.dryIceCompleted / input.dryIceOrders) * 100) : 0;
    execBullets.push(
      `Daarnaast staat het droogijs-ordervolume in Emmen op ${fmt(input.dryIceKg)} kg verdeeld over ${fmt(input.dryIceOrders)} orders (${fmt(input.dryIceCompleted)} voltooid / ${completionPct}%, ${fmt(input.dryIcePlanned)} gepland).`,
    );
  }
  if (
    input.pressureSplit &&
    input.pressureSplit.p300 > 0 &&
    (!input.pressureFilter || input.pressureFilter === "all")
  ) {
    const { p200, p300, prevP300 } = input.pressureSplit;
    const pTot = p200 + p300;
    const p300Delta = prevP300 > 0 ? pctChange(p300, prevP300) : null;
    execBullets.push(
      `Drukverdeling: ${fmt(p300)} cilinders (${fmtShare(p300, pTot)}) zijn gevuld op 300 bar (uitsluitend in SOL Emmen)${p300Delta != null ? `, een ${p300Delta >= 0 ? "groei" : "daling"} van ${fmtPct(p300Delta)} (${fmtSigned(p300 - prevP300)}) t.o.v. ${cmpShort}` : ""}; overige ${fmt(p200)} cilinders (${fmtShare(p200, pTot)}) betreffen 200 bar.`,
    );
  }
  if (dailyStats && dailyStats.busiestWeekday) {
    const peakDayText =
      dailyStats.total.peakDate
        ? `piekdag was ${fmtDate(isoToDate(dailyStats.total.peakDate))} met ${fmt(dailyStats.total.peakCount)} cilinders`
        : "";
    if (isAll) {
      execBullets.push(
        `Dagdrukte: ${dailyStats.busiestWeekday.fullLabel} is gemiddeld het drukst (${fmt(dailyStats.busiestWeekday.combinedAvg)} cil./dag). Op actieve productiedagen produceert SOL Emmen gem. ${fmt(dailyStats.emmen.avgPerActiveDay)} cil./dag (${dailyStats.emmen.activeDays} dgn) en SOL Tilburg gem. ${fmt(dailyStats.tilburg.avgPerActiveDay)} cil./dag (${dailyStats.tilburg.activeDays} dgn)${peakDayText ? `; ${peakDayText}` : ""}.`,
      );
    } else {
      const site = input.location === "sol_emmen" ? dailyStats.emmen : dailyStats.tilburg;
      execBullets.push(
        `Dagdrukte: ${dailyStats.busiestWeekday.fullLabel} is gemiddeld het drukst (${fmt(dailyStats.busiestWeekday.combinedAvg)} cil./dag); gemiddeld ${fmt(site.avgPerActiveDay)} cil./actieve dag over ${site.activeDays} dagen${peakDayText ? ` (${peakDayText})` : ""}.`,
      );
    }
  }
  r.bullets(execBullets);

  // ── 3. Vestigingsverdeling (alleen bij Alle locaties) ──
  if (isAll) {
    r.section("Prestaties per vestiging", `Verdeling, dagproductie en groei t.o.v. ${cmpShort}`, 32);
    r.splitBar([
      { label: "SOL Emmen", value: input.emmenCylinders, color: SOL.blue },
      { label: "SOL Tilburg", value: input.tilburgCylinders, color: SOL.lightBlue },
    ]);
    const locRows: string[][] = [
      [
        "SOL Emmen",
        fmt(input.emmenCylinders),
        fmtShare(input.emmenCylinders, input.cylinders),
        dailyStats ? fmt(dailyStats.emmen.activeDays) : "-",
        dailyStats ? fmt(dailyStats.emmen.avgPerActiveDay) : "-",
        fmt(input.prevEmmenCylinders),
        fmtPct(pctChange(input.emmenCylinders, input.prevEmmenCylinders)),
        fmt(input.dryIceKg),
      ],
      [
        "SOL Tilburg",
        fmt(input.tilburgCylinders),
        fmtShare(input.tilburgCylinders, input.cylinders),
        dailyStats ? fmt(dailyStats.tilburg.activeDays) : "-",
        dailyStats ? fmt(dailyStats.tilburg.avgPerActiveDay) : "-",
        fmt(input.prevTilburgCylinders),
        fmtPct(pctChange(input.tilburgCylinders, input.prevTilburgCylinders)),
        "-",
      ],
      [
        "Totaal",
        fmt(input.cylinders),
        "100,0%",
        dailyStats ? fmt(dailyStats.total.activeDays) : fmt(input.workdaysCount),
        dailyStats ? fmt(dailyStats.total.avgPerActiveDay) : fmt(input.avgPerWorkday),
        fmt(input.prevCylinders),
        fmtPct(cylDelta),
        fmt(input.dryIceKg),
      ],
    ];
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Vestiging", "Cilinders", "Aandeel", "Actieve dgn", "Gem. / dag", `Vorig jaar (${cmpShort})`, "Verschil %", "Droogijs (kg)"]],
        body: locRows,
        columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 40 }, 1: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === 2) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          }
          if (d.section === "body" && d.column.index === 6) d.cell.styles.textColor = signColor(d.cell.raw);
          if (d.section === "body" && d.column.index === 5 && d.row.index !== 2) d.cell.styles.textColor = SOL.muted;
        },
      }),
    );
    r.afterTable(6);
  }

  // ── 3b. Drukverdeling (200 bar vs. 300 bar) ──
  if (
    input.pressureSplit &&
    input.pressureSplit.p300 > 0 &&
    (!input.pressureFilter || input.pressureFilter === "all")
  ) {
    const { p200, p300, prevP200, prevP300, top300Products } = input.pressureSplit;
    const pTotal = p200 + p300;
    const prevPTotal = prevP200 + prevP300;
    const top300Summary = top300Products
      .slice(0, 3)
      .map((item) => `${safe(item.name)} (${fmt(item.count)})`)
      .join(", ");
    r.section(
      "Drukverdeling (200 bar vs. 300 bar)",
      "Alle 300 bar cilinders en pakketten worden uitsluitend in SOL Emmen gevuld",
      34,
    );
    const pRows: string[][] = [
      [
        "200 bar",
        fmt(p200),
        fmtShare(p200, pTotal),
        prevP200 > 0 ? fmt(prevP200) : "-",
        prevP200 > 0 ? fmtPct(pctChange(p200, prevP200)) : "-",
        "Reguliere cilinders & pakketten (Emmen + Tilburg)",
      ],
      [
        "300 bar",
        fmt(p300),
        fmtShare(p300, pTotal),
        prevP300 > 0 ? fmt(prevP300) : "-",
        prevP300 > 0 ? fmtPct(pctChange(p300, prevP300)) : "-",
        top300Summary || "Uitsluitend SOL Emmen",
      ],
      [
        "Totaal",
        fmt(pTotal),
        "100,0%",
        prevPTotal > 0 ? fmt(prevPTotal) : "-",
        prevPTotal > 0 ? fmtPct(pctChange(pTotal, prevPTotal)) : "-",
        "",
      ],
    ];
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Drukklasse", "Cilinders", "Aandeel", `Vorig jaar (${cmpShort})`, "Verschil %", "Toelichting / topproducten"]],
        body: pRows,
        columnStyles: {
          0: { halign: "left", fontStyle: "bold", cellWidth: 28 },
          1: { fontStyle: "bold", cellWidth: 26 },
          2: { cellWidth: 22 },
          3: { cellWidth: 28 },
          4: { cellWidth: 24 },
          5: { halign: "left" },
        },
        didParseCell: (d) => {
          if (d.section === "head" && (d.column.index === 0 || d.column.index === 5)) {
            d.cell.styles.halign = "left";
          }
          if (d.section === "body" && d.row.index === 2) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          }
          if (d.section === "body" && d.column.index === 4) {
            d.cell.styles.textColor = signColor(d.cell.raw);
          }
          if (d.section === "body" && d.column.index === 3 && d.row.index !== 2) {
            d.cell.styles.textColor = SOL.muted;
          }
        },
      }),
    );
    r.afterTable(6);
  }

  // ── 4. Drukte per dag per vestiging ──
  if (dailyStats && dailyStats.weekdays.some((w) => w.combinedTotal > 0)) {
    r.addPage();
    r.section(
      "Drukte per dag per vestiging",
      isAll
        ? "Gemiddelde dagproductie per weekdag en piekbelasting (Emmen vs. Tilburg)"
        : `Gemiddelde dagproductie per weekdag en piekbelasting (${input.locationLabel})`,
      80,
    );

    const chartSeries = isAll
      ? [
          { label: "SOL Emmen (gem./dag)", color: SOL.blue, values: dailyStats.weekdays.map((w) => w.emmenAvg) },
          { label: "SOL Tilburg (gem./dag)", color: SOL.lightBlue, values: dailyStats.weekdays.map((w) => w.tilburgAvg) },
        ]
      : [
          {
            label: `${input.locationLabel} (gem./dag)`,
            color: input.location === "sol_tilburg" ? SOL.lightBlue : SOL.blue,
            values: dailyStats.weekdays.map((w) => w.combinedAvg),
          },
        ];

    r.barChart({
      height: 56,
      categories: dailyStats.weekdays.map((w) => w.fullLabel),
      series: chartSeries,
    });
    r.y += 1;

    const wdHead = isAll
      ? ["Weekdag", "Dagen", "Emmen (totaal)", "Emmen gem./dag", "Tilburg (totaal)", "Tilburg gem./dag", "Totaal gem./dag", "Aandeel", "Typering"]
      : ["Weekdag", "Actieve dgn", "Totaal cilinders", "Gem. / dag", "Aandeel", "Typering"];

    const wdBody = dailyStats.weekdays.map((w) => {
      const tag =
        dailyStats.busiestWeekday?.dayIndex === w.dayIndex
          ? "Drukste dag"
          : dailyStats.quietestWeekday?.dayIndex === w.dayIndex
            ? "Rustigste werkdag"
            : w.dayIndex === 0 || w.dayIndex === 6
              ? "Weekend"
              : "Normaal";
      if (isAll) {
        return [
          w.fullLabel,
          fmt(w.combinedDays),
          fmt(w.emmenTotal),
          fmt(w.emmenAvg),
          fmt(w.tilburgTotal),
          fmt(w.tilburgAvg),
          fmt(w.combinedAvg),
          `${w.sharePct.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
          tag,
        ];
      }
      return [
        w.fullLabel,
        fmt(w.combinedDays),
        fmt(w.combinedTotal),
        fmt(w.combinedAvg),
        `${w.sharePct.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`,
        tag,
      ];
    });

    const tagColIdx = isAll ? 8 : 5;
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [wdHead],
        body: wdBody,
        styles: {
          font: "helvetica",
          fontSize: 7.8,
          cellPadding: { top: 1.4, bottom: 1.4, left: 1.8, right: 1.8 },
          textColor: SOL.text,
          halign: "right",
        },
        columnStyles: {
          0: { halign: "left", fontStyle: "bold", cellWidth: 28 },
          [isAll ? 6 : 3]: { fontStyle: "bold" },
          [tagColIdx]: { halign: "center" },
        },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "head" && d.column.index === tagColIdx) d.cell.styles.halign = "center";
          if (d.section === "body" && d.column.index === tagColIdx) {
            if (d.cell.raw === "Drukste dag") {
              d.cell.styles.textColor = SOL.accent;
              d.cell.styles.fontStyle = "bold";
            } else if (d.cell.raw === "Rustigste werkdag") {
              d.cell.styles.textColor = SOL.blue;
            } else {
              d.cell.styles.textColor = SOL.muted;
            }
          }
        },
      }),
    );
    r.afterTable(6);

    // Dagbelasting & Top 5 piekdagen
    r.section("Dagbelasting, spreiding en top 5 piekdagen", "Op basis van actieve productiedagen (>0 cilinders)", 42);
    const siteSummaries = isAll
      ? [dailyStats.emmen, dailyStats.tilburg, dailyStats.total]
      : [input.location === "sol_emmen" ? dailyStats.emmen : dailyStats.tilburg];

    const spreadRows = siteSummaries.map((s) => [
      s.label,
      fmt(s.activeDays),
      fmt(s.avgPerActiveDay),
      fmt(s.medianPerActiveDay),
      fmt(s.p90PerActiveDay),
      s.peakDate ? `${fmtDate(isoToDate(s.peakDate))} (${fmt(s.peakCount)})` : "-",
      s.minPositiveDate ? `${fmtDate(isoToDate(s.minPositiveDate))} (${fmt(s.minPositiveCount)})` : "-",
    ]);

    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Vestiging", "Actieve dgn", "Gem./dag", "Mediaan (P50)", "Piekdruk (P90)", "Drukste dag", "Laagste dag"]],
        body: spreadRows,
        columnStyles: {
          0: { halign: "left", fontStyle: "bold", cellWidth: 34 },
          2: { fontStyle: "bold" },
          5: { halign: "left" },
          6: { halign: "left" },
        },
        didParseCell: (d) => {
          if (d.section === "head" && (d.column.index === 0 || d.column.index >= 5)) d.cell.styles.halign = "left";
          if (d.section === "body" && isAll && d.row.index === 2) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          }
        },
      }),
    );
    r.afterTable(5);

    if (dailyStats.topPeakDays.length > 0) {
      const peakHead = isAll
        ? ["#", "Datum", "Dag", "SOL Emmen", "SOL Tilburg", "Totaal cilinders", "Orders"]
        : ["#", "Datum", "Dag", `${input.locationLabel} cilinders`, "Orders"];
      const peakBody = dailyStats.topPeakDays.map((p, i) =>
        isAll
          ? [String(i + 1), fmtDate(isoToDate(p.date)), p.weekdayShort, fmt(p.emmen), fmt(p.tilburg), fmt(p.total), p.totalOrders > 0 ? fmt(p.totalOrders) : "-"]
          : [String(i + 1), fmtDate(isoToDate(p.date)), p.weekdayShort, fmt(p.total), p.totalOrders > 0 ? fmt(p.totalOrders) : "-"],
      );
      autoTable(
        r.doc,
        r.tableDefaults({
          head: [peakHead],
          body: peakBody,
          columnStyles: {
            0: { halign: "center", cellWidth: 10, textColor: SOL.muted },
            1: { halign: "left", fontStyle: "bold", cellWidth: 28 },
            2: { halign: "center", cellWidth: 14 },
            [isAll ? 5 : 3]: { fontStyle: "bold" },
          },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "center";
            if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "left";
            if (d.section === "head" && d.column.index === 2) d.cell.styles.halign = "center";
          },
        }),
      );
      r.afterTable(6);
    }
  }

  // ── 4. Maandverloop (Pagina 2) ──
  if (input.monthlySeries.length > 0) {
    r.addPage();
    const hasPrevMonths = input.monthlySeries.some((m) => m.prevTotal > 0);
    r.section(
      "Productieverloop per maand",
      hasPrevMonths ? `Huidige periode (donker) vs ${cmpShort} (licht)` : "Cilinders per maand",
      80,
    );
    const series = hasPrevMonths
      ? [
          { label: `Vergelijking ${cmpShort}`, color: SOL.blueTint, values: input.monthlySeries.map((m) => m.prevTotal) },
          { label: `Productie ${fromYear}`, color: SOL.blue, values: input.monthlySeries.map((m) => m.total) },
        ]
      : [{ label: `Productie ${fromYear}`, color: SOL.blue, values: input.monthlySeries.map((m) => m.total) }];

    r.barChart({
      height: 66,
      categories: input.monthlySeries.map((m) => m.label),
      series,
    });
    r.y += 2;

    const mHead = ["", ...input.monthlySeries.map((m) => m.label), "Totaal"];
    const sumArr = (arr: number[]) => arr.reduce((a, b) => a + b, 0);
    const curTotals = input.monthlySeries.map((m) => m.total);
    const prevTotals = input.monthlySeries.map((m) => m.prevTotal);
    const mRows: { kind: "loc" | "total" | "prev" | "delta"; cells: string[] }[] = [];
    if (isAll) {
      const eVals = input.monthlySeries.map((m) => m.emmen);
      const tVals = input.monthlySeries.map((m) => m.tilburg);
      mRows.push({ kind: "loc", cells: ["SOL Emmen", ...eVals.map((v) => fmt(v)), fmt(sumArr(eVals))] });
      mRows.push({ kind: "loc", cells: ["SOL Tilburg", ...tVals.map((v) => fmt(v)), fmt(sumArr(tVals))] });
    }
    mRows.push({ kind: "total", cells: [`Totaal ${fromYear}`, ...curTotals.map((v) => fmt(v)), fmt(sumArr(curTotals))] });
    if (hasPrevMonths) {
      mRows.push({ kind: "prev", cells: [`Vergelijking ${cmpShort}`, ...prevTotals.map((v) => fmt(v)), fmt(sumArr(prevTotals))] });
      mRows.push({
        kind: "delta",
        cells: [
          "Verschil %",
          ...curTotals.map((v, i) => fmtPct(pctChange(v, prevTotals[i]))),
          fmtPct(pctChange(sumArr(curTotals), sumArr(prevTotals))),
        ],
      });
    }
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [mHead],
        body: mRows.map((x) => x.cells),
        alternateRowStyles: {},
        styles: {
          font: "helvetica",
          fontSize: 7.8,
          cellPadding: { top: 1.5, bottom: 1.5, left: 1.3, right: 1.3 },
          textColor: SOL.text,
          halign: "right",
        },
        columnStyles: {
          0: { halign: "left", cellWidth: 32, fontStyle: "bold" },
          [mHead.length - 1]: { fontStyle: "bold", fillColor: SOL.panel },
        },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section !== "body") return;
          const row = mRows[d.row.index];
          if (row.kind === "total") {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          } else if (row.kind === "prev") {
            d.cell.styles.textColor = SOL.muted;
            if (d.column.index === 0) d.cell.styles.fontStyle = "normal";
          } else if (row.kind === "delta") {
            d.cell.styles.fontSize = 7.3;
            if (d.column.index === 0) {
              d.cell.styles.fontStyle = "italic";
              d.cell.styles.textColor = SOL.muted;
            } else {
              d.cell.styles.textColor = signColor(d.cell.raw);
            }
          }
        },
      }),
    );
    r.afterTable(6);

    const quarters = computeQuarterlySeries(input.monthlySeries);
    if (quarters.length >= 2) {
      const qHead = isAll
        ? ["Kwartaal", "SOL Emmen", "SOL Tilburg", `Totaal ${fromYear}`, `Vergelijking ${cmpShort}`, "Verschil %", "Aandeel"]
        : ["Kwartaal", `Totaal ${fromYear}`, `Vergelijking ${cmpShort}`, "Verschil %", "Aandeel"];
      const qBody = quarters.map((q) => {
        const ch = pctChange(q.total, q.prevTotal);
        return isAll
          ? [q.label, fmt(q.emmen), fmt(q.tilburg), fmt(q.total), fmt(q.prevTotal), fmtPct(ch), fmtShare(q.total, input.cylinders)]
          : [q.label, fmt(q.total), fmt(q.prevTotal), fmtPct(ch), fmtShare(q.total, input.cylinders)];
      });
      autoTable(
        r.doc,
        r.tableDefaults({
          head: [qHead],
          body: qBody,
          columnStyles: {
            0: { halign: "left", fontStyle: "bold", cellWidth: 26 },
            [isAll ? 3 : 1]: { fontStyle: "bold" },
          },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
            if (d.section === "body" && d.column.index === (isAll ? 5 : 3)) {
              d.cell.styles.textColor = signColor(d.cell.raw);
            }
          },
        }),
      );
      r.afterTable(8);
    }
  }

  // ── 5. Gastypeverdeling & Cilinderinhoud ──
  if (sortedGas.length > 0) {
    r.addPage();
    const topGas = sortedGas.slice(0, 12);
    const restGas = sortedGas.slice(12);
    const hasGasPrev = sortedGas.some((g) => g.prevCount > 0);
    const hasGasSplit = isAll && topGas.some((g) => g.emmenCount != null || g.tilburgCount != null);
    r.section("Gastypeverdeling", `Top ${topGas.length} van ${sortedGas.length} gassoorten`, 50);

    const gHead = [
      "#",
      "Gastype",
      ...(hasGasSplit ? ["Emmen", "Tilburg"] : []),
      "Totaal",
      "Aandeel",
      ...(hasGasPrev ? [cmpShort, "Verschil %"] : []),
    ];
    const mkGasRow = (
      rank: string,
      name: string,
      e: number,
      t: number,
      tot: number,
      prev: number,
    ) => [
      rank,
      safe(name),
      ...(hasGasSplit ? [fmt(e), fmt(t)] : []),
      fmt(tot),
      fmtShare(tot, input.cylinders),
      ...(hasGasPrev ? [fmt(prev), fmtPct(pctChange(tot, prev))] : []),
    ];
    const gBody = topGas.map((g, i) =>
      mkGasRow(String(i + 1), g.name, g.emmenCount ?? 0, g.tilburgCount ?? 0, g.count, g.prevCount),
    );
    if (restGas.length > 0) {
      gBody.push(
        mkGasRow(
          "",
          `Overige gassoorten (${restGas.length})`,
          restGas.reduce((s, g) => s + (g.emmenCount ?? 0), 0),
          restGas.reduce((s, g) => s + (g.tilburgCount ?? 0), 0),
          restGas.reduce((s, g) => s + g.count, 0),
          restGas.reduce((s, g) => s + g.prevCount, 0),
        ),
      );
    }
    const gTotalIdx = gBody.length;
    gBody.push(
      mkGasRow(
        "",
        "Totaal",
        sortedGas.reduce((s, g) => s + (g.emmenCount ?? 0), 0),
        sortedGas.reduce((s, g) => s + (g.tilburgCount ?? 0), 0),
        input.cylinders,
        sortedGas.reduce((s, g) => s + g.prevCount, 0),
      ),
    );

    const totalColIdx = hasGasSplit ? 4 : 2;
    const diffColIdx = hasGasSplit ? 7 : 5;
    const prevColIdx = hasGasSplit ? 6 : 4;
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [gHead],
        body: gBody,
        columnStyles: {
          0: { halign: "center", cellWidth: 8, textColor: SOL.muted },
          1: { halign: "left", cellWidth: 86 },
          [totalColIdx]: { fontStyle: "bold" },
        },
        didParseCell: (d) => {
          if (d.section === "head") {
            if (d.column.index === 1) d.cell.styles.halign = "left";
            if (d.column.index === 0) d.cell.styles.halign = "center";
            return;
          }
          if (d.row.index === gTotalIdx) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          } else if (restGas.length > 0 && d.row.index === gTotalIdx - 1) {
            d.cell.styles.fontStyle = "italic";
            d.cell.styles.textColor = SOL.muted;
          }
          if (hasGasPrev && d.column.index === diffColIdx) d.cell.styles.textColor = signColor(d.cell.raw);
          if (hasGasPrev && d.column.index === prevColIdx && d.row.index !== gTotalIdx) d.cell.styles.textColor = SOL.muted;
        },
      }),
    );
    r.afterTable(8);
  }

  // ── 6. Cilinderinhoud & Topklanten ──
  const topSizes = [...input.sizes].sort((a, b) => b.count - a.count).slice(0, 10);
  if (topSizes.length > 0) {
    const sizeTotal = input.sizes.reduce((s, x) => s + x.count, 0) || input.cylinders;
    r.section("Verdeling naar cilinderinhoud", "Top formaten in waterinhoud (L)", 18 + topSizes.length * 6);
    const sBody = topSizes.map((x) => [safe(x.size), fmt(x.count), fmtShare(x.count, sizeTotal)]);
    if (input.sizes.length > topSizes.length) {
      const restSum = input.sizes.slice(topSizes.length).reduce((s, x) => s + x.count, 0);
      sBody.push([`Overige formaten (${input.sizes.length - topSizes.length})`, fmt(restSum), fmtShare(restSum, sizeTotal)]);
    }
    sBody.push(["Totaal", fmt(sizeTotal), "100,0%"]);
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Inhoud / formaat", "Cilinders", "Aandeel"]],
        body: sBody,
        columnStyles: { 0: { halign: "left", cellWidth: 70 }, 1: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === sBody.length - 1) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          }
        },
      }),
    );
    r.afterTable(8);
  }

  const topCust = [...input.topCustomers].sort((a, b) => b.cylinders - a.cylinders).slice(0, 10);
  if (topCust.length > 0) {
    const top3Share = fmtShare(topCust.slice(0, 3).reduce((s, c) => s + c.cylinders, 0), input.cylinders);
    const top10Share = fmtShare(topCust.reduce((s, c) => s + c.cylinders, 0), input.cylinders);
    r.section(
      "Belangrijkste afnemers",
      `Top ${topCust.length} van ${fmt(input.activeCustomers)} klanten · Top 3: ${top3Share} · Top 10: ${top10Share}`,
      20 + topCust.length * 6,
    );
    const cBody = topCust.map((c, i) => [
      String(i + 1),
      safe(c.name),
      fmt(c.cylinders),
      fmtShare(c.cylinders, input.cylinders),
    ]);
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["#", "Klant", "Cilinders", "Aandeel"]],
        body: cBody,
        columnStyles: { 0: { halign: "center", cellWidth: 8, textColor: SOL.muted }, 1: { halign: "left", cellWidth: 110 }, 2: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "left";
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "center";
        },
      }),
    );
    r.afterTable(8);
  }

  if (showDryIce && input.dryIceOrders > 0) {
    const avgDryKg = input.dryIceOrders > 0 ? input.dryIceKg / input.dryIceOrders : 0;
    const donePct = input.dryIceOrders > 0 ? Math.round((input.dryIceCompleted / input.dryIceOrders) * 100) : 0;
    r.section("Droogijsproductie (SOL Emmen)", "Ordervolume en realisatie", 28);
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Ordervolume (kg)", "Orders", "Gem. kg / order", "Voltooid", "Gepland", `Vergelijking ${cmpShort}`, "Verschil %"]],
        body: [[
          fmt(input.dryIceKg),
          fmt(input.dryIceOrders),
          fmt(avgDryKg, 1),
          `${fmt(input.dryIceCompleted)} (${donePct}%)`,
          fmt(input.dryIcePlanned),
          input.prevDryIceKg > 0 ? `${fmt(input.prevDryIceKg)} kg` : "-",
          input.prevDryIceKg > 0 ? fmtPct(dryDelta) : "-",
        ]],
        columnStyles: { 0: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "body" && d.column.index === 6) d.cell.styles.textColor = signColor(d.cell.raw);
        },
      }),
    );
    r.afterTable(8);
  }

  const notesList = [
    SOURCE_NOTE,
    input.isYtd
      ? `Year-to-date: ${periodText(input.fromDate, input.toDate)} wordt vergeleken met exact dezelfde kalenderperiode vorig jaar (${periodText(input.prevFromDate, input.prevToDate)}).`
      : `Vergelijkingsperiode: ${periodText(input.prevFromDate, input.prevToDate)} (${input.comparisonLabel}).`,
    dailyStats
      ? "Dagdrukte en P50/P90 zijn berekend over alle kalenderdagen binnen de periode waarop minimaal één cilinderproductie is geregistreerd."
      : "",
    input.digitalCount || input.physicalCount
      ? `Verdeling fysiek/digitaal (alle geregistreerde gassoorten): fysiek ${fmt(input.physicalCount ?? 0)} (${fmtShare(input.physicalCount ?? 0, (input.physicalCount ?? 0) + (input.digitalCount ?? 0))}) vs digitaal ${fmt(input.digitalCount ?? 0)} (${fmtShare(input.digitalCount ?? 0, (input.physicalCount ?? 0) + (input.digitalCount ?? 0))}).`
      : "",
    exclusionNote(input.hideDigital, input.hideExternal),
  ];
  r.notes("Toelichting en definities", notesList);

  const pressureSlug =
    input.pressureFilter && input.pressureFilter !== "all"
      ? `_${input.pressureFilter}bar`
      : "";
  const fileSlug = `SOL_Directierapportage_Productie_${input.fromDate}_tm_${input.toDate}${pressureSlug}.pdf`;
  if (input.returnBuffer) return r.toArrayBuffer();
  r.save(fileSlug);
}

function dayOfYear(d: Date) {
  const start = new Date(d.getFullYear(), 0, 0);
  return Math.floor((d.getTime() - start.getTime()) / 86400000);
}
function daysInYear(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
}
