import jsPDF from "jspdf";
import type { UserOptions } from "jspdf-autotable";
import logoUrl from "@/assets/site_logo.png";
import whiteLogoUrl from "@/assets/sol_group_white.png";
import logo100Url from "@/assets/logo_100_anni.svg";
import whiteLogo100Url from "@/assets/logo_white_100_anni.svg";
import { MONTHS_FULL, MONTHS_SHORT } from "@/lib/dateConstants";

export { MONTHS_FULL, MONTHS_SHORT };

/**
 * Gedeelde SOL Group-huisstijl voor alle PDF-rapportages (https://www.solgroup.com/en).
 * Eén plek voor officiële kleuren, typografie, directiebanner, kerncijferkaarten,
 * sectiekoppen, tabellen, vector-grafieken en kop-/voetteksten.
 */

export type RGB = [number, number, number];

export const SOL = {
  /** Official SOL Group Corporate Navy (#1c4a81) */
  blue: [28, 74, 129] as RGB,
  /** Official SOL Logo Cobalt (#00548d) */
  cobalt: [0, 84, 141] as RGB,
  /** Deep Executive Navy (#002e5d) */
  navy: [0, 46, 93] as RGB,
  /** Official SOL Signature Gold (#f2ca48) */
  gold: [242, 202, 72] as RGB,
  /** High-contrast print Gold-Ochre ink (#9a7209) */
  goldInk: [154, 114, 9] as RGB,
  /** Warm ivory-gold callout surface (#fdf9ed) */
  goldTint: [253, 249, 237] as RGB,
  /** Warm Amber-Gold executive accent for charts/badges/alert highlights (#c97a10) */
  accent: [201, 122, 16] as RGB,
  /** Official SOL Biotech Sky (#8bb8e8) */
  sky: [139, 184, 232] as RGB,
  /** Print-calibrated Mid-Sky for crisp charts & Tilburg series (#4b89c8) */
  lightBlue: [75, 137, 200] as RGB,
  /** Muted Navy Tint (previous year Emmen bars) */
  blueTint: [164, 189, 217] as RGB,
  /** Muted Sky Tint (previous year Tilburg bars) */
  lightBlueTint: [196, 220, 243] as RGB,
  /** Deep Charcoal Ink (#172336) */
  text: [23, 35, 54] as RGB,
  /** Cool Slate Secondary Ink (#5c6c81) */
  muted: [92, 108, 129] as RGB,
  /** Navy-Tinted Hairline Rule (#d9e2ee) */
  border: [217, 226, 238] as RGB,
  /** Ultra-Light Cool Zebra Row (#f6f8fc) */
  zebra: [246, 248, 252] as RGB,
  /** Crisp Architectural Panel Surface (#f1f5fa) */
  panel: [241, 245, 250] as RGB,
  /** Soft Navy Total Row (#e6eef8) */
  totalRow: [230, 238, 248] as RGB,
  /** Emerald Positive Delta (#15803d) */
  pos: [21, 128, 61] as RGB,
  posTint: [236, 253, 245] as RGB,
  /** Executive Crimson-Burgundy Negative/Critical (#b4183a) */
  neg: [180, 24, 58] as RGB,
  negTint: [254, 242, 244] as RGB,
  /** Official SOL Alert Burgundy (#95124b) */
  burgundy: [149, 18, 75] as RGB,
  white: [255, 255, 255] as RGB,
};

/** Kleurenreeks voor grafieken (SOL Corporate Navy, Biotech Sky, Deep Navy, Amber-Gold, Vivisol). */
export const SOL_SERIES: RGB[] = [
  [28, 74, 129], [75, 137, 200], [0, 46, 93], [201, 122, 16],
  [21, 128, 61], [139, 184, 232], [100, 116, 139], [149, 18, 75],
];

export const MARGIN = 15;
export const FOOTER_SPACE = 17;

// ── Opmaakhulpen ────────────────────────────────────────────────────────────
export const fmt = (n: number | null | undefined, digits = 0) =>
  n == null || !Number.isFinite(n)
    ? "-"
    : Number(n).toLocaleString("nl-NL", { minimumFractionDigits: digits, maximumFractionDigits: digits });
export const pctChange = (cur: number, prev: number | null | undefined): number | null =>
  prev != null && prev > 0 ? ((cur - prev) / prev) * 100 : null;
export const fmtPct = (v: number | null, digits = 1) =>
  v == null ? "n.v.t." : `${v > 0 ? "+" : ""}${v.toLocaleString("nl-NL", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
export const fmtShare = (part: number, total: number) =>
  total > 0 ? `${((part / total) * 100).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%` : "0,0%";
export const fmtSigned = (n: number) => `${n > 0 ? "+" : ""}${fmt(n)}`;
export const fmtDate = (d: Date) =>
  `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
export const fmtDateLong = (d: Date) => `${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
export const fmtDateTime = (d: Date) =>
  `${fmtDate(d)} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

/** jsPDF-standaardfonts ondersteunen Latin-1 (0x20-0xFF), inclusief middelpunt (·) en harde spatie (\u00A0). */
export const safe = (s: unknown) =>
  String(s ?? "")
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[²]/g, "2")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[•]/g, "\u00B7")
    .replace(/≤/g, "t/m ")
    .replace(/≥/g, "vanaf ")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(/[^\x20-\xFF\n]/g, "");

/**
 * Bindt getallen aan eenheden, voorzetsels aan jaartallen/woorden en vestigingsnamen
 * met een niet-afbrekende markering (\u00A0), zodat regels nooit eindigen met losse
 * wezen zoals "cil.)." of "t.o.v.\n2025.".
 */
export function protectTypography(input: string): string {
  return safe(input)
    // SOL + vestiging/entiteit bij elkaar houden
    .replace(/\bSOL\s+(Emmen|Tilburg|Nederland|Group|NL)\b/g, "SOL\u00A0$1")
    // Dag + maand bij elkaar houden (bv. "17 december", "1 jan")
    .replace(
      /\b(\d{1,2})\s+(januari|februari|maart|april|mei|juni|juli|augustus|september|oktober|november|december|jan|feb|mrt|apr|jun|jul|aug|sep|okt|nov|dec)\b/gi,
      "$1\u00A0$2",
    )
    // Getal + eenheid of korte term nooit splitsen over 2 regels (ook bij eenheden eindigend op '.')
    .replace(
      /([+-]?\d[\d.,]*)\s+(cilinders|cil\.\/werkdag|cil\.\/dag|cil\.|stuks|regels|orders|werkdagen|werkdgn|weekenddagen|dagen|dgn|maanden|klanten|kg\/ord\.|kg\/order|kg|bar|L)(?![A-Za-z0-9])/g,
      "$1\u00A0$2",
    )
    // Afkortingen en voorzetsels verbinden met het direct volgende woord/getal
    .replace(/\b(t\.o\.v\.|ca\.|gem\.|incl\.|excl\.|bijv\.|p\.|nr\.)\s+(\S+)/gi, "$1\u00A0$2");
}

export interface RichRun {
  text: string;
  style?: "normal" | "bold" | "italic";
  color?: RGB;
}

export interface InsightCardSpec {
  title: string;
  accent?: RGB;
  analysis: string;
  advice?: string;
}

interface MeasuredWord {
  text: string;
  style: "normal" | "bold" | "italic";
  color: RGB;
  width: number;
  spaceBefore: boolean;
  spaceWidth: number;
}

/** Kleurt een cel groen/rood op basis van een "+x" / "-x" tekst. */
export const signColor = (raw: unknown): RGB => {
  const s = String(raw ?? "").trim();
  if (s.startsWith("-") && s !== "-") return SOL.neg;
  if (s.startsWith("+")) return SOL.pos;
  return SOL.muted;
};

async function loadPngAsset(
  url: string | undefined,
  fallbackUrl?: string,
  bgColor = "#ffffff",
): Promise<{ data: string; ratio: number } | null> {
  if (
    typeof Image === "undefined" ||
    typeof document === "undefined" ||
    (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent || ""))
  ) {
    return null;
  }
  const candidates = [url, fallbackUrl].filter((u): u is string => Boolean(u));
  for (const candidate of candidates) {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = candidate;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("logo"));
        setTimeout(() => reject(new Error("logo timeout")), 3000);
      });
      const natW = img.naturalWidth || 430;
      const natH = img.naturalHeight || 96;
      const ratio = natW / natH;
      // Render SVG/small assets at high DPI (1400px wide) on an opaque surface so
      // jsPDF embeds a flat RGB image without an /SMask alpha layer (prevents
      // grey border boxes and muted color-shifting in Adobe Acrobat / Edge).
      const targetW = Math.max(natW, 1400);
      const targetH = Math.round(targetW / ratio);
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) continue;
      ctx.fillStyle = bgColor;
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return { data: canvas.toDataURL("image/png"), ratio };
    } catch {
      // try fallback candidate
    }
  }
  return null;
}

let cachedSolLogo: Promise<{ data: string; ratio: number } | null> | null = null;
let cachedSolWhiteLogo: Promise<{ data: string; ratio: number } | null> | null = null;

export async function loadSolLogo(): Promise<{ data: string; ratio: number } | null> {
  if (!cachedSolLogo) cachedSolLogo = loadPngAsset(logo100Url, logoUrl, "#ffffff");
  return cachedSolLogo;
}

export async function loadSolWhiteLogo(): Promise<{ data: string; ratio: number } | null> {
  if (!cachedSolWhiteLogo) cachedSolWhiteLogo = loadPngAsset(whiteLogo100Url, whiteLogoUrl, "#1c4a81");
  return cachedSolWhiteLogo;
}

// ── Rapportobject ───────────────────────────────────────────────────────────
export interface SolReportOptions {
  orientation?: "portrait" | "landscape";
  /** Korte titel voor de kop op vervolgpagina's. */
  runningTitle: string;
  /** Tekst rechts in de kop op vervolgpagina's. */
  runningRight?: string;
  generatedAt?: Date;
  logoOverride?: { data: string; ratio: number } | null;
  whiteLogoOverride?: { data: string; ratio: number } | null;
}

export interface KpiCard {
  label: string;
  value: string;
  unit?: string;
  /** Rechtsboven, bijv. "Aandeel 34,0%". */
  corner?: string;
  /** Linksonder, bijv. "2025: 86.656". */
  footnote?: string;
  /** Rechtsonder, gekleurd naar teken. */
  delta?: string;
  deltaValue?: number | null;
  accent?: RGB;
}

export class SolReport {
  readonly doc: jsPDF;
  readonly pageW: number;
  readonly pageH: number;
  readonly contentW: number;
  readonly generatedAt: Date;
  private logo: { data: string; ratio: number } | null = null;
  private whiteLogo: { data: string; ratio: number } | null = null;
  private sectionNo = 0;
  private hasContentOnPage = false;
  y = MARGIN;

  constructor(private opts: SolReportOptions) {
    this.doc = new jsPDF({ orientation: opts.orientation ?? "portrait", unit: "mm", format: "a4" });
    this.pageW = this.doc.internal.pageSize.getWidth();
    this.pageH = this.doc.internal.pageSize.getHeight();
    this.contentW = this.pageW - MARGIN * 2;
    this.generatedAt = opts.generatedAt ?? new Date();
  }

  async init() {
    const [logo, whiteLogo] = await Promise.all([
      this.opts.logoOverride !== undefined ? Promise.resolve(this.opts.logoOverride) : loadSolLogo(),
      this.opts.whiteLogoOverride !== undefined ? Promise.resolve(this.opts.whiteLogoOverride) : loadSolWhiteLogo(),
    ]);
    this.logo = logo;
    this.whiteLogo = whiteLogo;
    return this;
  }

  // kleur-hulpen
  text(c: RGB) { this.doc.setTextColor(c[0], c[1], c[2]); }
  fill(c: RGB) { this.doc.setFillColor(c[0], c[1], c[2]); }
  draw(c: RGB) { this.doc.setDrawColor(c[0], c[1], c[2]); }
  font(style: "normal" | "bold" | "italic", size: number) {
    this.doc.setFont("helvetica", style);
    this.doc.setFontSize(size);
  }

  get bottomLimit() { return this.pageH - FOOTER_SPACE; }

  /** Nieuwe pagina; y begint met royale witruimte onder de lopende kop. */
  addPage() {
    this.doc.addPage();
    this.y = 22.5;
    this.hasContentOnPage = false;
  }

  /** Zorgt dat er `needed` mm ruimte is, anders nieuwe pagina. */
  ensure(needed: number) {
    if (this.y + needed > this.bottomLimit) this.addPage();
  }

  /** Bereidt een sectierij (1 of 2 kolommen) voor met gegarandeerde witruimte boven de kop. */
  beginSectionRow(minSpaceAfter = 28): number {
    if (this.hasContentOnPage) {
      this.y += 4.5;
    }
    this.ensure(minSpaceAfter + 9);
    this.hasContentOnPage = true;
    return this.y;
  }

  /**
   * Meet en breekt gemengde tekstsegmenten (vet/normaal/cursief) exact op het werkelijke
   * lettergewicht af, respecteert harde verbindingen (\u00A0) en balanceert korte slotregels
   * (optische rag-balans tegen losse slotwoorden).
   */
  wrapRichRuns(
    runs: RichRun[],
    maxWidth: number,
    fontSize: number,
    opts?: { balanceRag?: boolean; defaultColor?: RGB },
  ): MeasuredWord[][] {
    const { doc } = this;
    const defaultColor = opts?.defaultColor ?? SOL.text;
    const words: MeasuredWord[] = [];

    this.font("normal", fontSize);
    const baseSpaceW = doc.getTextWidth(" ");
    let pendingSpace = false;

    for (const run of runs) {
      if (!run.text) continue;
      const style = run.style ?? "normal";
      const color = run.color ?? defaultColor;
      const protectedText = protectTypography(run.text);
      // Splits uitsluitend op gewone ASCII-spaties; \u00A0 houdt woorden samen
      const parts = protectedText.split(/( +)/);
      this.font(style, fontSize);

      for (const part of parts) {
        if (!part) continue;
        if (/^ +$/.test(part)) {
          pendingSpace = true;
          continue;
        }
        const display = part.replace(/\u00A0/g, " ");
        const w = doc.getTextWidth(display);
        if (w <= maxWidth) {
          words.push({
            text: display,
            style,
            color,
            width: w,
            spaceBefore: words.length > 0 && pendingSpace,
            spaceWidth: baseSpaceW,
          });
        } else {
          // Noodpad voor extreem lange ononderbroken tekst
          const chunks = doc.splitTextToSize(display, maxWidth) as string[];
          chunks.forEach((ch, idx) => {
            words.push({
              text: ch,
              style,
              color,
              width: doc.getTextWidth(ch),
              spaceBefore: idx === 0 ? words.length > 0 && pendingSpace : true,
              spaceWidth: baseSpaceW,
            });
          });
        }
        pendingSpace = false;
      }
    }

    if (words.length === 0) return [];

    const lineWidth = (line: MeasuredWord[]) =>
      line.reduce((sum, tok, idx) => sum + (idx > 0 && tok.spaceBefore ? tok.spaceWidth : 0) + tok.width, 0);

    const lines: MeasuredWord[][] = [];
    let current: MeasuredWord[] = [];
    let currentW = 0;

    for (const tok of words) {
      const addW = (current.length > 0 && tok.spaceBefore ? tok.spaceWidth : 0) + tok.width;
      if (current.length > 0 && currentW + addW > maxWidth) {
        lines.push(current);
        current = [tok];
        currentW = tok.width;
      } else {
        current.push(tok);
        currentW += addW;
      }
    }
    if (current.length > 0) lines.push(current);

    // Optische rag-balans: voorkom 1-woord-wezen en extreem korte slotregels
    if (opts?.balanceRag !== false && lines.length >= 2) {
      const lastIdx = lines.length - 1;
      let guard = 0;
      while (guard < 8) {
        guard++;
        const prev = lines[lastIdx - 1];
        const last = lines[lastIdx];
        if (prev.length <= 2) break;
        const prevW = lineWidth(prev);
        const lastW = lineWidth(last);
        const minTargetRatio = lines.length === 2 ? 0.30 : 0.20;
        const isOrphanTail = last.length <= 1 || lastW < maxWidth * minTargetRatio;
        if (!isOrphanTail) break;

        const candidate = prev[prev.length - 1];
        // Verplaats geen vetgedrukte kop-label los naar regel 2 als dat de enige lead is
        if (prev.length === 1 || (lastIdx === 1 && prev.every((w) => w.style === "bold"))) break;
        const nextLast = [
          { ...candidate, spaceBefore: false },
          ...last.map((w, i) => (i === 0 ? { ...w, spaceBefore: true } : w)),
        ];
        const nextLastW = lineWidth(nextLast);
        const nextPrevW = lineWidth(prev.slice(0, -1));
        // Houd de voorgaande regel altijd optisch langer dan de slotregel (geen zware onderregel)
        if (nextLastW > maxWidth * 0.96 || nextLastW > nextPrevW * 0.92) break;
        lines[lastIdx - 1] = prev.slice(0, -1);
        lines[lastIdx] = nextLast;
        if (prevW - lastW < maxWidth * 0.22) break;
      }
    }

    return lines;
  }

  /** Tekent vooraf afgebroken rijke tekstregels op een strak basislijnraster. */
  drawRichLines(lines: MeasuredWord[][], x: number, firstBaselineY: number, lineH: number): number {
    const { doc } = this;
    lines.forEach((line, idx) => {
      const by = firstBaselineY + idx * lineH;
      let cx = x;
      line.forEach((tok, tidx) => {
        if (tidx > 0 && tok.spaceBefore) {
          cx += tok.spaceWidth;
        }
        this.font(tok.style, doc.getFontSize());
        this.text(tok.color);
        doc.text(tok.text, cx, by);
        cx += tok.width;
      });
    });
    return firstBaselineY + Math.max(0, lines.length - 1) * lineH;
  }

  /** Tekent een enkele gebalanceerde alinea met gecontroleerde regelafstand. */
  drawParagraph(
    text: string,
    x: number,
    firstBaselineY: number,
    maxWidth: number,
    opts?: { fontSize?: number; lineH?: number; color?: RGB; style?: "normal" | "bold" | "italic"; balanceRag?: boolean },
  ): { lines: number; endY: number } {
    const fontSize = opts?.fontSize ?? 8;
    const lineH = opts?.lineH ?? fontSize * 0.46;
    this.doc.setFontSize(fontSize);
    const lines = this.wrapRichRuns(
      [{ text, style: opts?.style ?? "normal", color: opts?.color ?? SOL.text }],
      maxWidth,
      fontSize,
      { balanceRag: opts?.balanceRag ?? true, defaultColor: opts?.color ?? SOL.text },
    );
    this.doc.setFontSize(fontSize);
    this.drawRichLines(lines, x, firstBaselineY, lineH);
    return { lines: lines.length, endY: firstBaselineY + lines.length * lineH };
  }

  /** Officiële 3-kleurige SOL Group kroonbalk (#1c4a81 → #8bb8e8 → #f2ca48). */
  private brandBar(h: number) {
    this.fill(SOL.blue);
    this.doc.rect(0, 0, this.pageW, h, "F");
    this.fill(SOL.sky);
    this.doc.rect(this.pageW * 0.68, 0, this.pageW * 0.18, h, "F");
    this.fill(SOL.gold);
    this.doc.rect(this.pageW * 0.86, 0, this.pageW * 0.14, h, "F");
  }

  /** Tekent het officiële solgroup.com getrapte dubbele goudlijn-ornament (.sol-deco). */
  private drawSolDeco(x: number, y: number, width = 11, color: RGB = SOL.gold) {
    this.fill(color);
    this.doc.rect(x, y, width * 0.5, 0.55, "F");
    this.doc.rect(x, y + 1.25, width, 0.55, "F");
  }

  /** Directiebanner in officiële SOL Group-huisstijl (#1c4a81 navy, #f2ca48 goud, volledig kleurenlogo op wit paneel). */
  corporateBanner(title: string, subtitle: string, meta: [string, string][] = []) {
    const { doc } = this;
    const bannerH = 26;
    this.fill(SOL.blue);
    doc.rect(0, 0, this.pageW, bannerH, "F");
    // Linker diep-navy architectuurstrook
    this.fill(SOL.navy);
    doc.rect(0, 0, 4.5, bannerH, "F");
    // Onderliggende officiële SOL kroonbalk (Navy -> Biotech Sky -> SOL Gold)
    this.fill(SOL.navy);
    doc.rect(0, bannerH, this.pageW * 0.68, 1.5, "F");
    this.fill(SOL.sky);
    doc.rect(this.pageW * 0.68, bannerH, this.pageW * 0.18, 1.5, "F");
    this.fill(SOL.gold);
    doc.rect(this.pageW * 0.86, bannerH, this.pageW * 0.14, 1.5, "F");

    let rightReserve = MARGIN + 48;
    if (this.logo) {
      // Strak spierwit logopaneel rechts, uitgelijnd op de paginamarge, zodat het
      // officiële SOL kobalt- & 100-jaar goudkleurige logo maximaal contrasteert.
      const cardW = 58;
      const cardH = 16.4;
      const cardX = this.pageW - MARGIN - cardW;
      const cardY = (bannerH - cardH) / 2;
      this.fill(SOL.white);
      doc.roundedRect(cardX, cardY, cardW, cardH, 1.8, 1.8, "F");
      const maxLogoW = cardW - 7.6;
      const maxLogoH = cardH - 4.2;
      const lw = Math.min(maxLogoW, maxLogoH * this.logo.ratio);
      const lh = lw / this.logo.ratio;
      doc.addImage(
        this.logo.data,
        "PNG",
        cardX + (cardW - lw) / 2,
        cardY + (cardH - lh) / 2,
        lw,
        lh,
        undefined,
        "FAST",
      );
      rightReserve = MARGIN + cardW + 8;
    } else if (this.whiteLogo) {
      const wh = 10.8;
      const ww = Math.min(52, wh * this.whiteLogo.ratio);
      const actualH = ww / this.whiteLogo.ratio;
      doc.addImage(
        this.whiteLogo.data,
        "PNG",
        this.pageW - MARGIN - ww,
        (bannerH - actualH) / 2,
        ww,
        actualH,
        undefined,
        "FAST",
      );
      rightReserve = MARGIN + ww + 10;
    } else {
      // Strakke typografische fallback wanneer geen bitmap geladen is (bijv. Node/tests)
      this.font("bold", 12.5);
      this.text(SOL.white);
      doc.text("SOL GROUP", this.pageW - MARGIN, 12.2, { align: "right" });
      this.font("italic", 7.4);
      this.text(SOL.sky);
      doc.text("a breath of life", this.pageW - MARGIN, 16.8, { align: "right" });
      this.fill(SOL.gold);
      doc.rect(this.pageW - MARGIN - 20, 18.6, 20, 0.55, "F");
    }

    const textX = MARGIN;
    const maxTitleW = Math.max(80, this.pageW - rightReserve - textX);
    this.font("bold", 16.5);
    let size = 16.5;
    while (size > 11.5 && doc.getTextWidth(safe(title)) > maxTitleW) {
      size -= 0.5;
      doc.setFontSize(size);
    }
    this.text(SOL.white);
    doc.text(safe(title), textX, 10.8);
    // Getrapt SOL-goud ornament direct onder de hoofdtitel
    this.drawSolDeco(textX, 12.5, 13, SOL.gold);

    this.font("normal", 8.8);
    this.text([212, 229, 246]);
    const subLines = doc.splitTextToSize(safe(subtitle), maxTitleW) as string[];
    doc.text(subLines.slice(0, 2), textX, 18.8);

    let afterY = bannerH + 1.5;
    if (meta.length > 0) {
      const stripY = afterY + 3.2;
      const stripH = 10.6;
      this.fill(SOL.panel);
      this.draw(SOL.border);
      doc.setLineWidth(0.24);
      doc.roundedRect(MARGIN, stripY, this.contentW, stripH, 1.2, 1.2, "FD");
      const slotW = this.contentW / meta.length;
      meta.forEach(([k, v], i) => {
        const sx = MARGIN + i * slotW + 3.8;
        const maxValW = Math.max(16, slotW - 7.2);
        this.font("bold", 6.3);
        this.text(SOL.muted);
        doc.text(safe(k.toUpperCase()), sx, stripY + 4.1);
        this.font("bold", 8.1);
        this.text(SOL.navy);
        const clipped = doc.splitTextToSize(safe(v), maxValW)[0] as string;
        doc.text(clipped, sx, stripY + 8.5);
        if (i > 0) {
          this.draw(SOL.border);
          doc.setLineWidth(0.2);
          doc.line(MARGIN + i * slotW, stripY + 2.0, MARGIN + i * slotW, stripY + stripH - 2.0);
        }
      });
      afterY = stripY + stripH;
    }

    this.y = afterY + 7.5;
    this.hasContentOnPage = false;
  }

  /** Titelblok op pagina 1 voor operationele overzichten & bonnen. */
  titleBlock(title: string, subtitle: string, meta: [string, string][] = []) {
    const { doc } = this;
    this.brandBar(3.0);
    let titleX = MARGIN;
    if (this.logo) {
      const h = 10.5;
      const w = Math.min(46, h * this.logo.ratio);
      const actualH = w / this.logo.ratio;
      doc.addImage(this.logo.data, "PNG", MARGIN, 8.5 + (11 - actualH) / 2, w, actualH, undefined, "FAST");
      titleX = MARGIN + w + 7;
      this.draw(SOL.border);
      doc.setLineWidth(0.3);
      doc.line(titleX - 3.5, 8.5, titleX - 3.5, 20.5);
    }
    const metaW = meta.length ? 64 : 0;
    const maxTitleW = this.pageW - MARGIN - metaW - titleX - 4;
    this.font("bold", 16);
    let size = 16;
    while (size > 11.5 && doc.getTextWidth(safe(title)) > maxTitleW) {
      size -= 0.5;
      doc.setFontSize(size);
    }
    this.text(SOL.navy);
    doc.text(safe(title), titleX, 13.5);
    this.drawSolDeco(titleX, 15.0, 11, SOL.gold);
    this.font("normal", 8.6);
    this.text(SOL.muted);
    const sub = doc.splitTextToSize(safe(subtitle), maxTitleW) as string[];
    doc.text(sub.slice(0, 2), titleX, 20.5);

    this.font("bold", 8);
    const valW = Math.max(0, ...meta.map(([, v]) => doc.getTextWidth(safe(v))));
    const labelX = this.pageW - MARGIN - Math.max(valW, 20) - 4;
    meta.forEach(([k, v], i) => {
      const yy = 10.2 + i * 4.3;
      this.font("normal", 7.6);
      this.text(SOL.muted);
      doc.text(safe(k), labelX, yy, { align: "right" });
      this.font("bold", 7.9);
      this.text(SOL.navy);
      doc.text(safe(v), this.pageW - MARGIN, yy, { align: "right" });
    });
    const lineY = Math.max(25.5, 20.5 + (sub.length > 1 ? 4 : 0) + 3.5);
    this.draw(SOL.border);
    doc.setLineWidth(0.28);
    doc.line(MARGIN, lineY, this.pageW - MARGIN, lineY);
    this.y = lineY + 7.5;
    this.hasContentOnPage = false;
  }

  /** Genummerde sectiekop met SOL-architectuurmarkering en royale witruimte. */
  section(title: string, subtitle?: string, minSpaceAfter = 26) {
    if (this.hasContentOnPage) {
      this.y += 4.8;
    }
    this.ensure(minSpaceAfter + 9);
    const { doc } = this;
    this.sectionNo += 1;
    const y = this.y;
    // Gestapeld goud + navy SOL sectieteken
    this.fill(SOL.gold);
    doc.rect(MARGIN, y - 3.6, 1.5, 1.7, "F");
    this.fill(SOL.blue);
    doc.rect(MARGIN, y - 1.7, 1.5, 2.7, "F");
    this.font("bold", 11.0);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, MARGIN + 4.0, y);
    if (subtitle) {
      this.font("normal", 7.9);
      this.text(SOL.muted);
      doc.text(safe(subtitle), this.pageW - MARGIN, y, { align: "right" });
    }
    this.draw(SOL.border);
    doc.setLineWidth(0.22);
    doc.line(MARGIN, y + 2.3, this.pageW - MARGIN, y + 2.3);
    this.fill(SOL.blue);
    doc.rect(MARGIN, y + 2.05, 18, 0.55, "F");
    this.y = y + 7.6;
    this.hasContentOnPage = true;
  }

  /** Genummerde sectiekop op een vaste positie en breedte (voor 2-koloms indeling). */
  sectionAt(x: number, y: number, w: number, title: string, subtitle?: string) {
    const { doc } = this;
    this.sectionNo += 1;
    this.hasContentOnPage = true;
    this.fill(SOL.gold);
    doc.rect(x, y - 3.4, 1.4, 1.55, "F");
    this.fill(SOL.blue);
    doc.rect(x, y - 1.65, 1.4, 2.5, "F");
    this.font("bold", 10.4);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, x + 3.6, y);
    if (subtitle) {
      this.font("normal", 7.4);
      this.text(SOL.muted);
      doc.text(safe(subtitle), x + w, y, { align: "right" });
    }
    this.draw(SOL.border);
    doc.setLineWidth(0.22);
    doc.line(x, y + 2.1, x + w, y + 2.1);
    this.fill(SOL.blue);
    doc.rect(x, y + 1.85, 15, 0.5, "F");
    return y + 6.8;
  }

  /**
   * Luchtig redactioneel directiekader met strakke bovenaccentbalk, ruime binnenmarge
   * en duidelijke witruimte tussen meerdere aandachtspunten (`string[]`).
   */
  calloutBox(
    title: string,
    body: string | string[],
    opts?: {
      x?: number;
      y?: number;
      width?: number;
      accent?: RGB;
      bg?: RGB;
      bodySize?: number;
      minHeight?: number;
    },
  ): number {
    const { doc } = this;
    const x = opts?.x ?? MARGIN;
    const w = opts?.width ?? this.contentW;
    const bodySize = opts?.bodySize ?? 8.4;
    const lineH = bodySize * 0.5;
    const paragraphs = (Array.isArray(body) ? body : [body]).map((p) => p.trim()).filter(Boolean);
    const isMulti = paragraphs.length > 1;
    const padLeft = 5.6;
    const padRight = 5.6;
    const bulletIndent = isMulti ? 3.8 : 0;
    const textW = Math.max(20, w - padLeft - padRight - bulletIndent);
    const paraGap = isMulti ? 3.1 : 0;

    doc.setFontSize(bodySize);
    const parsedParas = paragraphs.map((p) => {
      const colonIdx = isMulti ? p.indexOf(": ") : -1;
      const runs: RichRun[] =
        colonIdx > 0 && colonIdx <= 38
          ? [
              { text: p.slice(0, colonIdx + 2), style: "bold", color: SOL.navy },
              { text: p.slice(colonIdx + 2), style: "normal", color: SOL.text },
            ]
          : [{ text: p, style: "normal", color: SOL.text }];
      return this.wrapRichRuns(runs, textW, bodySize, { balanceRag: true });
    });

    const textBlockH = parsedParas.reduce(
      (sum, lines, idx) => sum + lines.length * lineH + (idx > 0 ? paraGap : 0),
      0,
    );
    const lastBaselineOffset = Math.max(0, textBlockH - lineH);
    const naturalH = 11.4 + lastBaselineOffset + 4.8;
    const h = Math.max(naturalH, opts?.minHeight ?? 0);

    if (opts?.y === undefined) this.ensure(h + 4);
    const y = opts?.y ?? this.y;
    const accent = opts?.accent ?? SOL.blue;
    const isWarmAccent = accent === SOL.accent || accent === SOL.gold;

    this.fill(opts?.bg ?? (isWarmAccent ? SOL.goldTint : ([243, 247, 252] as RGB)));
    this.draw(SOL.border);
    doc.setLineWidth(0.24);
    doc.roundedRect(x, y, w, h, 1.4, 1.4, "FD");

    // Strakke bovenliggende architectuur-accentbalk
    this.fill(isWarmAccent ? SOL.gold : accent);
    doc.rect(x + 0.3, y + 0.25, w - 0.6, 1.25, "F");

    // Titel met lucht tot de eerste tekstregel
    this.font("bold", 7.4);
    this.text(isWarmAccent ? SOL.goldInk : SOL.blue);
    doc.text(safe(title.toUpperCase()), x + padLeft, y + 6.2);

    let cy = y + 11.4;
    doc.setFontSize(bodySize);
    parsedParas.forEach((lines, idx) => {
      if (isMulti) {
        this.fill(accent);
        doc.rect(x + padLeft, cy - 1.9, 1.35, 1.35, "F");
      }
      this.drawRichLines(lines, x + padLeft + bulletIndent, cy, lineH);
      cy += lines.length * lineH + (idx < parsedParas.length - 1 ? paraGap : 0);
    });

    if (opts?.y === undefined) {
      this.y = y + h + 5.6;
      this.hasContentOnPage = true;
    }
    return y + h;
  }

  /**
   * Gestructureerde kernpunten als luchtige redactionele puntkaarten:
   * elk punt krijgt een eigen rustig kader met een SOL-accentlijn boven de kopregel.
   */
  titledBullets(items: { lead: string; text: string }[], opts?: { columns?: 1 | 2 | 3; lineSize?: number }) {
    const { doc } = this;
    const cols = opts?.columns ?? 1;
    const filtered = items.filter((i) => i.text);
    if (filtered.length === 0) return;

    if ((cols === 2 || cols === 3) && filtered.length >= 2) {
      const effCols =
        cols === 2 && filtered.length === 3 && this.pageW > 250
          ? 3
          : Math.min(cols, filtered.length);
      const padX = effCols === 3 ? 4.3 : 4.8;
      const rowGap = effCols === 3 ? 4.0 : 4.4;
      const colGap = effCols === 3 ? 5.2 : 6.5;
      const minBody = effCols === 3 ? 7.75 : 7.9;
      const bodySize = Math.max(minBody, opts?.lineSize ?? (effCols === 3 ? 7.85 : 8.1));
      const titleSize = bodySize + 0.35;
      const lineH = bodySize * (effCols === 3 ? 0.485 : 0.495);
      const colW = (this.contentW - colGap * (effCols - 1)) / effCols;
      const textW = colW - padX * 2;

      for (let i = 0; i < filtered.length; i += effCols) {
        const group = filtered.slice(i, i + effCols);
        doc.setFontSize(bodySize);
        const wrappedGroup = group.map((it) => ({
          lead: it.lead,
          lines: this.wrapRichRuns([{ text: it.text, style: "normal", color: SOL.text }], textW, bodySize, {
            balanceRag: true,
          }),
        }));
        const maxLines = Math.max(...wrappedGroup.map((p) => Math.max(1, p.lines.length)));
        const cardH = 10.2 + Math.max(0, maxLines - 1) * lineH + 4.0;
        this.ensure(cardH + rowGap);
        const cy = this.y;

        wrappedGroup.forEach((item, ci) => {
          const cx = MARGIN + ci * (colW + colGap);
          this.fill(SOL.white);
          this.draw(SOL.border);
          doc.setLineWidth(0.24);
          doc.roundedRect(cx, cy, colW, cardH, 1.4, 1.4, "FD");

          // Strakke SOL-goud accentlijn linksboven
          this.fill(SOL.gold);
          doc.rect(cx + padX, cy + 2.4, 10, 0.75, "F");

          this.font("bold", titleSize);
          this.text(SOL.navy);
          doc.text(safe(item.lead), cx + padX, cy + 6.0);

          doc.setFontSize(bodySize);
          this.drawRichLines(item.lines, cx + padX, cy + 10.2, lineH);
        });

        this.y += cardH + (i + effCols < filtered.length ? rowGap : 0);
      }
      this.y += 4.6;
      this.hasContentOnPage = true;
      return;
    }

    // 1-koloms weergave (bijv. staand A4 Maandrapport): luchtige puntkaarten onder elkaar
    const padX = 5.0;
    const bodySize = Math.max(7.9, opts?.lineSize ?? 8.1);
    const titleSize = bodySize + 0.35;
    const lineH = bodySize * 0.495;
    const cardW = this.contentW;
    const textW = cardW - padX * 2;
    filtered.forEach((it, idx) => {
      doc.setFontSize(bodySize);
      const lines = this.wrapRichRuns([{ text: it.text, style: "normal", color: SOL.text }], textW, bodySize, {
        balanceRag: true,
      });
      const lineCount = Math.max(1, lines.length);
      const cardH = 10.2 + Math.max(0, lineCount - 1) * lineH + 4.0;
      this.ensure(cardH + 3.8);
      const cy = this.y;

      this.fill(SOL.white);
      this.draw(SOL.border);
      doc.setLineWidth(0.24);
      doc.roundedRect(MARGIN, cy, cardW, cardH, 1.4, 1.4, "FD");

      this.fill(SOL.gold);
      doc.rect(MARGIN + padX, cy + 2.4, 11, 0.75, "F");
      this.font("bold", titleSize);
      this.text(SOL.navy);
      doc.text(safe(it.lead), MARGIN + padX, cy + 6.0);

      doc.setFontSize(bodySize);
      this.drawRichLines(lines, MARGIN + padX, cy + 10.2, lineH);

      this.y += cardH + (idx < filtered.length - 1 ? 3.8 : 0);
    });
    this.y += 4.6;
    this.hasContentOnPage = true;
  }

  /**
   * 2-koloms strategische inzicht- & advieskaarten met bovenliggende SOL-accentbalk,
   * gepaarde kaarthoogte en een vrijstaande Advies-strook onderin.
   */
  insightCards(cards: InsightCardSpec[], opts?: { gap?: number; bodySize?: number }) {
    const { doc } = this;
    const gap = opts?.gap ?? 7;
    const cardW = (this.contentW - gap) / 2;
    const bodySize = Math.max(7.8, opts?.bodySize ?? 8.0);
    const lineH = bodySize * 0.495;
    const advSize = Math.max(7.6, bodySize - 0.15);
    const advLineH = advSize * 0.49;
    const innerX = 5.0;
    const textW = cardW - innerX * 2;

    for (let i = 0; i < cards.length; i += 2) {
      const pair = cards.slice(i, i + 2);
      const measured = pair.map((c) => {
        doc.setFontSize(bodySize);
        const analysisLines = this.wrapRichRuns(
          [{ text: c.analysis, style: "normal", color: SOL.text }],
          textW,
          bodySize,
          { balanceRag: true },
        );
        doc.setFontSize(advSize);
        const adviceLines = c.advice
          ? this.wrapRichRuns(
              [
                { text: "Advies: ", style: "bold", color: SOL.blue },
                { text: c.advice, style: "normal", color: SOL.text },
              ],
              textW - 4.4,
              advSize,
              { balanceRag: true },
            )
          : [];
        const analysisLastOffset = Math.max(0, analysisLines.length - 1) * lineH;
        const adviceBoxH = adviceLines.length > 0 ? Math.max(0, adviceLines.length - 1) * advLineH + 7.2 : 0;
        return { card: c, analysisLines, adviceLines, analysisLastOffset, adviceBoxH };
      });

      const maxAdvH = Math.max(...measured.map((m) => m.adviceBoxH));
      const cardH = Math.max(
        ...measured.map((m) => 11.4 + m.analysisLastOffset + (maxAdvH > 0 ? 4.8 + maxAdvH + 3.0 : 4.2)),
      );
      this.ensure(cardH + 5);
      const cy = this.y;

      measured.forEach((m, ci) => {
        const cx = MARGIN + ci * (cardW + gap);
        const accent = m.card.accent ?? SOL.blue;

        this.fill(SOL.white);
        this.draw(SOL.border);
        doc.setLineWidth(0.25);
        doc.roundedRect(cx, cy, cardW, cardH, 1.4, 1.4, "FD");

        // Strakke bovenliggende kleurband
        this.fill(accent);
        doc.rect(cx + 0.3, cy + 0.25, cardW - 0.6, 1.35, "F");

        this.font("bold", 8.6);
        this.text(SOL.navy);
        doc.text(safe(m.card.title), cx + innerX, cy + 6.4);

        doc.setFontSize(bodySize);
        this.drawRichLines(m.analysisLines, cx + innerX, cy + 11.4, lineH);

        if (m.adviceLines.length > 0 && maxAdvH > 0) {
          const bandY = cy + cardH - maxAdvH - 2.6;
          const bandW = cardW - innerX * 2;
          this.fill(SOL.panel);
          this.draw(SOL.border);
          doc.setLineWidth(0.18);
          doc.roundedRect(cx + innerX, bandY, bandW, maxAdvH, 1.0, 1.0, "FD");
          doc.setFontSize(advSize);
          this.drawRichLines(m.adviceLines, cx + innerX + 2.2, bandY + 4.4, advLineH);
        }
      });

      this.y += cardH + (i + 2 < cards.length ? 5.2 : 0);
    }
    this.y += 4.8;
    this.hasContentOnPage = true;
  }

  /** Rij met kerncijferkaarten in SOL-architectuurstijl (bovenaccentbalk + gekleurde delta-pil). */
  kpiRow(cards: KpiCard[]) {
    const { doc } = this;
    const gap = 6;
    const n = Math.max(cards.length, 1);
    const boxW = (this.contentW - gap * (n - 1)) / n;
    const boxH = 27.5;
    this.ensure(boxH + 3);
    const big = n > 3 ? 15.5 : 19;
    cards.forEach((k, i) => {
      const x = MARGIN + i * (boxW + gap);
      const y = this.y;
      this.fill(SOL.white);
      this.draw(SOL.border);
      doc.setLineWidth(0.28);
      doc.roundedRect(x, y, boxW, boxH, 1.4, 1.4, "FD");
      // Bovenliggende architectuuraccentbalk
      this.fill(k.accent ?? SOL.blue);
      doc.rect(x + 0.3, y + 0.25, boxW - 0.6, 1.4, "F");

      this.font("bold", 7.1);
      this.text(SOL.blue);
      doc.text(safe(k.label.toUpperCase()), x + 4.8, y + 6.6);
      if (k.corner) {
        this.font("normal", 7.2);
        this.text(SOL.muted);
        doc.text(safe(k.corner), x + boxW - 4.4, y + 6.6, { align: "right" });
      }
      this.font("bold", big);
      this.text(SOL.text);
      doc.text(safe(k.value), x + 4.8, y + 16.5);
      const vw = doc.getTextWidth(safe(k.value));
      if (k.unit) {
        this.font("normal", 7.8);
        this.text(SOL.muted);
        doc.text(safe(k.unit), x + 4.8 + vw + 1.8, y + 16.5);
      }
      this.font("normal", 7.6);
      if (k.footnote) {
        this.text(SOL.muted);
        doc.text(safe(k.footnote), x + 4.8, y + 23.2);
      }
      if (k.delta) {
        const deltaStr = safe(k.delta);
        this.font("bold", 7.4);
        const tw = doc.getTextWidth(deltaStr);
        const isPos = k.deltaValue != null && k.deltaValue >= 0;
        const isNeg = k.deltaValue != null && k.deltaValue < 0;
        const pillW = tw + 3.6;
        const pillX = x + boxW - 4.2 - pillW;
        if (isPos || isNeg) {
          this.fill(isPos ? SOL.posTint : SOL.negTint);
          doc.roundedRect(pillX, y + 19.8, pillW, 4.6, 1.0, 1.0, "F");
        }
        this.text(k.deltaValue == null ? SOL.muted : isPos ? SOL.pos : SOL.neg);
        doc.text(deltaStr, x + boxW - 6.0, y + 23.1, { align: "right" });
      }
    });
    this.y += boxH + 5.8;
    this.hasContentOnPage = true;
  }

  /** Horizontale verdelingsbalk (bijv. Emmen/Tilburg) met duidelijke afstand tot volgende sectie. */
  splitBar(parts: { label: string; value: number; color: RGB }[]) {
    const { doc } = this;
    const total = parts.reduce((s, p) => s + p.value, 0);
    this.ensure(12);
    let x = MARGIN;
    parts.forEach((p) => {
      const w = total > 0 ? (p.value / total) * this.contentW : this.contentW / parts.length;
      this.fill(p.color);
      doc.rect(x, this.y, w, 2.8, "F");
      x += w;
    });
    this.font("normal", 7.6);
    this.text(SOL.muted);
    parts.forEach((p, i) => {
      const label = `${p.label} ${fmtShare(p.value, total)}`;
      if (i === 0) doc.text(safe(label), MARGIN, this.y + 6.4);
      else if (i === parts.length - 1) doc.text(safe(label), this.pageW - MARGIN, this.y + 6.4, { align: "right" });
      else doc.text(safe(label), this.pageW / 2, this.y + 6.4, { align: "center" });
    });
    this.y += 10.2;
    this.hasContentOnPage = true;
  }

  /** Opsomming van bevindingen met ruime regel- en punt-afstand. */
  bullets(items: string[]) {
    const { doc } = this;
    const size = 8.6;
    const lineH = size * 0.5;
    items.filter(Boolean).forEach((f) => {
      doc.setFontSize(size);
      const lines = this.wrapRichRuns([{ text: f, style: "normal", color: SOL.text }], this.contentW - 7, size, {
        balanceRag: true,
      });
      this.ensure(lines.length * lineH + 3.5);
      this.fill(SOL.accent);
      doc.roundedRect(MARGIN + 0.4, this.y - 2.0, 1.4, 1.4, 0.35, 0.35, "F");
      doc.setFontSize(size);
      this.drawRichLines(lines, MARGIN + 4.4, this.y, lineH);
      this.y += lines.length * lineH + 3.2;
    });
    this.y += 3.5;
    this.hasContentOnPage = true;
  }

  /**
   * Redactioneel colofonkader met toelichting, bronnen en definities:
   * duidelijke witruimte tussen elke definitie en hangende inspringing.
   */
  notes(title: string, items: string[]) {
    const { doc } = this;
    if (this.hasContentOnPage) {
      this.y += 3.2;
    }
    const size = 7.7;
    const lineH = 3.8;
    const paraGap = 2.6;
    const padLeft = 7.0;
    const bulletIndent = 3.4;
    const textW = this.contentW - padLeft - bulletIndent - 6.0;

    doc.setFontSize(size);
    const parsed = items
      .map((t) => t?.trim())
      .filter((t): t is string => Boolean(t))
      .map((item) => {
        const colonIdx = item.indexOf(": ");
        const runs: RichRun[] =
          colonIdx > 0 && colonIdx <= 64
            ? [
                { text: item.slice(0, colonIdx + 2), style: "bold", color: SOL.text },
                { text: item.slice(colonIdx + 2), style: "normal", color: SOL.muted },
              ]
            : [{ text: item, style: "normal", color: SOL.muted }];
        return this.wrapRichRuns(runs, textW, size, { balanceRag: true, defaultColor: SOL.muted });
      });

    if (parsed.length === 0) return;

    const totalBlockH = parsed.reduce((sum, lines, idx) => sum + lines.length * lineH + (idx > 0 ? paraGap : 0), 0);
    const h = 10.8 + Math.max(0, totalBlockH - lineH) + 4.4;
    this.ensure(h + 2);

    this.fill(SOL.panel);
    this.draw(SOL.border);
    doc.setLineWidth(0.22);
    doc.roundedRect(MARGIN, this.y, this.contentW, h, 1.4, 1.4, "FD");
    this.fill(SOL.blue);
    doc.rect(MARGIN + 0.3, this.y + 0.25, this.contentW - 0.6, 1.0, "F");

    this.font("bold", 7.5);
    this.text(SOL.navy);
    doc.text(safe(title.toUpperCase()), MARGIN + padLeft, this.y + 6.0);

    let ny = this.y + 11.0;
    doc.setFontSize(size);
    parsed.forEach((lines, idx) => {
      this.fill(SOL.gold);
      doc.rect(MARGIN + padLeft + 0.2, ny - 1.5, 1.25, 1.25, "F");
      this.drawRichLines(lines, MARGIN + padLeft + bulletIndent, ny, lineH);
      ny += lines.length * lineH + (idx < parsed.length - 1 ? paraGap : 0);
    });

    this.y += h + 5.0;
    this.hasContentOnPage = true;
  }

  /** Hoogte die `notes()` nodig heeft. */
  notesHeight(items: string[]) {
    const size = 7.7;
    const lineH = 3.8;
    const paraGap = 2.6;
    const textW = this.contentW - 7.0 - 3.4 - 6.0;
    this.doc.setFontSize(size);
    const valid = items.map((t) => t?.trim()).filter((t): t is string => Boolean(t));
    if (valid.length === 0) return 0;
    const totalBlockH = valid.reduce((sum, item, idx) => {
      const lines = this.wrapRichRuns([{ text: item, style: "normal" }], textW, size, { balanceRag: true });
      return sum + lines.length * lineH + (idx > 0 ? paraGap : 0);
    }, 0);
    return 10.8 + Math.max(0, totalBlockH - lineH) + 4.4;
  }

  /** Basisinstellingen voor autoTable in officiële SOL Group-stijl. */
  tableDefaults(overrides: Partial<UserOptions> = {}): UserOptions {
    return {
      startY: this.y,
      margin: { left: MARGIN, right: MARGIN, top: 21, bottom: FOOTER_SPACE },
      theme: "plain",
      showHead: "everyPage",
      styles: {
        font: "helvetica",
        fontSize: 8.1,
        cellPadding: { top: 2.1, bottom: 2.1, left: 2.4, right: 2.4 },
        textColor: SOL.text,
        lineColor: SOL.border,
        lineWidth: { bottom: 0.16 },
        halign: "right",
        valign: "middle",
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: SOL.blue,
        textColor: SOL.white,
        fontStyle: "bold",
        lineColor: SOL.gold,
        lineWidth: { bottom: 0.65 },
      },
      alternateRowStyles: { fillColor: SOL.zebra },
      ...overrides,
    };
  }

  /** y na de laatst getekende autoTable. */
  afterTable(gap = 5.5) {
    this.y = ((this.doc as any).lastAutoTable?.finalY ?? this.y) + gap;
    this.hasContentOnPage = true;
  }

  /** Gegroepeerde staafgrafiek (vector). */
  barChart(opts: {
    height: number;
    categories: string[];
    series: { label: string; color: RGB; values: number[] }[];
    x?: number;
    width?: number;
    target?: { label: string; values: number[] };
  }) {
    const { doc } = this;
    const legendH = 7;
    const x0 = opts.x ?? MARGIN;
    const w = opts.width ?? this.contentW;
    this.ensure(opts.height + legendH);
    const top = this.y + 2;
    const bottom = top + opts.height - 6;
    const axisW = 14;
    const plotX = x0 + axisW;
    const plotW = w - axisW;
    const plotH = bottom - top;
    let maxV = 0;
    opts.series.forEach((s) => s.values.forEach((v) => (maxV = Math.max(maxV, v || 0))));
    opts.target?.values.forEach((v) => (maxV = Math.max(maxV, v || 0)));
    const yMax = niceMax(maxV * 1.05);

    doc.setLineWidth(0.15);
    this.font("normal", 7);
    for (let t = 0; t <= 4; t++) {
      const v = (yMax / 4) * t;
      const gy = bottom - (v / yMax) * plotH;
      this.draw(t === 0 ? SOL.muted : SOL.border);
      doc.line(plotX, gy, plotX + plotW, gy);
      this.text(SOL.muted);
      doc.text(fmt(v), plotX - 2, gy + 1, { align: "right" });
    }
    const n = Math.max(opts.categories.length, 1);
    const groupW = plotW / n;
    const innerW = groupW * (opts.series.length > 1 ? 0.78 : 0.6);
    const barW = innerW / Math.max(opts.series.length, 1);
    opts.categories.forEach((c, i) => {
      const gx = plotX + i * groupW + (groupW - innerW) / 2;
      opts.series.forEach((s, si) => {
        const v = s.values[i] || 0;
        const h = (v / yMax) * plotH;
        if (h > 0) {
          this.fill(s.color);
          doc.rect(gx + si * barW + 0.15, bottom - h, Math.max(barW - 0.3, 0.3), h, "F");
        }
      });
      if (opts.target && opts.target.values[i] > 0) {
        const ty = bottom - (opts.target.values[i] / yMax) * plotH;
        this.draw(SOL.accent);
        doc.setLineWidth(0.5);
        doc.setLineDashPattern([1.2, 0.8], 0);
        doc.line(plotX + i * groupW + 1, ty, plotX + (i + 1) * groupW - 1, ty);
        doc.setLineDashPattern([], 0);
        doc.setLineWidth(0.15);
      }
      this.font("normal", 7.5);
      this.text(SOL.text);
      doc.text(safe(c), plotX + i * groupW + groupW / 2, bottom + 4, { align: "center" });
    });
    // legenda
    const legend = [...opts.series.map((s) => ({ c: s.color, l: s.label, dash: false }))];
    if (opts.target) legend.push({ c: SOL.accent, l: opts.target.label, dash: true });
    this.font("normal", 7.5);
    const itemWs = legend.map((it) => doc.getTextWidth(safe(it.l)) + 10);
    let lx = x0 + (w - itemWs.reduce((a, b) => a + b, 0)) / 2;
    const ly = bottom + 9.5;
    legend.forEach((it, i) => {
      if (it.dash) {
        this.draw(it.c);
        doc.setLineWidth(0.6);
        doc.setLineDashPattern([1.2, 0.8], 0);
        doc.line(lx, ly - 1, lx + 4, ly - 1);
        doc.setLineDashPattern([], 0);
        doc.setLineWidth(0.15);
      } else {
        this.fill(it.c);
        doc.rect(lx, ly - 2.4, 3, 3, "F");
      }
      this.text(SOL.text);
      doc.text(safe(it.l), lx + 4.5, ly);
      lx += itemWs[i];
    });
    this.y = ly + 7;
    this.hasContentOnPage = true;
  }

  /** Horizontale staafjes-lijst (bijv. top-gastypen of cilindergroottes) op een vaste positie. */
  hBarList(
    x: number,
    y: number,
    w: number,
    items: { label: string; value: number; color?: RGB }[],
    total: number,
    opts?: { rowH?: number; fontSize?: number },
  ) {
    const { doc } = this;
    const max = Math.max(...items.map((i) => i.value), 1);
    const rowH = opts?.rowH ?? 6.4;
    const fontSize = opts?.fontSize ?? 7.8;
    const shareSize = Math.max(6.8, fontSize - 0.6);
    items.forEach((it, i) => {
      const yy = y + i * rowH;
      this.font("normal", fontSize);
      this.text(SOL.text);
      const label = doc.splitTextToSize(safe(it.label), w * 0.62)[0] as string;
      doc.text(label, x, yy);
      this.font("bold", fontSize);
      doc.text(`${fmt(it.value)}`, x + w - 13, yy, { align: "right" });
      this.font("normal", shareSize);
      this.text(SOL.muted);
      doc.text(fmtShare(it.value, total), x + w, yy, { align: "right" });
      this.fill(SOL.panel);
      doc.rect(x, yy + 1.15, w, 1.45, "F");
      this.fill(it.color ?? SOL.blue);
      doc.rect(x, yy + 1.15, (it.value / max) * w, 1.45, "F");
    });
    return y + items.length * rowH;
  }

  /** Voegt kop- en voetteksten toe aan alle pagina's (aangeroepen vóór save/output). */
  finalize() {
    const { doc } = this;
    const pageCount = doc.getNumberOfPages();
    for (let p = 1; p <= pageCount; p++) {
      doc.setPage(p);
      if (p > 1) {
        this.brandBar(2.2);
        let titleX = MARGIN;
        if (this.logo) {
          const lh = 4.9;
          const lw = Math.min(24, lh * this.logo.ratio);
          const actualH = lw / this.logo.ratio;
          doc.addImage(this.logo.data, "PNG", MARGIN, 5.2 + (5.2 - actualH) / 2, lw, actualH, undefined, "FAST");
          titleX = MARGIN + lw + 3.5;
        }
        this.font("bold", 8.8);
        this.text(SOL.navy);
        doc.text(safe(this.opts.runningTitle), titleX, 9.6);
        if (this.opts.runningRight) {
          this.font("normal", 8.4);
          this.text(SOL.muted);
          doc.text(safe(this.opts.runningRight), this.pageW - MARGIN, 9.6, { align: "right" });
        }
        this.draw(SOL.border);
        doc.setLineWidth(0.22);
        doc.line(MARGIN, 12.6, this.pageW - MARGIN, 12.6);
      }
      this.draw(SOL.border);
      doc.setLineWidth(0.22);
      doc.line(MARGIN, this.pageH - 10.2, this.pageW - MARGIN, this.pageH - 10.2);
      this.fill(SOL.gold);
      doc.rect(MARGIN, this.pageH - 10.45, 14, 0.5, "F");
      this.font("normal", this.pageW < 230 ? 7 : 7.5);
      this.text(SOL.muted);
      const isNarrow = this.pageW < 230;
      const leftFooter = isNarrow
        ? "SOL Nederland B.V.  ·  Intern gebruik"
        : "SOL Nederland B.V.  ·  SOL Group - a breath of life  ·  Intern gebruik";
      const midFooter = isNarrow
        ? `${fmtDateTime(this.generatedAt)} via SOL Planner`
        : `Gegenereerd op ${fmtDateTime(this.generatedAt)} via SOL Planner`;
      doc.text(leftFooter, MARGIN, this.pageH - 6);
      doc.text(midFooter, this.pageW / 2, this.pageH - 6, { align: "center" });
      this.font("bold", this.pageW < 230 ? 7 : 7.5);
      this.text(SOL.navy);
      doc.text(`Pagina ${p} van ${pageCount}`, this.pageW - MARGIN, this.pageH - 6, { align: "right" });
    }
  }

  /** Kop- en voetteksten op alle pagina's en opslaan. */
  save(filename: string) {
    this.finalize();
    this.doc.save(filename);
  }

  toArrayBuffer(): ArrayBuffer {
    this.finalize();
    return this.doc.output("arraybuffer");
  }
}

export function niceMax(v: number): number {
  if (v <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(v)));
  const f = v / exp;
  // Alleen schaalstappen die in 4 strakke grid-intervallen te verdelen zijn
  const steps = [1, 1.2, 1.6, 2, 2.4, 2.8, 3.2, 3.6, 4, 4.8, 6, 8, 10];
  const nice = steps.find((s) => f <= s) ?? 10;
  return nice * exp;
}

export const slugify = (s: string) =>
  safe(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
