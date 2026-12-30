import { useState, useEffect, useMemo, lazy, Suspense, useCallback } from "react";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";

// Type definitions for RPC responses
interface DailyProductionData {
  production_date: string;
  cylinder_count: number;
  dry_ice_kg: number;
}

interface GasTypeDistributionData {
  gas_type_id: string | null;
  gas_type_name: string;
  gas_type_color: string;
  total_cylinders: number;
  is_digital?: boolean;
  is_external?: boolean;
}

interface GasCategoryDistributionData {
  category_id: string | null;
  category_name: string;
  total_cylinders: number;
}

interface EfficiencyData {
  total_orders: number;
  completed_orders: number;
  pending_orders: number;
  cancelled_orders: number;
  efficiency_rate: number;
  total_cylinders: number;
  completed_cylinders: number;
}

interface DryIceEfficiencyData {
  total_orders: number;
  completed_orders: number;
  pending_orders: number;
  cancelled_orders: number;
  efficiency_rate: number;
  total_kg: number;
  completed_kg: number;
}

interface CustomerTotalsData {
  customer_id: string | null;
  customer_name: string;
  total_cylinders: number;
  total_dry_ice_kg: number;
  entity_kind?: "intern" | "verzamel" | "extern";
}

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  BarChart3,
  Building2,
  Cylinder,
  Snowflake,
  CalendarIcon,
  TrendingUp,
  Package,
  CheckCircle2,
  Clock,
  GitCompare,
  Sparkles,
  ChevronDown,
  ChevronUp,
  EyeOff,
  Globe,
  TrendingDown,
  Minus,
  Download,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useYearlyTargetsSetting } from "@/hooks/useYearlyTargetsSetting";
import { classifyReportCustomer, groupByCustomer } from "@/lib/customerNormalize";
import { getEffectiveItalyKeys, isItalyOrderedProduct } from "@/lib/fillPlanItaly";
import { ItalyProductsDialog, type ItalySelectableProduct } from "./ItalyProductsDialog";
import { ChartSkeleton, StatCardSkeleton } from "@/components/ui/skeletons";
import { StatCard } from "@/components/ui/stat-card";

// Lazy load heavy chart components
const YearComparisonReport = lazy(() => import("./YearComparisonReport").then(m => ({ default: m.YearComparisonReport })));
const CumulativeGasTypeChart = lazy(() => import("./CumulativeGasTypeChart").then(m => ({ default: m.CumulativeGasTypeChart })));
const CumulativeCylinderSizeChart = lazy(() => import("./CumulativeCylinderSizeChart").then(m => ({ default: m.CumulativeCylinderSizeChart })));
const ProductionHeatMap = lazy(() => import("./ProductionHeatMap").then(m => ({ default: m.ProductionHeatMap })));
const CustomerSegmentation = lazy(() => import("./CustomerSegmentation").then(m => ({ default: m.CustomerSegmentation })));
const YoYInsights = lazy(() => import("./YoYInsights").then(m => ({ default: m.YoYInsights })));
const LocationComparisonReport = lazy(() => import("./LocationComparisonReport").then(m => ({ default: m.LocationComparisonReport })));
const MonthlyReport = lazy(() => import("./MonthlyReport").then(m => ({ default: m.MonthlyReport })));
const YearlyReport = lazy(() => import("./YearlyReport").then(m => ({ default: m.YearlyReport })));
const TopCustomersWidget = lazy(() => import("./TopCustomersWidget").then(m => ({ default: m.TopCustomersWidget })));



// Loading fallback component with skeleton
const ChartLoadingFallback = () => (
  <ChartSkeleton height={300} showLegend={false} />
);
import { format, startOfMonth, endOfMonth, subMonths, startOfWeek, endOfWeek, differenceInDays, startOfYear, endOfYear, subYears, isSameDay, isSameMonth, isSameYear } from "date-fns";
import { nl } from "date-fns/locale";
import { cn, formatNumber, normalizeDatum } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  Area,
  BarChart,
  Bar,
  Legend,
  Cell,
  LabelList,
  ReferenceArea,
} from "recharts";

type DateRange = {
  from: Date;
  to: Date;
};

interface GasCylinderOrder {
  id: string;
  order_number: string;
  customer_name: string;
  gas_type: string;
  gas_type_id: string | null;
  gas_grade: "medical" | "technical";
  cylinder_count: number;
  scheduled_date: string;
  status: string;
  pressure: number;
  notes: string | null;
}

interface DryIceOrder {
  id: string;
  order_number: string;
  customer_name: string;
  product_type: string;
  quantity_kg: number;
  scheduled_date: string;
  status: string;
}

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

interface ProductionReportsProps {
  refreshKey?: number;
  onDataChanged?: () => void;
  location?: ProductionLocation;
  dateRange?: DateRange;
  onDateRangeChange?: (range: DateRange) => void;
  hideDigital?: boolean;
  onHideDigitalChange?: (value: boolean) => void;
  hideExternal?: boolean;
  onHideExternalChange?: (value: boolean) => void;
  /** Toon ook gemiddelde per werkdag, klanten, tempo en afwijkingen (recht: KPI-dashboard bekijken). */
  showKpis?: boolean;
}

import { getGasColor } from "@/constants/gasColors";
import { ReportExcelButton, ReportHeader, ReportKpiTile } from "./ReportHeader";
import { KPIDashboard } from "./KPIDashboard";
import { useSearchParams } from "react-router-dom";
import { calendarYearProgress, reportChange, REPORT_TABS, reportUsesSharedPeriod, resolveReportTab, type ReportTabValue } from "@/lib/reportPresentation";
import { MONTHS_SHORT } from "@/lib/pdf/solPdfTheme";
import {
  calculatePercentageChange,
  getComparisonRange,
  isYearToDateRange,
  mapProductionLocation,
  matchesPressureFilter,
  resolveRowPressure,
  type PressureFilter,
} from "@/lib/productionMetrics";
import {
  fetchCachedDailyDryIceSeries,
  fetchCachedDryIceEfficiency,
  fetchCachedGasTypes,
  fetchCachedProductieDailyAgg,
  fetchCachedProductiePeriodAggOrNull,
} from "@/lib/productieReportCache";

function countWorkdaysInclusive(start: Date, end: Date): number {
  let count = 0;
  const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  while (d.getTime() <= last.getTime()) {
    const day = d.getDay();
    if (day !== 0 && day !== 6) count++;
    d.setDate(d.getDate() + 1);
  }
  return Math.max(1, count);
}

function parseCapacityLiters(categoryName: string): number | null {
  const match = /^(\d+(?:[.,]\d+)?)\s*L$/i.exec(categoryName.trim());
  if (!match) return null;
  const val = Number(match[1].replace(",", "."));
  return Number.isFinite(val) ? val : null;
}

export function ProductionReports({
  refreshKey = 0,
  onDataChanged,
  location = "all",
  dateRange: externalDateRange,
  onDateRangeChange,
  hideDigital: externalHideDigital,
  onHideDigitalChange,
  hideExternal: externalHideExternal,
  onHideExternalChange,
  showKpis = true
}: ProductionReportsProps) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [showDataTable, setShowDataTable] = useState(false);

  // Server-side aggregated data
  const [dailyProduction, setDailyProduction] = useState<DailyProductionData[]>([]);
  const [dailyLocationSeries, setDailyLocationSeries] = useState<
    { date: string; emmen: number; tilburg: number; emmenOrders: number; tilburgOrders: number }[]
  >([]);
  const [gasTypeDistributionData, setGasTypeDistributionData] = useState<GasTypeDistributionData[]>([]);
  const [previousGasTypeDistributionData, setPreviousGasTypeDistributionData] = useState<GasTypeDistributionData[]>([]);
  const [gasCategoryDistributionData, setGasCategoryDistributionData] = useState<GasCategoryDistributionData[]>([]);
  const hideDigital = externalHideDigital ?? false;
  const setHideDigital = (val: boolean) => onHideDigitalChange?.(val);
  const [internalHideExternal, setInternalHideExternal] = useState(true);
  const hideExternal = externalHideExternal ?? internalHideExternal;
  const setHideExternal = (val: boolean) => {
    setInternalHideExternal(val);
    onHideExternalChange?.(val);
  };
  const {
    config: italyConfig,
    isSaving: isSavingItaly,
    saveConfig: saveItalyConfig,
  } = useItalyProductsSetting();
  const { getTargetsForYear } = useYearlyTargetsSetting();
  const [italyDialogOpen, setItalyDialogOpen] = useState(false);
  const [selectableItalyProducts, setSelectableItalyProducts] = useState<ItalySelectableProduct[]>([]);
  const selectedItalyCount = useMemo(
    () =>
      getEffectiveItalyKeys(
        selectableItalyProducts.map((p) => p.product),
        italyConfig,
      ).length,
    [selectableItalyProducts, italyConfig],
  );
  const [hasDigitalTypes, setHasDigitalTypes] = useState(false);
  const [hasExternalTypes, setHasExternalTypes] = useState(false);
  const [cylinderEfficiency, setCylinderEfficiency] = useState<EfficiencyData | null>(null);
  const [dryIceEfficiency, setDryIceEfficiency] = useState<DryIceEfficiencyData | null>(null);
  const [prevCylinderEfficiency, setPrevCylinderEfficiency] = useState<EfficiencyData | null>(null);
  const [prevDryIceEfficiency, setPrevDryIceEfficiency] = useState<DryIceEfficiencyData | null>(null);
  const [customerTotals, setCustomerTotals] = useState<CustomerTotalsData[]>([]);

  const [internalDateRange, setInternalDateRange] = useState<DateRange>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date())
  });

  // Use external dateRange if provided, otherwise use internal state
  const dateRange = externalDateRange || internalDateRange;
  const setDateRange = (range: DateRange) => {
    if (onDateRangeChange) {
      onDateRangeChange(range);
    } else {
      setInternalDateRange(range);
    }
  };

  const [cylinderOrders, setCylinderOrders] = useState<GasCylinderOrder[]>([]);
  const [dryIceOrders, setDryIceOrders] = useState<DryIceOrder[]>([]);
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = resolveReportTab(searchParams.get("rapport"));
  const setActiveTab = (tab: ReportTabValue) => {
    const next = new URLSearchParams(searchParams);
    if (tab === "overzicht") next.delete("rapport");
    else next.set("rapport", tab);
    setSearchParams(next, { replace: true });
  };
  const [productionChartView, setProductionChartView] = useState<"both" | "cylinders" | "dryIce">("both");
  const [distributionView, setDistributionView] = useState<"type" | "category" | "pressure">("type");
  const [pressureFilter, setPressureFilter] = useState<PressureFilter>("all");
  const [pressureSplit, setPressureSplit] = useState<{
    p200: number;
    p300: number;
    prevP200: number;
    prevP300: number;
    top300Products: { name: string; count: number; prevCount: number }[];
  }>({ p200: 0, p300: 0, prevP200: 0, prevP300: 0, top300Products: [] });


  // Previous period stats for trend calculations
  const [previousPeriodStats, setPreviousPeriodStats] = useState({
    cylinderOrders: 0,
    totalCylinders: 0,
    dryIceOrders: 0,
    totalDryIce: 0,
    completed: 0,
    pending: 0
  });

  // Determine if dry ice should be shown (only for Emmen or All)
  const showDryIce = location !== "sol_tilburg";

  // Unfiltered period data fetched ONLY when the date range or refreshKey changes.
  // Location, pressure, digital, and external toggles filter client-side in 0ms without re-querying Supabase.
  const [rawPeriodPayload, setRawPeriodPayload] = useState<{
    fromDate: string;
    toDate: string;
    prevFromDate: string;
    prevToDate: string;
    allCurrentDailyRows: any[];
    allPrevDailyRows: any[];
    allDetailRows: any[] | null;
    gasTypesData: any[];
  } | null>(null);
  const [rawDryIcePayload, setRawDryIcePayload] = useState<{
    key: string;
    current: DryIceEfficiencyData | null;
    previous: DryIceEfficiencyData | null;
    dailySeries: { date: string; dry_ice_kg: number }[];
  } | null>(null);

  const periodFromIso = format(dateRange.from, "yyyy-MM-dd");
  const periodToIso = format(dateRange.to, "yyyy-MM-dd");

  const fetchReportData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const fromDate = periodFromIso;
      const toDate = periodToIso;
      const comparison = getComparisonRange(dateRange.from, dateRange.to);
      const prevFromDate = format(comparison.from, "yyyy-MM-dd");
      const prevToDate = format(comparison.to, "yyyy-MM-dd");
      const isTilburg = location === "sol_tilburg";

      const getDryIce = async (f: string, t: string) => {
        if (isTilburg) {
          return [{ total_kg: 0, total_orders: 0, completed_orders: 0, pending_orders: 0, cancelled_orders: 0 }];
        }
        return await fetchCachedDryIceEfficiency(f, t, "sol_emmen", { refreshKey });
      };

      const [allCurrentDailyRows, allPrevDailyRows, allDetailRows, dryIceData, prevDryIceData, dailyDryIceSeries, gasTypesData] =
        await Promise.all([
          fetchCachedProductieDailyAgg(fromDate, toDate, { refreshKey }),
          fetchCachedProductieDailyAgg(prevFromDate, prevToDate, { refreshKey }),
          fetchCachedProductiePeriodAggOrNull(fromDate, toDate, { refreshKey }),
          getDryIce(fromDate, toDate),
          getDryIce(prevFromDate, prevToDate),
          isTilburg
            ? Promise.resolve([])
            : fetchCachedDailyDryIceSeries(fromDate, toDate, "sol_emmen", { refreshKey }).catch(() => []),
          fetchCachedGasTypes({ refreshKey }),
        ]);

      setRawPeriodPayload({
        fromDate,
        toDate,
        prevFromDate,
        prevToDate,
        allCurrentDailyRows,
        allPrevDailyRows,
        allDetailRows,
        gasTypesData: gasTypesData || [],
      });

      if (!isTilburg) {
        setRawDryIcePayload({
          key: `${fromDate}:${toDate}:${refreshKey}`,
          current: (dryIceData as any)?.[0] || null,
          previous: (prevDryIceData as any)?.[0] || null,
          dailySeries: dailyDryIceSeries,
        });
      }

      setCylinderOrders([]);
      setDryIceOrders([]);
    } catch (error) {
      console.error("[ProductionReports] Error fetching report data:", error);
      setLoadError("De rapportcijfers konden niet volledig worden geladen. Probeer opnieuw; ontbrekende gegevens zijn niet nul.");
    } finally {
      setLoading(false);
    }
  }, [periodFromIso, periodToIso, refreshKey, dateRange.from, dateRange.to, location]);

  // Primary fetch only runs when period or refreshKey changes
  useEffect(() => {
    fetchReportData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodFromIso, periodToIso, refreshKey]);

  // If user started on Tilburg (where dry ice was skipped) and switches to Emmen/All, load dry ice once without re-fetching Productie
  useEffect(() => {
    if (location === "sol_tilburg" || !rawPeriodPayload) return;
    const expectedKey = `${periodFromIso}:${periodToIso}:${refreshKey}`;
    if (rawDryIcePayload?.key === expectedKey) return;
    let active = true;
    (async () => {
      try {
        const [dryIceData, prevDryIceData, dailyDryIceSeries] = await Promise.all([
          fetchCachedDryIceEfficiency(rawPeriodPayload.fromDate, rawPeriodPayload.toDate, "sol_emmen", { refreshKey }),
          fetchCachedDryIceEfficiency(rawPeriodPayload.prevFromDate, rawPeriodPayload.prevToDate, "sol_emmen", { refreshKey }),
          fetchCachedDailyDryIceSeries(rawPeriodPayload.fromDate, rawPeriodPayload.toDate, "sol_emmen", { refreshKey }).catch(() => []),
        ]);
        if (!active) return;
        setRawDryIcePayload({
          key: expectedKey,
          current: (dryIceData as any)?.[0] || null,
          previous: (prevDryIceData as any)?.[0] || null,
          dailySeries: dailyDryIceSeries,
        });
      } catch (err) {
        console.error("[ProductionReports] Error fetching dry ice data:", err);
      }
    })();
    return () => {
      active = false;
    };
  }, [location, periodFromIso, periodToIso, refreshKey, rawPeriodPayload, rawDryIcePayload?.key]);

  // Client-side derivation whenever location, pressure, digital, or external toggles change (0ms, no DB roundtrip)
  useEffect(() => {
    if (!rawPeriodPayload) return;
    const {
      prevFromDate,
      prevToDate,
      allCurrentDailyRows,
      allPrevDailyRows,
      allDetailRows,
      gasTypesData,
    } = rawPeriodPayload;

    const locationParam = location === "all" ? null : location;
    const isTilburg = location === "sol_tilburg";
    const filterByLocation = (rows: any[]) =>
      locationParam ? rows.filter((r: any) => mapProductionLocation(r.Locatie) === locationParam) : rows;

    const rawCurrentRows = filterByLocation(allCurrentDailyRows);
    const rawPrevRows = filterByLocation(allPrevDailyRows);
    const rawDetailRows = allDetailRows ? filterByLocation(allDetailRows) : null;

    const gasTypeMap = new Map<string, any>(gasTypesData?.map((gt) => [gt.name, gt]) || []);

    const productMap = new Map<string, ItalySelectableProduct>();
    for (const gt of gasTypesData || []) {
      if (gt?.name && !productMap.has(gt.name)) {
        productMap.set(gt.name, { product: String(gt.name) });
      }
    }
    for (const row of rawCurrentRows) {
      const name = row?.Product;
      if (name && !productMap.has(name)) {
        productMap.set(name, {
          product: String(name),
          location: row.Locatie ? (mapProductionLocation(row.Locatie) === "sol_tilburg" ? "Tilburg" : "Emmen") : undefined,
          displayCapacityLiters: row.Capaciteit ? Number(row.Capaciteit) : undefined,
        });
      }
    }
    setSelectableItalyProducts(Array.from(productMap.values()));

    const includeBaseRow = (row: any) => {
      const meta = gasTypeMap.get(row.Product);
      const isExt = Boolean(meta?.is_external) || isItalyOrderedProduct(row.Product, italyConfig);
      return (!hideDigital || !meta?.is_digital) && (!hideExternal || !isExt);
    };
    const baseCurrentRows = rawCurrentRows.filter(includeBaseRow);
    const basePrevRows = rawPrevRows.filter(includeBaseRow);

    let p200 = 0;
    let p300 = 0;
    const cur300ByProd = new Map<string, number>();
    for (const row of baseCurrentRows) {
      const qty = Number(row.Aantal) || 0;
      if (resolveRowPressure(row) === 300) {
        p300 += qty;
        const name = row.Product || "Onbekend";
        cur300ByProd.set(name, (cur300ByProd.get(name) || 0) + qty);
      } else {
        p200 += qty;
      }
    }
    let prevP200 = 0;
    let prevP300 = 0;
    const prev300ByProd = new Map<string, number>();
    for (const row of basePrevRows) {
      const qty = Number(row.Aantal) || 0;
      if (resolveRowPressure(row) === 300) {
        prevP300 += qty;
        const name = row.Product || "Onbekend";
        prev300ByProd.set(name, (prev300ByProd.get(name) || 0) + qty);
      } else {
        prevP200 += qty;
      }
    }
    const top300Products = Array.from(cur300ByProd.entries())
      .map(([name, count]) => ({
        name,
        count,
        prevCount: prev300ByProd.get(name) || 0,
      }))
      .sort((a, b) => b.count - a.count);
    setPressureSplit({ p200, p300, prevP200, prevP300, top300Products });

    const includeRow = (row: any) => includeBaseRow(row) && matchesPressureFilter(row, pressureFilter);
    const currentRows = rawCurrentRows.filter(includeRow);
    const prevRows = rawPrevRows.filter(includeRow);
    const detailRows = (rawDetailRows ?? rawCurrentRows).filter(includeRow);

    setHasDigitalTypes(rawCurrentRows.some((row) => gasTypeMap.get(row.Product)?.is_digital));
    setHasExternalTypes(
      rawCurrentRows.some(
        (row) => Boolean(gasTypeMap.get(row.Product)?.is_external) || isItalyOrderedProduct(row.Product, italyConfig),
      ),
    );

    const buildEfficiency = (rows: any[]): EfficiencyData => {
      const total = rows.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0);
      const orders = rows.reduce((sum, r) => sum + (Number(r.order_count) || 1), 0);
      return {
        total_orders: orders,
        completed_orders: orders,
        pending_orders: 0,
        cancelled_orders: 0,
        efficiency_rate: 100,
        total_cylinders: total,
        completed_cylinders: total,
      };
    };

    const cylEff = buildEfficiency(currentRows);
    const prevCylEff = buildEfficiency(prevRows);
    setCylinderEfficiency(cylEff);
    setPrevCylinderEfficiency(prevCylEff);

    const zeroDryIce: DryIceEfficiencyData = {
      total_orders: 0,
      completed_orders: 0,
      pending_orders: 0,
      cancelled_orders: 0,
      efficiency_rate: 0,
      total_kg: 0,
      completed_kg: 0,
    };
    const dryIceEff = isTilburg ? zeroDryIce : rawDryIcePayload?.current || null;
    const prevDryIceEff = isTilburg ? zeroDryIce : rawDryIcePayload?.previous || null;
    setDryIceEfficiency(dryIceEff);
    setPrevDryIceEfficiency(prevDryIceEff);

    setPreviousPeriodStats({
      cylinderOrders: prevCylEff.total_orders,
      totalCylinders: prevCylEff.total_cylinders,
      dryIceOrders: prevDryIceEff?.total_orders || 0,
      totalDryIce: prevDryIceEff?.total_kg || 0,
      completed: prevCylEff.completed_orders + (prevDryIceEff?.completed_orders || 0),
      pending: prevDryIceEff?.pending_orders || 0,
    });

    const dailyMap = new Map<string, number>();
    const dailyLocMap = new Map<string, { emmen: number; tilburg: number; emmenOrders: number; tilburgOrders: number }>();
    for (const row of currentRows) {
      const iso = normalizeDatum((row.Datum || "").toString());
      if (!iso) continue;
      const qty = Number(row.Aantal) || 0;
      const orders = Number(row.order_count) || 1;
      dailyMap.set(iso, (dailyMap.get(iso) || 0) + qty);

      const locEntry = dailyLocMap.get(iso) ?? { emmen: 0, tilburg: 0, emmenOrders: 0, tilburgOrders: 0 };
      const locKey = mapProductionLocation(row.Locatie);
      if (locKey === "sol_emmen") {
        locEntry.emmen += qty;
        locEntry.emmenOrders += orders;
      } else if (locKey === "sol_tilburg") {
        locEntry.tilburg += qty;
        locEntry.tilburgOrders += orders;
      }
      dailyLocMap.set(iso, locEntry);
    }
    const dailyDryIceMap = new Map<string, number>();
    if (!isTilburg && rawDryIcePayload?.dailySeries) {
      for (const item of rawDryIcePayload.dailySeries) {
        if (item.date) {
          dailyDryIceMap.set(item.date, (dailyDryIceMap.get(item.date) || 0) + (Number(item.dry_ice_kg) || 0));
        }
      }
    }
    const allDailyDates = Array.from(new Set([...dailyMap.keys(), ...dailyDryIceMap.keys()])).sort((a, b) =>
      a.localeCompare(b),
    );
    setDailyProduction(
      allDailyDates.map((date) => ({
        production_date: date,
        cylinder_count: dailyMap.get(date) || 0,
        dry_ice_kg: dailyDryIceMap.get(date) || 0,
      })),
    );
    setDailyLocationSeries(
      Array.from(dailyLocMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([date, counts]) => ({ date, ...counts })),
    );

    const prevDailyMap = new Map<string, number>();
    for (const row of prevRows) {
      const iso = normalizeDatum((row.Datum || "").toString());
      if (iso) prevDailyMap.set(iso, (prevDailyMap.get(iso) || 0) + (row.Aantal || 0));
    }
    const prevStart = new Date(prevFromDate);
    const prevEnd = new Date(prevToDate);
    const prevTotalDays = differenceInDays(prevEnd, prevStart) + 1;
    const prevOffsetArr: number[] = Array(prevTotalDays).fill(0);
    prevDailyMap.forEach((count, isoDate) => {
      const offset = differenceInDays(new Date(isoDate), prevStart);
      if (offset >= 0 && offset < prevTotalDays) prevOffsetArr[offset] = count;
    });
    setPrevDailyByOffset(prevOffsetArr);

    const emmenCyl = currentRows
      .filter((r) => mapProductionLocation(r.Locatie) === "sol_emmen")
      .reduce((s: number, r: any) => s + (r.Aantal || 0), 0);
    const tilburgCyl = currentRows
      .filter((r) => mapProductionLocation(r.Locatie) === "sol_tilburg")
      .reduce((s: number, r: any) => s + (r.Aantal || 0), 0);
    setLocationSplit({ emmen: emmenCyl, tilburg: tilburgCyl });

    const prevEmmenCyl = prevRows
      .filter((r) => mapProductionLocation(r.Locatie) === "sol_emmen")
      .reduce((s: number, r: any) => s + (r.Aantal || 0), 0);
    const prevTilburgCyl = prevRows
      .filter((r) => mapProductionLocation(r.Locatie) === "sol_tilburg")
      .reduce((s: number, r: any) => s + (r.Aantal || 0), 0);
    setPrevLocationSplit({ emmen: prevEmmenCyl, tilburg: prevTilburgCyl });

    const monthBuckets = new Map<number, { emmen: number; tilburg: number; total: number; prevTotal: number }>();
    for (const row of currentRows) {
      const iso = normalizeDatum((row.Datum || "").toString());
      if (!iso || iso.length < 7) continue;
      const m = parseInt(iso.slice(5, 7), 10);
      if (!m || m < 1 || m > 12) continue;
      const b = monthBuckets.get(m) ?? { emmen: 0, tilburg: 0, total: 0, prevTotal: 0 };
      const qty = Number(row.Aantal) || 0;
      b.total += qty;
      const locKey = mapProductionLocation(row.Locatie);
      if (locKey === "sol_emmen") b.emmen += qty;
      else if (locKey === "sol_tilburg") b.tilburg += qty;
      monthBuckets.set(m, b);
    }
    for (const row of prevRows) {
      const iso = normalizeDatum((row.Datum || "").toString());
      if (!iso || iso.length < 7) continue;
      const m = parseInt(iso.slice(5, 7), 10);
      if (!m || m < 1 || m > 12) continue;
      const b = monthBuckets.get(m) ?? { emmen: 0, tilburg: 0, total: 0, prevTotal: 0 };
      b.prevTotal += Number(row.Aantal) || 0;
      monthBuckets.set(m, b);
    }
    setMonthlyOverviewSeries(
      Array.from(monthBuckets.entries())
        .sort(([a], [b]) => a - b)
        .map(([month, b]) => ({
          month,
          label: MONTHS_SHORT[month - 1],
          ...b,
        })),
    );

    const locByGas: Record<string, { emmen: number; tilburg: number }> = {};
    for (const row of currentRows) {
      const name = row.Product || "Onbekend";
      const entry = locByGas[name] ?? { emmen: 0, tilburg: 0 };
      const qty = Number(row.Aantal) || 0;
      const locKey = mapProductionLocation(row.Locatie);
      if (locKey === "sol_emmen") entry.emmen += qty;
      else if (locKey === "sol_tilburg") entry.tilburg += qty;
      locByGas[name] = entry;
    }
    setGasTypeLocCounts(locByGas);

    const buildTypeDistribution = (rows: any[]): GasTypeDistributionData[] => {
      const typeMap = new Map<string, number>();
      for (const row of rows) {
        const name = row.Product || "Onbekend";
        typeMap.set(name, (typeMap.get(name) || 0) + (row.Aantal || 0));
      }
      return Array.from(typeMap.entries())
        .map(([name, total]) => {
          const gt = gasTypeMap.get(name);
          return {
            gas_type_id: gt?.id || null,
            gas_type_name: name,
            gas_type_color: gt?.color || "",
            total_cylinders: total,
            is_digital: gt?.is_digital || false,
            is_external: Boolean(gt?.is_external) || isItalyOrderedProduct(name, italyConfig),
          };
        })
        .sort((a, b) => b.total_cylinders - a.total_cylinders);
    };
    setGasTypeDistributionData(buildTypeDistribution(currentRows));
    setPreviousGasTypeDistributionData(buildTypeDistribution(prevRows));

    const catMap = new Map<string, number>();
    for (const row of detailRows) {
      const cap = row.Capaciteit != null ? `${row.Capaciteit}L` : "Onbekend";
      catMap.set(cap, (catMap.get(cap) || 0) + (Number(row.Aantal) || 0));
    }
    setGasCategoryDistributionData(
      Array.from(catMap.entries())
        .map(([cat, total]) => ({ category_id: null, category_name: cat, total_cylinders: total }))
        .sort((a, b) => b.total_cylinders - a.total_cylinders),
    );

    const groupedCustomers = groupByCustomer(
      detailRows,
      (row) => row.Klant || "Onbekend",
      (row) => Number(row.Aantal) || 0,
    );
    setCustomerTotals(
      Array.from(groupedCustomers.totals.entries())
        .map(([normKey, total]) => {
          const displayName = groupedCustomers.labels.get(normKey) || "Onbekend";
          return {
            customer_id: null,
            customer_name: displayName,
            total_cylinders: total,
            total_dry_ice_kg: 0,
            entity_kind: classifyReportCustomer(displayName),
          };
        })
        .sort((a, b) => b.total_cylinders - a.total_cylinders),
    );
  }, [rawPeriodPayload, rawDryIcePayload, location, hideDigital, hideExternal, italyConfig, pressureFilter]);

  // Helper function to calculate trend percentage
  const calculateTrend = calculatePercentageChange;
  const comparisonRange = getComparisonRange(dateRange.from, dateRange.to);

  const setPresetRange = (preset: string) => {
    const now = new Date();
    switch (preset) {
      case "mtd":
        setDateRange({ from: startOfMonth(now), to: now });
        break;
      case "week":
        setDateRange({ from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) });
        break;
      case "month":
        setDateRange({ from: startOfMonth(now), to: endOfMonth(now) });
        break;
      case "last-month":
        const lastMonth = subMonths(now, 1);
        setDateRange({ from: startOfMonth(lastMonth), to: endOfMonth(lastMonth) });
        break;
      case "quarter":
        setDateRange({ from: subMonths(startOfMonth(now), 2), to: endOfMonth(now) });
        break;
      case "last-year":
        const lastYear = subYears(now, 1);
        setDateRange({ from: startOfYear(lastYear), to: endOfYear(lastYear) });
        break;
      case "this-year":
        setDateRange({ from: startOfYear(now), to: now });
        break;
      case "full-year":
        setDateRange({ from: startOfYear(now), to: endOfYear(now) });
        break;
    }
  };

  const getActivePreset = (): string => {
    const now = new Date();
    const { from, to } = dateRange;

    // MTD: month start to today (must check before "month" because of overlap on last day)
    if (isSameDay(from, startOfMonth(now)) && isSameDay(to, new Date(now.getFullYear(), now.getMonth(), now.getDate()))) {
      if (!isSameDay(to, endOfMonth(now))) return "mtd";
    }
    if (isSameDay(from, startOfWeek(now, { weekStartsOn: 1 })) && isSameDay(to, endOfWeek(now, { weekStartsOn: 1 }))) return "week";
    if (isSameDay(from, startOfMonth(now)) && isSameDay(to, endOfMonth(now))) return "month";
    const lastMonth = subMonths(now, 1);
    if (isSameDay(from, startOfMonth(lastMonth)) && isSameDay(to, endOfMonth(lastMonth))) return "last-month";
    if (isSameDay(from, subMonths(startOfMonth(now), 2)) && isSameDay(to, endOfMonth(now))) return "quarter";

    // Last year
    const lastYear = subYears(now, 1);
    if (isSameDay(from, startOfYear(lastYear)) && isSameDay(to, endOfYear(lastYear))) return "last-year";

    // Full calendar year of current year (Jan 1 — Dec 31) — check before YTD because YTD also starts on Jan 1
    if (isSameDay(from, startOfYear(now)) && isSameDay(to, endOfYear(now))) return "full-year";

    // This year (YTD: Jan 1 to any date this year except Dec 31 which is full-year)
    if (isSameDay(from, startOfYear(now)) && from.getFullYear() === to.getFullYear() && to.getFullYear() === now.getFullYear()) return "this-year";

    return "";
  };

  // Calculate statistics from RPC data
  const cylinderStats = useMemo(() => ({
    total: cylinderEfficiency?.total_orders || 0,
    completed: cylinderEfficiency?.completed_orders || 0,
    pending: cylinderEfficiency?.pending_orders || 0,
    inProgress: 0,
    cancelled: cylinderEfficiency?.cancelled_orders || 0,
    totalCylinders: cylinderEfficiency?.total_cylinders || 0
  }), [cylinderEfficiency]);

  const dryIceStats = useMemo(() => ({
    total: dryIceEfficiency?.total_orders || 0,
    completed: dryIceEfficiency?.completed_orders || 0,
    pending: dryIceEfficiency?.pending_orders || 0,
    inProgress: 0,
    cancelled: dryIceEfficiency?.cancelled_orders || 0,
    totalKg: dryIceEfficiency?.total_kg || 0
  }), [dryIceEfficiency]);

  // Prev year daily data (by day-offset index from prev period start)
  const [prevDailyByOffset, setPrevDailyByOffset] = useState<number[]>([]);
  // Location split for KPI (emmen/tilburg cylinders)
  const [locationSplit, setLocationSplit] = useState<{ emmen: number; tilburg: number }>({ emmen: 0, tilburg: 0 });
  const [prevLocationSplit, setPrevLocationSplit] = useState<{ emmen: number; tilburg: number }>({ emmen: 0, tilburg: 0 });
  const [monthlyOverviewSeries, setMonthlyOverviewSeries] = useState<
    { month: number; label: string; emmen: number; tilburg: number; total: number; prevTotal: number }[]
  >([]);
  const [gasTypeLocCounts, setGasTypeLocCounts] = useState<Record<string, { emmen: number; tilburg: number }>>({});
  const [exportingOverviewPdf, setExportingOverviewPdf] = useState(false);
  // Chart toggles
  const [showPrevYear, setShowPrevYear] = useState(false);
  const [cumulativeChart, setCumulativeChart] = useState(false);
  const [chartGranularity, setChartGranularity] = useState<"auto" | "day" | "week" | "month">("auto");

  // Detect YTD mode: period starts on Jan 1 of current year and ends today or earlier
  const isYtdMode = useMemo(() => isYearToDateRange(dateRange.from, dateRange.to), [dateRange]);

  // Periode voor de jaar-gebaseerde overzichten (Locaties, Vergelijking, Cilinderanalyse):
  // jaar = jaar van de begindatum; 'heel jaar' wanneer de periode 1 jan t/m 31 dec beslaat.
  const reportPeriodYear = dateRange.from.getFullYear();
  const reportPeriodYtd = !(isSameDay(dateRange.from, startOfYear(dateRange.from)) && isSameDay(dateRange.to, endOfYear(dateRange.from)));

  const spanDays = useMemo(
    () => Math.max(1, differenceInDays(dateRange.to, dateRange.from) + 1),
    [dateRange.from, dateRange.to],
  );

  const effectiveGranularity = useMemo<"day" | "week" | "month">(() => {
    if (chartGranularity !== "auto") return chartGranularity;
    if (spanDays <= 45) return "day";
    if (spanDays <= 140) return "week";
    return "month";
  }, [chartGranularity, spanDays]);

  // Prepare chart data from RPC response
  const ordersPerDay = useMemo(() => {
    return dailyProduction.map((item) => {
      const offset = differenceInDays(new Date(item.production_date), dateRange.from);
      return {
        date: item.production_date,
        cylinders: Number(item.cylinder_count) || 0,
        dryIce: Number(item.dry_ice_kg) || 0,
        displayDate: format(new Date(item.production_date), "d MMM", { locale: nl }),
        prevCylinders: offset >= 0 ? (prevDailyByOffset[offset] || 0) : 0,
      };
    });
  }, [dailyProduction, prevDailyByOffset, dateRange.from]);

  const selectedYearTargets = getTargetsForYear(dateRange.from.getFullYear());
  const configuredYearTarget = useMemo(() => {
    if (!selectedYearTargets) return 0;
    if (location === "sol_emmen") return selectedYearTargets.emmen || 0;
    if (location === "sol_tilburg") return selectedYearTargets.tilburg || 0;
    return (selectedYearTargets.emmen || 0) + (selectedYearTargets.tilburg || 0);
  }, [selectedYearTargets, location]);

  // Aggregate by day / week / month and optionally accumulate running totals
  const chartData = useMemo(() => {
    let baseSeries: Array<{
      date: string;
      endDate: string;
      displayDate: string;
      cylinders: number;
      dryIce: number;
      prevCylinders: number;
    }> = [];

    if (effectiveGranularity === "day" || ordersPerDay.length === 0) {
      baseSeries = ordersPerDay.map((d) => ({
        ...d,
        endDate: d.date,
      }));
    } else {
      const currentByIso = new Map<string, { cylinders: number; dryIce: number }>();
      for (const d of ordersPerDay) {
        currentByIso.set(d.date, { cylinders: d.cylinders, dryIce: d.dryIce });
      }
      const buckets = new Map<
        string,
        {
          date: string;
          endDate: string;
          displayDate: string;
          cylinders: number;
          dryIce: number;
          prevCylinders: number;
        }
      >();

      const now = new Date();
      const effectiveEnd =
        isYtdMode && dateRange.to.getTime() > now.getTime() ? now : dateRange.to;
      const startDay = new Date(
        dateRange.from.getFullYear(),
        dateRange.from.getMonth(),
        dateRange.from.getDate(),
      );
      const lastDay = new Date(
        effectiveEnd.getFullYear(),
        effectiveEnd.getMonth(),
        effectiveEnd.getDate(),
      );
      const multiYear = startDay.getFullYear() !== lastDay.getFullYear();

      const cursor = new Date(startDay);
      let dayOffset = 0;
      while (cursor.getTime() <= lastDay.getTime()) {
        const iso = format(cursor, "yyyy-MM-dd");
        const cur = currentByIso.get(iso);
        const prevVal = dayOffset >= 0 && dayOffset < prevDailyByOffset.length ? prevDailyByOffset[dayOffset] || 0 : 0;

        let bucketKey: string;
        let displayDate: string;
        if (effectiveGranularity === "week") {
          const wkStart = startOfWeek(cursor, { weekStartsOn: 1 });
          bucketKey = format(wkStart, "yyyy-MM-dd");
          displayDate = `wk ${format(cursor, "I", { locale: nl })}`;
        } else {
          bucketKey = format(cursor, "yyyy-MM");
          displayDate = format(cursor, multiYear ? "MMM yy" : "MMM", { locale: nl });
        }

        let bucket = buckets.get(bucketKey);
        if (!bucket) {
          bucket = {
            date: iso,
            endDate: iso,
            displayDate,
            cylinders: 0,
            dryIce: 0,
            prevCylinders: 0,
          };
          buckets.set(bucketKey, bucket);
        }
        bucket.endDate = iso;
        bucket.cylinders += cur?.cylinders || 0;
        bucket.dryIce += cur?.dryIce || 0;
        bucket.prevCylinders += prevVal;

        cursor.setDate(cursor.getDate() + 1);
        dayOffset += 1;
      }
      baseSeries = Array.from(buckets.values());
    }

    if (!cumulativeChart) {
      return baseSeries.map((d) => ({ ...d, targetRamp: undefined as number | undefined }));
    }

    const yearTarget = isYtdMode ? configuredYearTarget : 0;
    const prevPrefix: number[] = [];
    {
      let s = 0;
      for (const v of prevDailyByOffset) {
        s += v;
        prevPrefix.push(s);
      }
    }
    const periodStartIso = format(dateRange.from, "yyyy-MM-dd");
    let cumCyl = 0;
    let cumIce = 0;
    return baseSeries.map((d) => {
      cumCyl += d.cylinders;
      cumIce += d.dryIce;
      const calOffset = differenceInDays(new Date(d.endDate), new Date(periodStartIso));
      const cumPrev = calOffset >= 0 && calOffset < prevPrefix.length ? prevPrefix[calOffset] : 0;
      const targetRamp =
        yearTarget > 0
          ? Math.round(yearTarget * calendarYearProgress(new Date(d.endDate + "T00:00:00")).fraction)
          : undefined;
      return {
        ...d,
        cylinders: cumCyl,
        dryIce: cumIce,
        prevCylinders: cumPrev,
        targetRamp,
      };
    });
  }, [
    ordersPerDay,
    effectiveGranularity,
    cumulativeChart,
    isYtdMode,
    configuredYearTarget,
    dateRange.from,
    dateRange.to,
    prevDailyByOffset,
  ]);

  // Check if dry ice data is all zeros (hide from chart when irrelevant)
  const hasDryIceData = useMemo(() => {
    return ordersPerDay.some(d => d.dryIce > 0);
  }, [ordersPerDay]);

  // Gas type distribution from RPC (already aggregated)
  const gasTypeDistribution = useMemo(() => {
    let filtered = gasTypeDistributionData;
    if (hideDigital) filtered = filtered.filter(item => !item.is_digital);
    if (hideExternal) filtered = filtered.filter(item => !item.is_external);

    return filtered.map(item => {
      const name = item.gas_type_name || "";
      const color = getGasColor(name, item.gas_type_color || "#8b5cf6");

      return {
        name: item.is_digital ? `${item.gas_type_name} ⓓ` : item.gas_type_name,
        value: Number(item.total_cylinders) || 0,
        color,
        is_digital: item.is_digital,
      };
    });
  }, [gasTypeDistributionData, hideDigital, hideExternal]);

  // Digital vs physical cylinder totals
  const digitalPhysicalSplit = useMemo(() => {
    const digital = gasTypeDistributionData
      .filter(item => item.is_digital)
      .reduce((sum, item) => sum + (Number(item.total_cylinders) || 0), 0);
    const physical = gasTypeDistributionData
      .filter(item => !item.is_digital)
      .reduce((sum, item) => sum + (Number(item.total_cylinders) || 0), 0);
    const total = digital + physical;
    const digitalPercent = total > 0 ? Math.round((digital / total) * 100) : 0;
    const physicalPercent = total > 0 ? Math.round((physical / total) * 100) : 0;
    return { digital, physical, total, digitalPercent, physicalPercent };
  }, [gasTypeDistributionData]);

  // Gas category distribution from RPC (already aggregated)
  const gasCategoryDistribution = useMemo(() => {
    return gasCategoryDistributionData.map((item) => {
      const liters = parseCapacityLiters(item.category_name);
      const color =
        liters === null
          ? "#64748b"
          : liters >= 300
            ? "#0D9488"
            : liters <= 10
              ? "#62B5E5"
              : "#004B86";
      return {
        name: item.category_name,
        value: Number(item.total_cylinders) || 0,
        color,
      };
    });
  }, [gasCategoryDistributionData]);

  // Portfolio mix (kanaal + verpakkingsgrootte)
  const portfolioMix = useMemo(() => {
    let externCyl = 0;
    let internCyl = 0;
    let verzamelCyl = 0;
    let externCount = 0;
    let internCount = 0;
    for (const c of customerTotals) {
      const kind = c.entity_kind ?? classifyReportCustomer(c.customer_name);
      const qty = Number(c.total_cylinders) || 0;
      if (kind === "intern") {
        internCyl += qty;
        if (qty > 0) internCount += 1;
      } else if (kind === "verzamel") {
        verzamelCyl += qty;
      } else {
        externCyl += qty;
        if (qty > 0) externCount += 1;
      }
    }
    const customerTotalCyl = externCyl + internCyl + verzamelCyl;

    let smallCyl = 0;
    let mediumCyl = 0;
    let bundleCyl = 0;
    let otherCapCyl = 0;
    for (const cat of gasCategoryDistributionData) {
      const liters = parseCapacityLiters(cat.category_name);
      const qty = Number(cat.total_cylinders) || 0;
      if (liters === null) otherCapCyl += qty;
      else if (liters >= 300) bundleCyl += qty;
      else if (liters <= 10) smallCyl += qty;
      else mediumCyl += qty;
    }
    const sizeTotalCyl = smallCyl + mediumCyl + bundleCyl + otherCapCyl;

    return {
      externCyl,
      internCyl,
      verzamelCyl,
      externCount,
      internCount,
      customerTotalCyl,
      smallCyl,
      mediumCyl,
      bundleCyl,
      otherCapCyl,
      sizeTotalCyl,
    };
  }, [customerTotals, gasCategoryDistributionData]);

  // Determine which distribution data to show, limiting to top items
  const [showAllDistribution, setShowAllDistribution] = useState(false);
  const MAX_DISTRIBUTION_ITEMS = 8;

  const currentDistributionData = useMemo(() => {
    const raw = distributionView === "type" ? gasTypeDistribution : gasCategoryDistribution;
    const sorted = [...raw].sort((a, b) => b.value - a.value);

    if (showAllDistribution || sorted.length <= MAX_DISTRIBUTION_ITEMS) return sorted;

    const top = sorted.slice(0, MAX_DISTRIBUTION_ITEMS);
    const rest = sorted.slice(MAX_DISTRIBUTION_ITEMS);
    const otherValue = rest.reduce((sum, item) => sum + item.value, 0);
    if (otherValue > 0) {
      top.push({ name: `Overige (${rest.length})`, value: otherValue, color: "hsl(var(--muted-foreground))" });
    }
    return top;
  }, [distributionView, gasTypeDistribution, gasCategoryDistribution, showAllDistribution]);

  // Build tab-specific export data
  const activeExportData = useMemo(() => {
    const periodLabel = `${format(dateRange.from, "d MMM yyyy", { locale: nl })} – ${format(dateRange.to, "d MMM yyyy", { locale: nl })}`;
    const locLabel = location === "all" ? "Alle locaties" : location === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg";
    const pressureSuffix = pressureFilter === "all" ? "" : ` | ${pressureFilter} bar`;

    if (activeTab === "producten") {
      return {
        title: "Cilinder maten",
        subtitle: `${locLabel} | ${periodLabel}`,
        columns: [
          { header: "Maat", key: "size", width: 15 },
          { header: "Cilinders", key: "total", width: 12 },
          { header: "%", key: "pct", width: 8 },
        ] as { header: string; key: string; width?: number }[],
        rows: (() => {
          const totalCyl = gasCategoryDistributionData.reduce((s, r) => s + r.total_cylinders, 0);
          return gasCategoryDistributionData.map(r => ({
            size: r.category_name,
            total: r.total_cylinders,
            pct: totalCyl > 0 ? `${Math.round((r.total_cylinders / totalCyl) * 100)}%` : "0%",
          }));
        })(),
        dateRange: { from: dateRange.from, to: dateRange.to },
        location: locLabel,
      };
    }

    if (activeTab === "klanten") {
      const kindLabels: Record<"intern" | "verzamel" | "extern", string> = {
        extern: "Extern (commercieel)",
        intern: "Intern (SOL voorraad)",
        verzamel: "Verzamel / onbekend",
      };
      const totalCyl = customerTotals.reduce((s, c) => s + (Number(c.total_cylinders) || 0), 0);
      return {
        title: "Klantoverzicht",
        subtitle: `${locLabel}${pressureSuffix} | ${periodLabel}`,
        columns: [
          { header: "Klant", key: "customer", width: 32 },
          { header: "Type", key: "kind", width: 22 },
          { header: "Cilinders", key: "cylinders", width: 14 },
          { header: "Aandeel %", key: "pct", width: 10 },
        ] as { header: string; key: string; width?: number }[],
        rows: customerTotals.map((c) => {
          const kind = c.entity_kind ?? classifyReportCustomer(c.customer_name);
          const qty = Number(c.total_cylinders) || 0;
          return {
            customer: c.customer_name,
            kind: kindLabels[kind],
            cylinders: qty,
            pct: totalCyl > 0 ? `${formatNumber((qty / totalCyl) * 100, 1)}%` : "0,0%",
          };
        }),
        dateRange: { from: dateRange.from, to: dateRange.to },
        location: locLabel,
      };
    }

    if (activeTab === "locaties") {
      return {
        title: "Locatieverdeling",
        subtitle: `${periodLabel}`,
        columns: [
          { header: "Locatie", key: "loc", width: 20 },
          { header: "Cilinders", key: "total", width: 12 },
          { header: "%", key: "pct", width: 8 },
        ] as { header: string; key: string; width?: number }[],
        rows: (() => {
          const tot = locationSplit.emmen + locationSplit.tilburg;
          return [
            { loc: "SOL Emmen", total: locationSplit.emmen, pct: tot > 0 ? `${Math.round((locationSplit.emmen / tot) * 100)}%` : "0%" },
            { loc: "SOL Tilburg", total: locationSplit.tilburg, pct: tot > 0 ? `${Math.round((locationSplit.tilburg / tot) * 100)}%` : "0%" },
            { loc: "Totaal", total: tot, pct: "100%" },
          ];
        })(),
        dateRange: { from: dateRange.from, to: dateRange.to },
        location: locLabel,
      };
    }

    // Default: gas type distribution (overview, productie, comparison)
    return {
      title: pressureFilter === "all" ? "Gastype verdeling" : `Gastype verdeling (${pressureFilter} bar)`,
      subtitle: `${locLabel}${pressureSuffix} | ${periodLabel}`,
      columns: [
        { header: "Gastype", key: "name", width: 25 },
        { header: "Cilinders", key: "total", width: 12 },
        { header: "%", key: "pct", width: 8 },
      ] as { header: string; key: string; width?: number }[],
      rows: (() => {
        const filtered = gasTypeDistributionData.filter(r => (!hideDigital || !r.is_digital) && (!hideExternal || !r.is_external));
        const totalCyl = filtered.reduce((s, r) => s + r.total_cylinders, 0);
        return filtered.map(r => ({
          name: r.gas_type_name,
          total: r.total_cylinders,
          pct: totalCyl > 0 ? `${Math.round((r.total_cylinders / totalCyl) * 100)}%` : "0%",
        }));
      })(),
      dateRange: { from: dateRange.from, to: dateRange.to },
      location: locLabel,
    };
  }, [activeTab, gasTypeDistributionData, gasCategoryDistributionData, customerTotals, locationSplit, dateRange, location, hideDigital, hideExternal, pressureFilter]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-14 w-full bg-muted/20 animate-pulse rounded-lg" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <StatCardSkeleton count={4} />
        </div>
        <ChartSkeleton height={350} />
      </div>
    );
  }

  const sharedPeriod = reportUsesSharedPeriod(activeTab);
  const locationLabel = location === "all" ? "Alle locaties" : location === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg";
  const includeType = (item: GasTypeDistributionData) => (!hideDigital || !item.is_digital) && (!hideExternal || !item.is_external);
  const cylinderValue = gasTypeDistributionData.filter(includeType).reduce((sum, item) => sum + Number(item.total_cylinders || 0), 0);
  const previousCylinderValue = previousGasTypeDistributionData.filter(includeType).reduce((sum, item) => sum + Number(item.total_cylinders || 0), 0);
  const trendTone = (trend: number | null) => (trend === null || Math.abs(trend) < 5 ? "neutral" : trend > 0 ? "up" : "down");
  const cylinderTrend = calculateTrend(cylinderValue, previousCylinderValue);
  const dryIceTrend = calculateTrend(dryIceStats.totalKg, previousPeriodStats.totalDryIce);
  const baseCylinderLabel = hideDigital && hideExternal
    ? "Fysieke interne cilinders"
    : hideDigital
      ? "Fysieke cilinders"
      : hideExternal
        ? "Interne cilinders"
        : "Cilinders";
  const cylinderLabel = pressureFilter === "all"
    ? baseCylinderLabel
    : `${baseCylinderLabel} · ${pressureFilter} bar`;

  const nowRef = new Date();
  const effectivePeriodEnd = dateRange.to.getTime() > nowRef.getTime() ? nowRef : dateRange.to;
  const elapsedWorkdays = countWorkdaysInclusive(dateRange.from, effectivePeriodEnd);
  const effectivePrevEndCap = new Date(effectivePeriodEnd);
  effectivePrevEndCap.setFullYear(comparisonRange.from.getFullYear());
  const effectivePrevEnd =
    comparisonRange.to.getTime() > effectivePrevEndCap.getTime() && dateRange.to.getTime() > nowRef.getTime()
      ? effectivePrevEndCap
      : comparisonRange.to;
  const prevWorkdays = countWorkdaysInclusive(comparisonRange.from, effectivePrevEnd);

  const avgPerWorkdayCurrent = Math.round(cylinderValue / elapsedWorkdays);
  const avgPerWorkdayPrevious = Math.round(previousCylinderValue / prevWorkdays);
  const workdayTrend = calculateTrend(avgPerWorkdayCurrent, avgPerWorkdayPrevious);

  const avgPerRecord = cylinderStats.total > 0 ? Math.round(cylinderValue / cylinderStats.total) : 0;
  const pacePct =
    previousCylinderValue > 0 ? Math.min(250, Math.round((cylinderValue / previousCylinderValue) * 100)) : null;
  const paceTone: "up" | "down" | "neutral" =
    pacePct === null ? "neutral" : pacePct >= 100 ? "up" : pacePct < 90 ? "down" : "neutral";
  const paceLabel =
    pacePct === null ? undefined : pacePct >= 100 ? "Voor" : pacePct >= 90 ? "Op koers" : "Achter";

  // Run-rate prognose voor lopend jaar (YTD) of lopende kalendermaand (MTD)
  const isRunningCurrentMonth =
    isSameMonth(dateRange.from, nowRef) &&
    isSameYear(dateRange.from, nowRef) &&
    dateRange.from.getDate() === 1 &&
    nowRef.getTime() < endOfMonth(nowRef).getTime();
  const isRunningCurrentYear =
    isSameYear(dateRange.from, nowRef) &&
    isSameDay(dateRange.from, startOfYear(nowRef)) &&
    nowRef.getTime() < endOfYear(nowRef).getTime();

  const runRateProjection = (() => {
    if (cylinderValue <= 0 || elapsedWorkdays <= 0) return null;
    if (isRunningCurrentMonth) {
      const totalMonthWd = countWorkdaysInclusive(startOfMonth(nowRef), endOfMonth(nowRef));
      const projected = Math.round((cylinderValue / elapsedWorkdays) * totalMonthWd);
      return {
        scope: "maand" as const,
        label: "Maandprognose (werkdagtempo)",
        projected,
        elapsedWd: elapsedWorkdays,
        totalWd: totalMonthWd,
        targetPct: null as number | null,
      };
    }
    if (isRunningCurrentYear) {
      const totalYearWd = countWorkdaysInclusive(startOfYear(nowRef), endOfYear(nowRef));
      const projected = Math.round((cylinderValue / elapsedWorkdays) * totalYearWd);
      const targetPct =
        configuredYearTarget > 0 ? Math.round((projected / configuredYearTarget) * 100) : null;
      return {
        scope: "jaar" as const,
        label: "Jaarprognose (werkdagtempo)",
        projected,
        elapsedWd: elapsedWorkdays,
        totalWd: totalYearWd,
        targetPct,
      };
    }
    return null;
  })();

  const primaryKpiTiles = (
    <>
      <ReportKpiTile
        accent="blue"
        label={cylinderLabel}
        value={formatNumber(cylinderValue, 0)}
        change={reportChange(cylinderValue, previousCylinderValue)}
        changeTone={trendTone(cylinderTrend)}
        note={`${formatNumber(cylinderStats.total, 0)} ${cylinderStats.total === 1 ? "productieregel" : "productieregels"} · geregistreerd volume`}
      />
      {showDryIce && (
        <ReportKpiTile
          accent="sky"
          label="Droogijs · ordervolume"
          value={<>{formatNumber(dryIceStats.totalKg, 0)} <span className="text-base font-normal text-muted-foreground">kg</span></>}
          change={reportChange(dryIceStats.totalKg, previousPeriodStats.totalDryIce)}
          changeTone={trendTone(dryIceTrend)}
          note={`${formatNumber(dryIceStats.total, 0)} orders · ${formatNumber(dryIceStats.completed, 0)} voltooid${dryIceStats.pending > 0 ? ` · ${formatNumber(dryIceStats.pending, 0)} gepland` : ""}`}
        />
      )}
    </>
  );

  const extendedKpiTiles = (
    <>
      <ReportKpiTile
        accent="sky"
        label="Gemiddeld per werkdag"
        value={formatNumber(avgPerWorkdayCurrent, 0)}
        change={reportChange(avgPerWorkdayCurrent, avgPerWorkdayPrevious)}
        changeTone={trendTone(workdayTrend)}
        note={`cilinders/werkdag (${elapsedWorkdays} wd) · vorig ${formatNumber(avgPerWorkdayPrevious, 0)}`}
      />
      <ReportKpiTile
        accent="blue"
        label="Externe klanten"
        value={formatNumber(portfolioMix.externCount, 0)}
        note={
          portfolioMix.internCyl > 0
            ? `gem. ${formatNumber(avgPerRecord, 0)} cil./regel · excl. ${formatNumber(portfolioMix.internCyl, 0)} intern SOL`
            : `gem. ${formatNumber(avgPerRecord, 0)} cilinders per productieregel`
        }
      />
      <ReportKpiTile
        accent={paceTone === "down" ? "coral" : "teal"}
        label="Tempo t.o.v. vergelijking"
        value={pacePct !== null ? `${pacePct}%` : "—"}
        change={paceLabel}
        changeTone={paceTone}
        note={
          pacePct !== null
            ? `${formatNumber(cylinderValue, 0)} vs. ${formatNumber(previousCylinderValue, 0)} (${comparisonRange.label})${
                configuredYearTarget > 0 && isSameYear(dateRange.from, dateRange.to)
                  ? ` · jaardoel ${Math.round((cylinderValue / configuredYearTarget) * 100)}%`
                  : ""
              }`
            : "Geen vergelijkbare basis in vorige periode"
        }
      />
    </>
  );

  const locationTotal = locationSplit.emmen + locationSplit.tilburg;
  const emmenPct = locationTotal > 0 ? Math.round((locationSplit.emmen / locationTotal) * 100) : 0;
  const pressureTotal = pressureSplit.p200 + pressureSplit.p300;
  const p300Pct = pressureTotal > 0 ? Math.round((pressureSplit.p300 / pressureTotal) * 1000) / 10 : 0;
  const bundlePct =
    portfolioMix.sizeTotalCyl > 0
      ? Math.round((portfolioMix.bundleCyl / portfolioMix.sizeTotalCyl) * 1000) / 10
      : 0;
  const externSharePct =
    portfolioMix.customerTotalCyl > 0
      ? Math.round((portfolioMix.externCyl / portfolioMix.customerTotalCyl) * 1000) / 10
      : 0;

  const periodControls = (
    <>
      <Select value={getActivePreset() || "custom"} onValueChange={(val) => val !== "custom" && setPresetRange(val)}>
        <SelectTrigger className="w-48 h-9" aria-label="Periode">
          <SelectValue placeholder="Kies periode" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="week">Deze week</SelectItem>
          <SelectItem value="mtd">Maand t/m vandaag</SelectItem>
          <SelectItem value="month">Deze maand</SelectItem>
          <SelectItem value="last-month">Vorige maand</SelectItem>
          <SelectItem value="quarter">Laatste 3 maanden</SelectItem>
          <SelectItem value="last-year">Vorig jaar</SelectItem>
          <SelectItem value="this-year">Jaar t/m vandaag</SelectItem>
          <SelectItem value="full-year">Heel jaar</SelectItem>
          {getActivePreset() === "" && <SelectItem value="custom">Aangepast</SelectItem>}
        </SelectContent>
      </Select>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-9 px-3 gap-2 font-medium">
            <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-sm">
              {format(dateRange.from, "d MMM", { locale: nl })} – {format(dateRange.to, "d MMM yyyy", { locale: nl })}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end">
          <Calendar
            mode="range"
            selected={{ from: dateRange.from, to: dateRange.to }}
            onSelect={(range) => {
              if (range?.from && range?.to) {
                setDateRange({ from: range.from, to: range.to });
              } else if (range?.from) {
                setDateRange({ from: range.from, to: range.from });
              }
            }}
            locale={nl}
            numberOfMonths={2}
            defaultMonth={dateRange.from}
            className="p-3 pointer-events-auto"
          />
        </PopoverContent>
      </Popover>
    </>
  );
  const periodText = (
    <span>
      {format(dateRange.from, "d MMM yyyy", { locale: nl })} t/m {format(dateRange.to, "d MMM yyyy", { locale: nl })} · {locationLabel}
      {pressureFilter !== "all" ? ` · ${pressureFilter} bar` : ""} · vergelijking: {format(comparisonRange.from, "d MMM yyyy", { locale: nl })} t/m {format(comparisonRange.to, "d MMM yyyy", { locale: nl })} ({comparisonRange.label})
    </span>
  );
  const toggles = [
    ...(hasDigitalTypes ? [{ id: "rapport-digitaal", label: "Digitaal meetellen", checked: !hideDigital, onChange: (checked: boolean) => setHideDigital(!checked) }] : []),
    ...((hasExternalTypes || selectedItalyCount > 0 || !hideExternal)
      ? [{ id: "rapport-extern", label: "Extern meetellen", checked: !hideExternal, onChange: (checked: boolean) => setHideExternal(!checked) }]
      : []),
  ];
  const italyToggleAction = (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="group"
        aria-label="Filter op vuldruk"
        className="inline-flex items-center rounded-md border bg-background p-0.5 shadow-xs"
      >
        {(
          [
            { value: "all", label: "Alle druk" },
            { value: "200", label: "200 bar" },
            { value: "300", label: "300 bar" },
          ] as const
        ).map((opt) => {
          const active = pressureFilter === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={active}
              onClick={() => setPressureFilter(opt.value)}
              className={cn(
                "h-6 rounded-[4px] px-2 text-xs font-medium tabular-nums transition-colors",
                active
                  ? opt.value === "300"
                    ? "bg-amber-500 font-semibold text-slate-950 shadow-xs"
                    : "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        title="Beheer welke producten als extern besteld gelden"
        className="h-7 gap-1.5 px-2 text-xs text-muted-foreground hover:bg-background hover:text-foreground"
        onClick={() => setItalyDialogOpen(true)}
      >
        <Globe className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" />
        <span>Extern besteld ({selectedItalyCount}) beheren</span>
      </Button>
    </div>
  );

  return (
    <div className="production-reports">
      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(resolveReportTab(value))}>
        <TabsList className="flex h-auto w-full justify-start gap-1 overflow-x-auto rounded-lg border bg-slate-100/85 p-1 scrollbar-none dark:bg-muted/35">
          {REPORT_TABS.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="shrink-0 rounded-md px-3.5 py-2 text-sm font-medium text-muted-foreground shadow-none transition-colors hover:text-foreground data-[state=active]:bg-background data-[state=active]:font-semibold data-[state=active]:text-sol-blue data-[state=active]:shadow-sm dark:data-[state=active]:text-sol-sky"
            >
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="space-y-4 pt-4">
          <ReportHeader
            title={REPORT_TABS.find((tab) => tab.value === activeTab)?.label ?? "Overzicht"}
            guideSection={activeTab}
            toggles={toggles}
            toggleActions={italyToggleAction}
            controls={sharedPeriod ? periodControls : undefined}
            period={sharedPeriod ? periodText : undefined}
            actions={activeTab === "overzicht" ? (
              <>
              <ReportExcelButton
                filename={`overzicht-${format(dateRange.from, "yyyy-MM-dd")}-tm-${format(dateRange.to, "yyyy-MM-dd")}.xlsx`}
                getData={() => activeExportData ?? { title: "Overzicht", columns: [], rows: [] }}
              />
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 bg-background"
                disabled={exportingOverviewPdf}
                title="Directierapportage als zakelijke PDF in SOL-huisstijl"
                onClick={async () => {
                  setExportingOverviewPdf(true);
                  try {
                    const countWorkdays = (start: Date, end: Date) => {
                      let count = 0;
                      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
                      const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
                      while (d.getTime() <= last.getTime()) {
                        const day = d.getDay();
                        if (day !== 0 && day !== 6) count++;
                        d.setDate(d.getDate() + 1);
                      }
                      return Math.max(1, count);
                    };
                    const now = new Date();
                    const effectiveTo = dateRange.to.getTime() > now.getTime() ? now : dateRange.to;
                    const wd = countWorkdays(dateRange.from, effectiveTo);
                    const effPrevTo = new Date(effectiveTo);
                    effPrevTo.setFullYear(dateRange.from.getFullYear() - 1);
                    const wdPrev = countWorkdays(comparisonRange.from, comparisonRange.to.getTime() > effPrevTo.getTime() ? effPrevTo : comparisonRange.to);

                    const curGasFiltered = gasTypeDistributionData.filter(includeType);
                    const prevGasFiltered = previousGasTypeDistributionData.filter(includeType);
                    const prevGasMap = new Map(
                      prevGasFiltered.map((g) => [g.gas_type_name, Number(g.total_cylinders) || 0]),
                    );
                    const seenGasNames = new Set(curGasFiltered.map((g) => g.gas_type_name));
                    const mergedGasTypes = [
                      ...curGasFiltered.map((g) => ({
                        name: g.gas_type_name,
                        emmenCount: gasTypeLocCounts[g.gas_type_name]?.emmen ?? 0,
                        tilburgCount: gasTypeLocCounts[g.gas_type_name]?.tilburg ?? 0,
                        count: Number(g.total_cylinders) || 0,
                        prevCount: prevGasMap.get(g.gas_type_name) ?? 0,
                      })),
                      // Voeg ook gastypen toe die wel in de vergelijkingsperiode voorkwamen maar nu 0 zijn,
                      // zodat het totaal van vorig jaar op elke PDF-pagina exact aansluit.
                      ...prevGasFiltered
                        .filter((g) => !seenGasNames.has(g.gas_type_name))
                        .map((g) => ({
                          name: g.gas_type_name,
                          emmenCount: 0,
                          tilburgCount: 0,
                          count: 0,
                          prevCount: Number(g.total_cylinders) || 0,
                        })),
                    ];
                    const { generateOverviewReportPDF } = await import("@/lib/pdf/productionReportPdf");
                    await generateOverviewReportPDF({
                      location,
                      locationLabel,
                      fromDate: format(dateRange.from, "yyyy-MM-dd"),
                      toDate: format(dateRange.to, "yyyy-MM-dd"),
                      prevFromDate: format(comparisonRange.from, "yyyy-MM-dd"),
                      prevToDate: format(comparisonRange.to, "yyyy-MM-dd"),
                      comparisonLabel: comparisonRange.label,
                      isYtd: isYtdMode,
                      hideDigital,
                      hideExternal,
                      cylinders: cylinderValue,
                      prevCylinders: previousCylinderValue,
                      cylinderOrders: cylinderStats.total,
                      prevCylinderOrders: previousPeriodStats.cylinderOrders,
                      emmenCylinders: locationSplit.emmen,
                      tilburgCylinders: locationSplit.tilburg,
                      prevEmmenCylinders: prevLocationSplit.emmen,
                      prevTilburgCylinders: prevLocationSplit.tilburg,
                      dryIceKg: dryIceStats.totalKg,
                      prevDryIceKg: previousPeriodStats.totalDryIce,
                      dryIceOrders: dryIceStats.total,
                      dryIceCompleted: dryIceStats.completed,
                      dryIcePlanned: dryIceStats.pending,
                      activeCustomers: portfolioMix.externCount > 0 ? portfolioMix.externCount : customerTotals.length,
                      avgPerWorkday: Math.round(cylinderValue / wd),
                      prevAvgPerWorkday: Math.round(previousCylinderValue / wdPrev),
                      workdaysCount: wd,
                      monthlySeries: monthlyOverviewSeries,
                      dailyLocationSeries,
                      gasTypes: mergedGasTypes,
                      sizes: gasCategoryDistributionData.map((s) => ({
                        size: s.category_name,
                        count: Number(s.total_cylinders) || 0,
                      })),
                      topCustomers: customerTotals.map((c) => ({
                        name: c.customer_name,
                        cylinders: Number(c.total_cylinders) || 0,
                      })),
                      digitalCount: digitalPhysicalSplit.digital,
                      physicalCount: digitalPhysicalSplit.physical,
                      pressureFilter,
                      pressureSplit,
                    });
                    toast.success("Directie-PDF gedownload");
                  } catch (err) {
                    console.error("Overview PDF error:", err);
                    toast.error("PDF maken is niet gelukt");
                  } finally {
                    setExportingOverviewPdf(false);
                  }
                }}
              >
                {exportingOverviewPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                PDF
              </Button>
              </>
            ) : undefined}
          >
      {loadError && <div role="alert" className="border border-destructive/40 bg-destructive/5 p-4 rounded-lg space-y-2"><p className="text-destructive">{loadError}</p><Button variant="outline" onClick={fetchReportData}>Opnieuw proberen</Button></div>}
      {!loadError && <>
        <TabsContent value="overzicht" className="mt-0 space-y-4">
          {showKpis ? (
            <div className="space-y-3">
              <div className={cn("grid grid-cols-2 gap-3", showDryIce ? "md:grid-cols-3 xl:grid-cols-5" : "lg:grid-cols-4")}>
                {primaryKpiTiles}
                {extendedKpiTiles}
              </div>
              <KPIDashboard
                anomaliesOnly
                location={location}
                refreshKey={refreshKey}
                dateRange={dateRange}
                hideDigital={hideDigital}
                hideExternal={hideExternal}
                pressureFilter={pressureFilter}
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">{primaryKpiTiles}</div>
          )}

          {/* Managementsamenvatting */}
          {(cylinderValue > 0 || dryIceStats.totalKg > 0) && (
            <div className="rounded-lg border border-border/80 border-l-[3px] border-l-sol-blue bg-card px-4 py-3 shadow-xs dark:border-l-sol-sky">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-sol-blue dark:text-sol-sky">
                    Managementsamenvatting
                  </span>
                </div>
                {runRateProjection && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sol-teal/30 bg-sol-teal/10 px-2.5 py-0.5 text-xs font-medium text-sol-teal tabular-nums">
                    {runRateProjection.label}: <strong>~{formatNumber(runRateProjection.projected, 0)} cil.</strong>
                    {runRateProjection.targetPct !== null && (
                      <span>({runRateProjection.targetPct}% van jaardoel)</span>
                    )}
                  </span>
                )}
              </div>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 text-xs leading-relaxed text-muted-foreground md:grid-cols-3">
                <div>
                  <span className="font-semibold text-foreground">Productietempo: </span>
                  {formatNumber(cylinderValue, 0)} cilinders ({reportChange(cylinderValue, previousCylinderValue)} t.o.v.{" "}
                  {comparisonRange.label}), gemiddeld{" "}
                  <strong className="font-semibold text-foreground">{formatNumber(avgPerWorkdayCurrent, 0)}</strong>{" "}
                  cil./werkdag.
                </div>
                <div>
                  <span className="font-semibold text-foreground">Vestiging & druk: </span>
                  {location === "all" && locationTotal > 0 ? (
                    <>
                      SOL Emmen <strong className="text-foreground">{emmenPct}%</strong> (
                      {reportChange(locationSplit.emmen, prevLocationSplit.emmen)}) · SOL Tilburg{" "}
                      <strong className="text-foreground">{100 - emmenPct}%</strong> (
                      {reportChange(locationSplit.tilburg, prevLocationSplit.tilburg)})
                    </>
                  ) : (
                    <>{locationLabel}</>
                  )}
                  {pressureFilter === "all" && pressureSplit.p300 > 0 && (
                    <>
                      {" "}· <span className="font-medium text-amber-800 dark:text-amber-300">300 bar {formatNumber(p300Pct, 1)}%</span>
                    </>
                  )}
                  .
                </div>
                <div>
                  <span className="font-semibold text-foreground">Portfolio-mix: </span>
                  {portfolioMix.customerTotalCyl > 0 ? (
                    <>
                      <strong className="text-foreground">{formatNumber(externSharePct, 1)}%</strong> directe externe
                      klantorders
                    </>
                  ) : (
                    <>Geen klantuitsplitsing</>
                  )}
                  {portfolioMix.sizeTotalCyl > 0 && (
                    <>
                      {" "}· bundels (≥300 L) <strong className="text-foreground">{formatNumber(bundlePct, 1)}%</strong>
                    </>
                  )}
                  {hasDigitalTypes && !hideDigital && digitalPhysicalSplit.digital > 0 && (
                    <> · digitaal {digitalPhysicalSplit.digitalPercent}%</>
                  )}
                  .
                </div>
              </div>
            </div>
          )}

          {/* Dashboard Grid */}
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
            {/* Main Chart - Spans 2 cols */}
            <Card className="xl:col-span-2 shadow-sm" id="production-chart">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <CardTitle className="text-base font-semibold">
                      {cumulativeChart
                        ? "Cumulatieve productie"
                        : effectiveGranularity === "month"
                          ? "Productie per maand"
                          : effectiveGranularity === "week"
                            ? "Productie per week"
                            : "Productie per dag"}
                    </CardTitle>
                    {isYtdMode && (
                      <Badge variant="outline" className="h-5 border-sol-blue/35 text-sol-blue dark:border-sol-sky/40 dark:text-sol-sky">
                        Jaar t/m vandaag
                      </Badge>
                    )}
                    {cumulativeChart && (
                      <Badge variant="outline" className="h-5 text-[11px] border-sol-teal/40 text-sol-teal">
                        Cumulatief
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {spanDays > 14 && (
                      <div
                        role="group"
                        aria-label="Tijdsindeling grafiek"
                        className="inline-flex items-center rounded-md border bg-slate-100/90 p-0.5 dark:bg-muted/50"
                      >
                        {(
                          [
                            { value: "day", label: "Dag" },
                            { value: "week", label: "Week" },
                            { value: "month", label: "Maand" },
                          ] as const
                        ).map((opt) => {
                          const active = effectiveGranularity === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => setChartGranularity(opt.value)}
                              className={cn(
                                "h-6 rounded-[4px] px-2 text-xs font-medium transition-colors",
                                active
                                  ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
                                  : "text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <Button
                      variant={showDataTable ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs"
                      aria-pressed={showDataTable}
                      onClick={() => setShowDataTable(!showDataTable)}
                    >
                      Tabel
                    </Button>
                    <Button
                      variant={showPrevYear ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => setShowPrevYear(!showPrevYear)}
                    >
                      <TrendingUp className="h-3 w-3" />
                      {isYtdMode ? "Vorig jaar" : "Vorige periode"}
                    </Button>
                    <Button
                      variant={cumulativeChart ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs gap-1"
                      onClick={() => setCumulativeChart(!cumulativeChart)}
                    >
                      <TrendingUp className="h-3 w-3" />
                      Cumulatief
                    </Button>
                    {showDryIce && hasDryIceData ? (
                      <ToggleGroup
                        type="single"
                        value={productionChartView}
                        onValueChange={(v) => v && setProductionChartView(v as any)}
                        size="sm"
                      >
                        <ToggleGroupItem value="both" size="sm" className="h-7 text-xs">Beide</ToggleGroupItem>
                        <ToggleGroupItem value="cylinders" size="sm" className="h-7 text-xs">Cilinders</ToggleGroupItem>
                        <ToggleGroupItem value="dryIce" size="sm" className="h-7 text-xs">Droogijs</ToggleGroupItem>
                      </ToggleGroup>
                    ) : null}
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {ordersPerDay.length > 0 && showDataTable ? (
                  <div className="max-h-[400px] overflow-auto">
                    <table className="w-full text-sm">
                      <caption className="text-left pb-3 text-muted-foreground">
                        {cumulativeChart ? "Cumulatief" : effectiveGranularity === "month" ? "Per maand" : effectiveGranularity === "week" ? "Per week" : "Per dag"} · {comparisonRange.label}
                      </caption>
                      <thead className="sticky top-0 bg-card">
                        <tr>
                          <th className="text-left p-3">Periode</th>
                          <th className="text-right p-3">Cilinders</th>
                          {showDryIce && hasDryIceData && <th className="text-right p-3">Droogijs (kg)</th>}
                          {showPrevYear && (
                            <>
                              <th className="text-right p-3">Vergelijkingsperiode</th>
                              <th className="text-right p-3">Verschil (%)</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {chartData.map((row) => (
                          <tr key={row.date} className="border-b">
                            <td className="p-3">
                              {effectiveGranularity === "day"
                                ? format(new Date(row.date + "T00:00:00"), "d MMM yyyy", { locale: nl })
                                : row.displayDate}
                            </td>
                            <td className="text-right p-3 tabular-nums">{formatNumber(row.cylinders, 0)}</td>
                            {showDryIce && hasDryIceData && (
                              <td className="text-right p-3 tabular-nums">{formatNumber(row.dryIce, 0)}</td>
                            )}
                            {showPrevYear && (
                              <>
                                <td className="text-right p-3 tabular-nums">{formatNumber(row.prevCylinders, 0)}</td>
                                <td className="text-right p-3 tabular-nums">{reportChange(row.cylinders, row.prevCylinders)}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : ordersPerDay.length > 0 ? (
                  <ResponsiveContainer width="100%" height={300}>
                    <ComposedChart data={chartData}>
                      <defs>
                        <linearGradient id="gradientCylinders" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.24} />
                          <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="gradientDryIce" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--dryice))" stopOpacity={0.3} />
                          <stop offset="100%" stopColor="hsl(var(--dryice))" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="gradientPrevYear" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="hsl(var(--muted-foreground))" stopOpacity={0.22} />
                          <stop offset="100%" stopColor="hsl(var(--muted-foreground))" stopOpacity={0.02} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="displayDate" className="text-xs" tickLine={false} axisLine={false} minTickGap={16} />
                      {(!hasDryIceData || productionChartView !== "dryIce") && (
                        <YAxis
                          yAxisId="cyl"
                          className="text-xs"
                          tickFormatter={(value) => formatNumber(value, 0)}
                          tickLine={false}
                          axisLine={false}
                          domain={[0, "auto"]}
                          width={72}
                        />
                      )}
                      {showDryIce && hasDryIceData && (productionChartView === "both" || productionChartView === "dryIce") && (
                        <YAxis
                          yAxisId="ice"
                          orientation={productionChartView === "dryIce" ? "left" : "right"}
                          className="text-xs"
                          tickFormatter={(value) => `${formatNumber(value, 0)} kg`}
                          tickLine={false}
                          axisLine={false}
                          domain={[0, "auto"]}
                          width={78}
                        />
                      )}
                      {/* Weekend shading only on uncluttered daily ranges */}
                      {effectiveGranularity === "day" &&
                        !cumulativeChart &&
                        chartData.length <= 45 &&
                        chartData.map((item, idx) => {
                          const d = new Date(item.date);
                          const day = d.getDay();
                          if (day === 0 || day === 6) {
                            return (
                              <ReferenceArea
                                key={`weekend-${idx}`}
                                yAxisId={hasDryIceData && productionChartView === "dryIce" ? "ice" : "cyl"}
                                x1={item.displayDate}
                                x2={item.displayDate}
                                fill="hsl(var(--muted))"
                                fillOpacity={0.45}
                                stroke="none"
                              />
                            );
                          }
                          return null;
                        })}
                      <Tooltip
                        formatter={(value: number, name: string) => {
                          const isIce = String(name).toLowerCase().includes("droogijs");
                          return [`${formatNumber(value, 0)} ${isIce ? "kg" : "cilinders"}`, name];
                        }}
                        contentStyle={{
                          borderRadius: "10px",
                          border: "1px solid hsl(var(--border))",
                          boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                          backgroundColor: "hsl(var(--background))",
                          padding: "10px 14px",
                          fontSize: "13px",
                        }}
                        labelStyle={{ fontWeight: 600, marginBottom: 4, color: "hsl(var(--foreground))" }}
                        itemStyle={{ padding: "2px 0" }}
                      />
                      <Legend />
                      {/* Prev year ghost area */}
                      {showPrevYear && (!hasDryIceData || productionChartView === "both" || productionChartView === "cylinders") && (
                        <Area
                          yAxisId="cyl"
                          type="monotone"
                          dataKey="prevCylinders"
                          name={isYtdMode ? "Cilinders vorig jaar" : "Cilinders vorige periode"}
                          stroke="hsl(var(--muted-foreground))"
                          strokeWidth={1.5}
                          strokeDasharray="4 2"
                          fill="url(#gradientPrevYear)"
                          dot={false}
                          activeDot={{ r: 3 }}
                        />
                      )}
                      {/* Current year cylinders */}
                      {(!hasDryIceData || productionChartView === "both" || productionChartView === "cylinders") && (
                        <Area
                          yAxisId="cyl"
                          type="monotone"
                          dataKey="cylinders"
                          name="Cilinders"
                          stroke="hsl(var(--primary))"
                          strokeWidth={2}
                          fill="url(#gradientCylinders)"
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2, fill: "hsl(var(--primary))" }}
                        />
                      )}
                      {/* Dry ice on independent right Y-axis (kg) */}
                      {showDryIce && hasDryIceData && (productionChartView === "both" || productionChartView === "dryIce") && (
                        <Area
                          yAxisId="ice"
                          type="monotone"
                          dataKey="dryIce"
                          name="Droogijs (kg)"
                          stroke="hsl(var(--dryice))"
                          strokeWidth={2}
                          fill="url(#gradientDryIce)"
                          dot={false}
                          activeDot={{ r: 4, strokeWidth: 2 }}
                        />
                      )}
                      {/* Target ramp line (cumulative mode only) */}
                      {cumulativeChart && chartData.some((d) => d.targetRamp !== undefined) && (
                        <Area
                          yAxisId="cyl"
                          type="linear"
                          dataKey="targetRamp"
                          name="Jaardoelstelling"
                          stroke="hsl(var(--sol-teal))"
                          strokeWidth={1.75}
                          strokeDasharray="5 3"
                          fill="none"
                          dot={false}
                          activeDot={false}
                          legendType="plainline"
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="flex items-center justify-center h-[300px] text-muted-foreground text-sm">
                    <div className="text-center">
                      <BarChart3 className="h-8 w-8 mx-auto mb-2 text-muted-foreground/40" />
                      <p>Geen productiedata voor deze periode</p>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Distribution Chart - Spans 1 col */}
            <Card className="shadow-sm">
              <CardHeader className="flex flex-col items-start gap-2 pb-2">
                <CardTitle className="text-base font-medium">Verdeling</CardTitle>
                <div className="flex items-center gap-2">
                  <ToggleGroup type="single" value={distributionView} onValueChange={(v) => v && setDistributionView(v as any)} size="sm">
                    <ToggleGroupItem value="type" size="sm" className="h-7 text-xs">Gastype</ToggleGroupItem>
                    <ToggleGroupItem value="category" size="sm" className="h-7 text-xs">Inhoud (L)</ToggleGroupItem>
                    <ToggleGroupItem value="pressure" size="sm" className="h-7 text-xs">Druk</ToggleGroupItem>
                  </ToggleGroup>
                </div>
              </CardHeader>
              <CardContent>
                {distributionView === "pressure" ? (
                  pressureTotal > 0 ? (
                    <div className="space-y-4 py-2">
                      {(
                        [
                          {
                            key: "200" as const,
                            label: "200 bar",
                            value: pressureSplit.p200,
                            prev: pressureSplit.prevP200,
                            barClass: "bg-sol-blue dark:bg-sol-sky",
                            badgeClass:
                              "border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky",
                          },
                          {
                            key: "300" as const,
                            label: "300 bar",
                            value: pressureSplit.p300,
                            prev: pressureSplit.prevP300,
                            barClass: "bg-amber-500",
                            badgeClass:
                              "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200",
                          },
                        ]
                      ).map((entry) => {
                        const share = pressureTotal > 0 ? (entry.value / pressureTotal) * 100 : 0;
                        const deltaText = entry.prev > 0 ? reportChange(entry.value, entry.prev) : null;
                        const active = pressureFilter === entry.key;
                        return (
                          <button
                            key={entry.key}
                            type="button"
                            onClick={() => setPressureFilter(active ? "all" : entry.key)}
                            className={cn(
                              "w-full space-y-1.5 rounded-md border p-2.5 text-left transition-colors",
                              active
                                ? "border-sol-blue/45 bg-sol-blue/[0.06] dark:border-sol-sky/45 dark:bg-sol-sky/10"
                                : "border-transparent hover:border-border/80 hover:bg-muted/40",
                            )}
                            title={active ? "Klik om drukfilter te wissen" : `Filter heel het overzicht op ${entry.label}`}
                          >
                            <div className="flex items-center justify-between gap-2 text-sm">
                              <span className="inline-flex items-center gap-2">
                                <Badge variant="outline" className={cn("h-5 px-1.5 text-[11px] font-semibold tabular-nums", entry.badgeClass)}>
                                  {entry.label}
                                </Badge>
                                {deltaText && (
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {deltaText} t.o.v. vorig
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums font-medium">
                                {formatNumber(entry.value, 0)}{" "}
                                <span className="text-muted-foreground font-normal">
                                  ({formatNumber(share, 1)}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-2 bg-muted rounded overflow-hidden">
                              <div className={cn("h-full", entry.barClass)} style={{ width: `${share}%` }} />
                            </div>
                          </button>
                        );
                      })}
                      {pressureSplit.top300Products.length > 0 && (
                        <div className="border-t pt-3 space-y-2">
                          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
                            <span>Top 300 bar producten</span>
                            <span>Alleen Emmen</span>
                          </div>
                          <div className="space-y-1.5">
                            {pressureSplit.top300Products.slice(0, 6).map((item) => {
                              const share300 = pressureSplit.p300 > 0 ? (item.count / pressureSplit.p300) * 100 : 0;
                              return (
                                <div key={item.name} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-xs">
                                  <span className="truncate text-foreground">{item.name}</span>
                                  <span className="tabular-nums font-medium">
                                    {formatNumber(item.count, 0)}{" "}
                                    <span className="text-muted-foreground font-normal">
                                      ({formatNumber(share300, 1)}%)
                                    </span>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center h-[280px] text-muted-foreground text-sm">
                      <Cylinder className="h-8 w-8 mb-2 text-muted-foreground/40" />
                      <p>Geen verdelingsdata voor deze periode</p>
                    </div>
                  )
                ) : currentDistributionData.length > 0 ? (
                  <>
                  {distributionView === "category" && portfolioMix.sizeTotalCyl > 0 && (
                    <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-md border bg-muted/30 p-2 text-[11px]">
                      <div>
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <span className="h-2 w-2 rounded-full bg-sol-sky" />
                          ≤10 L
                        </span>
                        <p className="font-semibold tabular-nums text-foreground">
                          {formatNumber((portfolioMix.smallCyl / portfolioMix.sizeTotalCyl) * 100, 1)}%
                        </p>
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <span className="h-2 w-2 rounded-full bg-sol-blue" />
                          20–50 L
                        </span>
                        <p className="font-semibold tabular-nums text-foreground">
                          {formatNumber((portfolioMix.mediumCyl / portfolioMix.sizeTotalCyl) * 100, 1)}%
                        </p>
                      </div>
                      <div>
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <span className="h-2 w-2 rounded-full bg-sol-teal" />
                          Bundels
                        </span>
                        <p className="font-semibold tabular-nums text-foreground">
                          {formatNumber((portfolioMix.bundleCyl / portfolioMix.sizeTotalCyl) * 100, 1)}%
                        </p>
                      </div>
                    </div>
                  )}
                  <div className="space-y-3 py-1">
                    {currentDistributionData.map((entry) => {
                      const total = currentDistributionData.reduce((sum, item) => sum + item.value, 0);
                      const share = total > 0 ? (entry.value / total) * 100 : 0;
                      return (
                        <div key={entry.name} className="space-y-1.5">
                          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 text-sm">
                            <span className="inline-flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/15 dark:ring-white/20"
                                style={{ backgroundColor: entry.color }}
                                aria-hidden="true"
                              />
                              <span className="truncate" title={entry.name}>
                                {entry.name}
                              </span>
                            </span>
                            <span className="tabular-nums font-medium">
                              {formatNumber(entry.value, 0)}{" "}
                              <span className="text-muted-foreground font-normal">({formatNumber(share, 1)}%)</span>
                            </span>
                          </div>
                          <div className="h-2 bg-muted rounded overflow-hidden">
                            <div
                              className="h-full rounded transition-all"
                              style={{ width: `${share}%`, backgroundColor: entry.color }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {(distributionView === "type" ? gasTypeDistribution : gasCategoryDistribution).length > MAX_DISTRIBUTION_ITEMS && (
                    <Button variant="outline" size="sm"
                      onClick={() => setShowAllDistribution(!showAllDistribution)}
                      className="flex items-center gap-1 mx-auto mt-2 text-xs text-primary hover:text-primary/80 font-medium border border-primary/30 rounded-md px-3 py-1.5 hover:bg-primary/5 transition-colors"
                      type="button"
                    >
                      {showAllDistribution ? (
                        <><ChevronUp className="h-3 w-3" />Toon minder</>
                      ) : (
                        <><ChevronDown className="h-3 w-3" />Toon alle {(distributionView === "type" ? gasTypeDistribution : gasCategoryDistribution).length} items</>
                      )}
                    </Button>
                  )}
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center h-[280px] text-muted-foreground text-sm">
                    <Cylinder className="h-8 w-8 mb-2 text-muted-foreground/40" />
                    <p>Geen verdelingsdata voor deze periode</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Top 5 Customers widget (2 cols) + Portfolio-opbouw (1 col) */}
            <div className="xl:col-span-2">
              <Suspense fallback={<ChartLoadingFallback />}>
                <TopCustomersWidget
                  refreshKey={refreshKey}
                  location={location}
                  dateRange={dateRange}
                  hideDigital={hideDigital}
                  hideExternal={hideExternal}
                  pressureFilter={pressureFilter}
                />
              </Suspense>
            </div>

            <Card className="xl:col-span-1 shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-base font-semibold flex items-center gap-2">
                  <Package className="h-4 w-4 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                  Portfolio-opbouw
                </CardTitle>
                <CardDescription className="text-xs">
                  Verhouding externe klanten vs. eigen SOL-cilinders en verpakkingsmix
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Kanaalmix */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <span>Kanaalverdeling</span>
                    <span className="tabular-nums">{formatNumber(portfolioMix.customerTotalCyl, 0)} cil.</span>
                  </div>
                  {portfolioMix.customerTotalCyl > 0 ? (
                    <>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        {portfolioMix.externCyl > 0 && (
                          <div
                            className="h-full bg-sol-blue dark:bg-sol-sky"
                            style={{ width: `${(portfolioMix.externCyl / portfolioMix.customerTotalCyl) * 100}%` }}
                            title={`Externe klanten: ${formatNumber(portfolioMix.externCyl, 0)}`}
                          />
                        )}
                        {portfolioMix.internCyl > 0 && (
                          <div
                            className="h-full bg-sol-teal"
                            style={{ width: `${(portfolioMix.internCyl / portfolioMix.customerTotalCyl) * 100}%` }}
                            title={`Eigen SOL-cilinders: ${formatNumber(portfolioMix.internCyl, 0)}`}
                          />
                        )}
                        {portfolioMix.verzamelCyl > 0 && (
                          <div
                            className="h-full bg-slate-400 dark:bg-slate-500"
                            style={{ width: `${(portfolioMix.verzamelCyl / portfolioMix.customerTotalCyl) * 100}%` }}
                            title={`Verzamel / onbekend: ${formatNumber(portfolioMix.verzamelCyl, 0)}`}
                          />
                        )}
                      </div>
                      <div className="space-y-1.5 text-xs">
                        {[
                          {
                            label: "Externe klanten",
                            value: portfolioMix.externCyl,
                            dot: "bg-sol-blue dark:bg-sol-sky",
                          },
                          {
                            label: "Eigen SOL-cilinders",
                            value: portfolioMix.internCyl,
                            dot: "bg-sol-teal",
                          },
                          {
                            label: "Verzamel / onbekend",
                            value: portfolioMix.verzamelCyl,
                            dot: "bg-slate-400 dark:bg-slate-500",
                          },
                        ]
                          .filter((item) => item.value > 0)
                          .map((item) => {
                            const pct = (item.value / portfolioMix.customerTotalCyl) * 100;
                            return (
                              <div key={item.label} className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-2 text-muted-foreground">
                                  <span className={cn("h-2 w-2 rounded-full", item.dot)} />
                                  {item.label}
                                </span>
                                <span className="font-medium tabular-nums text-foreground">
                                  {formatNumber(item.value, 0)}{" "}
                                  <span className="font-normal text-muted-foreground">({formatNumber(pct, 1)}%)</span>
                                </span>
                              </div>
                            );
                          })}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Geen kanaalgegevens voor deze periode.</p>
                  )}
                </div>

                {/* Verpakkingsmix */}
                <div className="border-t pt-3 space-y-2">
                  <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <span>Verpakkingsmix</span>
                    <span className="tabular-nums">{formatNumber(portfolioMix.sizeTotalCyl, 0)} cil.-eq.</span>
                  </div>
                  {portfolioMix.sizeTotalCyl > 0 ? (
                    <>
                      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted">
                        {portfolioMix.bundleCyl > 0 && (
                          <div
                            className="h-full bg-sol-teal"
                            style={{ width: `${(portfolioMix.bundleCyl / portfolioMix.sizeTotalCyl) * 100}%` }}
                            title={`Bundels (≥300 L): ${formatNumber(portfolioMix.bundleCyl, 0)}`}
                          />
                        )}
                        {portfolioMix.mediumCyl > 0 && (
                          <div
                            className="h-full bg-sol-blue"
                            style={{ width: `${(portfolioMix.mediumCyl / portfolioMix.sizeTotalCyl) * 100}%` }}
                            title={`Standaard (20–50 L): ${formatNumber(portfolioMix.mediumCyl, 0)}`}
                          />
                        )}
                        {portfolioMix.smallCyl > 0 && (
                          <div
                            className="h-full bg-sol-sky"
                            style={{ width: `${(portfolioMix.smallCyl / portfolioMix.sizeTotalCyl) * 100}%` }}
                            title={`Klein / medisch (≤10 L): ${formatNumber(portfolioMix.smallCyl, 0)}`}
                          />
                        )}
                      </div>
                      <div className="space-y-1.5 text-xs">
                        {[
                          { label: "Bundels (≥300 L)", value: portfolioMix.bundleCyl, dot: "bg-sol-teal" },
                          { label: "Standaard (20–50 L)", value: portfolioMix.mediumCyl, dot: "bg-sol-blue" },
                          { label: "Klein / medisch (≤10 L)", value: portfolioMix.smallCyl, dot: "bg-sol-sky" },
                          ...(portfolioMix.otherCapCyl > 0
                            ? [{ label: "Overig / onbekend", value: portfolioMix.otherCapCyl, dot: "bg-slate-400" }]
                            : []),
                        ].map((item) => {
                          const pct = (item.value / portfolioMix.sizeTotalCyl) * 100;
                          return (
                            <div key={item.label} className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-2 text-muted-foreground">
                                <span className={cn("h-2 w-2 rounded-full", item.dot)} />
                                {item.label}
                              </span>
                              <span className="font-medium tabular-nums text-foreground">
                                {formatNumber(item.value, 0)}{" "}
                                <span className="font-normal text-muted-foreground">({formatNumber(pct, 1)}%)</span>
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  ) : (
                    <p className="text-xs text-muted-foreground">Geen inhoudsgegevens voor deze periode.</p>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="maandrapport" className="mt-0 space-y-4">
          <Suspense fallback={<ChartLoadingFallback />}>
            <MonthlyReport hideDigital={hideDigital} hideExternal={hideExternal} pressureFilter={pressureFilter} />
          </Suspense>
        </TabsContent>

        <TabsContent value="jaarrapport" className="mt-0 space-y-4">
          <Suspense fallback={<ChartLoadingFallback />}>
            <YearlyReport hideDigital={hideDigital} hideExternal={hideExternal} pressureFilter={pressureFilter} />
          </Suspense>
        </TabsContent>

        {/* Other tabs content placeholders (using existing components) */}
        <TabsContent value="klanten" className="mt-0">
          <Suspense fallback={<ChartLoadingFallback />}>
            <YoYInsights
              location={location}
              refreshKey={refreshKey}
              dateRange={dateRange}
              hideDigital={hideDigital}
              hideExternal={hideExternal}
              hasDigitalTypes={hasDigitalTypes}
              pressureFilter={pressureFilter}
            />
          </Suspense>
          <div className="h-4" />
          <Suspense fallback={<ChartLoadingFallback />}>
            <CustomerSegmentation
              location={location}
              refreshKey={refreshKey}
              dateRange={dateRange}
              hideDigital={hideDigital}
              hideExternal={hideExternal}
              hasDigitalTypes={hasDigitalTypes}
              pressureFilter={pressureFilter}
            />
          </Suspense>
        </TabsContent>

        <TabsContent value="producten" className="mt-0 space-y-4">
          <Suspense fallback={<ChartLoadingFallback />}>
            <CumulativeGasTypeChart
              exportInHeader
              location={location === "all" ? undefined : location}
              hideDigital={hideDigital}
              hideExternal={hideExternal}
              hasDigitalTypes={hasDigitalTypes}
              pressureFilter={pressureFilter}
              periodYear={reportPeriodYear}
              periodYtd={reportPeriodYtd}
            />
            <CumulativeCylinderSizeChart
              location={location === "all" ? undefined : location}
              hideDigital={hideDigital}
              hideExternal={hideExternal}
              hasDigitalTypes={hasDigitalTypes}
              pressureFilter={pressureFilter}
            />
            <ProductionHeatMap
              location={location}
              refreshKey={refreshKey}
              dateRange={dateRange}
              hideDigital={hideDigital}
              hideExternal={hideExternal}
              hasDigitalTypes={hasDigitalTypes}
              pressureFilter={pressureFilter}
            />
          </Suspense>
        </TabsContent>


        <TabsContent value="locaties" className="mt-0">
          <Suspense fallback={<ChartLoadingFallback />}>
            <LocationComparisonReport hideDigital={hideDigital} onHideDigitalChange={setHideDigital} hideExternal={hideExternal} pressureFilter={pressureFilter} periodYear={reportPeriodYear} periodYtd={reportPeriodYtd} />
          </Suspense>
        </TabsContent>

        <TabsContent value="jaarvergelijking" className="mt-0">
          <Suspense fallback={<ChartLoadingFallback />}>
            <YearComparisonReport location={location} hideDigital={hideDigital} onHideDigitalChange={setHideDigital} hideExternal={hideExternal} onHideExternalChange={setHideExternal} pressureFilter={pressureFilter} periodYear={reportPeriodYear} periodYtd={reportPeriodYtd} />
          </Suspense>
        </TabsContent>

      </>}
          </ReportHeader>
        </div>
      </Tabs>
      <ItalyProductsDialog
        open={italyDialogOpen}
        onOpenChange={setItalyDialogOpen}
        products={selectableItalyProducts}
        config={italyConfig}
        isSaving={isSavingItaly}
        onSave={async (keys) => {
          const res = await saveItalyConfig(keys);
          setItalyDialogOpen(false);
          if (res.savedRemotely) {
            toast.success(
              `${keys.length} ${keys.length === 1 ? "product" : "producten"} opgeslagen als extern besteld voor het hele team`,
            );
          } else {
            toast.info(
              `${keys.length} ${keys.length === 1 ? "product" : "producten"} opgeslagen in deze browser`,
            );
          }
        }}
      />
    </div>
  );
}
