import { cn as cnReport } from "@/lib/utils";
import { ReportExcelButton, ReportSlot, useInsideReportHeader } from "./ReportHeader";
import { useState, useEffect, useMemo } from "react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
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
  Gauge,
  BarChart3,
  Ruler,
  Settings2,
  Target,
} from "lucide-react";
import { format, startOfMonth, endOfMonth, subMonths } from "date-fns";
import { nl } from "date-fns/locale";
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { formatNumber } from "@/lib/utils";
import { getGasColor } from "@/constants/gasColors";
import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useYearlyTargetsSetting } from "@/hooks/useYearlyTargetsSetting";
import { reportChange, targetProgress } from "@/lib/reportPresentation";
import { mapProductionLocation, matchesPressureFilter, summarizePressureSplit, type PressureFilter, type PressureSplitSummary } from "@/lib/productionMetrics";
import { classifyReportCustomer, groupByCustomer } from "@/lib/customerNormalize";
import { fetchCachedDryIceEfficiency, fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";
import { toast } from "sonner";

interface MonthlyReportProps {
  hideDigital?: boolean;
  hideExternal?: boolean;
  pressureFilter?: PressureFilter;
}

interface GasTypeItem {
  name: string;
  color: string;
  count: number;
}

interface SizeItem {
  size: string;
  count: number;
}

interface LocationKPI {
  location: string;
  label: string;
  totalCylinders: number;
  cylinderOrders: number;
  completedCylinders: number;
  efficiencyRate: number;
  avgCylindersPerOrder: number;
  totalDryIceKg: number;
  dryIceOrders: number;
  topCustomers: { name: string; cylinders: number; dryIceKg: number }[];
  gasTypeDistribution: GasTypeItem[];
  sizeDistribution: SizeItem[];
}

interface SectionToggles {
  cylinders: boolean;
  efficiency: boolean;
  avgPerOrder: boolean;
  gasTypes: boolean;
  sizeDistribution: boolean;
  dryIce: boolean;
  topCustomers: boolean;
}

const DEFAULT_TOGGLES: SectionToggles = {
  cylinders: true,
  efficiency: true,
  avgPerOrder: true,
  gasTypes: true,
  sizeDistribution: true,
  dryIce: true,
  topCustomers: true,
};

const TOGGLE_CONFIG: { key: keyof SectionToggles; label: string; icon: React.ReactNode }[] = [
  { key: "cylinders", label: "Cilinders", icon: <Cylinder className="h-3 w-3" /> },
  { key: "efficiency", label: "Locatie-aandeel", icon: <Gauge className="h-3 w-3" /> },
  { key: "avgPerOrder", label: "Gem. per productieregel", icon: <BarChart3 className="h-3 w-3" /> },
  { key: "gasTypes", label: "Gassoorten", icon: <BarChart3 className="h-3 w-3" /> },
  { key: "sizeDistribution", label: "Grootteverdeling", icon: <Ruler className="h-3 w-3" /> },
  { key: "dryIce", label: "Droogijs", icon: <Snowflake className="h-3 w-3" /> },
  { key: "topCustomers", label: "Top 5 klanten", icon: <Users className="h-3 w-3" /> },
];

const TOGGLES_STORAGE_KEY = "monthly-report-section-toggles";

const loadToggles = (): SectionToggles => {
  try {
    const stored = localStorage.getItem(TOGGLES_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      return { ...DEFAULT_TOGGLES, ...parsed };
    }
  } catch {}
  return DEFAULT_TOGGLES;
};

const nlDate = (value: string) => format(new Date(`${value}T00:00:00`), "d MMM yyyy", { locale: nl });

export function MonthlyReport({ hideDigital = false, hideExternal = false, pressureFilter = "all" }: MonthlyReportProps) {
  const inHeader = useInsideReportHeader();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => {
    const now = new Date();
    return format(now, "yyyy-MM");
  });
  const [toggles, setToggles] = useState<SectionToggles>(loadToggles);
  const { config: italyConfig } = useItalyProductsSetting();
  const { getTargetsForYear } = useYearlyTargetsSetting();
  const [showSettings, setShowSettings] = useState(false);
  const [trendMode, setTrendMode] = useState<"prev_month" | "prev_year" | "ytd">("prev_month");
  const [externalCustomersOnly, setExternalCustomersOnly] = useState(true);

  useEffect(() => {
    localStorage.setItem(TOGGLES_STORAGE_KEY, JSON.stringify(toggles));
  }, [toggles]);

  const [emmenData, setEmmenData] = useState<LocationKPI | null>(null);
  const [tilburgData, setTilburgData] = useState<LocationKPI | null>(null);
  const [prevEmmenData, setPrevEmmenData] = useState<LocationKPI | null>(null);
  const [prevTilburgData, setPrevTilburgData] = useState<LocationKPI | null>(null);
  const [ytdEmmenData, setYtdEmmenData] = useState<LocationKPI | null>(null);
  const [ytdTilburgData, setYtdTilburgData] = useState<LocationKPI | null>(null);
  const [pressureSplit, setPressureSplit] = useState<PressureSplitSummary>({
    p200: 0,
    p300: 0,
    prevP200: 0,
    prevP300: 0,
    top300Products: [],
  });
  const [exporting, setExporting] = useState(false);

  const monthDate = useMemo(() => new Date(selectedMonth + "-01"), [selectedMonth]);
  const fromDate = useMemo(() => {
    if (trendMode === "ytd") return `${selectedMonth.substring(0, 4)}-01-01`;
    return format(startOfMonth(monthDate), "yyyy-MM-dd");
  }, [monthDate, trendMode, selectedMonth]);
  const toDate = useMemo(() => format(endOfMonth(monthDate), "yyyy-MM-dd"), [monthDate]);
  const prevMonthDate = useMemo(() => subMonths(monthDate, trendMode === "prev_year" ? 12 : 1), [monthDate, trendMode]);
  const prevFromDate = useMemo(() => {
    if (trendMode === "ytd") return `${parseInt(selectedMonth.substring(0, 4)) - 1}-01-01`;
    return format(startOfMonth(prevMonthDate), "yyyy-MM-dd");
  }, [trendMode, selectedMonth, prevMonthDate]);
  const prevToDate = useMemo(() => {
    if (trendMode === "ytd") return format(endOfMonth(subMonths(monthDate, 12)), "yyyy-MM-dd");
    return format(endOfMonth(prevMonthDate), "yyyy-MM-dd");
  }, [trendMode, monthDate, prevMonthDate]);

  const monthOptions = useMemo(() => {
    const options = [];
    const now = new Date();
    for (let i = 0; i < 36; i++) {
      const d = subMonths(now, i);
      options.push({
        value: format(d, "yyyy-MM"),
        label: format(d, "MMMM yyyy", { locale: nl }),
      });
    }
    return options;
  }, []);

  // Fetch aggregated Productie rows for a date range via shared cached RPC call
  const fetchProductieRange = async (from: string, to: string): Promise<any[]> => {
    return fetchCachedProductiePeriodAgg(from, to);
  };

  const fetchLocationData = async (
    location: string,
    label: string,
    from: string,
    to: string,
    digitalNames: Set<string> = new Set(),
    preloadedRows?: any[],
  ): Promise<LocationKPI> => {
    const isTilburg = location === "sol_tilburg";
    const [allRangeRows, dryIceEffRes] = await Promise.all([
      preloadedRows ? Promise.resolve(preloadedRows) : fetchProductieRange(from, to),
      isTilburg
        ? Promise.resolve([{ total_kg: 0, total_orders: 0 }])
        : fetchCachedDryIceEfficiency(from, to, location),
    ]);
    const rawRows = allRangeRows.filter((row: any) => mapProductionLocation(row.Locatie) === location);

    const rows = rawRows.filter(
      (r: any) =>
        !isProductionProductExcluded(r.Product, digitalNames, hideExternal, italyConfig) &&
        matchesPressureFilter(r, pressureFilter),
    );

    const totalCyl = rows.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0);
    const cylOrders = rows.reduce((sum, r) => sum + (Number(r.order_count) || 1), 0);

    // Top customers grouped by normalized Klant
    const { totals: custMap, labels: custLabels } = groupByCustomer(rows, (r) => r.Klant, (r) => Number(r.Aantal) || 0);
    const customers = Array.from(custMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, cylinders]) => ({ name: custLabels.get(key) || key, cylinders, dryIceKg: 0 }));

    // Gas type distribution grouped by Product
    const typeMap = new Map<string, number>();
    for (const row of rows) {
      const name = row.Product || "Onbekend";
      typeMap.set(name, (typeMap.get(name) || 0) + (row.Aantal || 0));
    }
    const gasTypes = Array.from(typeMap.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, color: getGasColor(name), count }));

    // Size distribution grouped by Capaciteit
    const sizeMap = new Map<string, number>();
    for (const row of rows) {
      const size = row.Capaciteit != null ? `${row.Capaciteit}L` : "Onbekend";
      sizeMap.set(size, (sizeMap.get(size) || 0) + (row.Aantal || 0));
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
      completedCylinders: totalCyl,
      efficiencyRate: cylOrders > 0 ? 100 : 0,
      avgCylindersPerOrder: cylOrders > 0 ? Math.round((totalCyl / cylOrders) * 10) / 10 : 0,
      totalDryIceKg: Number(dryIceEff.total_kg) || 0,
      dryIceOrders: Number(dryIceEff.total_orders) || 0,
      topCustomers: customers,
      gasTypeDistribution: gasTypes,
      sizeDistribution,
    };
  };

  useEffect(() => {
    const load = async () => {
      setLoading(true);
    setLoadError(false);
      try {
        const digitalNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);
        const selectedYear = parseInt(selectedMonth.substring(0, 4));
        const ytdFrom = `${selectedYear}-01-01`;
        const [curAllRows, prevAllRows, ytdAllRows] = await Promise.all([
          fetchProductieRange(fromDate, toDate),
          fetchProductieRange(prevFromDate, prevToDate),
          trendMode !== "ytd" ? fetchProductieRange(ytdFrom, toDate) : Promise.resolve(null as any[] | null),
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

        const [emmen, tilburg, prevEmmen, prevTilburg, ytdEmmen, ytdTilburg] = await Promise.all([
          fetchLocationData("sol_emmen", "SOL Emmen", fromDate, toDate, digitalNames, curAllRows),
          fetchLocationData("sol_tilburg", "SOL Tilburg", fromDate, toDate, digitalNames, curAllRows),
          fetchLocationData("sol_emmen", "SOL Emmen", prevFromDate, prevToDate, digitalNames, prevAllRows),
          fetchLocationData("sol_tilburg", "SOL Tilburg", prevFromDate, prevToDate, digitalNames, prevAllRows),
          trendMode !== "ytd" ? fetchLocationData("sol_emmen", "SOL Emmen", ytdFrom, toDate, digitalNames, ytdAllRows ?? undefined) : Promise.resolve(null as unknown as LocationKPI),
          trendMode !== "ytd" ? fetchLocationData("sol_tilburg", "SOL Tilburg", ytdFrom, toDate, digitalNames, ytdAllRows ?? undefined) : Promise.resolve(null as unknown as LocationKPI),
        ]);
        setEmmenData(emmen);
        setTilburgData(tilburg);
        setPrevEmmenData(prevEmmen);
        setPrevTilburgData(prevTilburg);
        setYtdEmmenData(trendMode !== "ytd" ? ytdEmmen : emmen);
        setYtdTilburgData(trendMode !== "ytd" ? ytdTilburg : tilburg);
      } catch (err) {
        console.error("Error loading monthly report:", err);
      setLoadError(true);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [fromDate, toDate, prevFromDate, prevToDate, hideDigital, hideExternal, italyConfig, pressureFilter]);

  const totalData = useMemo((): LocationKPI | null => {
    if (!emmenData || !tilburgData) return null;
    const customerMap = new Map<string, { cylinders: number; dryIceKg: number }>();
    [...emmenData.topCustomers, ...tilburgData.topCustomers].forEach((c) => {
      const existing = customerMap.get(c.name) || { cylinders: 0, dryIceKg: 0 };
      customerMap.set(c.name, {
        cylinders: existing.cylinders + c.cylinders,
        dryIceKg: existing.dryIceKg + c.dryIceKg,
      });
    });
    const mergedCustomers = Array.from(customerMap.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.cylinders - a.cylinders);

    // Merge gas type distribution
    const gasMap = new Map<string, { color: string; count: number }>();
    [...emmenData.gasTypeDistribution, ...tilburgData.gasTypeDistribution].forEach((g) => {
      const existing = gasMap.get(g.name) || { color: g.color, count: 0 };
      gasMap.set(g.name, { color: existing.color, count: existing.count + g.count });
    });
    const mergedGas = Array.from(gasMap.entries())
      .map(([name, d]) => ({ name, ...d }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // Merge size distribution
    const sizeMap = new Map<string, number>();
    [...emmenData.sizeDistribution, ...tilburgData.sizeDistribution].forEach((s) => {
      sizeMap.set(s.size, (sizeMap.get(s.size) || 0) + s.count);
    });
    const mergedSizes = Array.from(sizeMap.entries())
      .map(([size, count]) => ({ size, count }))
      .sort((a, b) => b.count - a.count);

    const totalCyl = emmenData.totalCylinders + tilburgData.totalCylinders;
    const totalOrders = emmenData.cylinderOrders + tilburgData.cylinderOrders;

    return {
      location: "all",
      label: "Totaal",
      totalCylinders: totalCyl,
      cylinderOrders: totalOrders,
      completedCylinders: emmenData.completedCylinders + tilburgData.completedCylinders,
      efficiencyRate: Math.round(
        ((emmenData.completedCylinders + tilburgData.completedCylinders) /
          Math.max(totalCyl, 1)) * 100
      ),
      avgCylindersPerOrder: totalOrders > 0 ? Math.round((totalCyl / totalOrders) * 10) / 10 : 0,
      totalDryIceKg: emmenData.totalDryIceKg + tilburgData.totalDryIceKg,
      dryIceOrders: emmenData.dryIceOrders + tilburgData.dryIceOrders,
      topCustomers: mergedCustomers,
      gasTypeDistribution: mergedGas,
      sizeDistribution: mergedSizes,
    };
  }, [emmenData, tilburgData]);

  const prevTotalData = useMemo((): LocationKPI | null => {
    if (!prevEmmenData || !prevTilburgData) return null;
    const totalCyl = prevEmmenData.totalCylinders + prevTilburgData.totalCylinders;
    const totalOrders = prevEmmenData.cylinderOrders + prevTilburgData.cylinderOrders;
    return {
      location: "all",
      label: "Totaal",
      totalCylinders: totalCyl,
      cylinderOrders: totalOrders,
      completedCylinders: prevEmmenData.completedCylinders + prevTilburgData.completedCylinders,
      efficiencyRate: 0,
      avgCylindersPerOrder: totalOrders > 0 ? Math.round((totalCyl / totalOrders) * 10) / 10 : 0,
      totalDryIceKg: prevEmmenData.totalDryIceKg + prevTilburgData.totalDryIceKg,
      dryIceOrders: prevEmmenData.dryIceOrders + prevTilburgData.dryIceOrders,
      topCustomers: [],
      gasTypeDistribution: [],
      sizeDistribution: [],
    };
  }, [prevEmmenData, prevTilburgData]);

  const calcTrend = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return Math.round(((current - previous) / previous) * 100);
  };

  const TrendBadge = ({ current, previous, label }: { current: number; previous: number; label?: string }) => {
    const trend = calcTrend(current, previous);
    if (previous === 0) return <span className="text-xs text-muted-foreground" title="Geen volume in de vergelijkingsperiode">Geen basis</span>;
    const tooltipText = `${label ? label + ": " : ""}${formatNumber(previous, 0)} → ${formatNumber(current, 0)}`;
    const badge = trend === 0
      ? <span className="inline-flex items-center gap-0.5 text-[11px] text-muted-foreground cursor-help"><Minus className="h-3 w-3" />0%</span>
      : trend > 0
        ? <span className="inline-flex items-center gap-0.5 text-[11px] text-success cursor-help"><TrendingUp className="h-3 w-3" />+{trend}%</span>
        : <span className="inline-flex items-center gap-0.5 text-[11px] text-destructive cursor-help"><TrendingDown className="h-3 w-3" />{trend}%</span>;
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

  const SIZE_LABELS: Record<string, string> = {
    small: "Klein",
    medium: "Medium",
    large: "Groot",
    bundle: "Bundel",
  };

  const buildExportRows = () => {
    if (!emmenData || !tilburgData || !totalData) return [];
    const locations = [
      { ...emmenData, prev: prevEmmenData },
      { ...tilburgData, prev: prevTilburgData },
      { ...totalData, prev: prevTotalData },
    ];
    return locations.map((loc) => {
      const row: Record<string, any> = { locatie: loc.label };
      if (toggles.cylinders) {
        row.cilinder_orders = loc.cylinderOrders;
        row.totaal_cilinders = loc.totalCylinders;
        row.trend_cilinders = loc.prev ? reportChange(loc.totalCylinders, loc.prev.totalCylinders) : "–";
      }
      if (toggles.efficiency) {
        row.efficientie = totalData.totalCylinders > 0 ? `${formatNumber(loc.totalCylinders / totalData.totalCylinders * 100, 1)}%` : "—";
      }
      if (toggles.avgPerOrder) {
        row.gem_per_order = loc.avgCylindersPerOrder;
      }
      if (toggles.gasTypes) {
        loc.gasTypeDistribution.slice(0, 3).forEach((g, i) => {
          row[`gassoort_${i + 1}`] = g.name;
          row[`gassoort_${i + 1}_cilinders`] = g.count;
        });
      }
      if (toggles.sizeDistribution) {
        loc.sizeDistribution.forEach((s) => {
          row[`grootte_${s.size}`] = s.count;
        });
      }
      if (toggles.dryIce) {
        row.droogijs_orders = loc.dryIceOrders;
        row.droogijs_kg = loc.totalDryIceKg;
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
    ];
    if (toggles.cylinders) {
      cols.push({ header: "Productieregels", key: "cilinder_orders", width: 12 });
      cols.push({ header: "Totaal Cil.", key: "totaal_cilinders", width: 12 });
      cols.push({ header: trendMode === "ytd" ? "Trend YTD (%)" : trendMode === "prev_year" ? "Trend (jr)" : "Trend (mnd)", key: "trend_cilinders", width: 10 });
    }
    if (toggles.efficiency) {
      cols.push({ header: "Aandeel totaal", key: "efficientie", width: 12 });
    }
    if (toggles.avgPerOrder) {
      cols.push({ header: "Gem./regel", key: "gem_per_order", width: 12 });
    }
    if (toggles.gasTypes) {
      for (let i = 1; i <= 3; i++) {
        cols.push({ header: `Gas ${i}`, key: `gassoort_${i}`, width: 16 });
        cols.push({ header: `#${i} Cil.`, key: `gassoort_${i}_cilinders`, width: 8 });
      }
    }
    if (toggles.dryIce) {
      cols.push({ header: "Droogijs Orders", key: "droogijs_orders", width: 14 });
      cols.push({ header: "Droogijs (kg)", key: "droogijs_kg", width: 12 });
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
    title: `Maandrapport ${format(monthDate, "MMMM yyyy", { locale: nl })}`,
    subtitle: `${fromDate} t/m ${toDate} | vergelijking ${prevFromDate} t/m ${prevToDate}${hideDigital ? " | zonder digitaal" : ""}${hideExternal ? " | zonder extern" : ""}`,
    columns: buildExportColumns(),
    rows: buildExportRows(),
    dateRange: { from: new Date(fromDate + "T00:00:00"), to: new Date(toDate + "T00:00:00") },
  };

  const handleExportPDF = async () => {
    if (!emmenData || !tilburgData || !totalData) {
      toast.error("Nog geen data beschikbaar voor export");
      return;
    }
    setExporting(true);
    try {
      const { generateMonthlyReportPDF } = await import("@/lib/pdf/productionReportPdf");
      await generateMonthlyReportPDF({
        selectedMonth,
        trendMode,
        fromDate,
        toDate,
        prevFromDate,
        prevToDate,
        toggles,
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
    totalCylinders,
  }: {
    data: LocationKPI;
    prevData: LocationKPI | null;
    color: string;
    totalCylinders?: number;
  }) => {
    const totalGas = data.totalCylinders;
    const shareBase = totalCylinders ?? data.totalCylinders;
    const sharePercent = shareBase > 0 ? Math.round(data.totalCylinders / shareBase * 100) : null;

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
              <div className="rounded-lg border bg-slate-50/85 p-2.5 dark:bg-muted/30">
                <div className="text-lg font-bold">{formatNumber(data.totalCylinders, 0)}</div>
                <div className="text-[11px] text-muted-foreground">Gevuld</div>
                {prevData && <TrendBadge current={data.totalCylinders} previous={prevData.totalCylinders} />}
              </div>
              <div className="rounded-lg border bg-slate-50/85 p-2.5 dark:bg-muted/30">
                <div className="text-lg font-bold">{formatNumber(data.cylinderOrders, 0)}</div>
                <div className="text-[11px] text-muted-foreground">Productieregels</div>
                {prevData && <TrendBadge current={data.cylinderOrders} previous={prevData.cylinderOrders} />}
              </div>
            </div>
          </div>
        )}

        {/* Locatie-aandeel / Voltooiingsgraad */}
        {toggles.efficiency && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <Gauge className="h-3 w-3" />
              Aandeel van totaal
            </div>
            <div className="rounded-lg border bg-slate-50/85 p-2.5 space-y-1.5 dark:bg-muted/30">
              <div className="flex items-center justify-between">
                <span className="text-lg font-bold">
                  {sharePercent !== null ? `${sharePercent}%` : "—"}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {sharePercent !== null
                    ? `${formatNumber(data.totalCylinders, 0)} / ${formatNumber(shareBase, 0)}`
                    : `${formatNumber(data.completedCylinders, 0)} / ${formatNumber(data.totalCylinders, 0)}`}
                </span>
              </div>
              <Progress value={sharePercent ?? 0} className="h-2" />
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
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <BarChart3 className="h-3 w-3" />
              Top gassoorten
            </div>
            <div className="space-y-1.5">
              {data.gasTypeDistribution.length > 0 ? data.gasTypeDistribution.slice(0, 5).map((g) => {
                const pct = totalGas > 0 ? Math.round((g.count / totalGas) * 100) : 0;
                return (
                  <div key={g.name} className="space-y-0.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 truncate">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: g.color }}
                        />
                        <span className="truncate">{g.name}</span>
                      </span>
                      <span className="font-mono font-medium shrink-0 ml-2">
                        {formatNumber(g.count, 0)} ({pct}%)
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
              }) : (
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
              {data.sizeDistribution.length > 0 ? data.sizeDistribution.map((s) => (
                <Badge key={s.size} variant="secondary" className="text-[11px] font-normal">
                  {SIZE_LABELS[s.size] || s.size}: {formatNumber(s.count, 0)}
                </Badge>
              )) : (
                <p className="text-xs text-muted-foreground italic px-2">Geen data</p>
              )}
            </div>
          </div>
        )}

        {/* Dry Ice KPIs */}
        {toggles.dryIce && (data.location === "sol_emmen" || data.location === "all") && (
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              <Snowflake className="h-3 w-3" />
              Droogijs
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="bg-muted/30 rounded-lg p-2.5">
                <div className="text-lg font-bold">{formatNumber(data.totalDryIceKg, 0)} <span className="text-xs font-normal">kg</span></div>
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
            <div className="space-y-1">
              {(() => {
                const extFiltered = data.topCustomers.filter((c) => classifyReportCustomer(c.name) === "extern");
                const visible = externalCustomersOnly && extFiltered.length > 0 ? extFiltered.slice(0, 5) : data.topCustomers.slice(0, 5);
                if (visible.length === 0) {
                  return <p className="text-xs text-muted-foreground italic px-2">Geen data</p>;
                }
                return visible.map((c, i) => {
                  const kind = classifyReportCustomer(c.name);
                  const isNew = prevData && prevData.topCustomers.length > 0 ? !prevData.topCustomers.some((p) => p.name === c.name) : false;
                  return (
                    <div key={c.name} className="flex items-center justify-between text-xs py-1 px-2 rounded hover:bg-muted/30">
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
                          <Badge variant="outline" className="text-[10px] h-4 px-1 border-success/50 text-success bg-success/10 font-normal shrink-0">
                            Nieuw
                          </Badge>
                        )}
                      </span>
                      <span className="font-mono font-medium tabular-nums shrink-0 ml-2">{formatNumber(c.cylinders, 0)}</span>
                    </div>
                  );
                });
              })()}
            </div>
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
        <div className={cnReport("flex flex-col sm:flex-row sm:items-center justify-between gap-3", inHeader && "hidden")}>
          <div>
            <CardTitle className="text-lg">Maandrapport</CardTitle>
            <p className="text-sm text-muted-foreground mt-1">
              {trendMode === "ytd"
                ? `Jan – ${format(monthDate, "MMMM yyyy", { locale: nl })} versus dezelfde periode vorig jaar`
                : `Overzicht van KPI's per locatie — vergelijking t.o.v. ${trendMode === "prev_year" ? "dezelfde maand vorig jaar" : "vorige maand"}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ReportSlot name="controls">
            <Select value={selectedMonth} onValueChange={setSelectedMonth}>
              <SelectTrigger className="w-[180px] h-9 text-sm" aria-label="Maand">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={trendMode} onValueChange={(v) => setTrendMode(v as "prev_month" | "prev_year" | "ytd")}>
              <SelectTrigger className="w-[190px] h-9 text-sm" aria-label="Vergelijking">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="prev_month">t.o.v. vorige maand</SelectItem>
                <SelectItem value="prev_year">t.o.v. vorig jaar</SelectItem>
                <SelectItem value="ytd">Jaar t/m deze maand</SelectItem>
              </SelectContent>
            </Select>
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
            <ReportExcelButton filename={`maandrapport-${selectedMonth}.xlsx`} getData={() => exportData} disabled={exporting || !emmenData} />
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

        <ReportSlot name="period"><p className={inHeader ? undefined : "text-sm text-muted-foreground mt-3"}>{nlDate(fromDate)} t/m {nlDate(toDate)} · vergelijking: {nlDate(prevFromDate)} t/m {nlDate(prevToDate)}. {monthDate.getMonth() === new Date().getMonth() && monthDate.getFullYear() === new Date().getFullYear() ? "Lopende maand: registratie is nog onvolledig." : ""}</p></ReportSlot>
        {/* Section toggles */}
        {showSettings && (
          <div className="mt-4 p-3 bg-muted/30 rounded-lg border">
            <p className="text-xs font-medium text-muted-foreground mb-2.5 uppercase tracking-wider">Toon/verberg secties</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-4 gap-y-2">
              {TOGGLE_CONFIG.map(({ key, label, icon }) => (
                <div key={key} className="flex items-center gap-2">
                  <Switch
                    id={`toggle-${key}`}
                    checked={toggles[key]}
                    onCheckedChange={(checked) =>
                      setToggles((prev) => ({ ...prev, [key]: checked }))
                    }
                    className="scale-[0.85]"
                  />
                  <Label htmlFor={`toggle-${key}`} className="text-xs flex items-center gap-1 cursor-pointer">
                    {icon}
                    {label}
                  </Label>
                </div>
              ))}
            </div>
          </div>
        )}
      </CardHeader>
      <CardContent>
        {emmenData && tilburgData && totalData ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="min-w-0">
                <LocationColumn data={emmenData} prevData={prevEmmenData} color="text-sol-blue dark:text-sol-sky" totalCylinders={totalData?.totalCylinders} />
              </div>
              <div className="min-w-0">
                <LocationColumn data={tilburgData} prevData={prevTilburgData} color="text-sol-sky" totalCylinders={totalData?.totalCylinders} />
              </div>
              <div className="min-w-0">
                <LocationColumn data={totalData} prevData={prevTotalData} color="text-sol-teal" />
              </div>
            </div>

            {/* Doelstelling voortgang: maand + YTD */}
            {(() => {
              const year = parseInt(selectedMonth.substring(0, 4));
              const monthIndex = parseInt(selectedMonth.substring(5, 7));
              const t = getTargetsForYear(year);
              if (!t || (t.emmen === 0 && t.tilburg === 0)) return null;

                const isYtdMode = trendMode === "ytd";

                // Monthly targets (1/12)
                const mE = Math.round((t.emmen || 0) / 12);
                const mT = Math.round((t.tilburg || 0) / 12);
                const mTot = mE + mT;

                // YTD targets (monthIndex/12)
                const ytdTargE = Math.round((t.emmen || 0) * monthIndex / 12);
                const ytdTargT = Math.round((t.tilburg || 0) * monthIndex / 12);
                const ytdTargTot = ytdTargE + ytdTargT;

                // YTD actuals
                const ytdE = ytdEmmenData?.totalCylinders ?? 0;
                const ytdT = ytdTilburgData?.totalCylinders ?? 0;
                const ytdTot = ytdE + ytdT;

                const ProgressBar = ({ label, colorBar, colorText, current, target }: { label: string; colorBar: string; colorText: string; current: number; target: number }) => {
                  if (target === 0) return null;
                  const progress = targetProgress(current, target);
                    const pct = Math.round(progress?.percentage ?? 0);
                  return (
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className={`font-medium ${colorText}`}>{label}</span>
                        <span className="text-muted-foreground font-mono">
                          {formatNumber(current, 0)} / {formatNumber(target, 0)}
                          <span className={`ml-2 font-semibold ${pct >= 100 ? "text-success" : pct >= 80 ? "text-foreground" : "text-destructive"}`}>{pct}%</span>
                        </span>
                      </div>
                      <div className="w-full bg-muted/50 rounded-full h-1.5">
                        <div className={`h-1.5 rounded-full transition-all ${colorBar}`} style={{ width: `${progress?.barPercentage ?? 0}%` }} />
                      </div>
                    </div>
                  );
                };

                return (
                  <div className="mt-4 pt-4 border-t">
                    {/* Monthly bars — only when not in YTD mode */}
                    {!isYtdMode && mTot > 0 && (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-3">
                          <Target className="h-3 w-3" />
                          Maand doelstelling (1/12 van jaar {year})
                        </div>
                        <div className="space-y-2.5 mb-4">
                          <ProgressBar label="SOL Emmen" colorBar="bg-report-emmen" colorText="text-report-emmen" current={emmenData.totalCylinders} target={mE} />
                          <ProgressBar label="SOL Tilburg" colorBar="bg-report-tilburg" colorText="text-report-tilburg" current={tilburgData.totalCylinders} target={mT} />
                          <ProgressBar label="Totaal" colorBar="bg-primary" colorText="text-primary" current={totalData.totalCylinders} target={mTot} />
                        </div>
                      </>
                    )}

                    {/* YTD bars — always shown */}
                    {ytdTargTot > 0 && (
                      <>
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider mb-3">
                          <Target className="h-3 w-3" />
                          {isYtdMode
                            ? `YTD doelstelling (${monthIndex}/12 van jaar ${year})`
                            : `YTD voortgang t/m ${format(monthDate, "MMMM", { locale: nl })} (${monthIndex}/12 van jaar)`}
                        </div>
                        <div className="space-y-2.5">
                          <ProgressBar label="SOL Emmen" colorBar={isYtdMode ? "bg-report-emmen" : "bg-report-emmen/60"} colorText="text-report-emmen" current={ytdE} target={ytdTargE} />
                          <ProgressBar label="SOL Tilburg" colorBar={isYtdMode ? "bg-report-tilburg" : "bg-report-tilburg/60"} colorText="text-report-tilburg" current={ytdT} target={ytdTargT} />
                          <ProgressBar label="Totaal" colorBar={isYtdMode ? "bg-primary" : "bg-primary/60"} colorText="text-primary" current={ytdTot} target={ytdTargTot} />
                        </div>
                      </>
                    )}
                  </div>
                );
            })()}
          </>
        ) : (
          <p className="text-center text-muted-foreground py-12">Geen data beschikbaar</p>
        )}
      </CardContent>
    </Card>
  );
}
