import { cleanFillProductName } from "@/lib/fillPlanPresentation";

export const ITALY_PRODUCTS_SETTING_KEY = "fill_plan_italy_products";
export const ITALY_PRODUCTS_LOCAL_KEY = "sol_fill_plan_italy_products";

/**
 * Filtermodus in Vulplanning:
 * - `exclude`: Alleen eigen vulling (verbergt producten die in Italië worden besteld — standaard)
 * - `include`: Alles tonen (eigen vulling + producten besteld in Italië)
 * - `only`: Alleen producten besteld in Italië (inkooplijst Italië)
 */
export type ItalyFilterMode = "exclude" | "include" | "only";

export interface ItalyProductsConfig {
  /** Zodra `true` is de lijst expliciet door de gebruiker opgeslagen; zolang `false` geldt acetyleen als standaard. */
  initialized: boolean;
  /** Genormaliseerde productnamen (`normalizeItalyProductKey`) die in Italië worden besteld. */
  products: string[];
}

export const DEFAULT_ITALY_PRODUCTS_CONFIG: ItalyProductsConfig = {
  initialized: false,
  products: [],
};

export function normalizeItalyProductKey(product: string): string {
  return cleanFillProductName(product).replace(/\s+/g, " ").trim().toLowerCase();
}

export function isDefaultAcetyleneProduct(product: string): boolean {
  return /\bacetyleen\b/i.test(product || "");
}

export function isLikelySpecialMixture(product: string): boolean {
  const p = product || "";
  if (isDefaultAcetyleneProduct(p)) return true;
  return (
    /%|\bppm\b|\bmenggas\b|\bcarbogeen\b|\bkalibratie|\bcalibration|\bmedical\s+gas\s+mix/i.test(
      p,
    ) || /\b(?:CO2|CO|NO|N2O|CH4|C2H4|H2|He|SF6|SO2|NH3|O2)\b.*\bin\s+/i.test(p)
  );
}

export function parseItalyProductsConfig(raw: unknown): ItalyProductsConfig {
  if (typeof raw !== "string" || raw.trim() === "") {
    return DEFAULT_ITALY_PRODUCTS_CONFIG;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const products = Array.from(
        new Set(
          parsed
            .filter((v): v is string => typeof v === "string" && v.trim() !== "")
            .map((v) => v.trim().toLowerCase()),
        ),
      );
      return { initialized: true, products };
    }
    if (parsed && typeof parsed === "object") {
      const obj = parsed as { initialized?: unknown; products?: unknown };
      const list = Array.isArray(obj.products) ? obj.products : [];
      const products = Array.from(
        new Set(
          list
            .filter((v): v is string => typeof v === "string" && v.trim() !== "")
            .map((v) => v.trim().toLowerCase()),
        ),
      );
      return {
        initialized: Boolean(obj.initialized),
        products,
      };
    }
  } catch {
    // Ongeldige JSON valt terug op standaardinstelling
  }
  return DEFAULT_ITALY_PRODUCTS_CONFIG;
}

export function serializeItalyProductsConfig(config: ItalyProductsConfig): string {
  return JSON.stringify({
    initialized: true,
    products: Array.from(
      new Set(
        config.products
          .map((p) => p.trim().toLowerCase())
          .filter(Boolean),
      ),
    ).sort(),
  });
}

export function isItalyOrderedProduct(
  product: string,
  config: ItalyProductsConfig = DEFAULT_ITALY_PRODUCTS_CONFIG,
): boolean {
  if (!config.initialized) {
    return isDefaultAcetyleneProduct(product);
  }
  return config.products.includes(normalizeItalyProductKey(product));
}

export function getEffectiveItalyKeys(
  products: string[],
  config: ItalyProductsConfig,
): string[] {
  if (config.initialized) {
    return Array.from(new Set(config.products));
  }
  const defaults = new Set<string>();
  for (const p of products) {
    if (isDefaultAcetyleneProduct(p)) {
      defaults.add(normalizeItalyProductKey(p));
    }
  }
  return Array.from(defaults);
}
