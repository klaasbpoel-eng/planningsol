import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import logoUrl from "@/assets/site_logo.png";

/**
 * Zakelijke PDF-rapportage voor de Locatievergelijking (SOL Emmen vs SOL Tilburg).
 * Volledig opgebouwd uit data (vector-tabellen en -grafiek) i.p.v. een schermafdruk,
 * zodat de rapportage scherp, doorzoekbaar en consistent opgemaakt is.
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

// ── Huisstijl SOL ────────────────────────────────────────────────────────────
type RGB = [number, number, number];
const SOL_BLUE: RGB = [0, 75, 134];
const SOL_NAVY: RGB = [0, 40, 74];
const SOL_ACCENT: RGB = [240, 110, 60];
const TILBURG_BLUE: RGB = [86, 160, 214];
const EMMEN_PREV: RGB = [160, 186, 210];
const TILBURG_PREV: RGB = [196, 222, 241];
const TEXT: RGB = [30, 41, 59];
const MUTED: RGB = [100, 116, 139];
const BORDER: RGB = [226, 232, 240];
const ZEBRA: RGB = [248, 250, 252];
const POS: RGB = [21, 128, 61];
const NEG: RGB = [185, 28, 28];

const MONTHS_FULL = [
  "januari", "februari", "maart", "april", "mei", "juni",
  "juli", "augustus", "september", "oktober", "november", "december",
];

const MARGIN = 14;

const fmt = (n: number) => Math.round(n).toLocaleString("nl-NL");
const pctChange = (cur: number, prev: number): number | null =>
  prev > 0 ? ((cur - prev) / prev) * 100 : null;
const fmtPct = (v: number | null, digits = 1) =>
  v == null ? "n.v.t." : `${v > 0 ? "+" : ""}${v.toLocaleString("nl-NL", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
const fmtShare = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : "0,0%";
const fmtDate = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;

/** jsPDF standaardfonts ondersteunen alleen Latin-1: vervang overige tekens. */
const safe = (s: string) =>
  s
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\xFF]/g, "");

async function loadLogo(): Promise<{ data: string; ratio: number } | null> {
  if (!logoUrl) return null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = logoUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("logo"));
      setTimeout(() => reject(new Error("logo timeout")), 3000);
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return { data: canvas.toDataURL("image/png"), ratio: img.naturalWidth / img.naturalHeight };
  } catch {
    return null;
  }
}

function niceMax(v: number): number {
  if (v <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

export async function generateLocationComparisonPDF(input: LocationComparisonPdfInput): Promise<void> {
  const {
    year, ytdMode, showComparison, hideDigital, hideExternal,
    pressureFilter, pressureSplit,
    months, prevMonths, gasTypes, emmenTotal, tilburgTotal,
  } = input;
  const generatedAt = input.generatedAt ?? new Date();
  const prevYear = year - 1;
  const cmp = showComparison;
  const pFilterLabel = pressureFilter && pressureFilter !== "all" ? ` · ${pressureFilter} bar` : "";

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const contentW = pageW - MARGIN * 2;
  const logo = await loadLogo();

  // ── Afgeleide cijfers ─────────────────────────────────────────────────────
  const grandTotal = emmenTotal + tilburgTotal;
  const prevEmmen = prevMonths.reduce((s, m) => s + m.emmen, 0);
  const prevTilburg = prevMonths.reduce((s, m) => s + m.tilburg, 0);
  const prevTotal = prevEmmen + prevTilburg;

  const lastMonth = months.length ? months[months.length - 1].month : 12;
  const periodText = ytdMode
    ? `1 januari t/m ${generatedAt.getDate()} ${MONTHS_FULL[generatedAt.getMonth()]} ${year} (year-to-date)`
    : `1 januari t/m 31 december ${year}`;
  const comparisonText = cmp
    ? ytdMode
      ? `Vergeleken met dezelfde periode in ${prevYear}`
      : `Vergeleken met kalenderjaar ${prevYear}`
    : "Zonder vergelijking met voorgaand jaar";

  const setText = (c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
  const setFill = (c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
  const setDraw = (c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

  // ── Kop op vervolgpagina's ────────────────────────────────────────────────
  const drawRunningHeader = () => {
    setFill(SOL_BLUE);
    doc.rect(0, 0, pageW, 2.2, "F");
    setFill(SOL_ACCENT);
    doc.rect(pageW * 0.78, 0, pageW * 0.22, 2.2, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    setText(SOL_BLUE);
    doc.text(`Locatievergelijking cilindervullingen ${year}${ytdMode ? " (YTD)" : ""}${pFilterLabel}`, MARGIN, 10);
    doc.setFont("helvetica", "normal");
    setText(MUTED);
    doc.text("SOL Emmen  |  SOL Tilburg", pageW - MARGIN, 10, { align: "right" });
    setDraw(BORDER);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, 12.5, pageW - MARGIN, 12.5);
  };

  const sectionTitle = (num: number, title: string, y: number, subtitle?: string) => {
    setFill(SOL_BLUE);
    doc.rect(MARGIN, y - 3.6, 1.2, 4.6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    setText(SOL_NAVY);
    doc.text(`${num}. ${title}`, MARGIN + 3.5, y);
    if (subtitle) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      setText(MUTED);
      doc.text(safe(subtitle), pageW - MARGIN, y, { align: "right" });
    }
    return y + 5;
  };

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 1 — Titel, kerncijfers, bevindingen, grafiek
  // ════════════════════════════════════════════════════════════════════════
  setFill(SOL_BLUE);
  doc.rect(0, 0, pageW, 3, "F");
  setFill(SOL_ACCENT);
  doc.rect(pageW * 0.78, 0, pageW * 0.22, 3, "F");

  let titleX = MARGIN;
  if (logo) {
    const h = 13;
    const w = h * logo.ratio;
    doc.addImage(logo.data, "PNG", MARGIN, 8, w, h);
    titleX = MARGIN + w + 6;
    setDraw(BORDER);
    doc.setLineWidth(0.3);
    doc.line(titleX - 3, 8.5, titleX - 3, 20.5);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  setText(SOL_NAVY);
  doc.text("Locatievergelijking cilindervullingen", titleX, 14);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  setText(MUTED);
  doc.text(`SOL Emmen versus SOL Tilburg  |  ${periodText}${pFilterLabel}`, titleX, 19.5);

  // Rapportmeta rechtsboven
  doc.setFontSize(8);
  const metaRows: [string, string][] = [
    ["Rapportdatum", fmtDate(generatedAt)],
    ["Rapportjaar", `${year}${ytdMode ? " (YTD)" : ""}`],
    ["Vergelijking", cmp ? String(prevYear) : "geen"],
    ...(pressureFilter && pressureFilter !== "all" ? [["Drukfilter", `${pressureFilter} bar`] as [string, string]] : []),
  ];
  metaRows.forEach(([k, v], i) => {
    const y = 10 + i * 4.2;
    setText(MUTED);
    doc.text(k, pageW - MARGIN - 26, y, { align: "right" });
    doc.setFont("helvetica", "bold");
    setText(TEXT);
    doc.text(v, pageW - MARGIN, y, { align: "right" });
    doc.setFont("helvetica", "normal");
  });

  setDraw(BORDER);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, 25, pageW - MARGIN, 25);

  // ── 1. Kerncijfers ────────────────────────────────────────────────────────
  let y = sectionTitle(1, "Kerncijfers", 32, comparisonText);

  const kpis = [
    { label: "SOL EMMEN", value: emmenTotal, prev: prevEmmen, share: fmtShare(emmenTotal, grandTotal), color: SOL_BLUE },
    { label: "SOL TILBURG", value: tilburgTotal, prev: prevTilburg, share: fmtShare(tilburgTotal, grandTotal), color: TILBURG_BLUE },
    { label: "TOTAAL", value: grandTotal, prev: prevTotal, share: "100,0%", color: SOL_NAVY },
  ];
  const gap = 5;
  const boxW = (contentW - gap * 2) / 3;
  const boxH = 25;
  kpis.forEach((k, i) => {
    const x = MARGIN + i * (boxW + gap);
    setFill([255, 255, 255]);
    setDraw(BORDER);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "FD");
    setFill(k.color);
    doc.rect(x, y, 1.6, boxH, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    setText(MUTED);
    doc.text(k.label, x + 6, y + 6);
    doc.setFont("helvetica", "normal");
    doc.text(`Aandeel ${k.share}`, x + boxW - 5, y + 6, { align: "right" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(19);
    setText(TEXT);
    doc.text(fmt(k.value), x + 6, y + 15.5);
    const valueW = doc.getTextWidth(fmt(k.value));
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(MUTED);
    doc.text("cilinders", x + 6 + valueW + 2, y + 15.5);

    if (cmp) {
      const ch = pctChange(k.value, k.prev);
      doc.setFontSize(8);
      setText(MUTED);
      doc.text(`${prevYear}: ${fmt(k.prev)}`, x + 6, y + 21.5);
      doc.setFont("helvetica", "bold");
      setText(ch == null ? MUTED : ch >= 0 ? POS : NEG);
      const diff = k.value - k.prev;
      doc.text(`${fmtPct(ch)}  (${diff >= 0 ? "+" : ""}${fmt(diff)})`, x + boxW - 5, y + 21.5, { align: "right" });
      doc.setFont("helvetica", "normal");
    }
  });
  y += boxH + 3;

  // Verdelingsbalk
  const barY = y + 1;
  const emmenW = grandTotal > 0 ? (emmenTotal / grandTotal) * contentW : contentW / 2;
  setFill(SOL_BLUE);
  doc.rect(MARGIN, barY, emmenW, 2.4, "F");
  setFill(TILBURG_BLUE);
  doc.rect(MARGIN + emmenW, barY, contentW - emmenW, 2.4, "F");
  doc.setFontSize(7.5);
  setText(MUTED);
  doc.text(`Emmen ${fmtShare(emmenTotal, grandTotal)}`, MARGIN, barY + 6);
  doc.text(`Tilburg ${fmtShare(tilburgTotal, grandTotal)}`, pageW - MARGIN, barY + 6, { align: "right" });
  y = barY + 13;

  // ── 2. Belangrijkste bevindingen ──────────────────────────────────────────
  y = sectionTitle(2, "Belangrijkste bevindingen", y);
  const findings: string[] = [];
  const leader = tilburgTotal >= emmenTotal ? "SOL Tilburg" : "SOL Emmen";
  const leaderVal = Math.max(tilburgTotal, emmenTotal);
  findings.push(
    `In de rapportageperiode zijn in totaal ${fmt(grandTotal)} cilinders gevuld; ${leader} realiseert het grootste volume met ${fmt(leaderVal)} cilinders (${fmtShare(leaderVal, grandTotal)}).`
  );
  if (cmp && prevTotal > 0) {
    const tc = pctChange(grandTotal, prevTotal);
    findings.push(
      `Ten opzichte van ${prevYear} is het totale volume ${tc! >= 0 ? "gestegen" : "gedaald"} met ${fmtPct(tc)} (${grandTotal - prevTotal >= 0 ? "+" : ""}${fmt(grandTotal - prevTotal)} cilinders): Emmen ${fmtPct(pctChange(emmenTotal, prevEmmen))}, Tilburg ${fmtPct(pctChange(tilburgTotal, prevTilburg))}.`
    );
  }
  if (months.length) {
    const best = months.reduce((a, b) => (b.emmen + b.tilburg > a.emmen + a.tilburg ? b : a));
    findings.push(
      `De drukste maand was ${MONTHS_FULL[best.month - 1]} met ${fmt(best.emmen + best.tilburg)} cilinders (Emmen ${fmt(best.emmen)}, Tilburg ${fmt(best.tilburg)}).`
    );
  }
  if (cmp && gasTypes.length) {
    const top = gasTypes[0];
    const movers = gasTypes
      .map((g) => ({ g, diff: g.total - (g.total_prev ?? 0) }))
      .sort((a, b) => b.diff - a.diff);
    const up = movers[0];
    const down = movers[movers.length - 1];
    findings.push(
      `Grootste gastype is ${safe(top.gas_type_name)} (${fmt(top.total)}; ${fmtShare(top.total, grandTotal)} van het totaal). ` +
        (up && up.diff > 0 ? `Sterkste groei: ${safe(up.g.gas_type_name)} (+${fmt(up.diff)}). ` : "") +
        (down && down.diff < 0 ? `Sterkste daling: ${safe(down.g.gas_type_name)} (${fmt(down.diff)}).` : "")
    );
  }
  if (pressureSplit && pressureSplit.p300 > 0 && (!pressureFilter || pressureFilter === "all")) {
    const pTot = pressureSplit.p200 + pressureSplit.p300;
    const p300Ch = cmp && pressureSplit.prevP300 > 0 ? pctChange(pressureSplit.p300, pressureSplit.prevP300) : null;
    findings.push(
      `Drukverdeling: ${fmt(pressureSplit.p300)} cilinders (${fmtShare(pressureSplit.p300, pTot)}) zijn gevuld op 300 bar (uitsluitend in SOL Emmen)${p300Ch != null ? `, ${fmtPct(p300Ch)} t.o.v. ${prevYear}` : ""}; ${fmt(pressureSplit.p200)} cilinders (${fmtShare(pressureSplit.p200, pTot)}) op 200 bar.`
    );
  }
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  findings.forEach((f) => {
    const lines = doc.splitTextToSize(f, contentW - 6);
    setFill(SOL_ACCENT);
    doc.circle(MARGIN + 1.2, y - 1.1, 0.7, "F");
    setText(TEXT);
    doc.text(lines, MARGIN + 4, y);
    y += lines.length * 4.2 + 1.2;
  });
  y += 3;

  // ── 3. Grafiek cilinders per maand ────────────────────────────────────────
  y = sectionTitle(3, "Cilinders per maand", y, cmp ? `${year} (donker) vs ${prevYear} (licht)` : String(year));
  const legendH = 7;
  const chartTop = y + 2;
  const chartBottom = pageH - 16 - legendH;
  const axisW = 14;
  const plotX = MARGIN + axisW;
  const plotW = contentW - axisW;
  const plotH = chartBottom - chartTop;

  const series: { key: keyof LocationPdfMonth; color: RGB; prev: boolean }[] = cmp
    ? [
        { key: "emmen", color: EMMEN_PREV, prev: true },
        { key: "emmen", color: SOL_BLUE, prev: false },
        { key: "tilburg", color: TILBURG_PREV, prev: true },
        { key: "tilburg", color: TILBURG_BLUE, prev: false },
      ]
    : [
        { key: "emmen", color: SOL_BLUE, prev: false },
        { key: "tilburg", color: TILBURG_BLUE, prev: false },
      ];
  const valueOf = (idx: number, s: (typeof series)[number]) => {
    const src = s.prev ? prevMonths[idx] : months[idx];
    return src ? Number(src[s.key]) || 0 : 0;
  };
  let maxV = 0;
  months.forEach((_, i) => series.forEach((s) => (maxV = Math.max(maxV, valueOf(i, s)))));
  const yMax = niceMax(maxV * 1.05);

  doc.setFontSize(7);
  doc.setLineWidth(0.15);
  for (let t = 0; t <= 4; t++) {
    const v = (yMax / 4) * t;
    const gy = chartBottom - (v / yMax) * plotH;
    setDraw(t === 0 ? MUTED : BORDER);
    doc.line(plotX, gy, plotX + plotW, gy);
    setText(MUTED);
    doc.text(fmt(v), plotX - 2, gy + 1, { align: "right" });
  }
  const n = Math.max(months.length, 1);
  const groupW = plotW / n;
  const innerW = groupW * 0.78;
  const barW = innerW / series.length;
  months.forEach((m, i) => {
    const gx = plotX + i * groupW + (groupW - innerW) / 2;
    series.forEach((s, si) => {
      const v = valueOf(i, s);
      const h = (v / yMax) * plotH;
      if (h > 0) {
        setFill(s.color);
        doc.rect(gx + si * barW + 0.15, chartBottom - h, barW - 0.3, h, "F");
      }
    });
    setText(TEXT);
    doc.setFontSize(7.5);
    doc.text(m.monthName, plotX + i * groupW + groupW / 2, chartBottom + 4, { align: "center" });
  });
  // Legenda
  const legend = cmp
    ? [
        { c: SOL_BLUE, l: `Emmen ${year}` },
        { c: EMMEN_PREV, l: `Emmen ${prevYear}` },
        { c: TILBURG_BLUE, l: `Tilburg ${year}` },
        { c: TILBURG_PREV, l: `Tilburg ${prevYear}` },
      ]
    : [
        { c: SOL_BLUE, l: `Emmen ${year}` },
        { c: TILBURG_BLUE, l: `Tilburg ${year}` },
      ];
  doc.setFontSize(7.5);
  const itemW = 32;
  let lx = MARGIN + (contentW - itemW * legend.length) / 2;
  const ly = chartBottom + 9.5;
  legend.forEach((it) => {
    setFill(it.c);
    doc.rect(lx, ly - 2.4, 3, 3, "F");
    setText(TEXT);
    doc.text(it.l, lx + 4.5, ly);
    lx += itemW;
  });

  // ── Toelichting (wordt op de eerste plek met voldoende ruimte geplaatst) ──
  const notes = [
    "Aantallen betreffen geregistreerde gevulde cilinders (bron: productieregistratie Ramses, gesynchroniseerd naar SOL Planner). Het locatie-aandeel zegt niets over capaciteit, omzet of efficiency; beide locaties kunnen een ander productassortiment hebben.",
    ytdMode
      ? `Year-to-date: beide jaren worden vergeleken tot en met dezelfde kalenderdag (${generatedAt.getDate()} ${MONTHS_FULL[generatedAt.getMonth()]}). De lopende maand (${MONTHS_FULL[lastMonth - 1]}) is daardoor onvolledig.`
      : "Volledig kalenderjaar: alle maanden van het gekozen jaar zijn meegenomen.",
    [hideDigital ? "digitale gastypen" : null, hideExternal ? "extern bestelde producten" : null].filter(Boolean).length
      ? `Uitgesloten van deze rapportage: ${[hideDigital ? "digitale gastypen" : null, hideExternal ? "extern bestelde producten" : null].filter(Boolean).join(" en ")}.`
      : "Alle gastypen (inclusief digitale en externe) zijn meegenomen.",
  ];
  const noteLinesOf = () => {
    doc.setFontSize(8);
    return notes.map((t) => doc.splitTextToSize(t, contentW - 10) as string[]);
  };
  const notesHeight = () => 9 + noteLinesOf().reduce((s, l) => s + l.length * 3.6 + 1.2, 0);
  let notesDrawn = false;
  const drawNotes = (startY: number) => {
    const lines = noteLinesOf();
    const h = notesHeight();
    setFill([241, 245, 249]);
    doc.roundedRect(MARGIN, startY, contentW, h, 1.5, 1.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    setText(SOL_NAVY);
    doc.text("Toelichting en definities", MARGIN + 5, startY + 5.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    setText(MUTED);
    let ny = startY + 10;
    lines.forEach((l) => {
      doc.text(l, MARGIN + 5, ny);
      ny += l.length * 3.6 + 1.2;
    });
    notesDrawn = true;
  };

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 2 — Maandoverzicht
  // ════════════════════════════════════════════════════════════════════════
  doc.addPage();
  y = sectionTitle(4, "Maandoverzicht per locatie", 21, "Aantallen gevulde cilinders");

  const monthHead = ["", ...months.map((m) => m.monthName), "Totaal"];
  type Row = { cells: string[]; kind: "cur" | "prev" | "delta" | "total" | "totalPrev" | "totalDelta"; deltas?: (number | null)[] };
  const rows: Row[] = [];
  const addLocation = (label: string, key: "emmen" | "tilburg" | "total") => {
    const cur = months.map((m) => (key === "total" ? m.emmen + m.tilburg : m[key]));
    const prev = prevMonths.map((m) => (key === "total" ? m.emmen + m.tilburg : m[key]));
    const curSum = cur.reduce((s, v) => s + v, 0);
    const prevSum = prev.reduce((s, v) => s + v, 0);
    const isTotal = key === "total";
    rows.push({ kind: isTotal ? "total" : "cur", cells: [`${label} ${year}`, ...cur.map(fmt), fmt(curSum)] });
    if (cmp) {
      rows.push({ kind: isTotal ? "totalPrev" : "prev", cells: [`${label} ${prevYear}`, ...months.map((_, i) => fmt(prev[i] ?? 0)), fmt(prevSum)] });
      const deltas = [...months.map((_, i) => pctChange(cur[i], prev[i] ?? 0)), pctChange(curSum, prevSum)];
      rows.push({ kind: isTotal ? "totalDelta" : "delta", deltas, cells: ["Verschil %", ...deltas.map((d) => fmtPct(d))] });
    }
  };
  addLocation("Emmen", "emmen");
  addLocation("Tilburg", "tilburg");
  addLocation("Totaal", "total");

  const footerSpace = 16;
  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: footerSpace },
    head: [monthHead],
    body: rows.map((r) => r.cells),
    theme: "plain",
    styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 2, bottom: 2, left: 1.5, right: 1.5 }, textColor: TEXT, halign: "right", lineColor: BORDER, lineWidth: 0 },
    headStyles: { fillColor: SOL_BLUE, textColor: [255, 255, 255], fontStyle: "bold", halign: "right" },
    columnStyles: { 0: { halign: "left", cellWidth: 30, fontStyle: "bold" }, [monthHead.length - 1]: { fontStyle: "bold", fillColor: [241, 245, 249] } },
    didParseCell: (data) => {
      if (data.section === "head" && data.column.index === 0) data.cell.styles.halign = "left";
      if (data.section !== "body") return;
      const r = rows[data.row.index];
      if (r.kind === "prev" || r.kind === "totalPrev") {
        data.cell.styles.textColor = MUTED;
        if (data.column.index === 0) data.cell.styles.fontStyle = "normal";
      }
      if (r.kind === "delta" || r.kind === "totalDelta") {
        data.cell.styles.fontSize = 7.5;
        if (data.column.index === 0) {
          data.cell.styles.fontStyle = "italic";
          data.cell.styles.textColor = MUTED;
        } else {
          const d = r.deltas?.[data.column.index - 1];
          data.cell.styles.textColor = d == null ? MUTED : d >= 0 ? POS : NEG;
        }
      }
      if (r.kind.startsWith("total")) {
        data.cell.styles.fillColor = [232, 240, 248];
        if (r.kind === "total") data.cell.styles.fontStyle = "bold";
      }
    },
    didDrawCell: (data) => {
      if (data.section !== "body") return;
      const r = rows[data.row.index];
      const lastOfBlock = cmp ? r.kind === "delta" || r.kind === "totalDelta" : true;
      if (lastOfBlock) {
        setDraw(BORDER);
        doc.setLineWidth(0.3);
        doc.line(data.cell.x, data.cell.y + data.cell.height, data.cell.x + data.cell.width, data.cell.y + data.cell.height);
      }
    },
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Cumulatief verloop compact
  if (y < pageH - 60) {
    y = sectionTitle(5, "Cumulatief verloop", y + 4, "Opgeteld volume t/m maand");
    let ce = 0, ct = 0, cep = 0, ctp = 0;
    const cumRows = months.map((m, i) => {
      ce += m.emmen; ct += m.tilburg;
      cep += prevMonths[i]?.emmen ?? 0; ctp += prevMonths[i]?.tilburg ?? 0;
      return { m: m.monthName, ce, ct, tot: ce + ct, totPrev: cep + ctp };
    });
    const cumHead = ["", ...cumRows.map((r) => r.m)];
    const cumBody = [
      ["Emmen", ...cumRows.map((r) => fmt(r.ce))],
      ["Tilburg", ...cumRows.map((r) => fmt(r.ct))],
      [`Totaal ${year}`, ...cumRows.map((r) => fmt(r.tot))],
      ...(cmp
        ? [
            [`Totaal ${prevYear}`, ...cumRows.map((r) => fmt(r.totPrev))],
            ["Verschil %", ...cumRows.map((r) => fmtPct(pctChange(r.tot, r.totPrev)))],
          ]
        : []),
    ];
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: 18, bottom: footerSpace },
      head: [cumHead],
      body: cumBody,
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.8, bottom: 1.8, left: 1.5, right: 1.5 }, textColor: TEXT, halign: "right" },
      headStyles: { fillColor: SOL_NAVY, textColor: [255, 255, 255], fontStyle: "bold" },
      columnStyles: { 0: { halign: "left", cellWidth: 30, fontStyle: "bold" } },
      alternateRowStyles: { fillColor: ZEBRA },
      didParseCell: (data) => {
        if (data.section === "head" && data.column.index === 0) data.cell.styles.halign = "left";
        if (data.section !== "body" || data.column.index === 0) return;
        if (cmp && data.row.index === 4) {
          const raw = String(data.cell.raw);
          data.cell.styles.textColor = raw.startsWith("-") ? NEG : raw.startsWith("+") ? POS : MUTED;
        }
        if (cmp && data.row.index === 3) data.cell.styles.textColor = MUTED;
      },
    });
    y = (doc as any).lastAutoTable.finalY + 8;
  }
  if (doc.getNumberOfPages() === 2 && y + notesHeight() <= pageH - footerSpace) {
    drawNotes(y);
  }

  // ════════════════════════════════════════════════════════════════════════
  // PAGINA 3 — Gastypeverdeling
  // ════════════════════════════════════════════════════════════════════════
  doc.addPage();
  const TOP_N = 20;
  y = sectionTitle(6, "Gastypeverdeling per locatie", 21, `Top ${Math.min(TOP_N, gasTypes.length)} van ${gasTypes.length} gastypen, gesorteerd op volume`);

  const top = gasTypes.slice(0, TOP_N);
  const rest = gasTypes.slice(TOP_N);
  const sum = (arr: LocationPdfGasType[], k: keyof LocationPdfGasType) => arr.reduce((s, g) => s + (Number(g[k]) || 0), 0);
  const gasHead = cmp
    ? ["#", "Gastype", "Emmen", "Tilburg", "Totaal", "Aandeel", `Totaal ${prevYear}`, "Verschil", "Verschil %"]
    : ["#", "Gastype", "Emmen", "Tilburg", "Totaal", "Aandeel"];
  const gasGrand = gasTypes.reduce((s, g) => s + (Number(g.total) || 0), 0) || grandTotal;
  const gasRow = (label: string, rank: string, e: number, t: number, tot: number, prev: number) => {
    const base = [rank, safe(label), fmt(e), fmt(t), fmt(tot), fmtShare(tot, gasGrand)];
    if (!cmp) return base;
    const diff = tot - prev;
    return [...base, fmt(prev), `${diff > 0 ? "+" : ""}${fmt(diff)}`, fmtPct(pctChange(tot, prev))];
  };
  const gasBody = top.map((g, i) => gasRow(g.gas_type_name, String(i + 1), g.emmen, g.tilburg, g.total, g.total_prev ?? 0));
  if (rest.length) {
    gasBody.push(gasRow(`Overige gastypen (${rest.length})`, "", sum(rest, "emmen"), sum(rest, "tilburg"), sum(rest, "total"), sum(rest, "total_prev")));
  }
  const gasTotalRowIdx = gasBody.length;
  gasBody.push(gasRow("Totaal", "", sum(gasTypes, "emmen"), sum(gasTypes, "tilburg"), sum(gasTypes, "total"), sum(gasTypes, "total_prev")));

  autoTable(doc, {
    startY: y,
    margin: { left: MARGIN, right: MARGIN, top: 18, bottom: footerSpace },
    head: [gasHead],
    body: gasBody,
    theme: "plain",
    showHead: "everyPage",
    styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.4, bottom: 1.4, left: 2, right: 2 }, textColor: TEXT, halign: "right" },
    headStyles: { fillColor: SOL_BLUE, textColor: [255, 255, 255], fontStyle: "bold" },
    alternateRowStyles: { fillColor: ZEBRA },
    columnStyles: {
      0: { halign: "center", cellWidth: 9, textColor: MUTED },
      1: { halign: "left", cellWidth: cmp ? 78 : 110 },
      4: { fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "head") {
        if (data.column.index === 1) data.cell.styles.halign = "left";
        if (data.column.index === 0) data.cell.styles.halign = "center";
        return;
      }
      if (data.row.index === gasTotalRowIdx) {
        data.cell.styles.fillColor = [232, 240, 248];
        data.cell.styles.fontStyle = "bold";
      } else if (rest.length && data.row.index === gasTotalRowIdx - 1) {
        data.cell.styles.fontStyle = data.column.index === 4 ? "bold" : "italic";
        data.cell.styles.textColor = MUTED;
      }
      if (cmp && (data.column.index === 7 || data.column.index === 8)) {
        const raw = String(data.cell.raw);
        data.cell.styles.textColor = raw.startsWith("-") ? NEG : raw.startsWith("+") ? POS : MUTED;
      }
    },
  });
  y = (doc as any).lastAutoTable.finalY + 8;

  if (pressureSplit && pressureSplit.p300 > 0 && (!pressureFilter || pressureFilter === "all")) {
    if (y + 38 > pageH - footerSpace) {
      doc.addPage();
      y = 21;
    }
    y = sectionTitle(6, "Drukverdeling (200 bar vs. 300 bar)", y, "300 bar uitsluitend in SOL Emmen");
    const pTot = pressureSplit.p200 + pressureSplit.p300;
    const prevPTot = pressureSplit.prevP200 + pressureSplit.prevP300;
    const top300Summary = pressureSplit.top300Products
      .slice(0, 3)
      .map((item) => `${safe(item.name)} (${fmt(item.count)})`)
      .join(", ");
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
    autoTable(doc, {
      startY: y,
      margin: { left: MARGIN, right: MARGIN, top: 18, bottom: footerSpace },
      head: [pHead],
      body: pBody,
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8, cellPadding: { top: 1.5, bottom: 1.5, left: 2, right: 2 }, textColor: TEXT, halign: "right" },
      headStyles: { fillColor: SOL_BLUE, textColor: [255, 255, 255], fontStyle: "bold" },
      alternateRowStyles: { fillColor: ZEBRA },
      columnStyles: cmp
        ? { 0: { halign: "left", fontStyle: "bold", cellWidth: 28 }, 1: { fontStyle: "bold", cellWidth: 26 }, 2: { cellWidth: 22 }, 3: { cellWidth: 26 }, 4: { cellWidth: 24 }, 5: { halign: "left" } }
        : { 0: { halign: "left", fontStyle: "bold", cellWidth: 28 }, 1: { fontStyle: "bold", cellWidth: 26 }, 2: { cellWidth: 22 }, 3: { halign: "left" } },
      didParseCell: (data) => {
        const lastCol = pHead.length - 1;
        if (data.section === "head" && (data.column.index === 0 || data.column.index === lastCol)) {
          data.cell.styles.halign = "left";
        }
        if (data.section === "body" && data.row.index === 2) {
          data.cell.styles.fillColor = [232, 240, 248];
          data.cell.styles.fontStyle = "bold";
        }
        if (cmp && data.section === "body" && data.column.index === 4) {
          const raw = String(data.cell.raw);
          data.cell.styles.textColor = raw.startsWith("-") ? NEG : raw.startsWith("+") ? POS : MUTED;
        }
      },
    });
    y = (doc as any).lastAutoTable.finalY + 8;
  }

  if (!notesDrawn) {
    if (y + notesHeight() > pageH - footerSpace) {
      doc.addPage();
      y = 21;
    }
    drawNotes(y);
  }

  // ── Voettekst op alle pagina's ────────────────────────────────────────────
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    if (p > 1) drawRunningHeader();
    setDraw(BORDER);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, pageH - 10, pageW - MARGIN, pageH - 10);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    setText(MUTED);
    doc.text("SOL Nederland B.V.  |  Intern gebruik", MARGIN, pageH - 6);
    doc.text(`Gegenereerd op ${fmtDate(generatedAt)} via SOL Planner`, pageW / 2, pageH - 6, { align: "center" });
    doc.text(`Pagina ${p} van ${pageCount}`, pageW - MARGIN, pageH - 6, { align: "right" });
  }

  const pSlug = pressureFilter && pressureFilter !== "all" ? `_${pressureFilter}bar` : "";
  doc.save(`SOL_Locatievergelijking_${year}${ytdMode ? "_YTD" : ""}${cmp ? `_vs_${prevYear}` : ""}${pSlug}.pdf`);
}
