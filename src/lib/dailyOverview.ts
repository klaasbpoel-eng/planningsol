/** Rekenregels en weergavestatus van het Vandaag-scherm; de schermonderdelen tonen alleen wat hier is bepaald. */

export type DailyMode = "dag" | "week";
export type DailyStatusFilter = "alles" | "open" | "afgerond";
export type DailyKind = "ambulance" | "droogijs" | "taken" | "afwezig";
export type DailyLocation = "Alle" | "Emmen" | "Tilburg";

export interface TaskItem {
  id: string;
  title: string | null;
  due_date: string;
  start_time: string | null;
  end_time: string | null;
  status: string;
  priority: string;
  assigned_to: string | null;
  assignee_name?: string | null;
  notes: string | null;
  type_id: string | null;
  series_id: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  task_types: { name: string; color: string } | null;
}

export interface TimeOffItem {
  id: string;
  start_date: string;
  end_date: string;
  status: string;
  day_part: string | null;
  profile_id: string | null;
  type_id: string | null;
  profiles: { full_name: string | null; production_location?: string | null } | null;
  time_off_types: { name: string; color: string } | null;
}

export interface DryIceOrder {
  id: string;
  customer_name: string;
  quantity_kg: number;
  box_count: number | null;
  status: string;
  scheduled_date: string;
  notes: string | null;
  parent_order_id: string | null;
  location?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  dry_ice_packaging: { name: string; capacity_kg: number | null } | null;
}

export interface AmbulanceTrip {
  id: string;
  scheduled_date: string;
  cylinders_2l_300_o2: number;
  cylinders_2l_200_o2: number;
  cylinders_5l_o2_integrated: number;
  cylinders_1l_pindex_o2: number;
  cylinders_10l_o2_integrated: number;
  cylinders_5l_air_integrated: number;
  cylinders_2l_air_integrated: number;
  model_5l: string;
  status: string;
  notes: string | null;
  series_id: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  ambulance_trip_customers: { customer_number: string; customer_name: string }[];
}

export interface DailyData {
  tasks: TaskItem[];
  timeOff: TimeOffItem[];
  dryIce: DryIceOrder[];
  ambulance: AmbulanceTrip[];
}

export const EMPTY_DAILY_DATA: DailyData = { tasks: [], timeOff: [], dryIce: [], ambulance: [] };

export interface DailyView {
  /** Gekozen dag; null betekent "vandaag" zonder dat de gebruiker zelf een dag koos. */
  day: string | null;
  mode: DailyMode;
  q: string;
  status: DailyStatusFilter;
  kind: DailyKind | null;
  /** null betekent: nog niet gekozen, dus de eigen vestiging geldt. */
  location: DailyLocation | null;
  mine: boolean;
}

const pick = <T extends string>(value: string | null, allowed: readonly T[]): T | null =>
  allowed.includes(value as T) ? (value as T) : null;

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function readDailyView(params: URLSearchParams): DailyView {
  const day = params.get("dag");
  return {
    day: day && DAY_PATTERN.test(day) && !Number.isNaN(parseDay(day).getTime()) ? day : null,
    mode: pick<DailyMode>(params.get("weergave"), ["dag", "week"]) ?? "dag",
    q: params.get("zoek") ?? "",
    status: pick<DailyStatusFilter>(params.get("status"), ["alles", "open", "afgerond"]) ?? "alles",
    kind: pick<DailyKind>(params.get("soort"), ["ambulance", "droogijs", "taken", "afwezig"]),
    location: pick<DailyLocation>(params.get("vestiging"), ["Alle", "Emmen", "Tilburg"]),
    mine: params.get("mijn") === "1",
  };
}

const PARAM_NAMES: Record<keyof DailyView, string> = {
  day: "dag", mode: "weergave", q: "zoek", status: "status", kind: "soort", location: "vestiging", mine: "mijn",
};

/** Zet alleen de gewijzigde keuzes in het adres; standaardwaarden blijven eruit zodat links kort blijven. */
export function writeDailyView(params: URLSearchParams, patch: Partial<DailyView>): URLSearchParams {
  const next = new URLSearchParams(params);
  (Object.keys(patch) as (keyof DailyView)[]).forEach((key) => {
    const value = patch[key];
    const name = PARAM_NAMES[key];
    const isDefault = value === null || value === undefined || value === "" || value === false
      || (key === "mode" && value === "dag") || (key === "status" && value === "alles");
    if (isDefault) next.delete(name);
    else next.set(name, value === true ? "1" : String(value));
  });
  return next;
}

export function parseDay(day: string): Date {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d, 12);
}

export function localDay(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftDay(day: string, amount: number): string {
  const date = parseDay(day);
  date.setDate(date.getDate() + amount);
  return localDay(date);
}

/** Maandag van de week waarin de dag valt. */
export function weekStart(day: string): string {
  const weekday = (parseDay(day).getDay() + 6) % 7;
  return shiftDay(day, -weekday);
}

/** Werkdagen van de week; zaterdag en zondag alleen als er die dag iets staat. */
export function weekDays(day: string, daysWithItems: Iterable<string> = []): string[] {
  const start = weekStart(day);
  const withItems = new Set(daysWithItems);
  return Array.from({ length: 7 }, (_, i) => shiftDay(start, i)).filter((d, i) => i < 5 || withItems.has(d));
}

export const isOpenStatus = (status: string) => !["completed", "cancelled"].includes(status);

export function matchesStatusFilter(status: string, filter: DailyStatusFilter): boolean {
  if (filter === "open") return isOpenStatus(status);
  if (filter === "afgerond") return status === "completed";
  return true;
}

/** Achterstallig: een eerdere dag, of vandaag na 17:00 uur, en nog niet afgerond of geannuleerd. */
export function isOverdue(day: string, status: string, now: Date): boolean {
  if (!isOpenStatus(status)) return false;
  const today = localDay(now);
  const date = day.slice(0, 10);
  return date < today || (date === today && now.getHours() >= 17);
}

export function progressOf(items: { status: string }[]) {
  const total = items.length;
  const completed = items.filter((i) => i.status === "completed").length;
  return { total, completed, open: items.filter((i) => isOpenStatus(i.status)).length, percentage: total > 0 ? Math.round((completed / total) * 100) : 0 };
}

export function statusFilterCounts(items: { status: string }[]): Record<DailyStatusFilter, number> {
  return {
    alles: items.length,
    open: items.filter((i) => isOpenStatus(i.status)).length,
    afgerond: items.filter((i) => i.status === "completed").length,
  };
}

/** Eerstvolgende dag ná `from` waarop werk staat, binnen `maxDays` dagen. */
export function nextWorkDay(from: string, workDays: Iterable<string>, maxDays = 7): string | null {
  const limit = shiftDay(from, maxDays);
  let best: string | null = null;
  for (const raw of workDays) {
    const day = raw.slice(0, 10);
    if (day > from && day <= limit && (best === null || day < best)) best = day;
  }
  return best;
}

/** Nieuw of gewijzigd sinds het vorige bezoek. */
export function isNewSince(item: { created_at?: string | null; updated_at?: string | null }, since: number): boolean {
  const stamp = item.updated_at ?? item.created_at;
  if (!stamp) return false;
  const time = Date.parse(stamp);
  return Number.isFinite(time) && time > since;
}

/** Eerste `max` regels van een lange lijst en hoeveel er verborgen blijven. */
export function splitLongList<T>(items: T[], max = 5): { shown: T[]; hidden: number } {
  if (items.length <= max + 1) return { shown: items, hidden: 0 };
  return { shown: items.slice(0, max), hidden: items.length - max };
}

const LOCATION_CODES: Record<Exclude<DailyLocation, "Alle">, string> = { Emmen: "sol_emmen", Tilburg: "sol_tilburg" };

export function locationFromCode(code: string | null | undefined): DailyLocation {
  if (code === "sol_emmen") return "Emmen";
  if (code === "sol_tilburg") return "Tilburg";
  return "Alle";
}

/** Items zonder vestiging horen bij geen van beide en blijven daarom altijd zichtbaar. */
export function matchesLocation(code: string | null | undefined, filter: DailyLocation): boolean {
  if (filter === "Alle" || !code) return true;
  return code === LOCATION_CODES[filter];
}

export function onDay(date: string | null | undefined, day: string): boolean {
  return (date ?? "").slice(0, 10) === day;
}

export function absentOnDay(item: Pick<TimeOffItem, "start_date" | "end_date">, day: string): boolean {
  return item.start_date.slice(0, 10) <= day && item.end_date.slice(0, 10) >= day;
}

export interface DailyFilters {
  q: string;
  status: DailyStatusFilter;
  kind: DailyKind | null;
  location: DailyLocation;
  mine: boolean;
  /** Profiel van de ingelogde medewerker, voor "Alleen mijn taken". */
  profileId?: string | null;
}

const includesText = (texts: (string | null | undefined)[], q: string) =>
  !q || texts.some((t) => t && t.toLowerCase().includes(q));

/**
 * Past vestiging, "mijn taken", soort en zoektekst toe. Het statusfilter gaat apart (zie applyStatus),
 * zodat de aantallen op de statusknoppen kloppen met wat er zonder dat filter te zien is.
 */
export function filterDailyData(data: DailyData, filters: DailyFilters): DailyData {
  const q = filters.q.trim().toLowerCase();
  const kind = filters.kind;
  return {
    ambulance: kind && kind !== "ambulance" ? [] : data.ambulance.filter((o) =>
      includesText([...(o.ambulance_trip_customers ?? []).flatMap((c) => [c.customer_name, c.customer_number]), o.notes], q)),
    dryIce: kind && kind !== "droogijs" ? [] : data.dryIce.filter((o) =>
      matchesLocation(o.location, filters.location) && includesText([o.customer_name, o.notes, o.dry_ice_packaging?.name], q)),
    tasks: kind && kind !== "taken" ? [] : data.tasks.filter((t) =>
      (!filters.mine || (!!filters.profileId && t.assigned_to === filters.profileId))
      && includesText([t.task_types?.name, t.title, t.notes, t.assignee_name], q)),
    timeOff: kind && kind !== "afwezig" ? [] : data.timeOff.filter((t) =>
      matchesLocation(t.profiles?.production_location, filters.location)
      && includesText([t.profiles?.full_name, t.time_off_types?.name], q)),
  };
}

export function applyStatus(data: DailyData, status: DailyStatusFilter): DailyData {
  if (status === "alles") return data;
  return {
    ...data,
    ambulance: data.ambulance.filter((o) => matchesStatusFilter(o.status, status)),
    dryIce: data.dryIce.filter((o) => matchesStatusFilter(o.status, status)),
    tasks: data.tasks.filter((t) => matchesStatusFilter(t.status, status)),
  };
}

export function sliceDay(data: DailyData, day: string): DailyData {
  return {
    ambulance: data.ambulance.filter((o) => onDay(o.scheduled_date, day)),
    dryIce: data.dryIce.filter((o) => onDay(o.scheduled_date, day)),
    tasks: data.tasks.filter((t) => onDay(t.due_date, day)),
    timeOff: data.timeOff.filter((t) => absentOnDay(t, day)),
  };
}

export function sliceRange(data: DailyData, from: string, to: string): DailyData {
  const within = (date: string) => date.slice(0, 10) >= from && date.slice(0, 10) <= to;
  return {
    ambulance: data.ambulance.filter((o) => within(o.scheduled_date)),
    dryIce: data.dryIce.filter((o) => within(o.scheduled_date)),
    tasks: data.tasks.filter((t) => within(t.due_date)),
    timeOff: data.timeOff.filter((t) => t.start_date.slice(0, 10) <= to && t.end_date.slice(0, 10) >= from),
  };
}

export const workItems = (data: DailyData): { status: string }[] => [...data.ambulance, ...data.dryIce, ...data.tasks];

export const workDates = (data: DailyData): string[] => [
  ...data.ambulance.map((o) => o.scheduled_date),
  ...data.dryIce.map((o) => o.scheduled_date),
  ...data.tasks.map((t) => t.due_date),
];

export const dryIceKg = (orders: DryIceOrder[]) => orders.reduce((sum, o) => sum + Number(o.quantity_kg), 0);

export const hasAnything = (data: DailyData) =>
  data.ambulance.length + data.dryIce.length + data.tasks.length + data.timeOff.length > 0;

export type BacklogTable = "ambulance_trips" | "dry_ice_orders" | "tasks";

export interface BacklogItem {
  id: string;
  table: BacklogTable;
  kind: Exclude<DailyKind, "afwezig">;
  day: string;
  title: string;
  detail: string;
  status: string;
}

export const BACKLOG_DAYS = 14;

export const taskTitle = (t: Pick<TaskItem, "title" | "task_types">) => t.task_types?.name || t.title || "Taak";

/** Achterstallig werk (eerdere dagen, en vandaag na 17:00 uur), oudste eerst. */
export function backlogItems(data: DailyData, now: Date): BacklogItem[] {
  const before = (day: string, status: string) => isOverdue(day, status, now);
  const items: BacklogItem[] = [
    ...data.ambulance.filter((o) => before(o.scheduled_date, o.status)).map((o): BacklogItem => {
      const count = o.ambulance_trip_customers?.length ?? 0;
      return { id: o.id, table: "ambulance_trips", kind: "ambulance", day: o.scheduled_date.slice(0, 10), title: "Ambulancerit", detail: count === 1 ? "1 klant" : `${count} klanten`, status: o.status };
    }),
    ...data.dryIce.filter((o) => before(o.scheduled_date, o.status)).map((o): BacklogItem => (
      { id: o.id, table: "dry_ice_orders", kind: "droogijs", day: o.scheduled_date.slice(0, 10), title: o.customer_name, detail: `${o.quantity_kg} kg droogijs`, status: o.status }
    )),
    ...data.tasks.filter((t) => before(t.due_date, t.status)).map((t): BacklogItem => (
      { id: t.id, table: "tasks", kind: "taken", day: t.due_date.slice(0, 10), title: taskTitle(t), detail: t.task_types?.name && t.title ? t.title : (t.assignee_name ?? ""), status: t.status }
    )),
  ];
  return items.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

export const DATE_FIELD: Record<BacklogTable, "scheduled_date" | "due_date"> = {
  ambulance_trips: "scheduled_date",
  dry_ice_orders: "scheduled_date",
  tasks: "due_date",
};
