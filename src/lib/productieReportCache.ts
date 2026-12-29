import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { normalizeDatum } from "@/lib/utils";

export interface ReportCacheOptions {
  refreshKey?: number;
  ttlMs?: number;
  maxRetries?: number;
  retryDelayMs?: number;
  bypassCache?: boolean;
}

interface CacheEntry<T = unknown> {
  value: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 5 * 60 * 1000; // 5 minuten
const MAX_CACHE_ENTRIES = 120;

const responseCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const isVitestEnv =
  (import.meta as unknown as { env?: { MODE?: string; VITEST?: unknown } }).env?.MODE === "test" ||
  Boolean((import.meta as unknown as { env?: { VITEST?: unknown } }).env?.VITEST) ||
  (typeof process !== "undefined" && Boolean(process.env?.VITEST));
let ttlEnabledInTests = false;

function isTtlCacheActive(): boolean {
  return !isVitestEnv || ttlEnabledInTests;
}

/** Alleen bedoeld voor unit tests van de cachelaag zelf. */
export function setProductieReportCacheTtlEnabledForTests(enabled: boolean): void {
  ttlEnabledInTests = enabled;
}

/** Maakt de rapportage-cache volledig leeg (bijv. na handmatige wijziging of vernieuwen). */
export function clearProductieReportCache(): void {
  responseCache.clear();
  inFlightRequests.clear();
}

export function isTransientDbError(err: unknown): boolean {
  if (!err) return false;
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code ?? "").toLowerCase()
      : "";
  if (code === "57014" || code === "53300" || code === "08006" || code === "08003" || code === "40p01") {
    return true;
  }
  const msg = (
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message?: unknown }).message ?? "")
        : String(err)
  ).toLowerCase();

  return (
    msg.includes("statement timeout") ||
    msg.includes("canceling statement") ||
    msg.includes("timeout") ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    msg.includes("connection") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504")
  );
}

export async function withTransientRetry<T>(
  fn: () => Promise<T>,
  options?: { maxRetries?: number; retryDelayMs?: number },
): Promise<T> {
  const maxRetries = options?.maxRetries ?? 2;
  const baseDelay = options?.retryDelayMs ?? 350;
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (attempt >= maxRetries || !isTransientDbError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, baseDelay * (attempt + 1)));
    }
  }
  throw lastError;
}

async function fetchWithCacheAndDedup<T>(
  key: string,
  loader: () => Promise<T>,
  options?: ReportCacheOptions,
): Promise<T> {
  const refreshPart = options?.refreshKey ?? 0;
  const fullKey = `${key}::r=${refreshPart}`;
  const useCache = isTtlCacheActive() && !options?.bypassCache;

  if (useCache) {
    const hit = responseCache.get(fullKey);
    if (hit && hit.expiresAt > Date.now()) {
      return hit.value as T;
    }
    if (hit) {
      responseCache.delete(fullKey);
    }
  }

  const existingInFlight = inFlightRequests.get(fullKey);
  if (existingInFlight) {
    return existingInFlight as Promise<T>;
  }

  const promise = withTransientRetry(loader, {
    maxRetries: options?.maxRetries,
    retryDelayMs: options?.retryDelayMs,
  })
    .then((result) => {
      if (useCache) {
        if (responseCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = responseCache.keys().next().value;
          if (oldestKey !== undefined) responseCache.delete(oldestKey);
        }
        responseCache.set(fullKey, {
          value: result,
          expiresAt: Date.now() + (options?.ttlMs ?? DEFAULT_TTL_MS),
        });
      }
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(fullKey);
    });

  inFlightRequests.set(fullKey, promise);
  return promise;
}

/** Dagelijkse Productie-aggregatie (met automatische tabel-fallback voor testomgevingen zonder supabase.rpc). */
export async function fetchCachedProductieDailyAgg(
  fromDate: string,
  toDate: string,
  options?: ReportCacheOptions,
): Promise<any[]> {
  const hasRpc = typeof (supabase as any).rpc === "function";
  return fetchWithCacheAndDedup(
    `rpc:get_productie_daily_agg:${hasRpc ? "rpc" : "table"}:${fromDate}:${toDate}`,
    async () => {
      if (hasRpc) {
        const { data, error } = await (supabase as any).rpc("get_productie_daily_agg", {
          p_from: fromDate,
          p_to: toDate,
        });
        if (error) throw error;
        return (data as any[]) || [];
      }

      // Fallback pad voor unit tests die alleen supabase.from("Productie") mocken
      const fromYear = parseInt(fromDate.substring(0, 4), 10);
      const toYear = parseInt(toDate.substring(0, 4), 10);
      const years = Array.from({ length: toYear - fromYear + 1 }, (_, i) => fromYear + i);
      const allRows: any[] = [];
      for (const year of years) {
        const PAGE = 1000;
        const { count, error: countError } = await (supabase.from("Productie" as never) as any)
          .select("*", { count: "exact", head: true })
          .eq("Jaar", year);
        if (countError) throw countError;
        const totalRows = count || 0;
        if (totalRows === 0) continue;
        const numPages = Math.ceil(totalRows / PAGE);
        const pageResults = await Promise.all(
          Array.from({ length: numPages }, (_, i) =>
            (supabase.from("Productie" as never) as any)
              .select("Datum,Locatie,Product,Capaciteit,Aantal,Klant,Druk")
              .eq("Jaar", year)
              .order("id")
              .range(i * PAGE, (i + 1) * PAGE - 1),
          ),
        );
        for (const { data, error } of pageResults) {
          if (error) throw error;
          if (data) allRows.push(...data);
        }
      }
      return allRows.filter((row: any) => {
        const raw: string = row.Datum || "";
        if (!raw) return false;
        const iso = normalizeDatum(raw);
        return iso >= fromDate && iso <= toDate;
      });
    },
    options,
  );
}

/** Maand-/periode-aggregatie over Productie (inclusief Capaciteit, Klant en Druk). */
export async function fetchCachedProductiePeriodAgg(
  fromDate: string,
  toDate: string,
  options?: ReportCacheOptions,
): Promise<any[]> {
  return fetchWithCacheAndDedup(
    `rpc:get_productie_period_agg:${fromDate}:${toDate}`,
    async () => {
      const { data, error } = await (supabase as any).rpc("get_productie_period_agg", {
        p_from: fromDate,
        p_to: toDate,
      });
      if (error) throw error;
      return (data as any[]) || [];
    },
    options,
  );
}

/** Zelfde als fetchCachedProductiePeriodAgg, maar geeft null terug als supabase.rpc ontbreekt in een testmock. */
export async function fetchCachedProductiePeriodAggOrNull(
  fromDate: string,
  toDate: string,
  options?: ReportCacheOptions,
): Promise<any[] | null> {
  if (typeof (supabase as any).rpc !== "function") return null;
  return fetchCachedProductiePeriodAgg(fromDate, toDate, options);
}

/** Meerjarige maandtotalen vanaf p_start_year. */
export async function fetchCachedProductieYearlyMonthlyTotals(
  startYear = 2017,
  options?: ReportCacheOptions,
): Promise<any[]> {
  return fetchWithCacheAndDedup(
    `rpc:get_productie_yearly_monthly_totals:${startYear}`,
    async () => {
      const { data, error } = await (supabase as any).rpc("get_productie_yearly_monthly_totals", {
        p_start_year: startYear,
      });
      if (error) throw error;
      return (data as any[]) || [];
    },
    options,
  );
}

/** Klantsegmentatie-aggregatie voor een datumbereik. */
export async function fetchCachedProductieCustomerSegmentsAgg(
  fromDate: string,
  toDate: string,
  options?: ReportCacheOptions,
): Promise<any[]> {
  return fetchWithCacheAndDedup(
    `rpc:get_productie_customer_segments_agg:${fromDate}:${toDate}`,
    async () => {
      const { data, error } = await (supabase as any).rpc("get_productie_customer_segments_agg", {
        p_from: fromDate,
        p_to: toDate,
      });
      if (error) throw error;
      return (data as any[]) || [];
    },
    options,
  );
}

/** Droogijs-efficiëntie en ordervolume per periode en locatie. */
export async function fetchCachedDryIceEfficiency(
  fromDate: string,
  toDate: string,
  location: string | null,
  options?: ReportCacheOptions,
): Promise<any> {
  return fetchWithCacheAndDedup(
    `api:dryIceEfficiency:${fromDate}:${toDate}:${location ?? "all"}`,
    async () => api.reports.getDryIceEfficiency(fromDate, toDate, location),
    options,
  );
}

/** Dagelijkse droogijsreeks (kg per dag) voor de gecombineerde productiegrafiek. */
export async function fetchCachedDailyDryIceSeries(
  fromDate: string,
  toDate: string,
  location: string | null,
  options?: ReportCacheOptions,
): Promise<{ date: string; dry_ice_kg: number }[]> {
  if (typeof api?.reports?.getDailyProductionByPeriod !== "function") return [];
  return fetchWithCacheAndDedup(
    `api:dailyDryIceSeries:${fromDate}:${toDate}:${location ?? "all"}`,
    async () => {
      const rows = (await api.reports.getDailyProductionByPeriod(fromDate, toDate, location, true)) || [];
      return (rows as any[])
        .map((r) => ({
          date: normalizeDatum(String(r?.production_date ?? "")),
          dry_ice_kg: Number(r?.dry_ice_kg) || 0,
        }))
        .filter((r) => Boolean(r.date) && r.dry_ice_kg > 0);
    },
    options,
  );
}

/** Alle gassoorten inclusief inactieve types (gedeelde metadata voor digitaal/extern-filters). */
export async function fetchCachedGasTypes(options?: ReportCacheOptions): Promise<any[]> {
  if (typeof api?.gasTypes?.getAllIncludingInactive !== "function") return [];
  return fetchWithCacheAndDedup(
    "api:gasTypes:allIncludingInactive",
    async () => (await api.gasTypes.getAllIncludingInactive()) || [],
    { ttlMs: 10 * 60 * 1000, ...options },
  );
}

/** Actieve bundel-/pakketconfiguraties uit gas_packages. */
export async function fetchCachedGasPackages(options?: ReportCacheOptions): Promise<any[]> {
  if (typeof (supabase as any)?.from !== "function") return [];
  return fetchWithCacheAndDedup(
    "table:gas_packages:all",
    async () => {
      const { data, error } = await (supabase as any)
        .from("gas_packages")
        .select("bundle_capacity_liters, cylinders_per_pack, single_cylinder_liters, is_active");
      if (error) throw error;
      return (data as any[]) || [];
    },
    { ttlMs: 15 * 60 * 1000, ...options },
  );
}
