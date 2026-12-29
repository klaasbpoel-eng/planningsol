import jsPDF from "jspdf";
import type { UserOptions } from "jspdf-autotable";
import logoUrl from "@/assets/site_logo.png";
import whiteLogoUrl from "@/assets/sol_group_white.png";

/**
 * Gedeelde SOL-huisstijl voor alle PDF-rapportages.
 * Eén plek voor kleuren, typografie, titelblok, kerncijferkaarten,
 * sectiekoppen, tabellen, grafieken en kop-/voetteksten.
 */

export type RGB = [number, number, number];

export const SOL = {
  blue: [0, 75, 134] as RGB,
  navy: [0, 40, 74] as RGB,
  accent: [240, 110, 60] as RGB,
  lightBlue: [98, 181, 229] as RGB,
  blueTint: [160, 186, 210] as RGB,
  lightBlueTint: [196, 222, 241] as RGB,
  text: [30, 41, 59] as RGB,
  muted: [100, 116, 139] as RGB,
  border: [226, 232, 240] as RGB,
  zebra: [248, 250, 252] as RGB,
  panel: [241, 245, 249] as RGB,
  totalRow: [232, 240, 248] as RGB,
  pos: [21, 128, 61] as RGB,
  neg: [185, 28, 28] as RGB,
  white: [255, 255, 255] as RGB,
};

/** Kleurenreeks voor grafieken (blauwtinten + accent), zakelijk en goed te onderscheiden. */
export const SOL_SERIES: RGB[] = [
  [0, 75, 134], [86, 160, 214], [0, 40, 74], [240, 110, 60],
  [120, 144, 168], [160, 196, 226], [52, 110, 160], [200, 160, 120],
];

export const MARGIN = 15;
export const FOOTER_SPACE = 17;
export const MONTHS_FULL = [
  "januari", "februari", "maart", "april", "mei", "juni",
  "juli", "augustus", "september", "oktober", "november", "december",
];
export const MONTHS_SHORT = ["Jan", "Feb", "Mrt", "Apr", "Mei", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"];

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

async function loadPngAsset(url: string | undefined): Promise<{ data: string; ratio: number } | null> {
  if (!url || typeof Image === "undefined") return null;
  try {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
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

export async function loadSolLogo(): Promise<{ data: string; ratio: number } | null> {
  return loadPngAsset(logoUrl);
}

export async function loadSolWhiteLogo(): Promise<{ data: string; ratio: number } | null> {
  return loadPngAsset(whiteLogoUrl);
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

  private brandBar(h: number) {
    this.fill(SOL.blue);
    this.doc.rect(0, 0, this.pageW, h, "F");
    this.fill(SOL.lightBlue);
    this.doc.rect(this.pageW * 0.62, 0, this.pageW * 0.22, h, "F");
    this.fill(SOL.accent);
    this.doc.rect(this.pageW * 0.84, 0, this.pageW * 0.16, h, "F");
  }

  /** Huisstijlbanner voor directierapportage (gebaseerd op SOL PowerPoint-template). */
  corporateBanner(title: string, subtitle: string, meta: [string, string][] = []) {
    const { doc } = this;
    const bannerH = 24;
    this.fill(SOL.blue);
    doc.rect(0, 0, this.pageW, bannerH, "F");
    this.fill(SOL.navy);
    doc.rect(0, 0, 5.5, bannerH, "F");
    this.fill(SOL.lightBlue);
    doc.rect(0, bannerH, this.pageW * 0.84, 1.4, "F");
    this.fill(SOL.accent);
    doc.rect(this.pageW * 0.84, bannerH, this.pageW * 0.16, 1.4, "F");

    let textX = MARGIN;
    if (this.logo) {
      const imgH = 12;
      const imgW = imgH * this.logo.ratio;
      const padX = 2.6;
      const padY = 2;
      this.fill(SOL.white);
      doc.roundedRect(MARGIN, 4, imgW + padX * 2, imgH + padY * 2, 1.6, 1.6, "F");
      doc.addImage(this.logo.data, "PNG", MARGIN + padX, 4 + padY, imgW, imgH);
      textX = MARGIN + imgW + padX * 2 + 7;
    }

    let rightReserve = MARGIN;
    if (this.whiteLogo) {
      const wh = 10.5;
      const ww = wh * this.whiteLogo.ratio;
      doc.addImage(this.whiteLogo.data, "PNG", this.pageW - MARGIN - ww, 6.8, ww, wh);
      rightReserve = MARGIN + ww + 8;
    }

    const maxTitleW = Math.max(80, this.pageW - rightReserve - textX);
    this.font("bold", 16.5);
    let size = 16.5;
    while (size > 11.5 && doc.getTextWidth(safe(title)) > maxTitleW) {
      size -= 0.5;
      doc.setFontSize(size);
    }
    this.text(SOL.white);
    doc.text(safe(title), textX, 11.5);
    this.font("normal", 9);
    this.text([214, 234, 248]);
    const subLines = doc.splitTextToSize(safe(subtitle), maxTitleW) as string[];
    doc.text(subLines.slice(0, 2), textX, 17);

    let afterY = bannerH + 1.4;
    if (meta.length > 0) {
      const stripY = afterY + 3.2;
      const stripH = 8.5;
      this.fill(SOL.panel);
      this.draw(SOL.border);
      doc.setLineWidth(0.25);
      doc.roundedRect(MARGIN, stripY, this.contentW, stripH, 1.2, 1.2, "FD");
      const slotW = this.contentW / meta.length;
      meta.forEach(([k, v], i) => {
        const sx = MARGIN + i * slotW + 3.5;
        this.font("normal", 7.4);
        this.text(SOL.muted);
        doc.text(safe(`${k}: `), sx, stripY + 5.5);
        const kw = doc.getTextWidth(safe(`${k}: `));
        this.font("bold", 7.6);
        this.text(SOL.navy);
        const maxValW = Math.max(15, slotW - kw - 6);
        const clipped = doc.splitTextToSize(safe(v), maxValW)[0] as string;
        doc.text(clipped, sx + kw, stripY + 5.5);
        if (i > 0) {
          this.draw(SOL.border);
          doc.line(MARGIN + i * slotW, stripY + 1.8, MARGIN + i * slotW, stripY + stripH - 1.8);
        }
      });
      afterY = stripY + stripH;
    }

    this.y = afterY + 8.5;
    this.hasContentOnPage = false;
  }

  /** Titelblok op pagina 1. */
  titleBlock(title: string, subtitle: string, meta: [string, string][] = []) {
    const { doc } = this;
    this.brandBar(3);
    let titleX = MARGIN;
    if (this.logo) {
      const h = 13;
      const w = h * this.logo.ratio;
      doc.addImage(this.logo.data, "PNG", MARGIN, 8, w, h);
      titleX = MARGIN + w + 6;
      this.draw(SOL.border);
      doc.setLineWidth(0.3);
      doc.line(titleX - 3, 8.5, titleX - 3, 20.5);
    }
    const metaW = meta.length ? 62 : 0;
    const maxTitleW = this.pageW - MARGIN - metaW - titleX - 4;
    this.font("bold", 17);
    let size = 17;
    while (size > 12 && doc.getTextWidth(safe(title)) > maxTitleW) {
      size -= 0.5;
      doc.setFontSize(size);
    }
    this.text(SOL.navy);
    doc.text(safe(title), titleX, 14);
    this.font("normal", 9);
    this.text(SOL.muted);
    const sub = doc.splitTextToSize(safe(subtitle), maxTitleW) as string[];
    doc.text(sub.slice(0, 2), titleX, 19.5);

    this.font("bold", 8);
    const valW = Math.max(0, ...meta.map(([, v]) => doc.getTextWidth(safe(v))));
    const labelX = this.pageW - MARGIN - Math.max(valW, 20) - 4;
    meta.forEach(([k, v], i) => {
      const yy = 10 + i * 4.2;
      this.font("normal", 8);
      this.text(SOL.muted);
      doc.text(safe(k), labelX, yy, { align: "right" });
      this.font("bold", 8);
      this.text(SOL.text);
      doc.text(safe(v), this.pageW - MARGIN, yy, { align: "right" });
    });
    const lineY = Math.max(25, 19.5 + (sub.length > 1 ? 4 : 0) + 4);
    this.draw(SOL.border);
    doc.setLineWidth(0.3);
    doc.line(MARGIN, lineY, this.pageW - MARGIN, lineY);
    this.y = lineY + 8.5;
    this.hasContentOnPage = false;
  }

  /** Genummerde sectiekop met royale witruimte erboven en eronder. */
  section(title: string, subtitle?: string, minSpaceAfter = 26) {
    if (this.hasContentOnPage) {
      this.y += 4.8;
    }
    this.ensure(minSpaceAfter + 9);
    const { doc } = this;
    this.sectionNo += 1;
    const y = this.y;
    this.fill(SOL.blue);
    doc.roundedRect(MARGIN, y - 3.8, 1.4, 4.9, 0.55, 0.55, "F");
    this.font("bold", 11.2);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, MARGIN + 4.0, y);
    if (subtitle) {
      this.font("normal", 8.0);
      this.text(SOL.muted);
      doc.text(safe(subtitle), this.pageW - MARGIN, y, { align: "right" });
    }
    this.draw(SOL.border);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, y + 2.2, this.pageW - MARGIN, y + 2.2);
    this.y = y + 7.6;
    this.hasContentOnPage = true;
  }

  /** Genummerde sectiekop op een vaste positie en breedte (voor 2-koloms indeling). */
  sectionAt(x: number, y: number, w: number, title: string, subtitle?: string) {
    const { doc } = this;
    this.sectionNo += 1;
    this.hasContentOnPage = true;
    this.fill(SOL.blue);
    doc.roundedRect(x, y - 3.5, 1.3, 4.5, 0.5, 0.5, "F");
    this.font("bold", 10.5);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, x + 3.6, y);
    if (subtitle) {
      this.font("normal", 7.5);
      this.text(SOL.muted);
      doc.text(safe(subtitle), x + w, y, { align: "right" });
    }
    this.draw(SOL.border);
    doc.setLineWidth(0.2);
    doc.line(x, y + 2.0, x + w, y + 2.0);
    return y + 6.8;
  }

  /**
   * Luchtig redactioneel directiekader met ruime binnenmarge, gebalanceerde alinea's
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
    const bodySize = opts?.bodySize ?? 8.5;
    const lineH = bodySize * 0.5;
    const paragraphs = (Array.isArray(body) ? body : [body]).map((p) => p.trim()).filter(Boolean);
    const isMulti = paragraphs.length > 1;
    const padLeft = 7.2;
    const padRight = 6.2;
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
    const naturalH = 11.0 + lastBaselineOffset + 4.6;
    const h = Math.max(naturalH, opts?.minHeight ?? 0);

    if (opts?.y === undefined) this.ensure(h + 4);
    const y = opts?.y ?? this.y;
    const accent = opts?.accent ?? SOL.blue;

    this.fill(opts?.bg ?? ([242, 247, 252] as RGB));
    this.draw(SOL.border);
    doc.setLineWidth(0.24);
    doc.roundedRect(x, y, w, h, 1.6, 1.6, "FD");

    // Binnenliggende afgeronde accentbalk
    this.fill(accent);
    doc.roundedRect(x + 2.0, y + 2.4, 1.35, Math.max(2, h - 4.8), 0.6, 0.6, "F");

    // Kicker-titel met lucht tot de eerste tekstregel
    this.font("bold", 7.6);
    this.text(accent === SOL.accent ? ([184, 68, 30] as RGB) : SOL.blue);
    doc.text(safe(title.toUpperCase()), x + padLeft, y + 5.8);

    let cy = y + 11.0;
    doc.setFontSize(bodySize);
    parsedParas.forEach((lines, idx) => {
      if (isMulti) {
        this.fill(accent);
        doc.roundedRect(x + padLeft, cy - 2.0, 1.35, 1.35, 0.3, 0.3, "F");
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
   * elk punt krijgt een eigen rustig kader met de kopregel bovenaan, duidelijke
   * witruimte tot de toelichting en ruime tussenmarges (horizontaal én verticaal).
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
        const cardH = 9.3 + Math.max(0, maxLines - 1) * lineH + 4.0;
        this.ensure(cardH + rowGap);
        const cy = this.y;

        wrappedGroup.forEach((item, ci) => {
          const cx = MARGIN + ci * (colW + colGap);
          this.fill([249, 251, 253]);
          this.draw([224, 232, 242]);
          doc.setLineWidth(0.22);
          doc.roundedRect(cx, cy, colW, cardH, 1.5, 1.5, "FD");

          // Accent-blokje + vetgedrukte kopregel op eigen regel
          this.fill(SOL.accent);
          doc.roundedRect(cx + padX, cy + 3.3, 1.45, 1.45, 0.35, 0.35, "F");
          this.font("bold", titleSize);
          this.text(SOL.navy);
          doc.text(safe(item.lead), cx + padX + 2.85, cy + 4.7);

          // Toelichting met duidelijke witruimte onder de kopregel
          doc.setFontSize(bodySize);
          this.drawRichLines(item.lines, cx + padX, cy + 9.3, lineH);
        });

        this.y += cardH + (i + effCols < filtered.length ? rowGap : 0);
      }
      this.y += 4.6;
      this.hasContentOnPage = true;
      return;
    }

    // 1-koloms weergave (bijv. staand A4 Maandrapport): luchtige puntkaarten onder elkaar
    const padX = 4.8;
    const bodySize = Math.max(7.9, opts?.lineSize ?? 8.1);
    const titleSize = bodySize + 0.35;
    const lineH = bodySize * 0.495;
    const cardW = this.contentW;
    const textW = cardW - padX * 2 - 3.2;
    filtered.forEach((it, idx) => {
      doc.setFontSize(bodySize);
      const lines = this.wrapRichRuns([{ text: it.text, style: "normal", color: SOL.text }], textW, bodySize, {
        balanceRag: true,
      });
      const lineCount = Math.max(1, lines.length);
      const cardH = 9.3 + Math.max(0, lineCount - 1) * lineH + 4.0;
      this.ensure(cardH + 3.8);
      const cy = this.y;

      this.fill([249, 251, 253]);
      this.draw([224, 232, 242]);
      doc.setLineWidth(0.22);
      doc.roundedRect(MARGIN, cy, cardW, cardH, 1.5, 1.5, "FD");

      this.fill(SOL.accent);
      doc.roundedRect(MARGIN + padX, cy + 3.3, 1.5, 1.5, 0.35, 0.35, "F");
      this.font("bold", titleSize);
      this.text(SOL.navy);
      doc.text(safe(it.lead), MARGIN + padX + 3.2, cy + 4.7);

      doc.setFontSize(bodySize);
      this.drawRichLines(lines, MARGIN + padX + 3.2, cy + 9.3, lineH);

      this.y += cardH + (idx < filtered.length - 1 ? 3.8 : 0);
    });
    this.y += 4.6;
    this.hasContentOnPage = true;
  }

  /**
   * 2-koloms strategische inzicht- & advieskaarten met royale binnenruimte,
   * gepaarde kaarthoogte en een duidelijk vrijstaande Advies-strook onderin.
   */
  insightCards(cards: InsightCardSpec[], opts?: { gap?: number; bodySize?: number }) {
    const { doc } = this;
    const gap = opts?.gap ?? 7;
    const cardW = (this.contentW - gap) / 2;
    const bodySize = Math.max(7.8, opts?.bodySize ?? 8.0);
    const lineH = bodySize * 0.495;
    const advSize = Math.max(7.6, bodySize - 0.15);
    const advLineH = advSize * 0.49;
    const innerX = 6.6;
    const textW = cardW - innerX - 5.4;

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
                { text: "Advies: ", style: "bold", color: SOL.navy },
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
        ...measured.map((m) => 11.0 + m.analysisLastOffset + (maxAdvH > 0 ? 4.8 + maxAdvH + 3.0 : 4.2)),
      );
      this.ensure(cardH + 5);
      const cy = this.y;

      measured.forEach((m, ci) => {
        const cx = MARGIN + ci * (cardW + gap);
        const accent = m.card.accent ?? SOL.blue;

        this.fill(SOL.white);
        this.draw(SOL.border);
        doc.setLineWidth(0.25);
        doc.roundedRect(cx, cy, cardW, cardH, 1.6, 1.6, "FD");

        this.fill(accent);
        doc.roundedRect(cx + 2.0, cy + 2.4, 1.4, Math.max(2, cardH - 4.8), 0.6, 0.6, "F");

        this.font("bold", 8.6);
        this.text(SOL.navy);
        doc.text(safe(m.card.title), cx + innerX, cy + 6.1);

        doc.setFontSize(bodySize);
        this.drawRichLines(m.analysisLines, cx + innerX, cy + 11.0, lineH);

        if (m.adviceLines.length > 0 && maxAdvH > 0) {
          const bandY = cy + cardH - maxAdvH - 2.6;
          const bandW = cardW - innerX - 3.6;
          this.fill([242, 247, 252]);
          doc.roundedRect(cx + innerX - 0.6, bandY, bandW + 0.6, maxAdvH, 1.2, 1.2, "F");
          doc.setFontSize(advSize);
          this.drawRichLines(m.adviceLines, cx + innerX + 1.8, bandY + 4.4, advLineH);
        }
      });

      this.y += cardH + (i + 2 < cards.length ? 5.2 : 0);
    }
    this.y += 4.8;
    this.hasContentOnPage = true;
  }

  /** Rij met kerncijferkaarten met royale binnenmarge. */
  kpiRow(cards: KpiCard[]) {
    const { doc } = this;
    const gap = 6;
    const n = Math.max(cards.length, 1);
    const boxW = (this.contentW - gap * (n - 1)) / n;
    const boxH = 26.5;
    this.ensure(boxH + 3);
    const big = n > 3 ? 15.5 : 19;
    cards.forEach((k, i) => {
      const x = MARGIN + i * (boxW + gap);
      const y = this.y;
      this.fill(SOL.white);
      this.draw(SOL.border);
      doc.setLineWidth(0.28);
      doc.roundedRect(x, y, boxW, boxH, 1.6, 1.6, "FD");
      this.fill(k.accent ?? SOL.blue);
      doc.roundedRect(x + 1.9, y + 2.3, 1.4, boxH - 4.6, 0.65, 0.65, "F");

      this.font("bold", 7.4);
      this.text(SOL.muted);
      doc.text(safe(k.label.toUpperCase()), x + 6.6, y + 6.3);
      if (k.corner) {
        this.font("normal", 7.4);
        doc.text(safe(k.corner), x + boxW - 4.8, y + 6.3, { align: "right" });
      }
      this.font("bold", big);
      this.text(SOL.text);
      doc.text(safe(k.value), x + 6.6, y + 16.2);
      const vw = doc.getTextWidth(safe(k.value));
      if (k.unit) {
        this.font("normal", 8.0);
        this.text(SOL.muted);
        doc.text(safe(k.unit), x + 6.6 + vw + 2.0, y + 16.2);
      }
      this.font("normal", 7.9);
      if (k.footnote) {
        this.text(SOL.muted);
        doc.text(safe(k.footnote), x + 6.6, y + 22.6);
      }
      if (k.delta) {
        this.font("bold", 7.9);
        this.text(k.deltaValue == null ? SOL.muted : k.deltaValue >= 0 ? SOL.pos : SOL.neg);
        doc.text(safe(k.delta), x + boxW - 4.8, y + 22.6, { align: "right" });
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
    doc.roundedRect(MARGIN, this.y, this.contentW, h, 1.6, 1.6, "FD");
    this.fill(SOL.blueTint);
    doc.roundedRect(MARGIN + 2.0, this.y + 2.4, 1.25, Math.max(2, h - 4.8), 0.55, 0.55, "F");

    this.font("bold", 7.6);
    this.text(SOL.navy);
    doc.text(safe(title.toUpperCase()), MARGIN + padLeft, this.y + 5.8);

    let ny = this.y + 10.8;
    doc.setFontSize(size);
    parsed.forEach((lines, idx) => {
      this.fill(SOL.blueTint);
      doc.circle(MARGIN + padLeft + 0.8, ny - 1.0, 0.65, "F");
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

  /** Basisinstellingen voor autoTable in SOL-stijl. */
  tableDefaults(overrides: Partial<UserOptions> = {}): UserOptions {
    return {
      startY: this.y,
      margin: { left: MARGIN, right: MARGIN, top: 21, bottom: FOOTER_SPACE },
      theme: "plain",
      showHead: "everyPage",
      styles: {
        font: "helvetica",
        fontSize: 8.1,
        cellPadding: { top: 2.0, bottom: 2.0, left: 2.4, right: 2.4 },
        textColor: SOL.text,
        halign: "right",
        valign: "middle",
        overflow: "linebreak",
      },
      headStyles: { fillColor: SOL.blue, textColor: SOL.white, fontStyle: "bold" },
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

  /** Horizontale staafjes-lijst (bijv. top-gastypen) op een vaste positie. */
  hBarList(x: number, y: number, w: number, items: { label: string; value: number; color?: RGB }[], total: number) {
    const { doc } = this;
    const max = Math.max(...items.map((i) => i.value), 1);
    const rowH = 6.4;
    items.forEach((it, i) => {
      const yy = y + i * rowH;
      this.font("normal", 7.8);
      this.text(SOL.text);
      const label = doc.splitTextToSize(safe(it.label), w * 0.62)[0] as string;
      doc.text(label, x, yy);
      this.font("bold", 7.8);
      doc.text(`${fmt(it.value)}`, x + w - 13, yy, { align: "right" });
      this.font("normal", 7.2);
      this.text(SOL.muted);
      doc.text(fmtShare(it.value, total), x + w, yy, { align: "right" });
      this.fill(SOL.panel);
      doc.rect(x, yy + 1.2, w, 1.5, "F");
      this.fill(it.color ?? SOL.blue);
      doc.rect(x, yy + 1.2, (it.value / max) * w, 1.5, "F");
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
          const lh = 5.4;
          const lw = lh * this.logo.ratio;
          doc.addImage(this.logo.data, "PNG", MARGIN, 5.2, lw, lh);
          titleX = MARGIN + lw + 3;
        }
        this.font("bold", 9);
        this.text(SOL.blue);
        doc.text(safe(this.opts.runningTitle), titleX, 9.6);
        if (this.opts.runningRight) {
          this.font("normal", 9);
          this.text(SOL.muted);
          doc.text(safe(this.opts.runningRight), this.pageW - MARGIN, 9.6, { align: "right" });
        }
        this.draw(SOL.border);
        doc.setLineWidth(0.2);
        doc.line(MARGIN, 12.5, this.pageW - MARGIN, 12.5);
      }
      this.draw(SOL.border);
      doc.setLineWidth(0.2);
      doc.line(MARGIN, this.pageH - 10, this.pageW - MARGIN, this.pageH - 10);
      this.font("normal", this.pageW < 230 ? 7 : 7.5);
      this.text(SOL.muted);
      const isNarrow = this.pageW < 230;
      const leftFooter = isNarrow
        ? "SOL Nederland B.V.  |  Intern gebruik"
        : "SOL Nederland B.V.  |  SOL Group - a breath of life  |  Intern gebruik";
      const midFooter = isNarrow
        ? `${fmtDateTime(this.generatedAt)} via SOL Planner`
        : `Gegenereerd op ${fmtDateTime(this.generatedAt)} via SOL Planner`;
      doc.text(leftFooter, MARGIN, this.pageH - 6);
      doc.text(midFooter, this.pageW / 2, this.pageH - 6, { align: "center" });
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
