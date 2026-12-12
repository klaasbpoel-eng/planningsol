import type {
  FillPlanDay,
  FillPlanDayProductItem,
  FillPlanItem,
} from "@/lib/fillPlanning";

export interface UnitTotals {
  cylinders: number;
  bundles: number;
  /** Bundels omgerekend naar losse cilinders (aantal × cilinders per bundel). */
  bundleCylinders: number;
}

type Countable = { isBundle: boolean; packSize: number };

/** Telt cilinders en bundels apart op, zodat ze niet als één "stuks" samengevoegd worden. */
export function summarizeByUnit<T extends Countable>(items: T[], value: (item: T) => number): UnitTotals {
  return items.reduce<UnitTotals>(
    (acc, it) => {
      const v = value(it);
      if (it.isBundle) {
        acc.bundles += v;
        acc.bundleCylinders += v * Math.max(1, it.packSize || 1);
      } else {
        acc.cylinders += v;
      }
      return acc;
    },
    { cylinders: 0, bundles: 0, bundleCylinders: 0 }
  );
}

/** Deel van de verwachte vraag dat uit bestaande voorraad komt (nooit negatief). */
export function coveredByStock(demand: number, fill: number): number {
  return Math.max(0, demand - fill);
}

/** Tekort na de vraag van die dag t.o.v. het bufferdoel: verklaart het bijvul-advies. */
export function shortageAfterDemand(it: Pick<FillPlanDayProductItem, "projectedStockBefore" | "expectedDemand" | "safetyTarget">): number {
  return Math.max(0, it.safetyTarget - (it.projectedStockBefore - it.expectedDemand));
}

const fmtDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });

/** Bijv. "ma 30 nov t/m vr 4 dec". */
export function dayRangeLabel(days: Pick<FillPlanDay, "date">[]): string {
  if (days.length === 0) return "";
  const first = fmtDay(days[0].date);
  if (days.length === 1) return first;
  return `${first} t/m ${fmtDay(days[days.length - 1].date)}`;
}

export function unitWord(isBundle: boolean, n: number): string {
  if (isBundle) return n === 1 ? "bundel" : "bundels";
  return n === 1 ? "cilinder" : "cilinders";
}

export function formatLiters(l: number): string {
  return `${l.toLocaleString("nl-NL", { maximumFractionDigits: 1 })} L`;
}

/** Vaste volgorde van vestigingen; onbekende namen volgen alfabetisch. */
const LOCATION_ORDER = ["Emmen", "Tilburg"];
const locationRank = (name: string) => {
  const index = LOCATION_ORDER.indexOf(name);
  return index === -1 ? LOCATION_ORDER.length : index;
};

/** Verdeelt regels per vestiging, in vaste volgorde, zonder de volgorde binnen een vestiging te wijzigen. */
export function groupByLocation<T extends { location: string }>(
  items: T[],
): { location: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  items.forEach((item) => {
    const list = groups.get(item.location);
    if (list) list.push(item);
    else groups.set(item.location, [item]);
  });
  return [...groups.entries()]
    .sort(
      ([a], [b]) => locationRank(a) - locationRank(b) || a.localeCompare(b, "nl"),
    )
    .map(([location, list]) => ({ location, items: list }));
}

export interface LocationSummary {
  location: string;
  /** Aantal producten van deze vestiging in de planning. */
  products: number;
  productsToFill: number;
  /** Verwachte beginvoorraad: bij een periode de actuele voorraad, bij een dag de voorraad vóór de vraag van die dag. */
  stock: UnitTotals;
  demand: UnitTotals;
  fill: UnitTotals;
}

/**
 * Voorraad, verwachte vraag en vuladvies per vestiging. Zonder datum over de
 * volledige periode, met datum alleen voor die dag. Elke vestiging rekent
 * uitsluitend met haar eigen producten.
 */
export function summarizeLocations(
  items: FillPlanItem[],
  date?: string,
): LocationSummary[] {
  return groupByLocation(items).map(({ location, items: own }) => {
    const dayOf = (item: FillPlanItem) =>
      item.perDay.find((d) => d.date === date);
    const stock = (item: FillPlanItem) =>
      date ? (dayOf(item)?.projectedStockBefore ?? 0) : item.startStock;
    const demand = (item: FillPlanItem) =>
      date ? (dayOf(item)?.expectedDemand ?? 0) : item.totalExpectedDemand;
    const fill = (item: FillPlanItem) =>
      date ? (dayOf(item)?.suggestedFill ?? 0) : item.totalSuggestedFill;
    return {
      location,
      products: own.length,
      productsToFill: own.filter((item) => fill(item) > 0).length,
      stock: summarizeByUnit(own, stock),
      demand: summarizeByUnit(own, demand),
      fill: summarizeByUnit(own, fill),
    };
  });
}
