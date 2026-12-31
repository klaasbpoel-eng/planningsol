import autoTable from "jspdf-autotable";
import { getISOWeek } from "date-fns";
import {
  dryIceKg,
  isOpenStatus,
  parseDay,
  shiftDay,
  sliceDay,
  taskTitle,
  weekStart,
  type BacklogItem,
  type DailyData,
  type DailyKind,
  type DailyLocation,
} from "@/lib/dailyOverview";
import { dailyFillLocations } from "@/lib/dailyFillPlan";
import type { FillPlanResult } from "@/lib/fillPlanning";
import { ambulanceCylinders, dayLabel, dryIceBoxes, KIND_META } from "@/components/dashboard/daily/DailyCards";
import type { PrintOverviewConfig } from "@/components/dashboard/daily/DailyPrintDialog";
import {
  MARGIN,
  SOL,
  SolReport,
  fmt,
  fmtDateTime,
  safe,
  slugify,
  type KpiCard,
  type RGB,
} from "./solPdfTheme";

export interface DailyOverviewPdfInput {
  config: PrintOverviewConfig;
  days: string[];
  today: string;
  selectedDay: string;
  location: DailyLocation;
  data: DailyData;
  backlog: BacklogItem[];
  canViewFill: boolean;
  fillPlan?: FillPlanResult | null;
  activeFilterNote?: string;
  generatedAt?: Date;
}

const KIND_ORDER: DailyKind[] = ["ambulance", "droogijs", "taken", "afwezig"];

const KIND_RGB: Record<DailyKind, RGB> = {
  ambulance: SOL.neg,
  droogijs: SOL.lightBlue,
  taken: SOL.blue,
  afwezig: SOL.pos,
};

const KIND_TINT: Record<DailyKind, RGB> = {
  ambulance: [254, 245, 246],
  droogijs: [240, 247, 253],
  taken: [241, 245, 252],
  afwezig: [240, 252, 246],
};

const STATUS_SHORT: Record<string, string> = {
  pending: "Gepland",
  in_progress: "Bezig",
  completed: "Afgerond",
  cancelled: "Geannuleerd",
};

const capitalize = (text: string) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : "");

function resolvePdfDays(input: DailyOverviewPdfInput): string[] {
  if (input.config.scope === "dag") {
    return input.days.length > 0 ? [input.days[0]] : [input.selectedDay];
  }
  const monday = input.days.length > 0 ? input.days[0] : weekStart(input.selectedDay);
  if (input.config.options.showWeekend) {
    return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
  }
  return input.days.length > 0 ? input.days : Array.from({ length: 5 }, (_, i) => shiftDay(monday, i));
}

function weekRowSummary(kind: DailyKind, perDay: DailyData[]): string {
  if (kind === "ambulance") {
    const count = perDay.reduce((s, d) => s + d.ambulance.length, 0);
    return `${count} ${count === 1 ? "rit" : "ritten"}`;
  }
  if (kind === "droogijs") {
    const kg = perDay.reduce((s, d) => s + dryIceKg(d.dryIce), 0);
    return `${fmt(kg)} kg`;
  }
  if (kind === "taken") {
    const count = perDay.reduce((s, d) => s + d.tasks.length, 0);
    return `${count} ${count === 1 ? "taak" : "taken"}`;
  }
  const uniquePeople = new Set(perDay.flatMap((d) => d.timeOff.map((t) => t.profile_id || t.id))).size;
  return `${uniquePeople} ${uniquePeople === 1 ? "persoon" : "personen"}`;
}

function formatWeekCell(kind: DailyKind, dayData: DailyData, opts: PrintOverviewConfig["options"]): string {
  if (kind === "ambulance") {
    if (dayData.ambulance.length === 0) return "-";
    const blocks: string[] = [];
    if (opts.showCellSummary) {
      const open = dayData.ambulance.filter((o) => isOpenStatus(o.status)).length;
      const statusTxt = open === 0 ? "Klaar" : `${open} open`;
      blocks.push(`${dayData.ambulance.length} ${dayData.ambulance.length === 1 ? "rit" : "ritten"} · ${statusTxt}`);
    }
    for (const trip of dayData.ambulance) {
      const lines: string[] = [];
      const count = trip.ambulance_trip_customers?.length ?? 0;
      const doneTag = !isOpenStatus(trip.status) ? ` [${STATUS_SHORT[trip.status] ?? trip.status}]` : "";
      lines.push(`Rit · ${count} ${count === 1 ? "klant" : "klanten"}${doneTag}`);

      if (opts.ambulanceCylinders) {
        const cyls = ambulanceCylinders(trip);
        if (cyls.length > 0) {
          lines.push("KLAARZETTEN:");
          for (const c of cyls) {
            lines.push(`  · ${c.label}: ${c.count}x`);
          }
        }
      }

      if (opts.ambulanceCustomerNumbers || opts.ambulanceCustomerNames) {
        const customers = (trip.ambulance_trip_customers ?? [])
          .filter((c) => c.customer_number?.trim() || c.customer_name?.trim())
          .map((c) => ({ number: c.customer_number?.trim() || "", name: c.customer_name?.trim() || "" }));
        if (customers.length > 0) {
          if (opts.ambulanceCustomerNumbers && !opts.ambulanceCustomerNames) {
            lines.push("KLANTNUMMERS:");
            const nums = customers.map((c) => c.number).filter(Boolean);
            for (let i = 0; i < nums.length; i += 3) {
              lines.push(`  ${nums.slice(i, i + 3).join(" · ")}`);
            }
          } else {
            lines.push("KLANTEN:");
            for (const c of customers) {
              const parts = [
                opts.ambulanceCustomerNumbers ? c.number : "",
                opts.ambulanceCustomerNames ? c.name : "",
              ].filter(Boolean);
              if (parts.length > 0) lines.push(`  ${parts.join("  ")}`);
            }
          }
        }
      }

      if (opts.ambulanceNotes && trip.notes?.trim()) {
        lines.push(`Opm.: ${trip.notes.trim()}`);
      }
      blocks.push(lines.join("\n"));
    }
    return blocks.join("\n\n");
  }

  if (kind === "droogijs") {
    if (dayData.dryIce.length === 0) return "-";
    const blocks: string[] = [];
    if (opts.showCellSummary) {
      const open = dayData.dryIce.filter((o) => isOpenStatus(o.status)).length;
      blocks.push(`${fmt(dryIceKg(dayData.dryIce))} kg · ${open === 0 ? "Klaar" : `${open} open`}`);
    }
    for (const order of dayData.dryIce) {
      const lines: string[] = [];
      const doneTag = !isOpenStatus(order.status) ? ` [${STATUS_SHORT[order.status] ?? order.status}]` : "";
      lines.push(`${order.customer_name} · ${order.quantity_kg} kg${doneTag}`);
      if (opts.dryIceDetails) {
        const boxes = dryIceBoxes(order);
        const det = [order.dry_ice_packaging?.name, boxes ? `${boxes}x` : null].filter(Boolean).join(" · ");
        if (det) lines.push(`  ${det}`);
      }
      if (opts.dryIceNotes && order.notes?.trim()) {
        lines.push(`  Opm.: ${order.notes.trim()}`);
      }
      blocks.push(lines.join("\n"));
    }
    return blocks.join("\n\n");
  }

  if (kind === "taken") {
    if (dayData.tasks.length === 0) return "-";
    const blocks: string[] = [];
    if (opts.showCellSummary) {
      const open = dayData.tasks.filter((t) => isOpenStatus(t.status)).length;
      blocks.push(`${dayData.tasks.length} ${dayData.tasks.length === 1 ? "taak" : "taken"} · ${open === 0 ? "Klaar" : `${open} open`}`);
    }
    for (const task of dayData.tasks) {
      const lines: string[] = [];
      const doneTag = !isOpenStatus(task.status) ? ` [${STATUS_SHORT[task.status] ?? task.status}]` : "";
      lines.push(`${taskTitle(task)}${doneTag}`);
      if (opts.taskAssignee && task.assignee_name) {
        lines.push(`  ${task.assignee_name}`);
      }
      if (opts.taskNotes && task.notes?.trim()) {
        lines.push(`  Opm.: ${task.notes.trim()}`);
      }
      blocks.push(lines.join("\n"));
    }
    return blocks.join("\n\n");
  }

  if (dayData.timeOff.length === 0) return "-";
  return dayData.timeOff
    .map((t) => {
      const name = t.profiles?.full_name || "Medewerker";
      const type = t.time_off_types?.name ? ` (${t.time_off_types.name})` : "";
      return `${name}${type}`;
    })
    .join("\n");
}

function buildSelectedPartsLabel(input: DailyOverviewPdfInput): string {
  const parts: string[] = KIND_ORDER.filter((k) => input.config.options.kinds[k]).map((k) => KIND_META[k].label);
  if (input.canViewFill && input.config.showFillPlanning) parts.push("Vulprioriteit");
  if (input.config.showBacklog && input.backlog.length > 0) parts.push("Openstaand");
  return parts.length > 0 ? parts.join(", ") : "Geen";
}

function buildKpiCards(perDay: DailyData[], opts: PrintOverviewConfig["options"]): KpiCard[] {
  const cards: KpiCard[] = [];
  if (opts.kinds.ambulance) {
    const trips = perDay.flatMap((d) => d.ambulance);
    const open = trips.filter((t) => isOpenStatus(t.status)).length;
    const customers = trips.reduce((s, t) => s + (t.ambulance_trip_customers?.length ?? 0), 0);
    cards.push({
      label: "Ambulanceritten",
      value: fmt(trips.length),
      unit: trips.length === 1 ? "rit" : "ritten",
      corner: `${fmt(customers)} klanten`,
      footnote: open === 0 ? "Alles afgerond" : `${open} nog open`,
      accent: SOL.neg,
    });
  }
  if (opts.kinds.droogijs) {
    const orders = perDay.flatMap((d) => d.dryIce);
    const kg = dryIceKg(orders);
    const open = orders.filter((o) => isOpenStatus(o.status)).length;
    cards.push({
      label: "Droogijs",
      value: fmt(kg),
      unit: "kg",
      corner: `${orders.length} ${orders.length === 1 ? "order" : "orders"}`,
      footnote: open === 0 ? "Alles afgerond" : `${open} nog open`,
      accent: SOL.lightBlue,
    });
  }
  if (opts.kinds.taken) {
    const tasks = perDay.flatMap((d) => d.tasks);
    const open = tasks.filter((t) => isOpenStatus(t.status)).length;
    cards.push({
      label: "Taken",
      value: fmt(tasks.length),
      unit: tasks.length === 1 ? "taak" : "taken",
      footnote: open === 0 ? "Alles afgerond" : `${open} nog open`,
      accent: SOL.blue,
    });
  }
  if (opts.kinds.afwezig) {
    const uniquePeople = new Set(perDay.flatMap((d) => d.timeOff.map((t) => t.profile_id || t.id))).size;
    cards.push({
      label: "Afwezig",
      value: fmt(uniquePeople),
      unit: uniquePeople === 1 ? "persoon" : "personen",
      footnote: "Verlof / afwezigheid",
      accent: SOL.pos,
    });
  }
  return cards.slice(0, 4);
}

/**
 * Genereert een strakke, in SOL Group-huisstijl vormgegeven PDF van het week- of dagoverzicht,
 * volledig afgestemd op de gekozen onderdelen en detailopties uit de afdrukdialoog.
 */
export async function buildDailyOverviewPdf(input: DailyOverviewPdfInput): Promise<{ report: SolReport; filename: string }> {
  const now = input.generatedAt ?? new Date();
  const isWeek = input.config.scope === "week";
  const displayDays = resolvePdfDays(input);
  const perDay = displayDays.map((d) => sliceDay(input.data, d));
  const opts = input.config.options;

  const firstDay = displayDays[0] ?? input.selectedDay;
  const lastDay = displayDays[displayDays.length - 1] ?? firstDay;
  const weekNum = getISOWeek(parseDay(firstDay));
  const locText = input.location === "Alle" ? "Alle vestigingen" : `SOL ${input.location}`;

  const title = isWeek
    ? `Weekoverzicht · Week ${weekNum}`
    : `Dagoverzicht · ${capitalize(dayLabel(firstDay, "EEEE d MMMM yyyy"))}`;
  const periodLabel = isWeek
    ? `${dayLabel(firstDay, "d MMM")} - ${dayLabel(lastDay, "d MMM yyyy")}`
    : `${dayLabel(firstDay, "d MMMM yyyy")} · Wk ${weekNum}`;
  const subtitleParts = [periodLabel, locText, input.activeFilterNote?.trim() || ""].filter(Boolean);

  const rep = await new SolReport({
    orientation: isWeek ? "landscape" : "portrait",
    runningTitle: isWeek ? `SOL Weekoverzicht · Wk ${weekNum}` : `SOL Dagoverzicht · ${dayLabel(firstDay, "d MMM yyyy")}`,
    runningRight: locText,
    generatedAt: now,
  }).init();

  rep.corporateBanner(title, subtitleParts.join("  ·  "), [
    ["Periode", periodLabel],
    ["Vestiging", locText],
    ["Onderdelen", buildSelectedPartsLabel(input)],
    ["Aangemaakt", fmtDateTime(now)],
  ]);

  const kpis = buildKpiCards(perDay, opts);
  if (kpis.length > 0) {
    rep.kpiRow(kpis);
  }

  // Optioneel: Nog open van eerdere dagen
  if (input.config.showBacklog && input.backlog.length > 0) {
    rep.section("Nog open van eerdere dagen", `${input.backlog.length} openstaand`, 22);
    autoTable(rep.doc, {
      startY: rep.y,
      margin: { left: MARGIN, right: MARGIN, bottom: 18 },
      head: [["Datum", "Soort", "Omschrijving", "Details"]],
      body: input.backlog.map((item) => [
        safe(dayLabel(item.day, "EEE d MMM")),
        safe(KIND_META[item.kind].label),
        safe(item.title),
        safe(item.detail || "-"),
      ]),
      theme: "grid",
      styles: { font: "helvetica", fontSize: 7.8, cellPadding: 2.2, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.2 },
      headStyles: { fillColor: SOL.neg, textColor: SOL.white, fontStyle: "bold", fontSize: 7.8 },
      alternateRowStyles: { fillColor: SOL.zebra },
      columnStyles: {
        0: { cellWidth: 26, fontStyle: "bold" },
        1: { cellWidth: 26 },
        2: { cellWidth: "auto" },
        3: { cellWidth: 42 },
      },
    });
    rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
  }

  // Optioneel: Vulprioriteit
  if (input.canViewFill && input.config.showFillPlanning && input.fillPlan) {
    const fillRows: string[][] = [];
    for (const day of displayDays) {
      for (const entry of dailyFillLocations(input.fillPlan, day, input.location)) {
        if (entry.fill.cylinders > 0 || entry.fill.bundles > 0) {
          const parts = [
            entry.fill.cylinders > 0 ? `${fmt(entry.fill.cylinders)} cilinders` : "",
            entry.fill.bundles > 0 ? `${fmt(entry.fill.bundles)} bundels` : "",
          ].filter(Boolean);
          fillRows.push([
            safe(capitalize(dayLabel(day, "EEE d MMM"))),
            safe(`SOL ${entry.location}`),
            safe(parts.join(" · ")),
          ]);
        }
      }
    }
    if (fillRows.length > 0) {
      rep.section("Vulprioriteit", `${fillRows.length} ${fillRows.length === 1 ? "dagadvies" : "dagadviezen"}`, 22);
      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [["Dag", "Vestiging", "Te vullen (advies)"]],
        body: fillRows,
        theme: "grid",
        styles: { font: "helvetica", fontSize: 7.8, cellPadding: 2.2, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.2 },
        headStyles: { fillColor: SOL.blue, textColor: SOL.white, fontStyle: "bold", fontSize: 7.8 },
        alternateRowStyles: { fillColor: SOL.zebra },
        columnStyles: { 0: { cellWidth: 34, fontStyle: "bold" }, 1: { cellWidth: 36 } },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
    }
  }

  // Hoofdinhoud: Weekoverzicht als liggend raster óf Dagoverzicht per sectie
  const visibleKinds = KIND_ORDER.filter(
    (kind) =>
      opts.kinds[kind] &&
      perDay.some((d) =>
        kind === "ambulance"
          ? d.ambulance.length > 0
          : kind === "droogijs"
            ? d.dryIce.length > 0
            : kind === "taken"
              ? d.tasks.length > 0
              : d.timeOff.length > 0,
      ),
  );

  if (isWeek) {
    if (visibleKinds.length > 0) {
      rep.section("Planning per dag", `${displayDays.length} dagen`, 30);
      const labelColW = 30;
      const dayColW = (rep.contentW - labelColW) / Math.max(displayDays.length, 1);
      const todayColIndex = displayDays.indexOf(input.today);
      const fontSize = displayDays.length > 5 ? 6.8 : 7.4;

      const headRow = [
        "Soort werk",
        ...displayDays.map((day) => {
          const name = capitalize(dayLabel(day, "EEEE"));
          const date = dayLabel(day, "d MMM");
          return safe(day === input.today ? `${name}\n${date} (vandaag)` : `${name}\n${date}`);
        }),
      ];

      const bodyRows = visibleKinds.map((kind) => [
        safe(`${KIND_META[kind].label}\n${weekRowSummary(kind, perDay)}`),
        ...perDay.map((dayData) => safe(formatWeekCell(kind, dayData, opts))),
      ]);

      const columnStyles: Record<number, any> = {
        0: { cellWidth: labelColW, fontStyle: "bold", fillColor: SOL.panel, textColor: SOL.navy },
      };
      displayDays.forEach((_, idx) => {
        columnStyles[idx + 1] = { cellWidth: dayColW };
      });

      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [headRow],
        body: bodyRows,
        theme: "grid",
        showHead: "everyPage",
        styles: {
          font: "helvetica",
          fontSize,
          cellPadding: { top: 2.4, right: 2.2, bottom: 2.4, left: 2.4 },
          textColor: SOL.text,
          lineColor: SOL.border,
          lineWidth: 0.22,
          valign: "top",
          overflow: "linebreak",
        },
        headStyles: {
          fillColor: SOL.blue,
          textColor: SOL.white,
          fontStyle: "bold",
          fontSize: displayDays.length > 5 ? 7.4 : 8.0,
          cellPadding: { top: 2.8, right: 2.2, bottom: 2.8, left: 2.4 },
          valign: "middle",
        },
        columnStyles,
        didParseCell: (hook) => {
          if (hook.section === "head" && todayColIndex >= 0 && hook.column.index === todayColIndex + 1) {
            hook.cell.styles.fillColor = SOL.cobalt;
          }
          if (hook.section === "body") {
            const kind = visibleKinds[hook.row.index];
            if (hook.column.index === 0) {
              hook.cell.styles.fillColor = KIND_TINT[kind];
              hook.cell.styles.cellPadding = { top: 2.6, right: 2.2, bottom: 2.6, left: 3.8 };
            } else if (todayColIndex >= 0 && hook.column.index === todayColIndex + 1) {
              hook.cell.styles.fillColor = [244, 248, 253];
            } else if (hook.cell.text.length === 1 && hook.cell.text[0] === "-") {
              hook.cell.styles.textColor = SOL.muted;
            }
          }
        },
        didDrawCell: (hook) => {
          const { doc } = rep;
          if (hook.section === "head" && todayColIndex >= 0 && hook.column.index === todayColIndex + 1) {
            // SOL-gouden accentlijn boven de kolom van vandaag
            doc.setFillColor(SOL.gold[0], SOL.gold[1], SOL.gold[2]);
            doc.rect(hook.cell.x, hook.cell.y, hook.cell.width, 1.3, "F");
          }
          if (hook.section === "body" && hook.column.index === 0) {
            const kind = visibleKinds[hook.row.index];
            const accent = KIND_RGB[kind];
            doc.setFillColor(accent[0], accent[1], accent[2]);
            doc.rect(hook.cell.x, hook.cell.y, 1.4, hook.cell.height, "F");
          }
        },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 4;
    }
  } else {
    // Dagoverzicht: aparte genummerde secties per gekozen soort
    const dayData = perDay[0] ?? input.data;
    if (opts.kinds.ambulance && dayData.ambulance.length > 0) {
      rep.section("Ambulanceritten", `${dayData.ambulance.length} ${dayData.ambulance.length === 1 ? "rit" : "ritten"}`, 26);
      const head = ["Rit & status"];
      if (opts.ambulanceCylinders) head.push("Klaar te zetten cilinders");
      if (opts.ambulanceCustomerNumbers || opts.ambulanceCustomerNames) {
        head.push(opts.ambulanceCustomerNumbers && !opts.ambulanceCustomerNames ? "Klantnummers" : "Klanten");
      }
      if (opts.ambulanceNotes) head.push("Opmerkingen");

      const body = dayData.ambulance.map((trip) => {
        const count = trip.ambulance_trip_customers?.length ?? 0;
        const row: string[] = [
          safe(`Rit · ${count} ${count === 1 ? "klant" : "klanten"}\n${STATUS_SHORT[trip.status] ?? trip.status}`),
        ];
        if (opts.ambulanceCylinders) {
          const cyls = ambulanceCylinders(trip);
          row.push(safe(cyls.length > 0 ? cyls.map((c) => `${c.label}: ${c.count}x`).join("\n") : "-"));
        }
        if (opts.ambulanceCustomerNumbers || opts.ambulanceCustomerNames) {
          const customers = (trip.ambulance_trip_customers ?? [])
            .filter((c) => c.customer_number?.trim() || c.customer_name?.trim())
            .map((c) => {
              const parts = [
                opts.ambulanceCustomerNumbers ? c.customer_number?.trim() : "",
                opts.ambulanceCustomerNames ? c.customer_name?.trim() : "",
              ].filter(Boolean);
              return parts.join("  ");
            })
            .filter(Boolean);
          row.push(safe(customers.length > 0 ? customers.join("\n") : "-"));
        }
        if (opts.ambulanceNotes) {
          row.push(safe(trip.notes?.trim() || "-"));
        }
        return row;
      });

      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [head],
        body,
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8.0, cellPadding: 2.6, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.22, valign: "top" },
        headStyles: { fillColor: SOL.neg, textColor: SOL.white, fontStyle: "bold" },
        alternateRowStyles: { fillColor: SOL.zebra },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
    }

    if (opts.kinds.droogijs && dayData.dryIce.length > 0) {
      rep.section("Droogijs", `${fmt(dryIceKg(dayData.dryIce))} kg`, 24);
      const head = ["Klant", "Gewicht", ...(opts.dryIceDetails ? ["Verpakking"] : []), "Status", ...(opts.dryIceNotes ? ["Opmerkingen"] : [])];
      const body = dayData.dryIce.map((o) => {
        const boxes = dryIceBoxes(o);
        const det = [o.dry_ice_packaging?.name, boxes ? `${boxes}x` : null].filter(Boolean).join(" · ") || "-";
        return [
          safe(o.customer_name),
          safe(`${o.quantity_kg} kg`),
          ...(opts.dryIceDetails ? [safe(det)] : []),
          safe(STATUS_SHORT[o.status] ?? o.status),
          ...(opts.dryIceNotes ? [safe(o.notes?.trim() || "-")] : []),
        ];
      });
      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [head],
        body,
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8.0, cellPadding: 2.5, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.22, valign: "top" },
        headStyles: { fillColor: SOL.lightBlue, textColor: SOL.white, fontStyle: "bold" },
        alternateRowStyles: { fillColor: SOL.zebra },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
    }

    if (opts.kinds.taken && dayData.tasks.length > 0) {
      rep.section("Taken", `${dayData.tasks.length} ${dayData.tasks.length === 1 ? "taak" : "taken"}`, 24);
      const head = ["Taak", ...(opts.taskAssignee ? ["Medewerker"] : []), "Status", ...(opts.taskNotes ? ["Opmerkingen"] : [])];
      const body = dayData.tasks.map((t) => [
        safe(taskTitle(t)),
        ...(opts.taskAssignee ? [safe(t.assignee_name || "-")] : []),
        safe(STATUS_SHORT[t.status] ?? t.status),
        ...(opts.taskNotes ? [safe(t.notes?.trim() || "-")] : []),
      ]);
      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [head],
        body,
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8.0, cellPadding: 2.5, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.22, valign: "top" },
        headStyles: { fillColor: SOL.blue, textColor: SOL.white, fontStyle: "bold" },
        alternateRowStyles: { fillColor: SOL.zebra },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
    }

    if (opts.kinds.afwezig && dayData.timeOff.length > 0) {
      rep.section("Afwezigheid", `${dayData.timeOff.length} ${dayData.timeOff.length === 1 ? "medewerker" : "medewerkers"}`, 20);
      autoTable(rep.doc, {
        startY: rep.y,
        margin: { left: MARGIN, right: MARGIN, bottom: 18 },
        head: [["Medewerker", "Type", "Periode"]],
        body: dayData.timeOff.map((t) => [
          safe(t.profiles?.full_name || "Medewerker"),
          safe(t.time_off_types?.name || "Verlof"),
          safe(`${dayLabel(t.start_date, "d MMM")} - ${dayLabel(t.end_date, "d MMM yyyy")}`),
        ]),
        theme: "grid",
        styles: { font: "helvetica", fontSize: 8.0, cellPadding: 2.5, textColor: SOL.text, lineColor: SOL.border, lineWidth: 0.22 },
        headStyles: { fillColor: SOL.pos, textColor: SOL.white, fontStyle: "bold" },
        alternateRowStyles: { fillColor: SOL.zebra },
      });
      rep.y = ((rep.doc as any).lastAutoTable?.finalY ?? rep.y) + 5;
    }
  }

  const locSlug = input.location === "Alle" ? "" : `_${slugify(input.location)}`;
  const filename = isWeek
    ? `Weekoverzicht_Wk${String(weekNum).padStart(2, "0")}_${firstDay}${locSlug}.pdf`
    : `Dagoverzicht_${firstDay}${locSlug}.pdf`;

  return { report: rep, filename };
}

export async function exportDailyOverviewPdf(input: DailyOverviewPdfInput): Promise<string> {
  const { report, filename } = await buildDailyOverviewPdf(input);
  report.save(filename);
  return filename;
}
