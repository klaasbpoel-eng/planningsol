/** Hoe actueel de afname is waarop het vuladvies rekent, per vestiging. */
export interface IntakeRow {
  Datum?: string | number | null;
  SyncID?: string | null;
  Locatie?: string | null;
  created_at?: string | null;
}
export interface IntakeFreshness {
  location: string;
  /** Laatste afnamedag (JJJJ-MM-DD) die voor deze vestiging is geladen. */
  lastDeliveryDate: string | null;
  /** Moment waarop de nieuwste afnameregel van deze vestiging binnenkwam. */
  lastReceivedAt: string | null;
}
export interface IntakeSummary {
  locations: IntakeFreshness[];
  lastReceivedAt: string | null;
}

/** Zelfde vestigingsregel als de vulplanning: Tilburg, Emmen of Overig. */
export function intakeLocation(row: IntakeRow): string {
  const text = `${row.SyncID ?? ""} ${row.Locatie ?? ""}`.toLowerCase();
  return text.includes("tilburg")
    ? "Tilburg"
    : text.includes("emmen")
      ? "Emmen"
      : "Overig";
}

function deliveryDay(value: IntakeRow["Datum"]): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s/g, "");
  if (/^\d{8}$/.test(text))
    return `${text.slice(0, 4)}-${text.slice(4, 6)}-${text.slice(6, 8)}`;
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : null;
}

const later = (a: string | null, b: string | null | undefined) =>
  b && (!a || b > a) ? b : a;

/** Laatste afnamedag en laatste binnenkomst per vestiging; regels zonder datum tellen niet mee. */
export function summarizeIntake(rows: IntakeRow[]): IntakeSummary {
  const perLocation = new Map<string, IntakeFreshness>();
  let lastReceivedAt: string | null = null;
  for (const row of rows) {
    const day = deliveryDay(row.Datum);
    if (!day) continue;
    const location = intakeLocation(row);
    const entry = perLocation.get(location) ?? {
      location,
      lastDeliveryDate: null,
      lastReceivedAt: null,
    };
    entry.lastDeliveryDate = later(entry.lastDeliveryDate, day);
    entry.lastReceivedAt = later(entry.lastReceivedAt, row.created_at);
    perLocation.set(location, entry);
    lastReceivedAt = later(lastReceivedAt, row.created_at);
  }
  return { locations: [...perLocation.values()], lastReceivedAt };
}

/** Aantal werkdagen (ma–vr) tussen de laatste afnamedag en vandaag waarvoor nog geen afname is geladen. */
export function missedWorkdays(lastDeliveryDate: string, today: Date): number {
  const cursor = new Date(`${lastDeliveryDate}T12:00:00`);
  const end = new Date(today);
  end.setHours(0, 0, 0, 0);
  let missed = 0;
  for (cursor.setDate(cursor.getDate() + 1); cursor < end; cursor.setDate(cursor.getDate() + 1)) {
    const weekday = cursor.getDay();
    if (weekday !== 0 && weekday !== 6) missed++;
  }
  return missed;
}

/** Is er afname binnengekomen die nog niet in het geladen vuladvies zit? */
export function hasNewIntake(
  latest: string | null | undefined,
  loaded: string | null | undefined,
): boolean {
  if (!latest) return false;
  return !loaded || new Date(latest).getTime() > new Date(loaded).getTime();
}

export function formatIntakeDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
export function formatIntakeMoment(moment: string): string {
  return new Date(moment).toLocaleString("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface StockRow {
  id?: string | number | null;
  Aantal?: number | string | null;
  SyncID?: string | null;
  Locatie?: string | null;
  created_at?: string | null;
}
export interface StockFreshness {
  location: string;
  /** Aantal voorraadregels van deze vestiging. */
  rows: number;
  /** Moment waarop de nieuwste voorraadregel van deze vestiging is toegevoegd. */
  newestRowAt: string | null;
}
export interface StockSummary {
  locations: StockFreshness[];
  /** Vingerafdruk van alle regels en aantallen; verandert bij elke voorraadwijziging. */
  signature: string;
  /** Moment waarop de app deze voorraad heeft opgehaald. */
  loadedAt: string | null;
}

/**
 * Vingerafdruk van de voorraad (regel + aantal). De voorraadlijst houdt geen
 * bijwerktijd bij, dus een wijziging is alleen zo te herkennen: een ander
 * aantal, een nieuwe of een verdwenen regel geeft een andere uitkomst.
 */
export function stockSignature(rows: StockRow[]): string {
  const parts = rows
    .map((row) => `${row.id}:${Number(row.Aantal) || 0}`)
    .sort();
  let hash = 5381;
  for (const part of parts)
    for (let i = 0; i < part.length; i++)
      hash = ((hash << 5) + hash + part.charCodeAt(i)) | 0;
  return `${parts.length}-${(hash >>> 0).toString(36)}`;
}

/** Voorraadregels per vestiging, met vingerafdruk en ophaalmoment. */
export function summarizeStock(
  rows: StockRow[],
  loadedAt: string | null = null,
): StockSummary {
  const perLocation = new Map<string, StockFreshness>();
  for (const row of rows) {
    const location = intakeLocation(row);
    const entry = perLocation.get(location) ?? {
      location,
      rows: 0,
      newestRowAt: null,
    };
    entry.rows++;
    entry.newestRowAt = later(entry.newestRowAt, row.created_at);
    perLocation.set(location, entry);
  }
  return {
    locations: [...perLocation.values()],
    signature: stockSignature(rows),
    loadedAt,
  };
}

/** Wijkt de voorraad in de database af van de voorraad waarmee het vuladvies rekent? */
export function hasStockChanged(
  latest: string | null | undefined,
  loaded: string | null | undefined,
): boolean {
  return Boolean(latest && loaded && latest !== loaded);
}
