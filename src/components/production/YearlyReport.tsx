import { cn as cnReport } from "@/lib/utils";
import { ReportExcelButton, ReportSlot, ReportYearScopeToggle, useInsideReportHeader } from "./ReportHeader";
import { useState, useEffect, useMemo } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  FileText,
  Building2,
  Cylinder,
  Snowflake,
  TrendingUp,
  TrendingDown,
  Minus,
  Users,
  Loader2,
  CalendarIcon,
  BarChart3,
  Ruler,
  Settings2,
  Target,
  Pencil,
  Check,
} from "lucide-react";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber, normalizeDatum } from "@/lib/utils";
import { getGasColor } from "@/constants/gasColors";
import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useYearlyTargetsSetting } from "@/hooks/useYearlyTargetsSetting";
import { calendarYearProgress, reportChange, targetProgress } from "@/lib/reportPresentation";
import { mapProductionLocation, matchesPressureFilter, summarizePressureSplit, type PressureFilter, type PressureSplitSummary } from "@/lib/productionMetrics";
import { buildCustomerMovement, classifyReportCustomer, groupByCustomer, normalizeKlant, type CustomerMovementSummary } from "@/lib/customerNormalize";
import { CustomerMovementDialog, type CustomerMovementTab } from "./CustomerMovementDialog";
import { fetchCachedDryIceEfficiency, fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";
import { toast } from "sonner";

interface GasTypeItem {
  name: string;
  color: string;
  count: number;
}

interface SizeItem {
  size: string;
  count: number;
}

interface MonthlyBreakdown {
  month: number;
  label: string;
  cylinders: number;
  orders: number;
}

interface YearLocationKPI {
  location: string;
  label: string;
  totalCylinders: number;
  cylinderOrders: number;
  avgCylindersPerOrder: number;
  totalDryIceKg: number;
  dryIceOrders: number;
  topCustomers: { name: string; cylinders: number; topProducts?: string[] }[];
  allCustomerNames: string[];
  gasTypeDistribution: GasTypeItem[];
  sizeDistribution: SizeItem[];
  monthlyBreakdown: MonthlyBreakdown[];
}

interface SectionToggles {
  cylinders: boolean;
  monthly: boolean;
  avgPerOrder: boolean;
  gasTypes: boolean;
  sizeDistribution: boolean;
  dryIce: boolean;
  topCustomers: boolean;
  multiYearTrend: boolean;
  newCustomers: boolean;
  targets: boolean;
}

interface YearTrendPoint {
  year: number;
  emmen: number;
  tilburg: number;
  total: number;
}

const DEFAULT_TOGGLES: SectionToggles = {
  cylinders: true,
  monthly: true,
  avgPerOrder: true,
  gasTypes: true,
  sizeDistribution: true,
  dryIce: true,
  topCustomers: true,
  multiYearTrend: true,
  newCustomers: true,
  targets: true,
};

const TOGGLE_CONFIG: { key: keyof SectionToggles; label: string; icon: React.ReactNode }[] = [
  { key: "cylinders", label: "Cilinders", icon: <Cylinder className="h-3 w-3" /> },
  { key: "monthly", label: "Maandoverzicht", icon: <BarChart3 className="h-3 w-3" /> },
  { key: "avgPerOrder", label: "Gem. per productieregel", icon: <BarChart3 className="h-3 w-3" /> },
  { key: "gasTypes", label: "Gassoorten", icon: <BarChart3 className="h-3 w-3" /> },
  { key: "sizeDistribution", label: "Grootteverdeling", icon: <Ruler className="h-3 w-3" /> },
  { key: "dryIce", label: "Droogijs", icon: <Snowflake className="h-3 w-3" /> },
  { key: "topCustomers", label: "Top 5 klanten", icon: <Users className="h-3 w-3" /> },
  { key: "multiYearTrend", label: "Meerjaarse trend", icon: <TrendingUp className="h-3 w-3" /> },
  { key: "newCustomers", label: "Klantbeweging", icon: <Users className="h-3 w-3" /> },
  { key: "targets", label: "Doelstellingen", icon: <Target className="h-3 w-3" /> },
];

const TOGGLES_STORAGE_KEY = "yearly-report-section-toggles";
const MONTH_LABELS = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

const loadToggles = (): SectionToggles => {
  try {
    const stored = localStorage.getItem(TOGGLES_STORAGE_KEY);
    if (stored) return { ...DEFAULT_TOGGLES, ...JSON.parse(stored) };
  } catch {}
  return DEFAULT_TOGGLES;
};

export function YearlyReport({
  hideDigital = false,
  hideExternal = false,
  pressureFilter = "all",
}: {
  hideDigital?: boolean;
  hideExternal?: boolean;
  pressureFilter?: PressureFilter;
}) {
  const inHeader = useInsideReportHeader();
  const currentYear = new Date().getFullYear();
  const today = new Date();
  const todayMMDD = `${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const todayDay = today.getDate();
  const todayMonthLabel = MONTH_LABELS[today.getMonth()];
  const todayMonth = today.getMonth() + 1;

  const [selectedYear, setSelectedYear] = useState(String(currentYear));
  const [ytdMode, setYtdMode] = useState(true);
  const [toggles, setToggles] = useState<SectionToggles>(loadToggles);
  const { config: italyConfig } = useItalyProductsSetting();
  const { getTargetsForYear, saveTargetsForYear, isSaving: isSavingTargets } = useYearlyTargetsSetting();
  const [showSettings, setShowSettings] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [externalCustomersOnly, setExternalCustomersOnly] = useState(true);

  const [emmenData, setEmmenData] = useState<YearLocationKPI | null>(null);
  const [tilburgData, setTilburgData] = useState<YearLocationKPI | null>(null);
  const [prevEmmenData, setPrevEmmenData] = useState<YearLocationKPI | null>(null);
  const [prevTilburgData, setPrevTilburgData] = useState<YearLocationKPI | null>(null);
  const [pressureSplit, setPressureSplit] = useState<PressureSplitSummary>({
    p200: 0,
    p300: 0,
    prevP200: 0,
    prevP300: 0,
    top300Products: [],
  });
  const [multiYearData, setMultiYearData] = useState<YearTrendPoint[]>([]);
  const [trendLoading, setTrendLoading] = useState(true);
  const [targets, setTargets] = useState<{ emmen: number; tilburg: number }>({ emmen: 0, tilburg: 0 });
  const [editingTargets, setEditingTargets] = useState(false);
  const [targetInputs, setTargetInputs] = useState({ emmen: "", tilburg: "" });
  const [cumulativeMode, setCumulativeMode] = useState(false);
  const [movementModal, setMovementModal] = useState<{
    locationLabel: string;
    tab: CustomerMovementTab;
    movement: CustomerMovementSummary;
  } | null>(null);

  useEffect(() => {
    localStorage.setItem(TOGGLES_STORAGE_KEY, JSON.stringify(toggles));
  }, [toggles]);

  useEffect(() => {
    setYtdMode(parseInt(selectedYear) === currentYear);
  }, [selectedYear]);

  // Reload targets when year or shared setting changes
  useEffect(() => {
    setTargets(getTargetsForYear(selectedYear));
  }, [selectedYear, getTargetsForYear]);

  useEffect(() => {
    setEditingTargets(false);
  }, [selectedYear]);

  // Load multi-year trend (always full-year data), re-run when hideDigital changes
  useEffect(() => {
    const loadTrend = async () => {
      setTrendLoading(true);
      const years: number[] = [];
      for (let y = currentYear - 4; y <= currentYear; y++) years.push(y);
      try {
        const digitalNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);
        const filterDigital = (rows: any[]) =>
          rows.filter(
            (r: any) =>
              !isProductionProductExcluded(r.Product, digitalNames, hideExternal, italyConfig) &&
              matchesPressureFilter(r, pressureFilter),
          );
        const results = await Promise.all(
          years.map(async (y) => {
            const from = `${y}-01-01`;
            const to = `${y}-12-31`;
            const allRows = filterDigital(await fetchProductieRange(from, to));
            let emmen = 0;
            let tilburg = 0;
            for (const r of allRows) {
              const loc = mapProductionLocation(r.Locatie);
              const qty = Number(r.Aantal) || 0;
              if (loc === "sol_emmen") emmen += qty;
              else if (loc === "sol_tilburg") tilburg += qty;
            }
            return { year: y, emmen, tilburg, total: emmen + tilburg };
          }),
        );
        setMultiYearData(results);
      } catch (err) {
        console.error("Error loading multi-year trend:", err);
      setLoadError(true);
      } finally {
        setTrendLoading(false);
      }
    };
    loadTrend();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideDigital, hideExternal, italyConfig, pressureFilter]);

  const yearOptions = useMemo(() => {
    const options = [];
    for (let y = currentYear; y >= currentYear - 5; y--) {
      options.push({ value: String(y), label: String(y) });
    }
    return options;
  }, [currentYear]);

  const fromDate = `${selectedYear}-01-01`;
  const toDate = ytdMode ? `${selectedYear}-${todayMMDD}` : `${selectedYear}-12-31`;
  const prevYear = String(parseInt(selectedYear) - 1);
  const prevFromDate = `${prevYear}-01-01`;
  const prevToDate = ytdMode ? `${prevYear}-${todayMMDD}` : `${prevYear}-12-31`;

  // (Removed parseDatum in favor of normalizeDatum from utils)

  const fetchProductieRange = async (from: string, to: string): Promise<any[]> => {
    return fetchCachedProductiePeriodAgg(from, to);
  };

  const fetchProductieForPeriod = async (from: string, to: string, locationParam: string): Promise<any[]> => {
    const rows = await fetchProductieRange(from, to);
    return rows.filter((row: any) => mapProductionLocation(row.Locatie) === locationParam);
  };

  const fetchLocationData = async (
    location: string,
    label: string,
    from: string,
    to: string,
    digitalNames: Set<string> = new Set(),
    preloadedRows?: any[],
  ): Promise<YearLocationKPI> => {
    const isTilburg = location === "sol_tilburg";
    const locFilter = (rows: any[]) => rows.filter((row: any) => {
      const loc = mapProductionLocation(row.Locatie);
      return loc === location;
    });
    const [rawRows, dryIceEffRes] = await Promise.all([
      preloadedRows ? Promise.resolve(locFilter(preloadedRows)) : fetchProductieForPeriod(from, to, location),
      isTilburg
        ? Promise.resolve([{ total_kg: 0, total_orders: 0 }])
        : fetchCachedDryIceEfficiency(from, to, location),
    ]);

    const rows = rawRows.filter(
      (r: any) =>
        !isProductionProductExcluded(r.Product, digitalNames, hideExternal, italyConfig) &&
        matchesPressureFilter(r, pressureFilter),
    );

    const totalCyl = rows.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0);
    const cylOrders = rows.reduce((sum, r) => sum + (Number(r.order_count) || 1), 0);

    // Monthly breakdown
    const monthlyMap = new Map<number, { cylinders: number; orders: number }>();
    for (let m = 1; m <= 12; m++) monthlyMap.set(m, { cylinders: 0, orders: 0 });
    for (const row of rows) {
      const iso = normalizeDatum(row.Datum || "");
      if (!iso) continue;
      const month = parseInt(iso.substring(5, 7));
      if (month >= 1 && month <= 12) {
        const entry = monthlyMap.get(month);
        if (!entry) continue;
        entry.cylinders += Number(row.Aantal) || 0;
        entry.orders += Number(row.order_count) || 1;
      }
    }
    const monthlyBreakdown: MonthlyBreakdown[] = Array.from(monthlyMap.entries()).map(([month, d]) => ({
      month,
      label: MONTH_LABELS[month - 1],
      cylinders: d.cylinders,
      orders: d.orders,
    }));

    // Top customers + all unique normalized names (+ top 3 products per customer)
    const { totals: custMap, labels: custLabels } = groupByCustomer(rows, (r) => r.Klant, (r) => Number(r.Aantal) || 0);
    const custProductMap = new Map<string, Map<string, number>>();
    for (const row of rows) {
      const cKey = normalizeKlant(row.Klant);
      const prod = (row.Product || "").trim();
      if (!prod) continue;
      let pm = custProductMap.get(cKey);
      if (!pm) {
        pm = new Map();
        custProductMap.set(cKey, pm);
      }
      pm.set(prod, (pm.get(prod) || 0) + (Number(row.Aantal) || 0));
    }
    const topCustomers = Array.from(custMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, cylinders]) => {
        const pm = custProductMap.get(key);
        const topProducts = pm
          ? Array.from(pm.entries())
              .sort((a, b) => b[1] - a[1])
              .slice(0, 3)
              .map(([p]) => p)
          : [];
        return { name: custLabels.get(key) || key, cylinders, topProducts };
      });
    const allCustomerNames = Array.from(custMap.keys()).map((key) => custLabels.get(key) || key);

    // Gas types
    const typeMap = new Map<string, number>();
    for (const row of rows) {
      const name = row.Product || "Onbekend";
      typeMap.set(name, (typeMap.get(name) || 0) + (Number(row.Aantal) || 0));
    }
    const gasTypeDistribution = Array.from(typeMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, color: getGasColor(name), count }));

    // Size distribution
    const sizeMap = new Map<string, number>();
    for (const row of rows) {
      const size = row.Capaciteit != null ? `${row.Capaciteit}L` : "Onbekend";
      sizeMap.set(size, (sizeMap.get(size) || 0) + (Number(row.Aantal) || 0));
    }
    const sizeDistribution = Array.from(sizeMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([size, count]) => ({ size, count }));

    const dryIceEff = (dryIceEffRes as any)?.[0] || {};

    return {
      location,
      label,
      totalCylinders: totalCyl,
      cylinderOrders: cylOrders,
      avgCylindersPerOrder: cylOrders > 0 ? Math.round((totalCyl / cylOrders) * 10) / 10 : 0,
      totalDryIceKg: Number(dryIceEff.total_kg) || 0,
      dryIceOrders: Number(dryIceEff.total_orders) || 0,
      topCustomers,
      allCustomerNames,
      gasTypeDistribution,
      sizeDistribution,
      monthlyBreakdown,
    };
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
    setLoadError(false);
      try {
        const digitalNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);
        const [curAllRows, prevAllRows] = await Promise.all([
          fetchProductieRange(fromDate, toDate),
          fetchProductieRange(prevFromDate, prevToDate),
        ]);
        const curAllowed = curAllRows.filter(
          (r: any) =>
            (mapProductionLocation(r.Locatie) === "sol_emmen" || mapProductionLocation(r.Locatie) === "sol_tilburg") &&
            !isProductionProductExcluded(r.Product, digitalNames, hideExternal, italyConfig),
        );
        const prevAllowed = prevAllRows.filter(
          (r: any) =>
            (mapProductionLocation(r.Locatie) === "sol_emmen" || mapProductionLocation(r.Locatie) === "sol_tilburg") &&
            !isProductionProductExcluded(r.Product, digitalNames, hideExternal, italyConfig),
        );
        setPressureSplit(summarizePressureSplit(curAllowed, prevAllowed));

        const [emmen, tilburg, prevEmmen, prevTilburg] = await Promise.all([
          fetchLocationData("sol_emmen", "SOL Emmen", fromDate, toDate, digitalNames, curAllRows),
          fetchLocationData("sol_tilburg", "SOL Tilburg", fromDate, toDate, digitalNames, curAllRows),
          fetchLocationData("sol_emmen", "SOL Emmen", prevFromDate, prevToDate, digitalNames, prevAllRows),
          fetchLocationData("sol_tilburg", "SOL Tilburg", prevFromDate, prevToDate, digitalNames, prevAllRows),
        ]);
        setEmmenData(emmen);
        setTilburgData(tilburg);
        setPrevEmmenData(prevEmmen);
        setPrevTilburgData(prevTilburg);
      } catch (err) {
        console.error("Error loading yearly report:", err);
      setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [fromDate, toDate, prevFromDate, prevToDate, hideDigital, hideExternal, italyConfig, pressureFilter]);

  const mergeCustomerLists = (
    a: { name: string; cylinders: number; topProducts?: string[] }[],
    b: { name: string; cylinders: number; topProducts?: string[] }[],
  ) => {
    const map = new Map<string, { name: string; bestQty: number; cylinders: number; products: Set<string> }>();
    for (const c of [...a, ...b]) {
      const key = normalizeKlant(c.name);
      const ex = map.get(key);
      if (!ex) {
        map.set(key, {
          name: c.name,
          bestQty: c.cylinders,
          cylinders: c.cylinders,
          products: new Set(c.topProducts ?? []),
        });
      } else {
        if (c.cylinders > ex.bestQty) {
          ex.name = c.name;
          ex.bestQty = c.cylinders;
        }
        ex.cylinders += c.cylinders;
        (c.topProducts ?? []).forEach((p) => ex.products.add(p));
      }
    }
    return Array.from(map.values())
      .map((x) => ({ name: x.name, cylinders: x.cylinders, topProducts: Array.from(x.products).slice(0, 3) }))
      .sort((x, y) => y.cylinders - x.cylinders);
  };

  const totalData = useMemo((): YearLocationKPI | null => {
    if (!emmenData || !tilburgData) return null;

    const mergedCustomers = mergeCustomerLists(emmenData.topCustomers, tilburgData.topCustomers);

    const gasMap = new Map<string, { color: string; count: number }>();
    [...emmenData.gasTypeDistribution, ...tilburgData.gasTypeDistribution].forEach((g) => {
      const ex = gasMap.get(g.name) || { color: g.color, count: 0 };
      gasMap.set(g.name, { color: ex.color, count: ex.count + g.count });
    });
    const mergedGas = Array.from(gasMap.entries())
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.count - a.count);

    const sizeMap = new Map<string, number>();
    [...emmenData.sizeDistribution, ...tilburgData.sizeDistribution].forEach((s) => {
      sizeMap.set(s.size, (sizeMap.get(s.size) || 0) + s.count);
    });
    const mergedSizes = Array.from(sizeMap.entries())
      .map(([size, count]) => ({ size, count }))
      .sort((a, b) => b.count - a.count);

    const mergedMonthly: MonthlyBreakdown[] = MONTH_LABELS.map((lbl, i) => {
      const month = i + 1;
      const e = emmenData.monthlyBreakdown.find((m) => m.month === month);
      const t = tilburgData.monthlyBreakdown.find((m) => m.month === month);
      return {
        month,
        label: lbl,
        cylinders: (e?.cylinders || 0) + (t?.cylinders || 0),
        orders: (e?.orders || 0) + (t?.orders || 0),
      };
    });

    const totalCyl = emmenData.totalCylinders + tilburgData.totalCylinders;
    const totalOrders = emmenData.cylinderOrders + tilburgData.cylinderOrders;

    return {
      location: "all",
      label: "Totaal",
      totalCylinders: totalCyl,
      cylinderOrders: totalOrders,
      avgCylindersPerOrder: totalOrders > 0 ? Math.round((totalCyl / totalOrders) * 10) / 10 : 0,
      totalDryIceKg: emmenData.totalDryIceKg + tilburgData.totalDryIceKg,
      dryIceOrders: emmenData.dryIceOrders + tilburgData.dryIceOrders,
      topCustomers: mergedCustomers,
      allCustomerNames: Array.from(new Set([...emmenData.allCustomerNames, ...tilburgData.allCustomerNames])),
      gasTypeDistribution: mergedGas,
      sizeDistribution: mergedSizes,
      monthlyBreakdown: mergedMonthly,
    };
  }, [emmenData, tilburgData]);

  const prevTotalData = useMemo((): YearLocationKPI | null => {
    if (!prevEmmenData || !prevTilburgData) return null;
    const mergedCustomers = mergeCustomerLists(prevEmmenData.topCustomers, prevTilburgData.topCustomers);
    const gasMap = new Map<string, { color: string; count: number }>();
    [...prevEmmenData.gasTypeDistribution, ...prevTilburgData.gasTypeDistribution].forEach((g) => {
      const ex = gasMap.get(g.name) || { color: g.color, count: 0 };
      gasMap.set(g.name, { color: ex.color, count: ex.count + g.count });
    });
    const mergedGas = Array.from(gasMap.entries())
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.count - a.count);
    const totalCyl = prevEmmenData.totalCylinders + prevTilburgData.totalCylinders;
    const totalOrders = prevEmmenData.cylinderOrders + prevTilburgData.cylinderOrders;
    return {
      location: "all",
      label: "Totaal",
      totalCylinders: totalCyl,
      cylinderOrders: totalOrders,
      avgCylindersPerOrder: totalOrders > 0 ? Math.round((totalCyl / totalOrders) * 10) / 10 : 0,
      totalDryIceKg: prevEmmenData.totalDryIceKg + prevTilburgData.totalDryIceKg,
      dryIceOrders: prevEmmenData.dryIceOrders + prevTilburgData.dryIceOrders,
      topCustomers: mergedCustomers,
      allCustomerNames: mergedCustomers.map((c) => c.name),
      gasTypeDistribution: mergedGas,
      sizeDistribution: [],
      monthlyBreakdown: MONTH_LABELS.map((lbl, i) => ({ month: i + 1, label: lbl, cylinders: 0, orders: 0 })),
    };
  }, [prevEmmenData, prevTilburgData]);

  const { elapsedDays: daysElapsed, totalDays: daysInYear } = calendarYearProgress(today);

  const forecast = useMemo(() => {
    if (!ytdMode || parseInt(selectedYear) !== currentYear || !totalData || !emmenData || !tilburgData) return null;
    const countWd = (start: Date, end: Date) => {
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
    const elapsedWd = countWd(new Date(currentYear, 0, 1), today);
    const totalWd = countWd(new Date(currentYear, 0, 1), new Date(currentYear, 11, 31));
    return {
      total: Math.round((totalData.totalCylinders / elapsedWd) * totalWd),
      emmen: Math.round((emmenData.totalCylinders / elapsedWd) * totalWd),
      tilburg: Math.round((tilburgData.totalCylinders / elapsedWd) * totalWd),
      elapsedWd,
      totalWd,
    };
  }, [ytdMode, selectedYear, currentYear, totalData, emmenData, tilburgData]);

  const calcTrend = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  };

  const TrendBadge = ({ current, previous, label }: { current: number; previous: number; label?: string }) => {
    const trend = calcTrend(current, previous);
    if (previous === 0) return <span className="text-xs text-muted-foreground" title="Geen volume in de vergelijkingsperiode">Geen basis</span>;
    const tooltipText = `${label ? label + ": " : ""}${formatNumber(previous, 0)} → ${formatNumber(current, 0)}`;
    const badge =
      trend === 0 ? (
        <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground cursor-help">
          <Minus className="h-3 w-3" />0%
        </span>
      ) : trend > 0 ? (
        <span className="inline-flex items-center gap-0.5 text-[11px] text-success cursor-help">
          <TrendingUp className="h-3 w-3" />+{trend}%
        </span>
      ) : (
        <span className="inline-flex items-center gap-0.5 text-[11px] text-destructive cursor-help">
          <TrendingDown className="h-3 w-3" />{trend}%
        </span>
      );
    return (
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>{badge}</TooltipTrigger>
          <TooltipContent side="top" className="text-xs">
            <p>{tooltipText}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  };

  const buildExportRows = () => {
    if (!emmenData || !tilburgData || !totalData) return [];
    const locations = [
      { ...emmenData, prev: prevEmmenData },
      { ...tilburgData, prev: prevTilburgData },
      { ...totalData, prev: prevTotalData },
    ];
    return locations.map((loc) => {
      const row: Record<string, any> = { locatie: loc.label, jaar: selectedYear };
      if (toggles.cylinders) {
        row.cilinder_orders = loc.cylinderOrders;
        row.totaal_cilinders = loc.totalCylinders;
        row.trend_cilinders = loc.prev ? reportChange(loc.totalCylinders, loc.prev.totalCylinders) : "–";
      }
      if (toggles.avgPerOrder) row.gem_per_order = loc.avgCylindersPerOrder;
      if (toggles.monthly) {
        loc.monthlyBreakdown.forEach((m) => {
          row[`${m.label}_cilinders`] = m.cylinders;
        });
      }
      if (toggles.gasTypes) {
        loc.gasTypeDistribution.slice(0, 3).forEach((g, i) => {
          row[`gassoort_${i + 1}`] = g.name;
          row[`gassoort_${i + 1}_cilinders`] = g.count;
        });
      }
      if (toggles.dryIce) {
        row.droogijs_kg = loc.totalDryIceKg;
        row.droogijs_orders = loc.dryIceOrders;
      }
      if (toggles.topCustomers) {
        loc.topCustomers.slice(0, 3).forEach((c, i) => {
          row[`top_klant_${i + 1}`] = c.name;
          row[`top_klant_${i + 1}_cilinders`] = c.cylinders;
        });
      }
      return row;
    });
  };

  const buildExportColumns = () => {
    const cols: { header: string; key: string; width: number }[] = [
      { header: "Locatie", key: "locatie", width: 14 },
      { header: "Jaar", key: "jaar", width: 8 },
    ];
    if (toggles.cylinders) {
      cols.push({ header: "Productieregels", key: "cilinder_orders", width: 12 });
      cols.push({ header: "Totaal Cil.", key: "totaal_cilinders", width: 12 });
      cols.push({ header: "Trend (jr)", key: "trend_cilinders", width: 10 });
    }
    if (toggles.avgPerOrder) cols.push({ header: "Gem./regel", key: "gem_per_order", width: 12 });
    if (toggles.monthly) {
      MONTH_LABELS.forEach((lbl) => {
        cols.push({ header: lbl.charAt(0).toUpperCase() + lbl.slice(1), key: `${lbl}_cilinders`, width: 8 });
      });
    }
    if (toggles.gasTypes) {
      for (let i = 1; i <= 3; i++) {
        cols.push({ header: `Gas ${i}`, key: `gassoort_${i}`, width: 16 });
        cols.push({ header: `#${i} Cil.`, key: `gassoort_${i}_cilinders`, width: 8 });
      }
    }
    if (toggles.dryIce) {
      cols.push({ header: "Droogijs (kg)", key: "droogijs_kg", width: 12 });
      cols.push({ header: "Droogijs Orders", key: "droogijs_orders", width: 14 });
    }
    if (toggles.topCustomers) {
      for (let i = 1; i <= 3; i++) {
        cols.push({ header: `Top ${i}`, key: `top_klant_${i}`, width: 20 });
        cols.push({ header: `#${i} Cil.`, key: `top_klant_${i}_cilinders`, width: 8 });
      }
    }
    return cols;
  };

  const exportData = {
    title: `Jaarrapport ${selectedYear}`,
    subtitle: `${fromDate} t/m ${toDate} | vergelijking ${prevFromDate} t/m ${prevToDate}${hideDigital ? " | zonder digitaal" : ""}${hideExternal ? " | zonder extern" : ""}`,
    columns: buildExportColumns(),
    rows: buildExportRows(),
    dateRange: {
      from: new Date(parseInt(selectedYear), 0, 1),
      to: new Date(toDate + "T00:00:00"),
    },
  };

  const handleExportPDF = async () => {
    if (!emmenData || !tilburgData || !totalData) {
      toast.error("Nog geen data beschikbaar voor export");
      return;
    }
    setExporting(true);
    try {
      const { generateYearlyReportPDF } = await import("@/lib/pdf/productionReportPdf");
      await generateYearlyReportPDF({
        year: parseInt(selectedYear),
        ytdMode,
        fromDate,
        toDate,
        prevFromDate,
        prevToDate,
        toggles,
        targets,
        multiYear: multiYearData,
        emmen: emmenData,
        tilburg: tilburgData,
        total: totalData,
        prevEmmen: prevEmmenData,
        prevTilburg: prevTilburgData,
        prevTotal: prevTotalData,
        hideDigital,
        hideExternal,
        pressureFilter,
        pressureSplit,
      });
      toast.success("PDF rapport gedownload");
    } catch (e) {
      console.error("PDF export failed", e);
      toast.error("Fout bij exporteren");
    }
    finally { setExporting(false); }
  };

  const LocationColumn = ({
    data,
    prevData,
    color,
    targets: colTargets,
    cumulativeMode: isCumulative,
  }: {
    data: YearLocationKPI;
    prevData: YearLocationKPI | null;
    color: string;
    targets: { emmen: number; tilburg: number };
    cumulativeMode: boolean;
  }) => {
    const totalGas = data.totalCylinders;
    const prevTotalGas = prevData?.totalCylinders ?? 0;

    // Yearly target for this location
    const yearTarget = data.location === "sol_emmen" ? (colTargets.emmen || 0)
      : data.location === "sol_tilburg" ? (colTargets.tilburg || 0)
      : (colTargets.emmen || 0) + (colTargets.tilburg || 0);
    const monthlyTarget = yearTarget > 0 ? Math.round(yearTarget / 12) : 0;

    // Prev year monthly data
    const prevMonthly = prevData?.monthlyBreakdown || [];

    // Compute cumulative or regular display data
    const displayData = isCumulative
      ? data.monthlyBreakdown.map((m, i) => ({
          ...m,
          cylinders: data.monthlyBreakdown.slice(0, i + 1).reduce((s, x) => s + x.cylinders, 0),
        }))
      : data.monthlyBreakdown;
    const displayPrev = isCumulative
      ? prevMonthly.map((m, i) => ({
          ...m,
          cylinders: prevMonthly.slice(0, i + 1).reduce((s, x) => s + x.cylinders, 0),
        }))
      : prevMonthly;

    const maxDisplayVal = Math.max(
      ...displayData.map(m => m.cylinders),
      ...displayPrev.map(m => m.cylinders),
      isCumulative ? yearTarget : monthlyTarget,
      1
    );

    const isEmmenCol = data.location === "sol_emmen";
    const isTilburgCol = data.location === "sol_tilburg";
    const cardAccent = isEmmenCol
      ? "border-t-[3px] border-t-sol-blue bg-card dark:border-t-sol-sky"
      : isTilburgCol
        ? "border-t-[3px] border-t-sol-sky bg-card"
        : "border-t-[3px] border-t-sol-teal bg-slate-50/75 dark:bg-muted/20";
    const dotClass = isEmmenCol
      ? "bg-sol-blue dark:bg-sol-sky"
      : isTilburgCol
        ? "bg-sol-sky"
        : "bg-sol-teal";
    const defaultBarClass = isEmmenCol
      ? "bg-sol-blue/80 hover:bg-sol-blue dark:bg-sol-sky/80 dark:hover:bg-sol-sky"
      : isTilburgCol
        ? "bg-sol-sky/85 hover:bg-sol-sky"
        : "bg-sol-teal/80 hover:bg-sol-teal";

    return (
      <div className={`space-y-4 rounded-xl border p-4 shadow-sm ${cardAccent}`}>
        <div className="flex items-center justify-between gap-2 border-b pb-2.5">
          <div className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${dotClass}`} />
            <Building2 className={`h-4 w-4 ${color}`} />
            <h3 className="font-semibold text-sm">{data.label}</h3>
          </div>
          {data.label === "Totaal" && (
            <Badge className="h-5 border border-sol-teal/30 bg-sol-teal/12 text-[10px] font-semibold text-[#176874] hover:bg-sol-teal/15 dark:text-[#7dd3fc]">
              Gecombineerd
            </Badge>
          )}
        </div>

        {/* Cylinder KPIs */}
        {toggles.cylinders && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <Cylinder className="h-3 w-3" />
              Cilinders
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-muted/30 rounded-lg p-2.5">
                <div className="text-lg font-bold">{formatNumber(data.totalCylinders, 0)}</div>
                <div className="text-[11px] text-muted-foreground">Gevuld</div>
                {prevData && <TrendBadge current={data.totalCylinders} previous={prevData.totalCylinders} />}
              </div>
              <div className="bg-muted/30 rounded-lg p-2.5">
                <div className="text-lg font-bold">{formatNumber(data.cylinderOrders, 0)}</div>
                <div className="text-[11px] text-muted-foreground">Productieregels</div>
                {prevData && <TrendBadge current={data.cylinderOrders} previous={prevData.cylinderOrders} />}
              </div>
            </div>
          </div>
        )}

        {/* Monthly Breakdown bar chart */}
        {toggles.monthly && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <BarChart3 className="h-3 w-3" />
              Maandoverzicht
            </div>
            <div className="bg-muted/30 rounded-lg p-2.5">
              <div className="flex items-end gap-1" style={{ height: "86px" }}>
                {displayData.map((m, idx) => {
                  const monthTarget = isCumulative
                    ? Math.round((yearTarget * m.month) / 12)
                    : monthlyTarget;
                  const pct = (m.cylinders / maxDisplayVal) * 100;
                  const prevM = displayPrev[idx];
                  const prevPct = prevM ? (prevM.cylinders / maxDisplayVal) * 100 : 0;
                  const targetPct = monthTarget > 0 ? (monthTarget / maxDisplayVal) * 100 : 0;
                  const isFuture = ytdMode && parseInt(selectedYear) === currentYear && m.month > todayMonth;
                  const trendVsPrev = prevM && prevM.cylinders > 0
                    ? Math.round(((m.cylinders - prevM.cylinders) / prevM.cylinders) * 100)
                    : null;

                  let barColor = defaultBarClass;
                  if (!isFuture && monthlyTarget > 0) {
                    const compareVal = isCumulative ? monthTarget : monthlyTarget;
                    if (m.cylinders >= compareVal) barColor = "bg-success/80 hover:bg-success";
                    else if (m.cylinders < compareVal * 0.8) barColor = "bg-destructive/75 hover:bg-destructive";
                  }

                  return (
                    <TooltipProvider key={m.month} delayDuration={100}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex-1 flex flex-col items-center gap-1 cursor-default">
                            <div className="relative w-full" style={{ height: "70px" }}>
                              {/* Ghost bar — prev year */}
                              {!isFuture && prevM && prevM.cylinders > 0 && (
                                <div
                                  className="absolute bottom-0 w-full rounded-sm bg-muted-foreground/20"
                                  style={{ height: `${Math.max(prevPct, 2)}%` }}
                                />
                              )}
                              {/* Dashed target line */}
                              {!isFuture && monthTarget > 0 && targetPct > 0 && (
                                <div
                                  className="absolute w-full border-t-2 border-dashed border-warning/80 pointer-events-none"
                                  style={{ bottom: `${Math.min(targetPct, 98)}%` }}
                                />
                              )}
                              {/* Current year bar */}
                              <div
                                className={`absolute bottom-0 w-full rounded-sm transition-colors ${isFuture ? "bg-muted/50" : barColor}`}
                                style={{ height: `${isFuture ? 4 : Math.max(pct, 2)}%` }}
                              />
                            </div>
                            <span className={`text-[9px] font-medium leading-none ${isFuture ? "text-muted-foreground/40" : "text-muted-foreground"}`}>
                              {m.label}
                            </span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="text-xs">
                          <p className="font-medium capitalize">{m.label}</p>
                          {isFuture ? (
                            <p className="text-muted-foreground">Nog niet verstreken</p>
                          ) : (
                            <>
                              <p>{formatNumber(m.cylinders, 0)} cilinders</p>
                              <p className="text-muted-foreground">{m.orders} productieregels</p>
                              {prevM && prevM.cylinders > 0 && (
                                <p className="text-muted-foreground/80">
                                  {prevYear}: {formatNumber(prevM.cylinders, 0)}
                                  {trendVsPrev !== null && (
                                    <span className={trendVsPrev > 0 ? " text-success" : " text-destructive"}>
                                      {" "}{trendVsPrev > 0 ? "+" : ""}{trendVsPrev}%
                                    </span>
                                  )}
                                </p>
                              )}
                              {monthTarget > 0 && (
                                <p className={m.cylinders >= monthTarget ? "text-success" : "text-warning"}>
                                  Doel: {formatNumber(monthTarget, 0)}{" "}
                                  ({m.cylinders >= monthTarget ? "✓" : `${Math.round((m.cylinders / monthTarget) * 100)}%`})
                                </p>
                              )}
                            </>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  );
                })}
              </div>
              {/* Legend */}
              <div className="flex flex-wrap gap-3 mt-2 pt-1.5 border-t border-muted/40">
                <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
                  <span className="w-3 h-1.5 rounded-sm bg-primary/60 shrink-0" />{selectedYear}
                </span>
                {displayPrev.some((m) => m.cylinders > 0) && (
                  <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
                    <span className="w-3 h-1.5 rounded-sm bg-muted-foreground/25 shrink-0" />{prevYear}
                  </span>
                )}
                {monthlyTarget > 0 && (
                  <span className="flex items-center gap-1 text-[9px] text-muted-foreground">
                    <span className="w-4 border-t border-dashed border-warning/80 shrink-0" />Doel
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Average per order */}
        {toggles.avgPerOrder && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <BarChart3 className="h-3 w-3" />
              Gem. cilinders per productieregel
            </div>
            <div className="bg-muted/30 rounded-lg p-2.5">
              <div className="text-lg font-bold">{formatNumber(data.avgCylindersPerOrder, 1)}</div>
              <div className="text-[11px] text-muted-foreground">cilinders/productieregel</div>
              {prevData && <TrendBadge current={data.avgCylindersPerOrder} previous={prevData.avgCylindersPerOrder} />}
            </div>
          </div>
        )}

        {/* Gas Type Distribution */}
        {toggles.gasTypes && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <BarChart3 className="h-3 w-3" />
                Top gassoorten
              </span>
              {prevData && (
                <span className="text-[10px] font-normal normal-case tracking-normal text-muted-foreground/80">
                  aandeel · t.o.v. {prevYear} (pp)
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {data.gasTypeDistribution.length > 0 ? (
                data.gasTypeDistribution.slice(0, 5).map((g) => {
                  const exactPct = totalGas > 0 ? (g.count / totalGas) * 100 : 0;
                  const pct = Math.round(exactPct);
                  const prevG = prevData?.gasTypeDistribution.find((x) => x.name === g.name);
                  const prevCount = prevG?.count ?? 0;
                  const exactPrevPct = prevTotalGas > 0 ? (prevCount / prevTotalGas) * 100 : 0;
                  const prevPctRounded = Math.round(exactPrevPct);
                  const ppDelta = prevData ? Math.round(exactPct - exactPrevPct) : null;
                  const ppLabel = ppDelta === null ? "" : ppDelta > 0 ? `+${ppDelta}pp` : `${ppDelta}pp`;
                  const ppTone =
                    ppDelta === null || ppDelta === 0
                      ? "text-muted-foreground/70"
                      : ppDelta > 0
                        ? "text-success"
                        : "text-destructive";
                  return (
                    <div key={g.name} className="space-y-0.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: g.color }} />
                          <span className="truncate">{g.name}</span>
                        </span>
                        <span className="flex items-center gap-1.5 font-mono font-medium tabular-nums shrink-0 ml-2">
                          <span>{pct}%</span>
                          {ppDelta !== null && (
                            <TooltipProvider delayDuration={150}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span
                                    tabIndex={0}
                                    className={`inline-block min-w-[2.4rem] text-right text-[10px] font-normal underline decoration-dotted underline-offset-2 cursor-help ${ppTone}`}
                                  >
                                    {ppLabel}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" align="end" className="text-xs max-w-[240px] space-y-1">
                                  <p className="font-semibold text-foreground">{g.name}</p>
                                  <p className="tabular-nums">
                                    Aandeel {selectedYear}: <span className="font-medium">{pct}%</span> ({formatNumber(g.count, 0)} cil.)
                                  </p>
                                  <p className="tabular-nums text-muted-foreground">
                                    Aandeel {prevYear}: <span className="font-medium text-foreground">{prevPctRounded}%</span> ({formatNumber(prevCount, 0)} cil.)
                                  </p>
                                  <p className="tabular-nums">
                                    Verschil:{" "}
                                    <span className={`font-medium ${ppTone}`}>
                                      {ppDelta > 0 ? `+${ppDelta}` : ppDelta} procentpunt
                                    </span>
                                  </p>
                                  <p className="text-[11px] text-muted-foreground border-t border-border/60 pt-1">
                                    Procentpunt (pp) is het verschil in aandeel tussen {selectedYear} en {prevYear}, niet de volumegroei in %.
                                  </p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </span>
                      </div>
                      <div className="w-full bg-muted/50 rounded-full h-1.5">
                        <div
                          className="h-1.5 rounded-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: g.color }}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-muted-foreground italic px-2">Geen data</p>
              )}
            </div>
          </div>
        )}

        {/* Size Distribution */}
        {toggles.sizeDistribution && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <Ruler className="h-3 w-3" />
              Cilindergrootte
            </div>
            <div className="flex flex-wrap gap-1.5">
              {data.sizeDistribution.length > 0 ? (
                data.sizeDistribution.map((s) => (
                  <Badge key={s.size} variant="secondary" className="text-[11px] font-normal">
                    {s.size}: {formatNumber(s.count, 0)}
                  </Badge>
                ))
              ) : (
                <p className="text-xs text-muted-foreground italic px-2">Geen data</p>
              )}
            </div>
          </div>
        )}

        {/* Dry Ice */}
        {toggles.dryIce && (data.location === "sol_emmen" || data.location === "all") && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <Snowflake className="h-3 w-3" />
              Droogijs
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-muted/30 rounded-lg p-2.5">
                <div className="text-lg font-bold">
                  {formatNumber(data.totalDryIceKg, 0)} <span className="text-xs font-normal">kg</span>
                </div>
                <div className="text-[11px] text-muted-foreground">Ordervolume (incl. gepland)</div>
              </div>
              <div className="bg-muted/30 rounded-lg p-2.5">
                <div className="text-lg font-bold">{formatNumber(data.dryIceOrders, 0)}</div>
                <div className="text-[11px] text-muted-foreground">Orders</div>
              </div>
            </div>
          </div>
        )}

        {/* Top Customers */}
        {toggles.topCustomers && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                <Users className="h-3 w-3" />
                {externalCustomersOnly ? "Top 5 externe klanten" : "Top 5 klanten (alle)"}
              </div>
              <button
                type="button"
                onClick={() => setExternalCustomersOnly((prev) => !prev)}
                className="text-[11px] font-medium text-sol-blue hover:underline dark:text-sol-sky"
              >
                {externalCustomersOnly ? "Incl. intern" : "Alleen extern"}
              </button>
            </div>
            {(() => {
              const extList = data.topCustomers.filter((c) => classifyReportCustomer(c.name) === "extern");
              const visible = externalCustomersOnly && extList.length > 0 ? extList.slice(0, 5) : data.topCustomers.slice(0, 5);
              const concPool = extList.length > 0 ? extList : data.topCustomers;
              const concDenom = extList.length > 0
                ? extList.reduce((s, c) => s + c.cylinders, 0)
                : data.totalCylinders;

              return (
                <>
                  <div className="space-y-1">
                    {visible.length > 0 ? (
                      visible.map((c, i) => {
                        const kind = classifyReportCustomer(c.name);
                        const isNew = prevData ? !prevData.allCustomerNames.includes(c.name) : false;
                        return (
                          <div
                            key={c.name}
                            className="flex items-center justify-between text-xs py-1 px-2 rounded hover:bg-muted/30"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <span
                                className={cnReport(
                                  "font-bold w-4 text-center tabular-nums",
                                  i === 0 ? "text-sol-blue dark:text-sol-sky" : "text-muted-foreground",
                                )}
                              >
                                {i + 1}
                              </span>
                              <span className="truncate">{c.name}</span>
                              {kind === "intern" && (
                                <Badge variant="outline" className="text-[9px] h-4 px-1 border-sol-teal/40 text-sol-teal bg-sol-teal/10 font-normal shrink-0">
                                  Intern
                                </Badge>
                              )}
                              {kind === "verzamel" && (
                                <Badge variant="outline" className="text-[9px] h-4 px-1 text-muted-foreground font-normal shrink-0">
                                  Verzamel
                                </Badge>
                              )}
                              {isNew && kind === "extern" && (
                                <Badge className="text-[9px] h-4 px-1 bg-success/10 text-success border border-success/30 font-medium ml-0.5 shrink-0">
                                  Nieuw
                                </Badge>
                              )}
                            </span>
                            <span className="font-mono font-medium tabular-nums shrink-0 ml-2">{formatNumber(c.cylinders, 0)}</span>
                          </div>
                        );
                      })
                    ) : (
                      <p className="text-xs text-muted-foreground italic px-2">Geen data</p>
                    )}
                  </div>
                  {concPool.length > 0 && concDenom > 0 && (
                    <div className="mt-1.5 pt-1.5 border-t space-y-0.5">
                      {(() => {
                        const top1Pct = Math.round((concPool[0].cylinders / concDenom) * 100);
                        const top3Sum = concPool.slice(0, 3).reduce((s, c) => s + c.cylinders, 0);
                        const top3Pct = Math.round((top3Sum / concDenom) * 100);
                        return (
                          <>
                            <div className="flex justify-between text-[11px]">
                              <span className="text-muted-foreground">Top externe klant</span>
                              <span className={`font-medium tabular-nums ${top1Pct >= 40 ? "text-warning" : ""}`}>{top1Pct}%</span>
                            </div>
                            <div className="flex justify-between text-[11px]">
                              <span className="text-muted-foreground">Externe top-3 concentratie</span>
                              <span className={`font-medium tabular-nums ${top3Pct >= 65 ? "text-destructive" : top3Pct >= 50 ? "text-warning" : ""}`}>
                                {top3Pct}%
                              </span>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        )}

        {/* Customer movement: new / returning / lost (externe klanten) */}
        {toggles.newCustomers && prevData && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <span className="flex items-center gap-1.5">
                <Users className="h-3 w-3" />
                Externe klantbeweging t.o.v. {prevYear}
              </span>
              <span className="text-[10px] font-normal normal-case tracking-normal text-primary/80 dark:text-sol-sky">
                Klik voor details
              </span>
            </div>
            {(() => {
              const otherCur =
                data.location === "sol_emmen"
                  ? tilburgData?.topCustomers
                  : data.location === "sol_tilburg"
                    ? emmenData?.topCustomers
                    : undefined;
              const otherPrev =
                data.location === "sol_emmen"
                  ? prevTilburgData?.topCustomers
                  : data.location === "sol_tilburg"
                    ? prevEmmenData?.topCustomers
                    : undefined;
              const otherLabel =
                data.location === "sol_emmen"
                  ? "Tilburg"
                  : data.location === "sol_tilburg"
                    ? "Emmen"
                    : undefined;
              const movement = buildCustomerMovement({
                current: data.topCustomers,
                previous: prevData.topCustomers,
                otherLocationLabel: otherLabel,
                otherLocationCurrent: otherCur,
                otherLocationPrevious: otherPrev,
              });
              const openTab = (tab: CustomerMovementTab) =>
                setMovementModal({
                  locationLabel: data.label,
                  tab,
                  movement,
                });
              return (
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => openTab("new")}
                    className="bg-success/10 hover:bg-success/15 border border-success/20 hover:border-success/45 rounded-md p-2 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="text-base font-bold tabular-nums text-success">{movement.newCustomers.length}</div>
                    <div className="text-[10px] font-medium text-foreground/80">Nieuw</div>
                    <div className="text-[10px] font-mono tabular-nums text-success/90 mt-0.5">
                      +{formatNumber(movement.totalNewCylinders, 0)} cil.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openTab("returning")}
                    className="bg-secondary/50 hover:bg-secondary/80 border border-border/80 hover:border-primary/45 rounded-md p-2 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="text-base font-bold tabular-nums text-foreground">{movement.returningCustomers.length}</div>
                    <div className="text-[10px] font-medium text-foreground/80">Terugkerend</div>
                    <div
                      className={cnReport(
                        "text-[10px] font-mono tabular-nums mt-0.5",
                        movement.netReturningDelta >= 0 ? "text-success" : "text-destructive",
                      )}
                    >
                      {movement.netReturningDelta > 0 ? "+" : ""}
                      {formatNumber(movement.netReturningDelta, 0)} cil.
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => openTab("lost")}
                    className="bg-destructive/10 hover:bg-destructive/15 border border-destructive/20 hover:border-destructive/45 rounded-md p-2 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="text-base font-bold tabular-nums text-destructive">{movement.lostCustomers.length}</div>
                    <div className="text-[10px] font-medium text-foreground/80">Verloren</div>
                    <div className="text-[10px] font-mono tabular-nums text-destructive/90 mt-0.5">
                      -{formatNumber(movement.totalLostCylinders, 0)} cil.
                    </div>
                  </button>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    );
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (loadError) return <div role="alert" className="border border-destructive/40 rounded-lg p-4 text-sm text-destructive">De rapportgegevens konden niet volledig worden geladen. Wijzig de periode om opnieuw te laden; ontbrekende gegevens zijn niet nul.</div>;

  return (
    <Card>
      <CardHeader className={inHeader ? "pb-0 pt-0" : "pb-4"}>
        <ReportSlot name="period">
          <p className={inHeader ? undefined : "text-sm text-muted-foreground"}>
            {ytdMode
              ? `1 jan t/m ${todayDay} ${todayMonthLabel} ${selectedYear} · vergelijking: dezelfde periode in ${prevYear}`
              : `Heel ${selectedYear} · vergelijking: heel ${prevYear}`}
          </p>
        </ReportSlot>
        <div className={cnReport("flex flex-col sm:flex-row sm:items-center justify-between gap-3", inHeader && "hidden")}>
          <div>
            <CardTitle className="text-lg">Jaarrapport</CardTitle>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReportSlot name="controls">
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger className="w-[110px] h-9 text-sm" aria-label="Jaar">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {yearOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <ReportYearScopeToggle ytd={ytdMode} onChange={setYtdMode} />
            <TooltipProvider delayDuration={200}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant={cumulativeMode ? "default" : "outline"}
                    size="sm"
                    onClick={() => setCumulativeMode(!cumulativeMode)}
                    className="gap-1.5"
                  >
                    <TrendingUp className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Cumulatief</span>
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-xs max-w-[220px]">
                  {cumulativeMode
                    ? "Cumulatief actief: maandoverzicht toont oplopende totalen vanaf januari"
                    : "Klik voor cumulatieve weergave in het maandoverzicht"}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
            <Button
              variant={showSettings ? "default" : "outline"}
              size="sm"
              onClick={() => setShowSettings(!showSettings)}
              className="gap-1.5"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Secties</span>
            </Button>
            </ReportSlot>
            <ReportSlot name="actions">
            <ReportExcelButton
              filename={`jaarrapport-${selectedYear}.xlsx`}
              getData={() => exportData}
              getCharts={() => {
                if (!toggles.monthly || !emmenData || !tilburgData) return [];
                const year = parseInt(selectedYear);
                const perMonth = (kpi: YearLocationKPI | null) => MONTH_LABELS.map((_, index) => kpi?.monthlyBreakdown.find((entry) => entry.month === index + 1)?.cylinders ?? 0);
                const previous = prevEmmenData && prevTilburgData
                  ? [
                      { label: `Emmen ${year - 1}`, color: "#a0bad2", values: perMonth(prevEmmenData) },
                      { label: `Tilburg ${year - 1}`, color: "#c4def1", values: perMonth(prevTilburgData) },
                    ]
                  : [];
                return [{
                  title: "Cilinders per maand",
                  categories: MONTH_LABELS,
                  series: [
                    ...previous.slice(0, 1),
                    { label: `Emmen ${year}`, color: "#1c4a81", values: perMonth(emmenData) },
                    ...previous.slice(1),
                    { label: `Tilburg ${year}`, color: "#4b89c8", values: perMonth(tilburgData) },
                  ],
                }];
              }}
              disabled={exporting || !emmenData}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPDF}
              disabled={exporting || !emmenData}
              className="gap-1.5"
            >
              <FileText className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">PDF</span>
            </Button>
            </ReportSlot>
          </div>
        </div>

        {/* Section toggles */}
        {showSettings && (
          <div className="mt-4 p-3 bg-muted/30 rounded-lg border">
            <p className="text-xs font-medium text-muted-foreground mb-2.5 uppercase tracking-wider">
              Toon/verberg secties
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-4 gap-y-2">
              {TOGGLE_CONFIG.map(({ key, label, icon }) => (
                <div key={key} className="flex items-center gap-2">
                  <Switch
                    id={`ytoggle-${key}`}
                    checked={toggles[key]}
                    onCheckedChange={(checked) =>
                      setToggles((prev) => ({ ...prev, [key]: checked }))
                    }
                    className="scale-[0.85]"
                  />
                  <Label htmlFor={`ytoggle-${key}`} className="text-xs flex items-center gap-1 cursor-pointer">
                    {icon}
                    {label}
                  </Label>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {emmenData && tilburgData && totalData ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="min-w-0">
              <LocationColumn data={emmenData} prevData={prevEmmenData} color="text-sol-blue dark:text-sol-sky" targets={targets} cumulativeMode={cumulativeMode} />
            </div>
            <div className="min-w-0">
              <LocationColumn data={tilburgData} prevData={prevTilburgData} color="text-sol-sky" targets={targets} cumulativeMode={cumulativeMode} />
            </div>
            <div className="min-w-0">
              <LocationColumn data={totalData} prevData={prevTotalData} color="text-sol-teal" targets={targets} cumulativeMode={cumulativeMode} />
            </div>
          </div>
        ) : (
          <p className="text-center text-muted-foreground py-12">Geen data beschikbaar</p>
        )}

        {/* Jaarprognose — only shown when YTD + current year */}
        {forecast && (
          <div className="rounded-lg border border-l-[3px] border-l-sol-teal bg-card p-4 shadow-xs">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sol-teal uppercase tracking-wider">
                <TrendingUp className="h-3.5 w-3.5" />
                Jaarprognose {selectedYear} (werkdagtempo)
              </div>
              <Badge variant="outline" className="text-[10px] h-4 tabular-nums">
                {forecast.elapsedWd} / {forecast.totalWd} werkdagen verstreken
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mb-3">
              Extrapolatie op basis van verstreken werkdagen (ma–vr); seizoenspieken en feestdagen kunnen het eindresultaat beïnvloeden.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <div className="text-[11px] text-sol-blue dark:text-sol-sky font-semibold mb-0.5">SOL Emmen</div>
                <div className="text-xl font-bold tabular-nums">~{formatNumber(forecast.emmen, 0)}</div>
                <div className="text-[11px] text-muted-foreground">cilinders</div>
              </div>
              <div>
                <div className="text-[11px] text-sol-sky font-semibold mb-0.5">SOL Tilburg</div>
                <div className="text-xl font-bold tabular-nums">~{formatNumber(forecast.tilburg, 0)}</div>
                <div className="text-[11px] text-muted-foreground">cilinders</div>
              </div>
              <div className="sm:border-l sm:pl-4">
                <div className="text-[11px] text-sol-teal font-semibold mb-0.5">Totaal</div>
                <div className="text-2xl font-bold tabular-nums text-sol-teal">~{formatNumber(forecast.total, 0)}</div>
                <div className="text-[11px] text-muted-foreground">
                  cilinders op jaarbasis
                  {targets.emmen + targets.tilburg > 0 && (
                    <> · {Math.round((forecast.total / (targets.emmen + targets.tilburg)) * 100)}% van jaardoel</>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Doelstellingen */}
        {toggles.targets && (
          <div className="border rounded-lg p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                <Target className="h-3 w-3" />
                Doelstellingen {selectedYear} · gedeeld met het team
              </div>
              <Button
                variant="ghost"
                size="sm"
                disabled={isSavingTargets}
                className="h-6 px-2 text-xs gap-1"
                onClick={async () => {
                  if (editingTargets) {
                    const saved = {
                      emmen: parseInt(targetInputs.emmen) || 0,
                      tilburg: parseInt(targetInputs.tilburg) || 0,
                    };
                    const res = await saveTargetsForYear(selectedYear, saved);
                    setTargets(res.entry);
                    setEditingTargets(false);
                    if (res.savedRemotely) {
                      toast.success(`Jaardoelstellingen ${selectedYear} opgeslagen voor het hele team`);
                    } else {
                      toast.info(`Jaardoelstellingen ${selectedYear} lokaal opgeslagen`);
                    }
                  } else {
                    setTargetInputs({ emmen: String(targets.emmen || ""), tilburg: String(targets.tilburg || "") });
                    setEditingTargets(true);
                  }
                }}
              >
                {editingTargets ? <><Check className="h-3 w-3" />Opslaan</> : <><Pencil className="h-3 w-3" />Bewerken</>}
              </Button>
            </div>
            {editingTargets ? (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label className="text-xs text-report-emmen">SOL Emmen doelstelling</Label>
                  <input
                    type="number"
                    value={targetInputs.emmen}
                    onChange={(e) => setTargetInputs((p) => ({ ...p, emmen: e.target.value }))}
                    className="mt-1 w-full text-sm border rounded px-2 py-1 bg-background"
                    placeholder="Bijv. 10000"
                  />
                </div>
                <div>
                  <Label className="text-xs text-report-tilburg">SOL Tilburg doelstelling</Label>
                  <input
                    type="number"
                    value={targetInputs.tilburg}
                    onChange={(e) => setTargetInputs((p) => ({ ...p, tilburg: e.target.value }))}
                    className="mt-1 w-full text-sm border rounded px-2 py-1 bg-background"
                    placeholder="Bijv. 5000"
                  />
                </div>
              </div>
            ) : targets.emmen === 0 && targets.tilburg === 0 ? (
              <p className="text-xs text-muted-foreground italic">
                Geen doelstellingen ingesteld voor {selectedYear}. Klik op Bewerken.
              </p>
            ) : (
              <div className="space-y-3">
                {[
                  { label: "SOL Emmen", colorBar: "bg-report-emmen", colorText: "text-report-emmen", current: emmenData?.totalCylinders ?? 0, target: targets.emmen },
                  { label: "SOL Tilburg", colorBar: "bg-report-tilburg", colorText: "text-report-tilburg", current: tilburgData?.totalCylinders ?? 0, target: targets.tilburg },
                  { label: "Totaal", colorBar: "bg-primary", colorText: "text-primary", current: totalData?.totalCylinders ?? 0, target: targets.emmen + targets.tilburg },
                ]
                  .filter((r) => r.target > 0)
                  .map(({ label, colorBar, colorText, current, target }) => {
                    const progress = targetProgress(current, target);
                    const pct = Math.round(progress?.percentage ?? 0);
                    return (
                      <div key={label}>
                        <div className="flex justify-between text-xs mb-1">
                          <span className={`font-medium ${colorText}`}>{label}</span>
                          <span className="text-muted-foreground font-mono">
                            {formatNumber(current, 0)} / {formatNumber(target, 0)}
                            <span className="ml-2 font-semibold text-foreground">{pct}%</span>
                          </span>
                        </div>
                        <div className="w-full bg-muted/50 rounded-full h-2">
                          <div className={`h-2 rounded-full transition-all ${colorBar}`} style={{ width: `${progress?.barPercentage ?? 0}%` }} />
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* Multi-year trend */}
        {toggles.multiYearTrend && (
          <div className="border rounded-lg p-4">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-4">
              <TrendingUp className="h-3 w-3" />
              Meerjaarse trend — cilinders per jaar (lopend jaar onvolledig)
            </div>
            {trendLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="space-y-2.5">
                {(() => {
                  const maxTotal = Math.max(...multiYearData.map((p) => p.total), 1);
                  return multiYearData.map((point, i) => {
                    const emmenW = (point.emmen / maxTotal) * 100;
                    const tilburgW = (point.tilburg / maxTotal) * 100;
                    const prevPoint = multiYearData[i - 1];
                    const trend = point.year !== currentYear && prevPoint && prevPoint.total > 0
                      ? Math.round(((point.total - prevPoint.total) / prevPoint.total) * 100)
                      : null;
                    const isCurrentYear = point.year === currentYear;
                    return (
                      <div key={point.year} className="flex items-center gap-3 text-xs">
                        <div className="w-10 font-medium text-right shrink-0 text-muted-foreground">
                          {point.year}
                        </div>
                        <div className="flex-1 flex items-center h-5 rounded overflow-hidden bg-muted/30">
                          <div className="h-full bg-report-emmen/60" style={{ width: `${emmenW}%` }} />
                          <div className="h-full bg-report-tilburg/60" style={{ width: `${tilburgW}%` }} />
                        </div>
                        <div className="w-20 font-mono font-medium text-right shrink-0">
                          {formatNumber(point.total, 0)}
                          {isCurrentYear && (
                            <span className="text-muted-foreground text-[10px] font-normal ml-1">YTD</span>
                          )}
                        </div>
                        <div className="w-12 shrink-0 text-right">
                          {trend !== null && (
                            <span className={trend > 0 ? "text-success" : trend < 0 ? "text-destructive" : "text-muted-foreground"}>
                              {trend > 0 ? `+${trend}` : trend}%
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
                <div className="flex gap-5 pt-3 border-t mt-1">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="w-3 h-3 rounded-sm bg-report-emmen/60 shrink-0" />SOL Emmen
                  </span>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="w-3 h-3 rounded-sm bg-report-tilburg/60 shrink-0" />SOL Tilburg
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
      {movementModal && (
        <CustomerMovementDialog
          open={Boolean(movementModal)}
          onOpenChange={(open) => {
            if (!open) setMovementModal(null);
          }}
          locationLabel={movementModal.locationLabel}
          selectedYear={selectedYear}
          prevYear={prevYear}
          initialTab={movementModal.tab}
          movement={movementModal.movement}
        />
      )}
    </Card>
  );
}
