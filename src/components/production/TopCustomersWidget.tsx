import React, { useEffect, useState, useCallback, useMemo } from "react";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TrendingUp, TrendingDown, Minus, RefreshCw, Building2 } from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import { FadeIn } from "@/components/ui/fade-in";
import { CustomerListSkeleton } from "@/components/ui/skeletons";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { classifyReportCustomer, normalizeKlant, type CustomerEntityKind } from "@/lib/customerNormalize";
import { reportChange } from "@/lib/reportPresentation";
import { getComparisonRange, mapProductionLocation, matchesPressureFilter, type PressureFilter } from "@/lib/productionMetrics";
import { fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";

interface CustomerData {
  customer_id: string | null;
  customer_name: string;
  entity_kind: CustomerEntityKind;
  total_cylinders: number;
  total_dry_ice_kg: number;
  previousCylinders: number;
  previousDryIce: number;
  totalVolume: number;
  changePercent: number;
  deltaAbs: number;
}

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

type DateRange = {
  from: Date;
  to: Date;
};

interface TopCustomersWidgetProps {
  refreshKey?: number;
  isRefreshing?: boolean;
  location?: ProductionLocation;
  dateRange?: DateRange;
  hideDigital?: boolean;
  hideExternal?: boolean;
  pressureFilter?: PressureFilter;
}

export const TopCustomersWidget = React.memo(function TopCustomersWidget({
  refreshKey = 0,
  isRefreshing = false,
  location = "all",
  dateRange,
  hideDigital = false,
  hideExternal = false,
  pressureFilter = "all",
}: TopCustomersWidgetProps) {
  const { config: italyConfig } = useItalyProductsSetting();
  const [allCustomers, setAllCustomers] = useState<CustomerData[]>([]);
  const [externalOnly, setExternalOnly] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchTopCustomers();
  }, [refreshKey, location, dateRange, hideDigital, hideExternal, italyConfig, pressureFilter]);

  const fetchTopCustomers = useCallback(async (retryCount = 0) => {
    setLoading(true);
    setError(null);

    try {
      if (dateRange) {
        await fetchCustomersByDateRange(dateRange);
      } else {
        await fetchCustomersByYear();
      }
    } catch (err) {
      console.error("[TopCustomersWidget] Error fetching top customers:", err);
      if (retryCount < 1) {
        setTimeout(() => fetchTopCustomers(retryCount + 1), 1000);
        return;
      }
      setError("Kon klantdata niet laden");
    } finally {
      setLoading(false);
    }
  }, [dateRange, location, hideDigital, hideExternal, pressureFilter]);

  // Fetch aggregated Productie rows via shared cached PostgreSQL RPC and group by customer
  const fetchProductieByCustomer = async (
    fromDate: string,
    toDate: string,
    locationFilter: string | null,
    digitalNames: Set<string> = new Set(),
  ): Promise<{ totals: Map<string, number>; labels: Map<string, string> }> => {
    const data = await fetchCachedProductiePeriodAgg(fromDate, toDate, { refreshKey });

    const filtered = (data || []).filter((row: any) => {
      if (locationFilter && mapProductionLocation(row.Locatie) !== locationFilter) return false;
      if (isProductionProductExcluded(row.Product, digitalNames, hideExternal, italyConfig)) return false;
      if (!matchesPressureFilter(row, pressureFilter)) return false;
      return true;
    });

    const totals = new Map<string, number>();
    const votes = new Map<string, Map<string, number>>();
    for (const row of filtered) {
      const original = (row.Klant || "Onbekend").toString().trim() || "Onbekend";
      const key = normalizeKlant(original);
      const aantal = row.Aantal || 0;
      totals.set(key, (totals.get(key) || 0) + aantal);
      let m = votes.get(key);
      if (!m) { m = new Map(); votes.set(key, m); }
      m.set(original, (m.get(original) || 0) + aantal);
    }
    const labels = new Map<string, string>();
    for (const [key, m] of votes) {
      let best = key; let bestVol = -1;
      for (const [lbl, v] of m) if (v > bestVol) { bestVol = v; best = lbl; }
      labels.set(key, best);
    }
    return { totals, labels };
  };

  const buildCustomerList = (
    current: { totals: Map<string, number>; labels: Map<string, string> },
    previous: { totals: Map<string, number>; labels: Map<string, string> }
  ): CustomerData[] => {
    // Combined labels: prefer current period spelling, fall back to previous
    const labels = new Map<string, string>();
    for (const [k, v] of previous.labels) labels.set(k, v);
    for (const [k, v] of current.labels) labels.set(k, v);
    return Array.from(current.totals.entries())
      .map(([key, cylinders]) => {
        const displayName = labels.get(key) || key;
        const prevCylinders = previous.totals.get(key) || 0;
        const changePercent =
          prevCylinders > 0
            ? ((cylinders - prevCylinders) / prevCylinders) * 100
            : cylinders > 0
            ? 100
            : 0;
        return {
          customer_id: null,
          customer_name: displayName,
          entity_kind: classifyReportCustomer(displayName),
          total_cylinders: cylinders,
          total_dry_ice_kg: 0,
          previousCylinders: prevCylinders,
          previousDryIce: 0,
          totalVolume: cylinders,
          changePercent,
          deltaAbs: cylinders - prevCylinders,
        };
      })
      .sort((a, b) => b.total_cylinders - a.total_cylinders);
  };

  const fetchCustomersByYear = async () => {
    // YTD vs same YTD-period last year (was: full year vs full year — caused everyone to look like a decliner mid-year)
    const now = new Date();
    const currYearStart = new Date(now.getFullYear(), 0, 1);
    const prevYearStart = new Date(now.getFullYear() - 1, 0, 1);
    const prevYearSameDay = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());

    const fmt = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const locationFilter = location === "all" ? null : location;
    const digitalNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);

    const [current, previous] = await Promise.all([
      fetchProductieByCustomer(fmt(currYearStart), fmt(now), locationFilter, digitalNames),
      fetchProductieByCustomer(fmt(prevYearStart), fmt(prevYearSameDay), locationFilter, digitalNames),
    ]);

    setAllCustomers(buildCustomerList(current, previous));
  };

  const fetchCustomersByDateRange = async (range: DateRange) => {
    const fromDate = format(range.from, "yyyy-MM-dd");
    const toDate = format(range.to, "yyyy-MM-dd");

    const comparison = getComparisonRange(range.from, range.to);
    const prevFromDate = format(comparison.from, "yyyy-MM-dd");
    const prevToDate = format(comparison.to, "yyyy-MM-dd");

    const locationFilter = location === "all" ? null : location;
    const digitalNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);

    const [current, previous] = await Promise.all([
      fetchProductieByCustomer(fromDate, toDate, locationFilter, digitalNames),
      fetchProductieByCustomer(prevFromDate, prevToDate, locationFilter, digitalNames),
    ]);

    setAllCustomers(buildCustomerList(current, previous));
  };

  const getTrendIcon = useCallback((change: number) => {
    if (change > 5) return <TrendingUp className="h-3 w-3 text-success" />;
    if (change < -5) return <TrendingDown className="h-3 w-3 text-destructive" />;
    return <Minus className="h-3 w-3 text-muted-foreground" />;
  }, []);

  const getRankBadgeClass = useCallback((index: number) => {
    switch (index) {
      case 0:
        return "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950";
      case 1:
        return "bg-sol-sky/20 text-sol-blue dark:bg-sol-sky/25 dark:text-sol-sky";
      case 2:
        return "bg-sol-teal/15 text-sol-teal";
      default:
        return "bg-muted text-muted-foreground";
    }
  }, []);

  const externalPool = useMemo(
    () => allCustomers.filter((c) => c.entity_kind === "extern"),
    [allCustomers],
  );
  const hasNonExternal = useMemo(
    () => allCustomers.some((c) => c.entity_kind !== "extern"),
    [allCustomers],
  );
  const activePool = useMemo(
    () => (externalOnly && externalPool.length > 0 ? externalPool : allCustomers),
    [externalOnly, externalPool, allCustomers],
  );
  const customers = useMemo(() => activePool.slice(0, 5), [activePool]);
  const poolTotalCylinders = useMemo(
    () => activePool.reduce((sum, c) => sum + (Number(c.total_cylinders) || 0), 0),
    [activePool],
  );
  const maxTopCylinders = customers[0]?.total_cylinders || 1;

  if (loading) {
    return <CustomerListSkeleton />;
  }

  return (
    <FadeIn show={!loading}>
      <Card className={cn(
        "h-full shadow-sm transition-all duration-300",
        isRefreshing && "animate-pulse ring-2 ring-primary/30"
      )}>
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardDescription className="flex items-center gap-2 flex-wrap">
              <span className="text-base font-semibold text-foreground">
                {externalOnly && externalPool.length > 0 ? "Top 5 externe klanten" : "Top 5 klanten"}
              </span>
              <span className="text-xs">
                {dateRange
                  ? `${format(dateRange.from, "d MMM", { locale: nl })} – ${format(dateRange.to, "d MMM yyyy", { locale: nl })}`
                  : `${new Date().getFullYear()} t/m vandaag`}
              </span>
              {location !== "all" && (
                <Badge variant="outline" className="text-[10px] py-0 gap-1">
                  <Building2 className="h-2.5 w-2.5" />
                  {location === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg"}
                </Badge>
              )}
            </CardDescription>
            {hasNonExternal && externalPool.length > 0 && (
              <div
                role="group"
                aria-label="Klantselectie top 5"
                className="inline-flex items-center rounded-md border bg-slate-100/90 p-0.5 dark:bg-muted/50"
              >
                <button
                  type="button"
                  aria-pressed={externalOnly}
                  onClick={() => setExternalOnly(true)}
                  className={cn(
                    "h-6 rounded-[4px] px-2 text-xs font-medium transition-colors",
                    externalOnly
                      ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Externe klanten
                </button>
                <button
                  type="button"
                  aria-pressed={!externalOnly}
                  onClick={() => setExternalOnly(false)}
                  className={cn(
                    "h-6 rounded-[4px] px-2 text-xs font-medium transition-colors",
                    !externalOnly
                      ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Incl. intern
                </button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-2.5">
          <p className="text-xs text-muted-foreground">
            Gerangschikt op cilinders · aandeel binnen {externalOnly && externalPool.length > 0 ? "externe klanten" : "totaal"} · verschil t.o.v.{" "}
            {dateRange ? getComparisonRange(dateRange.from, dateRange.to).label : "dezelfde periode vorig jaar"}.
          </p>
          {error ? (
            <div className="text-center py-4 space-y-2">
              <p className="text-sm text-destructive">{error}</p>
              <Button variant="outline" size="sm" onClick={() => fetchTopCustomers()}>
                <RefreshCw className="h-3 w-3 mr-1" />
                Opnieuw proberen
              </Button>
            </div>
          ) : customers.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Geen klantdata beschikbaar
            </p>
          ) : (
            customers.map((customer, index) => {
              const sharePct =
                poolTotalCylinders > 0 ? (customer.total_cylinders / poolTotalCylinders) * 100 : 0;
              const barPct = Math.max(3, (customer.total_cylinders / maxTopCylinders) * 100);
              return (
                <div
                  key={customer.customer_id || customer.customer_name}
                  className="space-y-1.5 rounded-lg border border-border/60 bg-muted/25 p-2.5 hover:bg-muted/45 transition-colors"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={cn(
                          "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums",
                          getRankBadgeClass(index),
                        )}
                      >
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-medium text-sm truncate">{customer.customer_name}</p>
                          {customer.entity_kind === "intern" && (
                            <Badge variant="outline" className="h-4 px-1 text-[10px] border-sol-teal/40 text-sol-teal bg-sol-teal/10">
                              Intern (SOL)
                            </Badge>
                          )}
                          {customer.entity_kind === "verzamel" && (
                            <Badge variant="outline" className="h-4 px-1 text-[10px] text-muted-foreground">
                              Verzamel
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                          <span className="font-medium text-foreground">{formatNumber(customer.total_cylinders, 0)} cil.</span>
                          <span>·</span>
                          <span>{formatNumber(sharePct, 1)}% aandeel</span>
                          {customer.total_dry_ice_kg > 0 && (
                            <>
                              <span>·</span>
                              <span>{formatNumber(customer.total_dry_ice_kg, 0)} kg</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 shrink-0">
                      <div className="flex items-center gap-1">
                        {customer.previousCylinders > 0 ? (
                          getTrendIcon(customer.changePercent)
                        ) : (
                          <Minus className="h-3 w-3 text-muted-foreground" />
                        )}
                        <Badge
                          variant={
                            customer.previousCylinders === 0
                              ? "outline"
                              : customer.changePercent >= 0
                                ? "default"
                                : "destructive"
                          }
                          className="text-xs tabular-nums"
                        >
                          {reportChange(customer.total_cylinders, customer.previousCylinders)}
                        </Badge>
                      </div>
                      {customer.previousCylinders > 0 && (
                        <span
                          className={cn(
                            "text-[11px] tabular-nums",
                            customer.deltaAbs >= 0 ? "text-success" : "text-destructive",
                          )}
                        >
                          {customer.deltaAbs >= 0 ? "+" : ""}
                          {formatNumber(customer.deltaAbs, 0)} cil.
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-sol-blue/80 dark:bg-sol-sky/80 transition-all"
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </FadeIn>
  );
});

TopCustomersWidget.displayName = "TopCustomersWidget";
