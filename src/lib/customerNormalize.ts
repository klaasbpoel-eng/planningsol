/**
 * Normalize a free-text customer name so spelling variants merge into one key.
 * Rules: lowercase, strip diacritics, `&`/`+` → "en", strip punctuation,
 * remove common legal suffixes (b.v., bv, nv, gmbh, ltd, sa, sl, srl, ...).
 * Used in YoY insights and Top Customers so e.g. "Gashandel H. de Vries & Zn"
 * and "Gashandel H de Vries en Zn." count as one customer.
 */
export function normalizeKlant(raw: string | null | undefined): string {
  if (!raw) return "onbekend";
  let s = String(raw).toLowerCase();
  s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  s = s.replace(/[&+]/g, " en ");
  s = s.replace(/[.,'`"()\/\\]/g, " ");
  s = ` ${s.replace(/\s+/g, " ").trim()} `;
  const suffixes = [
    " b v ", " bv ", " bvba ", " n v ", " nv ", " gmbh ", " ltd ", " sa ",
    " sl ", " srl ", " s a ", " s l ", " s r l ",
  ];
  let changed = true;
  while (changed) {
    changed = false;
    for (const suf of suffixes) {
      if (s.endsWith(suf)) {
        s = s.slice(0, -suf.length) + " ";
        changed = true;
      }
    }
  }
  s = s.replace(/\s+/g, " ").trim();
  return s || "onbekend";
}

/**
 * Aggregate per-row totals into per-normalized-customer totals while keeping
 * the original spelling with the highest combined volume as display label.
 */
export function groupByCustomer<T>(
  rows: T[],
  getName: (row: T) => string | null | undefined,
  getValue: (row: T) => number,
): { totals: Map<string, number>; labels: Map<string, string> } {
  const totals = new Map<string, number>();
  const votes = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const original = (getName(r) || "Onbekend").toString().trim() || "Onbekend";
    const key = normalizeKlant(original);
    const v = Number(getValue(r)) || 0;
    totals.set(key, (totals.get(key) || 0) + v);
    let m = votes.get(key);
    if (!m) { m = new Map(); votes.set(key, m); }
    m.set(original, (m.get(original) || 0) + v);
  }
  const labels = new Map<string, string>();
  for (const [key, m] of votes) {
    let best = key;
    let bestVol = -1;
    for (const [lbl, v] of m) if (v > bestVol) { bestVol = v; best = lbl; }
    labels.set(key, best);
  }
  return { totals, labels };
}

export type CustomerEntityKind = "intern" | "verzamel" | "extern";

/**
 * Classificeert een klantnaam in rapportages als:
 * - `intern`: eigen SOL-cilinders / SOL-vloot en SOL-groepsentiteiten
 *   (bv. "SOL Nederland B.V.", "SOL Nederland Emmen [Eigendom]", "SOL Spa", "SOL FRANCE ...")
 * - `verzamel`: verzamel-/onbekendcode uit Ramses (bv. "Overige Klanten", "Onbekend")
 * - `extern`: commerciële klant
 */
export function classifyReportCustomer(raw: string | null | undefined): CustomerEntityKind {
  const norm = normalizeKlant(raw);
  if (
    norm === "sol nederland" ||
    norm.startsWith("sol nederland ") ||
    norm === "sol" ||
    norm === "sol nl" ||
    norm === "sol spa" ||
    norm === "sol group" ||
    /^sol (france|belgium|belgie|deutschland|germany|italia|espana|spain|suisse|austria|uk|polska)\b/.test(norm) ||
    /^d\d{1,2}\b/.test(norm)
  ) {
    return "intern";
  }
  if (norm === "onbekend" || norm.includes("overige klant")) {
    return "verzamel";
  }
  return "extern";
}

export function isExternalCommercialCustomer(raw: string | null | undefined): boolean {
  return classifyReportCustomer(raw) === "extern";
}

export interface CustomerMovementSourceItem {
  name: string;
  cylinders: number;
  topProducts?: string[];
}

export interface CustomerMovementRow {
  key: string;
  name: string;
  cylindersCurrent: number;
  cylindersPrev: number;
  delta: number;
  deltaPct: number | null;
  topProducts: string[];
  otherLocationNote?: string;
}

export interface CustomerMovementSummary {
  newCustomers: CustomerMovementRow[];
  returningCustomers: CustomerMovementRow[];
  lostCustomers: CustomerMovementRow[];
  totalNewCylinders: number;
  totalLostCylinders: number;
  netReturningDelta: number;
  shiftedLostCount: number;
  shiftedNewCount: number;
}

/**
 * Vergelijkt genormaliseerde externe klanten tussen huidige en voorgaande periode.
 * Optioneel kan een zusterlocatie worden meegegeven (Emmen <-> Tilburg) zodat
 * vestigingsverschuivingen herkenbaar blijven in plaats van als echt klantverlies te ogen.
 */
export function buildCustomerMovement(input: {
  current: CustomerMovementSourceItem[];
  previous: CustomerMovementSourceItem[];
  otherLocationLabel?: string;
  otherLocationCurrent?: CustomerMovementSourceItem[];
  otherLocationPrevious?: CustomerMovementSourceItem[];
}): CustomerMovementSummary {
  const toMap = (items: CustomerMovementSourceItem[]) => {
    const map = new Map<string, { name: string; cylinders: number; topProducts: string[] }>();
    for (const item of items) {
      if (classifyReportCustomer(item.name) !== "extern") continue;
      const key = normalizeKlant(item.name);
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          name: item.name,
          cylinders: Number(item.cylinders) || 0,
          topProducts: item.topProducts ?? [],
        });
      } else {
        const nextQty = Number(item.cylinders) || 0;
        if (nextQty > existing.cylinders) existing.name = item.name;
        existing.cylinders += nextQty;
        if (existing.topProducts.length === 0 && item.topProducts?.length) {
          existing.topProducts = item.topProducts;
        }
      }
    }
    return map;
  };

  const curMap = toMap(input.current);
  const prevMap = toMap(input.previous);
  const otherCurMap = input.otherLocationCurrent ? toMap(input.otherLocationCurrent) : null;
  const otherPrevMap = input.otherLocationPrevious ? toMap(input.otherLocationPrevious) : null;
  const otherLabel = input.otherLocationLabel;

  const newCustomers: CustomerMovementRow[] = [];
  const returningCustomers: CustomerMovementRow[] = [];
  const lostCustomers: CustomerMovementRow[] = [];

  for (const [key, cur] of curMap) {
    const prev = prevMap.get(key);
    if (!prev) {
      const prevOther = otherPrevMap?.get(key);
      newCustomers.push({
        key,
        name: cur.name,
        cylindersCurrent: cur.cylinders,
        cylindersPrev: 0,
        delta: cur.cylinders,
        deltaPct: null,
        topProducts: cur.topProducts,
        otherLocationNote:
          prevOther && otherLabel
            ? `Vorig jaar in ${otherLabel} (${prevOther.cylinders.toLocaleString("nl-NL")} cil.)`
            : undefined,
      });
    } else {
      const delta = cur.cylinders - prev.cylinders;
      const deltaPct = prev.cylinders > 0 ? Math.round((delta / prev.cylinders) * 100) : null;
      returningCustomers.push({
        key,
        name: cur.name,
        cylindersCurrent: cur.cylinders,
        cylindersPrev: prev.cylinders,
        delta,
        deltaPct,
        topProducts: cur.topProducts.length ? cur.topProducts : prev.topProducts,
      });
    }
  }

  for (const [key, prev] of prevMap) {
    if (curMap.has(key)) continue;
    const curOther = otherCurMap?.get(key);
    lostCustomers.push({
      key,
      name: prev.name,
      cylindersCurrent: 0,
      cylindersPrev: prev.cylinders,
      delta: -prev.cylinders,
      deltaPct: -100,
      topProducts: prev.topProducts,
      otherLocationNote:
        curOther && otherLabel
          ? `Actief in ${otherLabel} (${curOther.cylinders.toLocaleString("nl-NL")} cil.)`
          : undefined,
    });
  }

  newCustomers.sort((a, b) => b.cylindersCurrent - a.cylindersCurrent || a.name.localeCompare(b.name, "nl"));
  lostCustomers.sort((a, b) => b.cylindersPrev - a.cylindersPrev || a.name.localeCompare(b.name, "nl"));
  returningCustomers.sort((a, b) => b.cylindersCurrent - a.cylindersCurrent || a.name.localeCompare(b.name, "nl"));

  return {
    newCustomers,
    returningCustomers,
    lostCustomers,
    totalNewCylinders: newCustomers.reduce((s, r) => s + r.cylindersCurrent, 0),
    totalLostCylinders: lostCustomers.reduce((s, r) => s + r.cylindersPrev, 0),
    netReturningDelta: returningCustomers.reduce((s, r) => s + r.delta, 0),
    shiftedLostCount: lostCustomers.filter((r) => Boolean(r.otherLocationNote)).length,
    shiftedNewCount: newCustomers.filter((r) => Boolean(r.otherLocationNote)).length,
  };
}
