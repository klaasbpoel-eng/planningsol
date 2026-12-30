import jsPDF from "jspdf";
import { PDFDocument } from "pdf-lib";
import {
  downloadChecklistAttachmentBytes,
  type EquipmentChecklistAttachment,
} from "@/lib/equipmentChecklistAttachments";
import {
  BUNDLE_CHECKS,
  BUNDLE_FOOTNOTES,
  CHECKLIST_DOC_CODE,
  CHECKLIST_DOC_REVISION_DATE,
  CHECKLIST_DOC_TITLE,
  CYLINDER_CHECKS,
  CYLINDER_CONDITION_OPTIONS,
  CYLINDER_FOOTNOTES,
  PRODUCT_CATEGORY_OPTIONS,
  VALVE_CAP_OPTIONS,
  VALVE_CHECKS,
  VALVE_CONDITION_OPTIONS,
  VALVE_FOOTNOTES,
  VALVE_OPERATION_OPTIONS,
  VALVE_TYPE_OPTIONS,
  createEmptyChecklist,
  type CheckDefinition,
  type EquipmentChecklist,
  type FindingValue,
} from "@/lib/equipmentChecklist";
import { SOL, loadSolLogo, safe, slugify } from "./solPdfTheme";

const M = 14; // marge mm
const W = 210 - M * 2; // 182 mm inhoudsbreedte
const BLACK: [number, number, number] = SOL.text;
const MUTED: [number, number, number] = SOL.muted;
const STROKE: [number, number, number] = [148, 163, 184];
const HEADER_BG: [number, number, number] = [232, 239, 248];
const SUBHEADER_BG: [number, number, number] = [245, 248, 252];
const NON_CONFORM: [number, number, number] = SOL.neg;
const CONFORM: [number, number, number] = SOL.pos;

function fmtDateNl(iso: string): string {
  if (!iso) return "";
  const m = iso.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

function drawCheckbox(
  doc: jsPDF,
  x: number,
  y: number,
  checked: boolean,
  label: string,
  opts?: { size?: number; fontSize?: number; color?: [number, number, number]; italic?: boolean },
): number {
  const size = opts?.size ?? 3.1;
  const fontSize = opts?.fontSize ?? 7.8;
  doc.setDrawColor(STROKE[0], STROKE[1], STROKE[2]);
  doc.setLineWidth(0.25);
  doc.rect(x, y - size + 0.5, size, size);
  if (checked) {
    const markColor = opts?.color ?? SOL.navy;
    doc.setDrawColor(markColor[0], markColor[1], markColor[2]);
    doc.setLineWidth(0.5);
    doc.line(x + 0.55, y - size + 1.05, x + size - 0.55, y - 0.05);
    doc.line(x + size - 0.55, y - size + 1.05, x + 0.55, y - 0.05);
    doc.setDrawColor(STROKE[0], STROKE[1], STROKE[2]);
    doc.setLineWidth(0.25);
  }
  doc.setFont("helvetica", opts?.italic ? "italic" : "normal");
  doc.setFontSize(fontSize);
  doc.setTextColor(opts?.color?.[0] ?? BLACK[0], opts?.color?.[1] ?? BLACK[1], opts?.color?.[2] ?? BLACK[2]);
  const textX = x + size + 1.4;
  doc.text(safe(label), textX, y);
  doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
  return textX + doc.getTextWidth(safe(label));
}

function drawSectionTable(
  doc: jsPDF,
  startY: number,
  title: string,
  serial: string,
  checks: CheckDefinition[],
  values: Record<string, FindingValue>,
  remarks: string,
  footnotes: readonly string[],
  opts?: {
    customSubHeaderLeft?: string;
    rowInlineOptions?: Record<string, { options: readonly { value: string; label: string }[]; selected: string[] }>;
  },
): number {
  const colSplit = M + 80; // scheiding tussen Controlepunten & Bevindingen
  const groupW = 29;
  const xLabel = M + groupW;
  const xConform = colSplit + 2;
  const xNietConform = colSplit + 29;
  const xNvt = colSplit + 58;
  let y = startY;

  // Titelbalk + Serienummer (SOL Corporate Navy accent)
  doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
  doc.setDrawColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
  doc.setLineWidth(0.32);
  doc.rect(M, y, W, 5.8, "FD");
  doc.setFillColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
  doc.rect(M, y, 2.2, 5.8, "F");
  doc.setDrawColor(STROKE[0], STROKE[1], STROKE[2]);
  doc.line(colSplit, y, colSplit, y + 5.8);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(SOL.navy[0], SOL.navy[1], SOL.navy[2]);
  doc.text(safe(title), M + 4.0, y + 4.0);
  doc.setFont("helvetica", "bolditalic");
  doc.text("Serienummer:", colSplit + 2, y + 4.0);
  if (serial) {
    doc.setFont("helvetica", "normal");
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    doc.text(safe(serial), colSplit + 26, y + 4.0);
  }
  doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
  y += 5.8;

  // Subheader
  doc.setFillColor(SUBHEADER_BG[0], SUBHEADER_BG[1], SUBHEADER_BG[2]);
  doc.setDrawColor(STROKE[0], STROKE[1], STROKE[2]);
  doc.setLineWidth(0.25);
  doc.rect(M, y, W, 4.9, "FD");
  doc.line(colSplit, y, colSplit, y + 4.9);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(SOL.navy[0], SOL.navy[1], SOL.navy[2]);
  doc.text(safe(opts?.customSubHeaderLeft ?? "Controlepunten:"), M + 2, y + 3.4);
  doc.text("Bevindingen", colSplit + 2, y + 3.4);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text("(aankruisen):", colSplit + 20.5, y + 3.4);
  doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
  y += 4.9;

  // Controle-rijen
  const rowH = 4.8;
  const bodyTop = y;
  const bodyH = checks.length * rowH;
  doc.rect(M, bodyTop, W, bodyH);
  doc.line(colSplit, bodyTop, colSplit, bodyTop + bodyH);

  let prevGroup = "";
  checks.forEach((chk, idx) => {
    const ry = y + 3.4;
    const isNewGroup = chk.group !== prevGroup;
    if (isNewGroup) {
      if (idx > 0) {
        doc.setDrawColor(180, 180, 180);
        doc.line(M, y, colSplit, y);
        doc.setDrawColor(40, 40, 40);
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.6);
      doc.text(safe(chk.group), M + 2, ry);
      prevGroup = chk.group;
    }

    const inlineOpts = opts?.rowInlineOptions?.[chk.key];
    if (inlineOpts) {
      let ix = xLabel;
      for (const opt of inlineOpts.options) {
        ix = drawCheckbox(doc, ix, ry, inlineOpts.selected.includes(opt.value), opt.label, {
          size: 2.9,
          fontSize: 7.4,
        }) + 2.8;
      }
    } else {
      doc.setFont("helvetica", chk.italic ? "italic" : "normal");
      doc.setFontSize(7.5);
      doc.text(safe(chk.label), xLabel, ry);
    }

    const val = values?.[chk.key] ?? null;
    drawCheckbox(doc, xConform, ry, val === "conform", "Conform", {
      size: 2.9,
      fontSize: 7.4,
      color: val === "conform" ? CONFORM : undefined,
    });
    drawCheckbox(doc, xNietConform, ry, val === "niet_conform", "Niet conform", {
      size: 2.9,
      fontSize: 7.4,
      color: val === "niet_conform" ? NON_CONFORM : undefined,
    });
    if (chk.allowNvt) {
      drawCheckbox(doc, xNvt, ry, val === "nvt", chk.nvtLabel ?? "N.v.t.", {
        size: 2.9,
        fontSize: 7.4,
      });
    }

    y += rowH;
  });

  // Opmerkingen + voetnoten
  const remarkLines: string[] = [];
  if (remarks.trim()) {
    remarkLines.push(...(doc.splitTextToSize(safe(remarks.trim()), W - groupW - 4) as string[]));
  }
  const footLines = footnotes.flatMap((fn) => doc.splitTextToSize(safe(fn), W - groupW - 4) as string[]);
  const totalLines = Math.max(2, remarkLines.length + footLines.length);
  const remarksH = Math.max(7.6, totalLines * 3.1 + 2.0);

  doc.setDrawColor(40, 40, 40);
  doc.rect(M, y, W, remarksH);
  doc.line(xLabel - 1, y, xLabel - 1, y + remarksH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.text("Opmerkingen:", M + 2, y + 3.4);

  let ty = y + 3.3;
  if (remarkLines.length > 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.1);
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
    for (const line of remarkLines) {
      doc.text(line, xLabel + 1, ty);
      ty += 3.0;
    }
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.4);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  for (const line of footLines) {
    doc.text(line, xLabel + 1, ty);
    ty += 2.9;
  }
  doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);

  return y + remarksH;
}

/**
 * Genereert de officiële 1-pagina A4 PDF voor RE.SOL.053.97.9
 * (zowel ingevuld met handtekeningen als leeg om op papier te printen).
 */
export async function buildEquipmentChecklistPdf(
  item: EquipmentChecklist,
  opts?: { blank?: boolean },
): Promise<jsPDF> {
  const data = opts?.blank ? createEmptyChecklist(item.location, "") : item;
  if (opts?.blank) {
    data.received_date = "";
    data.owner = "";
    data.inspector_date = "";
  }

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const logo = await loadSolLogo();

  // SOL Group 3-kleurige kroonbalk bovenin het gecontroleerde formulier
  doc.setFillColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
  doc.rect(0, 0, 210 * 0.68, 2.0, "F");
  doc.setFillColor(SOL.sky[0], SOL.sky[1], SOL.sky[2]);
  doc.rect(210 * 0.68, 0, 210 * 0.18, 2.0, "F");
  doc.setFillColor(SOL.gold[0], SOL.gold[1], SOL.gold[2]);
  doc.rect(210 * 0.86, 0, 210 * 0.14, 2.0, "F");

  // ── 1. Officiële kopbalk (RE.SOL.053.97.9 | 1/1 | SOL logo) ──────────────
  let y = 8.5;
  const headerH = 14.0;
  const logoBoxW = 40;
  const codeBoxW = 34;
  const mainBoxW = W - logoBoxW - codeBoxW;

  doc.setFillColor(SOL.panel[0], SOL.panel[1], SOL.panel[2]);
  doc.rect(M, y, mainBoxW + codeBoxW, headerH / 2, "F");
  doc.setDrawColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
  doc.setLineWidth(0.35);
  doc.rect(M, y, W, headerH);
  doc.line(M + mainBoxW, y, M + mainBoxW, y + headerH);
  doc.line(M + mainBoxW + codeBoxW, y, M + mainBoxW + codeBoxW, y + headerH);
  doc.line(M, y + headerH / 2, M + mainBoxW + codeBoxW, y + headerH / 2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
  doc.text("RAPPORT", M + mainBoxW / 2, y + 4.7, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(SOL.navy[0], SOL.navy[1], SOL.navy[2]);
  doc.text(safe(CHECKLIST_DOC_TITLE), M + mainBoxW / 2, y + 11.2, { align: "center" });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.0);
  doc.setTextColor(SOL.navy[0], SOL.navy[1], SOL.navy[2]);
  doc.text(CHECKLIST_DOC_CODE, M + mainBoxW + codeBoxW / 2, y + 4.1, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.0);
  doc.setTextColor(MUTED[0], MUTED[1], MUTED[2]);
  doc.text("1/1", M + mainBoxW + codeBoxW / 2, y + 6.4, { align: "center" });
  doc.setFontSize(7.8);
  doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
  doc.text(CHECKLIST_DOC_REVISION_DATE, M + mainBoxW + codeBoxW / 2, y + 11.2, { align: "center" });

  if (logo) {
    const lh = 8.6;
    const lw = Math.min(logoBoxW - 4, lh * logo.ratio);
    const actualH = lw / logo.ratio;
    doc.addImage(logo.data, "PNG", M + mainBoxW + codeBoxW + (logoBoxW - lw) / 2, y + (headerH - actualH) / 2, lw, actualH, undefined, "FAST");
  } else {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(SOL.blue[0], SOL.blue[1], SOL.blue[2]);
    doc.text("SOL GROUP", M + mainBoxW + codeBoxW + logoBoxW / 2, y + 9.2, { align: "center" });
    doc.setTextColor(BLACK[0], BLACK[1], BLACK[2]);
  }
  doc.setDrawColor(STROKE[0], STROKE[1], STROKE[2]);

  y += headerH + 3.5;

  // ── 2. Algemene kopgegevens (links & rechts) ────────────────────────────
  const midX = M + W / 2;
  const lblW = 34;
  const topRowsH = 5.8;

  doc.setLineWidth(0.3);
  const drawKvRow = (x: number, rw: number, lw: number, label: string, val: string) => {
    doc.rect(x, y, rw, topRowsH);
    doc.line(x + lw, y, x + lw, y + topRowsH);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.6);
    doc.text(safe(label), x + 1.8, y + 4.0);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.6);
    if (val) doc.text(safe(val), x + lw + 2, y + 4.0);
  };

  drawKvRow(M, W / 2, lblW, "Ordernr. SOL NL:", data.order_number);
  drawKvRow(midX, W / 2, 42, "Aantal (stuks):", data.quantity != null ? String(data.quantity) : "");
  y += topRowsH;

  drawKvRow(M, W / 2, lblW, "Leverancier:", data.supplier);
  drawKvRow(midX, W / 2, 42, "Volume cilinders/bundel (L):", data.volume_liters);
  y += topRowsH;

  // Links: Datum ontvangst (5.8) + Eigenaar (5.8) + Cilinders (21.0) = 32.6 mm
  // Rechts: Product/gas (15.0) + Afsluiters (17.6) = 32.6 mm (geen overlap)
  const prodStartY = y;
  const leftCondH = 21.0;
  const lowerTotalH = topRowsH * 2 + leftCondH;
  const prodBoxH = 15.0;
  const rightValveY = prodStartY + prodBoxH;
  const rightValveH = lowerTotalH - prodBoxH;

  drawKvRow(M, W / 2, lblW, "Datum ontvangst:", fmtDateNl(data.received_date));
  y += topRowsH;
  drawKvRow(M, W / 2, lblW, "Eigenaar:", data.owner);

  // Links onderste blok: Cilinders conditie (4 opties)
  const condStartY = y + topRowsH;
  doc.rect(M, condStartY, W / 2, leftCondH);
  doc.line(M + lblW, condStartY, M + lblW, condStartY + leftCondH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.text("Cilinders:", M + 1.8, condStartY + 4.2);
  let cy = condStartY + 4.4;
  for (const opt of CYLINDER_CONDITION_OPTIONS) {
    drawCheckbox(doc, M + lblW + 2, cy, data.cylinder_conditions.includes(opt.value), opt.label, {
      size: 2.8,
      fontSize: 7.3,
    });
    cy += 4.8;
  }

  // Rechts bovenste blok: Product/gas (3 opties)
  doc.rect(midX, prodStartY, W / 2, prodBoxH);
  doc.line(midX + 42, prodStartY, midX + 42, prodStartY + prodBoxH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.text("Product/gas:", midX + 1.8, prodStartY + 4.2);
  let py = prodStartY + 4.3;
  for (const cat of PRODUCT_CATEGORY_OPTIONS) {
    drawCheckbox(doc, midX + 44, py, data.product_categories.includes(cat.value), cat.label, {
      size: 2.8,
      fontSize: 7.3,
    });
    py += 4.5;
  }

  // Rechts onderste blok: Afsluiters conditie + type (3+3 opties)
  doc.rect(midX, rightValveY, W / 2, rightValveH);
  doc.line(midX + 42, rightValveY, midX + 42, rightValveY + rightValveH);
  doc.line(midX + 67, rightValveY, midX + 67, rightValveY + rightValveH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.text("Afsluiters:", midX + 1.8, rightValveY + 4.5);
  let vy1 = rightValveY + 4.6;
  for (const opt of VALVE_CONDITION_OPTIONS) {
    drawCheckbox(doc, midX + 44, vy1, data.valve_conditions.includes(opt.value), opt.label, {
      size: 2.8,
      fontSize: 7.2,
    });
    vy1 += 5.0;
  }
  let vy2 = rightValveY + 4.6;
  for (const opt of VALVE_TYPE_OPTIONS) {
    drawCheckbox(doc, midX + 69, vy2, data.valve_types.includes(opt.value), opt.label, {
      size: 2.8,
      fontSize: 7.2,
    });
    vy2 += 5.0;
  }

  y = prodStartY + lowerTotalH + 3;

  // ── 3. Sectie: Cilinders ────────────────────────────────────────────────
  y = drawSectionTable(
    doc,
    y,
    "Cilinders",
    data.cylinder_serial_number,
    CYLINDER_CHECKS,
    data.cylinder_checks,
    data.cylinder_remarks,
    CYLINDER_FOOTNOTES,
  );
  y += 3;

  // ── 4. Sectie: Bundel ───────────────────────────────────────────────────
  y = drawSectionTable(
    doc,
    y,
    "Bundel",
    data.bundle_serial_number,
    BUNDLE_CHECKS,
    data.bundle_checks,
    data.bundle_remarks,
    BUNDLE_FOOTNOTES,
  );
  y += 3;

  // ── 5. Sectie: Afsluiters ───────────────────────────────────────────────
  y = drawSectionTable(
    doc,
    y,
    "Afsluiters",
    data.valve_serial_number,
    VALVE_CHECKS,
    data.valve_checks,
    data.valve_remarks,
    VALVE_FOOTNOTES,
    {
      customSubHeaderLeft: "Controlepunten (aankruisen):",
      rowInlineOptions: {
        kap: { options: VALVE_CAP_OPTIONS, selected: data.valve_cap_types },
        bediening: { options: VALVE_OPERATION_OPTIONS, selected: data.valve_operation_types },
      },
    },
  );
  y += 3;

  // ── 6. Ondertekening controleur & QC ────────────────────────────────────
  const sigHeaderH = 5.6;
  const sigBoxH = Math.min(48, Math.max(32, 286 - y - sigHeaderH));
  doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
  doc.rect(M, y, W, sigHeaderH, "FD");
  doc.line(midX, y, midX, y + sigHeaderH);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("In te vullen door controleur", M + 2, y + 3.9);
  doc.text("In te vullen door QC", midX + 2, y + 3.9);
  y += sigHeaderH;

  doc.setFillColor(255, 255, 255);
  doc.rect(M, y, W, sigBoxH);
  doc.line(midX, y, midX, y + sigBoxH);

  // Rij 1: Uitgevoerd door | Vrijgegeven / Afgekeurd
  doc.line(M, y + 6.5, M + W, y + 6.5);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.8);
  doc.text("Uitgevoerd door", M + 2, y + 4.4);
  const nextX = drawCheckbox(doc, midX + 2, y + 4.4, data.qc_decision === "vrijgegeven", "Vrijgegeven", {
    size: 3,
    fontSize: 7.7,
    color: data.qc_decision === "vrijgegeven" ? CONFORM : undefined,
  });
  drawCheckbox(doc, nextX + 4, y + 4.4, data.qc_decision === "afgekeurd", "Afgekeurd (aankruisen)", {
    size: 3,
    fontSize: 7.7,
    color: data.qc_decision === "afgekeurd" ? NON_CONFORM : undefined,
  });

  // Rij 2: Naam
  const nameY = y + 6.5;
  doc.line(M, nameY + 7.5, M + W, nameY + 7.5);
  doc.text("Naam:", M + 2, nameY + 5);
  doc.text("Naam:", midX + 2, nameY + 5);
  doc.setFont("helvetica", "bold");
  if (data.inspector_name) doc.text(safe(data.inspector_name), M + 15, nameY + 5);
  if (data.qc_name) doc.text(safe(data.qc_name), midX + 15, nameY + 5);

  // Rij 3: Datum
  const dateY = nameY + 7.5;
  doc.line(M, dateY + 7.5, M + W, dateY + 7.5);
  doc.setFont("helvetica", "normal");
  doc.text("Datum:", M + 2, dateY + 5);
  doc.text("Datum:", midX + 2, dateY + 5);
  doc.setFont("helvetica", "bold");
  if (data.inspector_date) doc.text(fmtDateNl(data.inspector_date), M + 15, dateY + 5);
  if (data.qc_date) doc.text(fmtDateNl(data.qc_date), midX + 15, dateY + 5);

  // Rij 4: Handtekening (embedded PNG canvas of lege ruimte om met pen te tekenen)
  const sigY = dateY + 7.5;
  const sigInnerH = sigBoxH - 21.5;
  doc.setFont("helvetica", "normal");
  doc.text("Handtekening:", M + 2, sigY + 5);
  doc.text("Handtekening:", midX + 2, sigY + 5);

  const drawSignatureImg = (dataUrl: string, x: number) => {
    if (!dataUrl || !dataUrl.startsWith("data:image/")) return;
    try {
      const imgH = Math.min(18, Math.max(10, sigInnerH - 5));
      const imgW = Math.min(62, imgH * 3.1);
      doc.addImage(dataUrl, "PNG", x + 22, sigY + 1.5, imgW, imgH);
    } catch {
      // negeer ongeldige afbeelding
    }
  };
  drawSignatureImg(data.inspector_signature, M);
  drawSignatureImg(data.qc_signature, midX);

  return doc;
}

export async function exportEquipmentChecklistPdf(
  item: EquipmentChecklist,
  attachments: EquipmentChecklistAttachment[] = [],
): Promise<void> {
  const doc = await buildEquipmentChecklistPdf(item);
  const key = slugify(item.order_number || item.cylinder_serial_number || item.bundle_serial_number || item.id.slice(0, 8));

  if (!attachments.length) {
    doc.save(`${CHECKLIST_DOC_CODE}_${key || "controle"}.pdf`);
    return;
  }

  const merged = await PDFDocument.load(doc.output("arraybuffer"));
  let attachedCount = 0;
  for (const att of attachments) {
    try {
      const bytes = await downloadChecklistAttachmentBytes(att.storage_path);
      const src = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const pages = await merged.copyPages(src, src.getPageIndices());
      for (const page of pages) merged.addPage(page);
      attachedCount += 1;
    } catch (err) {
      console.warn(`Kon bijlage "${att.file_name}" niet samenvoegen:`, err);
    }
  }

  if (attachedCount === 0) {
    doc.save(`${CHECKLIST_DOC_CODE}_${key || "controle"}.pdf`);
    return;
  }

  const mergedBytes = await merged.save();
  const blob = new Blob([mergedBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${CHECKLIST_DOC_CODE}_${key || "controle"}_compleet.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export async function exportBlankEquipmentChecklistPdf(): Promise<void> {
  const doc = await buildEquipmentChecklistPdf(createEmptyChecklist(), { blank: true });
  doc.save(`${CHECKLIST_DOC_CODE}_leeg_formulier.pdf`);
}
