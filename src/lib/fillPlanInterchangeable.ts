import { cleanFillProductName } from "@/lib/fillPlanPresentation";

export const INTERCHANGEABLE_SETTING_KEY = "fill_plan_interchangeable";
export const INTERCHANGEABLE_LOCAL_KEY = "sol_fill_plan_interchangeable";

export type InterchangeableScope = "bundles" | "cylinders" | "both";

export interface InterchangeableGroup {
  id: string;
  /** Leesbare groepsnaam, bv. "Stikstof 4.8 ↔ Stikstof 5.0" */
  label: string;
  /** Genormaliseerde productnamen (minstens 2) die onderling uitwisselbaar zijn */
  products: string[];
  /** Voor welk verpakkingstype geldt dit koppel? */
  scope: InterchangeableScope;
  enabled: boolean;
}

export interface InterchangeableConfig {
  initialized: boolean;
  groups: InterchangeableGroup[];
}

/**
 * Verwijdert verpakkings- en drukaanduidingen zodat "Stikstof 4.8 in Bundles" en
 * "Stikstof 4.8 300bar in Bundles" allebei normaliseren naar "stikstof 4.8".
 * Drukklasse (200 vs. 300 bar), literinhoud en vestiging worden bij het matchen altijd apart bewaakt.
 */
export function normalizeInterchangeableProductKey(product: string): string {
  return cleanFillProductName(product || "")
    .replace(/\b(?:200|300)\s*bar\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export const DEFAULT_STIKSTOF_BUNDLE_GROUP: InterchangeableGroup = {
  id: "stikstof-48-50-bundels",
  label: "Stikstof 4.8 ↔ Stikstof 5.0",
  products: ["stikstof 4.8", "stikstof 5.0"],
  scope: "bundles",
  enabled: false,
};

export const DEFAULT_INTERCHANGEABLE_CONFIG: InterchangeableConfig = {
  initialized: false,
  groups: [DEFAULT_STIKSTOF_BUNDLE_GROUP],
};

function validScope(raw: unknown): InterchangeableScope {
  return raw === "cylinders" || raw === "both" || raw === "bundles"
    ? raw
    : "bundles";
}

export function buildGroupLabel(products: string[]): string {
  return products
    .map((p) =>
      p
        .split(" ")
        .map((w, i) =>
          i === 0 && w.length > 0
            ? w.charAt(0).toUpperCase() + w.slice(1)
            : w.toUpperCase() === w
              ? w
              : w,
        )
        .join(" "),
    )
    .join(" ↔ ");
}

export function findMatchingInterchangeableGroup(
  item: {
    product: string;
    isBundle: boolean;
  },
  config?: InterchangeableConfig,
): InterchangeableGroup | null {
  if (!config) return null;
  const prodKey = normalizeInterchangeableProductKey(item.product);
  if (!prodKey) return null;

  for (const group of config.groups) {
    if (!group.enabled || group.products.length < 2) continue;
    if (group.scope === "bundles" && !item.isBundle) continue;
    if (group.scope === "cylinders" && item.isBundle) continue;
    if (group.products.includes(prodKey)) {
      return group;
    }
  }
  return null;
}

/**
 * Geeft een poolsleutel terug wanneer het product in een actieve uitwisselbare groep valt.
 * Alleen producten met exact dezelfde vestiging, bundel/cilinder-vorm, drukklasse (200 vs. 300 bar),
 * literinhoud én uitwisselgroep delen dezelfde poolsleutel.
 */
export function buildInterchangeablePoolKey(
  item: {
    product: string;
    packageType?: string;
    location: string;
    capacityPerUnit?: number;
    displayCapacityLiters?: number;
    isBundle: boolean;
  },
  config?: InterchangeableConfig,
): string | null {
  const group = findMatchingInterchangeableGroup(item, config);
  if (!group) return null;
  const combined = `${item.product || ""} ${item.packageType || ""}`;
  const is300 = /300\s*bar/i.test(combined);
  const isOffshore = /\boff[-\s]?sh(?:ore)?\.?\b|\bdnv\b/i.test(combined);
  const loc = (item.location || "").trim().toLowerCase();
  const liters = Math.round(
    item.isBundle
      ? (item.displayCapacityLiters && item.displayCapacityLiters >= 200
          ? item.displayCapacityLiters
          : 800)
      : item.capacityPerUnit || item.displayCapacityLiters || 0,
  );
  const pkgKind = item.isBundle ? "bundle" : "cyl";
  const barTag = is300 ? "300bar" : "std";
  return `${group.id}__${loc}__${pkgKind}__${barTag}__${liters}${isOffshore ? "__offshore" : ""}`;
}

export function parseInterchangeableConfig(raw: unknown): InterchangeableConfig {
  if (typeof raw !== "string" || raw.trim() === "") {
    return DEFAULT_INTERCHANGEABLE_CONFIG;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_INTERCHANGEABLE_CONFIG;
    }
    const obj = parsed as { initialized?: unknown; groups?: unknown };
    if (!Array.isArray(obj.groups)) {
      return DEFAULT_INTERCHANGEABLE_CONFIG;
    }
    const groups: InterchangeableGroup[] = [];
    for (const entry of obj.groups) {
      if (!entry || typeof entry !== "object") continue;
      const g = entry as Record<string, unknown>;
      const rawProducts = Array.isArray(g.products) ? g.products : [];
      const products = Array.from(
        new Set(
          rawProducts
            .filter((p): p is string => typeof p === "string")
            .map((p) => normalizeInterchangeableProductKey(p))
            .filter(Boolean),
        ),
      );
      if (products.length < 2) continue;
      const id =
        typeof g.id === "string" && g.id.trim() !== ""
          ? g.id.trim()
          : `${products.join("__")}__${validScope(g.scope)}`;
      const label =
        typeof g.label === "string" && g.label.trim() !== ""
          ? g.label.trim()
          : buildGroupLabel(products);
      groups.push({
        id,
        label,
        products,
        scope: validScope(g.scope),
        enabled: g.enabled !== false,
      });
    }
    if (!obj.initialized && groups.length === 0) {
      return DEFAULT_INTERCHANGEABLE_CONFIG;
    }
    return {
      initialized: true,
      groups,
    };
  } catch {
    return DEFAULT_INTERCHANGEABLE_CONFIG;
  }
}

export function serializeInterchangeableConfig(
  config: InterchangeableConfig,
): string {
  const groups = (config.groups || [])
    .map((g) => {
      const products = Array.from(
        new Set(
          (g.products || [])
            .map((p) => normalizeInterchangeableProductKey(p))
            .filter(Boolean),
        ),
      );
      return {
        id: g.id || `${products.join("__")}__${validScope(g.scope)}`,
        label: g.label?.trim() || buildGroupLabel(products),
        products,
        scope: validScope(g.scope),
        enabled: g.enabled !== false,
      };
    })
    .filter((g) => g.products.length >= 2);

  return JSON.stringify({
    initialized: true,
    groups,
  });
}
