import { differenceInCalendarDays, isSameDay, startOfYear, subDays, subYears } from "date-fns";

export type ProductionLocationKey = "sol_emmen" | "sol_tilburg" | "unknown";
export type PressureFilter = "all" | "200" | "300";

export function resolveRowPressure(row: {
  Product?: string | null;
  product?: string | null;
  Druk?: number | string | null;
  druk?: number | string | null;
}): 200 | 300 {
  const rawDruk = row.Druk ?? row.druk;
  if (rawDruk !== undefined && rawDruk !== null && rawDruk !== "") {
    const num = Number(rawDruk);
    if (num === 300) return 300;
    if (num === 200) return 200;
  }
  const prod = String(row.Product ?? row.product ?? "");
  return /300\s*b(?:ar)?\b/i.test(prod) ? 300 : 200;
}

export function matchesPressureFilter(
  row: {
    Product?: string | null;
    product?: string | null;
    Druk?: number | string | null;
    druk?: number | string | null;
  },
  filter: PressureFilter = "all",
): boolean {
  if (filter === "all") return true;
  return String(resolveRowPressure(row)) === filter;
}

export function mapProductionLocation(value: unknown): ProductionLocationKey {
  const normalized = String(value ?? "").trim().toLowerCase();
  if (normalized.includes("emmen")) return "sol_emmen";
  if (normalized.includes("tilburg")) return "sol_tilburg";
  return "unknown";
}

/**
 * Einddatum (yyyy-MM-dd) voor een YTD-vergelijking: zelfde kalenderdag als vandaag,
 * maar in het opgegeven jaar. 29 februari wordt 28 februari in een niet-schrikkeljaar.
 */
export function ytdCutoffIso(year: number, today = new Date()): string {
  const mm = today.getMonth() + 1;
  let dd = today.getDate();
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  if (mm === 2 && dd === 29 && !isLeap) dd = 28;
  return `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

export function isYearToDateRange(from: Date, to: Date, today = new Date()): boolean {
  const normalizedToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const normalizedTo = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return isSameDay(from, startOfYear(from))
    && from.getFullYear() === normalizedToday.getFullYear()
    && normalizedTo <= normalizedToday;
}

export function getComparisonRange(from: Date, to: Date, today = new Date()): { from: Date; to: Date; label: string } {
  if (isYearToDateRange(from, to, today)) {
    return {
      from: subYears(from, 1),
      to: subYears(to, 1),
      label: "dezelfde periode vorig jaar",
    };
  }

  const length = differenceInCalendarDays(to, from);
  const previousTo = subDays(from, 1);
  return {
    from: subDays(previousTo, length),
    to: previousTo,
    label: "vorige periode",
  };
}

export function calculatePercentageChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

export function calculatePercentageTrend(current: number, previous: number): number | null {
  const change = calculatePercentageChange(current, previous);
  if (change === null) return null;
  const percentage = Math.round(change);
  return Math.max(-500, Math.min(500, percentage));
}