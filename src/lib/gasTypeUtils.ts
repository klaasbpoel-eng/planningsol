import { api } from "@/lib/api";
import {
  fetchItalyProductsConfig,
} from "@/hooks/useItalyProductsSetting";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  isItalyOrderedProduct,
  type ItalyProductsConfig,
} from "@/lib/fillPlanItaly";

/**
 * Fetches all gas types and returns a Set of product names that are digital.
 * Used by multiple components to filter out digital cylinders when hideDigital is active.
 */
export async function buildDigitalProductNames(): Promise<Set<string>> {
  try {
    const types = await api.gasTypes.getAllIncludingInactive();
    return new Set<string>(
      (types || [])
        .filter((t: any) => t.is_digital)
        .map((t: any) => String(t.name))
    );
  } catch {
    return new Set<string>();
  }
}

/**
 * Controleert of een product in de productierapportage moet worden uitgesloten
 * op basis van het productnamen-filter (digitaal/extern) of de Italië-selectie.
 */
export function isProductionProductExcluded(
  productName: string | null | undefined,
  excludedNames: Set<string>,
  hideExternal: boolean,
  italyConfig: ItalyProductsConfig = DEFAULT_ITALY_PRODUCTS_CONFIG,
): boolean {
  const name = productName || "";
  if (excludedNames.has(name)) return true;
  if (hideExternal && isItalyOrderedProduct(name, italyConfig)) return true;
  return false;
}

/** Fetch metadata for both exclusion filters; never treat a failed lookup as an empty filter. */
export async function buildExcludedProductNames(
  hideDigital: boolean,
  hideExternal: boolean,
  italyConfigOverride?: ItalyProductsConfig,
): Promise<Set<string>> {
  if (!hideDigital && !hideExternal) return new Set();
  const [types, italyConfig] = await Promise.all([
    api.gasTypes.getAllIncludingInactive(),
    hideExternal
      ? italyConfigOverride
        ? Promise.resolve(italyConfigOverride)
        : fetchItalyProductsConfig()
      : Promise.resolve(DEFAULT_ITALY_PRODUCTS_CONFIG),
  ]);
  return new Set(
    (types || [])
      .filter(
        (type) =>
          (hideDigital && type.is_digital) ||
          (hideExternal &&
            ((type as typeof type & { is_external?: boolean }).is_external ||
              isItalyOrderedProduct(String(type.name), italyConfig))),
      )
      .map((type) => String(type.name)),
  );
}
