import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Snowflake, Cylinder, Package, BarChart3, MapPin, Lock, Truck, FlaskConical, ChevronUp, ChevronDown, CalendarClock } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { MOVED_PRODUCTION_TABS } from "@/config/navigation";
import { StatCard } from "@/components/ui/stat-card";
import { FadeIn } from "@/components/ui/fade-in";
import { TableSkeleton, ChartSkeleton } from "@/components/ui/skeletons";

// Lazy load heavy tab & dashboard components
const TopCustomersWidget = lazy(() => import("./TopCustomersWidget").then(m => ({ default: m.TopCustomersWidget })));
const KPIDashboard = lazy(() => import("./KPIDashboard").then(m => ({ default: m.KPIDashboard })));

const GasCylinderPlanning = lazy(() => import("./GasCylinderPlanning").then(m => ({ default: m.GasCylinderPlanning })));
const ProductionReports = lazy(() => import("./ProductionReports").then(m => ({ default: m.ProductionReports })));
const DryIcePlanning = lazy(() => import("./DryIcePlanning").then(m => ({ default: m.DryIcePlanning })));
const GasMixtureRecipemaker = lazy(() => import("./GasMixtureRecipemaker"));
const FillPlanning = lazy(() => import("./FillPlanning").then(m => ({ default: m.FillPlanning })));


// ... (existing code)



// Loading fallback component with skeleton
const TabLoadingFallback = () => (
  <TableSkeleton rows={6} columns={5} />
);

const ReportLoadingFallback = () => (
  <ChartSkeleton height={350} />
);
import { api } from "@/lib/api";
import { supabase } from "@/integrations/supabase/client";
import { format, subWeeks, startOfMonth, endOfMonth, startOfYear, endOfYear, startOfWeek, endOfWeek, isSameDay, isSameMonth, isSameYear, subMonths, subYears } from "date-fns";
import { nl } from "date-fns/locale";
import { cn, formatNumber, normalizeDatum } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import type { Database } from "@/integrations/supabase/types";
import type { RolePermissions } from "@/hooks/useUserPermissions";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { calculatePercentageTrend, getComparisonRange, mapProductionLocation } from "@/lib/productionMetrics";
import {
  clearProductieReportCache,
  fetchCachedDryIceEfficiency,
  fetchCachedProductiePeriodAgg,
} from "@/lib/productieReportCache";

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";
type UserProductionLocation = Database["public"]["Enums"]["production_location"] | null;

type DateRange = {
  from: Date;
  to: Date;
};

interface ProductionPlanningProps {
  userProductionLocation?: UserProductionLocation;
  canViewAllLocations?: boolean;
  permissions?: RolePermissions;
}

export function ProductionPlanning({
  userProductionLocation,
  canViewAllLocations = true,
  permissions
}: ProductionPlanningProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTabState] = useState(() => searchParams.get("tab") || "gascilinders");
  const setActiveTab = useCallback((tab: string) => {
    setActiveTabState(tab);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set("tab", tab);
      return next;
    }, { replace: true });
  }, [setSearchParams]);
  const [dryIceToday, setDryIceToday] = useState(0);
  const [cylindersToday, setCylindersToday] = useState(0);
  const [weekOrders, setWeekOrders] = useState(0);
  const [previousDryIceToday, setPreviousDryIceToday] = useState(0);
  const [previousCylindersToday, setPreviousCylindersToday] = useState(0);
  const [previousWeekOrders, setPreviousWeekOrders] = useState(0);
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hideDigital, setHideDigital] = useState(false);
  const [hideExternal, setHideExternal] = useState(true);
  const [statsCollapsed, setStatsCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem("production-stats-collapsed");
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  // Date range state for dashboard sync with reports
  const [dateRange, setDateRange] = useState<DateRange>({
    // Default to YTD (Jan 1 — today) so trends compare like-for-like with last year.
    // Use "Heel jaar" preset in Rapportage for full calendar year.
    from: startOfYear(new Date()),
    to: new Date()
  });

  // Helper function to map current dateRange to preset key
  const getActivePeriodPreset = useCallback((range: DateRange): string => {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const { from, to } = range;
    if (isSameDay(from, startOfYear(now)) && isSameDay(to, todayMidnight)) return "this-year";
    if (isSameDay(from, startOfYear(now)) && isSameDay(to, endOfYear(now))) return "full-year";
    const lastYear = subYears(now, 1);
    if (isSameDay(from, startOfYear(lastYear)) && isSameDay(to, endOfYear(lastYear))) return "last-year";
    if (isSameDay(from, startOfMonth(now)) && isSameDay(to, todayMidnight)) return "mtd";
    if (isSameDay(from, startOfMonth(now)) && isSameDay(to, endOfMonth(now))) return "month";
    const lastMonth = subMonths(now, 1);
    if (isSameDay(from, startOfMonth(lastMonth)) && isSameDay(to, endOfMonth(lastMonth))) return "last-month";
    if (isSameDay(from, startOfWeek(now, { weekStartsOn: 1 })) && isSameDay(to, endOfWeek(now, { weekStartsOn: 1 }))) return "week";
    const threeMonthsAgo = subMonths(startOfMonth(now), 2);
    if (isSameDay(from, threeMonthsAgo) && isSameDay(to, endOfMonth(now))) return "quarter";
    return "custom";
  }, []);

  const applyPeriodPreset = useCallback((preset: string) => {
    const now = new Date();
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    switch (preset) {
      case "week":
        setDateRange({ from: startOfWeek(now, { weekStartsOn: 1 }), to: endOfWeek(now, { weekStartsOn: 1 }) });
        break;
      case "mtd":
        setDateRange({ from: startOfMonth(now), to: todayMidnight });
        break;
      case "month":
        setDateRange({ from: startOfMonth(now), to: endOfMonth(now) });
        break;
      case "last-month": {
        const prev = subMonths(now, 1);
        setDateRange({ from: startOfMonth(prev), to: endOfMonth(prev) });
        break;
      }
      case "quarter":
        setDateRange({ from: subMonths(startOfMonth(now), 2), to: endOfMonth(now) });
        break;
      case "last-year": {
        const prev = subYears(now, 1);
        setDateRange({ from: startOfYear(prev), to: endOfYear(prev) });
        break;
      }
      case "this-year":
        setDateRange({ from: startOfYear(now), to: todayMidnight });
        break;
      case "full-year":
        setDateRange({ from: startOfYear(now), to: endOfYear(now) });
        break;
    }
  }, []);

  // Helper function to format date range as human-readable label
  const getDateRangeLabel = useCallback((range: DateRange): string => {
    const now = new Date();
    const { from, to } = range;

    // Check for common presets
    // YTD (Jan 1 — today) is what we now call "Dit jaar"
    const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (isSameDay(from, startOfYear(now)) && isSameDay(to, todayMidnight)) {
      return "Dit jaar";
    }
    // Full calendar year (Jan 1 — Dec 31)
    if (isSameDay(from, startOfYear(now)) && isSameDay(to, endOfYear(now))) {
      return "Heel jaar";
    }

    // Last year
    const lastYear = subYears(now, 1);
    if (isSameDay(from, startOfYear(lastYear)) && isSameDay(to, endOfYear(lastYear))) {
      return "Vorig jaar";
    }

    // This month
    if (isSameDay(from, startOfMonth(now)) && isSameDay(to, endOfMonth(now))) {
      return "Deze maand";
    }

    // Last month
    const lastMonth = subMonths(now, 1);
    if (isSameDay(from, startOfMonth(lastMonth)) && isSameDay(to, endOfMonth(lastMonth))) {
      return "Vorige maand";
    }

    // This week
    if (isSameDay(from, startOfWeek(now, { weekStartsOn: 1 })) &&
      isSameDay(to, endOfWeek(now, { weekStartsOn: 1 }))) {
      return "Deze week";
    }

    // Check for quarter (3 months ending this month)
    const threeMonthsAgo = subMonths(startOfMonth(now), 2);
    if (isSameDay(from, threeMonthsAgo) && isSameDay(to, endOfMonth(now))) {
      return "Laatste 3 maanden";
    }

    // Check if it's a full month
    if (isSameDay(from, startOfMonth(from)) && isSameDay(to, endOfMonth(from)) && isSameMonth(from, to)) {
      return format(from, "MMMM yyyy", { locale: nl });
    }

    // Check if it's a full year
    if (isSameDay(from, startOfYear(from)) && isSameDay(to, endOfYear(from)) && isSameYear(from, to)) {
      return format(from, "yyyy");
    }

    // Default: show date range
    if (isSameYear(from, to)) {
      return `${format(from, "d MMM", { locale: nl })} - ${format(to, "d MMM yyyy", { locale: nl })}`;
    }
    return `${format(from, "d MMM yyyy", { locale: nl })} - ${format(to, "d MMM yyyy", { locale: nl })}`;
  }, []);

  // Determine initial and allowed location based on user's assigned location
  const getInitialLocation = (): ProductionLocation => {
    if (canViewAllLocations) return "all";
    if (userProductionLocation) return userProductionLocation;
    return "all";
  };

  const [selectedLocation, setSelectedLocation] = useState<ProductionLocation>(getInitialLocation());

  // Update selected location when user's production location changes
  // Update selected location when user's production location changes
  useEffect(() => {
    if (!canViewAllLocations && userProductionLocation) {
      setSelectedLocation(userProductionLocation);
    }
  }, [canViewAllLocations, userProductionLocation]);

  // Only fetch operational header stats when the quick-stats bento is actually visible
  const showQuickStatsBento =
    !statsCollapsed && activeTab !== "rapportage" && activeTab !== "vulplanning";

  useEffect(() => {
    if (!showQuickStatsBento) return;
    fetchStats();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showQuickStatsBento, refreshKey, selectedLocation, dateRange]);

  // Trigger refresh animation when refreshKey changes (but not on initial load)
  useEffect(() => {
    if (refreshKey > 0) {
      setIsRefreshing(true);
      const timer = setTimeout(() => setIsRefreshing(false), 600);
      return () => clearTimeout(timer);
    }
  }, [refreshKey]);

  const handleDataChanged = useCallback(() => {
    clearProductieReportCache();
    // Increment refreshKey to trigger re-fetch of all stats and reports
    setRefreshKey(prev => prev + 1);
  }, []);

  // Returns null when there is no comparable baseline so the StatCard can
  // render "—" instead of a misleading +999%.
  const calculateTrend = calculatePercentageTrend;

  const handleDateRangeChange = useCallback((newRange: DateRange) => {
    setDateRange(newRange);
  }, []);

  // Fetch cylinder stats via shared cached server-side PostgreSQL RPC
  const fetchProductieStats = async (
    fromDate: string,
    toDate: string,
    locationParam: string | null
  ): Promise<{ total_cylinders: number; total_records: number }> => {
    const data = await fetchCachedProductiePeriodAgg(fromDate, toDate, { refreshKey });

    const filtered = (data || []).filter((row: any) => {
      if (locationParam) {
        const loc = mapProductionLocation(row.Locatie);
        if (loc !== locationParam) return false;
      }
      return true;
    });

    return {
      total_cylinders: filtered.reduce((sum: number, r: any) => sum + (Number(r.Aantal) || 0), 0),
      total_records: filtered.reduce((sum: number, r: any) => sum + (Number(r.order_count) || 1), 0),
    };
  };

  const fetchStats = async () => {
    const fromDate = format(dateRange.from, "yyyy-MM-dd");
    const toDate = format(dateRange.to, "yyyy-MM-dd");

    const comparison = getComparisonRange(dateRange.from, dateRange.to);
    const prevFrom = comparison.from;
    const prevTo = comparison.to;
    const prevFromDate = format(prevFrom, "yyyy-MM-dd");
    const prevToDate = format(prevTo, "yyyy-MM-dd");

    const locationParam = selectedLocation === "all" ? null : selectedLocation;
    const isTilburg = selectedLocation === "sol_tilburg";

    try {
      // Dry ice: shared cached call
      const dryIcePromise = isTilburg
        ? Promise.resolve([{ total_kg: 0, total_orders: 0 }] as any)
        : fetchCachedDryIceEfficiency(fromDate, toDate, null, { refreshKey });
      const prevDryIcePromise = isTilburg
        ? Promise.resolve([{ total_kg: 0, total_orders: 0 }] as any)
        : fetchCachedDryIceEfficiency(prevFromDate, prevToDate, null, { refreshKey });

      // Cylinders: from Productie table
      const [dryIceData, prevDryIceData, cylinderData, prevCylinderData] = await Promise.all([
        dryIcePromise,
        prevDryIcePromise,
        fetchProductieStats(fromDate, toDate, locationParam),
        fetchProductieStats(prevFromDate, prevToDate, locationParam),
      ]);

      if (dryIceData?.[0]) {
        setDryIceToday(Number(dryIceData[0].total_kg) || 0);
      }
      if (prevDryIceData?.[0]) {
        setPreviousDryIceToday(Number(prevDryIceData[0].total_kg) || 0);
      }

      setCylindersToday(cylinderData.total_cylinders);
      setPreviousCylindersToday(prevCylinderData.total_cylinders);

      const currentDryIceOrders = isTilburg ? 0 : (dryIceData?.[0]?.total_orders || 0);
      const prevDryIceOrders = isTilburg ? 0 : (prevDryIceData?.[0]?.total_orders || 0);
      setWeekOrders(Number(currentDryIceOrders) + cylinderData.total_records);
      setPreviousWeekOrders(Number(prevDryIceOrders) + prevCylinderData.total_records);

    } catch (error) {
      console.error("[ProductionPlanning] Error fetching stats:", error);
    }
  };

  // Determine which tabs to show based on permissions
  const showAdvancedTabs = permissions?.canViewReports ?? false;
  // Fill planning is a planning tool, not a report, so switching reports off leaves it in place.
  const showFillPlanning = permissions?.canViewKPIDashboard ?? false;
  const showKPIDashboard = permissions?.canViewKPIDashboard ?? false;
  const showAdvancedWidgets = permissions?.canViewAdvancedWidgets ?? false;
  const showRecipemaker = permissions?.canManageUsers ?? false; // Admin only
  const comparisonLabel = getComparisonRange(dateRange.from, dateRange.to).label;

  const productionSections = [
    { value: "gascilinders", label: "Gascilinders", visible: true },
    { value: "droogijs", label: "Droogijs", visible: true },
    { value: "vulplanning", label: "Vulplanning", visible: showFillPlanning },
    { value: "rapportage", label: "Rapportage", visible: showAdvancedTabs },
    { value: "recepten", label: "Recepten", visible: showRecipemaker },
  ].filter(section => section.visible);

  // Keep the active tab in sync with the address bar so search results and bookmarks open the right tab.
  const urlTab = searchParams.get("tab");
  useEffect(() => {
    if (!urlTab) return;
    if (MOVED_PRODUCTION_TABS[urlTab]) {
      navigate(MOVED_PRODUCTION_TABS[urlTab], { replace: true });
      return;
    }
    const allowed = productionSections.some(section => section.value === urlTab);
    const nextTab = allowed ? urlTab : "gascilinders";
    if (nextTab !== activeTab) setActiveTabState(nextTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlTab, showAdvancedTabs, showFillPlanning, showRecipemaker]);

  return (
    <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
      {/* Unified top control bar: module tabs (1-tap on desktop & mobile) + location & period */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 p-2 rounded-xl bg-card border border-border/90 shadow-sm">
        <TabsList className="inline-flex w-full xl:w-auto justify-start overflow-x-auto scrollbar-hide h-auto bg-muted/50 p-1 rounded-lg gap-1">
          <TabsTrigger
            value="gascilinders"
            className="flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-1.5 shrink-0 data-[state=active]:bg-sol-blue data-[state=active]:text-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-sol-sky dark:data-[state=active]:text-slate-950"
          >
            <Cylinder className="h-4 w-4 flex-shrink-0" />
            <span>Gascilinders</span>
          </TabsTrigger>
          <TabsTrigger
            value="droogijs"
            className="flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-1.5 shrink-0 data-[state=active]:bg-sol-blue data-[state=active]:text-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-sol-sky dark:data-[state=active]:text-slate-950"
          >
            <Snowflake className="h-4 w-4 flex-shrink-0" />
            <span>Droogijs</span>
          </TabsTrigger>
          {showFillPlanning && (
            <TabsTrigger
              value="vulplanning"
              className="flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-1.5 shrink-0 data-[state=active]:bg-sol-blue data-[state=active]:text-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-sol-sky dark:data-[state=active]:text-slate-950"
            >
              <CalendarClock className="h-4 w-4 flex-shrink-0" />
              <span>Vulplanning</span>
            </TabsTrigger>
          )}
          {showAdvancedTabs && (
            <TabsTrigger
              value="rapportage"
              className="flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-1.5 shrink-0 data-[state=active]:bg-sol-blue data-[state=active]:text-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-sol-sky dark:data-[state=active]:text-slate-950"
            >
              <BarChart3 className="h-4 w-4 flex-shrink-0" />
              <span>Rapportage</span>
            </TabsTrigger>
          )}
          {showRecipemaker && (
            <TabsTrigger
              value="recepten"
              className="flex items-center gap-1.5 rounded-md text-sm font-medium px-3 py-1.5 shrink-0 data-[state=active]:bg-sol-blue data-[state=active]:text-white data-[state=active]:shadow-sm dark:data-[state=active]:bg-sol-sky dark:data-[state=active]:text-slate-950"
            >
              <FlaskConical className="h-4 w-4 flex-shrink-0" />
              <span>Recepten</span>
            </TabsTrigger>
          )}
        </TabsList>

        {activeTab !== "vulplanning" && (
          <div className="flex flex-wrap items-center justify-between xl:justify-end gap-2.5 px-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <MapPin className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
              <TooltipProvider>
                <div className="inline-flex items-center gap-1" role="group" aria-label="Vestiging">
                  {/* "Alle locaties" - only clickable for admins */}
                  {canViewAllLocations ? (
                    <button
                      type="button"
                      aria-pressed={selectedLocation === "all"}
                      className={cn(
                        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selectedLocation === "all"
                          ? "border-transparent bg-primary text-primary-foreground hover:bg-primary/90"
                          : "border-border bg-background text-foreground hover:bg-accent"
                      )}
                      onClick={() => setSelectedLocation("all")}
                    >
                      Alle vestigingen
                    </button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold opacity-50 cursor-not-allowed"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Alle vestigingen
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Je hebt alleen toegang tot je toegewezen locatie</p>
                      </TooltipContent>
                    </Tooltip>
                  )}

                  {/* SOL Emmen */}
                  {canViewAllLocations || userProductionLocation === "sol_emmen" ? (
                    <button
                      type="button"
                      aria-pressed={selectedLocation === "sol_emmen"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selectedLocation === "sol_emmen"
                          ? "border-transparent bg-sol-blue text-white hover:bg-sol-blue/90"
                          : "border-border bg-background text-foreground hover:bg-accent"
                      )}
                      onClick={() => setSelectedLocation("sol_emmen")}
                    >
                      <span className={cn("h-2 w-2 rounded-full", selectedLocation === "sol_emmen" ? "bg-white/90" : "bg-sol-blue")} aria-hidden="true" />
                      SOL Emmen
                    </button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold opacity-50 cursor-not-allowed"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          SOL Emmen
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Je hebt geen toegang tot deze locatie</p>
                      </TooltipContent>
                    </Tooltip>
                  )}

                  {/* SOL Tilburg */}
                  {canViewAllLocations || userProductionLocation === "sol_tilburg" ? (
                    <button
                      type="button"
                      aria-pressed={selectedLocation === "sol_tilburg"}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        selectedLocation === "sol_tilburg"
                          ? "border-transparent bg-sol-sky text-[#002B4D] hover:bg-sol-sky/90"
                          : "border-border bg-background text-foreground hover:bg-accent"
                      )}
                      onClick={() => setSelectedLocation("sol_tilburg")}
                    >
                      <span className={cn("h-2 w-2 rounded-full", selectedLocation === "sol_tilburg" ? "bg-[#002B4D]" : "bg-sol-sky")} aria-hidden="true" />
                      SOL Tilburg
                    </button>
                  ) : (
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          disabled
                          className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold opacity-50 cursor-not-allowed"
                        >
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          SOL Tilburg
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>
                        <p>Je hebt geen toegang tot deze locatie</p>
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </TooltipProvider>

              {!canViewAllLocations && userProductionLocation && (
                <span className="text-xs text-muted-foreground ml-1 hidden sm:inline-flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  Beperkt tot jouw locatie
                </span>
              )}
            </div>

            {/* KPI-periodekeuze alleen zichtbaar wanneer KPI-paneel open is (voorkomt verwarring met tabeljaarfilter) */}
            {activeTab !== "rapportage" && (
              <div className="flex items-center gap-2">
                {!statsCollapsed && (
                  <Select
                    value={getActivePeriodPreset(dateRange)}
                    onValueChange={(val) => val !== "custom" && applyPeriodPreset(val)}
                  >
                    <SelectTrigger className="h-8 w-40 sm:w-44 bg-background text-xs sm:text-sm" aria-label="KPI-periode">
                      <SelectValue />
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
                      {getActivePeriodPreset(dateRange) === "custom" && (
                        <SelectItem value="custom">{getDateRangeLabel(dateRange)}</SelectItem>
                      )}
                    </SelectContent>
                  </Select>
                )}

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setStatsCollapsed(prev => {
                      const next = !prev;
                      localStorage.setItem("production-stats-collapsed", String(next));
                      return next;
                    });
                  }}
                  className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
                >
                  {statsCollapsed ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5 mr-1" />
                      <span>Toon KPI&apos;s</span>
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5 mr-1" />
                      <span>Verberg KPI&apos;s</span>
                    </>
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* KPI Dashboard - shown open on Rapportage, collapsed by default on operational tabs to keep order tables above the fold */}
      {showKPIDashboard && activeTab !== "rapportage" && activeTab !== "vulplanning" && (
        <Suspense fallback={null}>
          <KPIDashboard
            location={selectedLocation}
            refreshKey={refreshKey}
            dateRange={dateRange}
            hideDigital={hideDigital}
            onHideDigitalChange={setHideDigital}
            hideExternal={hideExternal}
            onHideExternalChange={setHideExternal}
            onNavigateToReports={() => setActiveTab("rapportage")}
            defaultOpen={activeTab === "rapportage"}
          />
        </Suspense>
      )}

      {/* Quick stats bento - properly aligned so compact KPI cards never stretch to match Top 5 klanten */}
      {activeTab !== "rapportage" && activeTab !== "vulplanning" && !statsCollapsed && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start animate-in fade-in-0 slide-in-from-top-2 duration-200">
          <div
            className={cn(
              "grid gap-3",
              showAdvancedWidgets ? "lg:col-span-8" : "lg:col-span-12",
              selectedLocation === "sol_tilburg"
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-3"
            )}
          >
            {selectedLocation !== "sol_tilburg" && (
              <StatCard
                value={`${formatNumber(dryIceToday, 0)} kg`}
                label="Droogijs gepland"
                accentColor="sky"
                icon={<Snowflake className="h-5 w-5 text-sol-blue dark:text-sol-sky" />}
                iconBgColor="bg-sol-sky/15"
                trend={{
                  value: calculateTrend(dryIceToday, previousDryIceToday),
                  label: `vs. ${comparisonLabel}`
                }}
                className={cn(
                  "transition-all duration-300",
                  isRefreshing && "animate-pulse ring-2 ring-primary/30"
                )}
              />
            )}

            <div className="relative">
              <StatCard
                value={formatNumber(cylindersToday, 0)}
                label="Cilinders gepland"
                accentColor="blue"
                icon={<Cylinder className="h-5 w-5 text-sol-blue dark:text-sol-sky" />}
                iconBgColor="bg-sol-blue/10 dark:bg-sol-sky/15"
                trend={{
                  value: calculateTrend(cylindersToday, previousCylindersToday),
                  label: `vs. ${comparisonLabel}`
                }}
                className={cn(
                  "transition-all duration-300",
                  isRefreshing && "animate-pulse ring-2 ring-primary/30"
                )}
              />
              {selectedLocation !== "all" && (
                <Badge variant="outline" className="absolute top-2 right-2 text-[11px] py-0">
                  {selectedLocation === "sol_emmen" ? "Emmen" : "Tilburg"}
                </Badge>
              )}
            </div>

            <div className="relative">
              <StatCard
                value={formatNumber(weekOrders, 0)}
                label="Totaal orders"
                accentColor="coral"
                icon={<Package className="h-5 w-5 text-sol-coral" />}
                iconBgColor="bg-sol-coral/10"
                trend={{
                  value: calculateTrend(weekOrders, previousWeekOrders),
                  label: `vs. ${comparisonLabel}`
                }}
                className={cn(
                  "transition-all duration-300",
                  isRefreshing && "animate-pulse ring-2 ring-primary/30"
                )}
              />
              {selectedLocation !== "all" && (
                <Badge variant="outline" className="absolute top-2 right-2 text-[11px] py-0">
                  {selectedLocation === "sol_emmen" ? "Emmen" : "Tilburg"}
                </Badge>
              )}
            </div>
          </div>

          {showAdvancedWidgets && (
            <div className="lg:col-span-4">
              <Suspense fallback={null}>
                <TopCustomersWidget
                  refreshKey={refreshKey}
                  isRefreshing={isRefreshing}
                  location={selectedLocation}
                  dateRange={dateRange}
                  hideDigital={hideDigital}
                />
              </Suspense>
            </div>
          )}
        </div>
      )}

      <TabsContent value="droogijs" className="mt-0">
        <Suspense fallback={<TabLoadingFallback />}>
          <DryIcePlanning
            onDataChanged={handleDataChanged}
            location={selectedLocation}
          />
        </Suspense>
      </TabsContent>

      <TabsContent value="gascilinders" className="mt-0">
        <Suspense fallback={<TabLoadingFallback />}>
          <GasCylinderPlanning
            onDataChanged={handleDataChanged}
            location={selectedLocation}
          />
        </Suspense>
      </TabsContent>

      {showFillPlanning && (
        <TabsContent value="vulplanning" className="mt-0">
          <Suspense fallback={<TabLoadingFallback />}>
            <FillPlanning />
          </Suspense>
        </TabsContent>
      )}

      {showAdvancedTabs && (
        <TabsContent value="rapportage" className="mt-0">
          <Suspense fallback={<ReportLoadingFallback />}>
            <ProductionReports
              showKpis={showKPIDashboard}
              refreshKey={refreshKey}
              onDataChanged={handleDataChanged}
              location={selectedLocation}
              dateRange={dateRange}
              onDateRangeChange={handleDateRangeChange}
              hideDigital={hideDigital}
              onHideDigitalChange={setHideDigital}
              hideExternal={hideExternal}
              onHideExternalChange={setHideExternal}
            />
          </Suspense>
        </TabsContent>
      )}

      {showRecipemaker && (
        <TabsContent value="recepten" className="mt-0">
          <Suspense fallback={<TabLoadingFallback />}>
            <GasMixtureRecipemaker />
          </Suspense>
        </TabsContent>
      )}
    </Tabs>
  );
}
