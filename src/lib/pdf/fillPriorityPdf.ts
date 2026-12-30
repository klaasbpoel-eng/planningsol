import autoTable from "jspdf-autotable";
import type { LocFilter } from "@/lib/fillPlanning";
import type { UrgencyFillItem, UrgencyLevel } from "@/lib/fillPlanSurplusRack";
import {
  SOL,
  SolReport,
  fmtDate,
  fmtDateTime,
  safe,
  slugify,
  type RGB,
} from "./solPdfTheme";

export interface FillPriorityExportInput {
  items: UrgencyFillItem[];
  location: LocFilter;
  packageFilter: "Cilinders" | "Bundels" | "Alle";
  urgencyFilter: UrgencyLevel | "alle";
  search?: string;
  counts: Record<UrgencyLevel, number>;
  generatedAt?: Date;
}

const URGENCY_LABELS: Record<UrgencyLevel, { label: string; color: RGB; bgHex: string; textHex: string; borderHex: string }> = {
  kritiek: {
    label: "Kritiek",
    color: SOL.neg,
    bgHex: "#fef2f4",
    textHex: "#b4183a",
    borderHex: "#f4a6b8",
  },
  krap: {
    label: "Krap",
    color: SOL.goldInk,
    bgHex: "#fdf9ed",
    textHex: "#9a7209",
    borderHex: "#f2ca48",
  },
  let_op: {
    label: "Let op",
    color: SOL.blue,
    bgHex: "#eef4fb",
    textHex: "#1c4a81",
    borderHex: "#8bb8e8",
  },
  ok: {
    label: "Op orde",
    color: SOL.pos,
    bgHex: "#ecfdf5",
    textHex: "#15803d",
    borderHex: "#86efac",
  },
};

function fmtDays(days: number): string {
  if (!Number.isFinite(days)) return "∞";
  if (days >= 365) return `${(days / 365).toFixed(1).replace(".", ",")} jr`;
  return `${days.toFixed(1).replace(".", ",")} d`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function filterSummary(input: FillPriorityExportInput): string {
  const parts: string[] = [
    input.location === "Alle" ? "Alle vestigingen" : input.location,
    input.packageFilter === "Alle" ? "Cilinders & bundels" : input.packageFilter,
  ];
  if (input.urgencyFilter !== "alle") {
    parts.push(`Status: ${URGENCY_LABELS[input.urgencyFilter].label}`);
  }
  if (input.search?.trim()) {
    parts.push(`Zoekterm: "${input.search.trim()}"`);
  }
  return parts.join(" · ");
}

/**
 * Bouwt een printklare HTML-pagina voor het volledige (gefilterde) Vulprioriteit-overzicht
 * met herhalende tabelkoppen en zonder dialog-afkapping.
 */
export function buildFillPriorityPrintHtml(input: FillPriorityExportInput): string {
  const now = input.generatedAt ?? new Date();
  const showLocation = input.location === "Alle";
  const summaryText = filterSummary(input);

  const rowsHtml = input.items
    .map((item, idx) => {
      const meta = URGENCY_LABELS[item.urgencyLevel];
      const badges = [
        `<span class="tag">${escapeHtml(item.packageBadge)}</span>`,
        `<span class="tag ${item.pressure === "300" ? "tag-300" : ""}">${escapeHtml(item.pressure)} bar</span>`,
        showLocation ? `<span class="tag">${escapeHtml(item.location)}</span>` : "",
      ]
        .filter(Boolean)
        .join(" ");

      const detailHtml = item.packageDetail
        ? `<div class="detail">${escapeHtml(item.packageDetail)}</div>`
        : "";

      return `
        <tr>
          <td class="num muted">${idx + 1}</td>
          <td class="nowrap">
            <span class="status" style="background:${meta.bgHex};color:${meta.textHex};border-color:${meta.borderHex};">
              ${escapeHtml(meta.label)}
            </span>
          </td>
          <td>
            <div class="prod-row">
              <strong>${escapeHtml(item.product)}</strong>
              ${badges}
            </div>
            ${detailHtml}
          </td>
          <td class="num strong">${escapeHtml(String(item.stockNow))}</td>
          <td class="num muted">${escapeHtml(fmtNum(item.weeklyDemand))}</td>
          <td class="num strong">${escapeHtml(fmtDays(item.coverageDays))}</td>
          <td class="num nowrap"><strong>+${escapeHtml(String(item.stepSize))}</strong> <span class="muted">&rarr; ${escapeHtml(fmtDays(item.coverageAfterOneStep))}</span></td>
        </tr>`;
    })
    .join("");

  return `<!DOCTYPE html>
<html lang="nl">
<head>
  <meta charset="utf-8" />
  <title>Vulprioriteit — ${escapeHtml(summaryText)}</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 12mm 14mm 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      font-size: 11px;
      line-height: 1.35;
    }
    .accent-bar {
      height: 4px;
      background: linear-gradient(90deg, #1c4a81 0%, #1c4a81 68%, #8bb8e8 68%, #8bb8e8 86%, #f2ca48 86%, #f2ca48 100%);
      margin-bottom: 12px;
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 10px;
      border-bottom: 1px solid #d9e2ee;
      margin-bottom: 10px;
    }
    h1 {
      margin: 0 0 3px 0;
      font-size: 17px;
      color: #002e5d;
      letter-spacing: -0.015em;
    }
    .subtitle {
      margin: 0;
      color: #5c6c81;
      font-size: 11px;
    }
    .meta {
      text-align: right;
      font-size: 10px;
      color: #5c6c81;
      white-space: nowrap;
    }
    .meta strong { color: #002e5d; }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-bottom: 10px;
    }
    .chip {
      display: inline-block;
      padding: 2.5px 9px;
      border-radius: 999px;
      border: 1px solid #d9e2ee;
      font-size: 10px;
      font-weight: 600;
      background: #f6f8fc;
      color: #172336;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #d9e2ee;
    }
    thead { display: table-header-group; }
    tr { page-break-inside: avoid; break-inside: avoid; }
    th {
      background: #1c4a81;
      color: #ffffff;
      font-size: 9.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      text-align: left;
      padding: 6.5px 7px;
      border-bottom: 2px solid #f2ca48;
    }
    th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
    td {
      padding: 5.5px 7px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
    }
    tbody tr:nth-child(even) { background: #f6f8fc; }
    .strong { font-weight: 700; color: #0f172a; }
    .muted { color: #64748b; }
    .nowrap { white-space: nowrap; }
    .status {
      display: inline-block;
      padding: 1.5px 7px;
      border-radius: 999px;
      border: 1px solid;
      font-size: 9.5px;
      font-weight: 700;
    }
    .prod-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }
    .tag {
      display: inline-block;
      padding: 0.5px 5px;
      border-radius: 4px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      font-size: 9px;
      color: #334155;
      font-weight: 500;
    }
    .tag-300 {
      background: #fef3c7;
      border-color: #f59e0b;
      color: #92400e;
      font-weight: 700;
    }
    .detail {
      margin-top: 2px;
      font-size: 9.5px;
      color: #64748b;
    }
    footer {
      margin-top: 10px;
      padding-top: 6px;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="accent-bar"></div>
  <header>
    <div>
      <h1>Vulprioriteit &mdash; meest urgent bovenaan</h1>
      <p class="subtitle">${escapeHtml(summaryText)} &middot; gesorteerd op voorraaddekking (12-wekenafname)</p>
    </div>
    <div class="meta">
      <div><strong>SOL Nederland B.V.</strong></div>
      <div>Afgedrukt: ${escapeHtml(fmtDateTime(now))}</div>
      <div>Regels: <strong>${input.items.length}</strong></div>
    </div>
  </header>

  <div class="chips">
    <span class="chip" style="background:#fef2f4;color:#b4183a;border-color:#f4a6b8;">Kritiek &lt; 14 d (${input.counts.kritiek})</span>
    <span class="chip" style="background:#fdf9ed;color:#9a7209;border-color:#f2ca48;">Krap 14&ndash;21 d (${input.counts.krap})</span>
    <span class="chip" style="background:#eef4fb;color:#1c4a81;border-color:#8bb8e8;">Let op 21&ndash;35 d (${input.counts.let_op})</span>
    <span class="chip" style="background:#ecfdf5;color:#15803d;border-color:#86efac;">Op orde &ge; 35 d (${input.counts.ok})</span>
  </div>

  <table>
    <thead>
      <tr>
        <th class="num" style="width:28px;">#</th>
        <th style="width:68px;">Status</th>
        <th>Product &amp; variant</th>
        <th class="num" style="width:58px;">Voorraad</th>
        <th class="num" style="width:64px;">Afname/wk</th>
        <th class="num" style="width:58px;">Dekking</th>
        <th class="num" style="width:88px;">Effect 1 rek</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <footer>
    <span>Gebaseerd op 12-wekenafname (84 kalenderdagen) en de laatste voorraadsync. Controleer fysiek ventiel en keurdatum.</span>
    <span>SOL Planner</span>
  </footer>
</body>
</html>`;
}

/**
 * Opent het native browser-printvenster voor het volledige Vulprioriteit-overzicht
 * via een verborgen iframe (geen popup-blokkade en geen afkapping van de scrollbare dialoog).
 */
export function printFillPriorityList(input: FillPriorityExportInput): void {
  const html = buildFillPriorityPrintHtml(input);
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  document.body.appendChild(iframe);

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1000);
  };

  const doc = iframe.contentDocument ?? iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    cleanup();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  const win = iframe.contentWindow;
  win.onafterprint = cleanup;
  window.setTimeout(() => {
    try {
      win.focus();
      win.print();
    } finally {
      window.setTimeout(cleanup, 60_000);
    }
  }, 120);
}

/**
 * Genereert en downloadt een A4 PDF in SOL-huisstijl van het huidige Vulprioriteit-overzicht.
 */
export async function exportFillPriorityPdf(input: FillPriorityExportInput): Promise<void> {
  const now = input.generatedAt ?? new Date();
  const summaryText = filterSummary(input);
  const showLocation = input.location === "Alle";

  const report = await new SolReport({
    orientation: "portrait",
    runningTitle: "Vulprioriteit - meest urgent bovenaan",
    runningRight: summaryText,
    generatedAt: now,
  }).init();

  report.corporateBanner(
    "Vulprioriteit",
    `${summaryText} · meest urgent bovenaan (gesorteerd op 12-wekenafname)`,
    [
      ["Datum", fmtDateTime(now)],
      ["Selectie", `${input.items.length} producten`],
      ["Vestiging", input.location === "Alle" ? "Emmen & Tilburg" : input.location],
      ["Verpakking", input.packageFilter === "Alle" ? "Cilinders & bundels" : input.packageFilter],
    ],
  );

  report.kpiRow([
    { label: "Kritiek (< 14 d)", value: String(input.counts.kritiek), accent: SOL.neg },
    { label: "Krap (14-21 d)", value: String(input.counts.krap), accent: SOL.gold },
    { label: "Let op (21-35 d)", value: String(input.counts.let_op), accent: SOL.blue },
    { label: "Op orde (>= 35 d)", value: String(input.counts.ok), accent: SOL.pos },
  ]);

  report.section("Prioriteitenlijst", `${input.items.length} producten gesorteerd op voorraaddekking`, 30);

  const body = input.items.map((item, idx) => {
    const meta = URGENCY_LABELS[item.urgencyLevel];
    const variantParts = [
      item.packageBadge,
      `${item.pressure} bar`,
      showLocation ? item.location : null,
    ].filter(Boolean);
    const productLines = [
      `${item.product} (${variantParts.join(" · ")})`,
      item.packageDetail ? item.packageDetail : null,
    ]
      .filter(Boolean)
      .join("\n");

    return [
      String(idx + 1),
      meta.label,
      safe(productLines),
      String(item.stockNow),
      fmtNum(item.weeklyDemand),
      safe(fmtDays(item.coverageDays)),
      safe(`+${item.stepSize} -> ${fmtDays(item.coverageAfterOneStep)}`),
    ];
  });

  autoTable(
    report.doc,
    report.tableDefaults({
      head: [["#", "Status", "Product & variant", "Voorraad", "Afname/wk", "Dekking", "Effect 1 rek"]],
      body,
      columnStyles: {
        0: { halign: "right", cellWidth: 9 },
        1: { halign: "left", cellWidth: 19, fontStyle: "bold" },
        2: { halign: "left" },
        3: { halign: "right", cellWidth: 18, fontStyle: "bold" },
        4: { halign: "right", cellWidth: 20 },
        5: { halign: "right", cellWidth: 18, fontStyle: "bold" },
        6: { halign: "right", cellWidth: 25 },
      },
      didParseCell: (hookData) => {
        if (hookData.section === "body" && hookData.column.index === 1) {
          const item = input.items[hookData.row.index];
          if (item) {
            hookData.cell.styles.textColor = URGENCY_LABELS[item.urgencyLevel].color;
          }
        }
      },
    }),
  );

  report.afterTable(4);
  report.notes("Toelichting", [
    "Gebaseerd op 12-wekenafname (84 kalenderdagen) en de laatste voorraadsync. Controleer fysiek ventiel en keurdatum.",
  ]);

  const locSlug = slugify(input.location === "Alle" ? "alle_vestigingen" : input.location);
  const pkgSlug = slugify(input.packageFilter);
  const dateSlug = fmtDate(now);
  report.save(`vulprioriteit_${locSlug}_${pkgSlug}_${dateSlug}.pdf`);
}
