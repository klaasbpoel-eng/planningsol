import { useState, type ReactNode } from "react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { Ambulance, CheckCircle2, ChevronDown, ClipboardList, Clock, Palmtree, Play, Plus, Ruler, Snowflake, XCircle, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  dryIceKg, isNewSince, isOverdue, parseDay, splitLongList, taskTitle,
  type AmbulanceTrip, type BacklogTable, type DailyData, type DailyKind, type DryIceOrder, type TaskItem, type TimeOffItem,
} from "@/lib/dailyOverview";
import type { WeekGridOptions } from "./DailyWeekGrid";

export const STATUS_LABELS: Record<string, string> = {
  pending: "Gepland",
  in_progress: "Bezig",
  completed: "Afgerond",
  cancelled: "Geannuleerd",
};

export const STATUS_OPTIONS: { value: string; icon: LucideIcon }[] = [
  { value: "pending", icon: Clock },
  { value: "in_progress", icon: Play },
  { value: "completed", icon: CheckCircle2 },
  { value: "cancelled", icon: XCircle },
];

export const KIND_META: Record<DailyKind, { label: string; icon: LucideIcon; text: string; bar: string }> = {
  ambulance: { label: "Ambulance", icon: Ambulance, text: "text-destructive", bar: "border-t-destructive" },
  droogijs: { label: "Droogijs", icon: Snowflake, text: "text-dryice", bar: "border-t-dryice" },
  taken: { label: "Taken", icon: ClipboardList, text: "text-primary", bar: "border-t-primary" },
  afwezig: { label: "Afwezig", icon: Palmtree, text: "text-success", bar: "border-t-success" },
};

export const dayLabel = (day: string, pattern = "EEEE d MMMM") => format(parseDay(day), pattern, { locale: nl });

export interface DailyHandlers {
  now: Date;
  /** Tijdstip van het vorige bezoek; wat daarna is gewijzigd krijgt een stip. */
  newSince: number;
  seen: Set<string>;
  collapsed: Record<string, boolean>;
  toggleSection: (kind: DailyKind) => void;
  canAdd: boolean;
  canAddLeave: boolean;
  canApproveLeave: boolean;
  onAdd: (kind: DailyKind, day: string) => void;
  onOpen: (table: BacklogTable, id: string) => void;
  onStatus: (table: BacklogTable | "time_off_requests", id: string, next: string, previous: string) => void;
}

export function StatusControl({ status, onSelect }: { status: string; onSelect: (status: string) => void }) {
  const variant = status === "completed" ? "success" : status === "in_progress" ? "info" : status === "cancelled" ? "destructive" : "secondary";
  const label = STATUS_LABELS[status] || status;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Status ${label}, wijzigen`}
          onClick={(e) => e.stopPropagation()}
          className="shrink-0 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring print:pointer-events-none"
        >
          <Badge variant={variant} className="min-h-11 px-3 text-xs font-medium md:min-h-6 md:px-2.5">{label}</Badge>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        {STATUS_OPTIONS.map(({ value, icon: Icon }) => (
          <DropdownMenuItem key={value} onClick={() => onSelect(value)} className={cn("min-h-11 md:min-h-0", status === value && "bg-accent font-semibold")}>
            <Icon className="mr-2 h-4 w-4" /> {STATUS_LABELS[value]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function Section({ kind, count, summary, collapsed, onToggle, onAdd, children }: {
  kind: DailyKind; count: number; summary?: string; collapsed?: boolean; onToggle: () => void; onAdd?: () => void; children: ReactNode;
}) {
  const meta = KIND_META[kind];
  const Icon = meta.icon;
  return (
    <section className={cn("daily-section rounded-md border border-t-[3px] bg-muted/30 p-3", meta.bar)} aria-label={meta.label}>
      <div className="mb-2 flex items-center gap-2">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-1 text-left hover:bg-muted md:min-h-8"
        >
          <Icon className={cn("h-4 w-4 shrink-0", meta.text)} />
          <span className="text-sm font-semibold">{meta.label}</span>
          <span className="rounded-full bg-background px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground">{count}</span>
          {summary && <span className="truncate text-xs text-muted-foreground tabular-nums">{summary}</span>}
          <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform print:hidden", collapsed && "-rotate-90")} />
        </button>
        {onAdd && (
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 print:hidden md:h-8 md:w-8" onClick={onAdd} aria-label={`${meta.label} toevoegen`}>
            <Plus className="h-4 w-4" />
          </Button>
        )}
      </div>
      {!collapsed && <div className="space-y-2">{children}</div>}
    </section>
  );
}

function WorkCard({ table, id, status, date, label, item, handlers, accent, children }: {
  table: BacklogTable; id: string; status: string; date: string; label: string;
  item: { created_at?: string | null; updated_at?: string | null };
  handlers: DailyHandlers; accent?: string; children: ReactNode;
}) {
  const done = status === "completed";
  const overdue = isOverdue(date, status, handlers.now);
  const isNew = !handlers.seen.has(id) && isNewSince(item, handlers.newSince);
  const select = (next: string) => handlers.onStatus(table, id, next, status);
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          role="button"
          tabIndex={0}
          aria-label={`${label} openen`}
          onClick={() => handlers.onOpen(table, id)}
          onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); handlers.onOpen(table, id); } }}
          className={cn(
            "relative cursor-pointer rounded-md border border-border/90 bg-card p-3 shadow-[0_1px_2px_rgba(15,35,66,0.04)] transition-all duration-150 hover:border-primary/45 hover:shadow-[0_3px_10px_-3px_rgba(15,35,66,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            accent,
            status === "in_progress" && "border-dryice/50 bg-dryice/[0.03]",
            done && "border-success/35 bg-muted/45 shadow-none",
            status === "cancelled" && "opacity-60 shadow-none",
            overdue && "border-destructive/55 bg-destructive/[0.05]",
          )}
        >
          <div className="flex items-start gap-3">
            <button
              type="button"
              aria-label={done ? `${label} weer openzetten` : `${label} afronden`}
              aria-pressed={done}
              onClick={(e) => { e.stopPropagation(); select(done ? "pending" : "completed"); }}
              className={cn(
                "mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors print:hidden md:h-6 md:w-6",
                done ? "border-success bg-success text-success-foreground" : "border-muted-foreground/40 hover:border-primary",
              )}
            >
              {done && <CheckCircle2 className="h-4 w-4" />}
            </button>
            <div className={cn("min-w-0 flex-1", (done || status === "cancelled") && "text-muted-foreground line-through")}>{children}</div>
            <div className="flex shrink-0 items-center gap-2">
              {isNew && <span className="h-2 w-2 rounded-full bg-warning" role="img" aria-label="Nieuw of gewijzigd sinds je vorige bezoek" title="Nieuw of gewijzigd sinds je vorige bezoek" />}
              <StatusControl status={status} onSelect={select} />
            </div>
          </div>
          {overdue && <p className="mt-1.5 text-xs font-medium text-destructive print:hidden">Nog niet afgerond</p>}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {STATUS_OPTIONS.map(({ value, icon: Icon }) => (
          <ContextMenuItem key={value} onClick={() => select(value)} className={status === value ? "bg-accent font-semibold" : ""}>
            <Icon className="mr-2 h-4 w-4" /> {STATUS_LABELS[value]}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export function ambulanceCylinders(o: AmbulanceTrip): { label: string; count: number }[] {
  const model = o.model_5l === "any" ? "Laag / Hoog" : o.model_5l === "high" ? "Hoog" : o.model_5l === "low" ? "Laag" : o.model_5l || "std";
  return [
    { label: "2L 300 O2", count: o.cylinders_2l_300_o2 },
    { label: "2L 200 O2", count: o.cylinders_2l_200_o2 },
    { label: `5L O2 (${model})`, count: o.cylinders_5l_o2_integrated },
    { label: "1L Pindex O2", count: o.cylinders_1l_pindex_o2 },
    { label: "10L O2", count: o.cylinders_10l_o2_integrated },
    { label: "5L Lucht", count: o.cylinders_5l_air_integrated },
    { label: "2L Lucht", count: o.cylinders_2l_air_integrated },
  ].filter((c) => c.count > 0);
}

function AmbulanceCard({ trip, handlers, displayOptions }: { trip: AmbulanceTrip; handlers: DailyHandlers; displayOptions?: WeekGridOptions }) {
  const [expanded, setExpanded] = useState(false);
  const showCylinders = displayOptions ? displayOptions.ambulanceCylinders : true;
  const showNumbers = displayOptions ? displayOptions.ambulanceCustomerNumbers : true;
  const showNames = displayOptions ? displayOptions.ambulanceCustomerNames : true;
  const showNotes = displayOptions ? displayOptions.ambulanceNotes : true;
  const cylinders = showCylinders ? ambulanceCylinders(trip) : [];
  const customers = showNumbers || showNames ? (trip.ambulance_trip_customers ?? []) : [];
  const { shown, hidden } = expanded ? { shown: customers, hidden: 0 } : splitLongList(customers);
  return (
    <WorkCard table="ambulance_trips" id={trip.id} status={trip.status} date={trip.scheduled_date} label="Ambulancerit" item={trip} handlers={handlers}>
      <div className="text-sm font-semibold text-foreground">Ambulancerit</div>
      {showCylinders && (cylinders.length > 0 ? (
        <ul className="mt-1 space-y-0.5">
          {cylinders.map((c) => (
            <li key={c.label} className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-1">{c.label}{c.label.startsWith("5L O2") && <Ruler className="h-3 w-3 text-muted-foreground" />}</span>
              <span className="font-semibold tabular-nums">{c.count}×</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">Geen cilinders</p>)}
      {customers.length > 0 && (
        <div className="mt-2">
          <p className="text-xs font-medium text-muted-foreground">Klanten ({customers.length})</p>
          <ul className="mt-0.5">
            {shown.map((c) => (
              <li key={c.customer_number} className="text-xs text-muted-foreground">
                {showNumbers && <span className="mr-1 font-mono">{c.customer_number}</span>}
                {showNames && c.customer_name}
              </li>
            ))}
            {/* Bij afdrukken staat de volledige lijst erop. */}
            {!expanded && customers.slice(shown.length).map((c) => (
              <li key={c.customer_number} className="hidden text-xs text-muted-foreground print:list-item">
                {showNumbers && <span className="mr-1 font-mono">{c.customer_number}</span>}
                {showNames && c.customer_name}
              </li>
            ))}
          </ul>
          {(hidden > 0 || expanded) && (
            <button
              type="button"
              className="mt-1 text-xs font-medium text-primary underline-offset-2 hover:underline print:hidden"
              onClick={(e) => { e.stopPropagation(); setExpanded((v) => !v); }}
            >
              {expanded ? "Minder tonen" : `+${hidden} meer`}
            </button>
          )}
        </div>
      )}
      {showNotes && trip.notes && <p className="mt-1.5 border-t pt-1.5 text-xs italic text-muted-foreground">{trip.notes}</p>}
    </WorkCard>
  );
}

export const dryIceBoxes = (o: DryIceOrder) =>
  o.box_count || (o.dry_ice_packaging?.capacity_kg ? Math.ceil(o.quantity_kg / o.dry_ice_packaging.capacity_kg) : null);

function DryIceCard({ order, handlers, displayOptions }: { order: DryIceOrder; handlers: DailyHandlers; displayOptions?: WeekGridOptions }) {
  const showDetails = displayOptions ? displayOptions.dryIceDetails : true;
  const showNotes = displayOptions ? displayOptions.dryIceNotes : true;
  const boxes = showDetails ? dryIceBoxes(order) : null;
  return (
    <WorkCard table="dry_ice_orders" id={order.id} status={order.status} date={order.scheduled_date} label={order.customer_name} item={order} handlers={handlers}>
      <div className="truncate text-sm font-semibold text-foreground">{order.customer_name}</div>
      <div className="mt-0.5 text-sm text-muted-foreground tabular-nums">
        {order.quantity_kg} kg{showDetails && order.dry_ice_packaging?.name ? ` · ${order.dry_ice_packaging.name}` : ""}{boxes ? ` · ${boxes}×` : ""}
      </div>
      {showNotes && order.notes && <p className="mt-1.5 text-xs italic text-muted-foreground">{order.notes}</p>}
    </WorkCard>
  );
}

function TaskCard({ task, handlers, displayOptions }: { task: TaskItem; handlers: DailyHandlers; displayOptions?: WeekGridOptions }) {
  const showAssignee = displayOptions ? displayOptions.taskAssignee : true;
  const showNotes = displayOptions ? displayOptions.taskNotes : false;
  const accent = task.priority === "high" ? "border-destructive/40" : undefined;
  return (
    <WorkCard table="tasks" id={task.id} status={task.status} date={task.due_date} label={taskTitle(task)} item={task} handlers={handlers} accent={accent}>
      <div className="text-sm font-semibold text-foreground">{taskTitle(task)}</div>
      {task.title && task.task_types?.name && <div className="mt-0.5 text-sm text-muted-foreground">{task.title}</div>}
      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {task.start_time && (
          <span className="inline-flex items-center gap-1 font-mono">
            <Clock className="h-3 w-3" />{task.start_time.slice(0, 5)}{task.end_time && ` – ${task.end_time.slice(0, 5)}`}
          </span>
        )}
        {showAssignee && task.assignee_name && <span>{task.assignee_name}</span>}
        {task.priority === "high" && <span className="font-medium text-destructive">Hoge prioriteit</span>}
      </div>
      {showNotes && task.notes && <p className="mt-1.5 text-xs italic text-muted-foreground">{task.notes}</p>}
    </WorkCard>
  );
}

const dayPart = (t: TimeOffItem) => (t.day_part && t.day_part !== "full_day" ? (t.day_part === "morning" ? "ochtend" : "middag") : "");

/** Afwezigheid als één compacte regel boven de dag in plaats van een eigen kolom. */
export function AbsenceLine({ items, day, handlers }: { items: TimeOffItem[]; day: string; handlers: DailyHandlers }) {
  if (items.length === 0 && !handlers.canAddLeave) return null;
  const Icon = KIND_META.afwezig.icon;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm" aria-label="Afwezig">
      <Icon className={cn("h-4 w-4 shrink-0", KIND_META.afwezig.text)} />
      <span className="font-semibold">Afwezig: {items.length}</span>
      {items.length === 0 && <span className="text-muted-foreground">niemand</span>}
      {items.map((t) => (
        <Popover key={t.id}>
          <PopoverTrigger asChild>
            <button type="button" className={cn("rounded-full border px-2.5 py-1 text-xs hover:bg-muted", t.status === "pending" && "border-warning")}>
              {t.profiles?.full_name || "Medewerker"}
              {dayPart(t) && <span className="text-muted-foreground"> · {dayPart(t)}</span>}
              {t.status === "pending" && <span className="font-medium text-warning"> · in afwachting</span>}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-64 space-y-2 p-3 text-sm">
            <div className="font-medium">{t.profiles?.full_name || "Medewerker"}</div>
            <div className="text-xs text-muted-foreground">
              {t.time_off_types?.name || "Verlof"}{dayPart(t) && ` (${dayPart(t)})`}
              <br />
              {dayLabel(t.start_date, "d MMM")} – {dayLabel(t.end_date, "d MMM yyyy")}
            </div>
            {handlers.canApproveLeave && (
              <div className="flex flex-wrap gap-2 pt-1">
                {t.status !== "approved" && <Button size="sm" onClick={() => handlers.onStatus("time_off_requests", t.id, "approved", t.status)}>Goedkeuren</Button>}
                {t.status !== "rejected" && <Button size="sm" variant="outline" onClick={() => handlers.onStatus("time_off_requests", t.id, "rejected", t.status)}>Afwijzen</Button>}
              </div>
            )}
          </PopoverContent>
        </Popover>
      ))}
      {handlers.canAddLeave && (
        <Button variant="ghost" size="sm" className="ml-auto h-8 gap-1 print:hidden" onClick={() => handlers.onAdd("afwezig", day)}>
          <Plus className="h-4 w-4" /> Afwezigheid
        </Button>
      )}
    </div>
  );
}

/** Alles van één dag: afwezigheid als regel en het werk in kolommen die de breedte vullen. */
export function DayBlock({ day, data, handlers, displayOptions }: { day: string; data: DailyData; handlers: DailyHandlers; displayOptions?: WeekGridOptions }) {
  const add = (kind: DailyKind) => (handlers.canAdd ? () => handlers.onAdd(kind, day) : undefined);
  const showAmbulance = (!displayOptions || displayOptions.kinds.ambulance) && data.ambulance.length > 0;
  const showDryIce = (!displayOptions || displayOptions.kinds.droogijs) && data.dryIce.length > 0;
  const showTasks = (!displayOptions || displayOptions.kinds.taken) && data.tasks.length > 0;
  const showAbsence = !displayOptions || displayOptions.kinds.afwezig;
  const hasWork = showAmbulance || showDryIce || showTasks;
  return (
    <div className="space-y-3">
      {showAbsence && <AbsenceLine items={data.timeOff} day={day} handlers={handlers} />}
      {hasWork && (
        <div className="daily-sections grid items-start gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))]">
          {showAmbulance && (
            <Section kind="ambulance" count={data.ambulance.length} collapsed={displayOptions ? false : handlers.collapsed.ambulance} onToggle={() => handlers.toggleSection("ambulance")} onAdd={add("ambulance")}>
              {data.ambulance.map((o) => <AmbulanceCard key={o.id} trip={o} handlers={handlers} displayOptions={displayOptions} />)}
            </Section>
          )}
          {showDryIce && (
            <Section kind="droogijs" count={data.dryIce.length} summary={`${dryIceKg(data.dryIce)} kg`} collapsed={displayOptions ? false : handlers.collapsed.droogijs} onToggle={() => handlers.toggleSection("droogijs")} onAdd={add("droogijs")}>
              {data.dryIce.map((o) => <DryIceCard key={o.id} order={o} handlers={handlers} displayOptions={displayOptions} />)}
            </Section>
          )}
          {showTasks && (
            <Section kind="taken" count={data.tasks.length} collapsed={displayOptions ? false : handlers.collapsed.taken} onToggle={() => handlers.toggleSection("taken")} onAdd={add("taken")}>
              {data.tasks.map((t) => <TaskCard key={t.id} task={t} handlers={handlers} displayOptions={displayOptions} />)}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
