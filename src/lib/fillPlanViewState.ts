import type { ItalyFilterMode } from "./fillPlanItaly";
import type {
  FillPlanDay,
  FillPlanItem,
  FillPlanMethod,
  LocFilter,
  PackageFilter,
  SafetyBufferMode,
} from "./fillPlanning";

export type FillSort = "fill" | "product" | "package";
export type ExportScope = "day" | "period";
const pick = <T extends string>(
  value: string | null,
  allowed: readonly T[],
  fallback: T,
): T => (allowed.includes(value as T) ? (value as T) : fallback);
export function readFillView(params: URLSearchParams) {
  const horizon = Number(params.get("vul_periode"));
  const buffer = Number(params.get("vul_buffer"));
  const bufferMode = pick<SafetyBufferMode>(
    params.get("vul_buffermodus"),
    ["units", "percent", "service_level"],
    "units",
  );
  return {
    view: pick(
      params.get("vul_weergave"),
      ["perDag", "perProduct", "bestellijst"],
      "perDag",
    ),
    loc: pick<LocFilter>(
      params.get("vul_locatie"),
      ["Alle", "Emmen", "Tilburg"],
      "Alle",
    ),
    packageFilter: pick<PackageFilter>(
      params.get("vul_type"),
      ["Alle", "Cilinders", "Bundels"],
      "Alle",
    ),
    q: params.get("vul_zoek") ?? "",
    horizonDays: ([5, 10, 15].includes(horizon) ? horizon : 5) as 5 | 10 | 15,
    safetyBuffer:
      bufferMode === "service_level"
        ? [90, 95, 99].includes(buffer)
          ? buffer
          : 95
        : Number.isFinite(buffer)
          ? Math.max(0, Math.min(500, buffer))
          : 0,
    safetyBufferMode: bufferMode,
    method: pick<FillPlanMethod>(
      params.get("vul_methode"),
      ["ewma_seasonal", "hybrid", "customer_interval", "weekday_avg"],
      "ewma_seasonal",
    ),
    selectedDay: params.get("vul_dag") ?? "",
    sort: pick<FillSort>(
      params.get("vul_sortering"),
      ["fill", "product", "package"],
      "fill",
    ),
    onlyFill: params.get("vul_acties") === "1",
    details: params.get("vul_details") === "1",
    italyFilter: pick<ItalyFilterMode>(
      params.get("vul_italie"),
      ["exclude", "include", "only"],
      "exclude",
    ),
  };
}
export function validFillDay(
  days: Pick<FillPlanDay, "date">[],
  requested: string,
): string {
  return days.some((d) => d.date === requested)
    ? requested
    : (days[0]?.date ?? "");
}
export function exportDays(
  days: FillPlanDay[],
  selected: string,
  scope: ExportScope,
) {
  return scope === "period" ? days : days.filter((d) => d.date === selected);
}
export function fillProductSelection(items: FillPlanItem[], onlyFill: boolean) {
  return onlyFill ? items.filter((i) => i.totalSuggestedFill > 0) : items;
}
export function sortFillItems<
  T extends { product: string; packageType: string; suggestedFill: number },
>(items: T[], sort: FillSort): T[] {
  return [...items].sort((a, b) =>
    sort === "product"
      ? a.product.localeCompare(b.product, "nl")
      : sort === "package"
        ? a.packageType.localeCompare(b.packageType, "nl") ||
          a.product.localeCompare(b.product, "nl")
        : b.suggestedFill - a.suggestedFill,
  );
}
