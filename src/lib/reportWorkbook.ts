import type { ExportData } from "@/lib/export-utils";

/** Eén Excel-werkmap per rapport: cijfers als echte getallen, de tabellen van het scherm en de grafieken als afbeelding. */

export interface ParsedCell {
  value: string | number;
  numFmt?: string;
}

export interface ReportTable {
  title: string;
  rows: ParsedCell[][];
  /** Rijnummers (0-gebaseerd) van kop- en totaalrijen; die worden vet. */
  boldRows: number[];
}

export interface ReportKpi {
  label: string;
  value: string;
  change: string;
  note: string;
}

export interface ChartImage {
  title: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface ReportWorkbookInput {
  title: string;
  period?: string;
  sheets: ExportData[];
  kpis: ReportKpi[];
  tables: ReportTable[];
  charts: ChartImage[];
}

const DUTCH_NUMBER = /^([+\-−–]?)\s?(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?\s?(%|kg|L|ton)?$/;

/** Zet een celtekst in Nederlandse notatie ("1.234,5", "+4,2%", "800 kg") om naar een getal met Excel-opmaak. */
export function parseDutchCell(raw: string): ParsedCell {
  const text = raw.replace(/\s+/g, " ").trim();
  const match = DUTCH_NUMBER.exec(text);
  if (!match) return { value: text };
  const [, sign, whole, decimals, unit] = match;
  // Codes met voorloopnul (klant- of artikelnummers) blijven tekst.
  if (whole.length > 1 && whole.startsWith("0") && !decimals) return { value: text };
  const digits = whole.replace(/\./g, "");
  if (digits.length > 15) return { value: text };
  let value = Number(`${digits}${decimals ? `.${decimals}` : ""}`);
  if (sign && sign !== "+") value = -value;
  const base = decimals ? `#,##0.${"0".repeat(decimals.length)}` : "#,##0";
  if (unit === "%") {
    const pct = decimals ? `0.${"0".repeat(decimals.length)}%` : "0%";
    return { value: value / 100, numFmt: sign ? `+${pct};-${pct};${pct}` : pct };
  }
  if (unit) return { value, numFmt: `${base} "${unit}"` };
  return { value, numFmt: sign === "+" ? `+${base};-${base};${base}` : base };
}

function isVisible(element: Element): boolean {
  const check = (element as Element & { checkVisibility?: () => boolean }).checkVisibility;
  return typeof check === "function" ? check.call(element) : true;
}

function cellText(cell: Element): string {
  const parts: string[] = [];
  const walker = cell.ownerDocument.createTreeWalker(cell, 4 /* NodeFilter.SHOW_TEXT */);
  while (walker.nextNode()) {
    const part = walker.currentNode.textContent?.trim();
    if (part) parts.push(part);
  }
  return parts.join(" ");
}

/** Dichtstbijzijnde kaart- of sectiekop boven een element; die wordt de naam van het tabblad of de grafiek. */
export function nearestHeading(element: Element, stopAt: Element): string {
  let ancestor = element.parentElement;
  while (ancestor) {
    const headings = Array.from(ancestor.querySelectorAll("h3, h4")).filter(
      (heading) => heading.compareDocumentPosition(element) & 4 /* Node.DOCUMENT_POSITION_FOLLOWING */,
    );
    const heading = headings[headings.length - 1];
    if (heading?.textContent?.trim()) return heading.textContent.replace(/\s+/g, " ").trim();
    if (ancestor === stopAt) break;
    ancestor = ancestor.parentElement;
  }
  return "";
}

const COMBINED_CELL = /^(\S+(?: (?:kg|L|ton))?) ([+\-−–]\S+ ?%)$/;

/** Cellen als "5.992 +7%" (aantal met verschil) worden twee kolommen, zodat beide getallen rekenbaar zijn. */
export function splitCombinedColumns(rows: ParsedCell[][]): ParsedCell[][] {
  const width = Math.max(...rows.map((row) => row.length));
  const combined = new Set<number>();
  for (let column = 0; column < width; column++) {
    const hits = rows.filter((row) => {
      const match = typeof row[column]?.value === "string" ? COMBINED_CELL.exec(row[column].value as string) : null;
      return match && typeof parseDutchCell(match[1]).value === "number" && typeof parseDutchCell(match[2]).value === "number";
    }).length;
    if (hits > 0) combined.add(column);
  }
  if (combined.size === 0) return rows;
  return rows.map((row, rowIndex) => {
    const result: ParsedCell[] = [];
    for (let column = 0; column < width; column++) {
      const cell = row[column] ?? { value: "" };
      if (!combined.has(column)) {
        result.push(cell);
        continue;
      }
      const match = typeof cell.value === "string" ? COMBINED_CELL.exec(cell.value) : null;
      if (match) result.push(parseDutchCell(match[1]), parseDutchCell(match[2]));
      else if (rowIndex === 0 && typeof cell.value === "string" && cell.value) result.push(cell, { value: `${cell.value} verschil` });
      else result.push(cell, { value: "" });
    }
    return result;
  });
}

/** Leest elke zichtbare tabel van het rapport uit, met getallen als getal. */
export function collectReportTables(container: Element): ReportTable[] {
  const tables: ReportTable[] = [];
  container.querySelectorAll("table").forEach((table) => {
    if (!isVisible(table)) return;
    const rows: ParsedCell[][] = [];
    const boldRows: number[] = [];
    // Kolommen die door een samengevoegde cel (rowspan) uit een eerdere rij bezet zijn.
    const occupied = new Map<number, number>();
    table.querySelectorAll("tr").forEach((tr) => {
      if (tr.closest("table") !== table) return;
      const cells: ParsedCell[] = [];
      const skipOccupied = () => {
        while ((occupied.get(cells.length) ?? 0) > 0) {
          occupied.set(cells.length, occupied.get(cells.length)! - 1);
          cells.push({ value: "" });
        }
      };
      Array.from(tr.children).forEach((cell) => {
        skipOccupied();
        const isHeader = cell.tagName === "TH";
        const text = cellText(cell);
        const rowSpan = Number(cell.getAttribute("rowspan") ?? 1);
        const span = Number(cell.getAttribute("colspan") ?? 1);
        for (let i = 0; i < span; i++) {
          if (rowSpan > 1) occupied.set(cells.length, rowSpan - 1);
          cells.push(i > 0 ? { value: "" } : isHeader ? { value: text } : parseDutchCell(text));
        }
      });
      skipOccupied();
      if (cells.every((cell) => cell.value === "")) return;
      if (tr.closest("thead, tfoot")) boldRows.push(rows.length);
      rows.push(cells);
    });
    if (rows.length > 0) tables.push({ title: nearestHeading(table, container), rows: splitCombinedColumns(rows), boldRows });
  });
  return tables;
}

/** Leest de kerncijfertegels (ReportKpiTile) van het rapport uit. */
export function collectReportKpis(container: Element): ReportKpi[] {
  return Array.from(container.querySelectorAll("[data-report-kpi]"))
    .filter(isVisible)
    .map((tile) => {
      const part = (name: string) => tile.querySelector(`[data-kpi="${name}"]`)?.textContent?.replace(/\s+/g, " ").trim() ?? "";
      return { label: part("label"), value: part("value"), change: part("change"), note: part("note") };
    })
    .filter((kpi) => kpi.label);
}

/** Geldige, unieke tabbladnaam: Excel staat maximaal 31 tekens toe en geen []:*?/\ . */
export function sheetName(wanted: string, used: Set<string>, fallback: string): string {
  const clean = wanted.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").trim().replace(/^'+|'+$/g, "") || fallback;
  let name = clean.slice(0, 31).trim();
  let counter = 2;
  while (used.has(name.toLowerCase())) {
    const suffix = ` (${counter++})`;
    name = `${clean.slice(0, 31 - suffix.length).trim()}${suffix}`;
  }
  used.add(name.toLowerCase());
  return name;
}

const SVG_STYLE_PROPS = [
  "fill", "fill-opacity", "stroke", "stroke-opacity", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin",
  "opacity", "font-size", "font-family", "font-weight", "text-anchor", "dominant-baseline", "visibility", "display",
];

interface PreparedChart {
  title: string;
  svg: string;
  width: number;
  height: number;
  legend: { text: string; color: string; opacity: number }[];
}

function prepareChart(wrapper: HTMLElement, container: Element): PreparedChart | null {
  const svg = wrapper.querySelector<SVGSVGElement>("svg.recharts-surface");
  if (!svg) return null;
  const box = svg.getBoundingClientRect();
  if (box.width < 20 || box.height < 20) return null;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const originals = [svg, ...Array.from(svg.querySelectorAll("*"))];
  const copies = [clone, ...Array.from(clone.querySelectorAll("*"))];
  // Kleuren en lettertypen komen uit CSS-variabelen en klassen; die bestaan niet meer in een losse afbeelding.
  originals.forEach((original, index) => {
    const computed = getComputedStyle(original);
    const style = SVG_STYLE_PROPS.map((prop) => `${prop}:${computed.getPropertyValue(prop)}`).join(";");
    copies[index].setAttribute("style", style);
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(box.width));
  clone.setAttribute("height", String(box.height));
  const legend = Array.from(wrapper.querySelectorAll<HTMLElement>(".recharts-legend-item"))
    .map((item) => {
      const label = item.querySelector<HTMLElement>(".recharts-legend-item-text") ?? item;
      const icon = item.querySelector(".recharts-legend-icon");
      const iconStyle = icon ? getComputedStyle(icon) : null;
      // Het icoon heeft de echte kleur van de reeks, ook als die lichter is getekend dan de legendatekst.
      const fill = iconStyle && iconStyle.fill !== "none" ? iconStyle.fill : iconStyle?.stroke;
      const opacity = iconStyle ? Number(iconStyle.opacity || 1) * Number(iconStyle.fillOpacity || 1) : 1;
      return { text: label.textContent?.trim() ?? "", color: fill && fill !== "none" ? fill : getComputedStyle(label).color, opacity: opacity || 1 };
    })
    .filter((item) => item.text);
  return {
    title: nearestHeading(wrapper, container),
    svg: new XMLSerializer().serializeToString(clone),
    width: Math.round(box.width),
    height: Math.round(box.height),
    legend,
  };
}

const LEGEND_FONT = "12px Arial, Helvetica, sans-serif";
const LEGEND_ROW = 20;

async function rasterize(chart: PreparedChart): Promise<ChartImage> {
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("Grafiek kon niet worden omgezet"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(chart.svg)}`;
  });
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = LEGEND_FONT;
  // Legenda in rijen onder de grafiek; de legenda in de app is HTML en zit niet in de grafiek zelf.
  const positions: { x: number; y: number }[] = [];
  let x = 8;
  let row = 0;
  chart.legend.forEach((item) => {
    const itemWidth = 18 + measure.measureText(item.text).width + 16;
    if (x + itemWidth > chart.width && x > 8) {
      x = 8;
      row += 1;
    }
    positions.push({ x, y: chart.height + 6 + row * LEGEND_ROW });
    x += itemWidth;
  });
  const legendHeight = chart.legend.length > 0 ? (row + 1) * LEGEND_ROW + 10 : 0;
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = chart.width * scale;
  canvas.height = (chart.height + legendHeight) * scale;
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, chart.width, chart.height + legendHeight);
  context.drawImage(image, 0, 0, chart.width, chart.height);
  context.font = LEGEND_FONT;
  context.textBaseline = "middle";
  chart.legend.forEach((item, index) => {
    const { x: itemX, y } = positions[index];
    context.fillStyle = item.color;
    context.globalAlpha = item.opacity;
    context.fillRect(itemX, y + 4, 12, 12);
    context.globalAlpha = 1;
    context.fillStyle = "#1e293b";
    context.fillText(item.text, itemX + 18, y + 10);
  });
  return { title: chart.title, dataUrl: canvas.toDataURL("image/png"), width: chart.width, height: chart.height + legendHeight };
}

/** Maakt van elke zichtbare grafiek een afbeelding op witte achtergrond, ook als de app in donkere modus staat. */
export async function captureReportCharts(container: Element): Promise<ChartImage[]> {
  const wrappers = Array.from(container.querySelectorAll<HTMLElement>(".recharts-wrapper")).filter(isVisible);
  if (wrappers.length === 0) return [];
  const root = document.documentElement;
  const wasDark = root.classList.contains("dark");
  const noTransitions = document.createElement("style");
  noTransitions.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.appendChild(noTransitions);
  const prepared: PreparedChart[] = [];
  try {
    // Kort de lichte kleuren laten gelden om ze uit te lezen; zonder tussentijds tekenen ziet de gebruiker dit niet.
    if (wasDark) root.classList.remove("dark");
    wrappers.forEach((wrapper) => {
      const chart = prepareChart(wrapper, container);
      if (chart) prepared.push(chart);
    });
  } finally {
    if (wasDark) root.classList.add("dark");
    void root.offsetHeight;
    noTransitions.remove();
  }
  const images: ChartImage[] = [];
  for (const chart of prepared) {
    try {
      images.push(await rasterize(chart));
    } catch (error) {
      console.error("Chart capture error:", error);
    }
  }
  return images;
}

export interface BarChartSpec {
  title: string;
  categories: string[];
  series: { label: string; color: string; values: number[] }[];
}

/** Rond de bovengrens van de as af naar een net getal (1, 2 of 5 × macht van 10). */
export function niceAxisMax(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((factor) => factor * power >= max / 4) ?? 10;
  return Math.ceil(max / (step * power)) * step * power;
}

/** Tekent een gegroepeerd staafdiagram voor rapporten die hun grafiek alleen in de export tonen. */
export function renderBarChart(spec: BarChartSpec): ChartImage {
  const width = 900;
  const height = 360;
  const plot = { left: 64, top: 16, right: 16, bottom: 64 };
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const context = canvas.getContext("2d")!;
  context.scale(scale, scale);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  const plotWidth = width - plot.left - plot.right;
  const plotHeight = height - plot.top - plot.bottom;
  const axisMax = niceAxisMax(Math.max(0, ...spec.series.flatMap((serie) => serie.values)));
  context.font = "11px Arial, Helvetica, sans-serif";
  context.textBaseline = "middle";
  for (let tick = 0; tick <= 4; tick++) {
    const y = plot.top + plotHeight - (plotHeight * tick) / 4;
    context.strokeStyle = tick === 0 ? "#64748b" : "#e2e8f0";
    context.beginPath();
    context.moveTo(plot.left, y);
    context.lineTo(plot.left + plotWidth, y);
    context.stroke();
    context.fillStyle = "#475569";
    context.textAlign = "right";
    context.fillText(((axisMax * tick) / 4).toLocaleString("nl-NL"), plot.left - 8, y);
  }
  const group = plotWidth / Math.max(1, spec.categories.length);
  const bar = (group * 0.8) / Math.max(1, spec.series.length);
  spec.categories.forEach((category, categoryIndex) => {
    const start = plot.left + group * categoryIndex + group * 0.1;
    spec.series.forEach((serie, serieIndex) => {
      const barHeight = (plotHeight * Math.max(0, serie.values[categoryIndex] ?? 0)) / axisMax;
      context.fillStyle = serie.color;
      context.fillRect(start + bar * serieIndex, plot.top + plotHeight - barHeight, Math.max(1, bar - 1), barHeight);
    });
    context.fillStyle = "#475569";
    context.textAlign = "center";
    context.fillText(category, plot.left + group * (categoryIndex + 0.5), plot.top + plotHeight + 14);
  });
  context.textAlign = "left";
  context.font = LEGEND_FONT;
  let x = plot.left;
  spec.series.forEach((serie) => {
    context.fillStyle = serie.color;
    context.fillRect(x, height - 26, 12, 12);
    context.fillStyle = "#1e293b";
    context.fillText(serie.label, x + 18, height - 20);
    x += 18 + context.measureText(serie.label).width + 20;
  });
  return { title: spec.title, dataUrl: canvas.toDataURL("image/png"), width, height };
}

const HEADER_FILL = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFE8EEF4" } };

export async function buildReportWorkbook(input: ReportWorkbookInput): Promise<ArrayBuffer> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const used = new Set<string>();

  const summary = workbook.addWorksheet(sheetName("Samenvatting", used, "Samenvatting"));
  summary.columns = [{ width: 38 }, { width: 22 }, { width: 18 }, { width: 60 }];
  summary.addRow([input.title]).font = { bold: true, size: 14 };
  if (input.period) summary.addRow([input.period]);
  summary.addRow([`Geëxporteerd op ${new Date().toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short" })}`]);
  summary.addRow([]);
  if (input.kpis.length > 0) {
    const head = summary.addRow(["Kerncijfer", "Waarde", "Verschil", "Toelichting"]);
    head.font = { bold: true };
    head.eachCell((cell) => { cell.fill = HEADER_FILL; });
    input.kpis.forEach((kpi) => {
      const row = summary.addRow([kpi.label, "", "", kpi.note]);
      [kpi.value, kpi.change].forEach((text, index) => {
        const parsed = parseDutchCell(text);
        const cell = row.getCell(index + 2);
        cell.value = parsed.value;
        if (parsed.numFmt) cell.numFmt = parsed.numFmt;
        cell.alignment = { horizontal: "right" };
      });
    });
    summary.addRow([]);
  }
  const contentsHead = summary.addRow(["Tabbladen in dit bestand"]);
  contentsHead.font = { bold: true };

  input.sheets.forEach((data) => {
    if (data.rows.length === 0) return;
    const name = sheetName(data.title, used, "Cijfers");
    const sheet = workbook.addWorksheet(name);
    summary.addRow([name, "Cijfers"]);
    sheet.columns = data.columns.map((column) => ({ width: Math.max(column.width ?? 15, column.header.length + 2) }));
    sheet.addRow([data.title]).font = { bold: true, size: 13 };
    if (data.subtitle) sheet.addRow([data.subtitle]);
    if (data.location) sheet.addRow([`Locatie: ${data.location}`]);
    sheet.addRow([]);
    const head = sheet.addRow(data.columns.map((column) => column.header));
    head.font = { bold: true };
    head.eachCell((cell) => { cell.fill = HEADER_FILL; });
    sheet.views = [{ state: "frozen", ySplit: head.number }];
    data.rows.forEach((source) => {
      const row = sheet.addRow([]);
      data.columns.forEach((column, index) => {
        const raw = source[column.key];
        const cell = row.getCell(index + 1);
        if (typeof raw === "number") {
          cell.value = raw;
          cell.numFmt = Number.isInteger(raw) ? "#,##0" : "#,##0.0";
        } else {
          const parsed = parseDutchCell(String(raw ?? ""));
          cell.value = parsed.value;
          if (parsed.numFmt) cell.numFmt = parsed.numFmt;
        }
      });
    });
  });

  input.tables.forEach((table, tableIndex) => {
    const name = sheetName(table.title || `Tabel ${tableIndex + 1}`, used, `Tabel ${tableIndex + 1}`);
    const sheet = workbook.addWorksheet(name);
    summary.addRow([name, "Tabel zoals op het scherm"]);
    const widths: number[] = [];
    table.rows.forEach((cells, rowIndex) => {
      const row = sheet.addRow([]);
      const bold = table.boldRows.includes(rowIndex);
      cells.forEach((parsed, index) => {
        const cell = row.getCell(index + 1);
        cell.value = parsed.value;
        if (parsed.numFmt) cell.numFmt = parsed.numFmt;
        if (typeof parsed.value === "number") cell.alignment = { horizontal: "right" };
        if (bold) {
          cell.font = { bold: true };
          cell.fill = HEADER_FILL;
        }
        widths[index] = Math.min(50, Math.max(widths[index] ?? 10, String(parsed.value).length + 3));
      });
    });
    sheet.columns = widths.map((width) => ({ width }));
    if (table.boldRows[0] === 0) sheet.views = [{ state: "frozen", ySplit: 1 }];
  });

  if (input.charts.length > 0) {
    const name = sheetName("Grafieken", used, "Grafieken");
    const sheet = workbook.addWorksheet(name);
    summary.addRow([name, `${input.charts.length} ${input.charts.length === 1 ? "grafiek" : "grafieken"} als afbeelding`]);
    sheet.getColumn(1).width = 14;
    let rowNumber = 1;
    input.charts.forEach((chart, index) => {
      const scale = Math.min(1, 900 / chart.width);
      const width = Math.round(chart.width * scale);
      const height = Math.round(chart.height * scale);
      const titleCell = sheet.getCell(rowNumber, 1);
      titleCell.value = chart.title || `Grafiek ${index + 1}`;
      titleCell.font = { bold: true, size: 12 };
      const imageId = workbook.addImage({ base64: chart.dataUrl, extension: "png" });
      sheet.addImage(imageId, { tl: { col: 0, row: rowNumber }, ext: { width, height } });
      // Standaardrij is 20 pixels hoog; twee lege rijen tussen de grafieken.
      rowNumber += Math.ceil(height / 20) + 3;
    });
  }

  return (await workbook.xlsx.writeBuffer()) as ArrayBuffer;
}

export function downloadWorkbook(buffer: ArrayBuffer, filename: string) {
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Verzamelt cijfers, tabellen en grafieken van het rapport op het scherm en downloadt ze als één Excel-bestand. */
export async function exportReportToExcel(options: { container: Element; title: string; period?: string; sheets: ExportData[]; extraCharts?: BarChartSpec[]; filename: string }) {
  const charts = [...(await captureReportCharts(options.container)), ...(options.extraCharts ?? []).map(renderBarChart)];
  const buffer = await buildReportWorkbook({
    title: options.title,
    period: options.period,
    sheets: options.sheets,
    kpis: collectReportKpis(options.container),
    tables: collectReportTables(options.container),
    charts,
  });
  downloadWorkbook(buffer, options.filename);
}
