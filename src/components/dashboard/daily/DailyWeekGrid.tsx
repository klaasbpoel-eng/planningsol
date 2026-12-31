import { useMemo, useState } from "react";
import { CheckCircle2, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  dryIceKg, isOpenStatus, parseDay, shiftDay, sliceDay, splitLongList, taskTitle,
  type BacklogTable, type DailyData, type DailyKind,
} from "@/lib/dailyOverview";
import { KIND_META, ambulanceCylinders, dayLabel, dryIceBoxes } from "./DailyCards";

export interface WeekGridOptions {
  kinds: Record<DailyKind, boolean>;
  showCellSummary: boolean;
  showWeekend: boolean;
  ambulanceCylinders: boolean;
  ambulanceCustomerNumbers: boolean;
  ambulanceCustomerNames: boolean;
  ambulanceNotes: boolean;
  dryIceDetails: boolean;
  dryIceNotes: boolean;
  taskAssignee: boolean;
  taskNotes: boolean;
}

export const WEEK_GRID_OPTIONS_KEY = "vandaag-weekoverzicht-opties";

export const DEFAULT_WEEK_GRID_OPTIONS: WeekGridOptions = {
  kinds: { ambulance: true, droogijs: true, taken: true, afwezig: true },
  showCellSummary: true,
  showWeekend: false,
  ambulanceCylinders: true,
  ambulanceCustomerNumbers: true,
  ambulanceCustomerNames: true,
  ambulanceNotes: false,
  dryIceDetails: true,
  dryIceNotes: false,
  taskAssignee: true,
  taskNotes: false,
};

export const COMPACT_WEEK_GRID_OPTIONS: WeekGridOptions = {
  ...DEFAULT_WEEK_GRID_OPTIONS,
  ambulanceCylinders: false,
  ambulanceCustomerNumbers: false,
  ambulanceCustomerNames: false,
  ambulanceNotes: false,
  dryIceDetails: false,
  dryIceNotes: false,
  taskAssignee: false,
  taskNotes: false,
};

export const FULL_WEEK_GRID_OPTIONS: WeekGridOptions = {
  ...DEFAULT_WEEK_GRID_OPTIONS,
  ambulanceCylinders: true,
  ambulanceCustomerNumbers: true,
  ambulanceCustomerNames: true,
  ambulanceNotes: true,
  dryIceDetails: true,
  dryIceNotes: true,
  taskAssignee: true,
  taskNotes: true,
};

const KIND_ACCENT: Record<
  DailyKind,
  {
    rowBorder: string;
    iconBg: string;
    cardBorder: string;
    pillActive: string;
  }
> = {
  ambulance: {
    rowBorder: "border-l-[3px] border-l-destructive",
    iconBg: "bg-destructive/10 dark:bg-destructive/20",
    cardBorder: "border-l-[3px] border-l-destructive/75",
    pillActive: "border-destructive/35 bg-destructive/10 text-foreground",
  },
  droogijs: {
    rowBorder: "border-l-[3px] border-l-dryice",
    iconBg: "bg-dryice/15 dark:bg-dryice/25",
    cardBorder: "border-l-[3px] border-l-dryice/80",
    pillActive: "border-dryice/40 bg-dryice/12 text-foreground",
  },
  taken: {
    rowBorder: "border-l-[3px] border-l-primary",
    iconBg: "bg-primary/10 dark:bg-primary/20",
    cardBorder: "border-l-[3px] border-l-primary/75",
    pillActive: "border-primary/40 bg-primary/10 text-foreground",
  },
  afwezig: {
    rowBorder: "border-l-[3px] border-l-success",
    iconBg: "bg-success/12 dark:bg-success/20",
    cardBorder: "border-l-[3px] border-l-success/75",
    pillActive: "border-success/40 bg-success/12 text-foreground",
  },
};

export function loadWeekGridOptions(): WeekGridOptions {
  try {
    const raw = localStorage.getItem(WEEK_GRID_OPTIONS_KEY);
    if (!raw) return DEFAULT_WEEK_GRID_OPTIONS;
    const parsed = JSON.parse(raw) as Partial<WeekGridOptions>;
    return {
      ...DEFAULT_WEEK_GRID_OPTIONS,
      ...parsed,
      kinds: {
        ...DEFAULT_WEEK_GRID_OPTIONS.kinds,
        ...(parsed.kinds ?? {}),
      },
    };
  } catch {
    return DEFAULT_WEEK_GRID_OPTIONS;
  }
}

function saveWeekGridOptions(options: WeekGridOptions) {
  try {
    localStorage.setItem(WEEK_GRID_OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // ignore storage quota errors
  }
}

export function optionsEqual(a: WeekGridOptions, b: WeekGridOptions): boolean {
  return (
    a.showCellSummary === b.showCellSummary &&
    a.showWeekend === b.showWeekend &&
    a.ambulanceCylinders === b.ambulanceCylinders &&
    a.ambulanceCustomerNumbers === b.ambulanceCustomerNumbers &&
    a.ambulanceCustomerNames === b.ambulanceCustomerNames &&
    a.ambulanceNotes === b.ambulanceNotes &&
    a.dryIceDetails === b.dryIceDetails &&
    a.dryIceNotes === b.dryIceNotes &&
    a.taskAssignee === b.taskAssignee &&
    a.taskNotes === b.taskNotes &&
    a.kinds.ambulance === b.kinds.ambulance &&
    a.kinds.droogijs === b.kinds.droogijs &&
    a.kinds.taken === b.kinds.taken &&
    a.kinds.afwezig === b.kinds.afwezig
  );
}

interface CustomerTag { number: string; name: string }
interface CylinderItem { label: string; count: number }
interface CellItem {
  id: string;
  table?: BacklogTable;
  text: string;
  badge?: string | null;
  subtext?: string | null;
  notes?: string | null;
  status?: string;
  cylinders?: CylinderItem[];
  customers?: CustomerTag[];
}

function cellItems(kind: DailyKind, data: DailyData, options: WeekGridOptions): CellItem[] {
  if (kind === "ambulance") {
    return data.ambulance.map((o) => {
      const customers = (o.ambulance_trip_customers ?? [])
        .filter((c) => c.customer_number?.trim() || c.customer_name?.trim())
        .map((c) => ({ number: c.customer_number?.trim() || "", name: c.customer_name?.trim() || "" }));
      const count = o.ambulance_trip_customers?.length ?? 0;
      return {
        id: o.id,
        table: "ambulance_trips",
        status: o.status,
        text: `Rit · ${count} ${count === 1 ? "klant" : "klanten"}`,
        cylinders: options.ambulanceCylinders ? ambulanceCylinders(o) : undefined,
        customers: options.ambulanceCustomerNumbers || options.ambulanceCustomerNames ? customers : undefined,
        notes: options.ambulanceNotes ? o.notes : null,
      };
    });
  }
  if (kind === "droogijs") {
    return data.dryIce.map((o) => {
      const boxes = dryIceBoxes(o);
      const detailParts = [
        o.dry_ice_packaging?.name,
        boxes ? `${boxes}×` : null,
      ].filter(Boolean);
      return {
        id: o.id,
        table: "dry_ice_orders",
        status: o.status,
        text: `${o.customer_name} · ${o.quantity_kg} kg`,
        subtext: options.dryIceDetails && detailParts.length > 0 ? detailParts.join(" · ") : null,
        notes: options.dryIceNotes ? o.notes : null,
      };
    });
  }
  if (kind === "taken") {
    return data.tasks.map((t) => ({
      id: t.id,
      table: "tasks",
      status: t.status,
      text: taskTitle(t),
      subtext: options.taskAssignee ? t.assignee_name : null,
      notes: options.taskNotes ? t.notes : null,
    }));
  }
  return data.timeOff.map((t) => ({
    id: t.id,
    text: t.profiles?.full_name || "Medewerker",
    subtext: t.time_off_types?.name ?? null,
  }));
}

function weekRowTotal(kind: DailyKind, perDay: DailyData[]): string {
  if (kind === "ambulance") {
    const trips = perDay.reduce((sum, d) => sum + d.ambulance.length, 0);
    return `${trips} ${trips === 1 ? "rit" : "ritten"}`;
  }
  if (kind === "droogijs") {
    const kg = perDay.reduce((sum, d) => sum + dryIceKg(d.dryIce), 0);
    return `${kg.toLocaleString("nl-NL")} kg`;
  }
  if (kind === "taken") {
    const tasks = perDay.reduce((sum, d) => sum + d.tasks.length, 0);
    return `${tasks} ${tasks === 1 ? "taak" : "taken"}`;
  }
  const uniquePeople = new Set(perDay.flatMap((d) => d.timeOff.map((t) => t.profile_id || t.id))).size;
  return `${uniquePeople} ${uniquePeople === 1 ? "persoon" : "personen"}`;
}

function cylinderDotColor(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes("lucht")) return "bg-slate-400 dark:bg-slate-300";
  if (lower.includes("300")) return "bg-sky-500";
  return "bg-[#1c4a81] dark:bg-sol-sky";
}

const KINDS: DailyKind[] = ["ambulance", "droogijs", "taken", "afwezig"];

function OptionRow({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <Label htmlFor={id} className="cursor-pointer text-xs font-normal text-foreground">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} className="scale-90" />
    </div>
  );
}

/** Week in één oogopslag: dagen als kolommen, soorten werk als rijen, met flexibele weergave-opties. */
export function DailyWeekGrid({ days, data, today, onOpenDay, onOpenItem, printing, overrideOptions }: {
  days: string[]; data: DailyData; today: string; onOpenDay: (day: string) => void;
  onOpenItem: (table: BacklogTable, id: string) => void; printing?: boolean;
  overrideOptions?: WeekGridOptions;
}) {
  const [storedOptions, setStoredOptions] = useState<WeekGridOptions>(() => loadWeekGridOptions());
  const options = overrideOptions ?? storedOptions;

  const updateOptions = (updater: (prev: WeekGridOptions) => WeekGridOptions) => {
    setStoredOptions((prev) => {
      const next = updater(prev);
      saveWeekGridOptions(next);
      return next;
    });
  };

  const applyPreset = (preset: WeekGridOptions) => {
    setStoredOptions((prev) => {
      // Keep currently toggled kinds when switching detail presets so user's row filter stays intact.
      const next = { ...preset, kinds: { ...prev.kinds }, showWeekend: prev.showWeekend };
      saveWeekGridOptions(next);
      return next;
    });
  };

  const displayDays = useMemo(() => {
    if (!options.showWeekend || days.length === 0) return days;
    const monday = days[0];
    return Array.from({ length: 7 }, (_, i) => shiftDay(monday, i));
  }, [days, options.showWeekend]);

  const perDay = useMemo(() => displayDays.map((day) => sliceDay(data, day)), [displayDays, data]);
  const availableKinds = useMemo(
    () => KINDS.filter((kind) => perDay.some((d) => cellItems(kind, d, DEFAULT_WEEK_GRID_OPTIONS).length > 0)),
    [perDay],
  );
  const visibleRows = useMemo(
    () => availableKinds.filter((kind) => options.kinds[kind]),
    [availableKinds, options.kinds],
  );

  if (availableKinds.length === 0) return null;

  const isCustom = !optionsEqual(options, DEFAULT_WEEK_GRID_OPTIONS);
  const activePreset =
    optionsEqual({ ...options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, COMPACT_WEEK_GRID_OPTIONS)
      ? "compact"
      : optionsEqual({ ...options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, DEFAULT_WEEK_GRID_OPTIONS)
        ? "standaard"
        : optionsEqual({ ...options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, FULL_WEEK_GRID_OPTIONS)
          ? "volledig"
          : null;

  const hasRichDetails =
    options.ambulanceCustomerNames ||
    options.ambulanceCylinders ||
    options.ambulanceNotes ||
    options.dryIceNotes ||
    options.taskNotes;

  return (
    <div className="space-y-3">
      {/* Verzorgde instellingenbalk boven het weekoverzicht (niet meegeprint) */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-muted/30 px-3 py-2 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Zichtbare soorten in weekoverzicht">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Toon</span>
          {availableKinds.map((kind) => {
            const meta = KIND_META[kind];
            const accent = KIND_ACCENT[kind];
            const Icon = meta.icon;
            const active = options.kinds[kind];
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  updateOptions((prev) => ({
                    ...prev,
                    kinds: { ...prev.kinds, [kind]: !prev.kinds[kind] },
                  }))
                }
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-all",
                  active
                    ? cn(accent.pillActive, "shadow-[0_1px_1px_rgba(15,35,66,0.05)]")
                    : "border-border bg-background/80 text-muted-foreground opacity-65 hover:opacity-100",
                )}
              >
                <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? meta.text : "text-muted-foreground")} />
                {meta.label}
              </button>
            );
          })}
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <Button variant={isCustom ? "secondary" : "outline"} size="sm" className="h-8 gap-1.5 bg-background text-xs shadow-[0_1px_1px_rgba(15,35,66,0.04)]">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Weekweergave aanpassen
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 space-y-3 p-3.5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold">Weekoverzicht instellen</p>
              {isCustom && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs text-muted-foreground"
                  onClick={() => {
                    setStoredOptions(DEFAULT_WEEK_GRID_OPTIONS);
                    saveWeekGridOptions(DEFAULT_WEEK_GRID_OPTIONS);
                  }}
                >
                  <RotateCcw className="h-3 w-3" />
                  Herstellen
                </Button>
              )}
            </div>

            {/* Snelle weergave-presets */}
            <div className="space-y-1">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Snelle weergave</p>
              <div className="grid grid-cols-3 gap-1 rounded-md border bg-muted/50 p-0.5" role="group" aria-label="Weergave-presets">
                {(
                  [
                    { id: "compact", label: "Compact", preset: COMPACT_WEEK_GRID_OPTIONS },
                    { id: "standaard", label: "Standaard", preset: DEFAULT_WEEK_GRID_OPTIONS },
                    { id: "volledig", label: "Volledig", preset: FULL_WEEK_GRID_OPTIONS },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={activePreset === item.id}
                    onClick={() => applyPreset(item.preset)}
                    className={cn(
                      "rounded px-2 py-1 text-xs font-medium transition-colors",
                      activePreset === item.id
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Ambulance-details */}
            <div className="space-y-0.5 border-t pt-2">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Ambulance</p>
              <OptionRow
                id="wk-opt-amb-cyl"
                label="Klaar te zetten cilinders"
                checked={options.ambulanceCylinders}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCylinders: v }))}
              />
              <OptionRow
                id="wk-opt-amb-num"
                label="Klantnummers"
                checked={options.ambulanceCustomerNumbers}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCustomerNumbers: v }))}
              />
              <OptionRow
                id="wk-opt-amb-name"
                label="Klantnamen"
                checked={options.ambulanceCustomerNames}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCustomerNames: v }))}
              />
              <OptionRow
                id="wk-opt-amb-notes"
                label="Opmerkingen bij rit"
                checked={options.ambulanceNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceNotes: v }))}
              />
            </div>

            {/* Droogijs & Taken */}
            <div className="space-y-0.5 border-t pt-2">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Droogijs &amp; Taken</p>
              <OptionRow
                id="wk-opt-ice-det"
                label="Droogijs verpakking & aantal dozen"
                checked={options.dryIceDetails}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, dryIceDetails: v }))}
              />
              <OptionRow
                id="wk-opt-ice-notes"
                label="Droogijs opmerkingen"
                checked={options.dryIceNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, dryIceNotes: v }))}
              />
              <OptionRow
                id="wk-opt-task-user"
                label="Medewerker bij taak"
                checked={options.taskAssignee}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, taskAssignee: v }))}
              />
              <OptionRow
                id="wk-opt-task-notes"
                label="Taakopmerkingen"
                checked={options.taskNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, taskNotes: v }))}
              />
            </div>

            {/* Algemeen */}
            <div className="space-y-0.5 border-t pt-2">
              <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Algemeen</p>
              <OptionRow
                id="wk-opt-summary"
                label="Tellingen & openstaand per dag"
                checked={options.showCellSummary}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, showCellSummary: v }))}
              />
              <OptionRow
                id="wk-opt-weekend"
                label="Ook za & zo tonen"
                checked={options.showWeekend}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, showWeekend: v }))}
              />
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {visibleRows.length === 0 ? (
        <div className="rounded-lg border border-dashed bg-muted/20 px-4 py-8 text-center text-sm">
          <p className="text-muted-foreground">Alle soorten werk zijn verborgen in het weekoverzicht.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() =>
              updateOptions((prev) => ({
                ...prev,
                kinds: { ambulance: true, droogijs: true, taken: true, afwezig: true },
              }))
            }
          >
            Alles weer tonen
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border/90 bg-card shadow-[0_1px_3px_rgba(15,35,66,0.06)] print:rounded-none print:border-0 print:shadow-none">
          <table
            className={cn(
              "daily-week-grid w-full table-fixed border-collapse text-sm print:min-w-0",
              hasRichDetails ? "min-w-[960px]" : "min-w-[720px]",
            )}
          >
            <thead>
              <tr className="bg-slate-100/90 dark:bg-slate-900/80">
                <th
                  scope="col"
                  className="w-36 border-b border-t-[3px] border-t-[#1c4a81]/75 px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-[0.04em] text-[#1c4a81] dark:border-t-sol-sky/60 dark:text-sol-sky"
                >
                  Soort werk
                </th>
                {displayDays.map((day) => {
                  const isToday = day === today;
                  const dow = parseDay(day).getDay();
                  const isWeekend = dow === 0 || dow === 6;
                  return (
                    <th
                      key={day}
                      scope="col"
                      className={cn(
                        "border-b border-l border-t-[3px] p-0 text-left transition-colors",
                        isToday
                          ? "border-t-[#f2ca48] bg-primary/[0.08] dark:bg-primary/15"
                          : isWeekend
                            ? "border-t-slate-300 bg-slate-100/60 dark:border-t-slate-700 dark:bg-slate-900/50"
                            : "border-t-[#1c4a81]/75 dark:border-t-sol-sky/60",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDay(day)}
                        className="w-full px-3 py-2.5 text-left transition-colors hover:bg-primary/[0.06]"
                        aria-label={`${dayLabel(day)} openen`}
                      >
                        <span className="flex items-center justify-between gap-1.5">
                          <span className={cn("text-sm font-bold first-letter:uppercase", isToday ? "text-primary" : "text-foreground")}>
                            {dayLabel(day, "EEEE")}
                          </span>
                          {isToday && (
                            <span className="rounded-full bg-[#f2ca48]/90 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#1c4a81] print:border print:border-slate-400 print:bg-transparent">
                              Vandaag
                            </span>
                          )}
                        </span>
                        <span className="mt-0.5 block text-xs font-medium text-muted-foreground">
                          {dayLabel(day, "d MMM")}
                        </span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((kind) => {
                const meta = KIND_META[kind];
                const accent = KIND_ACCENT[kind];
                const Icon = meta.icon;
                return (
                  <tr key={kind} className="align-top">
                    <th scope="row" className={cn("border-b bg-slate-50/60 px-3 py-3 text-left dark:bg-slate-900/40", accent.rowBorder)}>
                      <div className="flex items-start gap-2">
                        <span className={cn("mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md", accent.iconBg)}>
                          <Icon className={cn("h-3.5 w-3.5", meta.text)} />
                        </span>
                        <div className="min-w-0">
                          <span className="block text-sm font-semibold text-foreground">{meta.label}</span>
                          <span className="mt-0.5 block text-[11px] font-medium tabular-nums text-muted-foreground">
                            {weekRowTotal(kind, perDay)}
                          </span>
                        </div>
                      </div>
                    </th>
                    {perDay.map((dayData, index) => {
                      const day = displayDays[index];
                      const isToday = day === today;
                      const dow = parseDay(day).getDay();
                      const isWeekend = dow === 0 || dow === 6;
                      const items = cellItems(kind, dayData, options);
                      const { shown, hidden } = printing ? { shown: items, hidden: 0 } : splitLongList(items, 4);
                      const onlyNumbers = options.ambulanceCustomerNumbers && !options.ambulanceCustomerNames;
                      const openCount = items.filter((i) => i.status && isOpenStatus(i.status)).length;
                      const allDone = kind !== "afwezig" && items.length > 0 && openCount === 0;
                      const primaryCount = kind === "droogijs" ? `${dryIceKg(dayData.dryIce).toLocaleString("nl-NL")} kg` : String(items.length);

                      return (
                        <td
                          key={day}
                          className={cn(
                            "border-b border-l p-2.5 align-top",
                            isToday
                              ? "bg-primary/[0.035] dark:bg-primary/[0.07]"
                              : isWeekend
                                ? "bg-muted/25"
                                : "bg-card",
                          )}
                        >
                          {items.length === 0 ? (
                            <span className="inline-block px-1 py-0.5 text-xs text-muted-foreground/50">–</span>
                          ) : (
                            <>
                              {options.showCellSummary && (
                                <div className="mb-2 flex items-center justify-between gap-1.5 border-b border-border/50 pb-1.5">
                                  <span className="text-xs font-bold tabular-nums text-foreground">{primaryCount}</span>
                                  {kind !== "afwezig" && (
                                    allDone ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-1.5 py-0.5 text-[10px] font-semibold text-success">
                                        <CheckCircle2 className="h-2.5 w-2.5" />
                                        Klaar
                                      </span>
                                    ) : (
                                      <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-amber-800 dark:text-amber-300">
                                        {openCount} open
                                      </span>
                                    )
                                  )}
                                </div>
                              )}
                              <ul className="space-y-2">
                                {shown.map((item) => {
                                  const done = !!item.status && !isOpenStatus(item.status);
                                  return (
                                    <li key={item.id} className="week-grid-item text-xs">
                                      {item.table ? (
                                        <button
                                          type="button"
                                          onClick={() => onOpenItem(item.table!, item.id)}
                                          className={cn(
                                            "group w-full rounded-md border border-border/80 bg-background/95 p-2 text-left shadow-[0_1px_2px_rgba(15,35,66,0.03)] transition-all hover:border-primary/45 hover:shadow-xs print:rounded-sm print:border-slate-300 print:bg-white print:p-1.5 print:shadow-none",
                                            accent.cardBorder,
                                            done && "border-border/60 border-l-success/60 bg-muted/40 text-muted-foreground opacity-80",
                                          )}
                                        >
                                          <span className={cn("block truncate text-xs font-semibold text-foreground group-hover:text-primary group-hover:underline", done && "text-muted-foreground line-through")}>
                                            {item.text}
                                          </span>
                                          {item.subtext && (
                                            <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{item.subtext}</span>
                                          )}
                                          {item.cylinders && item.cylinders.length > 0 && (
                                            <span
                                              className="mt-1.5 block rounded border border-[#1c4a81]/15 bg-slate-50/90 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-900/60 print:border-slate-300 print:bg-slate-50"
                                              aria-label="Klaar te zetten cilinders"
                                            >
                                              <span className="mb-1 block text-[9px] font-bold uppercase tracking-[0.06em] text-[#1c4a81]/80 dark:text-sol-sky">
                                                Klaarzetten
                                              </span>
                                              <span className="block space-y-0.5">
                                                {item.cylinders.map((cyl) => (
                                                  <span key={cyl.label} className="flex items-center justify-between gap-2 text-[11px] leading-snug">
                                                    <span className="flex min-w-0 items-center gap-1.5">
                                                      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", cylinderDotColor(cyl.label))} aria-hidden="true" />
                                                      <span className="truncate text-foreground/85">{cyl.label}</span>
                                                    </span>
                                                    <span className={cn("shrink-0 rounded bg-background px-1.5 py-0.2 font-mono text-[10.5px] font-bold tabular-nums text-[#1c4a81] ring-1 ring-border/70 dark:text-sol-sky", done && "text-muted-foreground")}>
                                                      {cyl.count}×
                                                    </span>
                                                  </span>
                                                ))}
                                              </span>
                                            </span>
                                          )}
                                          {item.customers && item.customers.length > 0 && (
                                            onlyNumbers ? (
                                              <span className="mt-1.5 flex flex-wrap gap-1 border-t border-border/50 pt-1.5" aria-label="Klantnummers">
                                                {item.customers.filter((c) => c.number).map((c, idx) => (
                                                  <span
                                                    key={`${c.number}-${idx}`}
                                                    title={c.name ? `${c.number} · ${c.name}` : c.number}
                                                    className={cn(
                                                      "inline-flex items-center rounded border border-[#1c4a81]/20 bg-[#1c4a81]/[0.05] px-1.5 py-0.5 font-mono text-[10.5px] font-semibold leading-tight text-[#1c4a81] tabular-nums dark:border-sol-sky/30 dark:bg-sol-sky/10 dark:text-sol-sky",
                                                      done && "border-border bg-muted text-muted-foreground line-through",
                                                    )}
                                                  >
                                                    {c.number}
                                                  </span>
                                                ))}
                                              </span>
                                            ) : (
                                              <span className="mt-1.5 block space-y-0.5 border-t border-border/50 pt-1.5" aria-label="Klanten">
                                                {item.customers.map((c, idx) => (
                                                  <span
                                                    key={`${c.number || c.name}-${idx}`}
                                                    title={c.number && c.name ? `${c.number} · ${c.name}` : c.name || c.number}
                                                    className="flex items-baseline gap-1.5 rounded px-0.5 py-0.2 text-[11px] leading-snug odd:bg-muted/25 print:odd:bg-transparent"
                                                  >
                                                    {options.ambulanceCustomerNumbers && c.number && (
                                                      <span className={cn("shrink-0 font-mono text-[10.5px] font-semibold text-[#1c4a81] tabular-nums dark:text-sol-sky", done && "text-muted-foreground line-through")}>
                                                        {c.number}
                                                      </span>
                                                    )}
                                                    {options.ambulanceCustomerNames && c.name && (
                                                      <span className={cn("min-w-0 truncate text-foreground/80 print:whitespace-normal", done && "text-muted-foreground line-through")}>
                                                        {c.name}
                                                      </span>
                                                    )}
                                                  </span>
                                                ))}
                                              </span>
                                            )
                                          )}
                                          {item.notes && (
                                            <span className="mt-1.5 block truncate border-t border-border/50 pt-1 text-[11px] italic text-muted-foreground print:whitespace-normal" title={item.notes}>
                                              {item.notes}
                                            </span>
                                          )}
                                        </button>
                                      ) : (
                                        <div className="rounded-md border border-success/25 bg-success/[0.06] px-2 py-1">
                                          <span className="block truncate font-medium text-foreground">{item.text}</span>
                                          {item.subtext && (
                                            <span className="block truncate text-[10.5px] text-muted-foreground">{item.subtext}</span>
                                          )}
                                        </div>
                                      )}
                                    </li>
                                  );
                                })}
                              </ul>
                              {hidden > 0 && (
                                <button type="button" onClick={() => onOpenDay(day)} className="mt-1.5 text-xs font-semibold text-primary hover:underline">
                                  +{hidden} meer tonen
                                </button>
                              )}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
