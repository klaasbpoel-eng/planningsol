import autoTable from "jspdf-autotable";
import { classifyReportCustomer } from "@/lib/customerNormalize";
import {
  SolReport, SOL, MARGIN, FOOTER_SPACE, MONTHS_FULL, MONTHS_SHORT,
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

function gasTypeTable(r: SolReport, s: LocSet, topN: number, cmpLabel: string, compact = false) {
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
    styles: {
      font: "helvetica",
      fontSize: compact ? 7.2 : 8,
      cellPadding: compact ? { top: 1.0, bottom: 1.0, left: 1.6, right: 1.6 } : { top: 1.6, bottom: 1.6, left: 2, right: 2 },
      textColor: SOL.text,
      halign: "right",
    },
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
  r.afterTable(compact ? 4.2 : 8);
}

function sizeTable(r: SolReport, s: LocSet, compact = false) {
  const sizes = Array.from(new Set([...s.emmen.sizeDistribution, ...s.tilburg.sizeDistribution].map((x) => x.size)));
  if (!sizes.length) return;
  const get = (k: ProdLocationKPI, size: string) => k.sizeDistribution.find((x) => x.size === size)?.count ?? 0;
  const allRows = sizes
    .map((size) => ({ size, e: get(s.emmen, size), t: get(s.tilburg, size) }))
    .map((x) => ({ ...x, tot: x.e + x.t }))
    .sort((a, b) => b.tot - a.tot);
  const grand = allRows.reduce((a, x) => a + x.tot, 0);
  const TOP_N = 12;
  const shown = allRows.slice(0, TOP_N);
  const rest = allRows.slice(TOP_N);
  const subtitle = rest.length
    ? `Top ${shown.length} van ${allRows.length} maten + overige · Aantallen gevulde cilinders`
    : "Aantallen gevulde cilinders";
  const body = shown.map((x) => [SIZE_LABELS[x.size] ?? safe(x.size), fmt(x.e), fmt(x.t), fmt(x.tot), fmtShare(x.tot, grand)]);
  if (rest.length) {
    const restE = rest.reduce((a, x) => a + x.e, 0);
    const restT = rest.reduce((a, x) => a + x.t, 0);
    const restTot = restE + restT;
    body.push([`Overige maten (${rest.length})`, fmt(restE), fmt(restT), fmt(restTot), fmtShare(restTot, grand)]);
  }
  const totalIdx = body.length;
  body.push(["Totaal", fmt(allRows.reduce((a, x) => a + x.e, 0)), fmt(allRows.reduce((a, x) => a + x.t, 0)), fmt(grand), "100,0%"]);
  r.section("Verdeling naar cilindergrootte", subtitle, 14 + body.length * (compact ? 5.2 : 6.2));
  autoTable(r.doc, r.tableDefaults({
    head: [["Cilindergrootte", "Emmen", "Tilburg", "Totaal", "Aandeel"]],
    body,
    styles: {
      font: "helvetica",
      fontSize: compact ? 7.4 : 8,
      cellPadding: compact ? { top: 1.15, bottom: 1.15, left: 1.6, right: 1.6 } : { top: 1.6, bottom: 1.6, left: 2, right: 2 },
      textColor: SOL.text,
      halign: "right",
    },
    columnStyles: { 0: { halign: "left", cellWidth: 60 }, 3: { fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
      if (d.section === "body" && rest.length > 0 && d.row.index === totalIdx - 1) {
        d.cell.styles.fontStyle = "italic";
        d.cell.styles.textColor = SOL.muted;
      }
      if (d.section === "body" && d.row.index === totalIdx) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
    },
  }));
  r.afterTable(compact ? 4.5 : 8);
}

function customerTable(r: SolReport, s: LocSet, topN: number, showDryIce: boolean, compact = false) {
  const list = [...s.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders).slice(0, topN);
  if (!list.length) return;
  const find = (k: ProdLocationKPI, name: string) => k.topCustomers.find((c) => c.name === name)?.cylinders;
  const grand = s.total.totalCylinders;
  r.section("Topklanten", `Top ${list.length} op aantal gevulde cilinders (incl. type-indeling)`, 12 + list.length * (compact ? 5 : 7));
  const withDry = showDryIce && list.some((c) => (c.dryIceKg ?? 0) > 0);
  const head = ["#", "Klant", "Type", "Emmen", "Tilburg", "Totaal", "Aandeel", ...(withDry ? ["Droogijs (kg)"] : [])];
  const body = list.map((c, i) => [
    String(i + 1), safe(c.name), classifyCustomerType(c.name),
    fmt(find(s.emmen, c.name) ?? 0), fmt(find(s.tilburg, c.name) ?? 0),
    fmt(c.cylinders), fmtShare(c.cylinders, grand),
    ...(withDry ? [fmt(c.dryIceKg ?? 0)] : []),
  ]);
  autoTable(r.doc, r.tableDefaults({
    head: [head],
    body,
    styles: {
      font: "helvetica",
      fontSize: compact ? 7.3 : 8,
      cellPadding: compact ? { top: 1.05, bottom: 1.05, left: 1.5, right: 1.5 } : { top: 1.6, bottom: 1.6, left: 2, right: 2 },
      textColor: SOL.text,
      halign: "right",
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 8, textColor: SOL.muted },
      1: { halign: "left", cellWidth: r.pageW > 250 ? 90 : 54 },
      2: { halign: "center", cellWidth: 16 },
      5: { fontStyle: "bold" },
    },
    didParseCell: (d) => {
      if (d.section === "head") {
        if (d.column.index === 1) d.cell.styles.halign = "left";
        if (d.column.index === 0 || d.column.index === 2) d.cell.styles.halign = "center";
        return;
      }
      if (d.column.index === 2) {
        if (d.cell.raw === "Intern") { d.cell.styles.textColor = SOL.blue; d.cell.styles.fontStyle = "bold"; }
        else if (d.cell.raw === "Verzamel") { d.cell.styles.textColor = SOL.muted; d.cell.styles.fontStyle = "italic"; }
      }
    },
  }));
  r.afterTable(compact ? 4.5 : 8);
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
      head: [["Drukklasse", "Cilinders", "Aandeel", cmpShort, "Verschil %", "Toelichting / topproducten"]],
      body: pRows,
      columnStyles: {
        0: { halign: "left", fontStyle: "bold", cellWidth: 23 },
        1: { fontStyle: "bold", cellWidth: 22 },
        2: { cellWidth: 18 },
        3: { cellWidth: 24 },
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
  const base = ex.length ? `Scope: uitgesloten van deze rapportage zijn ${ex.join(" en ")}.` : "Scope: alle gastypen (inclusief digitale en externe) zijn meegenomen.";
  if (pressureFilter && pressureFilter !== "all") {
    return `${base} Gefilterd op vuldruk: uitsluitend ${pressureFilter} bar.`;
  }
  return base;
};
const SOURCE_NOTE = "Bron: productieregistratie Ramses, gesynchroniseerd naar SOL Planner. Aantallen betreffen geregistreerde gevulde cilinders; een productieregel is een registratieregel per product, klant en dag.";

function buildExecutiveHeadline(
  s: LocSet,
  cmpLabel: string,
  pressureSplit: ReportPressureSplit | undefined,
  pressureFilter: "all" | "200" | "300" | undefined,
  scopeText: string,
): string {
  const grand = s.total.totalCylinders;
  const hasPrev = Boolean(s.prevTotal && s.prevTotal.totalCylinders > 0);
  const totDelta = hasPrev ? pctChange(grand, s.prevTotal!.totalCylinders) : null;
  const eDelta = s.prevEmmen && s.prevEmmen.totalCylinders > 0 ? pctChange(s.emmen.totalCylinders, s.prevEmmen.totalCylinders) : null;
  const tDelta = s.prevTilburg && s.prevTilburg.totalCylinders > 0 ? pctChange(s.tilburg.totalCylinders, s.prevTilburg.totalCylinders) : null;
  const hasP300 = Boolean(pressureSplit && pressureSplit.p300 > 0 && (!pressureFilter || pressureFilter === "all"));
  const p300Delta = hasP300 && pressureSplit!.prevP300 > 0 ? pctChange(pressureSplit!.p300, pressureSplit!.prevP300) : null;

  if (!hasPrev) {
    const leader = s.tilburg.totalCylinders >= s.emmen.totalCylinders ? s.tilburg : s.emmen;
    return `In ${scopeText} zijn in totaal ${fmt(grand)} cilinders gevuld (${fmt(s.total.cylinderOrders)} regels). ${leader.label} nam ${fmtShare(leader.totalCylinders, grand)} (${fmt(leader.totalCylinders)} cil.) voor zijn rekening.`;
  }
  if (eDelta != null && tDelta != null && eDelta > 2 && tDelta <= 1.5) {
    return `Het totale volume veranderde met ${fmtPct(totDelta)} (${fmtSigned(grand - s.prevTotal!.totalCylinders)} cil.) naar ${fmt(grand)} stuks t.o.v. ${cmpLabel}. De groei wordt gedragen door SOL Emmen (${fmtPct(eDelta)})${hasP300 && p300Delta != null ? ` en 300 bar (${fmtPct(p300Delta)}, uitsluitend in Emmen)` : ""}, terwijl SOL Tilburg stabiliseert of licht daalt (${fmtPct(tDelta)}).`;
  }
  if (eDelta != null && tDelta != null && eDelta > 0 && tDelta > 0) {
    return `Het totale volume steeg met ${fmtPct(totDelta)} (${fmtSigned(grand - s.prevTotal!.totalCylinders)} cil.) naar ${fmt(grand)} stuks t.o.v. ${cmpLabel}. Zowel SOL Emmen (${fmtPct(eDelta)}) als SOL Tilburg (${fmtPct(tDelta)}) dragen bij aan de groei${hasP300 && p300Delta != null ? `, met de sterkste stijging bij 300 bar (${fmtPct(p300Delta)}, 100% Emmen)` : ""}.`;
  }
  return `Het totale volume veranderde met ${fmtPct(totDelta)} (${fmtSigned(grand - s.prevTotal!.totalCylinders)} cil.) naar ${fmt(grand)} stuks t.o.v. ${cmpLabel}: SOL Emmen ${fmtPct(eDelta)}, SOL Tilburg ${fmtPct(tDelta)}${hasP300 && p300Delta != null ? `, 300 bar ${fmtPct(p300Delta)}` : ""}.`;
}

function titledFindingsForSet(
  s: LocSet,
  cmpLabel: string,
  pressureSplit: ReportPressureSplit | undefined,
  pressureFilter: "all" | "200" | "300" | undefined,
): { lead: string; text: string }[] {
  const out: { lead: string; text: string }[] = [];
  const grand = s.total.totalCylinders;
  const leader = s.tilburg.totalCylinders >= s.emmen.totalCylinders ? s.tilburg : s.emmen;
  const follower = leader === s.tilburg ? s.emmen : s.tilburg;
  out.push({
    lead: "Vestigingsverdeling",
    text: `${leader.label} levert ${fmt(leader.totalCylinders)} cil. (${fmtShare(leader.totalCylinders, grand)}) en ${follower.label} ${fmt(follower.totalCylinders)} (${fmtShare(follower.totalCylinders, grand)}) over ${fmt(s.total.cylinderOrders)} regels (gem. ${fmt(s.total.avgCylindersPerOrder, 1)}/regel).`,
  });
  if (pressureSplit && pressureSplit.p300 > 0 && (!pressureFilter || pressureFilter === "all")) {
    const pTot = pressureSplit.p200 + pressureSplit.p300;
    const p300Delta = pressureSplit.prevP300 > 0 ? pctChange(pressureSplit.p300, pressureSplit.prevP300) : null;
    out.push({
      lead: "Drukverdeling (300 bar)",
      text: `${fmt(pressureSplit.p300)} cilinders (${fmtShare(pressureSplit.p300, pTot)}) op 300 bar in Emmen${p300Delta != null ? ` (${fmtPct(p300Delta)}, ${fmtSigned(pressureSplit.p300 - pressureSplit.prevP300)} t.o.v. ${cmpLabel})` : ""}; overige ${fmt(pressureSplit.p200)} op 200 bar.`,
    });
  }
  const gas = [...s.total.gasTypeDistribution].sort((a, b) => b.count - a.count);
  if (gas.length) {
    const top3 = gas.slice(0, 3);
    out.push({
      lead: "Assortimentsfocus",
      text: `Top 3 gastypen (${top3.map((g) => safe(g.name)).join(", ")}) vertegenwoordigen ${fmtShare(top3.reduce((a, g) => a + g.count, 0), grand)} van het volume.`,
    });
  }
  const cust = [...s.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders);
  if (cust.length) {
    const extCust = cust.filter((c) => classifyCustomerType(c.name) === "Extern");
    const internalCyl = cust
      .filter((c) => classifyCustomerType(c.name) === "Intern")
      .reduce((acc, c) => acc + c.cylinders, 0);
    if (extCust.length > 0) {
      out.push({
        lead: "Grootste externe klant",
        text: `${safe(extCust[0].name)} neemt ${fmt(extCust[0].cylinders)} cilinders af (${fmtShare(extCust[0].cylinders, grand)} van totaal${internalCyl > 0 ? `; daarnaast ${fmt(internalCyl)} eigen SOL-cilinders` : ""}).`,
      });
    } else {
      out.push({
        lead: "Grootste afnemer",
        text: `${safe(cust[0].name)} neemt ${fmt(cust[0].cylinders)} cilinders af (${fmtShare(cust[0].cylinders, grand)} van het totaal).`,
      });
    }
  }
  if (s.total.totalDryIceKg > 0) {
    const avgDry = s.total.dryIceOrders > 0 ? s.total.totalDryIceKg / s.total.dryIceOrders : 0;
    out.push({
      lead: "Droogijsproductie",
      text: `${fmt(s.total.totalDryIceKg)} kg geleverd over ${fmt(s.total.dryIceOrders)} orders (gem. ${fmt(avgDry, 1)} kg/order).`,
    });
  }
  return out;
}

function drawSplitLocationPressure(
  r: SolReport,
  s: LocSet,
  opts: {
    cmpLabel: string;
    showDryIce: boolean;
    showAvg: boolean;
    pressureSplit?: ReportPressureSplit;
    pressureFilter?: "all" | "200" | "300";
  },
) {
  const hasP300 = Boolean(
    opts.pressureSplit && opts.pressureSplit.p300 > 0 && (!opts.pressureFilter || opts.pressureFilter === "all"),
  );
  if (!hasP300 || !opts.pressureSplit) {
    r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode");
    locationOverviewTable(r, s, { cmpLabel: opts.cmpLabel, showDryIce: opts.showDryIce, showAvg: opts.showAvg });
    return;
  }

  const gap = 8;
  const leftW = 152;
  const rightW = r.contentW - leftW - gap;
  const secY = r.beginSectionRow(46);
  const lY = r.sectionAt(MARGIN, secY, leftW, "Overzicht per locatie", "Kengetallen in periode");
  const rY = r.sectionAt(MARGIN + leftW + gap, secY, rightW, "Drukverdeling (200 vs. 300 bar)", "300 bar: 100% Emmen");

  const hasPrev = Boolean(s.prevTotal);
  const head = ["Kengetal", "Emmen", "Tilburg", "Totaal", ...(hasPrev ? [opts.cmpLabel, "Verschil"] : [])];
  const row = (label: string, get: (k: ProdLocationKPI) => number, digits = 0, compare = true) => {
    const cur = get(s.total);
    const prev = s.prevTotal ? get(s.prevTotal) : null;
    return [
      label, fmt(get(s.emmen), digits), fmt(get(s.tilburg), digits), fmt(cur, digits),
      ...(hasPrev ? [compare && prev != null ? fmt(prev, digits) : "-", compare && prev != null ? fmtPct(pctChange(cur, prev)) : "-"] : []),
    ];
  };
  const lBody: string[][] = [
    row("Gevulde cilinders", (k) => k.totalCylinders),
    row("Productieregels", (k) => k.cylinderOrders),
  ];
  if (opts.showAvg) lBody.push(row("Gem. per regel", (k) => k.avgCylindersPerOrder, 1));
  lBody.push([
    "Aandeel in totaal",
    fmtShare(s.emmen.totalCylinders, s.total.totalCylinders),
    fmtShare(s.tilburg.totalCylinders, s.total.totalCylinders),
    "100,0%",
    ...(hasPrev ? ["", ""] : []),
  ]);
  if (opts.showDryIce) {
    lBody.push(row("Droogijs orders", (k) => k.dryIceOrders));
    lBody.push(row("Droogijs (kg)", (k) => k.totalDryIceKg));
  }
  autoTable(
    r.doc,
    r.tableDefaults({
      startY: lY,
      pageBreak: "avoid",
      margin: { left: MARGIN, right: r.pageW - MARGIN - leftW, top: 18, bottom: 11 },
      head: [head],
      body: lBody,
      styles: { font: "helvetica", fontSize: 7.6, cellPadding: { top: 1.55, bottom: 1.55, left: 1.6, right: 1.6 }, textColor: SOL.text, halign: "right" },
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 32 }, 3: { fontStyle: "bold" } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "body" && hasPrev && d.column.index === 5) d.cell.styles.textColor = signColor(d.cell.raw);
        if (d.section === "body" && hasPrev && d.column.index === 4) d.cell.styles.textColor = SOL.muted;
      },
    }),
  );
  const leftEnd = ((r.doc as any).lastAutoTable?.finalY ?? lY) as number;

  const { p200, p300, prevP200, prevP300, top300Products } = opts.pressureSplit;
  const pTot = p200 + p300;
  const prevPTot = prevP200 + prevP300;
  const pBarEnd = drawSplitBarAt(r, MARGIN + leftW + gap, rY + 0.5, rightW, [
    { label: "200 bar", value: p200, color: SOL.blue },
    { label: "300 bar", value: p300, color: SOL.accent },
  ]);
  autoTable(
    r.doc,
    r.tableDefaults({
      startY: pBarEnd + 0.5,
      pageBreak: "avoid",
      margin: { left: MARGIN + leftW + gap, right: MARGIN, top: 18, bottom: 11 },
      head: [["Druk", "Cilinders", "Aandeel", opts.cmpLabel, "Verschil"]],
      body: [
        ["200 bar", fmt(p200), fmtShare(p200, pTot), prevP200 > 0 ? fmt(prevP200) : "-", prevP200 > 0 ? fmtPct(pctChange(p200, prevP200)) : "-"],
        ["300 bar", fmt(p300), fmtShare(p300, pTot), prevP300 > 0 ? fmt(prevP300) : "-", prevP300 > 0 ? fmtPct(pctChange(p300, prevP300)) : "-"],
        ["Totaal", fmt(pTot), "100,0%", prevPTot > 0 ? fmt(prevPTot) : "-", prevPTot > 0 ? fmtPct(pctChange(pTot, prevPTot)) : "-"],
      ],
      styles: { font: "helvetica", fontSize: 7.6, cellPadding: { top: 1.6, bottom: 1.6, left: 1.6, right: 1.6 }, textColor: SOL.text, halign: "right" },
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 17 }, 1: { fontStyle: "bold" } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "body" && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
        if (d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
        if (d.section === "body" && d.column.index === 3 && d.row.index !== 2) d.cell.styles.textColor = SOL.muted;
      },
    }),
  );
  const rightEnd = ((r.doc as any).lastAutoTable?.finalY ?? pBarEnd) as number;
  if (top300Products.length > 0) {
    r.font("italic", 6.8);
    r.text(SOL.muted);
    const t3 = `Top 300 bar: ${top300Products.slice(0, 2).map((x) => `${safe(x.name)} (${fmt(x.count)})`).join(", ")}`;
    r.doc.text(r.doc.splitTextToSize(t3, rightW)[0] as string, MARGIN + leftW + gap, rightEnd + 3.2);
  }
  r.y = Math.max(leftEnd, rightEnd + (top300Products.length > 0 ? 5 : 0)) + 4.5;
}

// ════════════════════════════════════════════════════════════════════════════
// MAANDRAPPORTAGE (2 STRAKKE STAANDE A4-PAGINA'S)
// ════════════════════════════════════════════════════════════════════════════

export interface MonthlyRunRateForecast {
  elapsedWorkdays: number;
  totalWorkdays: number;
  avgPerWorkday: number;
  projectedTotal: number;
  vsPrevPct: number | null;
}

function countWorkdaysRange(start: Date, end: Date): number {
  let count = 0;
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (d.getTime() <= last.getTime()) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) count++;
    d.setDate(d.getDate() + 1);
  }
  return count;
}

export function computeMonthlyRunRateForecast(opts: {
  selectedMonth: string;
  totalCylinders: number;
  prevTotalCylinders?: number | null;
  generatedAt?: Date;
}): MonthlyRunRateForecast | null {
  const [y, m] = opts.selectedMonth.split("-").map(Number);
  if (!y || !m || opts.totalCylinders <= 0) return null;
  const now = opts.generatedAt ?? new Date();
  if (now.getFullYear() !== y || now.getMonth() + 1 !== m) return null;

  const monthStart = new Date(y, m - 1, 1);
  const monthEnd = new Date(y, m, 0);
  const todayInMonth = new Date(y, m - 1, Math.min(now.getDate(), monthEnd.getDate()));

  const totalWorkdays = Math.max(1, countWorkdaysRange(monthStart, monthEnd));
  const elapsedWorkdays = Math.max(1, countWorkdaysRange(monthStart, todayInMonth));
  if (elapsedWorkdays >= totalWorkdays) return null;

  const avgPerWorkday = Math.round(opts.totalCylinders / elapsedWorkdays);
  const projectedTotal = Math.round((opts.totalCylinders / elapsedWorkdays) * totalWorkdays);
  const vsPrevPct =
    opts.prevTotalCylinders && opts.prevTotalCylinders > 0
      ? pctChange(projectedTotal, opts.prevTotalCylinders)
      : null;

  return {
    elapsedWorkdays,
    totalWorkdays,
    avgPerWorkday,
    projectedTotal,
    vsPrevPct,
  };
}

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

  // ── Pagina 1: Directie-overzicht ──
  r.corporateBanner(
    `Maandrapportage ${monthName}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${isYtd ? " (year-to-date)" : ""}${pFilterLabel}`,
    [
      ["Datum", fmtDate(now)],
      ["Periode", isYtd ? `YTD ${MONTHS_SHORT[m - 1]} ${y}` : monthName],
      ["Vergelijking", cmpShort],
    ],
  );

  r.section("Kerncijfers", `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}`, 30);
  kpiCards(r, input, cmpShort);

  r.section("Managementsamenvatting", "Kernboodschap en belangrijkste bevindingen", 40);
  r.calloutBox(
    "Kernboodschap",
    buildExecutiveHeadline(input, cmpLabel, input.pressureSplit, input.pressureFilter, monthName),
    { accent: SOL.blue, bodySize: 8.2 },
  );
  const findings = titledFindingsForSet(input, cmpLabel, input.pressureSplit, input.pressureFilter);
  if (running) {
    const runRate = !isYtd
      ? computeMonthlyRunRateForecast({
          selectedMonth: input.selectedMonth,
          totalCylinders: input.total.totalCylinders,
          prevTotalCylinders: input.prevTotal?.totalCylinders ?? null,
          generatedAt: now,
        })
      : null;
    if (runRate) {
      findings.push({
        lead: "Maandprognose (run-rate)",
        text: `Op basis van ${runRate.elapsedWorkdays} van ${runRate.totalWorkdays} werkdagen (gem. ${fmt(runRate.avgPerWorkday)} cil./werkdag) komt de verwachte maanduitkomst voor ${monthName} uit op ~${fmt(runRate.projectedTotal)} cilinders${runRate.vsPrevPct != null ? ` (${fmtPct(runRate.vsPrevPct)} t.o.v. ${cmpLabel})` : ""}.`,
      });
    } else {
      findings.push({
        lead: "Lopende maand",
        text: `Let op: ${monthName} is nog niet afgerond; de definitieve maandcijfers kunnen nog toenemen.`,
      });
    }
  }
  r.titledBullets(findings, { columns: 1, lineSize: 8.1 });

  // ── Pagina 2: Overzicht per locatie, Drukverdeling & Cilindergrootte ──
  r.addPage();
  r.section("Overzicht per locatie", "Kengetallen in de rapportageperiode", 30);
  locationOverviewTable(r, input, { cmpLabel: cmpShort, showDryIce: input.toggles.dryIce, showAvg: input.toggles.avgPerOrder });
  pressureTable(r, input.pressureSplit, input.pressureFilter, cmpShort);
  if (input.toggles.sizeDistribution) sizeTable(r, input, false);

  const monthNotes = [
    SOURCE_NOTE,
    `Vergelijkingsperiode: ${periodText(input.prevFromDate, input.prevToDate)} (${input.trendMode === "prev_month" ? "vorige maand" : input.trendMode === "prev_year" ? "dezelfde maand vorig jaar" : "dezelfde periode vorig jaar"}).`,
    "Toelichting locatie-aandeel: het aandeel zegt niets over capaciteit, omzet of efficiency; beide locaties voeren een verschillend productassortiment.",
    exclusionNote(input.hideDigital, input.hideExternal, input.pressureFilter),
  ];

  // ── Pagina 3: Gastypeverdeling, Topklanten & Toelichting ──
  const hasPage3Detail = input.toggles.gasTypes || input.toggles.topCustomers;
  if (hasPage3Detail) {
    r.addPage();
    if (input.toggles.gasTypes) gasTypeTable(r, input, 12, cmpShort, true);
    if (input.toggles.topCustomers) customerTable(r, input, 10, input.toggles.dryIce, true);
  }
  r.notes("Toelichting en definities", monthNotes);

  const pSlug = input.pressureFilter && input.pressureFilter !== "all" ? `_${input.pressureFilter}bar` : "";
  r.save(`SOL_Maandrapportage_${input.selectedMonth}${isYtd ? "_YTD" : ""}${pSlug}.pdf`);
}

// ════════════════════════════════════════════════════════════════════════════
// JAARRAPPORTAGE (4 STRAKKE LIGGENDE A4-PAGINA'S)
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

  // ── Pagina 1: Banner, Kerncijfers, Managementsamenvatting, Side-by-side Locaties & Druk ──
  r.corporateBanner(
    `Jaarrapportage Productie ${year}`,
    `SOL Emmen en SOL Tilburg  |  ${periodText(input.fromDate, input.toDate)}${ytdMode ? " (year-to-date)" : ""}${pFilterLabel}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Rapportjaar", `${year}${ytdMode ? " (YTD)" : ""}`],
      ["Vergelijking", input.prevTotal ? `${prevYear}${ytdMode ? " (YTD)" : ""}` : "geen"],
      ["Scope", input.pressureFilter && input.pressureFilter !== "all" ? `${input.pressureFilter} bar` : input.hideExternal ? "Interne productie" : "Alle gastypen"],
    ],
  );

  r.section("Kerncijfers", input.prevTotal ? `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}` : undefined, 28);
  kpiCards(r, input, String(prevYear));

  r.section("Managementsamenvatting", "Kernboodschap en belangrijkste jaarbevindingen", 36);
  r.calloutBox(
    `Kernboodschap ${year}`,
    buildExecutiveHeadline(input, String(prevYear), input.pressureSplit, input.pressureFilter, `jaar ${year}`),
    { accent: SOL.blue, bodySize: 8.5 },
  );

  const findings = titledFindingsForSet(input, String(prevYear), input.pressureSplit, input.pressureFilter);
  const months = (input.total.monthlyBreakdown ?? []).filter((x) => x.month <= lastMonth);
  const bestMonth = months.length ? months.reduce((a, b) => (b.cylinders > a.cylinders ? b : a)) : null;
  if (bestMonth && showTargets && findings.length >= 5) {
    const expected = ytdMode ? tgtTotal * (dayOfYear(toD) / daysInYear(year)) : tgtTotal;
    const real = input.total.totalCylinders;
    findings.push({
      lead: `Doelstelling ${year} & piek`,
      text: `${fmtShare(real, tgtTotal)} van jaardoel (${fmt(tgtTotal)})${ytdMode ? `, ${fmtSigned(Math.round(real - expected))} cil. t.o.v. schema` : ""}. Piekmaand: ${MONTHS_FULL[bestMonth.month - 1]} (${fmt(bestMonth.cylinders)} cil.).`,
    });
  } else {
    if (bestMonth) {
      findings.push({
        lead: "Maandpiek",
        text: `Drukste maand was ${MONTHS_FULL[bestMonth.month - 1]} met ${fmt(bestMonth.cylinders)} cilinders.`,
      });
    }
    if (showTargets) {
      const expected = ytdMode ? tgtTotal * (dayOfYear(toD) / daysInYear(year)) : tgtTotal;
      const real = input.total.totalCylinders;
      findings.push({
        lead: `Doelstelling ${year}`,
        text: `${fmtShare(real, tgtTotal)} van jaardoel (${fmt(tgtTotal)}) gerealiseerd${ytdMode ? `; t.o.v. tijdspro-rata ${real >= expected ? "op/boven" : "onder"} schema (${fmtSigned(Math.round(real - expected))} cil.)` : ""}.`,
      });
    }
  }
  r.titledBullets(findings, { columns: findings.length > 4 ? 3 : 2, lineSize: 7.85 });

  // ── Pagina 2: Overzicht per locatie, Drukverdeling & Kwartaaloverzicht ──
  r.addPage();
  drawSplitLocationPressure(r, input, {
    cmpLabel: String(prevYear),
    showDryIce: input.toggles.dryIce,
    showAvg: input.toggles.avgPerOrder,
    pressureSplit: input.pressureSplit,
    pressureFilter: input.pressureFilter,
  });

  if (months.length >= 3) {
    const mvQ = (k: ProdLocationKPI | null | undefined) => months.map((mm) => k?.monthlyBreakdown?.find((x) => x.month === mm.month)?.cylinders ?? 0);
    const hasPrevQ = !!input.prevTotal?.monthlyBreakdown?.length;
    const eVals = mvQ(input.emmen);
    const tVals = mvQ(input.tilburg);
    const peVals = mvQ(input.prevEmmen);
    const ptVals = mvQ(input.prevTilburg);
    const quarters = computeQuarterlySeries(
      months.map((mm, i) => ({
        month: mm.month,
        emmen: eVals[i],
        tilburg: tVals[i],
        total: eVals[i] + tVals[i],
        prevTotal: peVals[i] + ptVals[i],
      })),
    );
    if (quarters.length >= 2) {
      const gap = 8;
      const leftW = 156;
      const rightW = r.contentW - leftW - gap;
      const qSecY = r.beginSectionRow(46);
      const qY = r.sectionAt(MARGIN, qSecY, leftW, "Kwartaaloverzicht", `Aandeel en groei t.o.v. ${prevYear}`);
      const qTot = quarters.reduce((s, q) => s + q.total, 0);
      const qPrev = quarters.reduce((s, q) => s + q.prevTotal, 0);
      const qBody = quarters.map((q) => [q.label, fmt(q.emmen), fmt(q.tilburg), fmt(q.total), hasPrevQ ? fmt(q.prevTotal) : "-", hasPrevQ ? fmtPct(pctChange(q.total, q.prevTotal)) : "-", fmtShare(q.total, qTot)]);
      qBody.push(["Totaal", fmt(quarters.reduce((s, q) => s + q.emmen, 0)), fmt(quarters.reduce((s, q) => s + q.tilburg, 0)), fmt(qTot), hasPrevQ ? fmt(qPrev) : "-", hasPrevQ ? fmtPct(pctChange(qTot, qPrev)) : "-", "100,0%"]);
      autoTable(r.doc, r.tableDefaults({
        startY: qY,
        pageBreak: "avoid",
        margin: { left: MARGIN, right: r.pageW - MARGIN - leftW, top: 21, bottom: FOOTER_SPACE },
        head: [["Kwartaal", "Emmen", "Tilburg", `Totaal ${year}`, String(prevYear), "Verschil %", "Aandeel"]],
        body: qBody,
        styles: { font: "helvetica", fontSize: 7.7, cellPadding: { top: 1.75, bottom: 1.75, left: 1.6, right: 1.6 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 22 }, 3: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === qBody.length - 1) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
          if (d.section === "body" && d.column.index === 5) d.cell.styles.textColor = signColor(d.cell.raw);
        },
      }));
      const qEnd = ((r.doc as any).lastAutoTable?.finalY ?? qY) as number;
      const qBest = quarters.reduce((b, q) => (q.total > b.total ? q : b), quarters[0]);
      const qNotes: string[] = [
        `Piekperiode: hoogste kwartaaloutput in ${qBest.label} met ${fmt(qBest.total)} cilinders (${fmtShare(qBest.total, qTot)} van jaartotaal).`,
      ];
      if (showTargets) {
        qNotes.push(`Jaardoel ${year}: ${fmt(qTot)} van ${fmt(tgtTotal)} cilinders gerealiseerd (${fmtShare(qTot, tgtTotal)}).`);
      }
      if (ytdMode) {
        qNotes.push(`Kanttekening YTD: ${MONTHS_FULL[toD.getMonth()]} betreft een lopende maand t/m ${toD.getDate()} ${MONTHS_FULL[toD.getMonth()]}.`);
      }
      r.calloutBox(
        "Seizoens- & doelduiding",
        qNotes,
        {
          x: MARGIN + leftW + gap,
          y: qY,
          width: rightW,
          accent: SOL.blue,
          bodySize: 7.9,
          minHeight: Math.max(0, qEnd - qY),
        },
      );
      r.y = Math.max(qEnd, r.y) + 5;
    }
  }

  const yearNotes = [
    SOURCE_NOTE,
    ytdMode
      ? `Year-to-date: beide jaren worden vergeleken tot en met dezelfde kalenderdag (${toD.getDate()} ${MONTHS_FULL[toD.getMonth()]}). De lopende maand is daardoor onvolledig.`
      : "Volledig kalenderjaar: alle maanden van het gekozen jaar zijn meegenomen.",
    showTargets ? `Doelstellingen ${year}: Emmen ${fmt(tgtE)}, Tilburg ${fmt(tgtT)} cilinders (maanddoel = jaardoel / 12).` : "",
    exclusionNote(input.hideDigital, input.hideExternal, input.pressureFilter),
  ];

  // ── Pagina 3: Maandverloop (Grafiek + Tabel met royale ruimte) ──
  if (input.toggles.monthly && months.length) {
    r.addPage();
    const hasPrev = !!input.prevTotal?.monthlyBreakdown?.length;
    r.section("Cilinders per maand", hasPrev ? `${year} (donker) vs ${prevYear} (licht)` : String(year), 72);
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
    r.barChart({ height: 55, categories: months.map((mm) => MONTHS_SHORT[mm.month - 1]), series });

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
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.4, bottom: 1.4, left: 1.3, right: 1.3 }, textColor: SOL.text, halign: "right" },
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
          d.cell.styles.fontSize = 7.2;
          if (d.column.index === 0) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
          else d.cell.styles.textColor = signColor(d.cell.raw);
        }
        if (row.kind === "cur" && row.total) d.cell.styles.fontStyle = "bold";
      },
    }));
    r.afterTable(5.5);
  }

  // ── Pagina 4: Gastypeverdeling + Cilindergrootte (grafiek en tabel naast elkaar) ──
  const hasSizes = input.toggles.sizeDistribution && (input.emmen.sizeDistribution.length > 0 || input.tilburg.sizeDistribution.length > 0);
  const hasCust = input.toggles.topCustomers && input.total.topCustomers.length > 0;
  if (input.toggles.gasTypes || hasSizes) {
    r.addPage();
    if (input.toggles.gasTypes) gasTypeTable(r, input, 12, String(prevYear), true);
    if (hasSizes) {
      const sizes = Array.from(new Set([...input.emmen.sizeDistribution, ...input.tilburg.sizeDistribution].map((x) => x.size)));
      const getSz = (k: ProdLocationKPI, size: string) => k.sizeDistribution.find((x) => x.size === size)?.count ?? 0;
      const allSzRows = sizes
        .map((size) => ({ size, e: getSz(input.emmen, size), t: getSz(input.tilburg, size) }))
        .map((x) => ({ ...x, tot: x.e + x.t }))
        .sort((a, b) => b.tot - a.tot);
      const szGrand = allSzRows.reduce((a, x) => a + x.tot, 0) || 1;
      const TOP_SIZES = 9;
      const topSz = allSzRows.slice(0, TOP_SIZES);
      const restSz = allSzRows.slice(TOP_SIZES);
      const restE = restSz.reduce((a, x) => a + x.e, 0);
      const restT = restSz.reduce((a, x) => a + x.t, 0);
      const restTot = restE + restT;

      const barItems = [
        ...topSz.map((x) => ({
          label: SIZE_LABELS[x.size] ?? safe(x.size),
          value: x.tot,
          color: x.size === "bundle" || parseLiters(x.size) >= 300 ? SOL.accent : SOL.blue,
        })),
        ...(restSz.length > 0 ? [{ label: `Overige maten (${restSz.length})`, value: restTot, color: SOL.blueTint }] : []),
      ];
      const tblBody = [
        ...topSz.map((x) => [SIZE_LABELS[x.size] ?? safe(x.size), fmt(x.e), fmt(x.t), fmt(x.tot), fmtShare(x.tot, szGrand)]),
        ...(restSz.length > 0 ? [[`Overige maten (${restSz.length})`, fmt(restE), fmt(restT), fmt(restTot), fmtShare(restTot, szGrand)]] : []),
        ["Totaal", fmt(allSzRows.reduce((a, x) => a + x.e, 0)), fmt(allSzRows.reduce((a, x) => a + x.t, 0)), fmt(szGrand), "100,0%"],
      ];
      const szTotalIdx = tblBody.length - 1;
      const barRowH = 5.4;
      const neededBlockH = Math.max(barItems.length * barRowH + 5, (tblBody.length + 1) * 4.8 + 4);
      const szSubtitle = restSz.length > 0
        ? `Top ${topSz.length} van ${allSzRows.length} maten + overige · Verdeling Emmen vs. Tilburg`
        : "Verdeling Emmen vs. Tilburg";
      r.section("Cilindergrootte", szSubtitle, neededBlockH);

      const blockTopY = r.y;
      const gap = 9;
      const leftW = 124;
      const rx = MARGIN + leftW + gap;

      // Links: horizontale staafgrafiek
      const afterBarsY = r.hBarList(MARGIN, blockTopY + 3.0, leftW, barItems, szGrand, { rowH: barRowH, fontSize: 7.4 });
      r.font("italic", 6.8);
      r.text(SOL.muted);
      r.doc.text("Goud/amber = bundels en pakketten (vanaf 300 L).", MARGIN, afterBarsY + 1.8);

      // Rechts naast de grafiek: uitsplitsing Emmen vs. Tilburg
      autoTable(r.doc, r.tableDefaults({
        startY: blockTopY,
        pageBreak: "avoid",
        margin: { left: rx, right: MARGIN, top: 18, bottom: FOOTER_SPACE },
        head: [["Grootte", "Emmen", "Tilburg", "Totaal", "Aandeel"]],
        body: tblBody,
        styles: { font: "helvetica", fontSize: 7.3, cellPadding: { top: 1.05, bottom: 1.05, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold" }, 3: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && restSz.length > 0 && d.row.index === szTotalIdx - 1) {
            d.cell.styles.fontStyle = "italic";
            d.cell.styles.textColor = SOL.muted;
          }
          if (d.section === "body" && d.row.index === szTotalIdx) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
        },
      }));
      const szTblEndY = ((r.doc as any).lastAutoTable?.finalY ?? blockTopY) as number;
      r.y = Math.max(afterBarsY + 4.5, szTblEndY + 4);
    }
  }

  // ── Pagina 5: Topklanten (eigen pagina) + Meerjarentrend ──
  const trend = (input.multiYear ?? []).filter((t) => t.total > 0).sort((a, b) => a.year - b.year);
  const showTrend = input.toggles.multiYearTrend && trend.length > 1;
  if (hasCust) {
    r.addPage();
    const cList = [...input.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders).slice(0, 10);
    const top3C = fmtShare(cList.slice(0, 3).reduce((a, c) => a + c.cylinders, 0), input.total.totalCylinders);
    const top10C = fmtShare(cList.reduce((a, c) => a + c.cylinders, 0), input.total.totalCylinders);
    const withDry = input.toggles.dryIce && cList.some((c) => (c.dryIceKg ?? 0) > 0);
    const findC = (k: ProdLocationKPI, name: string) => k.topCustomers.find((c) => c.name === name)?.cylinders ?? 0;
    r.section("Topklanten (Top 10)", `Top 3: ${top3C} · Top 10: ${top10C} van totaalvolume`, 64);
    const head = ["#", "Klant", "Type", "Emmen", "Tilburg", "Totaal", "Aandeel", ...(withDry ? ["Droogijs (kg)"] : [])];
    autoTable(r.doc, r.tableDefaults({
      startY: r.y,
      pageBreak: "avoid",
      head: [head],
      body: cList.map((c, i) => [
        String(i + 1),
        safe(c.name),
        classifyCustomerType(c.name),
        fmt(findC(input.emmen, c.name)),
        fmt(findC(input.tilburg, c.name)),
        fmt(c.cylinders),
        fmtShare(c.cylinders, input.total.totalCylinders),
        ...(withDry ? [fmt(c.dryIceKg ?? 0)] : []),
      ]),
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.25, bottom: 1.25, left: 1.6, right: 1.6 }, textColor: SOL.text, halign: "right" },
      columnStyles: {
        0: { halign: "center", cellWidth: 8, textColor: SOL.muted },
        1: { halign: "left", cellWidth: withDry ? 96 : 114 },
        2: { halign: "center", cellWidth: 18 },
        5: { fontStyle: "bold" },
      },
      didParseCell: (d) => {
        if (d.section === "head") {
          if (d.column.index === 1) d.cell.styles.halign = "left";
          if (d.column.index === 0 || d.column.index === 2) d.cell.styles.halign = "center";
          return;
        }
        if (d.column.index === 2) {
          if (d.cell.raw === "Intern") { d.cell.styles.textColor = SOL.blue; d.cell.styles.fontStyle = "bold"; }
          else if (d.cell.raw === "Verzamel") { d.cell.styles.textColor = SOL.muted; d.cell.styles.fontStyle = "italic"; }
        }
      },
    }));
    r.afterTable(5.5);
  } else {
    r.addPage();
  }

  // ── Meerjarentrend (op dezelfde pagina onder Topklanten indien voldoende ruimte, anders automatisch nieuwe pagina) ──
  if (showTrend) {
    const fullTrend = trend.filter((t) => !(ytdMode && t.year === year && year === now.getFullYear()));
    const cagrText = fullTrend.length >= 2 && fullTrend[0].total > 0
      ? (() => {
          const span = fullTrend[fullTrend.length - 1].year - fullTrend[0].year;
          if (span <= 0) return "";
          const cagr = (Math.pow(fullTrend[fullTrend.length - 1].total / fullTrend[0].total, 1 / span) - 1) * 100;
          return ` · Gem. groei (${fullTrend[0].year}-${fullTrend[fullTrend.length - 1].year}): ${fmtPct(cagr)}/jr`;
        })()
      : "";
    r.section("Meerjarentrend", `Volledige kalenderjaren; lopend jaar t/m vandaag${cagrText}`, 62);
    const gap = 8;
    const chartW = 108;
    const trendStartY = r.y;
    r.barChart({
      x: MARGIN,
      width: chartW,
      height: 42,
      categories: trend.map((t) => (ytdMode && t.year === year && year === now.getFullYear() ? `${t.year} (YTD)` : String(t.year))),
      series: [
        { label: "SOL Emmen", color: SOL.blue, values: trend.map((t) => t.emmen) },
        { label: "SOL Tilburg", color: SOL.lightBlue, values: trend.map((t) => t.tilburg) },
      ],
    });
    const chartEndY = r.y;
    const body = trend.map((t, i) => {
      const prev = i > 0 ? trend[i - 1] : null;
      const running = ytdMode && t.year === year && year === now.getFullYear();
      return [running ? `${t.year} (lopend)` : String(t.year), fmt(t.emmen), fmt(t.tilburg), fmt(t.total), running ? "lopend jaar" : prev ? fmtPct(pctChange(t.total, prev.total)) : "-", fmtShare(t.emmen, t.total), fmtShare(t.tilburg, t.total)];
    });
    autoTable(r.doc, r.tableDefaults({
      startY: trendStartY + 1.5,
      pageBreak: "avoid",
      margin: { left: MARGIN + chartW + gap, right: MARGIN, top: 21, bottom: FOOTER_SPACE },
      head: [["Jaar", "Emmen", "Tilburg", "Totaal", "Groei", "Emmen %", "Tilburg %"]],
      body,
      styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.6, bottom: 1.6, left: 1.6, right: 1.6 }, textColor: SOL.text, halign: "right" },
      columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 25 }, 3: { fontStyle: "bold" } },
      didParseCell: (d) => {
        if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
        if (d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
      },
    }));
    const tblEndY = ((r.doc as any).lastAutoTable?.finalY ?? trendStartY) as number;
    r.y = Math.max(chartEndY, tblEndY + 3.5);
  }

  // Strategische jaarconclusies (op nieuwe slotpagina als de huidige pagina al gevuld is)
  r.section("Jaarconclusies & aandachtspunten voor volgend jaar", "Gebaseerd op geregistreerde jaarcijfers", 78);
  const sortedYearCust = [...input.total.topCustomers].sort((a, b) => b.cylinders - a.cylinders);
  const extYearTop = sortedYearCust.find((c) => classifyCustomerType(c.name) === "Extern") ?? sortedYearCust[0];
  const gTop3Year = [...input.total.gasTypeDistribution].sort((a, b) => b.count - a.count).slice(0, 3);
  const g3ShareYear = fmtShare(gTop3Year.reduce((a, g) => a + g.count, 0), input.total.totalCylinders);

  r.insightCards(
    [
      input.pressureSplit && input.pressureSplit.p300 > 0 && (!input.pressureFilter || input.pressureFilter === "all")
        ? {
            title: "Groei & capaciteitsverdeling",
            accent: SOL.blue,
            analysis: `SOL Emmen vertegenwoordigt ${fmtShare(input.emmen.totalCylinders, input.total.totalCylinders)} van het jaarvolume; 300 bar bereikte ${fmt(input.pressureSplit.p300)} cilinders (${input.pressureSplit.prevP300 > 0 ? fmtPct(pctChange(input.pressureSplit.p300, input.pressureSplit.prevP300)) : "n.v.t."}) en draait volledig in Emmen.`,
            advice: "Borg 300 bar-redundantie en extra wisselrekken in Emmen als investeringsprioriteit.",
          }
        : {
            title: "Groei & capaciteitsverdeling",
            accent: SOL.blue,
            analysis: `SOL Tilburg vertegenwoordigt ${fmtShare(input.tilburg.totalCylinders, input.total.totalCylinders)} van het totaalvolume en SOL Emmen ${fmtShare(input.emmen.totalCylinders, input.total.totalCylinders)}.`,
            advice: "Stem investeringen af op de snelst groeiende productlijnen en voorkom overcapaciteit op krimpende stromen.",
          },
      {
        title: "Assortiment, klanten & doelstellingen",
        accent: SOL.accent,
        analysis: `De top 3 gastypen vormen ${g3ShareYear} van het jaarvolume${extYearTop ? `; grootste externe klant is ${safe(extYearTop.name)} (${fmtShare(extYearTop.cylinders, input.total.totalCylinders)})` : ""}.${showTargets ? ` Gerealiseerd t.o.v. jaardoel (${fmt(tgtTotal)}): ${fmtShare(input.total.totalCylinders, tgtTotal)}.` : ""}`,
        advice: "Gebruik deze kerncijfers als uitgangspunt voor kwartaalprognoses en bundel-/batchplanning.",
      },
    ],
    { bodySize: 7.45 },
  );

  r.notes("Toelichting, doelstellingen en definities", yearNotes);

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

function parseLiters(label: string): number {
  const m = String(label ?? "").replace(",", ".").match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : 0;
}

function classifyCustomerType(name: string): "Intern" | "Verzamel" | "Extern" {
  const kind = classifyReportCustomer(name);
  if (kind === "intern") return "Intern";
  if (kind === "verzamel") return "Verzamel";
  return "Extern";
}

function isEndOfMonthIso(iso: string): boolean {
  const d = isoToDate(iso);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  return next.getDate() === 1;
}

function drawSplitBarAt(
  r: SolReport,
  x: number,
  y: number,
  w: number,
  parts: { label: string; value: number; color: [number, number, number] }[],
): number {
  const total = parts.reduce((s, p) => s + p.value, 0);
  let cx = x;
  parts.forEach((p) => {
    const pw = total > 0 ? (p.value / total) * w : w / parts.length;
    r.fill(p.color);
    r.doc.rect(cx, y, pw, 2.3, "F");
    cx += pw;
  });
  r.font("normal", 7.1);
  r.text(SOL.muted);
  parts.forEach((p, i) => {
    const lbl = `${p.label} ${fmtShare(p.value, total)}`;
    if (i === 0) r.doc.text(safe(lbl), x, y + 5.6);
    else if (i === parts.length - 1) r.doc.text(safe(lbl), x + w, y + 5.6, { align: "right" });
    else r.doc.text(safe(lbl), x + w / 2, y + 5.6, { align: "center" });
  });
  return y + 8.5;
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
  const hasPressureSplit =
    Boolean(input.pressureSplit && input.pressureSplit.p300 > 0) &&
    (!input.pressureFilter || input.pressureFilter === "all");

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

  const weekendDay = dailyStats?.weekdays.find((w) => w.dayIndex === 6) ?? null;
  const sundayDay = dailyStats?.weekdays.find((w) => w.dayIndex === 0) ?? null;
  const totalWeekendDays = (weekendDay?.combinedDays ?? 0) + (sundayDay?.combinedDays ?? 0);
  const tilburgWeekendDays = (weekendDay?.tilburgDays ?? 0) + (sundayDay?.tilburgDays ?? 0);
  const emmenWeekendDays = (weekendDay?.emmenDays ?? 0) + (sundayDay?.emmenDays ?? 0);
  const weekendCylinders = (weekendDay?.combinedTotal ?? 0) + (sundayDay?.combinedTotal ?? 0);

  const sortedGas = [...input.gasTypes].sort((a, b) => b.count - a.count);
  const activeGasTypes = sortedGas.filter((g) => g.count > 0);
  const top3Gas = activeGasTypes.slice(0, 3);
  const top3GasSum = top3Gas.reduce((s, g) => s + g.count, 0);
  const sortedCust = [...input.topCustomers].sort((a, b) => b.cylinders - a.cylinders);
  const internalCustCyl = sortedCust
    .filter((c) => classifyCustomerType(c.name) === "Intern")
    .reduce((s, c) => s + c.cylinders, 0);
  const externalNamedTop = sortedCust.filter((c) => classifyCustomerType(c.name) === "Extern");

  const sizeTotal = input.sizes.reduce((s, x) => s + x.count, 0) || input.cylinders;
  const smallSizeCyl = input.sizes.filter((s) => parseLiters(s.size) > 0 && parseLiters(s.size) <= 10).reduce((s, x) => s + x.count, 0);
  const bundleSizeCyl = input.sizes.filter((s) => parseLiters(s.size) >= 300).reduce((s, x) => s + x.count, 0);
  const stdSizeCyl = Math.max(0, sizeTotal - smallSizeCyl - bundleSizeCyl);

  const dryDonePct = input.dryIceOrders > 0 ? Math.round((input.dryIceCompleted / input.dryIceOrders) * 100) : 0;
  const avgDryKg = input.dryIceOrders > 0 ? input.dryIceKg / input.dryIceOrders : 0;
  const dryStatusCaveat = showDryIce && input.dryIceOrders > 0 && dryDonePct < 50 && input.dryIcePlanned > 0;

  const baseScopeBadge = input.hideExternal
    ? "Interne productie (excl. extern)"
    : "Incl. externe producten";
  const scopeBadge =
    input.pressureFilter && input.pressureFilter !== "all"
      ? `${baseScopeBadge} · ${input.pressureFilter} bar`
      : baseScopeBadge;

  // ══════════════════════════════════════════════════════════════════════════
  // PAGINA 1 — MANAGEMENTSAMENVATTING, KERNCIJFERS, VESTIGINGEN & DRUKKLASSE
  // ══════════════════════════════════════════════════════════════════════════
  r.corporateBanner(
    "Directierapportage Productie",
    `${input.locationLabel}  |  ${periodText(input.fromDate, input.toDate)}${input.isYtd ? " (year-to-date)" : ""}`,
    [
      ["Rapportdatum", fmtDate(now)],
      ["Vergelijking", periodText(input.prevFromDate, input.prevToDate)],
      ["Scope", scopeBadge],
      ["Productiedagen", dailyStats ? `${fmt(dailyStats.total.activeDays)} actief / ${fmt(input.workdaysCount)} ma-vr` : `${fmt(input.workdaysCount)} werkdgn`],
    ],
  );

  // 1. Kerncijfers
  r.section("Kerncijfers", `Vergeleken met ${periodText(input.prevFromDate, input.prevToDate)}`, 28);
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
            label: "Droogijs (Emmen)",
            value: fmt(input.dryIceKg),
            unit: "kg",
            corner: `${fmt(input.dryIceOrders)} orders`,
            footnote: `${fmt(input.dryIceCompleted)} klaar / ${fmt(input.dryIcePlanned)} open${dryStatusCaveat ? "*" : ""}`,
            delta: dryDelta != null ? fmtPct(dryDelta) : `Gem. ${fmt(avgDryKg, 0)} kg/ord.`,
            deltaValue: dryDelta,
            accent: SOL.accent,
          },
        ]
      : []),
    {
      label: "Gem. / werkdag",
      value: fmt(input.avgPerWorkday),
      unit: "cil./dag",
      corner: `${fmt(input.workdaysCount)} dgn (ma-vr)`,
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

  // 2. Managementsamenvatting
  r.section("Managementsamenvatting", "Kernboodschap en belangrijkste bevindingen", 42);
  const eDelta = pctChange(input.emmenCylinders, input.prevEmmenCylinders);
  const tDelta = pctChange(input.tilburgCylinders, input.prevTilburgCylinders);
  const p300Delta = input.pressureSplit && input.pressureSplit.prevP300 > 0
    ? pctChange(input.pressureSplit.p300, input.pressureSplit.prevP300)
    : null;

  let headlineBody = `In ${periodText(input.fromDate, input.toDate)} zijn ${fmt(input.cylinders)} ${input.hideExternal ? "interne " : ""}cilinders gevuld (${fmt(input.cylinderOrders)} regels).`;
  if (input.prevCylinders > 0 && isAll && hasPressureSplit && input.pressureSplit) {
    if (eDelta != null && tDelta != null && eDelta > 2 && tDelta <= 1.5) {
      headlineBody = `De totale productie steeg met ${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)} cilinders) naar ${fmt(input.cylinders)} stuks (tempo ${pacePct ?? 100}%). De groei wordt vrijwel volledig gedreven door SOL Emmen (${fmtPct(eDelta)}) en 300 bar-technologie (${fmtPct(p300Delta)}, uitsluitend in Emmen), terwijl SOL Tilburg op een hoog niveau stabiliseert (${fmtPct(tDelta)})${tilburgWeekendDays > 0 ? ` met ${tilburgWeekendDays} actieve weekenddagen` : ""}.`;
    } else if (eDelta != null && tDelta != null && eDelta > 0 && tDelta > 0) {
      headlineBody = `De totale productie steeg met ${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)} cilinders) naar ${fmt(input.cylinders)} stuks (tempo ${pacePct ?? 100}%). Zowel SOL Emmen (${fmtPct(eDelta)}) als SOL Tilburg (${fmtPct(tDelta)}) dragen bij aan de groei, met de sterkste versnelling bij 300 bar-vullingen (${fmtPct(p300Delta)}, uitsluitend in Emmen)${tilburgWeekendDays > 0 ? `; Tilburg draaide ${tilburgWeekendDays} weekenddagen` : ""}.`;
    } else {
      headlineBody = `De totale productie veranderde met ${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)} cilinders) naar ${fmt(input.cylinders)} stuks: SOL Emmen ${fmtPct(eDelta)}, SOL Tilburg ${fmtPct(tDelta)}, en 300 bar ${fmtPct(p300Delta)} (100% Emmen).`;
    }
  } else if (input.prevCylinders > 0) {
    headlineBody = `De totale productie veranderde met ${fmtPct(cylDelta)} (${fmtSigned(input.cylinders - input.prevCylinders)} cilinders) naar ${fmt(input.cylinders)} stuks ten opzichte van ${input.comparisonLabel} (gem. ${fmt(input.avgPerWorkday)} cilinders per werkdag ma-vr).`;
  }
  r.calloutBox("Kernboodschap voor de directie", headlineBody, { accent: SOL.blue, bodySize: 8.7 });

  const execItems: { lead: string; text: string }[] = [];
  if (isAll && input.cylinders > 0) {
    execItems.push({
      lead: "Vestigingsverschuiving",
      text: `SOL Tilburg blijft de grootste productielocatie (${fmt(input.tilburgCylinders)} cil. / ${fmtShare(input.tilburgCylinders, input.cylinders)}, ${fmtPct(tDelta)}), maar SOL Emmen groeit sterk naar ${fmt(input.emmenCylinders)} cil. (${fmtShare(input.emmenCylinders, input.cylinders)}, ${fmtPct(eDelta)}).`,
    });
  }
  if (hasPressureSplit && input.pressureSplit) {
    const { p200, p300 } = input.pressureSplit;
    const pTot = p200 + p300;
    const eShare300 = input.emmenCylinders > 0 ? fmtShare(p300, input.emmenCylinders) : fmtShare(p300, pTot);
    execItems.push({
      lead: "300 bar-expansie (Emmen)",
      text: `${fmt(p300)} cilinders (${fmtShare(p300, pTot)} van totaal${isAll ? `, ${eShare300} van Emmen` : ""}) op 300 bar${p300Delta != null ? `, ${fmtPct(p300Delta)} (${fmtSigned(p300 - input.pressureSplit.prevP300)}) t.o.v. ${cmpShort}` : ""}. Overige ${fmt(p200)} betreffen 200 bar.`,
    });
  }
  if (dailyStats && dailyStats.busiestWeekday) {
    const quiet = dailyStats.quietestWeekday;
    const peakStr = dailyStats.total.peakDate ? ` Piekdag: ${fmtDate(isoToDate(dailyStats.total.peakDate))} (${fmt(dailyStats.total.peakCount)} cil.).` : "";
    execItems.push({
      lead: "Dagdrukte & weekend",
      text: `${dailyStats.busiestWeekday.fullLabel} is het drukst (${fmt(dailyStats.busiestWeekday.combinedAvg)} cil./dag)${quiet ? `, ${quiet.fullLabel.toLowerCase()} het rustigst (${fmt(quiet.combinedAvg)}/dag)` : ""}.${isAll && totalWeekendDays > 0 ? ` Tilburg draaide ${tilburgWeekendDays} weekenddagen (Emmen: ${emmenWeekendDays}).` : ""}${peakStr}`,
    });
  }
  if (input.monthlySeries.length > 0) {
    const bestM = input.monthlySeries.reduce((b, m) => (m.total > b.total ? m : b), input.monthlySeries[0]);
    const fullMonths = input.monthlySeries.filter((m) => !(m.month === isoToDate(input.toDate).getMonth() + 1 && !isEndOfMonthIso(input.toDate)));
    const lowM = (fullMonths.length > 0 ? fullMonths : input.monthlySeries).reduce((b, m) => (m.total < b.total ? m : b), (fullMonths[0] ?? input.monthlySeries[0]));
    execItems.push({
      lead: "Seizoensverloop",
      text: `Hoogste maandproductie in ${MONTHS_FULL[bestM.month - 1]} (${fmt(bestM.total)} cil.), laagste volledige maand in ${MONTHS_FULL[lowM.month - 1]} (${fmt(lowM.total)} cil.).`,
    });
  }
  if (top3Gas.length > 0) {
    execItems.push({
      lead: "Assortimentsfocus",
      text: `Top 3 gassoorten (${top3Gas.map((g) => safe(g.name)).join(", ")}) leveren ${fmtShare(top3GasSum, input.cylinders)}. Bundels (vanaf 300 L) beslaan ${fmtShare(bundleSizeCyl, sizeTotal)}.`,
    });
  }
  if (sortedCust.length > 0) {
    const leadExt = externalNamedTop[0];
    const top1 = leadExt ?? sortedCust[0];
    const custLeadText = leadExt
      ? `Grootste externe klant is ${safe(leadExt.name)} (${fmtShare(leadExt.cylinders, input.cylinders)}; eigen SOL-cilinders ${fmtShare(internalCustCyl, input.cylinders)}).`
      : `Grootste afnemer is ${safe(top1.name)} (${fmtShare(top1.cylinders, input.cylinders)} over ${fmt(input.activeCustomers)} klanten).`;
    execItems.push({
      lead: "Klantprofiel & droogijs",
      text: `${custLeadText}${showDryIce && input.dryIceKg > 0 ? ` Droogijs Emmen: ${fmt(input.dryIceKg)} kg (${fmt(input.dryIceOrders)} orders${dryStatusCaveat ? ", *statusachterstand" : ""}).` : ""}`,
    });
  }
  r.titledBullets(execItems, { columns: execItems.length > 4 ? 3 : 2, lineSize: 7.85 });

  // ══════════════════════════════════════════════════════════════════════════
  // PAGINA 2 — VESTIGINGSPRESTATIES, DRUKKLASSE & DAGSPREIDING
  // ══════════════════════════════════════════════════════════════════════════
  r.addPage();
  if (isAll && hasPressureSplit && input.pressureSplit) {
    const gap = 8;
    const leftW = 156;
    const rightW = r.contentW - leftW - gap;
    const secY = r.beginSectionRow(48);
    const leftStart = r.sectionAt(MARGIN, secY, leftW, "Prestaties per vestiging", `Groei t.o.v. ${cmpShort}`);
    const rightStart = r.sectionAt(MARGIN + leftW + gap, secY, rightW, "Drukverdeling (200 vs. 300 bar)", "300 bar: 100% Emmen");

    const lBarEnd = drawSplitBarAt(r, MARGIN, leftStart + 0.5, leftW, [
      { label: "SOL Emmen", value: input.emmenCylinders, color: SOL.blue },
      { label: "SOL Tilburg", value: input.tilburgCylinders, color: SOL.lightBlue },
    ]);
    const { p200, p300, prevP200, prevP300, top300Products } = input.pressureSplit;
    const pTotal = p200 + p300;
    const prevPTotal = prevP200 + prevP300;
    const rBarEnd = drawSplitBarAt(r, MARGIN + leftW + gap, rightStart + 0.5, rightW, [
      { label: "200 bar", value: p200, color: SOL.blue },
      { label: "300 bar", value: p300, color: SOL.accent },
    ]);

    const tblStart = Math.max(lBarEnd, rBarEnd) + 0.5;
    const locRows: string[][] = [
      [
        "SOL Emmen",
        fmt(input.emmenCylinders),
        fmtShare(input.emmenCylinders, input.cylinders),
        dailyStats ? fmt(dailyStats.emmen.activeDays) : "-",
        dailyStats ? fmt(dailyStats.emmen.avgPerActiveDay) : "-",
        fmt(input.prevEmmenCylinders),
        fmtPct(eDelta),
        fmt(input.dryIceKg),
      ],
      [
        "SOL Tilburg",
        fmt(input.tilburgCylinders),
        fmtShare(input.tilburgCylinders, input.cylinders),
        dailyStats ? fmt(dailyStats.tilburg.activeDays) : "-",
        dailyStats ? fmt(dailyStats.tilburg.avgPerActiveDay) : "-",
        fmt(input.prevTilburgCylinders),
        fmtPct(tDelta),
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
        startY: tblStart,
        margin: { left: MARGIN, right: r.pageW - MARGIN - leftW, top: 18, bottom: FOOTER_SPACE },
        head: [["Vestiging", "Cilinders", "Aandeel", "Dgn*", "Gem./d*", cmpShort, "Verschil", "Droogijs"]],
        body: locRows,
        styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 24 }, 1: { fontStyle: "bold" } },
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
    const leftEndY = ((r.doc as any).lastAutoTable?.finalY ?? tblStart) as number;

    const pRows: string[][] = [
      ["200 bar", fmt(p200), fmtShare(p200, pTotal), prevP200 > 0 ? fmt(prevP200) : "-", prevP200 > 0 ? fmtPct(pctChange(p200, prevP200)) : "-"],
      ["300 bar", fmt(p300), fmtShare(p300, pTotal), prevP300 > 0 ? fmt(prevP300) : "-", prevP300 > 0 ? fmtPct(pctChange(p300, prevP300)) : "-"],
      ["Totaal", fmt(pTotal), "100,0%", prevPTotal > 0 ? fmt(prevPTotal) : "-", prevPTotal > 0 ? fmtPct(pctChange(pTotal, prevPTotal)) : "-"],
    ];
    autoTable(
      r.doc,
      r.tableDefaults({
        startY: tblStart,
        margin: { left: MARGIN + leftW + gap, right: MARGIN, top: 18, bottom: FOOTER_SPACE },
        head: [["Druk", "Cilinders", "Aandeel", cmpShort, "Verschil"]],
        body: pRows,
        styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.5, bottom: 1.5, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 16 }, 1: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "body" && d.row.index === 2) {
            d.cell.styles.fillColor = SOL.totalRow;
            d.cell.styles.fontStyle = "bold";
          }
          if (d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
          if (d.section === "body" && d.column.index === 3 && d.row.index !== 2) d.cell.styles.textColor = SOL.muted;
        },
      }),
    );
    const rightEndY = ((r.doc as any).lastAutoTable?.finalY ?? tblStart) as number;
    const footY = Math.max(leftEndY, rightEndY) + 3.2;
    r.font("italic", 6.8);
    r.text(SOL.muted);
    r.doc.text("* Dgn / Gem./d op basis van alle actieve kalenderdagen (>0 cil., incl. zaterdag). Zie de toelichting achteraan voor aansluiting met ma-vr werkdagen.", MARGIN, footY);
    if (top300Products.length > 0) {
      const top300Line = `Top 300 bar: ${top300Products.slice(0, 2).map((x) => `${safe(x.name)} (${fmt(x.count)})`).join(", ")}`;
      r.doc.text(r.doc.splitTextToSize(top300Line, rightW)[0] as string, MARGIN + leftW + gap, footY);
    }
    r.y = footY + 5.5;
  } else {
    if (isAll) {
      r.section("Prestaties per vestiging", `Verdeling, dagproductie en groei t.o.v. ${cmpShort}`, 32);
      r.splitBar([
        { label: "SOL Emmen", value: input.emmenCylinders, color: SOL.blue },
        { label: "SOL Tilburg", value: input.tilburgCylinders, color: SOL.lightBlue },
      ]);
      autoTable(
        r.doc,
        r.tableDefaults({
          head: [["Vestiging", "Cilinders", "Aandeel", "Actieve dgn", "Gem. / dag", `Vorig jaar (${cmpShort})`, "Verschil %", "Droogijs (kg)"]],
          body: [
            ["SOL Emmen", fmt(input.emmenCylinders), fmtShare(input.emmenCylinders, input.cylinders), dailyStats ? fmt(dailyStats.emmen.activeDays) : "-", dailyStats ? fmt(dailyStats.emmen.avgPerActiveDay) : "-", fmt(input.prevEmmenCylinders), fmtPct(eDelta), fmt(input.dryIceKg)],
            ["SOL Tilburg", fmt(input.tilburgCylinders), fmtShare(input.tilburgCylinders, input.cylinders), dailyStats ? fmt(dailyStats.tilburg.activeDays) : "-", dailyStats ? fmt(dailyStats.tilburg.avgPerActiveDay) : "-", fmt(input.prevTilburgCylinders), fmtPct(tDelta), "-"],
            ["Totaal", fmt(input.cylinders), "100,0%", dailyStats ? fmt(dailyStats.total.activeDays) : fmt(input.workdaysCount), dailyStats ? fmt(dailyStats.total.avgPerActiveDay) : fmt(input.avgPerWorkday), fmt(input.prevCylinders), fmtPct(cylDelta), fmt(input.dryIceKg)],
          ],
          columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 40 }, 1: { fontStyle: "bold" } },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
            if (d.section === "body" && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
            if (d.section === "body" && d.column.index === 6) d.cell.styles.textColor = signColor(d.cell.raw);
          },
        }),
      );
      r.afterTable(5);
    }
    if (hasPressureSplit && input.pressureSplit) {
      const { p200, p300, prevP200, prevP300, top300Products } = input.pressureSplit;
      const pTotal = p200 + p300;
      const prevPTotal = prevP200 + prevP300;
      r.section("Drukverdeling (200 bar vs. 300 bar)", "Alle 300 bar cilinders en pakketten worden uitsluitend in SOL Emmen gevuld", 28);
      autoTable(
        r.doc,
        r.tableDefaults({
          head: [["Drukklasse", "Cilinders", "Aandeel", `Vorig jaar (${cmpShort})`, "Verschil %", "Topproducten"]],
          body: [
            ["200 bar", fmt(p200), fmtShare(p200, pTotal), prevP200 > 0 ? fmt(prevP200) : "-", prevP200 > 0 ? fmtPct(pctChange(p200, prevP200)) : "-", "Reguliere cilinders & pakketten"],
            ["300 bar", fmt(p300), fmtShare(p300, pTotal), prevP300 > 0 ? fmt(prevP300) : "-", prevP300 > 0 ? fmtPct(pctChange(p300, prevP300)) : "-", top300Products.slice(0, 3).map((x) => `${safe(x.name)} (${fmt(x.count)})`).join(", ")],
            ["Totaal", fmt(pTotal), "100,0%", prevPTotal > 0 ? fmt(prevPTotal) : "-", prevPTotal > 0 ? fmtPct(pctChange(pTotal, prevPTotal)) : "-", ""],
          ],
          columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 28 }, 1: { fontStyle: "bold" }, 5: { halign: "left" } },
          didParseCell: (d) => {
            if (d.section === "head" && (d.column.index === 0 || d.column.index === 5)) d.cell.styles.halign = "left";
            if (d.section === "body" && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
            if (d.section === "body" && d.column.index === 4) d.cell.styles.textColor = signColor(d.cell.raw);
          },
        }),
      );
      r.afterTable(5);
    }
  }

  // Dagbelasting & Piekdagen op Pagina 2 + Weekdaggrafiek op Pagina 3
  if (dailyStats && dailyStats.weekdays.some((w) => w.combinedTotal > 0)) {
    const gap = 8;
    const leftW = 152;
    const rightW = r.contentW - leftW - gap;
    const secY = r.beginSectionRow(46);
    const leftTblY = r.sectionAt(MARGIN, secY, leftW, "Dagbelasting & spreiding", "Actieve dagen (>0 cil.)");
    const rightTblY = r.sectionAt(MARGIN + leftW + gap, secY, rightW, "Top 5 piekdagen", "Hoogste dagoutput");

    const siteSummaries = isAll
      ? [dailyStats.emmen, dailyStats.tilburg, dailyStats.total]
      : [input.location === "sol_emmen" ? dailyStats.emmen : dailyStats.tilburg];

    autoTable(
      r.doc,
      r.tableDefaults({
        startY: leftTblY,
        margin: { left: MARGIN, right: r.pageW - MARGIN - leftW, top: 21, bottom: FOOTER_SPACE },
        head: [["Vestiging", "Dgn", "Gem.", "P50", "P90", "Drukste dag", "Laagste dag"]],
        body: siteSummaries.map((s) => [
          s.label,
          fmt(s.activeDays),
          fmt(s.avgPerActiveDay),
          fmt(s.medianPerActiveDay),
          fmt(s.p90PerActiveDay),
          s.peakDate ? `${fmtDate(isoToDate(s.peakDate))} (${fmt(s.peakCount)})` : "-",
          s.minPositiveDate ? `${fmtDate(isoToDate(s.minPositiveDate))} (${fmt(s.minPositiveCount)})` : "-",
        ]),
        styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.8, bottom: 1.8, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 25 }, 2: { fontStyle: "bold" }, 5: { halign: "left", cellWidth: 31 }, 6: { halign: "left", cellWidth: 30 } },
        didParseCell: (d) => {
          if (d.section === "head" && (d.column.index === 0 || d.column.index >= 5)) d.cell.styles.halign = "left";
          if (d.section === "body" && isAll && d.row.index === 2) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
        },
      }),
    );
    const lEnd = ((r.doc as any).lastAutoTable?.finalY ?? leftTblY) as number;

    const peakHead = isAll
      ? ["#", "Datum", "Dag", "Emmen", "Tilburg", "Totaal", "Regels"]
      : ["#", "Datum", "Dag", "Cilinders", "Regels"];
    autoTable(
      r.doc,
      r.tableDefaults({
        startY: rightTblY,
        margin: { left: MARGIN + leftW + gap, right: MARGIN, top: 21, bottom: FOOTER_SPACE },
        head: [peakHead],
        body: dailyStats.topPeakDays.map((p, i) =>
          isAll
            ? [String(i + 1), fmtDate(isoToDate(p.date)), p.weekdayShort, fmt(p.emmen), fmt(p.tilburg), fmt(p.total), p.totalOrders > 0 ? fmt(p.totalOrders) : "-"]
            : [String(i + 1), fmtDate(isoToDate(p.date)), p.weekdayShort, fmt(p.total), p.totalOrders > 0 ? fmt(p.totalOrders) : "-"],
        ),
        styles: { font: "helvetica", fontSize: 7.5, cellPadding: { top: 1.7, bottom: 1.7, left: 1.5, right: 1.5 }, textColor: SOL.text, halign: "right" },
        columnStyles: {
          0: { halign: "center", cellWidth: 7, textColor: SOL.muted },
          1: { halign: "left", fontStyle: "bold", cellWidth: 21 },
          2: { halign: "center", cellWidth: 9 },
          [isAll ? 5 : 3]: { fontStyle: "bold" },
        },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "center";
          if (d.section === "head" && d.column.index === 1) d.cell.styles.halign = "left";
          if (d.section === "head" && d.column.index === 2) d.cell.styles.halign = "center";
        },
      }),
    );
    const rEnd = ((r.doc as any).lastAutoTable?.finalY ?? rightTblY) as number;
    r.y = Math.max(lEnd, rEnd) + 6;

    const busiest = dailyStats.busiestWeekday;
    const quietest = dailyStats.quietestWeekday;
    const swingPct = busiest && quietest && quietest.combinedAvg > 0
      ? Math.round(((busiest.combinedAvg - quietest.combinedAvg) / quietest.combinedAvg) * 100)
      : 0;
    const p90FactorTotal = dailyStats.total.medianPerActiveDay > 0
      ? (dailyStats.total.p90PerActiveDay / dailyStats.total.medianPerActiveDay).toFixed(2).replace(".", ",")
      : "-";
    const insightParts: string[] = [];
    if (busiest && quietest && swingPct > 0) {
      insightParts.push(
        `Weekdagspreiding: ${busiest.fullLabel} (${fmt(busiest.combinedAvg)} cil./dag) ligt ${swingPct}% boven ${quietest.fullLabel.toLowerCase()} (${fmt(quietest.combinedAvg)} cil./dag).`,
      );
    }
    insightParts.push(
      `Piekfactor (P90/P50): ${p90FactorTotal}x - op 10% van de productiedagen ligt de belasting boven ${fmt(dailyStats.total.p90PerActiveDay)} cilinders.`,
    );
    if (isAll && totalWeekendDays > 0) {
      insightParts.push(
        `Weekendbelasting: SOL Tilburg draaide ${tilburgWeekendDays} weekenddagen goed voor ${fmt(weekendCylinders)} cilinders (${fmtShare(weekendCylinders, input.cylinders)}), tegen ${emmenWeekendDays} in Emmen. Voorvullen met extra wisselrekken verlaagt weekendtoeslagen direct.`,
      );
    }
    r.calloutBox("Capaciteitsduiding & actiepotentieel", insightParts, {
      accent: SOL.accent,
      bg: SOL.goldTint,
      bodySize: 8.1,
    });

    // ── Pagina 3: Drukte per weekdag per vestiging (Grafiek + Tabel met alle ruimte) ──
    r.addPage();
    r.section(
      "Drukte per dag per vestiging",
      isAll
        ? "Gemiddelde dagproductie per weekdag en piekbelasting (Emmen vs. Tilburg)"
        : `Gemiddelde dagproductie per weekdag en piekbelasting (${input.locationLabel})`,
      74,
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
      height: 58,
      categories: dailyStats.weekdays.map((w) => w.fullLabel),
      series: chartSeries,
    });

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
          fontSize: 8.0,
          cellPadding: { top: 2.1, bottom: 2.1, left: 2.0, right: 2.0 },
          textColor: SOL.text,
          halign: "right",
        },
        columnStyles: {
          0: { halign: "left", fontStyle: "bold", cellWidth: 30 },
          [isAll ? 6 : 3]: { fontStyle: "bold" },
          [tagColIdx]: { halign: "center" },
        },
        didParseCell: (d) => {
          if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
          if (d.section === "head" && d.column.index === tagColIdx) d.cell.styles.halign = "center";
          if (d.section === "body" && d.column.index === tagColIdx) {
            if (d.cell.raw === "Drukste dag") { d.cell.styles.textColor = SOL.accent; d.cell.styles.fontStyle = "bold"; }
            else if (d.cell.raw === "Rustigste werkdag") d.cell.styles.textColor = SOL.blue;
            else d.cell.styles.textColor = SOL.muted;
          }
        },
      }),
    );
    r.afterTable(6);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PAGINA 3 — PRODUCTIEVERLOOP PER MAAND & KWARTAAL
  // ══════════════════════════════════════════════════════════════════════════
  if (input.monthlySeries.length > 0) {
    r.addPage();
    const hasPrevMonths = input.monthlySeries.some((m) => m.prevTotal > 0);
    r.section(
      "Productieverloop per maand",
      hasPrevMonths ? `Huidige periode (donker) vs ${cmpShort} (licht)` : "Cilinders per maand",
      76,
    );
    const series = hasPrevMonths
      ? [
          { label: `Vergelijking ${cmpShort}`, color: SOL.blueTint, values: input.monthlySeries.map((m) => m.prevTotal) },
          { label: `Productie ${fromYear}`, color: SOL.blue, values: input.monthlySeries.map((m) => m.total) },
        ]
      : [{ label: `Productie ${fromYear}`, color: SOL.blue, values: input.monthlySeries.map((m) => m.total) }];

    r.barChart({
      height: 47,
      categories: input.monthlySeries.map((m) => m.label),
      series,
    });
    r.y -= 1;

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
          fontSize: 7.7,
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
          if (row.kind === "total") { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
          else if (row.kind === "prev") { d.cell.styles.textColor = SOL.muted; if (d.column.index === 0) d.cell.styles.fontStyle = "normal"; }
          else if (row.kind === "delta") {
            d.cell.styles.fontSize = 7.2;
            if (d.column.index === 0) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
            else d.cell.styles.textColor = signColor(d.cell.raw);
          }
        },
      }),
    );
    r.afterTable(4.5);

    const quarters = computeQuarterlySeries(input.monthlySeries);
    if (quarters.length >= 2) {
      const gap = 8;
      const leftW = 158;
      const rightW = r.contentW - leftW - gap;
      const secY = r.beginSectionRow(38);
      const leftTblY = r.sectionAt(MARGIN, secY, leftW, "Kwartaaloverzicht", `Aandeel en groei t.o.v. ${cmpShort}`);
      const qHead = isAll
        ? ["Kwartaal", "SOL Emmen", "SOL Tilburg", `Totaal ${fromYear}`, cmpShort, "Verschil %", "Aandeel"]
        : ["Kwartaal", `Totaal ${fromYear}`, cmpShort, "Verschil %", "Aandeel"];
      const qTotCur = quarters.reduce((s, q) => s + q.total, 0);
      const qTotPrev = quarters.reduce((s, q) => s + q.prevTotal, 0);
      const qTotE = quarters.reduce((s, q) => s + q.emmen, 0);
      const qTotT = quarters.reduce((s, q) => s + q.tilburg, 0);
      const qBody = quarters.map((q) => {
        const ch = pctChange(q.total, q.prevTotal);
        return isAll
          ? [q.label, fmt(q.emmen), fmt(q.tilburg), fmt(q.total), fmt(q.prevTotal), fmtPct(ch), fmtShare(q.total, qTotCur)]
          : [q.label, fmt(q.total), fmt(q.prevTotal), fmtPct(ch), fmtShare(q.total, qTotCur)];
      });
      qBody.push(
        isAll
          ? ["Totaal", fmt(qTotE), fmt(qTotT), fmt(qTotCur), fmt(qTotPrev), fmtPct(pctChange(qTotCur, qTotPrev)), "100,0%"]
          : ["Totaal", fmt(qTotCur), fmt(qTotPrev), fmtPct(pctChange(qTotCur, qTotPrev)), "100,0%"],
      );
      autoTable(
        r.doc,
        r.tableDefaults({
          startY: leftTblY,
          margin: { left: MARGIN, right: r.pageW - MARGIN - leftW, top: 18, bottom: FOOTER_SPACE },
          head: [qHead],
          body: qBody,
          styles: { font: "helvetica", fontSize: 7.7, cellPadding: { top: 1.7, bottom: 1.7, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "right" },
          columnStyles: { 0: { halign: "left", fontStyle: "bold", cellWidth: 24 }, [isAll ? 3 : 1]: { fontStyle: "bold" } },
          didParseCell: (d) => {
            if (d.section === "head" && d.column.index === 0) d.cell.styles.halign = "left";
            if (d.section === "body" && d.row.index === qBody.length - 1) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
            if (d.section === "body" && d.column.index === (isAll ? 5 : 3)) d.cell.styles.textColor = signColor(d.cell.raw);
          },
        }),
      );
      const qTableEnd = ((r.doc as any).lastAutoTable?.finalY ?? leftTblY) as number;

      const qFirst = quarters[0];
      const qLast = quarters[quarters.length - 1];
      const growMonths = hasPrevMonths ? input.monthlySeries.filter((m) => m.total > m.prevTotal).length : 0;
      const partialMonthNote = !isEndOfMonthIso(input.toDate)
        ? `Kanttekening: ${MONTHS_FULL[isoToDate(input.toDate).getMonth()]} is een lopende maand (t/m ${isoToDate(input.toDate).getDate()} ${MONTHS_FULL[isoToDate(input.toDate).getMonth()]}).`
        : "";
      const trendLines: string[] = [];
      if (hasPrevMonths) {
        trendLines.push(`Maandvergelijking: ${growMonths} van de ${input.monthlySeries.length} maanden lagen boven het niveau van ${cmpShort}.`);
        trendLines.push(`Kwartaaltrend: ontwikkeling liep van ${fmtPct(pctChange(qFirst.total, qFirst.prevTotal))} (${qFirst.label}) naar ${fmtPct(pctChange(qLast.total, qLast.prevTotal))} (${qLast.label}).`);
      }
      if (isAll) {
        trendLines.push(`Vestigingsverloop: Emmen bewoog van ${fmt(qFirst.emmen)} (${qFirst.label}) naar ${fmt(qLast.emmen)} (${qLast.label}); Tilburg van ${fmt(qFirst.tilburg)} naar ${fmt(qLast.tilburg)}.`);
      }
      if (partialMonthNote) trendLines.push(partialMonthNote);

      r.calloutBox(
        "Trend- & seizoensduiding",
        trendLines,
        {
          x: MARGIN + leftW + gap,
          y: leftTblY,
          width: rightW,
          accent: SOL.blue,
          bodySize: 7.4,
          minHeight: Math.max(0, qTableEnd - leftTblY),
        },
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PAGINA 4 — PORTFOLIOMIX: GASSOORTEN, FORMATEN & AFNEMERS
  // ══════════════════════════════════════════════════════════════════════════
  if (sortedGas.length > 0 || input.sizes.length > 0 || sortedCust.length > 0) {
    r.addPage();
  }

  if (sortedGas.length > 0) {
    const topGas = sortedGas.slice(0, 12);
    const restGas = sortedGas.slice(12);
    const hasGasPrev = sortedGas.some((g) => g.prevCount > 0);
    const hasGasSplit = isAll && topGas.some((g) => g.emmenCount != null || g.tilburgCount != null);
    const totalPrevGasSum = sortedGas.reduce((s, g) => s + g.prevCount, 0);
    const gasPrevDiff = input.prevCylinders - totalPrevGasSum;
    const growGasCandidates = hasGasPrev
      ? activeGasTypes.filter((g) => g.prevCount >= 1000).sort((a, b) => (b.count - b.prevCount) / b.prevCount - (a.count - a.prevCount) / a.prevCount)
      : [];
    const fastestGrow = growGasCandidates[0];
    const gasSub = fastestGrow
      ? `Top ${topGas.length} van ${activeGasTypes.length} actieve gassoorten · Sterkste stijger (>1k): ${safe(fastestGrow.name)} (${fmtPct(pctChange(fastestGrow.count, fastestGrow.prevCount))})`
      : `Top ${topGas.length} van ${activeGasTypes.length} actieve gassoorten`;
    r.section("Gastypeverdeling", gasSub, 45);

    const gHead = [
      "#",
      "Gastype",
      ...(hasGasSplit ? ["Emmen", "Tilburg"] : []),
      "Totaal",
      "Aandeel",
      ...(hasGasPrev ? [cmpShort, "Verschil %"] : []),
    ];
    const mkGasRow = (rank: string, name: string, e: number, t: number, tot: number, prev: number) => [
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
          `Overige gassoorten (${restGas.length}${gasPrevDiff > 0 ? ", incl. alleen " + cmpShort : ""})`,
          restGas.reduce((s, g) => s + (g.emmenCount ?? 0), 0),
          restGas.reduce((s, g) => s + (g.tilburgCount ?? 0), 0),
          restGas.reduce((s, g) => s + g.count, 0),
          restGas.reduce((s, g) => s + g.prevCount, 0) + (gasPrevDiff > 0 ? gasPrevDiff : 0),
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
        gasPrevDiff > 0 ? input.prevCylinders : totalPrevGasSum,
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
        styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.25, bottom: 1.25, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "right" },
        columnStyles: {
          0: { halign: "center", cellWidth: 8, textColor: SOL.muted },
          1: { halign: "left", cellWidth: 96 },
          [totalColIdx]: { fontStyle: "bold" },
        },
        didParseCell: (d) => {
          if (d.section === "head") {
            if (d.column.index === 1) d.cell.styles.halign = "left";
            if (d.column.index === 0) d.cell.styles.halign = "center";
            return;
          }
          if (d.row.index === gTotalIdx) { d.cell.styles.fillColor = SOL.totalRow; d.cell.styles.fontStyle = "bold"; }
          else if (restGas.length > 0 && d.row.index === gTotalIdx - 1) { d.cell.styles.fontStyle = "italic"; d.cell.styles.textColor = SOL.muted; }
          if (hasGasPrev && d.column.index === diffColIdx) d.cell.styles.textColor = signColor(d.cell.raw);
          if (hasGasPrev && d.column.index === prevColIdx && d.row.index !== gTotalIdx) d.cell.styles.textColor = SOL.muted;
        },
      }),
    );
    r.afterTable(6);
  }

  // Side-by-side: Cilinderformaten (links, horizontale staafgrafiek) + Belangrijkste afnemers (rechts)
  const topSizes = [...input.sizes].sort((a, b) => b.count - a.count).slice(0, 8);
  const topCust = sortedCust.slice(0, 10);
  if (topSizes.length > 0 || topCust.length > 0) {
    const gap = 9;
    const leftW = 124;
    const rightW = r.contentW - leftW - gap;
    const secY = r.beginSectionRow(52);

    if (topSizes.length > 0) {
      const ly = r.sectionAt(MARGIN, secY, leftW, "Cilinderformaten (L)", `Top ${topSizes.length} + verdeling naar segment`);
      const sizeBars = topSizes.map((x, idx) => ({
        label: x.size,
        value: x.count,
        color: parseLiters(x.size) >= 300 ? SOL.accent : idx === 0 ? SOL.blue : SOL.lightBlue,
      }));
      if (input.sizes.length > topSizes.length) {
        const restSum = input.sizes.slice(topSizes.length).reduce((s, x) => s + x.count, 0);
        sizeBars.push({ label: `Overige (${input.sizes.length - topSizes.length})`, value: restSum, color: SOL.blueTint });
      }
      const afterBarsY = r.hBarList(MARGIN, ly + 2.5, leftW, sizeBars, sizeTotal);
      drawSplitBarAt(r, MARGIN, afterBarsY + 3, leftW, [
        { label: "t/m 10 L", value: smallSizeCyl, color: SOL.lightBlue },
        { label: "20-50 L", value: stdSizeCyl, color: SOL.blue },
        { label: "Bundels 300 L+", value: bundleSizeCyl, color: SOL.accent },
      ]);
      r.font("italic", 6.8);
      r.text(SOL.muted);
      r.doc.text("Goud/amber = bundels en pakketten (waterinhoud vanaf 300 L).", MARGIN, afterBarsY + 14.5);
    }

    if (topCust.length > 0) {
      const rx = MARGIN + leftW + gap;
      const top3Share = fmtShare(topCust.slice(0, 3).reduce((s, c) => s + c.cylinders, 0), input.cylinders);
      const top10Share = fmtShare(topCust.reduce((s, c) => s + c.cylinders, 0), input.cylinders);
      const ry = r.sectionAt(rx, secY, rightW, "Belangrijkste afnemers", `Top 3: ${top3Share} · Top 10: ${top10Share}`);
      autoTable(
        r.doc,
        r.tableDefaults({
          startY: ry,
          margin: { left: rx, right: MARGIN, top: 18, bottom: FOOTER_SPACE },
          head: [["#", "Klant", "Type", "Cilinders", "Aandeel"]],
          body: topCust.map((c, i) => [
            String(i + 1),
            safe(c.name),
            classifyCustomerType(c.name),
            fmt(c.cylinders),
            fmtShare(c.cylinders, input.cylinders),
          ]),
          styles: { font: "helvetica", fontSize: 7.3, cellPadding: { top: 1.3, bottom: 1.3, left: 1.4, right: 1.4 }, textColor: SOL.text, halign: "right" },
          columnStyles: {
            0: { halign: "center", cellWidth: 7, textColor: SOL.muted },
            1: { halign: "left", cellWidth: 66 },
            2: { halign: "center", cellWidth: 16 },
            3: { fontStyle: "bold" },
          },
          didParseCell: (d) => {
            if (d.section === "head") {
              if (d.column.index === 1) d.cell.styles.halign = "left";
              if (d.column.index === 0 || d.column.index === 2) d.cell.styles.halign = "center";
              return;
            }
            if (d.column.index === 2) {
              if (d.cell.raw === "Intern") { d.cell.styles.textColor = SOL.blue; d.cell.styles.fontStyle = "bold"; }
              else if (d.cell.raw === "Verzamel") { d.cell.styles.textColor = SOL.muted; d.cell.styles.fontStyle = "italic"; }
              else d.cell.styles.textColor = SOL.text;
            }
          },
        }),
      );
      const custEnd = ((r.doc as any).lastAutoTable?.finalY ?? ry) as number;
      r.font("italic", 6.8);
      r.text(SOL.muted);
      r.doc.text(
        `Intern aandeel: ${fmtShare(internalCustCyl, input.cylinders)} · 'Overige Klanten' is een verzamelcode uit Ramses.`,
        rx,
        custEnd + 3.5,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // PAGINA 5 — AANBEVELINGEN, DROOGIJS, PRIORITEITENMATRIX & VERANTWOORDING
  // ══════════════════════════════════════════════════════════════════════════
  r.addPage();
  r.section(
    "Onderbouwde aanbevelingen & aandachtspunten",
    "Dynamisch gebaseerd op de geregistreerde cijfers in deze rapportageperiode",
    60,
  );

  const recCards: { title: string; accent: [number, number, number]; analysis: string; advice: string }[] = [];
  if (hasPressureSplit && input.pressureSplit) {
    const { p200, p300 } = input.pressureSplit;
    const top300Name = input.pressureSplit.top300Products[0]?.name ? safe(input.pressureSplit.top300Products[0].name) : "300 bar-producten";
    recCards.push({
      title: "1. 300 bar-capaciteit & ketenrisico (Emmen)",
      accent: SOL.blue,
      analysis: `300 bar bereikte ${fmt(p300)} cilinders (${fmtShare(p300, p200 + p300)} van totaal${p300Delta != null ? `, ${fmtPct(p300Delta)} t.o.v. ${cmpShort}` : ""}) met als grootste drager ${top300Name}. Omdat 100% van alle 300 bar-vullingen in Emmen plaatsvindt, vormt de installatie een single point of failure.`,
      advice: "Geef voorrang aan technische redundantie en extra 300 bar-wisselrekken in Emmen.",
    });
  } else {
    recCards.push({
      title: "1. Capaciteitsfocus op groeisegmenten",
      accent: SOL.blue,
      analysis: `De totale productie bedraagt ${fmt(input.cylinders)} cilinders (${input.prevCylinders > 0 ? fmtPct(cylDelta) + " t.o.v. " + cmpShort : "huidige periode"}).`,
      advice: "Concentreer investeringen op kernvolumes en voorkom uitbreiding in kleine of krimpende productsegmenten.",
    });
  }
  if (dailyStats && dailyStats.busiestWeekday && dailyStats.quietestWeekday) {
    const swing = dailyStats.quietestWeekday.combinedAvg > 0
      ? Math.round(((dailyStats.busiestWeekday.combinedAvg - dailyStats.quietestWeekday.combinedAvg) / dailyStats.quietestWeekday.combinedAvg) * 100)
      : 0;
    recCards.push({
      title: "2. Piekafvlakking & weekendbelasting",
      accent: SOL.accent,
      analysis: `${dailyStats.busiestWeekday.fullLabel} (${fmt(dailyStats.busiestWeekday.combinedAvg)} cil./dag) ligt ${swing}% boven ${dailyStats.quietestWeekday.fullLabel.toLowerCase()} (${fmt(dailyStats.quietestWeekday.combinedAvg)} cil./dag), met een P90-piek van ${fmt(dailyStats.total.p90PerActiveDay)} cil./dag.${isAll && totalWeekendDays > 0 ? ` Tilburg was ${tilburgWeekendDays} weekenddagen actief (${fmt(weekendCylinders)} cil.) tegen ${emmenWeekendDays} in Emmen.` : ""}`,
      advice: "Vlak weekpieken af door voorvullen op rustigere dagen met extra wisselrekken.",
    });
  }
  const restGasCount = Math.max(0, activeGasTypes.length - 12);
  const restGasShare = restGasCount > 0
    ? fmtShare(activeGasTypes.slice(12).reduce((s, g) => s + g.count, 0), input.cylinders)
    : "0,0%";
  recCards.push({
    title: "3. Assortimentsfocus & bundelvoordeel",
    accent: SOL.lightBlue,
    analysis: `De top 3 gassoorten vertegenwoordigen ${fmtShare(top3GasSum, input.cylinders)}, terwijl ${restGasCount > 0 ? `${restGasCount} kleinere gassoorten samen slechts ${restGasShare} leveren` : "alle gassoorten geconcentreerd zijn"}. Bundels (vanaf 300 L) beslaan ${fmtShare(bundleSizeCyl, sizeTotal)} (${fmt(bundleSizeCyl)} cil.).`,
    advice: "Stimuleer migratie van losse cilinders naar bundels en plan kleine gassoorten in vaste vulcampagnes.",
  });
  const extTopText = externalNamedTop.slice(0, 3).map((c) => `${safe(c.name)} (${fmtShare(c.cylinders, input.cylinders)})`).join(", ");
  recCards.push({
    title: "4. Klantconcentratie & registratiekwaliteit",
    accent: SOL.navy,
    analysis: `Eigen SOL-cilinders (SOL Nederland B.V.) vormen ${fmtShare(internalCustCyl, input.cylinders)}; grootste externe afnemers zijn ${extTopText || "gespreid"}.${showDryIce && input.dryIceOrders > 0 ? ` Bij droogijs (Emmen) staan ${fmt(input.dryIcePlanned)} van ${fmt(input.dryIceOrders)} orders op 'gepland' (${dryDonePct}% voltooid).` : ""}`,
    advice: showDryIce && input.dryIceOrders > 0 && dryStatusCaveat
      ? "Borg tijdige afmelding van geleverde droogijsorders zodat KPI's de werkelijke realisatie tonen."
      : "Stem kwartaalprognoses structureel af met de top-3 externe klanten.",
  });

  r.insightCards(recCards, { bodySize: 7.75 });

  // 12. Droogijsproductie (compact)
  if (showDryIce && input.dryIceOrders > 0) {
    r.section("Droogijsproductie (SOL Emmen)", "Ordervolume, status en registratiekanttekening", 24);
    autoTable(
      r.doc,
      r.tableDefaults({
        head: [["Ordervolume (kg)", "Orders", "Gem. kg / order", "Voltooid", "Gepland / open", `Vergelijking ${cmpShort}`, "Verschil %"]],
        body: [[
          fmt(input.dryIceKg),
          fmt(input.dryIceOrders),
          fmt(avgDryKg, 1),
          `${fmt(input.dryIceCompleted)} (${dryDonePct}%)`,
          fmt(input.dryIcePlanned),
          input.prevDryIceKg > 0 ? `${fmt(input.prevDryIceKg)} kg` : "-",
          input.prevDryIceKg > 0 ? fmtPct(dryDelta) : "-",
        ]],
        styles: { font: "helvetica", fontSize: 7.7, cellPadding: { top: 1.5, bottom: 1.5, left: 2, right: 2 }, textColor: SOL.text, halign: "right" },
        columnStyles: { 0: { fontStyle: "bold" } },
        didParseCell: (d) => {
          if (d.section === "body" && d.column.index === 6) d.cell.styles.textColor = signColor(d.cell.raw);
        },
      }),
    );
    r.afterTable(2.5);
    if (dryStatusCaveat) {
      r.font("italic", 7.1);
      r.text(SOL.muted);
      r.doc.text(
        `* Registratiepunt: ${fmt(input.dryIcePlanned)} orders staan nog op status 'gepland'. Een groot deel hiervan betreft oudere leverdata die nog niet op 'voltooid' zijn afgemeld.`,
        MARGIN,
        r.y + 1.5,
      );
      r.y += 8.5;
    } else {
      r.y += 3.5;
    }
  }

  const notesList = [
    SOURCE_NOTE,
    input.isYtd
      ? `Year-to-date: ${periodText(input.fromDate, input.toDate)} wordt vergeleken met exact dezelfde kalenderperiode vorig jaar (${periodText(input.prevFromDate, input.prevToDate)}).`
      : `Vergelijkingsperiode: ${periodText(input.prevFromDate, input.prevToDate)} (${input.comparisonLabel}).`,
    dailyStats
      ? `Aansluiting dagproductie: '${fmt(input.avgPerWorkday)} cil./werkdag' rekent met ${fmt(input.workdaysCount)} werkdagen (ma-vr); '${fmt(dailyStats.total.avgPerActiveDay)} cil./actieve dag' rekent met alle ${fmt(dailyStats.total.activeDays)} dagen met >0 productie (incl. ${totalWeekendDays} weekenddagen).`
      : "",
    input.digitalCount || input.physicalCount
      ? `Verdeling fysiek/digitaal (alle geregistreerde gassoorten): fysiek ${fmt(input.physicalCount ?? 0)} (${fmtShare(input.physicalCount ?? 0, (input.physicalCount ?? 0) + (input.digitalCount ?? 0))}) vs digitaal ${fmt(input.digitalCount ?? 0)} (${fmtShare(input.digitalCount ?? 0, (input.physicalCount ?? 0) + (input.digitalCount ?? 0))}).`
      : "",
    exclusionNote(input.hideDigital, input.hideExternal),
  ];

  // Houd Besliskader + Toelichting samen zodat het colofon nooit los op een vervolgpagina belandt
  r.section(
    "Besliskader & voorgestelde prioriteiten",
    "Concreet opvolgvoorstel voor het managementoverleg",
    48 + r.notesHeight(notesList),
  );
  const prioBody: string[][] = [
    [
      "Hoog",
      hasPressureSplit ? "300 bar-redundantie (Emmen)" : "Capaciteit groeisegmenten",
      hasPressureSplit && input.pressureSplit
        ? `${fmt(input.pressureSplit.p300)} cil.${p300Delta != null ? ` (${fmtPct(p300Delta)})` : ""}, 100% afhankelijk van Emmen`
        : `${fmt(input.cylinders)} cil. (${input.prevCylinders > 0 ? fmtPct(cylDelta) : "huidige periode"})`,
      "Businesscase extra 300 bar-wisselrekken / back-up capaciteit opstellen",
      "Q1-Q2",
    ],
    [
      "Middel-Hoog",
      "Piekafvlakking & weekendreductie",
      isAll && totalWeekendDays > 0
        ? `Tilburg ${tilburgWeekendDays} weekenddagen (${fmt(weekendCylinders)} cil.); P90: ${fmt(dailyStats?.total.p90PerActiveDay ?? 0)}/dag`
        : `P90-dagbelasting ${fmt(dailyStats?.total.p90PerActiveDay ?? 0)} cil./dag`,
      "Voorvullen op rustigere werkdagen sturen via Vulplanning-buffer",
      "Direct / Q1",
    ],
    [
      "Quick Win",
      "Bundel- & batchoptimalisatie",
      `Bundels (300 L+): ${fmtShare(bundleSizeCyl, sizeTotal)} | ${restGasCount > 0 ? `${restGasCount} overige gassoorten: ${restGasShare}` : "Top 3: " + fmtShare(top3GasSum, input.cylinders)}`,
      "Vaste vulcampagnes voor kleine soorten en bundeladvies topklanten",
      "Direct",
    ],
    [
      "Bewaken",
      showDryIce && input.dryIceOrders > 0 ? "Droogijs-status & klantforecast" : "Klantforecast & spreiding",
      showDryIce && input.dryIceOrders > 0
        ? `${fmt(input.dryIcePlanned)} open orders (${dryDonePct}% afgemeld) | Top 3 klanten: ${fmtShare(sortedCust.slice(0, 3).reduce((s, c) => s + c.cylinders, 0), input.cylinders)}`
        : `Intern: ${fmtShare(internalCustCyl, input.cylinders)} | Top 10: ${fmtShare(sortedCust.slice(0, 10).reduce((s, c) => s + c.cylinders, 0), input.cylinders)}`,
      "Oude droogijsorders afsluiten + kwartaalforecast top-3 externe klanten",
      "Maandelijks",
    ],
  ];
  autoTable(
    r.doc,
    r.tableDefaults({
      head: [["Prioriteit", "Domein", "Cijfermatige onderbouwing", "Voorgestelde vervolgstap", "Termijn"]],
      body: prioBody,
      styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.7, bottom: 1.7, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "left" },
      columnStyles: {
        0: { halign: "center", fontStyle: "bold", cellWidth: 22 },
        1: { fontStyle: "bold", cellWidth: 46 },
        2: { cellWidth: 74 },
        4: { halign: "center", cellWidth: 22 },
      },
      didParseCell: (d) => {
        if (d.section === "head" && (d.column.index === 0 || d.column.index === 4)) d.cell.styles.halign = "center";
        if (d.section === "body" && d.column.index === 0) {
          if (d.cell.raw === "Hoog") d.cell.styles.textColor = SOL.neg;
          else if (d.cell.raw === "Middel-Hoog") d.cell.styles.textColor = SOL.accent;
          else if (d.cell.raw === "Quick Win") d.cell.styles.textColor = SOL.pos;
          else d.cell.styles.textColor = SOL.blue;
        }
      },
    }),
  );
  r.afterTable(5.5);
  r.notes("Toelichting, bronnen en definities", notesList);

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
