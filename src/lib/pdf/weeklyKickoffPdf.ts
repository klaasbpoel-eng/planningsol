import autoTable from "jspdf-autotable";
import {
  SolReport,
  SOL,
  MARGIN,
  fmtDate,
  fmtDateTime,
  safe,
  slugify,
  type RGB,
} from "./solPdfTheme";
import {
  ACTION_STATUS_LABELS,
  DOCUMENT_REVISION,
  STANDARD_NORM_LABEL,
  TOPIC_CATEGORY_MAP,
  TOPIC_CATEGORIES,
  locationLabel,
  type ProductionLocationCode,
  type WeeklyKickoff,
} from "@/lib/weeklyKickoff";

function parseIsoDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const parts = s.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || !parts[0]) return null;
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
}

function fmtIsoDate(s: string | null | undefined): string {
  const d = parseIsoDate(s);
  return d ? fmtDate(d) : "-";
}

function fmtTime(s: string | null | undefined): string {
  return s ? s.slice(0, 5) : "-";
}

function drawStatusStamp(rep: SolReport, label: string, color: RGB) {
  const { doc } = rep;
  const y = rep.y;
  rep.ensure(10);
  rep.fill(color);
  doc.roundedRect(MARGIN, y, 42, 6.2, 1.2, 1.2, "F");
  rep.font("bold", 7.8);
  rep.text(SOL.white);
  doc.text(safe(label), MARGIN + 21, y + 4.2, { align: "center" });

  rep.font("normal", 8);
  rep.text(SOL.muted);
  doc.text(safe(`Normkader: ${STANDARD_NORM_LABEL}`), rep.pageW - MARGIN, y + 4.2, { align: "right" });
  rep.y = y + 9.5;
}

function drawSignatureBox(
  rep: SolReport,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  lines: [string, string][],
) {
  const { doc } = rep;
  rep.fill(SOL.white);
  rep.draw(SOL.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(x, y, w, h, 1.2, 1.2, "FD");
  rep.fill(SOL.blue);
  doc.rect(x + 0.3, y + 0.25, w - 0.6, 1.2, "F");
  rep.font("bold", 8);
  rep.text(SOL.navy);
  doc.text(safe(title), x + 4.2, y + 6.0);

  let cy = y + 11.4;
  for (const [k, v] of lines) {
    rep.font("normal", 7.4);
    rep.text(SOL.muted);
    doc.text(safe(k), x + 4.2, cy);
    rep.font("bold", 7.8);
    rep.text(SOL.text);
    doc.text(safe(v || " "), x + 28, cy);
    if (!v) {
      rep.draw(SOL.border);
      doc.setLineWidth(0.25);
      doc.line(x + 28, cy + 0.8, x + w - 4.2, cy + 0.8);
    }
    cy += 6.2;
  }

  // Handtekeninglijn onderin het blok
  const sigY = y + h - 5;
  rep.font("normal", 7);
  rep.text(SOL.muted);
  doc.text("Handtekening:", x + 4.2, sigY);
  rep.draw(SOL.muted);
  doc.setLineWidth(0.25);
  doc.line(x + 28, sigY + 0.5, x + w - 4.2, sigY + 0.5);
}

/**
 * Exporteert een ingevulde (concept of definitief vastgestelde) weekaftrap als
 * auditklare A4-PDF in de officiële SOL-huisstijl (ISO 9001 / ISO 45001 / EU GMP).
 */
export async function exportWeeklyKickoffPdf(kickoff: WeeklyKickoff): Promise<void> {
  const locText = locationLabel(kickoff.location);
  const weekText = `Week ${String(kickoff.iso_week).padStart(2, "0")} - ${kickoff.iso_year}`;
  const isFinal = kickoff.status === "finalized";

  const rep = await new SolReport({
    orientation: "portrait",
    runningTitle: `Weekaftrap & Toolboxregistratie - ${kickoff.doc_code}`,
    runningRight: `${locText} | ${weekText}`,
  }).init();

  rep.corporateBanner(
    "Weekaftrap & Toolboxregistratie",
    `Wekelijks productieoverleg (${STANDARD_NORM_LABEL}) - ${locText}`,
    [
      ["Documentcode", kickoff.doc_code],
      ["Revisie", kickoff.document_revision || DOCUMENT_REVISION],
      ["Datum", `${fmtIsoDate(kickoff.meeting_date)} (${weekText})`],
      ["Vestiging", locText],
    ],
  );

  drawStatusStamp(
    rep,
    isFinal ? "VASTGESTELD (DEF.)" : "CONCEPTVERSLAG",
    isFinal ? SOL.pos : SOL.accent,
  );

  const presentCount = kickoff.attendees.filter((a) => a.present).length;
  const openActions = kickoff.actions.filter((a) => a.status !== "done" && a.description.trim()).length;

  rep.kpiRow([
    {
      label: "Aanwezigen",
      value: `${presentCount}/${kickoff.attendees.length}`,
      footnote: "medewerkers present",
      accent: SOL.blue,
    },
    {
      label: "Gegeven toolboxen",
      value: String(kickoff.toolboxes.length),
      footnote: `${kickoff.toolboxes.filter((t) => t.session_id).length} in logboek`,
      accent: SOL.lightBlue,
    },
    {
      label: "Open acties",
      value: String(openActions),
      footnote: `${kickoff.actions.length} totaal geregistreerd`,
      accent: openActions > 0 ? SOL.accent : SOL.pos,
    },
  ]);

  // 1. Algemene gegevens
  rep.section("Algemene gegevens", `${locText} | ${kickoff.doc_code}`, 28);
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: undefined,
      showHead: "never",
      styles: {
        font: "helvetica",
        fontSize: 8.4,
        halign: "left",
        valign: "middle",
        cellPadding: { top: 2.1, bottom: 2.1, left: 2.6, right: 2.6 },
        lineColor: SOL.border,
        lineWidth: 0.2,
        textColor: SOL.text,
      },
      columnStyles: {
        0: { cellWidth: 34, fontStyle: "bold", fillColor: SOL.panel, textColor: SOL.navy },
        1: { cellWidth: 57 },
        2: { cellWidth: 34, fontStyle: "bold", fillColor: SOL.panel, textColor: SOL.navy },
        3: { cellWidth: 57 },
      },
      body: [
        ["Documentcode", safe(kickoff.doc_code), "Revisie", safe(kickoff.document_revision || DOCUMENT_REVISION)],
        ["Datum / Week", safe(`${fmtIsoDate(kickoff.meeting_date)} (week ${kickoff.iso_week})`), "Tijdstip", safe(`${fmtTime(kickoff.start_time)} - ${fmtTime(kickoff.end_time)}`)],
        ["Vestiging", safe(locText), "Ruimte", safe(kickoff.meeting_place || "-")],
        ["Voorzitter / PM", safe(kickoff.chair_name), "Volgende aftrap", safe(fmtIsoDate(kickoff.next_week_date))],
        [
          "Status",
          safe(isFinal ? "Vastgesteld (onwijzigbaar)" : "Concept"),
          "Vastgesteld op",
          safe(kickoff.finalized_at ? `${fmtDateTime(new Date(kickoff.finalized_at))}${kickoff.finalized_by_name ? ` (${kickoff.finalized_by_name})` : ""}` : "Nog niet vastgesteld"),
        ],
      ],
    }),
  );
  rep.afterTable(6);

  // 2. Besproken onderwerpen
  rep.section("Besproken onderwerpen", "ISO 9001 / ISO 45001 / EU GMP", 25);
  const topicRows = (kickoff.topics || [])
    .filter((t) => t.title.trim() || t.notes.trim())
    .map((t, i) => {
      const meta = TOPIC_CATEGORY_MAP[t.category] ?? TOPIC_CATEGORY_MAP.other;
      return [
        String(i + 1),
        safe(`${meta.shortLabel}\n${meta.normRef}`),
        safe(t.title),
        safe(t.notes || "Geen bijzonderheden gemeld."),
      ];
    });

  autoTable(
    rep.doc,
    rep.tableDefaults({
      head: [["Nr", "Categorie / Norm", "Onderwerp", "Besproken inhoud & bevindingen"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "top",
        cellPadding: { top: 2.2, bottom: 2.2, left: 2.2, right: 2.2 },
        textColor: SOL.text,
        overflow: "linebreak",
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 32, fontStyle: "bold" },
        2: { cellWidth: 46, fontStyle: "bold" },
        3: { cellWidth: "auto" },
      },
      body: topicRows.length > 0 ? topicRows : [["-", "-", "Geen onderwerpen vastgelegd", "-"]],
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 1) {
          const item = kickoff.topics[data.row.index];
          if (item) data.cell.styles.textColor = TOPIC_CATEGORY_MAP[item.category]?.rgb ?? SOL.navy;
        }
      },
    }),
  );
  rep.afterTable(6);

  // 3. Gegeven toolboxen
  rep.section("Gegeven toolboxen", "Koppeling met SOL Toolbox-logboek", 22);
  const tbRows = (kickoff.toolboxes || []).map((tb, i) => [
    String(i + 1),
    safe(tb.title),
    safe(tb.duration_minutes ? `${tb.duration_minutes} min` : "-"),
    safe(tb.notes || "Behandeld met het aanwezige team."),
    safe(tb.session_id ? "Ja (geregistreerd)" : tb.sync_to_logbook ? "In wachtrij" : "Alleen verslag"),
  ]);

  autoTable(
    rep.doc,
    rep.tableDefaults({
      head: [["Nr", "Toolbox / Instructie", "Duur", "Besproken kernpunten", "Toolbox-logboek"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "top",
        cellPadding: { top: 2.1, bottom: 2.1, left: 2.2, right: 2.2 },
        textColor: SOL.text,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 56, fontStyle: "bold" },
        2: { cellWidth: 16, halign: "center" },
        3: { cellWidth: "auto" },
        4: { cellWidth: 28, halign: "center" },
      },
      body: tbRows.length > 0 ? tbRows : [["-", "Geen toolbox gegeven tijdens deze weekaftrap", "-", "-", "-"]],
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 4 && String(data.cell.raw).startsWith("Ja")) {
          data.cell.styles.textColor = SOL.pos;
          data.cell.styles.fontStyle = "bold";
        }
      },
    }),
  );
  rep.afterTable(6);

  // 4. Actiepunten & opvolging
  rep.section("Actiepunten & opvolging", "Overname uit vorige week zichtbaar", 22);
  const actionRows = (kickoff.actions || [])
    .filter((a) => a.description.trim())
    .map((a, i) => [
      String(i + 1),
      safe(
        a.carried_from_doc_code
          ? `${a.description}\n(Overgenomen uit ${a.carried_from_doc_code})`
          : a.description,
      ),
      safe(TOPIC_CATEGORY_MAP[a.category]?.shortLabel ?? "Overig"),
      safe(a.owner_name || "-"),
      safe(fmtIsoDate(a.due_date)),
      safe(ACTION_STATUS_LABELS[a.status] ?? a.status),
    ]);

  autoTable(
    rep.doc,
    rep.tableDefaults({
      head: [["Nr", "Actiepunt", "Categorie", "Eigenaar", "Deadline", "Status"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "top",
        cellPadding: { top: 2.1, bottom: 2.1, left: 2.2, right: 2.2 },
        textColor: SOL.text,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 26 },
        3: { cellWidth: 30 },
        4: { cellWidth: 22, halign: "center" },
        5: { cellWidth: 24, halign: "center", fontStyle: "bold" },
      },
      body: actionRows.length > 0 ? actionRows : [["-", "Geen openstaande of nieuwe actiepunten", "-", "-", "-", "-"]],
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 5) {
          const val = String(data.cell.raw);
          if (val === "Afgerond") data.cell.styles.textColor = SOL.pos;
          else if (val === "Open") data.cell.styles.textColor = SOL.neg;
          else if (val === "In behandeling") data.cell.styles.textColor = SOL.accent;
        }
      },
    }),
  );
  rep.afterTable(6);

  // 5. Aanwezigheid & parafen (GMP-registratie)
  rep.section("Aanwezigheid & parafen", "EU GMP hfdst. 2 - Personeelsregistratie", 26);
  const attendeeRows = (kickoff.attendees || []).map((a, i) => [
    String(i + 1),
    safe(a.full_name),
    safe(a.department || "-"),
    safe(a.present ? "Aanwezig" : `Afwezig${a.absence_reason ? ` (${a.absence_reason})` : ""}`),
    "",
  ]);

  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: [["Nr", "Naam medewerker", "Afdeling / Team", "Status", "Paraaf / Handtekening"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "middle",
        cellPadding: { top: 2.6, bottom: 2.6, left: 2.2, right: 2.2 },
        lineColor: SOL.border,
        lineWidth: 0.2,
        minCellHeight: 8.5,
        textColor: SOL.text,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 48, fontStyle: "bold" },
        2: { cellWidth: 34 },
        3: { cellWidth: 42 },
        4: { cellWidth: "auto" },
      },
      body: attendeeRows.length > 0 ? attendeeRows : [["-", "Geen medewerkers geselecteerd", "-", "-", ""]],
      didParseCell: (data) => {
        if (data.section === "body" && data.column.index === 3) {
          const val = String(data.cell.raw);
          if (val === "Aanwezig") {
            data.cell.styles.textColor = SOL.pos;
            data.cell.styles.fontStyle = "bold";
          } else if (val.startsWith("Afwezig")) {
            data.cell.styles.textColor = SOL.muted;
          }
        }
      },
    }),
  );
  rep.afterTable(6);

  // 6. Opmerkingen & ALCOA+ vaststelling
  rep.section("Opmerkingen & vaststelling", "ALCOA+ auditspoor", 44);
  if (kickoff.remarks && kickoff.remarks.trim()) {
    rep.notes("Aanvullende opmerkingen / vragen uit het team", [kickoff.remarks.trim()]);
  }

  rep.ensure(34);
  const boxGap = 6;
  const boxW = (rep.contentW - boxGap) / 2;
  drawSignatureBox(rep, MARGIN, rep.y, boxW, 30, "Opgesteld / Voorzitter (Plantmanager)", [
    ["Naam:", kickoff.chair_name],
    ["Datum:", fmtIsoDate(kickoff.meeting_date)],
  ]);
  drawSignatureBox(rep, MARGIN + boxW + boxGap, rep.y, boxW, 30, "Vaststelling & vrijgave voor archief", [
    ["Naam:", kickoff.finalized_by_name || ""],
    ["Datum / tijd:", kickoff.finalized_at ? fmtDateTime(new Date(kickoff.finalized_at)) : ""],
  ]);
  rep.y += 35;

  rep.notes("Borging & archivering (ISO 9001 / ISO 45001 / EU GMP)", [
    "Dit verslag wordt na definitieve vaststelling vergrendeld conform ALCOA+-principes (herleidbaar, actueel, origineel, nauwkeurig en volledig).",
    "Openstaande actiepunten worden bij de volgende weekaftrap automatisch overgenomen en daar afgemeld.",
    "Bewaar dit document digitaal in SOL Planner (en optioneel ondertekend in de kwaliteitsmap van de betreffende vestiging).",
  ]);

  rep.save(`SOL_Weekaftrap_${slugify(kickoff.doc_code)}.pdf`);
}

/**
 * Exporteert een blanco afdrukbaar A4-formulier in SOL-huisstijl voor weekaftrappen
 * zonder laptop/tablet op de vloer (daarna scannen of invoeren in SOL Planner).
 */
export async function exportBlankWeeklyKickoffPdf(
  location: ProductionLocationCode = "sol_emmen",
): Promise<void> {
  const locText = locationLabel(location);
  const rep = await new SolReport({
    orientation: "portrait",
    runningTitle: "Blanco formulier - Weekaftrap & Toolboxregistratie",
    runningRight: `${locText} | ${DOCUMENT_REVISION}`,
  }).init();

  rep.corporateBanner(
    "Weekaftrap & Toolboxregistratie",
    `Blanco invulformulier productieoverleg (${STANDARD_NORM_LABEL})`,
    [
      ["Documenttype", "Blanco formulier"],
      ["Revisie", DOCUMENT_REVISION],
      ["Vestiging", locText],
      ["Normkader", "ISO 9001 / 45001 / GMP"],
    ],
  );

  // Invulblok kopgegevens
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: undefined,
      showHead: "never",
      styles: {
        font: "helvetica",
        fontSize: 8.4,
        halign: "left",
        valign: "middle",
        minCellHeight: 8.5,
        cellPadding: { top: 2.2, bottom: 2.2, left: 2.5, right: 2.5 },
        lineColor: SOL.border,
        lineWidth: 0.25,
        textColor: SOL.text,
      },
      columnStyles: {
        0: { cellWidth: 34, fontStyle: "bold", fillColor: SOL.panel, textColor: SOL.navy },
        1: { cellWidth: 57 },
        2: { cellWidth: 34, fontStyle: "bold", fillColor: SOL.panel, textColor: SOL.navy },
        3: { cellWidth: 57 },
      },
      body: [
        ["Documentcode", "SOL-WA-         -20    -W", "Datum / Week", "          /          / 20      (W       )"],
        ["Start - Eindtijd", "        :         -         :", "Ruimte", ""],
        ["Voorzitter / PM", "", "Volgende aftrap", "          /          / 20"],
      ],
    }),
  );
  rep.afterTable(5);

  // 1. Vaste ISO/GMP agenda
  rep.section("Besproken onderwerpen", "Vaste ISO/GMP-agenda", 30);
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: [["Categorie / Norm", "Aandachtspunten & genoteerde bespreekpunten"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "top",
        cellPadding: { top: 2.5, bottom: 2.5, left: 2.5, right: 2.5 },
        lineColor: SOL.border,
        lineWidth: 0.25,
        minCellHeight: 24,
        textColor: SOL.muted,
      },
      columnStyles: {
        0: { cellWidth: 44, fontStyle: "bold", textColor: SOL.navy, fillColor: SOL.zebra },
        1: { cellWidth: "auto" },
      },
      body: TOPIC_CATEGORIES.slice(0, 4).map((c) => [
        safe(`${c.label}\n(${c.normRef})`),
        safe(c.promptHint),
      ]),
    }),
  );
  rep.afterTable(5);

  // 2. Gegeven toolboxen
  rep.section("Gegeven toolboxen", "Overnemen in Toolbox-logboek", 26);
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: [["Toolbox-titel / Code", "Duur", "Belangrijkste aandachtspunten", "Logboek [x]"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "middle",
        minCellHeight: 11,
        lineColor: SOL.border,
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 62 },
        1: { cellWidth: 16, halign: "center" },
        2: { cellWidth: "auto" },
        3: { cellWidth: 22, halign: "center" },
      },
      body: [
        ["", "", "", "[  ]"],
        ["", "", "", "[  ]"],
      ],
    }),
  );
  rep.afterTable(5);

  // 3. Actiepunten
  rep.section("Actiepunten & opvolging", "Inclusief open acties vorige week", 30);
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: [["Nr", "Actiepunt", "Eigenaar", "Deadline", "Status"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "middle",
        minCellHeight: 9.5,
        lineColor: SOL.border,
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 34 },
        3: { cellWidth: 24, halign: "center" },
        4: { cellWidth: 26, halign: "center" },
      },
      body: Array.from({ length: 5 }, (_, i) => [String(i + 1), "", "", "", ""]),
    }),
  );

  // Pagina 2: Aanwezigheids- en parafenblad + vaststelling
  rep.addPage();
  rep.section("Aanwezigheid & parafen (EU GMP hfdst. 2)", "Doorstrepen wat niet van toepassing is", 30);
  autoTable(
    rep.doc,
    rep.tableDefaults({
      theme: "grid",
      head: [["Nr", "Naam medewerker", "Afdeling", "Aanwezig / Afwezig (reden)", "Paraaf / Handtekening"]],
      styles: {
        font: "helvetica",
        fontSize: 8,
        halign: "left",
        valign: "middle",
        minCellHeight: 11.5,
        lineColor: SOL.border,
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { cellWidth: 8, halign: "center" },
        1: { cellWidth: 50 },
        2: { cellWidth: 34 },
        3: { cellWidth: 42 },
        4: { cellWidth: "auto" },
      },
      body: Array.from({ length: 14 }, (_, i) => [String(i + 1), "", "", "[ ] Aanwezig  [ ] Afw.:", ""]),
    }),
  );
  rep.afterTable(8);

  rep.ensure(34);
  const boxGap = 6;
  const boxW = (rep.contentW - boxGap) / 2;
  drawSignatureBox(rep, MARGIN, rep.y, boxW, 30, "Voorzitter / Plantmanager", [
    ["Naam:", ""],
    ["Datum:", ""],
  ]);
  drawSignatureBox(rep, MARGIN + boxW + boxGap, rep.y, boxW, 30, "Controle / Verwerkt in SOL Planner", [
    ["Naam:", ""],
    ["Datum:", ""],
  ]);
  rep.y += 35;

  rep.notes("Instructie bij papieren invulling", [
    "Vul dit formulier leesbaar in met blauwe of zwarte pen. Fouten enkelvoudig doorhalen met paraaf en datum (GMP Good Documentation Practice).",
    "Verwerk de ingevulde gegevens en eventueel gegeven toolboxen daarna in SOL Planner -> Veiligheid -> Weekaftrap, en bewaar het origineel in de kwaliteitsmap.",
  ]);

  rep.save(`SOL_Weekaftrap_Blanco_Formulier_${slugify(locText)}.pdf`);
}
