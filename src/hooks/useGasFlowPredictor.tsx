import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { differenceInDays, addDays, isBefore, startOfDay, format } from 'date-fns';
import {
  computeFillPlan,
  computeMedian,
  is300BarProduct,
  isExcludedFillPlanProduct,
  isNonExistent300BarBundle,
  isInterBranchTransferCustomer,
  type CustomerScheduleInput,
  type FillPlanDay,
  type FillPlanItem,
  type FillPlanProductInput,
} from '@/lib/fillPlanning';
import { buildSpecificMinStockKey } from '@/lib/fillPlanMinStock';

import { stockSignature, summarizeIntake, summarizeStock, type IntakeSummary } from '@/lib/fillPlanFreshness';
import { deduplicateAfnameRows } from '@/lib/afnameDeduplication';
import { fetchCachedGasPackages, withTransientRetry } from '@/lib/productieReportCache';

export type { FillPlanItem, FillPlanDay, FillPlanProductInput };

export interface GasFlowPrediction {
  product: string;
  location: string;
  capacityPerUnit: number;   // liters per cylinder/bundle
  currentStock: number;      // stuks
  capacity: number;          // total liters in stock (currentStock × capacityPerUnit)
  predictedDemand7Days: number;   // stuks
  predictedDemand10Days: number;  // stuks
  deficit: number;           // stuks
  status: 'Kritiek' | 'Actie' | 'OK';
}

export interface CustomerHotspot {
  customerName: string;
  city: string;
  products: string[];
  nextDeliveryDate: Date;
  avgInterval: number;
  urgency: 'Kritiek' | 'Actie';
  driver?: string; // Automatically determined from latest Afname record
}

export interface DeadStockItem {
  product: string;
  location: string;
  capacityPerUnit: number;
  currentStock: number;          // stuks
  daysSinceLastDelivery: number | null; // null = geen geschiedenis afgelopen 12 maanden
}

export interface ChurnRisk {
  customerName: string;
  city: string;
  lastDeliveryDate: Date;
  daysSinceLastDelivery: number;
  avgInterval: number;           // normale bezorgfrequentie in dagen
  overdueBy: number;             // daysSinceLast - avgInterval
  totalDeliveries: number;
  avgCylindersPerDelivery: number;
  products: string[];
  driver?: string;
  riskLevel: 'Hoog' | 'Middel'; // Hoog = >3× interval, Middel = 2–3× interval
}

export interface PerYearStat {
  year: number;
  totalCylinders: number;
  totalDepotCylinders: number;
  totalDeliveryDays: number;
  avgCylindersPerDay: number;
  uniqueCustomers: number;
  topProducts: { product: string; total: number }[];
  topCustomers: { customer: string; total: number }[];
  monthlyTotals: { month: string; cylinders: number }[]; // alle 12 maanden van dit jaar
  dayOfWeekTotals: number[];
  weeklyTotals: { week: string; cylinders: number; days: number }[];
  allDays: { date: string; cylinders: number; customers: number }[]; // alle rijdagen van dit jaar
  lastDeliveryDate: Date;
}

export interface DriverStat {
  driver: string;
  totalCylinders: number;
  totalDepotCylinders: number;
  totalDeliveryDays: number;
  avgCylindersPerDay: number;
  uniqueCustomers: number;
  topProducts: { product: string; total: number }[];   // top 5
  topCustomers: { customer: string; total: number }[];  // top 5
  lastDeliveryDate: Date;
  monthlyTotals: { month: string; cylinders: number }[]; // laatste 6 maanden, key "YYYY-MM"
  dayOfWeekTotals: number[]; // [Ma, Di, Wo, Do, Vr, Za, Zo] — som cilinders per weekdag
  recentDays: { date: string; cylinders: number; customers: number }[]; // laatste 90 dagen, gesorteerd asc
  weeklyTotals: { week: string; cylinders: number; days: number }[]; // laatste 12 weken, key "YYYY-WW"
  perYear: PerYearStat[];
}

// ─── Depot-klantdetectie ─────────────────────────────────────────────────────
// Klantnamen die beginnen met D00 t/m D28 zijn interne depots.
// Voeg aanvullende exacte namen toe in DEPOT_CUSTOMER_NAMES indien nodig.
export const DEPOT_CUSTOMER_NAMES: Set<string> = new Set([
  // Aanvullende exacte depot-namen (case-insensitief), buiten D00-D28:
  // 'depot emmen',
]);

function isDepotCustomer(name: string): boolean {
  const lower = name.toLowerCase();
  if (DEPOT_CUSTOMER_NAMES.has(lower)) return true;
  // Klantnamen die beginnen met D0 t/m D28 of D00 t/m D28 (intern depot-codeformaat)
  // \d{1,2} = 1 of 2 cijfers zodat zowel "D1 - NTG" als "D01 - NTG" matchen
  const m = lower.match(/^d(\d{1,2})(\b|[^0-9]|$)/);
  if (m) {
    const num = parseInt(m[1], 10);
    return num >= 0 && num <= 28;
  }
  return false;
}
// ─────────────────────────────────────────────────────────────────────────────


// Ensure any returned field is strictly a primitive string so React UI doesn't crash on render (Invariant 31)
function safeStr(val: any, fallback = 'Onbekend'): string {
  if (!val) return fallback;
  if (typeof val === 'string') return val;
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
     return String(val.name || val.Username || val.username || val.description || val.value || fallback);
  }
  return String(val);
}

const PAGE_SIZE = 1000;
const PARALLEL_BATCH_SIZE = 6;
// Voorspellingen gebruiken maximaal 449 dagen historie (lyBaseStart = today - 449); 455 dagen houdt een veilige marge en begrensd het netwerkverkeer structureel.
const AFNAME_LOOKBACK_DAYS = 455;

function getAfnameLookbackSinceIso(): string {
  return format(addDays(startOfDay(new Date()), -AFNAME_LOOKBACK_DAYS), 'yyyy-MM-dd');
}

interface FetchAllRowsOptions {
  minDatumIso?: string;
  orderByDatumDesc?: boolean;
}

async function fetchAllRows(
  tableName: string,
  columns = '*',
  options?: FetchAllRowsOptions,
) {
  const dynamicDb = supabase as any;

  const buildQuery = (headCount = false) => {
    let q = dynamicDb
      .from(tableName)
      .select(headCount ? 'id' : columns, headCount ? { count: 'exact', head: true } : undefined);
    if (options?.minDatumIso) {
      q = q.gte('Datum', options.minDatumIso);
    }
    if (!headCount) {
      if (options?.orderByDatumDesc) {
        q = q.order('Datum', { ascending: false }).order('id', { ascending: true });
      } else {
        q = q.order('id', { ascending: true });
      }
    }
    return q;
  };

  // Fast path: haal pagina 0 direct op; tabellen met < 1000 rijen (zoals Voorraad) zijn in 1 aanvraag klaar zonder extra HEAD count.
  const firstPage = await withTransientRetry<any[]>(async () => {
    const { data, error } = await buildQuery(false).range(0, PAGE_SIZE - 1);
    if (error) throw error;
    return data ?? [];
  });

  if (firstPage.length < PAGE_SIZE) {
    return firstPage;
  }

  const all: any[] = [...firstPage];

  const count = await withTransientRetry<number | null>(async () => {
    const { count: exactCount, error: countError } = await buildQuery(true);
    if (countError) return null;
    return exactCount;
  });

  if (count === null) {
    let page = 1;
    while (true) {
      const pageRows = await withTransientRetry<any[]>(async () => {
        const { data, error } = await buildQuery(false).range(
          page * PAGE_SIZE,
          (page + 1) * PAGE_SIZE - 1,
        );
        if (error) throw error;
        return data ?? [];
      });
      if (pageRows.length > 0) all.push(...pageRows);
      if (pageRows.length < PAGE_SIZE) break;
      page++;
    }
    return all;
  }

  const totalPages = Math.ceil(count / PAGE_SIZE);

  for (let startPage = 1; startPage < totalPages; startPage += PARALLEL_BATCH_SIZE) {
    const endPage = Math.min(startPage + PARALLEL_BATCH_SIZE, totalPages);
    const batchResults = await withTransientRetry<any[][]>(async () => {
      const batchPromises = [];
      for (let p = startPage; p < endPage; p++) {
        batchPromises.push(buildQuery(false).range(p * PAGE_SIZE, (p + 1) * PAGE_SIZE - 1));
      }
      const results = await Promise.all(batchPromises);
      return results.map((res) => {
        if (res.error) throw res.error;
        return res.data ?? [];
      });
    });
    for (const rows of batchResults) {
      if (rows.length > 0) all.push(...rows);
    }
  }

  return all;
}

const VOORRAAD_COLUMNS = 'id,SyncID,Locatie,Product,TypeVerpakking,Capaciteit,Aantal,created_at';
// Voorraad en afname worden apart bewaard, zodat een voorraadwijziging niet de hele afnamehistorie opnieuw ophaalt.
const VOORRAAD_KEY = ['fillVoorraadRows'];
const AFNAME_AGG_KEY = ['fillAfnameAgg'];
const AFNAME_KEY = ['fillAfnameRows'];
const PREDICTIONS_KEY = ['gasFlowPredictions'];
const AFNAME_COLUMNS = 'SyncID,Datum,Locatie,Product,TypeVerpakking,Capaciteit,Aantal,Klant,Stad,Gebruiker,created_at';

interface FillPlanAggRpcResponse {
  productStats: Array<{
    product: string;
    packageType: string;
    location: string;
    capacityPerUnit: number;
    isBundle: boolean;
    packSize: number;
    displayCapacityLiters: number;
    lyTarget4w: number;
    lyBase12w: number;
    buckets: Array<[number, number, number]>;
    scheduled: Record<string, number> | null;
  }>;
  customerSchedules: Array<{
    customerName: string;
    product: string;
    packageType: string;
    location: string;
    capacityPerUnit: number;
    lastDeliveryDate: string;
    medianInterval: number;
    avgAmount: number;
    deliveryCount: number;
  }>;
  intake: IntakeSummary;
  rawAfnameCount: number;
  voorraadSignature?: string | null;
}

async function fetchVoorraadSignatureRpc(): Promise<string | null> {
  const dynamicDb = supabase as any;
  if (typeof dynamicDb?.rpc !== 'function') return null;
  try {
    return await withTransientRetry<string | null>(async () => {
      const { data, error } = await dynamicDb.rpc('get_voorraad_signature');
      if (error) throw error;
      return typeof data === 'string' && data.length > 0 ? data : null;
    });
  } catch {
    return null;
  }
}

async function fetchFillPlanAggRpc(
  afnameSinceIso: string,
  todayIso: string,
): Promise<FillPlanAggRpcResponse | null> {
  const dynamicDb = supabase as any;
  if (typeof dynamicDb?.rpc !== 'function') return null;
  try {
    return await withTransientRetry<FillPlanAggRpcResponse | null>(async () => {
      const { data, error } = await dynamicDb.rpc('get_fill_plan_agg', {
        p_since: afnameSinceIso,
        p_today: todayIso,
      });
      if (error) throw error;
      if (!data || typeof data !== 'object' || !Array.isArray((data as any).productStats)) {
        return null;
      }
      return data as FillPlanAggRpcResponse;
    });
  } catch (rpcErr) {
    console.warn('[useGasFlowPredictor] RPC get_fill_plan_agg fallback:', rpcErr);
    return null;
  }
}

export function useGasFlowPredictor(enabled = true) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: PREDICTIONS_KEY,
    enabled,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const today = startOfDay(new Date());
      const todayIso = format(today, 'yyyy-MM-dd');
      const afnameSinceIso = getAfnameLookbackSinceIso();

      const [voorraadBundle, aggRpcData, pkgRows] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: VOORRAAD_KEY,
          queryFn: async () => {
            const [rows, rpcSignature] = await Promise.all([
              fetchAllRows('Voorraad', VOORRAAD_COLUMNS),
              fetchVoorraadSignatureRpc(),
            ]);
            return { rows, rpcSignature };
          },
          staleTime: Infinity,
        }),
        queryClient.fetchQuery({
          queryKey: AFNAME_AGG_KEY,
          queryFn: () => fetchFillPlanAggRpc(afnameSinceIso, todayIso),
          staleTime: Infinity,
        }),
        fetchCachedGasPackages(),
      ]);

      const voorraadRows = voorraadBundle.rows;
      const rpcVoorraadSig = voorraadBundle.rpcSignature;
      const stockLoadedAt = queryClient.getQueryState(VOORRAAD_KEY)?.dataUpdatedAt;

      // ── Bundel/pakket mapping: 1 bundel rij telt als N individuele cilinders ──
      // Bv. 800L bundel = 16 cilinders van 50L
      const packageMap = new Map<number, { mult: number; unitCap: number }>();
      for (const p of (pkgRows || [])) {
        if ((p as any).is_active === false) continue;
        const bundleCap = Number((p as any).bundle_capacity_liters);
        const mult = Math.max(1, Number((p as any).cylinders_per_pack) || 1);
        const unitCap = Math.max(1, Number((p as any).single_cylinder_liters) || 50);
        if (bundleCap > 0) packageMap.set(bundleCap, { mult, unitCap });
      }
      // Helper: converteer (cap, aantal) naar (effectiveCap, effectiveAantal)
      // gebaseerd op de mapping. Niet-bundels blijven onveranderd.
      const expandPackage = (cap: number, aantal: number): { cap: number; aantal: number } => {
        const m = packageMap.get(cap);
        if (!m) return { cap, aantal };
        return { cap: m.unitCap, aantal: aantal * m.mult };
      };

      const detectBundle = (rawCap: number, product: string, containerType?: any): { isBundle: boolean; packSize: number; displayCapacityLiters: number } => {
        const pkg = packageMap.get(rawCap);
        const typeStr = safeStr(containerType, '').toLowerCase();
        const prodLower = product.toLowerCase();
        const isBundle =
          Boolean(pkg && pkg.mult > 1) ||
          typeStr.includes('bundel') ||
          typeStr.includes('bundle') ||
          typeStr.includes('pakket') ||
          typeStr.includes('quad') ||
          prodLower.includes('bundle') ||
          prodLower.includes('bundel') ||
          ((typeStr.includes('offshore') || typeStr.includes('off-shore') || prodLower.includes('offshore') || prodLower.includes('off-shore')) && rawCap >= 200);
        const packSize = pkg ? pkg.mult : 1;
        const displayCapacityLiters = isBundle ? (rawCap >= 200 ? rawCap : 800) : rawCap;
        return { isBundle, packSize, displayCapacityLiters };
      };

      const weekdayTotals12wMap = new Map<string, number[]>();
      const weekdayBuckets12wMap = new Map<string, number[][]>();
      const lySeasonalMap = new Map<string, { target4w: number; base12w: number }>();
      const scheduledDemandByDateMap = new Map<string, Record<string, number>>();
      const productMetaMap = new Map<string, { isBundle: boolean; packSize: number; displayCapacityLiters: number }>();
      const customerSchedulesPerPKey = new Map<string, CustomerScheduleInput[]>();

      const buildFillPlanResultFromMaps = (
        intake: IntakeSummary,
        afnameRowCount: number,
        lastAfnameDate: Date | null,
        extra: {
          predictions: GasFlowPrediction[];
          hotspots: CustomerHotspot[];
          deadStock: DeadStockItem[];
          driverStats: DriverStat[];
          depotTotalByYear: Map<number, number>;
          churnRisks: ChurnRisk[];
        },
      ) => {
        // 2. Aggregate current stock (Voorraad) — key includes capacity per unit (and separate map with TypeVerpakking for fill planning)
        const stockMap = new Map<string, { current: number; capacityPerUnit: number; location: string }>();
        const fillStockMap = new Map<string, number>();
        for (const row of voorraadRows) {
          const product = safeStr(row.ContentDescription || row.SubCodeDescription || row.Product, '').trim();
          if (!product || product === 'Onbekend' || product.toLowerCase().includes('leeg')) continue;

          const syncIdStr = safeStr(row.SyncID || '', '').toLowerCase();
          const rawLoc = safeStr(row.DS_ENTITY_DESCRIPTION || row.CenterDescription || row.DS_CENTER_DESCRIPTION || row.Locatie, '').toLowerCase();
          const locStr = `${syncIdStr} ${rawLoc}`;
          const location = locStr.includes('tilburg') ? 'Tilburg' : locStr.includes('emmen') ? 'Emmen' : 'Overig';
          const rawCapacity = Math.max(1, Number(row.Capacity || row.Capaciteit) || 1);
          const rawCount = Number(row.Aantal) || 0;
          const exp = expandPackage(rawCapacity, rawCount);
          const rowCapacity = exp.cap;
          const rowAantal = exp.aantal;
          const key = `${product}__${location}__${rowCapacity}`;

          const pkgType = safeStr(row.TypeVerpakking || row.ContainerTypeDescr, '').trim();
          const fKey = `${product}__${pkgType}__${location}__${rowCapacity}`;
          const bInfo = detectBundle(rawCapacity, product, pkgType);
          const prevMeta = productMetaMap.get(fKey);
          if (!prevMeta || (bInfo.isBundle && !prevMeta.isBundle) || bInfo.packSize > prevMeta.packSize) {
            productMetaMap.set(fKey, bInfo);
          }

          if (!stockMap.has(key)) {
            stockMap.set(key, { current: 0, capacityPerUnit: rowCapacity, location });
          }
          stockMap.get(key)!.current += rowAantal;
          fillStockMap.set(fKey, (fillStockMap.get(fKey) || 0) + rowAantal);
        }

        const allFillKeys = new Set<string>([
          ...Array.from(customerSchedulesPerPKey.keys()),
          ...Array.from(weekdayTotals12wMap.keys()),
          ...Array.from(scheduledDemandByDateMap.keys()),
          ...Array.from(fillStockMap.keys()),
        ]);
        const mergedByCanonicalKey = new Map<string, FillPlanProductInput>();
        for (const fKey of allFillKeys) {
          const parts = fKey.split('__');
          if (parts.length < 4) continue;
          const [product, packageType, location, capStr] = parts;
          if (!product || !location || product === 'Onbekend') continue;
          if (isExcludedFillPlanProduct(product, packageType)) continue;
          const capacityPerUnit = Number(capStr) || 1;
          const exactStock = fillStockMap.get(fKey);
          const fallbackStock = stockMap.get(`${product}__${location}__${capacityPerUnit}`)?.current ?? 0;
          const startStock = exactStock !== undefined ? exactStock : (packageType ? 0 : fallbackStock);
          const meta = productMetaMap.get(fKey) || detectBundle(capacityPerUnit, product, packageType);
          const ly = lySeasonalMap.get(fKey);
          const seasonalFactor =
            ly && ly.target4w > 0 && ly.base12w > 0
              ? Math.min(1.35, Math.max(0.75, (ly.target4w / 4) / (ly.base12w / 12)))
              : 1.0;

          const normalizedProduct = isNonExistent300BarBundle({ product, packageType, isBundle: meta.isBundle })
            ? product.replace(/\s*300\s*bar\b/gi, '').replace(/\s+/g, ' ').trim()
            : product;
          const normalizedPackageType = isNonExistent300BarBundle({ product, packageType, isBundle: meta.isBundle })
            ? 'Bundles'
            : packageType;

          const candidate: FillPlanProductInput = {
            key: fKey,
            product: normalizedProduct,
            packageType: normalizedPackageType,
            location,
            capacityPerUnit,
            displayCapacityLiters: meta.displayCapacityLiters,
            isBundle: meta.isBundle,
            packSize: meta.packSize,
            startStock,
            weekdayTotals12w: weekdayTotals12wMap.get(fKey) || [0, 0, 0, 0, 0],
            weekdayBuckets12w: weekdayBuckets12wMap.get(fKey),
            seasonalFactor,
            customerSchedules: customerSchedulesPerPKey.get(fKey) || [],
            ...(scheduledDemandByDateMap.has(fKey)
              ? { scheduledDemandByDate: scheduledDemandByDateMap.get(fKey) }
              : {}),
          };

          const canonicalKey = buildSpecificMinStockKey(candidate);
          const existing = mergedByCanonicalKey.get(canonicalKey);
          if (!existing) {
            mergedByCanonicalKey.set(canonicalKey, candidate);
          } else {
            const prevDemand = existing.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0);
            const nextDemand = candidate.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0);
            const mergedTotals = [0, 1, 2, 3, 4].map(
              (d) => (existing.weekdayTotals12w[d] || 0) + (candidate.weekdayTotals12w[d] || 0),
            );
            let mergedBuckets: number[][] | undefined;
            if (existing.weekdayBuckets12w || candidate.weekdayBuckets12w) {
              mergedBuckets = [0, 1, 2, 3, 4].map((d) =>
                Array.from({ length: 12 }, (_, w) =>
                  (existing.weekdayBuckets12w?.[d]?.[w] ?? (existing.weekdayTotals12w[d] || 0) / 12) +
                  (candidate.weekdayBuckets12w?.[d]?.[w] ?? (candidate.weekdayTotals12w[d] || 0) / 12),
                ),
              );
            }
            let mergedScheduled = existing.scheduledDemandByDate
              ? { ...existing.scheduledDemandByDate }
              : undefined;
            if (candidate.scheduledDemandByDate) {
              mergedScheduled = mergedScheduled || {};
              for (const [dt, qty] of Object.entries(candidate.scheduledDemandByDate)) {
                mergedScheduled[dt] = (mergedScheduled[dt] || 0) + (qty || 0);
              }
            }
            const mergedSeasonal =
              prevDemand + nextDemand > 0
                ? ((existing.seasonalFactor ?? 1) * prevDemand + (candidate.seasonalFactor ?? 1) * nextDemand) /
                  (prevDemand + nextDemand)
                : existing.seasonalFactor ?? candidate.seasonalFactor ?? 1.0;

            mergedByCanonicalKey.set(canonicalKey, {
              ...existing,
              packageType:
                candidate.packageType.length > existing.packageType.length
                  ? candidate.packageType
                  : existing.packageType,
              isBundle: existing.isBundle || candidate.isBundle,
              packSize: Math.max(existing.packSize || 1, candidate.packSize || 1),
              displayCapacityLiters: Math.max(
                existing.displayCapacityLiters || 0,
                candidate.displayCapacityLiters || 0,
              ),
              startStock: (existing.startStock || 0) + (candidate.startStock || 0),
              weekdayTotals12w: mergedTotals,
              weekdayBuckets12w: mergedBuckets,
              seasonalFactor: mergedSeasonal,
              customerSchedules: [...existing.customerSchedules, ...candidate.customerSchedules],
              ...(mergedScheduled ? { scheduledDemandByDate: mergedScheduled } : {}),
            });
          }
        }
        const fillPlanInputs: FillPlanProductInput[] = Array.from(mergedByCanonicalKey.values());

        const { fillPlan, fillPlanByDay } = computeFillPlan(fillPlanInputs, {
          horizonDays: 5,
          safetyBuffer: 0,
          safetyBufferMode: 'units',
          method: 'ewma_seasonal',
          today,
        });

        const baseStock = summarizeStock(
          voorraadRows,
          stockLoadedAt ? new Date(stockLoadedAt).toISOString() : null,
        );

        return {
          ...extra,
          fillPlan,
          fillPlanByDay,
          fillPlanInputs,
          intake,
          stock: {
            ...baseStock,
            signature: rpcVoorraadSig || baseStock.signature,
          },
          lastUpdated: new Date(),
          _diagnostics: {
            afnameRows: afnameRowCount,
            voorraadRows: voorraadRows.length,
            lastAfnameDate,
          },
        };
      };

      // ── Fast path: server-side geaggregeerde Afname (get_fill_plan_agg: ~9 ms & ~588 kB i.p.v. 14 MB ruwe rijen) ──
      if (aggRpcData) {
        for (const ps of aggRpcData.productStats) {
          const cap = Math.max(1, Number(ps.capacityPerUnit) || 1);
          const fKey = `${ps.product}__${ps.packageType || ''}__${ps.location}__${cap}`;
          productMetaMap.set(fKey, {
            isBundle: Boolean(ps.isBundle),
            packSize: Math.max(1, Number(ps.packSize) || 1),
            displayCapacityLiters: Number(ps.displayCapacityLiters) || cap,
          });
          if (Array.isArray(ps.buckets) && ps.buckets.length > 0) {
            const totals = [0, 0, 0, 0, 0];
            const buckets = Array.from({ length: 5 }, () => new Array(12).fill(0));
            for (const entry of ps.buckets) {
              if (!Array.isArray(entry) || entry.length < 3) continue;
              const dowIdx = Number(entry[0]);
              const weekAge = Number(entry[1]);
              const qty = Number(entry[2]) || 0;
              if (dowIdx >= 0 && dowIdx < 5 && weekAge >= 0 && weekAge < 12 && qty > 0) {
                totals[dowIdx] += qty;
                buckets[dowIdx][weekAge] += qty;
              }
            }
            weekdayTotals12wMap.set(fKey, totals);
            weekdayBuckets12wMap.set(fKey, buckets);
          }
          const lyT = Number(ps.lyTarget4w) || 0;
          const lyB = Number(ps.lyBase12w) || 0;
          if (lyT > 0 || lyB > 0) {
            lySeasonalMap.set(fKey, { target4w: lyT, base12w: lyB });
          }
          if (ps.scheduled && typeof ps.scheduled === 'object') {
            const sched: Record<string, number> = {};
            for (const [dt, qty] of Object.entries(ps.scheduled)) {
              const n = Number(qty) || 0;
              if (n > 0) sched[dt] = n;
            }
            if (Object.keys(sched).length > 0) {
              scheduledDemandByDateMap.set(fKey, sched);
            }
          }
        }

        for (const cs of aggRpcData.customerSchedules || []) {
          const cap = Math.max(1, Number(cs.capacityPerUnit) || 1);
          const fKey = `${cs.product}__${cs.packageType || ''}__${cs.location}__${cap}`;
          const [yy, mm, dd] = String(cs.lastDeliveryDate || '').split('-').map(Number);
          if (!yy || !mm || !dd) continue;
          const lastDeliveryDate = new Date(yy, mm - 1, dd);
          if (!customerSchedulesPerPKey.has(fKey)) customerSchedulesPerPKey.set(fKey, []);
          customerSchedulesPerPKey.get(fKey)!.push({
            customerName: cs.customerName,
            lastDeliveryDate,
            medianInterval: Math.max(1, Number(cs.medianInterval) || 1),
            avgAmount: Number(cs.avgAmount) || 0,
            deliveryCount: Math.max(2, Number(cs.deliveryCount) || 2),
          });
        }

        const intake: IntakeSummary = {
          locations: Array.isArray(aggRpcData.intake?.locations) ? aggRpcData.intake.locations : [],
          lastReceivedAt: aggRpcData.intake?.lastReceivedAt ?? null,
        };
        let lastAfnameDate: Date | null = null;
        for (const loc of intake.locations) {
          if (!loc.lastDeliveryDate) continue;
          const [yy, mm, dd] = loc.lastDeliveryDate.split('-').map(Number);
          if (!yy || !mm || !dd) continue;
          const dt = new Date(yy, mm - 1, dd);
          if (!lastAfnameDate || dt > lastAfnameDate) lastAfnameDate = dt;
        }

        return buildFillPlanResultFromMaps(
          intake,
          Number(aggRpcData.rawAfnameCount) || 0,
          lastAfnameDate,
          {
            predictions: [],
            hotspots: [],
            deadStock: [],
            driverStats: [],
            depotTotalByYear: new Map(),
            churnRisks: [],
          },
        );
      }

      // ── Fallback path: ruwe Afname-rijen (alleen als get_fill_plan_agg niet beschikbaar is) ──
      const rawAfnameRows = await queryClient.fetchQuery({
        queryKey: AFNAME_KEY,
        queryFn: async () => {
          const dynamicDb = supabase as any;
          if (typeof dynamicDb?.rpc === 'function') {
            try {
              return await withTransientRetry<any[]>(async () => {
                const { data, error } = await dynamicDb.rpc('get_afname_for_fill_plan', {
                  p_since: afnameSinceIso,
                });
                if (error) throw error;
                return Array.isArray(data) ? data : [];
              });
            } catch (rpcErr) {
              console.warn('[useGasFlowPredictor] RPC get_afname_for_fill_plan fallback:', rpcErr);
            }
          }
          return fetchAllRows('Afname', AFNAME_COLUMNS, {
            minDatumIso: afnameSinceIso,
            orderByDatumDesc: true,
          });
        },
        staleTime: Infinity,
      });
      const afnameRows = deduplicateAfnameRows(rawAfnameRows);

      const in7Days = addDays(today, 7);
      const in10Days = addDays(today, 10);
      // Only consider deliveries from the last 12 months for predictions
      const cutoff = addDays(today, -365);
      // Last 12 weeks (84 days) for weekday baseline demand & EWMA buckets
      const cutoff12w = addDays(today, -84);
      // Last-year seasonal comparison windows (same 4-week window last year vs preceding 12 weeks last year)
      const lyTargetStart = addDays(today, -365);
      const lyTargetEnd = addDays(today, -337);
      const lyBaseStart = addDays(today, -449);
      const lyBaseEnd = addDays(today, -366);
      // Track latest delivery date per product-location-cap (for dead stock detection)
      const lastDeliveryPerPKey = new Map<string, Date>();
      // Churn risk: customers with regular history but gone silent
      const churnRiskMap = new Map<string, ChurnRisk>();
      // Track deliveries per driver per day (for driver statistics)
      const driverDays = new Map<string, Map<string, {
        cylinders: number; depotCylinders: number; customers: Map<string, number>; products: Map<string, number>; date: Date;
      }>>();

      // 1. Parse Afname to calculate per-customer delivery intervals
      const customerHistory = new Map<string, any[]>();
      // Globaal depot-totaal per jaar — telt ALLE depot-rijen, ook zonder chauffeur
      const depotTotalByYear = new Map<number, number>();

      for (const row of afnameRows) {
        // Datum is altijd vereist
        if (!row.Datum) continue;

        // Parse datum: try ISO string first, then YYYYMMDD
        let parsedDate: Date | null = null;
        const dateRaw = row.Datum;
        if (typeof dateRaw === 'string') {
          const dateStr = dateRaw.replace(/\s/g, '');
          if (dateStr.length === 8 && /^\d{8}$/.test(dateStr)) {
            const year = parseInt(dateStr.substring(0, 4));
            const month = parseInt(dateStr.substring(4, 6)) - 1;
            const day = parseInt(dateStr.substring(6, 8));
            parsedDate = new Date(year, month, day);
          } else {
            const d = new Date(dateStr);
            if (!isNaN(d.getTime())) parsedDate = d;
          }
        } else if (typeof dateRaw === 'number') {
          const d = new Date(dateRaw);
          if (!isNaN(d.getTime())) parsedDate = d;
        }
        if (!parsedDate || isNaN(parsedDate.getTime())) continue;

        const rawAantal = Number(row.Aantal) || 0;
        const rawCap    = Math.max(1, Number(row.Capaciteit || row.Capacity) || 1);
        const expanded  = expandPackage(rawCap, rawAantal);
        const aantal    = expanded.aantal;
        const cap       = expanded.cap;

        // Derive supply location from SyncID, Locatie, or legacy columns
        const syncIdStr = safeStr(row.SyncID || '', '').toLowerCase();
        const locColStr = safeStr(row.Locatie || row.CenterDescription || row.DS_CENTER_DESCRIPTION, '').toLowerCase();
        const combinedLocStr = `${syncIdStr} ${locColStr}`;
        const supplyLocDerived = combinedLocStr.includes('tilburg')
          ? 'Tilburg'
          : combinedLocStr.includes('emmen')
          ? 'Emmen'
          : safeStr(row.Locatie || row.CenterDescription || row.DS_CENTER_DESCRIPTION, 'Overig');

        // ── Globaal depot-totaal per jaar (ongeacht chauffeur, ook Aantal=0 telt als 1) ──
        {
          const globalCust = safeStr(row.Klant || row.DS_ENTITY_DESCRIPTION || row.CustomerName, '');
          if (isDepotCustomer(globalCust) || isDepotCustomer(supplyLocDerived)) {
            const yr = parsedDate.getFullYear();
            depotTotalByYear.set(yr, (depotTotalByYear.get(yr) || 0) + (aantal > 0 ? aantal : 1));
          }
        }

        // ── Chauffeur-statistieken: ALLE historische data (geen cutoff) ──
        const driverRaw = safeStr(row.Gebruiker || row.UserName || row.Username || row.username || row.User, '');
        if (driverRaw && driverRaw !== 'Onbekend' && aantal > 0) {
          const dateKey = `${parsedDate.getFullYear()}-${String(parsedDate.getMonth() + 1).padStart(2, '0')}-${String(parsedDate.getDate()).padStart(2, '0')}`;
          if (!driverDays.has(driverRaw)) driverDays.set(driverRaw, new Map());
          const days = driverDays.get(driverRaw)!;
          if (!days.has(dateKey)) days.set(dateKey, { cylinders: 0, depotCylinders: 0, customers: new Map(), products: new Map(), date: parsedDate });
          const dd = days.get(dateKey)!;
          dd.cylinders += aantal;
          const cust = safeStr(row.Klant || row.DS_ENTITY_DESCRIPTION || row.CustomerName, '');
          if (isDepotCustomer(cust)) {
            dd.depotCylinders += aantal;
          }
          if (cust && cust !== 'Onbekend') dd.customers.set(cust, (dd.customers.get(cust) || 0) + aantal);
          const prod = safeStr(row.Product || row.ContentDescription, '');
          if (prod && prod !== 'Onbekend') dd.products.set(prod, (dd.products.get(prod) || 0) + aantal);
        }

        // ── Voorspellingen & klanthistorie ──
        const customerName = row.Klant || row.DS_ENTITY_DESCRIPTION || row.CustomerName;
        const productName  = row.Product || row.ContentDescription;
        if (!productName || !customerName) continue;

        const prodStr = safeStr(productName).trim();
        if (prodStr.toLowerCase().includes('leeg')) continue;

        const pkgType = safeStr(row.TypeVerpakking || row.ContainerTypeDescription, '').trim();
        const custStr = safeStr(customerName).trim();
        // Voor 300 bar producten berekenen we de woensdag-/vrijdagrit naar Tilburg rechtstreeks uit
        // de actuele voorraad en klantafname van Tilburg; sla interne D00/D14-boekingen over om dubbeltelling te voorkomen.
        if (is300BarProduct({ product: prodStr, packageType: pkgType }) && isInterBranchTransferCustomer(custStr)) {
          continue;
        }
        const bundleInfo = detectBundle(rawCap, prodStr, pkgType);
        const normLoc = supplyLocDerived.toLowerCase().includes('tilburg')
          ? 'Tilburg'
          : supplyLocDerived.toLowerCase().includes('emmen')
          ? 'Emmen'
          : 'Overig';
        const fKey = `${prodStr}__${pkgType}__${normLoc}__${cap}`;
        const prevMeta = productMetaMap.get(fKey);
        if (!prevMeta || (bundleInfo.isBundle && !prevMeta.isBundle) || bundleInfo.packSize > prevMeta.packSize) {
          productMetaMap.set(fKey, bundleInfo);
        }

        // Reeds in Afname (afzet) geboekte toekomstige leveringen (Datum > vandaag): tel mee als geplande order op die leverdag zonder historische intervallen te verstoren
        const parsedDayStart = startOfDay(parsedDate);
        if (parsedDayStart > today) {
          if (aantal > 0) {
            const futureKey = `${parsedDayStart.getFullYear()}-${String(parsedDayStart.getMonth() + 1).padStart(2, '0')}-${String(parsedDayStart.getDate()).padStart(2, '0')}`;
            let perDate = scheduledDemandByDateMap.get(fKey);
            if (!perDate) {
              perDate = {};
              scheduledDemandByDateMap.set(fKey, perDate);
            }
            perDate[futureKey] = (perDate[futureKey] || 0) + aantal;
          }
          continue;
        }

        // Accumulate 12-week weekday totals & per-week buckets [5][12] (captures ALL customers, including sporadic/one-off orders)
        if (parsedDate >= cutoff12w && parsedDate <= today && aantal > 0) {
          const dow = parsedDate.getDay(); // 0=Sun..6=Sat
          if (dow >= 1 && dow <= 5) {
            let arr = weekdayTotals12wMap.get(fKey);
            if (!arr) {
              arr = [0, 0, 0, 0, 0];
              weekdayTotals12wMap.set(fKey, arr);
            }
            arr[dow - 1] += aantal;

            const weekAge = Math.min(11, Math.max(0, Math.floor(differenceInDays(today, parsedDate) / 7)));
            let buckets = weekdayBuckets12wMap.get(fKey);
            if (!buckets) {
              buckets = Array.from({ length: 5 }, () => new Array(12).fill(0));
              weekdayBuckets12wMap.set(fKey, buckets);
            }
            buckets[dow - 1][weekAge] += aantal;
          }
        }

        // Accumulate last-year seasonal comparison windows for YoY seasonal factor
        if (aantal > 0) {
          if (parsedDate >= lyTargetStart && parsedDate <= lyTargetEnd) {
            let ly = lySeasonalMap.get(fKey);
            if (!ly) { ly = { target4w: 0, base12w: 0 }; lySeasonalMap.set(fKey, ly); }
            ly.target4w += aantal;
          } else if (parsedDate >= lyBaseStart && parsedDate <= lyBaseEnd) {
            let ly = lySeasonalMap.get(fKey);
            if (!ly) { ly = { target4w: 0, base12w: 0 }; lySeasonalMap.set(fKey, ly); }
            ly.base12w += aantal;
          }
        }

        if (parsedDate < cutoff) continue;

        const key = `${customerName}__${prodStr}__${pkgType}__${cap}__${supplyLocDerived}`;
        if (!customerHistory.has(key)) customerHistory.set(key, []);

        customerHistory.get(key)!.push({
          date: parsedDate,
          aantal,
          cap,
          city: safeStr(row.Stad || row.TX_CITY || row.City || row.CustomerCity, 'Unknown'),
          product: prodStr,
          packageType: pkgType,
          customer: safeStr(customerName),
          supplyLocation: supplyLocDerived,
          driver: safeStr(row.Gebruiker || row.UserName || row.Username || row.username || row.User)
        });
      }

      const hotspots: CustomerHotspot[] = [];
      const productDemand7Days = new Map<string, number>();
      const productDemand10Days = new Map<string, number>();

      for (const [key, deliveries] of customerHistory.entries()) {
        // Sort by date ascending
        deliveries.sort((a, b) => a.date.getTime() - b.date.getTime());

        // Track latest delivery date per product-location-cap (all customers, even single delivery)
        for (const del of deliveries) {
          const locStr = del.supplyLocation.toLowerCase();
          const loc = locStr.includes('tilburg') ? 'Tilburg' : locStr.includes('emmen') ? 'Emmen' : 'Overig';
          const dPKey = `${del.product}__${loc}__${del.cap}`;
          const existing = lastDeliveryPerPKey.get(dPKey);
          if (!existing || del.date > existing) lastDeliveryPerPKey.set(dPKey, del.date);
        }

        if (deliveries.length < 2) continue; // Need at least 2 deliveries to calculate interval
        
        // Calculate intervals (median for robustness against holiday/outlier gaps) and recent-weighted average amount
        const intervals: number[] = [];
        let totalDays   = 0;
        let totalAantal = 0;

        for (let i = 1; i < deliveries.length; i++) {
          const days = differenceInDays(deliveries[i].date, deliveries[i-1].date);
          if (days > 0) {
            totalDays += days;
            intervals.push(days);
          }
          totalAantal += deliveries[i].aantal;
        }

        const avgInterval = Math.max(1, Math.round(totalDays / (deliveries.length - 1)));
        const medianInterval = Math.max(1, Math.round(intervals.length > 0 ? computeMedian(intervals) : avgInterval));
        // Recent-weighted average amount (last 6 deliveries weighted heavier for seasonal accuracy)
        const recentSlice = deliveries.slice(-6);
        const avgAmount = recentSlice.reduce((s, d) => s + d.aantal, 0) / recentSlice.length;
        const capPerUnit  = deliveries[deliveries.length - 1].cap; // capacity of this cylinder type
        const lastDelivery = deliveries[deliveries.length - 1];

        // Skip inactive customers: last delivery was more than 2× the median interval ago
        const daysSinceLast = differenceInDays(today, lastDelivery.date);
        if (daysSinceLast > medianInterval * 2) {
          // Churn risk: klant had regelmatig patroon maar is gestopt
          // Minimaal 3 leveringen voor betrouwbaar patroon
          if (deliveries.length >= 3) {
            const riskLevel: ChurnRisk['riskLevel'] = daysSinceLast > medianInterval * 3 ? 'Hoog' : 'Middel';
            const products = [...new Set(deliveries.map(d => d.product))];
            const existing = churnRiskMap.get(lastDelivery.customer);
            if (!existing) {
              churnRiskMap.set(lastDelivery.customer, {
                customerName: lastDelivery.customer,
                city: lastDelivery.city,
                lastDeliveryDate: lastDelivery.date,
                daysSinceLastDelivery: daysSinceLast,
                avgInterval: medianInterval,
                overdueBy: daysSinceLast - medianInterval,
                totalDeliveries: deliveries.length,
                avgCylindersPerDelivery: Math.round(totalAantal / (deliveries.length - 1)),
                products,
                driver: lastDelivery.driver !== 'Onbekend' ? lastDelivery.driver : undefined,
                riskLevel,
              });
            } else {
              // Merge producten; escaleer risico indien hoger
              for (const p of products) {
                if (!existing.products.includes(p)) existing.products.push(p);
              }
              if (riskLevel === 'Hoog') existing.riskLevel = 'Hoog';
              if (daysSinceLast > existing.daysSinceLastDelivery) {
                existing.daysSinceLastDelivery = daysSinceLast;
                existing.overdueBy = daysSinceLast - existing.avgInterval;
              }
            }
          }
          continue;
        }

        const nextDate = addDays(lastDelivery.date, medianInterval);

        // If next date is already passed or within 10 days, we aggregate demand
        if (isBefore(nextDate, in10Days)) {
          const product = lastDelivery.product;
          const supplyLocStr = lastDelivery.supplyLocation.toLowerCase();
          const location = supplyLocStr.includes('tilburg') ? 'Tilburg' : supplyLocStr.includes('emmen') ? 'Emmen' : 'Overig';
          const pKey = `${product}__${location}__${capPerUnit}`;

          if (isBefore(nextDate, in7Days)) {
            productDemand7Days.set(pKey, (productDemand7Days.get(pKey) || 0) + avgAmount);
            hotspots.push({
              customerName: lastDelivery.customer,
              city: lastDelivery.city,
              products: [product],
              nextDeliveryDate: nextDate,
              avgInterval: medianInterval,
              urgency: 'Kritiek',
              driver: lastDelivery.driver,
            });
          } else {
            productDemand10Days.set(pKey, (productDemand10Days.get(pKey) || 0) + avgAmount);

            hotspots.push({
              customerName: lastDelivery.customer,
              city: lastDelivery.city,
              products: [product],
              nextDeliveryDate: nextDate,
              avgInterval: medianInterval,
              urgency: 'Actie',
              driver: lastDelivery.driver,
            });
          }
        }

        // ── Vulplanning: sla klantschema op voor dynamische herberekening (elke horizon/buffer/methode) ──
        {
          const product = lastDelivery.product;
          const packageType = lastDelivery.packageType || '';
          const supplyLocStr = lastDelivery.supplyLocation.toLowerCase();
          const location = supplyLocStr.includes('tilburg') ? 'Tilburg' : supplyLocStr.includes('emmen') ? 'Emmen' : 'Overig';
          const fKey = `${product}__${packageType}__${location}__${capPerUnit}`;
          if (!customerSchedulesPerPKey.has(fKey)) customerSchedulesPerPKey.set(fKey, []);
          customerSchedulesPerPKey.get(fKey)!.push({
            customerName: lastDelivery.customer,
            lastDeliveryDate: lastDelivery.date,
            medianInterval,
            avgAmount,
            deliveryCount: deliveries.length,
          });
        }
      }

      // Group hotspots by customer if they need multiple products
      const groupedHotspots = Array.from(hotspots.reduce((acc, curr) => {
        if (!acc.has(curr.customerName)) {
          acc.set(curr.customerName, curr);
        } else {
          const existing = acc.get(curr.customerName)!;
          if (!existing.products.includes(curr.products[0])) {
            existing.products.push(curr.products[0]);
          }
          if (isBefore(curr.nextDeliveryDate, existing.nextDeliveryDate)) {
            existing.nextDeliveryDate = curr.nextDeliveryDate;
            existing.urgency = curr.urgency === 'Kritiek' || existing.urgency === 'Kritiek' ? 'Kritiek' : 'Actie';
          }
          if (curr.driver && curr.driver !== 'Onbekend') {
             existing.driver = curr.driver; // Inherit concrete drivers
          }
        }
        return acc;
      }, new Map<string, CustomerHotspot>()).values()).sort((a, b) => a.nextDeliveryDate.getTime() - b.nextDeliveryDate.getTime());

      // 2. Aggregate current stock (Voorraad) — key includes capacity per unit (and separate map with TypeVerpakking for fill planning)
      const stockMap = new Map<string, { current: number, capacityPerUnit: number, location: string }>();
      const fillStockMap = new Map<string, number>();
      for (const row of voorraadRows) {
        const product = safeStr(row.ContentDescription || row.SubCodeDescription || row.Product, '').trim();
        if (!product || product === 'Onbekend' || product.toLowerCase().includes('leeg')) continue;

        const syncIdStr = safeStr(row.SyncID || '', '').toLowerCase();
        const rawLoc = safeStr(row.DS_ENTITY_DESCRIPTION || row.CenterDescription || row.DS_CENTER_DESCRIPTION || row.Locatie, '').toLowerCase();
        const locStr = `${syncIdStr} ${rawLoc}`;
        const location = locStr.includes('tilburg') ? 'Tilburg' : locStr.includes('emmen') ? 'Emmen' : 'Overig';
        const rawCapacity = Math.max(1, Number(row.Capacity || row.Capaciteit) || 1);
        const rawCount = Number(row.Aantal) || 0;
        // Bundels uitsplitsen naar individuele cilinders
        const exp = expandPackage(rawCapacity, rawCount);
        const rowCapacity = exp.cap;
        const rowAantal = exp.aantal;
        const key = `${product}__${location}__${rowCapacity}`;

        const pkgType = safeStr(row.TypeVerpakking || row.ContainerTypeDescr, '').trim();
        const fKey = `${product}__${pkgType}__${location}__${rowCapacity}`;
        const bInfo = detectBundle(rawCapacity, product, pkgType);
        const prevMeta = productMetaMap.get(fKey);
        if (!prevMeta || (bInfo.isBundle && !prevMeta.isBundle) || bInfo.packSize > prevMeta.packSize) {
          productMetaMap.set(fKey, bInfo);
        }

        if (!stockMap.has(key)) {
          stockMap.set(key, { current: 0, capacityPerUnit: rowCapacity, location });
        }
        stockMap.get(key)!.current += rowAantal; // stuks
        fillStockMap.set(fKey, (fillStockMap.get(fKey) || 0) + rowAantal);
      }

      // 3. Gap Analysis
      const predictions: GasFlowPrediction[] = [];
      const allKeys = new Set([...Array.from(stockMap.keys()), ...Array.from(productDemand7Days.keys())]);

      for (const pKey of allKeys) {
        const parts = pKey.split('__');
        if (parts.length < 3) continue;
        const [product, location, capStr] = parts;
        if (!product || !location || product === 'Onbekend') continue;
        const capacityPerUnit = Number(capStr) || 1;

        const stock = stockMap.get(pKey) || { current: 0, capacityPerUnit, location };
        const d7  = productDemand7Days.get(pKey)  || 0;
        const d10 = (productDemand10Days.get(pKey) || 0) + d7;

        let status: 'Kritiek' | 'Actie' | 'OK' = 'OK';
        if (stock.current < d7 && d7 > 0) status = 'Kritiek';
        else if (stock.current < d10 && d10 > 0) status = 'Actie';
        else if (stock.current <= 0 && (d7 > 0 || d10 > 0)) status = 'Kritiek';

        if (d7 > 0 || stock.current > 0) {
          predictions.push({
            product,
            location,
            capacityPerUnit,
            currentStock: stock.current,
            capacity: stock.current * capacityPerUnit, // total liters
            predictedDemand7Days:  Math.round(d7),
            predictedDemand10Days: Math.round(d10),
            deficit: status === 'Kritiek' ? Math.round(d7 - stock.current) : 0,
            status
          });
        }
      }

      predictions.sort((a, b) => {
        if (a.status === 'Kritiek' && b.status !== 'Kritiek') return -1;
        if (b.status === 'Kritiek' && a.status !== 'Kritiek') return 1;
        if (a.status === 'Actie' && b.status === 'OK') return -1;
        if (b.status === 'Actie' && a.status === 'OK') return 1;
        return b.deficit - a.deficit;
      });

      // 4. Dead Stock Detection — voorraad zonder voorspelde vraag én geen levering de afgelopen 60 dagen
      const DEAD_STOCK_DAYS = 60;
      const deadStock: DeadStockItem[] = [];

      for (const pKey of stockMap.keys()) {
        const parts = pKey.split('__');
        if (parts.length < 3) continue;
        const [product, location, capStr] = parts;
        if (!product || !location || product === 'Onbekend') continue;
        const capacityPerUnit = Number(capStr) || 1;
        const stock = stockMap.get(pKey)!;
        if (stock.current <= 0) continue;
        if (productDemand7Days.has(pKey) || productDemand10Days.has(pKey)) continue;

        const lastDel = lastDeliveryPerPKey.get(pKey);
        const daysSince = lastDel ? differenceInDays(today, lastDel) : null;

        if (daysSince === null || daysSince > DEAD_STOCK_DAYS) {
          deadStock.push({ product, location, capacityPerUnit, currentStock: stock.current, daysSinceLastDelivery: daysSince });
        }
      }
      deadStock.sort((a, b) => b.currentStock - a.currentStock);

      // ── Bouw genormaliseerde FillPlanInputs (voor directe herberekening bij buffer/horizon/methode wijziging) ──
      // Koppel Afname en Voorraad op canonieke productsleutel zodat kleine spellingverschillen in Product of
      // TypeVerpakking (bv. punt, hoofdletters of "Act. Geïnt." vs. "Active Integrated") nooit tot 0-voorraad leiden.
      const allFillKeys = new Set<string>([
        ...Array.from(customerSchedulesPerPKey.keys()),
        ...Array.from(weekdayTotals12wMap.keys()),
        ...Array.from(scheduledDemandByDateMap.keys()),
        ...Array.from(fillStockMap.keys()),
      ]);
      const mergedByCanonicalKey = new Map<string, FillPlanProductInput>();
      for (const fKey of allFillKeys) {
        const parts = fKey.split('__');
        if (parts.length < 4) continue;
        const [product, packageType, location, capStr] = parts;
        if (!product || !location || product === 'Onbekend') continue;
        if (isExcludedFillPlanProduct(product, packageType)) continue;
        const capacityPerUnit = Number(capStr) || 1;
        const exactStock = fillStockMap.get(fKey);
        const fallbackStock = stockMap.get(`${product}__${location}__${capacityPerUnit}`)?.current ?? 0;
        const startStock = exactStock !== undefined ? exactStock : (packageType ? 0 : fallbackStock);
        const meta = productMetaMap.get(fKey) || detectBundle(capacityPerUnit, product, packageType);
        const ly = lySeasonalMap.get(fKey);
        const seasonalFactor =
          ly && ly.target4w > 0 && ly.base12w > 0
            ? Math.min(1.35, Math.max(0.75, (ly.target4w / 4) / (ly.base12w / 12)))
            : 1.0;

        const normalizedProduct = isNonExistent300BarBundle({ product, packageType, isBundle: meta.isBundle })
          ? product.replace(/\s*300\s*bar\b/gi, "").replace(/\s+/g, " ").trim()
          : product;
        const normalizedPackageType = isNonExistent300BarBundle({ product, packageType, isBundle: meta.isBundle })
          ? "Bundles"
          : packageType;

        const candidate: FillPlanProductInput = {
          key: fKey,
          product: normalizedProduct,
          packageType: normalizedPackageType,
          location,
          capacityPerUnit,
          displayCapacityLiters: meta.displayCapacityLiters,
          isBundle: meta.isBundle,
          packSize: meta.packSize,
          startStock,
          weekdayTotals12w: weekdayTotals12wMap.get(fKey) || [0, 0, 0, 0, 0],
          weekdayBuckets12w: weekdayBuckets12wMap.get(fKey),
          seasonalFactor,
          customerSchedules: customerSchedulesPerPKey.get(fKey) || [],
          ...(scheduledDemandByDateMap.has(fKey)
            ? { scheduledDemandByDate: scheduledDemandByDateMap.get(fKey) }
            : {}),
        };

        const canonicalKey = buildSpecificMinStockKey(candidate);
        const existing = mergedByCanonicalKey.get(canonicalKey);
        if (!existing) {
          mergedByCanonicalKey.set(canonicalKey, candidate);
        } else {
          const prevDemand = existing.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0);
          const nextDemand = candidate.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0);
          const mergedTotals = [0, 1, 2, 3, 4].map(
            (d) => (existing.weekdayTotals12w[d] || 0) + (candidate.weekdayTotals12w[d] || 0),
          );
          let mergedBuckets: number[][] | undefined;
          if (existing.weekdayBuckets12w || candidate.weekdayBuckets12w) {
            mergedBuckets = [0, 1, 2, 3, 4].map((d) =>
              Array.from({ length: 12 }, (_, w) =>
                (existing.weekdayBuckets12w?.[d]?.[w] ?? (existing.weekdayTotals12w[d] || 0) / 12) +
                (candidate.weekdayBuckets12w?.[d]?.[w] ?? (candidate.weekdayTotals12w[d] || 0) / 12),
              ),
            );
          }
          let mergedScheduled = existing.scheduledDemandByDate
            ? { ...existing.scheduledDemandByDate }
            : undefined;
          if (candidate.scheduledDemandByDate) {
            mergedScheduled = mergedScheduled || {};
            for (const [dt, qty] of Object.entries(candidate.scheduledDemandByDate)) {
              mergedScheduled[dt] = (mergedScheduled[dt] || 0) + (qty || 0);
            }
          }
          const mergedSeasonal =
            prevDemand + nextDemand > 0
              ? ((existing.seasonalFactor ?? 1) * prevDemand + (candidate.seasonalFactor ?? 1) * nextDemand) /
                (prevDemand + nextDemand)
              : existing.seasonalFactor ?? candidate.seasonalFactor ?? 1.0;

          mergedByCanonicalKey.set(canonicalKey, {
            ...existing,
            packageType:
              candidate.packageType.length > existing.packageType.length
                ? candidate.packageType
                : existing.packageType,
            isBundle: existing.isBundle || candidate.isBundle,
            packSize: Math.max(existing.packSize || 1, candidate.packSize || 1),
            displayCapacityLiters: Math.max(
              existing.displayCapacityLiters || 0,
              candidate.displayCapacityLiters || 0,
            ),
            startStock: (existing.startStock || 0) + (candidate.startStock || 0),
            weekdayTotals12w: mergedTotals,
            weekdayBuckets12w: mergedBuckets,
            seasonalFactor: mergedSeasonal,
            customerSchedules: [...existing.customerSchedules, ...candidate.customerSchedules],
            ...(mergedScheduled ? { scheduledDemandByDate: mergedScheduled } : {}),
          });
        }
      }
      const fillPlanInputs: FillPlanProductInput[] = Array.from(mergedByCanonicalKey.values());

      const { fillPlan, fillPlanByDay } = computeFillPlan(fillPlanInputs, {
        horizonDays: 5,
        safetyBuffer: 0,
        safetyBufferMode: 'units',
        method: 'ewma_seasonal',
        today,
      });

      // 5. Driver Statistics
      const last6Months: string[] = [];
      for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        last6Months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
      }

      const driverStats: DriverStat[] = [];
      for (const [driver, days] of driverDays.entries()) {
        const daysArr = Array.from(days.values());
        const totalCylinders = daysArr.reduce((s, d) => s + d.cylinders, 0);

        // Aggregate customers and products across all days
        const custTotals = new Map<string, number>();
        const prodTotals = new Map<string, number>();
        for (const d of daysArr) {
          for (const [c, n] of d.customers) custTotals.set(c, (custTotals.get(c) || 0) + n);
          for (const [p, n] of d.products)  prodTotals.set(p, (prodTotals.get(p) || 0) + n);
        }

        const topProducts = Array.from(prodTotals.entries())
          .sort((a, b) => b[1] - a[1]).slice(0, 5)
          .map(([product, total]) => ({ product, total }));
        const topCustomers = Array.from(custTotals.entries())
          .sort((a, b) => b[1] - a[1]).slice(0, 5)
          .map(([customer, total]) => ({ customer, total }));

        const lastDeliveryDate = daysArr.reduce((max, d) => d.date > max ? d.date : max, daysArr[0].date);

        // Monthly totals (last 6 months)
        const monthMap = new Map<string, number>();
        for (const d of daysArr) {
          const mKey = `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
          monthMap.set(mKey, (monthMap.get(mKey) || 0) + d.cylinders);
        }
        const monthlyTotals = last6Months.map(m => ({ month: m, cylinders: monthMap.get(m) || 0 }));

        // Day-of-week totals: 0=Ma … 6=Zo
        const dotw = new Array(7).fill(0);
        for (const d of daysArr) {
          const dow = (d.date.getDay() + 6) % 7; // JS: 0=Sun → remap to Mon=0
          dotw[dow] += d.cylinders;
        }

        // Recent days — last 90 days, sorted ascending
        const cutoff90 = addDays(today, -90);
        const recentDays = Array.from(days.entries())
          .filter(([, d]) => d.date >= cutoff90)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, d]) => ({ date, cylinders: d.cylinders, customers: d.customers.size }));

        // Weekly totals — last 12 ISO-ish weeks (Mon-based)
        const weekMap = new Map<string, { cylinders: number; days: number }>();
        for (const d of daysArr) {
          // ISO week: get Monday of the week
          const tmp = new Date(d.date);
          const dow = (tmp.getDay() + 6) % 7; // Mon=0
          tmp.setDate(tmp.getDate() - dow);
          const wKey = `${tmp.getFullYear()}-${String(tmp.getMonth() + 1).padStart(2, '0')}-${String(tmp.getDate()).padStart(2, '0')}`;
          if (!weekMap.has(wKey)) weekMap.set(wKey, { cylinders: 0, days: 0 });
          const w = weekMap.get(wKey)!;
          w.cylinders += d.cylinders;
          w.days += 1;
        }
        const weeklyTotals = Array.from(weekMap.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(-12)
          .map(([week, v]) => ({ week, cylinders: v.cylinders, days: v.days }));

        // Per-jaar statistieken
        const yearGroupMap = new Map<number, typeof daysArr>();
        for (const d of daysArr) {
          const y = d.date.getFullYear();
          if (!yearGroupMap.has(y)) yearGroupMap.set(y, []);
          yearGroupMap.get(y)!.push(d);
        }
        const perYear: PerYearStat[] = Array.from(yearGroupMap.entries())
          .sort(([a], [b]) => a - b)
          .map(([year, yDays]) => {
            const yTotal = yDays.reduce((s, d) => s + d.cylinders, 0);
            const yDepotTotal = yDays.reduce((s, d) => s + d.depotCylinders, 0);
            const yCust = new Map<string, number>();
            const yProd = new Map<string, number>();
            for (const d of yDays) {
              for (const [c, n] of d.customers) yCust.set(c, (yCust.get(c) || 0) + n);
              for (const [p, n] of d.products)  yProd.set(p, (yProd.get(p) || 0) + n);
            }
            const yMonthMap = new Map<string, number>();
            for (const d of yDays) {
              const mk = `${year}-${String(d.date.getMonth() + 1).padStart(2, '0')}`;
              yMonthMap.set(mk, (yMonthMap.get(mk) || 0) + d.cylinders);
            }
            const yMonthlyTotals = Array.from({ length: 12 }, (_, i) => {
              const mk = `${year}-${String(i + 1).padStart(2, '0')}`;
              return { month: mk, cylinders: yMonthMap.get(mk) || 0 };
            });
            const yDotw = new Array(7).fill(0);
            for (const d of yDays) yDotw[(d.date.getDay() + 6) % 7] += d.cylinders;
            const yWeekMap = new Map<string, { cylinders: number; days: number }>();
            for (const d of yDays) {
              const tmp = new Date(d.date);
              const wdow = (tmp.getDay() + 6) % 7;
              tmp.setDate(tmp.getDate() - wdow);
              const wKey = `${tmp.getFullYear()}-${String(tmp.getMonth() + 1).padStart(2, '0')}-${String(tmp.getDate()).padStart(2, '0')}`;
              if (!yWeekMap.has(wKey)) yWeekMap.set(wKey, { cylinders: 0, days: 0 });
              const yw = yWeekMap.get(wKey)!; yw.cylinders += d.cylinders; yw.days += 1;
            }
            const yWeeklyTotals = Array.from(yWeekMap.entries())
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([week, v]) => ({ week, cylinders: v.cylinders, days: v.days }));
            const yAllDays = [...yDays]
              .sort((a, b) => a.date.getTime() - b.date.getTime())
              .map(d => ({
                date: `${d.date.getFullYear()}-${String(d.date.getMonth() + 1).padStart(2, '0')}-${String(d.date.getDate()).padStart(2, '0')}`,
                cylinders: d.cylinders, customers: d.customers.size,
              }));
            const yLast = yDays.reduce((max, d) => d.date > max ? d.date : max, yDays[0].date);
            return {
              year, totalCylinders: yTotal, totalDepotCylinders: yDepotTotal, totalDeliveryDays: yDays.length,
              avgCylindersPerDay: Math.round(yTotal / yDays.length),
              uniqueCustomers: yCust.size,
              topProducts: Array.from(yProd.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([product, total]) => ({ product, total })),
              topCustomers: Array.from(yCust.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([customer, total]) => ({ customer, total })),
              monthlyTotals: yMonthlyTotals, dayOfWeekTotals: yDotw,
              weeklyTotals: yWeeklyTotals, allDays: yAllDays, lastDeliveryDate: yLast,
            };
          });

        const totalDepotCylinders = daysArr.reduce((s, d) => s + d.depotCylinders, 0);
        driverStats.push({
          driver,
          totalCylinders,
          totalDepotCylinders,
          totalDeliveryDays: daysArr.length,
          avgCylindersPerDay: Math.round(totalCylinders / daysArr.length),
          uniqueCustomers: custTotals.size,
          topProducts,
          topCustomers,
          lastDeliveryDate,
          monthlyTotals,
          dayOfWeekTotals: dotw,
          recentDays,
          weeklyTotals,
          perYear,
        });
      }
      driverStats.sort((a, b) => b.totalCylinders - a.totalCylinders);

      // 6. Churn risks — sorteer: Hoog eerst, daarna op meeste dagen te laat
      const churnRisks = Array.from(churnRiskMap.values()).sort((a, b) => {
        if (a.riskLevel === 'Hoog' && b.riskLevel !== 'Hoog') return -1;
        if (b.riskLevel === 'Hoog' && a.riskLevel !== 'Hoog') return 1;
        return b.overdueBy - a.overdueBy;
      });

      // Find most recent Afname date
      let lastAfnameDate: Date | null = null;
      for (const row of afnameRows) {
        if (!row.Datum) continue;
        const dateRaw = row.Datum;
        let d: Date | null = null;
        if (typeof dateRaw === 'string') {
          const s = dateRaw.replace(/\s/g, '');
          if (s.length === 8 && /^\d{8}$/.test(s)) {
            d = new Date(parseInt(s.slice(0, 4)), parseInt(s.slice(4, 6)) - 1, parseInt(s.slice(6, 8)));
          } else {
            const parsed = new Date(s);
            if (!isNaN(parsed.getTime())) d = parsed;
          }
        }
        if (d && !isNaN(d.getTime()) && (!lastAfnameDate || d > lastAfnameDate)) lastAfnameDate = d;
      }

      return {
        predictions,
        hotspots: groupedHotspots,
        deadStock,
        driverStats,
        depotTotalByYear,
        churnRisks,
        fillPlan,
        fillPlanByDay,
        fillPlanInputs,
        intake: summarizeIntake(rawAfnameRows),
        stock: {
          ...summarizeStock(voorraadRows, stockLoadedAt ? new Date(stockLoadedAt).toISOString() : null),
          ...(rpcVoorraadSig ? { signature: rpcVoorraadSig } : {}),
        },
        lastUpdated: new Date(),
        _diagnostics: {
          afnameRows: afnameRows.length,
          voorraadRows: voorraadRows.length,
          lastAfnameDate,
        }
      };
    },
    // Geen vaste herlaadtimer: useLatestIntakeMoment en useLatestStockSignature merken wijzigingen op.
  });
}

/** Haalt voorraad, afname of beide opnieuw op en rekent het vuladvies daarna opnieuw uit. */
export function useFillDataReload() {
  const queryClient = useQueryClient();
  return useCallback(
    (kind: 'stock' | 'intake' | 'all' = 'all') => {
      if (kind !== 'intake') queryClient.removeQueries({ queryKey: VOORRAAD_KEY });
      if (kind !== 'stock') {
        queryClient.removeQueries({ queryKey: AFNAME_AGG_KEY });
        queryClient.removeQueries({ queryKey: AFNAME_KEY });
      }
      return queryClient.refetchQueries({ queryKey: PREDICTIONS_KEY });
    },
    [queryClient],
  );
}

/** Lichte controle op de voorraad: server-side vingerafdruk in 1 ms (fallback naar paginering). */
export function useLatestStockSignature(enabled = true) {
  return useQuery({
    queryKey: ['voorraadSignature'],
    enabled,
    queryFn: async (): Promise<string> => {
      const rpcSig = await fetchVoorraadSignatureRpc();
      if (rpcSig) return rpcSig;
      const rows: { id: string; Aantal: number }[] = [];
      for (let page = 0; ; page++) {
        const { data, error } = await (supabase as any)
          .from('Voorraad')
          .select('id,Aantal')
          .order('id', { ascending: true })
          .range(page * PAGE_SIZE, (page + 1) * PAGE_SIZE - 1);
        if (error) throw error;
        rows.push(...(data ?? []));
        if (!data || data.length < PAGE_SIZE) break;
      }
      return stockSignature(rows);
    },
    staleTime: 0,
    refetchInterval: INTAKE_CHECK_MINUTES * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}

export const INTAKE_CHECK_MINUTES = 2;

/** Lichte controle: wanneer kwam de nieuwste afnameregel binnen? Eén kleine aanvraag in plaats van de hele historie. */
export function useLatestIntakeMoment(enabled = true) {
  return useQuery({
    queryKey: ['afnameLatestMoment'],
    enabled,
    queryFn: async (): Promise<string | null> => {
      const afnameSinceIso = getAfnameLookbackSinceIso();
      const { data, error } = await (supabase as any)
        .from('Afname')
        .select('created_at')
        .gte('Datum', afnameSinceIso)
        .order('created_at', { ascending: false, nullsFirst: false })
        .limit(1);
      if (error) throw error;
      return data?.[0]?.created_at ?? null;
    },
    staleTime: 0, // de app-standaard van 5 minuten zou de controle bij terugkeer naar het scherm overslaan
    refetchInterval: INTAKE_CHECK_MINUTES * 60 * 1000,
    refetchOnWindowFocus: true,
  });
}
