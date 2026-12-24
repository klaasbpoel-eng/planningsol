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

export const MARGIN = 14;
export const FOOTER_SPACE = 16;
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

/** jsPDF-standaardfonts ondersteunen alleen Latin-1: vervang overige tekens. */
export const safe = (s: unknown) =>
  String(s ?? "")
    .replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080))
    .replace(/[²]/g, "2")
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[•·]/g, "-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/→/g, "->")
    .replace(/…/g, "...")
    .replace(/[^\x20-\xFF\n]/g, "");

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

  /** Nieuwe pagina; y begint onder de lopende kop. */
  addPage() {
    this.doc.addPage();
    this.y = 21;
  }

  /** Zorgt dat er `needed` mm ruimte is, anders nieuwe pagina. */
  ensure(needed: number) {
    if (this.y + needed > this.bottomLimit) this.addPage();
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

    this.y = afterY + 5.5;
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
    this.y = lineY + 7;
  }

  /** Genummerde sectiekop met optionele toelichting rechts. */
  section(title: string, subtitle?: string, minSpaceAfter = 25) {
    this.ensure(minSpaceAfter + 6);
    const { doc } = this;
    this.sectionNo += 1;
    const y = this.y;
    this.fill(SOL.blue);
    doc.rect(MARGIN, y - 3.6, 1.2, 4.6, "F");
    this.font("bold", 11.5);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, MARGIN + 3.5, y);
    if (subtitle) {
      this.font("normal", 8);
      this.text(SOL.muted);
      doc.text(safe(subtitle), this.pageW - MARGIN, y, { align: "right" });
    }
    this.y = y + 5;
  }

  /** Genummerde sectiekop op een vaste positie en breedte (voor 2-koloms indeling). */
  sectionAt(x: number, y: number, w: number, title: string, subtitle?: string) {
    const { doc } = this;
    this.sectionNo += 1;
    this.fill(SOL.blue);
    doc.rect(x, y - 3.4, 1.1, 4.3, "F");
    this.font("bold", 10.5);
    this.text(SOL.navy);
    doc.text(`${this.sectionNo}. ${safe(title)}`, x + 3.2, y);
    if (subtitle) {
      this.font("normal", 7.2);
      this.text(SOL.muted);
      doc.text(safe(subtitle), x + w, y, { align: "right" });
    }
    return y + 4.5;
  }

  /** Gemarkeerd directiekader met linker accentbalk en vette kop. */
  calloutBox(
    title: string,
    body: string,
    opts?: { x?: number; y?: number; width?: number; accent?: RGB; bg?: RGB; bodySize?: number },
  ): number {
    const { doc } = this;
    const x = opts?.x ?? MARGIN;
    const w = opts?.width ?? this.contentW;
    const startY = opts?.y ?? this.y;
    const bodySize = opts?.bodySize ?? 8.2;
    this.font("normal", bodySize);
    const bodyLines = doc.splitTextToSize(safe(body), w - 9) as string[];
    const h = 9 + bodyLines.length * (bodySize * 0.44);
    if (opts?.y === undefined) this.ensure(h + 2);
    const y = opts?.y ?? this.y;
    this.fill(opts?.bg ?? ([239, 246, 252] as RGB));
    this.draw(SOL.border);
    doc.setLineWidth(0.2);
    doc.roundedRect(x, y, w, h, 1.3, 1.3, "FD");
    this.fill(opts?.accent ?? SOL.blue);
    doc.rect(x, y, 1.5, h, "F");
    this.font("bold", 8.2);
    this.text(SOL.navy);
    doc.text(safe(title), x + 5, y + 5);
    this.font("normal", bodySize);
    this.text(SOL.text);
    doc.text(bodyLines, x + 5, y + 9.2);
    if (opts?.y === undefined) this.y = y + h + 4;
    return y + h;
  }

  /** Gestructureerde kernpunten met vetgedrukte kop per punt. */
  titledBullets(items: { lead: string; text: string }[], opts?: { columns?: 1 | 2; lineSize?: number }) {
    const { doc } = this;
    const cols = opts?.columns ?? 1;
    const size = opts?.lineSize ?? 8.1;
    const lineH = size * 0.44;
    const filtered = items.filter((i) => i.text);
    if (cols === 2 && filtered.length >= 2) {
      const gap = 8;
      const colW = (this.contentW - gap) / 2;
      for (let i = 0; i < filtered.length; i += 2) {
        const pair = filtered.slice(i, i + 2);
        const heights = pair.map((it) => {
          this.font("normal", size);
          const allLines = doc.splitTextToSize(safe(`${it.lead}: ${it.text}`), colW - 4.2) as string[];
          return Math.max(1, allLines.length) * lineH + 2.2;
        });
        const rowH = Math.max(...heights);
        this.ensure(rowH + 1);
        pair.forEach((it, ci) => {
          const cx = MARGIN + ci * (colW + gap);
          const cy = this.y;
          this.fill(SOL.accent);
          doc.circle(cx + 1.1, cy - 0.9, 0.7, "F");
          this.font("bold", size);
          this.text(SOL.navy);
          const leadStr = safe(`${it.lead}: `);
          const allLines = doc.splitTextToSize(safe(`${it.lead}: ${it.text}`), colW - 4.2) as string[];
          if (allLines.length === 1) {
            doc.text(leadStr, cx + 3.8, cy);
            const lw = doc.getTextWidth(leadStr);
            this.font("normal", size);
            this.text(SOL.text);
            doc.text(safe(it.text), cx + 3.8 + lw, cy);
          } else {
            doc.text(leadStr, cx + 3.8, cy);
            const lw = doc.getTextWidth(leadStr);
            this.font("normal", size);
            this.text(SOL.text);
            const firstPart = allLines[0].startsWith(leadStr)
              ? allLines[0].slice(leadStr.length)
              : allLines[0];
            doc.text(firstPart, cx + 3.8 + lw, cy);
            if (allLines.length > 1) {
              doc.text(allLines.slice(1), cx + 3.8, cy + lineH);
            }
          }
        });
        this.y += rowH;
      }
      this.y += 2;
      return;
    }
    filtered.forEach((it) => {
      const leadStr = safe(`${it.lead}: `);
      this.font("normal", size);
      const allLines = doc.splitTextToSize(safe(`${it.lead}: ${it.text}`), this.contentW - 6) as string[];
      this.ensure(allLines.length * lineH + 2);
      this.fill(SOL.accent);
      doc.circle(MARGIN + 1.1, this.y - 0.9, 0.7, "F");
      this.font("bold", size);
      this.text(SOL.navy);
      doc.text(leadStr, MARGIN + 4, this.y);
      const lw = doc.getTextWidth(leadStr);
      this.font("normal", size);
      this.text(SOL.text);
      const firstPart = allLines[0].startsWith(leadStr)
        ? allLines[0].slice(leadStr.length)
        : allLines[0];
      doc.text(firstPart, MARGIN + 4 + lw, this.y);
      if (allLines.length > 1) {
        doc.text(allLines.slice(1), MARGIN + 4, this.y + lineH);
      }
      this.y += allLines.length * lineH + 1.8;
    });
    this.y += 2;
  }

  /** Rij met kerncijferkaarten. */
  kpiRow(cards: KpiCard[]) {
    const { doc } = this;
    const gap = 5;
    const n = Math.max(cards.length, 1);
    const boxW = (this.contentW - gap * (n - 1)) / n;
    const boxH = 25;
    this.ensure(boxH + 2);
    const big = n > 3 ? 15 : 19;
    cards.forEach((k, i) => {
      const x = MARGIN + i * (boxW + gap);
      const y = this.y;
      this.fill(SOL.white);
      this.draw(SOL.border);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, y, boxW, boxH, 1.5, 1.5, "FD");
      this.fill(k.accent ?? SOL.blue);
      doc.rect(x, y, 1.6, boxH, "F");

      this.font("bold", 7.5);
      this.text(SOL.muted);
      doc.text(safe(k.label.toUpperCase()), x + 6, y + 6);
      if (k.corner) {
        this.font("normal", 7.5);
        doc.text(safe(k.corner), x + boxW - 4, y + 6, { align: "right" });
      }
      this.font("bold", big);
      this.text(SOL.text);
      doc.text(safe(k.value), x + 6, y + 15.5);
      const vw = doc.getTextWidth(safe(k.value));
      if (k.unit) {
        this.font("normal", 8);
        this.text(SOL.muted);
        doc.text(safe(k.unit), x + 6 + vw + 2, y + 15.5);
      }
      this.font("normal", 8);
      if (k.footnote) {
        this.text(SOL.muted);
        doc.text(safe(k.footnote), x + 6, y + 21.5);
      }
      if (k.delta) {
        this.font("bold", 8);
        this.text(k.deltaValue == null ? SOL.muted : k.deltaValue >= 0 ? SOL.pos : SOL.neg);
        doc.text(safe(k.delta), x + boxW - 4, y + 21.5, { align: "right" });
      }
    });
    this.y += boxH + 5;
  }

  /** Horizontale verdelingsbalk (bijv. Emmen/Tilburg). */
  splitBar(parts: { label: string; value: number; color: RGB }[]) {
    const { doc } = this;
    const total = parts.reduce((s, p) => s + p.value, 0);
    this.ensure(10);
    let x = MARGIN;
    parts.forEach((p) => {
      const w = total > 0 ? (p.value / total) * this.contentW : this.contentW / parts.length;
      this.fill(p.color);
      doc.rect(x, this.y, w, 2.4, "F");
      x += w;
    });
    this.font("normal", 7.5);
    this.text(SOL.muted);
    parts.forEach((p, i) => {
      const label = `${p.label} ${fmtShare(p.value, total)}`;
      if (i === 0) doc.text(safe(label), MARGIN, this.y + 6);
      else if (i === parts.length - 1) doc.text(safe(label), this.pageW - MARGIN, this.y + 6, { align: "right" });
      else doc.text(safe(label), this.pageW / 2, this.y + 6, { align: "center" });
    });
    this.y += 12;
  }

  /** Opsomming van bevindingen met accent-bolletjes. */
  bullets(items: string[]) {
    const { doc } = this;
    this.font("normal", 9);
    items.filter(Boolean).forEach((f) => {
      const lines = doc.splitTextToSize(safe(f), this.contentW - 6) as string[];
      this.ensure(lines.length * 4.2 + 2);
      this.fill(SOL.accent);
      doc.circle(MARGIN + 1.2, this.y - 1.1, 0.7, "F");
      this.text(SOL.text);
      doc.text(lines, MARGIN + 4, this.y);
      this.y += lines.length * 4.2 + 1.2;
    });
    this.y += 3;
  }

  /** Grijs kader met toelichting/definities. */
  notes(title: string, items: string[]) {
    const { doc } = this;
    this.font("normal", 8);
    const lines = items.filter(Boolean).map((t) => doc.splitTextToSize(safe(t), this.contentW - 10) as string[]);
    const h = 9 + lines.reduce((s, l) => s + l.length * 3.6 + 1.2, 0);
    this.ensure(h + 2);
    this.fill(SOL.panel);
    doc.roundedRect(MARGIN, this.y, this.contentW, h, 1.5, 1.5, "F");
    this.font("bold", 8.5);
    this.text(SOL.navy);
    doc.text(safe(title), MARGIN + 5, this.y + 5.5);
    this.font("normal", 8);
    this.text(SOL.muted);
    let ny = this.y + 10;
    lines.forEach((l) => {
      doc.text(l, MARGIN + 5, ny);
      ny += l.length * 3.6 + 1.2;
    });
    this.y += h + 6;
  }

  /** Hoogte die `notes()` nodig heeft. */
  notesHeight(items: string[]) {
    this.font("normal", 8);
    return 9 + items.filter(Boolean).reduce((s, t) => s + (this.doc.splitTextToSize(safe(t), this.contentW - 10) as string[]).length * 3.6 + 1.2, 0);
  }

  /** Basisinstellingen voor autoTable in SOL-stijl. */
  tableDefaults(overrides: Partial<UserOptions> = {}): UserOptions {
    return {
      startY: this.y,
      margin: { left: MARGIN, right: MARGIN, top: 18, bottom: FOOTER_SPACE },
      theme: "plain",
      showHead: "everyPage",
      styles: {
        font: "helvetica",
        fontSize: 8,
        cellPadding: { top: 1.6, bottom: 1.6, left: 2, right: 2 },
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
  afterTable(gap = 6) {
    this.y = ((this.doc as any).lastAutoTable?.finalY ?? this.y) + gap;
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
    this.y = ly + 6;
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
