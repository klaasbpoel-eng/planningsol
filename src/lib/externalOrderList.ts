import { is300BarProduct, type FillPlanProductInput, type LocFilter, type PackageFilter } from "./fillPlanning";
import { isItalyOrderedProduct, normalizeItalyProductKey, type ItalyProductsConfig } from "./fillPlanItaly";
import { getMinStockForItem, type MinStockMap } from "./fillPlanMinStock";
import { cleanFillProductName } from "./fillPlanPresentation";

export type ExternalOrderUrgency = "direct" | "binnenkort" | "onderweg" | "ok";

export interface ExternalPurchaseOrderRecord {
  id: string;
  item_key: string;
  product: string;
  package_type: string;
  location: "Emmen" | "Tilburg";
  capacity_liters: number;
  is_bundle: boolean;
  quantity: number;
  supplier: string;
  order_reference: string | null;
  ordered_at: string;
  expected_delivery_date: string | null;
  status: "ordered" | "received" | "cancelled";
  received_at: string | null;
  notes: string | null;
  created_at: string;
}

export interface ExternalOrderSettings {
  /** Standaard levertijd in weken (Italië: 8-12 weken, standaard 10). */
  leadTimeWeeks: number;
  /** Bestelhorizon/cyclus in weken (hoeveel weken extra dekking per bestelling). */
  orderCycleWeeks: number;
  /** Emmen + Tilburg samenvoegen tot één NL-bestellijst. */
  combineLocations: boolean;
  /** Standaard leveranciernaam voor nieuwe bestellingen. */
  defaultSupplier: string;
}

export const EXTERNAL_ORDER_SETTINGS_KEY = "sol_external_order_settings";

export const DEFAULT_EXTERNAL_ORDER_SETTINGS: ExternalOrderSettings = {
  leadTimeWeeks: 10,
  orderCycleWeeks: 4,
  combineLocations: false,
  defaultSupplier: "SOL Italië",
};

export function loadExternalOrderSettings(): ExternalOrderSettings {
  try {
    const raw = localStorage.getItem(EXTERNAL_ORDER_SETTINGS_KEY);
    if (!raw) return DEFAULT_EXTERNAL_ORDER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ExternalOrderSettings>;
    return {
      leadTimeWeeks: clampInt(parsed.leadTimeWeeks, 1, 26, DEFAULT_EXTERNAL_ORDER_SETTINGS.leadTimeWeeks),
      orderCycleWeeks: clampInt(parsed.orderCycleWeeks, 1, 26, DEFAULT_EXTERNAL_ORDER_SETTINGS.orderCycleWeeks),
      combineLocations: Boolean(parsed.combineLocations),
      defaultSupplier:
        typeof parsed.defaultSupplier === "string" && parsed.defaultSupplier.trim()
          ? parsed.defaultSupplier.trim()
          : DEFAULT_EXTERNAL_ORDER_SETTINGS.defaultSupplier,
    };
  } catch {
    return DEFAULT_EXTERNAL_ORDER_SETTINGS;
  }
}

export function saveExternalOrderSettings(settings: ExternalOrderSettings): void {
  try {
    localStorage.setItem(EXTERNAL_ORDER_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function buildExternalItemKey(item: {
  location: string;
  product: string;
  capacityLiters: number;
  isBundle: boolean;
  pressure: "200" | "300";
}): string {
  const loc = item.location.trim().toLowerCase();
  const prod = normalizeItalyProductKey(item.product);
  const cap = Math.round(item.capacityLiters);
  return `${loc}__${prod}__${cap}__${item.isBundle ? "bundle" : "cyl"}__${item.pressure}bar`;
}

export interface ExternalOrderItem {
  /** Stabiele sleutel (per vestiging of gecombineerd). */
  itemKey: string;
  /** Onderliggende vestigingssleutels (1 bij losse vestiging, 1-2 bij samengevoegd). */
  sourceKeys: { location: "Emmen" | "Tilburg"; itemKey: string; suggestedQty: number; currentStock: number; inTransit: number }[];
  product: string;
  cleanProduct: string;
  packageType: string;
  location: "Emmen" | "Tilburg" | "Emmen + Tilburg";
  capacityLiters: number;
  isBundle: boolean;
  pressure: "200" | "300";
  unitLabel: string;
  currentStock: number;
  inTransit: number;
  effectiveStock: number;
  weeklyDemand: number;
  minStock: number;
  reorderPoint: number;
  targetStock: number;
  coverageWeeksStock: number;
  coverageWeeksEffective: number;
  suggestedOrderQty: number;
  urgency: ExternalOrderUrgency;
  openOrders: ExternalPurchaseOrderRecord[];
  earliestExpectedDate: string | null;
}

export interface ExternalOrderSummary {
  items: ExternalOrderItem[];
  counts: Record<ExternalOrderUrgency, number>;
  totalSuggestedUnits: number;
  totalInTransitUnits: number;
}

const URGENCY_RANK: Record<ExternalOrderUrgency, number> = {
  direct: 0,
  binnenkort: 1,
  onderweg: 2,
  ok: 3,
};

function evaluateUrgency(params: {
  currentStock: number;
  inTransit: number;
  weeklyDemand: number;
  minStock: number;
  leadTimeWeeks: number;
  orderCycleWeeks: number;
}): {
  reorderPoint: number;
  targetStock: number;
  coverageWeeksStock: number;
  coverageWeeksEffective: number;
  suggestedOrderQty: number;
  urgency: ExternalOrderUrgency;
} {
  const { currentStock, inTransit, weeklyDemand, minStock, leadTimeWeeks, orderCycleWeeks } = params;
  const effectiveStock = currentStock + inTransit;
  const coverageWeeksStock = weeklyDemand > 0 ? currentStock / weeklyDemand : Infinity;
  const coverageWeeksEffective = weeklyDemand > 0 ? effectiveStock / weeklyDemand : Infinity;

  const leadTimeDemand = weeklyDemand > 0 ? Math.ceil(weeklyDemand * leadTimeWeeks) : 0;
  const reorderPoint = Math.max(leadTimeDemand, minStock);
  const windowDemand = weeklyDemand > 0 ? Math.ceil(weeklyDemand * (leadTimeWeeks + orderCycleWeeks)) : 0;
  const targetStock = Math.max(windowDemand, minStock);
  const soonThreshold = Math.max(
    weeklyDemand > 0 ? Math.ceil(weeklyDemand * (leadTimeWeeks + Math.max(2, Math.ceil(orderCycleWeeks / 2)))) : 0,
    minStock,
  );

  let urgency: ExternalOrderUrgency = "ok";
  if ((weeklyDemand > 0 || minStock > 0) && effectiveStock < reorderPoint) {
    urgency = "direct";
  } else if ((weeklyDemand > 0 || minStock > 0) && effectiveStock < soonThreshold) {
    urgency = "binnenkort";
  } else if (inTransit > 0 && currentStock < reorderPoint) {
    urgency = "onderweg";
  } else if (inTransit > 0 && currentStock < soonThreshold) {
    urgency = "onderweg";
  }

  const rawGap = Math.max(0, targetStock - effectiveStock);
  const suggestedOrderQty =
    urgency === "direct" || urgency === "binnenkort"
      ? Math.max(rawGap, urgency === "direct" ? 1 : 0)
      : 0;

  return {
    reorderPoint,
    targetStock,
    coverageWeeksStock,
    coverageWeeksEffective,
    suggestedOrderQty,
    urgency,
  };
}

export function computeExternalOrderList(
  inputs: FillPlanProductInput[],
  options: {
    italyConfig: ItalyProductsConfig;
    openOrders: ExternalPurchaseOrderRecord[];
    settings: ExternalOrderSettings;
    minStockMap?: MinStockMap;
    location?: LocFilter;
    packageFilter?: PackageFilter;
    search?: string;
    urgencyFilter?: ExternalOrderUrgency | "alle" | "actie";
  },
): ExternalOrderSummary {
  const {
    italyConfig,
    openOrders,
    settings,
    minStockMap,
    location = "Alle",
    packageFilter = "Alle",
    search = "",
    urgencyFilter = "alle",
  } = options;

  const activeOrders = openOrders.filter((o) => o.status === "ordered");
  const ordersByKey = new Map<string, ExternalPurchaseOrderRecord[]>();
  for (const order of activeOrders) {
    const list = ordersByKey.get(order.item_key) ?? [];
    list.push(order);
    ordersByKey.set(order.item_key, list);
  }

  const q = search.trim().toLowerCase();

  // 1. Verzamel en aggregate per vestiging + product + inhoud + bundel + druk
  const perLocationMap = new Map<
    string,
    {
      itemKey: string;
      product: string;
      cleanProduct: string;
      packageType: string;
      location: "Emmen" | "Tilburg";
      capacityLiters: number;
      isBundle: boolean;
      pressure: "200" | "300";
      currentStock: number;
      weeklyDemand: number;
      minStock: number;
    }
  >();

  for (const input of inputs) {
    if (!isItalyOrderedProduct(input.product, italyConfig)) continue;
    const loc = input.location === "Tilburg" ? "Tilburg" : "Emmen";
    if (location !== "Alle" && loc !== location) continue;
    if (packageFilter === "Cilinders" && input.isBundle) continue;
    if (packageFilter === "Bundels" && !input.isBundle) continue;

    const capacityLiters = input.isBundle
      ? input.displayCapacityLiters || input.capacityPerUnit
      : input.capacityPerUnit || input.displayCapacityLiters;
    const pressure: "200" | "300" = is300BarProduct(input) ? "300" : "200";
    const cleanProduct = cleanFillProductName(input.product);
    const itemKey = buildExternalItemKey({
      location: loc,
      product: input.product,
      capacityLiters,
      isBundle: input.isBundle,
      pressure,
    });

    const weeklyDemand =
      input.weekdayTotals12w.reduce((sum, n) => sum + (Number.isFinite(n) ? n : 0), 0) / 12;
    const minStock = minStockMap ? getMinStockForItem(input, minStockMap) : 0;

    const existing = perLocationMap.get(itemKey);
    if (existing) {
      existing.currentStock += Math.max(0, Math.round(input.startStock));
      existing.weeklyDemand += weeklyDemand;
      existing.minStock = Math.max(existing.minStock, minStock);
    } else {
      perLocationMap.set(itemKey, {
        itemKey,
        product: input.product,
        cleanProduct,
        packageType: input.packageType,
        location: loc,
        capacityLiters,
        isBundle: input.isBundle,
        pressure,
        currentStock: Math.max(0, Math.round(input.startStock)),
        weeklyDemand,
        minStock,
      });
    }
  }

  // 2. Bouw losse vestigingsitems
  const perLocationItems: ExternalOrderItem[] = [];
  for (const row of perLocationMap.values()) {
    const matchedOrders = ordersByKey.get(row.itemKey) ?? [];
    const inTransit = matchedOrders.reduce((s, o) => s + o.quantity, 0);
    const earliestExpectedDate =
      matchedOrders
        .map((o) => o.expected_delivery_date)
        .filter((d): d is string => Boolean(d))
        .sort()[0] ?? null;

    const evalRes = evaluateUrgency({
      currentStock: row.currentStock,
      inTransit,
      weeklyDemand: row.weeklyDemand,
      minStock: row.minStock,
      leadTimeWeeks: settings.leadTimeWeeks,
      orderCycleWeeks: settings.orderCycleWeeks,
    });

    perLocationItems.push({
      itemKey: row.itemKey,
      sourceKeys: [
        {
          location: row.location,
          itemKey: row.itemKey,
          suggestedQty: evalRes.suggestedOrderQty,
          currentStock: row.currentStock,
          inTransit,
        },
      ],
      product: row.product,
      cleanProduct: row.cleanProduct,
      packageType: row.packageType,
      location: row.location,
      capacityLiters: row.capacityLiters,
      isBundle: row.isBundle,
      pressure: row.pressure,
      unitLabel: row.isBundle ? "bundels" : "cilinders",
      currentStock: row.currentStock,
      inTransit,
      effectiveStock: row.currentStock + inTransit,
      weeklyDemand: row.weeklyDemand,
      minStock: row.minStock,
      ...evalRes,
      openOrders: matchedOrders,
      earliestExpectedDate,
    });
  }

  // 3. Optioneel Emmen + Tilburg samenvoegen tot één NL-bestellijst
  let finalItems: ExternalOrderItem[] = perLocationItems;
  if (settings.combineLocations && location === "Alle") {
    const combinedMap = new Map<string, ExternalOrderItem[]>();
    for (const item of perLocationItems) {
      const groupKey = `${normalizeItalyProductKey(item.product)}__${Math.round(item.capacityLiters)}__${item.isBundle ? "bundle" : "cyl"}__${item.pressure}bar`;
      const arr = combinedMap.get(groupKey) ?? [];
      arr.push(item);
      combinedMap.set(groupKey, arr);
    }

    finalItems = [];
    for (const [groupKey, group] of combinedMap.entries()) {
      if (group.length === 1) {
        finalItems.push(group[0]);
        continue;
      }
      const first = group[0];
      const currentStock = group.reduce((s, g) => s + g.currentStock, 0);
      const inTransit = group.reduce((s, g) => s + g.inTransit, 0);
      const weeklyDemand = group.reduce((s, g) => s + g.weeklyDemand, 0);
      const minStock = group.reduce((s, g) => s + g.minStock, 0);
      const openOrdersMerged = group.flatMap((g) => g.openOrders);
      const earliestExpectedDate =
        openOrdersMerged
          .map((o) => o.expected_delivery_date)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? null;

      const evalRes = evaluateUrgency({
        currentStock,
        inTransit,
        weeklyDemand,
        minStock,
        leadTimeWeeks: settings.leadTimeWeeks,
        orderCycleWeeks: settings.orderCycleWeeks,
      });

      finalItems.push({
        itemKey: `combined__${groupKey}`,
        sourceKeys: group.map((g) => ({
          location: g.location as "Emmen" | "Tilburg",
          itemKey: g.itemKey,
          suggestedQty: g.suggestedOrderQty,
          currentStock: g.currentStock,
          inTransit: g.inTransit,
        })),
        product: first.product,
        cleanProduct: first.cleanProduct,
        packageType: first.packageType,
        location: "Emmen + Tilburg",
        capacityLiters: first.capacityLiters,
        isBundle: first.isBundle,
        pressure: first.pressure,
        unitLabel: first.unitLabel,
        currentStock,
        inTransit,
        effectiveStock: currentStock + inTransit,
        weeklyDemand,
        minStock,
        ...evalRes,
        openOrders: openOrdersMerged,
        earliestExpectedDate,
      });
    }
  }

  // Filter op zoektekst (vóór tellingen zodat KPI-tellingen aansluiten bij locatie/type/zoekfilter)
  if (q) {
    finalItems = finalItems.filter((item) =>
      `${item.cleanProduct} ${item.product} ${item.packageType} ${item.capacityLiters}L ${item.pressure} bar ${item.location}`
        .toLowerCase()
        .includes(q),
    );
  }

  const counts: Record<ExternalOrderUrgency, number> = {
    direct: 0,
    binnenkort: 0,
    onderweg: 0,
    ok: 0,
  };
  let totalSuggestedUnits = 0;
  let totalInTransitUnits = 0;

  for (const item of finalItems) {
    counts[item.urgency]++;
    totalSuggestedUnits += item.suggestedOrderQty;
    totalInTransitUnits += item.inTransit;
  }

  // Filter op urgentie
  const visible = finalItems.filter((item) => {
    if (urgencyFilter === "alle") return true;
    if (urgencyFilter === "actie") return item.urgency === "direct" || item.urgency === "binnenkort";
    return item.urgency === urgencyFilter;
  });

  visible.sort((a, b) => {
    const rankDiff = URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency];
    if (rankDiff !== 0) return rankDiff;
    if (a.coverageWeeksEffective !== b.coverageWeeksEffective) {
      return a.coverageWeeksEffective - b.coverageWeeksEffective;
    }
    if (b.weeklyDemand !== a.weeklyDemand) return b.weeklyDemand - a.weeklyDemand;
    return a.cleanProduct.localeCompare(b.cleanProduct, "nl-NL");
  });

  return {
    items: visible,
    counts,
    totalSuggestedUnits,
    totalInTransitUnits,
  };
}
