/** Helpers for the order-picking screen built on the external PlanningRamses table. */

export interface PlanningLine {
  id: string;
  Datum: string | null;
  Klant: string | null;
  Artikelnummer: string | null;
  Omschrijving: string | null;
  Aantal: string | number | null;
  Chauffeur: string | null;
  created_at?: string | null;
}

export interface CustomerGroup { klant: string; lines: PlanningLine[]; picked: number; total: number }
export interface DriverGroup { chauffeur: string; customers: CustomerGroup[]; picked: number; total: number }
export interface ArticleTotal { artikelnummer: string; omschrijving: string; aantal: number; pickedAantal: number; lines: number }

/** Aantal is stored as text ("6", "1,5"); unreadable values count as 0. */
export function parseAantal(value: PlanningLine["Aantal"]): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (!value) return 0;
  const n = Number(String(value).trim().replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/** Day part (YYYY-MM-DD) of a Datum value, without timezone shifting. */
export function dayOf(datum: string | null): string | null {
  if (!datum) return null;
  const trimmed = datum.trim();
  const iso = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1];
  const compact = trimmed.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const dmy = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

export function localDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

/** Pick today for delivery tomorrow; never fall back to another delivery day. */
export function pickDefaultDay(today: string): string {
  const tomorrow = new Date(`${today}T12:00:00`);
  tomorrow.setDate(tomorrow.getDate() + 1);
  return localDay(tomorrow);
}

/**
 * Navigeert met de dagpijlen (< / >):
 * - Springt direct naar de eerstvolgende/vorige geplande leverdag binnen 7 dagen (incl. weekend als daar orders staan).
 * - Staat er nog geen volgende/vorige leverdag in de planning, dan stapt de pijl 1 werkdag (ma-vr) vooruit of terug
 *   (bijv. vrijdag 18 dec -> maandag 21 dec), zodat de gebruiker altijd vooruit of terug kan kijken.
 */
export function stepOrderDay(
  currentDay: string,
  delta: 1 | -1,
  availableDays: string[],
): string {
  const cur = new Date(`${currentDay}T12:00:00`);
  const diffDays = (targetDay: string) =>
    Math.round((new Date(`${targetDay}T12:00:00`).getTime() - cur.getTime()) / 86_400_000);

  if (delta > 0) {
    const nextPlanned = availableDays.find((d) => d > currentDay);
    if (nextPlanned && diffDays(nextPlanned) <= 7) return nextPlanned;
  } else {
    const prevPlanned = [...availableDays].reverse().find((d) => d < currentDay);
    if (prevPlanned && diffDays(prevPlanned) >= -7) return prevPlanned;
  }

  const next = new Date(cur);
  do {
    next.setDate(next.getDate() + delta);
  } while (next.getDay() === 0 || next.getDay() === 6);
  return localDay(next);
}

const nameOr = (v: string | null, fallback: string) => (v && v.trim() ? v.trim() : fallback);
const cmp = (a: string, b: string) => a.localeCompare(b, "nl", { numeric: true });

/** Groups lines per chauffeur, then per customer, with picked counts in lines. */
export function groupByDriver(lines: PlanningLine[], picked: Set<string>): DriverGroup[] {
  const drivers = new Map<string, Map<string, PlanningLine[]>>();
  for (const line of lines) {
    const d = nameOr(line.Chauffeur, "Zonder chauffeur");
    const k = nameOr(line.Klant, "Onbekende klant");
    if (!drivers.has(d)) drivers.set(d, new Map());
    const c = drivers.get(d)!;
    if (!c.has(k)) c.set(k, []);
    c.get(k)!.push(line);
  }
  return [...drivers.entries()].sort(([a], [b]) => cmp(a, b)).map(([chauffeur, cust]) => {
    const customers = [...cust.entries()].sort(([a], [b]) => cmp(a, b)).map(([klant, ls]) => ({
      klant,
      lines: [...ls].sort((a, b) => cmp(a.Omschrijving ?? "", b.Omschrijving ?? "")),
      picked: ls.filter((l) => picked.has(l.id)).length,
      total: ls.length,
    }));
    return {
      chauffeur,
      customers,
      picked: customers.reduce((s, c) => s + c.picked, 0),
      total: customers.reduce((s, c) => s + c.total, 0),
    };
  });
}

/** Total quantity per article for a day, largest first. */
export function totalsByArticle(lines: PlanningLine[], picked: Set<string>): ArticleTotal[] {
  const map = new Map<string, ArticleTotal>();
  for (const line of lines) {
    const key = nameOr(line.Artikelnummer, "") || nameOr(line.Omschrijving, "?");
    const t = map.get(key) ?? { artikelnummer: nameOr(line.Artikelnummer, ""), omschrijving: nameOr(line.Omschrijving, ""), aantal: 0, pickedAantal: 0, lines: 0 };
    const n = parseAantal(line.Aantal);
    t.aantal += n;
    if (picked.has(line.id)) t.pickedAantal += n;
    t.lines += 1;
    map.set(key, t);
  }
  return [...map.values()].sort((a, b) => b.aantal - a.aantal || cmp(a.omschrijving, b.omschrijving));
}

/**
 * Keeps per day only the lines of the most recent import (newest created_at),
 * because a re-import of PlanningRamses adds the day again instead of replacing it.
 */
export function latestImportOnly(lines: PlanningLine[]): PlanningLine[] {
  const latest = new Map<string, number>();
  for (const l of lines) {
    const d = dayOf(l.Datum);
    const t = l.created_at ? Date.parse(l.created_at) : NaN;
    if (!d || Number.isNaN(t)) continue;
    latest.set(d, Math.max(latest.get(d) ?? -Infinity, t));
  }
  return lines.filter((l) => {
    const d = dayOf(l.Datum);
    const t = l.created_at ? Date.parse(l.created_at) : NaN;
    if (!d || Number.isNaN(t) || !latest.has(d)) return true;
    return t === latest.get(d);
  });
}

/**
 * Inhoudelijke vingerafdruk van een orderregel (datum + klant + artikel + omschrijving + aantal)
 * zodat een pick behouden blijft nadat PlanningRamses opnieuw is gesynchroniseerd met nieuwe id's
 * — ook als de chauffeur is gewijzigd.
 */
export function lineFingerprint(line: PlanningLine): string {
  const d = dayOf(line.Datum) ?? "";
  const klant = (line.Klant ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const art = (line.Artikelnummer ?? "").trim().toLowerCase();
  const oms = (line.Omschrijving ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const qty = String(parseAantal(line.Aantal));
  return `${d}|${klant}|${art}|${oms}|${qty}`;
}

function lineDriverKey(line: PlanningLine): string {
  return `${lineFingerprint(line)}|${(line.Chauffeur ?? "").trim().toLowerCase()}`;
}

export interface StoredPickRecord {
  planningId: string;
  fingerprint: string;
  driverKey: string;
  day: string;
}

export interface ResolvedPicksResult {
  /** Effectieve set van `id`'s uit `latestLines` die als gepickt gelden. */
  pickedIds: Set<string>;
  /**
   * Voor elke gepickte `latestLine.id`: alle bijbehorende `planning_id`'s in `PlanningRamsesPicks`
   * (inclusief eventuele oude import-id's) zodat ongedaan maken ze allemaal opruimt.
   */
  linkedDbIds: Map<string, string[]>;
  /**
   * `latestLine.id`'s die via herstel (oude import of lokale backup na truncate) zijn gematcht
   * en nog niet onder hun nieuwe `id` in `PlanningRamsesPicks` staan.
   */
  idsToMigrate: string[];
}

/**
 * Koppelt opgeslagen picks (`rawPickedIds`) aan de nieuwste importregels (`latestLines`):
 * 1. Directe match op `line.id`.
 * 2. Match via eerdere importregels in `allLines` (wanneer een re-sync nieuwe rijen toevoegt).
 * 3. Noodherstel via `storedBackup` uitsluitend voor picks waarvan de oude `planningId`
 *    volledig uit `allLines` is verdwenen (bijv. na een volledige TRUNCATE/DELETE + herimport).
 */
export function resolvePickedLines(
  latestLines: PlanningLine[],
  allLines: PlanningLine[],
  rawPickedIds: Set<string>,
  storedBackup: StoredPickRecord[] = [],
): ResolvedPicksResult {
  const pickedIds = new Set<string>();
  const linkedDbIds = new Map<string, string[]>();
  const idsToMigrate: string[] = [];

  const latestIdSet = new Set(latestLines.map((l) => l.id));
  const allIdSet = new Set(allLines.map((l) => l.id));

  // 1. Directe matches op huidige (nieuwste) import-id's
  for (const line of latestLines) {
    if (rawPickedIds.has(line.id)) {
      pickedIds.add(line.id);
      linkedDbIds.set(line.id, [line.id]);
    }
  }

  // 2. Verzamel gepickte regels uit oudere imports van PlanningRamses (nog aanwezig in allLines)
  const legacyByDriver = new Map<string, string[]>();
  const legacyByFp = new Map<string, string[]>();
  for (const line of allLines) {
    if (latestIdSet.has(line.id)) continue;
    if (!rawPickedIds.has(line.id)) continue;
    const dk = lineDriverKey(line);
    const fp = lineFingerprint(line);
    if (!legacyByDriver.has(dk)) legacyByDriver.set(dk, []);
    legacyByDriver.get(dk)!.push(line.id);
    if (!legacyByFp.has(fp)) legacyByFp.set(fp, []);
    legacyByFp.get(fp)!.push(line.id);
  }

  // 3. Verzamel wees-picks uit lokale backup (alleen wanneer oude planningId niet meer in allLines bestaat!)
  const consumedLegacyIds = new Set<string>();
  const orphanBackupByDriver = new Map<string, number>();
  const orphanBackupByFp = new Map<string, number>();
  for (const rec of storedBackup) {
    if (allIdSet.has(rec.planningId)) continue;
    orphanBackupByDriver.set(rec.driverKey, (orphanBackupByDriver.get(rec.driverKey) ?? 0) + 1);
    orphanBackupByFp.set(rec.fingerprint, (orphanBackupByFp.get(rec.fingerprint) ?? 0) + 1);
  }

  // Koppel eerst met gelijke chauffeur, daarna zonder chauffeur (voor het geval een rit van chauffeur wisselde)
  const unpickedLatest = latestLines.filter((l) => !pickedIds.has(l.id));
  for (const matchWithDriver of [true, false]) {
    for (const line of unpickedLatest) {
      if (pickedIds.has(line.id)) continue;
      const key = matchWithDriver ? lineDriverKey(line) : lineFingerprint(line);
      const pool = matchWithDriver ? legacyByDriver.get(key) : legacyByFp.get(key);
      const oldId = pool?.find((id) => !consumedLegacyIds.has(id));
      if (oldId) {
        consumedLegacyIds.add(oldId);
        pickedIds.add(line.id);
        linkedDbIds.set(line.id, [oldId]);
        idsToMigrate.push(line.id);
        continue;
      }

      const backupMap = matchWithDriver ? orphanBackupByDriver : orphanBackupByFp;
      const avail = backupMap.get(key) ?? 0;
      if (avail > 0) {
        backupMap.set(key, avail - 1);
        if (matchWithDriver) {
          const fp = lineFingerprint(line);
          orphanBackupByFp.set(fp, Math.max(0, (orphanBackupByFp.get(fp) ?? 0) - 1));
        } else {
          const dk = lineDriverKey(line);
          orphanBackupByDriver.set(dk, Math.max(0, (orphanBackupByDriver.get(dk) ?? 0) - 1));
        }
        pickedIds.add(line.id);
        linkedDbIds.set(line.id, []);
        idsToMigrate.push(line.id);
      }
    }
  }

  return { pickedIds, linkedDbIds, idsToMigrate };
}

export function buildStoredPickRecord(line: PlanningLine): StoredPickRecord {
  return {
    planningId: line.id,
    fingerprint: lineFingerprint(line),
    driverKey: lineDriverKey(line),
    day: dayOf(line.Datum) ?? "",
  };
}
