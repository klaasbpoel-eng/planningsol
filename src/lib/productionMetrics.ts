import { differenceInCalendarDays, isSameDay, startOfYear, subDays, subYears } from "date-fns";

export type ProductionLocationKey = "sol_emmen" | "sol_tilburg" | "unknown";
export type PressureFilter = "all" | "200" | "300";

export function resolveRowPressure(row: {
  Product?: string | null;
  product?: string | null;
  Druk?: number | string | null;
  druk?: number | string | null;
}): 200 | 300 | null {
  const rawDruk = row.Druk ?? row.druk;
  if (rawDruk !== undefined && rawDruk !== null && rawDruk !== "") {
    const num = Number(rawDruk);
    if (num === 300) return 300;
    if (num === 200) return 200;
  }
  const prod = String(row.Product ?? row.product ?? "");
  if (/vloeib|liquid|droogijs/i.test(prod)) return null;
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
  const resolved = resolveRowPressure(row);
  if (resolved === null) return false;
  return String(resolved) === filter;
}

export interface PressureSplitSummary {
  p200: number;
  p300: number;
  prevP200: number;
  prevP300: number;
  top300Products: { name: string; count: number; prevCount: number }[];
}

export function summarizePressureSplit(
  currentRows: Array<{ Product?: string | null; product?: string | null; Druk?: number | string | null; druk?: number | string | null; Aantal?: number | string | null }>,
  prevRows: Array<{ Product?: string | null; product?: string | null; Druk?: number | string | null; druk?: number | string | null; Aantal?: number | string | null }> = [],
): PressureSplitSummary {
  let p200 = 0;
  let p300 = 0;
  const cur300 = new Map<string, number>();
  for (const row of currentRows) {
    const qty = Number(row.Aantal) || 0;
    const pressure = resolveRowPressure(row);
    if (pressure === 300) {
      p300 += qty;
      const name = String(row.Product ?? row.product ?? "Onbekend") || "Onbekend";
      cur300.set(name, (cur300.get(name) || 0) + qty);
    } else if (pressure === 200) {
      p200 += qty;
    }
  }
  let prevP200 = 0;
  let prevP300 = 0;
  const prev300 = new Map<string, number>();
  for (const row of prevRows) {
    const qty = Number(row.Aantal) || 0;
    const pressure = resolveRowPressure(row);
    if (pressure === 300) {
      prevP300 += qty;
      const name = String(row.Product ?? row.product ?? "Onbekend") || "Onbekend";
      prev300.set(name, (prev300.get(name) || 0) + qty);
    } else if (pressure === 200) {
      prevP200 += qty;
    }
  }
  const top300Products = Array.from(cur300.entries())
    .map(([name, count]) => ({ name, count, prevCount: prev300.get(name) || 0 }))
    .sort((a, b) => b.count - a.count);
  return { p200, p300, prevP200, prevP300, top300Products };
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