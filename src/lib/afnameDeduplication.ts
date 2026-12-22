export interface AfnameDeduplicationRow {
  Datum?: string | number | null;
  Locatie?: string | null;
  Product?: string | null;
  TypeVerpakking?: string | null;
  Capaciteit?: number | string | null;
  Aantal?: number | string | null;
  Klant?: string | null;
  Gebruiker?: string | null;
  SyncID?: string | null;
  created_at?: string | null;
}

function normalizeDateKey(raw: string | number | null | undefined): string {
  if (raw == null) return "";
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const compact = trimmed.replace(/\s/g, "");
    if (/^\d{8}$/.test(compact)) {
      return `${compact.slice(0, 4)}-${compact.slice(4, 6)}-${compact.slice(6, 8)}`;
    }
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
    }
    return trimmed.toLowerCase();
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return String(raw);
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, "0")}-${String(parsed.getDate()).padStart(2, "0")}`;
}

function normStr(val: unknown): string {
  return typeof val === "string" ? val.trim().toLowerCase() : String(val ?? "").trim().toLowerCase();
}

function eventKeyOf(row: AfnameDeduplicationRow): { custKey: string; eventKey: string; qty: number } | null {
  const dateKey = normalizeDateKey(row.Datum);
  const custKey = normStr(row.Klant);
  const prodKey = normStr(row.Product);
  if (!dateKey || !custKey || !prodKey) return null;
  const locKey = normStr(row.Locatie);
  const pkgKey = normStr(row.TypeVerpakking);
  const capKey = String(Number(row.Capaciteit) || 0);
  const userKey = normStr(row.Gebruiker);
  const qty = Number(row.Aantal) || 0;
  return {
    custKey,
    eventKey: `${dateKey}|${locKey}|${prodKey}|${pkgKey}|${capKey}|${custKey}|${userKey}`,
    qty,
  };
}

function isPreferredRow(candidate: AfnameDeduplicationRow, current: AfnameDeduplicationRow): boolean {
  const candCreated = candidate.created_at ?? "";
  const currCreated = current.created_at ?? "";
  if (candCreated !== currCreated) return candCreated > currCreated;
  const candSync = candidate.SyncID ?? "";
  const currSync = current.SyncID ?? "";
  return candSync < currSync;
}

/**
 * Ontdubbelt adres-duplicaten uit `Afname` die ontstaan wanneer één klant-entiteit meerdere adressen in
 * Ramses (`ARC04_ADDRESSES`) heeft of wanneer een straatnaam wordt gewijzigd met `syncStrategy: append`.
 *
 * Klanten die bewust uit meerdere losse vestigingen/entiteiten onder dezelfde naam bestaan (zoals twee
 * ambulanceposten die op dezelfde dag verschillende aantallen afnemen) blijven ongemoeid.
 */
export function deduplicateAfnameRows<T extends AfnameDeduplicationRow>(rows: T[]): T[] {
  if (rows.length <= 1) return rows;

  // Stap 1: groepeer per leveringsgebeurtenis (excl. adres) om losse vestigingen te onderscheiden van adres-duplicaten
  const eventQtys = new Map<string, { custKey: string; firstQty: number; count: number; hasDiffQty: boolean }>();
  for (const row of rows) {
    const info = eventKeyOf(row);
    if (!info) continue;
    const existing = eventQtys.get(info.eventKey);
    if (!existing) {
      eventQtys.set(info.eventKey, {
        custKey: info.custKey,
        firstQty: info.qty,
        count: 1,
        hasDiffQty: false,
      });
    } else {
      existing.count += 1;
      if (existing.firstQty !== info.qty) existing.hasDiffQty = true;
    }
  }

  const customerMultiStats = new Map<string, { sameQty: number; diffQty: number }>();
  for (const ev of eventQtys.values()) {
    if (ev.count <= 1) continue;
    let stat = customerMultiStats.get(ev.custKey);
    if (!stat) {
      stat = { sameQty: 0, diffQty: 0 };
      customerMultiStats.set(ev.custKey, stat);
    }
    if (ev.hasDiffQty) stat.diffQty += 1;
    else stat.sameQty += 1;
  }

  const separateBranchCustomers = new Set<string>();
  for (const [custKey, stat] of customerMultiStats.entries()) {
    if (stat.diffQty > stat.sameQty) {
      separateBranchCustomers.add(custKey);
    }
  }

  // Stap 2: behoud per (leveringsgebeurtenis, aantal) hooguit 1 regel (nieuwste created_at), behalve bij losse vestigingen
  const result: T[] = [];
  const chosenIndexByDedupKey = new Map<string, number>();

  for (const row of rows) {
    const info = eventKeyOf(row);
    if (!info || separateBranchCustomers.has(info.custKey)) {
      result.push(row);
      continue;
    }
    const dedupKey = `${info.eventKey}|${info.qty}`;
    const existingIdx = chosenIndexByDedupKey.get(dedupKey);
    if (existingIdx === undefined) {
      chosenIndexByDedupKey.set(dedupKey, result.length);
      result.push(row);
    } else if (isPreferredRow(row, result[existingIdx])) {
      result[existingIdx] = row;
    }
  }

  return result;
}
