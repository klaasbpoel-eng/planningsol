import { cleanFillProductName } from "@/lib/fillPlanPresentation";

export const MIN_STOCK_SETTING_KEY = "fill_plan_min_stock";
export const MIN_STOCK_LOCAL_KEY = "sol_fill_plan_min_stock";

/**
 * Kaart van minimumvoorraad per product + vestiging + inhoud:
 * sleutel = `${loc}__${cleanProductLower}__${liters}`, waarde = minimum aantal stuks/bundels.
 */
export type MinStockMap = Record<string, number>;

export function buildMinStockKey(item: {
  location: string;
  product: string;
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle?: boolean;
}): string {
  const loc = (item.location || "").trim().toLowerCase();
  const prod = cleanFillProductName(item.product || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const liters = Math.round(
    item.isBundle
      ? item.displayCapacityLiters || item.capacityPerUnit || 0
      : item.capacityPerUnit || item.displayCapacityLiters || 0,
  );
  return `${loc}__${prod}__${liters}`;
}

export function getMinStockForItem(
  item: Parameters<typeof buildMinStockKey>[0],
  map?: MinStockMap,
): number {
  if (!map) return 0;
  const val = map[buildMinStockKey(item)];
  return typeof val === "number" && Number.isFinite(val) && val > 0
    ? Math.round(val)
    : 0;
}

export function parseMinStockMap(raw: unknown): MinStockMap {
  if (typeof raw !== "string" || raw.trim() === "") return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const out: MinStockMap = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      const n = Number(val);
      if (key.trim() !== "" && Number.isFinite(n) && n > 0) {
        out[key.trim().toLowerCase()] = Math.round(n);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeMinStockMap(map: MinStockMap): string {
  const clean: MinStockMap = {};
  for (const [key, val] of Object.entries(map).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const n = Math.round(Number(val) || 0);
    if (key.trim() !== "" && n > 0) {
      clean[key.trim().toLowerCase()] = n;
    }
  }
  return JSON.stringify(clean);
}
