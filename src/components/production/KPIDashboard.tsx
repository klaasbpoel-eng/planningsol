import { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Activity,
  TrendingUp,
  TrendingDown,
  ChevronDown,
  ChevronUp,
  BarChart3,
  Minus,
  AlertTriangle,
  Cylinder,
  Users,
  CalendarClock,
  Gauge,
  MapPin,
  Target,
} from "lucide-react";
import { cn, formatNumber, normalizeDatum } from "@/lib/utils";
import { FadeIn } from "@/components/ui/fade-in";
import {
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import { analyzeAnomalies } from "@/hooks/useAnomalyDetection";
import { AnomalyAlertBadge, AnomalyAlertsPanel } from "./AnomalyAlertBadge";
import { ReportKpiTile } from "./ReportHeader";
import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useYearlyTargetsSetting } from "@/hooks/useYearlyTargetsSetting";
import { normalizeKlant } from "@/lib/customerNormalize";
import { mapProductionLocation, matchesPressureFilter, type PressureFilter } from "@/lib/productionMetrics";
import { fetchCachedProductieDailyAgg, fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

type DateRange = {
  from: Date;
  to: Date;
};

interface KPIDashboardProps {
  location: ProductionLocation;
  refreshKey?: number;
  dateRange?: DateRange;
  // kept for API compatibility with parent
  hideDigital?: boolean;
  onHideDigitalChange?: (value: boolean) => void;
  hideExternal?: boolean;
  onHideExternalChange?: (value: boolean) => void;
  pressureFilter?: PressureFilter;
  onNavigateToReports?: () => void;
  defaultOpen?: boolean;
  /** Compacte rij kerncijfers binnen een rapport, zonder eigen kaart of inklapknop. */
  embedded?: boolean;
  /** Toon uitsluitend de anomalie-waarschuwing (slaat zware periode-queries over wanneer het ouder-rapport de KPI's al berekent). */
  anomaliesOnly?: boolean;
  /** Tegels van het rapport zelf die vóór de tegels van dit onderdeel in dezelfde rij komen. */
  leadingTiles?: React.ReactNode;
}

interface ProductieRow {
  id?: string;
  Jaar?: number;
  Datum: string;
  Locatie: string;
  Product: string;
  Aantal: number;
  Klant: string;
  Druk?: number | string | null;
  order_count?: number;
}

interface ProductieStats {
  total_cylinders: number;
  total_records: number;
  emmen_cylinders: number;
  tilburg_cylinders: number;
  unique_customers: number;
  unique_products: number;
}

interface SparklineData {
  week: string;
  value: number;
  startDate: string;
  endDate: string;
}

const NL_MONTHS_SHORT = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

function formatShortNlDate(isoDate: string): string {
  const [, m, d] = isoDate.split("-").map(Number);
  if (!m || !d) return isoDate;
  return `${d} ${NL_MONTHS_SHORT[m - 1] ?? ""}`;
}

function includesWinterHoliday(startIso: string, endIso: string): boolean {
  const d = new Date(`${startIso}T12:00:00`);
  const end = new Date(`${endIso}T12:00:00`);
  while (d.getTime() <= end.getTime()) {
    const md = `${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (md === "12-25" || md === "12-26" || md === "01-01") return true;
    d.setDate(d.getDate() + 1);
  }
  return false;
}

// ─── helpers ────────────────────────────────────────────────────────────────

// (Removed mapDatum in favor of normalizeDatum from utils)
const toLocalDateString = (date: Date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

function calculateStats(
  rows: ProductieRow[],
  fromDate?: string,
  toDate?: string,
  locationParam?: string | null
): ProductieStats {
  let filtered = rows;

  if (fromDate || toDate) {
    filtered = filtered.filter((row) => {
      const date = normalizeDatum(row.Datum);
      if (fromDate && date < fromDate) return false;
      if (toDate && date > toDate) return false;
      return true;
    });
  }

  if (locationParam) {
    filtered = filtered.filter((row) => mapProductionLocation(row.Locatie) === locationParam);
  }

  const emmenRows = filtered.filter((r) => mapProductionLocation(r.Locatie) === "sol_emmen");
  const tilburgRows = filtered.filter((r) => mapProductionLocation(r.Locatie) === "sol_tilburg");

  return {
    total_cylinders: filtered.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0),
    total_records: filtered.reduce((sum, r) => sum + (Number(r.order_count) || 1), 0),
    emmen_cylinders: emmenRows.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0),
    tilburg_cylinders: tilburgRows.reduce((sum, r) => sum + (Number(r.Aantal) || 0), 0),
    unique_customers: new Set(filtered.map((r) => normalizeKlant(r.Klant)).filter((k) => k !== "onbekend")).size,
    unique_products: new Set(filtered.map((r) => r.Product).filter(Boolean)).size,
  };
}

function computeWeeklySparkline(
  rows: ProductieRow[],
  endDate: Date,
  locationParam?: string | null
): SparklineData[] {
  return Array.from({ length: 8 }, (_, i) => {
    const daysBack = (7 - i) * 7;
    const weekEnd = new Date(endDate);
    weekEnd.setDate(endDate.getDate() - daysBack);
    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekEnd.getDate() - 6);

    const startStr = toLocalDateString(weekStart);
    const endStr = toLocalDateString(weekEnd);

    let weekRows = rows.filter((r) => {
      const date = normalizeDatum(r.Datum);
      return date >= startStr && date <= endStr;
    });

    if (locationParam) {
      weekRows = weekRows.filter((r) => mapProductionLocation(r.Locatie) === locationParam);
    }

    return {
      week: `W${i + 1}`,
      value: weekRows.reduce((sum, r) => sum + (r.Aantal || 0), 0),
      startDate: startStr,
      endDate: endStr,
    };
  });
}

// ─── component ──────────────────────────────────────────────────────────────

export function KPIDashboard({
  location,
  refreshKey = 0,
  dateRange,
  hideDigital = false,
  hideExternal = false,
  pressureFilter = "all",
  onNavigateToReports,
  defaultOpen = true,
  embedded = false,
  anomaliesOnly = false,
  leadingTiles,
}: KPIDashboardProps) {
  const { config: italyConfig } = useItalyProductsSetting();
  const { getTargetsForYear } = useYearlyTargetsSetting();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [currentStats, setCurrentStats] = useState<ProductieStats | null>(null);
  const [previousStats, setPreviousStats] = useState<ProductieStats | null>(null);
  const [weeklyData, setWeeklyData] = useState<SparklineData[]>([]);
  const [historicalWeeklyData, setHistoricalWeeklyData] = useState<number[]>([]);
  const [newCustomersYtd, setNewCustomersYtd] = useState(0);
  const [pacePrevAtSameDay, setPacePrevAtSameDay] = useState<number>(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setIsOpen(defaultOpen);
  }, [defaultOpen]);

  const currentYear = new Date().getFullYear();
  const isCustomPeriod = !!dateRange;

  const fetchPeriodAgg = useCallback(async (fromStr: string, toStr: string): Promise<ProductieRow[]> => {
    try {
      return (await fetchCachedProductiePeriodAgg(fromStr, toStr, { refreshKey })) as ProductieRow[];
    } catch {
      return [];
    }
  }, [refreshKey]);

  const fetchRecentSparklineRows = useCallback(async (endDate: Date): Promise<ProductieRow[]> => {
    try {
      const start = new Date(endDate);
      start.setDate(endDate.getDate() - 56);
      const startStr = toLocalDateString(start);
      const endStr = toLocalDateString(endDate);
      return (await fetchCachedProductieDailyAgg(startStr, endStr, { refreshKey })) as ProductieRow[];
    } catch {
      return [];
    }
  }, [refreshKey]);

  const fetchKPIData = useCallback(async () => {
    setLoading(true);
    try {
      const locationParam = location === "all" ? null : location;

      setNewCustomersYtd(0);

      const excludedNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);
      const filterDigital = (rows: ProductieRow[]) =>
        rows.filter(
          (r) =>
            !isProductionProductExcluded(r.Product, excludedNames, hideExternal, italyConfig) &&
            matchesPressureFilter(r, pressureFilter),
        );

      if (anomaliesOnly) {
        const sparklineEnd = dateRange
          ? new Date(Math.min(dateRange.to.getTime(), Date.now()))
          : new Date();
        const rawRecentRows = await fetchRecentSparklineRows(sparklineEnd);
        const recentRows = filterDigital(rawRecentRows);
        const sparkline = computeWeeklySparkline(recentRows, sparklineEnd, locationParam);
        setWeeklyData(sparkline);
        setHistoricalWeeklyData(sparkline.slice(0, -1).map((w) => w.value));
        return;
      }

      if (dateRange) {
        const fromStr = toLocalDateString(dateRange.from);
        const toStr = toLocalDateString(dateRange.to);

        const prevFrom = new Date(dateRange.from);
        prevFrom.setFullYear(prevFrom.getFullYear() - 1);
        const prevTo = new Date(dateRange.to);
        prevTo.setFullYear(prevTo.getFullYear() - 1);
        const prevFromStr = toLocalDateString(prevFrom);
        const prevToStr = toLocalDateString(prevTo);

        const sparklineEnd = new Date(Math.min(dateRange.to.getTime(), Date.now()));

        const [rawCurrentRows, rawPrevRows, rawRecentRows] = await Promise.all([
          fetchPeriodAgg(fromStr, toStr),
          fetchPeriodAgg(prevFromStr, prevToStr),
          fetchRecentSparklineRows(sparklineEnd),
        ]);

        const allCurrentRows = filterDigital(rawCurrentRows);
        const prevRows = filterDigital(rawPrevRows);
        const recentRows = filterDigital(rawRecentRows);

        setCurrentStats(calculateStats(allCurrentRows, undefined, undefined, locationParam));
        setPreviousStats(calculateStats(prevRows, undefined, undefined, locationParam));

        const isYtdLike = dateRange.from.getMonth() === 0 && dateRange.from.getDate() === 1;
        if (isYtdLike) {
          setPacePrevAtSameDay(calculateStats(prevRows, undefined, undefined, locationParam).total_cylinders);
        } else {
          setPacePrevAtSameDay(0);
        }

        const currKlanten = new Set<string>(allCurrentRows.map(r => normalizeKlant(r.Klant)).filter((k) => k !== "onbekend"));
        const prevKlanten = new Set<string>(prevRows.map(r => normalizeKlant(r.Klant)).filter((k) => k !== "onbekend"));
        setNewCustomersYtd([...currKlanten].filter((c) => !prevKlanten.has(c)).length);

        const sparkline = computeWeeklySparkline(recentRows, sparklineEnd, locationParam);
        setWeeklyData(sparkline);
        setHistoricalWeeklyData(sparkline.slice(0, -1).map((w) => w.value));
      } else {
        const [rawCurrentRows, rawPreviousRows, rawRecentRows] = await Promise.all([
          fetchPeriodAgg(`${currentYear}-01-01`, `${currentYear}-12-31`),
          fetchPeriodAgg(`${currentYear - 1}-01-01`, `${currentYear - 1}-12-31`),
          fetchRecentSparklineRows(new Date()),
        ]);
        const currentRows = filterDigital(rawCurrentRows);
        const previousRows = filterDigital(rawPreviousRows);
        const recentRows = filterDigital(rawRecentRows);

        setCurrentStats(calculateStats(currentRows, undefined, undefined, locationParam));
        setPreviousStats(calculateStats(previousRows, undefined, undefined, locationParam));
        setPacePrevAtSameDay(0);

        const currentCustomerSet = new Set(currentRows.map(r => normalizeKlant(r.Klant)).filter((k) => k !== "onbekend"));
        const prevCustomerSet = new Set(previousRows.map(r => normalizeKlant(r.Klant)).filter((k) => k !== "onbekend"));
        setNewCustomersYtd([...currentCustomerSet].filter(c => !prevCustomerSet.has(c)).length);

        const sparkline = computeWeeklySparkline(recentRows, new Date(), locationParam);
        setWeeklyData(sparkline);
        setHistoricalWeeklyData(sparkline.slice(0, -1).map((w) => w.value));
      }
    } catch (error) {
      console.error("[KPIDashboard] Error fetching KPI data:", error);
    } finally {
      setLoading(false);
    }
  }, [location, dateRange, currentYear, fetchPeriodAgg, fetchRecentSparklineRows, hideDigital, hideExternal, italyConfig, pressureFilter, anomaliesOnly]);

  useEffect(() => {
    fetchKPIData();
  }, [fetchKPIData, refreshKey]);

  // Returns null when there is no comparable baseline (previous = 0).
  // This avoids meaningless "+999%" / "-999%" displays.
  const calculateTrend = (current: number, previous: number): number | null => {
    if (previous === 0) return null;
    const pct = Math.round(((current - previous) / previous) * 100);
    return Math.max(-500, Math.min(500, pct));
  };

  const formatTrend = (value: number | null): string => {
    if (value === null) return "—";
    if (value >= 500) return "+500%+";
    if (value <= -500) return "−500%+";
    return `${value > 0 ? "+" : ""}${value}%`;
  };

  // Only color trends red/green when the change is meaningful (> 5% delta).
  // Tiny fluctuations stay neutral to reduce visual noise.
  const isMeaningful = (value: number | null) =>
    value !== null && Math.abs(value) >= 5;

  const volumeTrend = useMemo<number | null>(() => {
    if (!currentStats || !previousStats) return null;
    return calculateTrend(currentStats.total_cylinders, previousStats.total_cylinders);
  }, [currentStats, previousStats]);

  const recordsTrend = useMemo<number | null>(() => {
    if (!currentStats || !previousStats) return null;
    return calculateTrend(currentStats.total_records, previousStats.total_records);
  }, [currentStats, previousStats]);

  const avgPerRecord = useMemo(() => {
    if (!currentStats || currentStats.total_records === 0) return 0;
    return Math.round(currentStats.total_cylinders / currentStats.total_records);
  }, [currentStats]);

  // Count working days (Mon-Fri) between two dates inclusive.
  const workdaysBetween = (start: Date, end: Date): number => {
    let count = 0;
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (d.getTime() <= last.getTime()) {
      const day = d.getDay();
      if (day !== 0 && day !== 6) count++;
      d.setDate(d.getDate() + 1);
    }
    return count;
  };

  const avgPerWorkday = useMemo(() => {
    if (!currentStats || !dateRange) return { current: 0, previous: 0 };
    const today = new Date();
    const effectiveTo = dateRange.to.getTime() > today.getTime() ? today : dateRange.to;
    const wd = Math.max(1, workdaysBetween(dateRange.from, effectiveTo));
    const prevFrom = new Date(dateRange.from); prevFrom.setFullYear(prevFrom.getFullYear() - 1);
    const prevTo = new Date(effectiveTo); prevTo.setFullYear(prevTo.getFullYear() - 1);
    const wdPrev = Math.max(1, workdaysBetween(prevFrom, prevTo));
    return {
      current: Math.round((currentStats.total_cylinders || 0) / wd),
      previous: Math.round((previousStats?.total_cylinders || 0) / wdPrev),
    };
  }, [currentStats, previousStats, dateRange]);

  const workdayTrend = useMemo<number | null>(() => {
    if (!avgPerWorkday.previous) return null;
    return calculateTrend(avgPerWorkday.current, avgPerWorkday.previous);
  }, [avgPerWorkday]);

  const paceProgress = useMemo(() => {
    // Pace = where prior year stood on the same calendar day.
    if (!pacePrevAtSameDay || !currentStats) return null;
    const pct = Math.round((currentStats.total_cylinders / pacePrevAtSameDay) * 100);
    return { pct: Math.max(0, Math.min(200, pct)), pacePrev: pacePrevAtSameDay };
  }, [pacePrevAtSameDay, currentStats]);

  const getTrendIcon = (value: number | null) => {
    if (value === null || !isMeaningful(value)) return <Minus className="h-3 w-3" />;
    if (value > 0) return <TrendingUp className="h-3 w-3" />;
    return <TrendingDown className="h-3 w-3" />;
  };

  const getTrendColor = (value: number | null) => {
    if (value === null || !isMeaningful(value)) return "text-muted-foreground";
    if (value > 0) return "text-success";
    return "text-destructive";
  };

  const anomalies = useMemo(() => {
    const currentWeek = weeklyData.length > 0 ? weeklyData[weeklyData.length - 1] : undefined;
    const prevWeeks = weeklyData.slice(0, -1);
    const currentWeekValue = currentWeek?.value || 0;
    const analyzed = analyzeAnomalies(
      [{ label: "Laatste 7 dagen", current: currentWeekValue, historical: historicalWeeklyData }],
      { sensitivityThreshold: 1.8, minDataPoints: 3 }
    );
    const first = analyzed[0];
    if (!first || !currentWeek) return analyzed;

    const baselineMean =
      first.result.baselineMean !== undefined ? Math.round(first.result.baselineMean) : null;
    const locationLabel =
      location === "sol_emmen"
        ? "SOL Emmen"
        : location === "sol_tilburg"
          ? "SOL Tilburg"
          : "alle vestigingen";
    const rangeLabel = `${formatShortNlDate(currentWeek.startDate)} – ${formatShortNlDate(currentWeek.endDate)}`;
    const prevRangeLabel =
      prevWeeks.length >= 2
        ? `${formatShortNlDate(prevWeeks[0].startDate)} – ${formatShortNlDate(prevWeeks[prevWeeks.length - 1].endDate)}`
        : null;
    const holidayNote = includesWinterHoliday(currentWeek.startDate, currentWeek.endDate)
      ? " · let op: bevat feestdag"
      : "";

    const detail =
      baselineMean !== null
        ? `${formatNumber(currentWeekValue, 0)} cilinders vs. gem. ${formatNumber(baselineMean, 0)} per 7 dagen${prevRangeLabel ? ` (${prevRangeLabel})` : ""} · ${locationLabel}${holidayNote}`
        : undefined;

    return [
      {
        label: `Laatste 7 dagen (${rangeLabel})`,
        detail,
        result: first.result,
      },
    ];
  }, [weeklyData, historicalWeeklyData, location]);

  const activeAnomalies = anomalies.filter((a) => a.result.isAnomaly);
  const volumeAnomaly = anomalies[0]?.result;

  if (anomaliesOnly) {
    if (loading || activeAnomalies.length === 0) return null;
    return (
      <details className="rounded-lg border border-sol-coral/35 bg-sol-coral/[0.06] px-4 py-2.5 text-sm">
        <summary className="cursor-pointer font-medium text-foreground">
          {activeAnomalies.length} {activeAnomalies.length === 1 ? "afwijking" : "afwijkingen"} in de recente 7-daagse productie — details bekijken
        </summary>
        <AnomalyAlertsPanel anomalies={anomalies} className="mt-3" />
      </details>
    );
  }

  if (embedded) {
    const tone = (value: number | null) => (value === null || !isMeaningful(value) ? "neutral" : value > 0 ? "up" : "down");
    const tempoTone = !paceProgress ? "neutral" : paceProgress.pct >= 100 ? "up" : paceProgress.pct < 90 ? "down" : "neutral";
    return (
      <div className="space-y-3">
        <div className={cn("grid grid-cols-2 gap-3", leadingTiles ? "md:grid-cols-3 xl:grid-cols-5" : "md:grid-cols-3")}>
          {leadingTiles}
          {loading ? (
            [1, 2, 3].map((i) => <div key={i} className="h-24 rounded-md border bg-muted/40" />)
          ) : (
            <>
              <ReportKpiTile
                label="Gemiddeld per werkdag"
                value={formatNumber(avgPerWorkday.current, 0)}
                change={workdayTrend === null ? "Geen basis" : formatTrend(workdayTrend)}
                changeTone={tone(workdayTrend)}
                note={`cilinders · zelfde periode vorig jaar ${formatNumber(avgPerWorkday.previous, 0)}`}
              />
              <ReportKpiTile
                label="Klanten"
                value={formatNumber(currentStats?.unique_customers || 0, 0)}
                note={`gem. ${formatNumber(avgPerRecord, 0)} cilinders per productieregel${!isCustomPeriod && newCustomersYtd > 0 ? ` · ${newCustomersYtd} nieuw dit jaar` : ""}`}
              />
              <ReportKpiTile
                label="Tempo t.o.v. vorig jaar"
                value={paceProgress ? `${paceProgress.pct}%` : "—"}
                changeTone={tempoTone}
                change={paceProgress ? (paceProgress.pct >= 100 ? "Voor" : paceProgress.pct >= 90 ? "Op koers" : "Achter") : undefined}
                note={paceProgress
                  ? `${formatNumber(currentStats?.total_cylinders || 0, 0)} t.o.v. ${formatNumber(paceProgress.pacePrev, 0)} op dezelfde dag vorig jaar`
                  : "Alleen bij een periode vanaf 1 januari t/m vandaag"}
              />
            </>
          )}
        </div>
        {!loading && activeAnomalies.length > 0 && (
          <details className="rounded-md border border-warning/40 bg-warning/5 px-4 py-2 text-sm">
            <summary className="cursor-pointer font-medium">
              {activeAnomalies.length} {activeAnomalies.length === 1 ? "afwijking" : "afwijkingen"} in de weekproductie — details bekijken
            </summary>
            <AnomalyAlertsPanel anomalies={anomalies} className="mt-3" />
          </details>
        )}
      </div>
    );
  }

  if (loading) {
    return (
      <Card className="glass-card animate-pulse">
        <CardHeader className="pb-2">
          <div className="h-6 w-48 bg-muted rounded" />
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 bg-muted/50 rounded-lg" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <Card className="glass-card overflow-hidden">
        <CollapsibleTrigger asChild>
          <CardHeader className="py-3.5 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <CardTitle className="text-base sm:text-lg flex items-center gap-2 flex-wrap">
                <Activity className="h-5 w-5 text-primary" />
                KPI Dashboard
                <Badge variant="outline" className="ml-1 text-xs">
                  {isCustomPeriod && dateRange
                    ? `${dateRange.from.toLocaleDateString("nl-NL", { day: "numeric", month: "short" })} - ${dateRange.to.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric" })}`
                    : currentYear}
                </Badge>
                {activeAnomalies.length > 0 && (
                  <Badge
                    variant="outline"
                    className="ml-1 gap-1 bg-sol-coral/12 text-[#C94822] dark:text-sol-coral border-sol-coral/30 text-xs"
                  >
                    <AlertTriangle className="h-3 w-3" />
                    {activeAnomalies.length} {activeAnomalies.length === 1 ? "alert" : "alerts"}
                  </Badge>
                )}
              </CardTitle>
              <div className="flex items-center gap-3 ml-auto">
                {!isOpen && currentStats && (
                  <div className="hidden sm:flex items-center gap-4 text-xs text-muted-foreground tabular-nums">
                    <span>
                      Volume: <strong className="text-foreground">{formatNumber(currentStats.total_cylinders, 0)}</strong>
                    </span>
                    <span>
                      Gem./dag: <strong className="text-foreground">{formatNumber(avgPerWorkday.current, 0)}</strong>
                    </span>
                    <span>
                      Klanten: <strong className="text-foreground">{currentStats.unique_customers}</strong>
                    </span>
                    {paceProgress && (
                      <span>
                        Tempo: <strong className={paceProgress.pct >= 90 ? "text-primary" : "text-sol-coral"}>{paceProgress.pct}%</strong>
                      </span>
                    )}
                  </div>
                )}
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0" aria-label={isOpen ? "KPI Dashboard inklappen" : "KPI Dashboard uitklappen"}>
                  {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="pt-0">
            <FadeIn show={true}>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {/* Volume — SOL Deep Blue (#004B86) */}
                <div
                  className={cn(
                    "p-4 rounded-lg bg-card border border-border/80 border-t-[3px] border-t-sol-blue dark:border-t-sol-sky shadow-sm",
                    onNavigateToReports && "cursor-pointer hover:border-sol-blue/50 hover:shadow-md transition-all"
                  )}
                  onClick={onNavigateToReports}
                  title={onNavigateToReports ? "Bekijk rapportage" : undefined}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="p-1.5 rounded-md bg-sol-blue/10 dark:bg-sol-sky/15">
                        <BarChart3 className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {isCustomPeriod ? "Volume periode" : "Volume YTD"}
                      </span>
                    </div>
                    <div
                      className="flex flex-col items-end gap-0"
                      title={volumeTrend === null ? "Geen vergelijkbare basis in vorige periode" : undefined}
                    >
                      <div className={cn("flex items-center gap-1 text-xs font-semibold tabular-nums", getTrendColor(volumeTrend))}>
                        {getTrendIcon(volumeTrend)}
                        <span>{formatTrend(volumeTrend)}</span>
                      </div>
                      {!isCustomPeriod && (
                        <span className="text-xs text-muted-foreground">vs. {currentYear - 1}</span>
                      )}
                    </div>
                  </div>
                  <div className="text-3xl font-bold font-display tabular-nums text-sol-blue dark:text-foreground">
                    {formatNumber(currentStats?.total_cylinders || 0, 0)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">Gevulde cilinders</p>
                </div>

                {/* Gemiddeld per werkdag — SOL Sky Blue (#62B5E5) */}
                <div
                  className={cn(
                    "p-4 rounded-lg bg-card border border-border/80 border-t-[3px] border-t-sol-sky shadow-sm",
                    onNavigateToReports && "cursor-pointer hover:border-sol-sky/60 hover:shadow-md transition-all"
                  )}
                  onClick={onNavigateToReports}
                  title={onNavigateToReports ? "Bekijk rapportage" : undefined}
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="p-1.5 rounded-md bg-sol-sky/15">
                        <CalendarClock className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Gem. / werkdag</span>
                    </div>
                    <div
                      className="flex flex-col items-end gap-0"
                      title={workdayTrend === null ? "Geen vergelijkbare basis in vorige periode" : "vs. zelfde periode vorig jaar"}
                    >
                      <div className={cn("flex items-center gap-1 text-xs font-semibold tabular-nums", getTrendColor(workdayTrend))}>
                        {getTrendIcon(workdayTrend)}
                        <span>{formatTrend(workdayTrend)}</span>
                      </div>
                      <span className="text-xs text-muted-foreground">vs. {currentYear - 1}</span>
                    </div>
                  </div>
                  <div className="text-3xl font-bold font-display tabular-nums text-foreground">
                    {formatNumber(avgPerWorkday.current, 0)}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    cil./werkdag · vorig jaar {formatNumber(avgPerWorkday.previous, 0)}
                  </p>
                </div>

                {/* Klanten — SOL Deep Blue (#004B86) */}
                <div className="p-4 rounded-lg bg-card border border-border/80 border-t-[3px] border-t-sol-blue dark:border-t-sol-sky shadow-sm">
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="p-1.5 rounded-md bg-sol-blue/10 dark:bg-sol-sky/15">
                        <Users className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Klanten</span>
                    </div>
                  </div>
                  <div className="text-3xl font-bold font-display tabular-nums text-foreground">
                    {currentStats?.unique_customers || 0}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 tabular-nums">
                    Gem. {avgPerRecord} cil./regel
                  </p>
                  {!isCustomPeriod && newCustomersYtd > 0 && (
                    <p className="text-xs text-sol-blue dark:text-sol-sky mt-0.5 font-semibold">
                      +{newCustomersYtd} nieuw dit jaar
                    </p>
                  )}
                </div>

                {/* Pace vs vorig-jaar — SOL Coral (#F26B43) voor signaal / SOL Blue bij op koers */}
                <div
                  className={cn(
                    "p-4 rounded-lg bg-card border border-t-[3px] shadow-sm relative",
                    volumeAnomaly?.isAnomaly || (paceProgress && paceProgress.pct < 90)
                      ? "border-sol-coral/40 border-t-sol-coral"
                      : "border-border/80 border-t-sol-sky"
                  )}
                >
                  {volumeAnomaly?.isAnomaly && (
                    <div className="absolute top-2 right-2">
                      <AnomalyAlertBadge anomaly={volumeAnomaly} compact />
                    </div>
                  )}
                  <div className="flex items-center justify-between mb-2.5">
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "p-1.5 rounded-md",
                        paceProgress && paceProgress.pct < 90 ? "bg-sol-coral/10" : "bg-sol-sky/15"
                      )}>
                        <Gauge className={cn(
                          "h-4 w-4",
                          paceProgress && paceProgress.pct < 90 ? "text-sol-coral" : "text-sol-blue dark:text-sol-sky"
                        )} />
                      </span>
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Tempo t.o.v. vorig jaar
                      </span>
                    </div>
                  </div>
                  {paceProgress ? (
                    <>
                      <div className={cn(
                        "text-3xl font-bold font-display tabular-nums",
                        paceProgress.pct >= 100
                          ? "text-sol-blue dark:text-sol-sky"
                          : paceProgress.pct >= 90
                            ? "text-foreground"
                            : "text-sol-coral",
                      )}>
                        {paceProgress.pct}%
                      </div>
                      <div className="w-full bg-muted rounded-full h-1.5 mt-2 overflow-hidden">
                        <div
                          className={cn(
                            "h-1.5 rounded-full transition-all",
                            paceProgress.pct >= 100
                              ? "bg-sol-blue dark:bg-sol-sky"
                              : paceProgress.pct >= 90
                                ? "bg-sol-sky"
                                : "bg-sol-coral",
                          )}
                          style={{ width: `${Math.min(100, paceProgress.pct)}%` }}
                        />
                      </div>
                      <p className="text-xs text-muted-foreground mt-1.5 tabular-nums">
                        {formatNumber(currentStats?.total_cylinders || 0, 0)} t.o.v. {formatNumber(paceProgress.pacePrev, 0)} vorig jaar
                      </p>
                    </>
                  ) : (
                    <>
                      <div className="text-3xl font-extrabold font-display text-muted-foreground">—</div>
                      <p className="text-xs text-muted-foreground mt-2">
                        Kies een YTD-periode voor tempovergelijking
                      </p>
                    </>
                  )}
                </div>
              </div>

              {/* Bottom stats row — SOL 3-kleuren palet */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 pt-4 border-t border-border/60">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sol-blue/10 dark:bg-sol-sky/15">
                    <MapPin className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  </div>
                  <div>
                    <p className="text-sm font-bold tabular-nums">
                      {formatNumber(currentStats?.emmen_cylinders || 0, 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">SOL Emmen</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sol-sky/15">
                    <MapPin className="h-4 w-4 text-sol-sky" />
                  </div>
                  <div>
                    <p className="text-sm font-bold tabular-nums">
                      {formatNumber(currentStats?.tilburg_cylinders || 0, 0)}
                    </p>
                    <p className="text-xs text-muted-foreground">SOL Tilburg</p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-sol-coral/10">
                    <Cylinder className="h-4 w-4 text-sol-coral" />
                  </div>
                  <div>
                    <p className="text-sm font-bold tabular-nums">{currentStats?.unique_products || 0}</p>
                    <p className="text-xs text-muted-foreground">Unieke producten</p>
                  </div>
                </div>
              </div>

              {/* Jaardoelstelling voortgang */}
              {!isCustomPeriod && (() => {
                const t = getTargetsForYear(currentYear);
                if (!t || (t.emmen === 0 && t.tilburg === 0)) return null;
                const totalTarget = (t.emmen || 0) + (t.tilburg || 0);
                const rows = [
                  { label: "SOL Emmen", color: "bg-sol-blue", colorText: "text-sol-blue dark:text-sol-sky", current: currentStats?.emmen_cylinders || 0, target: t.emmen || 0 },
                  { label: "SOL Tilburg", color: "bg-sol-sky", colorText: "text-sol-sky", current: currentStats?.tilburg_cylinders || 0, target: t.tilburg || 0 },
                  { label: "Totaal", color: "bg-sol-teal", colorText: "text-sol-teal", current: currentStats?.total_cylinders || 0, target: totalTarget },
                ].filter(r => r.target > 0);
                return (
                  <div className="mt-4 pt-4 border-t border-border/50">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                      <Target className="h-3 w-3" />
                      Jaardoelstelling {currentYear} — YTD voortgang
                    </div>
                    <div className="space-y-2.5">
                      {rows.map(({ label, color, colorText, current, target }) => {
                        const pct = Math.min(100, Math.round((current / target) * 100));
                        return (
                          <div key={label}>
                            <div className="flex justify-between text-xs mb-1">
                              <span className={`font-medium ${colorText}`}>{label}</span>
                              <span className="text-muted-foreground font-mono tabular-nums">
                                {formatNumber(current, 0)} / {formatNumber(target, 0)}
                                <span className="ml-2 font-semibold text-foreground">{pct}%</span>
                              </span>
                            </div>
                            <div className="w-full bg-muted/50 rounded-full h-1.5">
                              <div className={`h-1.5 rounded-full transition-all ${color}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Anomaly Alerts Panel — actiegericht via knop naar Rapportage */}
              {activeAnomalies.length > 0 && (
                <AnomalyAlertsPanel
                  anomalies={anomalies}
                  className="mt-4"
                  onInvestigate={onNavigateToReports}
                />
              )}
            </FadeIn>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
