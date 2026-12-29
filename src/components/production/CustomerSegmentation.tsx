import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useState, useEffect, useMemo } from "react";
import { ReportExcelButton, useInsideReportHeader } from "./ReportHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Users,
  Trophy,
  Medal,
  Award,
  TrendingUp,
  TrendingDown,
  Minus,
  Sparkles,
  Search,
  ChevronDown,
  ChevronUp,
  AlertTriangle
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn, formatNumber } from "@/lib/utils";
import { getComparisonRange, mapProductionLocation, matchesPressureFilter, type PressureFilter } from "@/lib/productionMetrics";
import { classifyReportCustomer, normalizeKlant, type CustomerEntityKind } from "@/lib/customerNormalize";
import { fetchCachedProductieCustomerSegmentsAgg } from "@/lib/productieReportCache";
import { FadeIn } from "@/components/ui/fade-in";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { format } from "date-fns";
import { nl } from "date-fns/locale";

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

interface CustomerSegmentationProps {
  location: ProductionLocation;
  refreshKey?: number;
  year?: number;
  dateRange?: { from: Date; to: Date };
  hideDigital?: boolean;
  hasDigitalTypes?: boolean;
  hideExternal?: boolean;
  hasExternalTypes?: boolean;
  pressureFilter?: PressureFilter;
}

interface CustomerSegment {
  customer_id: string;
  customer_name: string;
  entity_kind: CustomerEntityKind;
  total_cylinders: number;
  total_dry_ice_kg: number;
  order_count: number;
  first_order_date: string;
  last_order_date: string;
  avg_order_size: number;
  tier: "gold" | "silver" | "bronze";
  trend: "new" | "growing" | "stable" | "declining";
  churnRisk: boolean;
}

export function CustomerSegmentation({ location, refreshKey = 0, year, dateRange, hideDigital = false, hideExternal = false, hasDigitalTypes = false, pressureFilter = "all" }: CustomerSegmentationProps) {
  const inHeader = useInsideReportHeader();
  const { config: italyConfig } = useItalyProductsSetting();
  const [customers, setCustomers] = useState<CustomerSegment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [externalOnly, setExternalOnly] = useState(true);
  const [isExpanded, setIsExpanded] = useState(true);

  const currentYear = year ?? dateRange?.from.getFullYear() ?? new Date().getFullYear();

  // Format dates for the RPC call
  const fromDateStr = dateRange ? format(dateRange.from, "yyyy-MM-dd") : undefined;
  const toDateStr = dateRange ? format(dateRange.to, "yyyy-MM-dd") : undefined;

  useEffect(() => {
    fetchCustomerSegments();
  }, [location, refreshKey, currentYear, fromDateStr, toDateStr, hideDigital, hideExternal, italyConfig, pressureFilter]);

  const fetchCustomerSegments = async () => {
    setLoading(true);
    setLoadError(false);
    const locationParam = location === "all" ? null : location;

    try {
      const excludedNames = await buildExcludedProductNames(hideDigital, hideExternal, italyConfig);
      const fDate = fromDateStr ?? `${currentYear}-01-01`;
      const tDate = toDateStr ?? `${currentYear}-12-31`;
      const fromYear = parseInt(fDate.substring(0, 4));
      const toYear = parseInt(tDate.substring(0, 4));

      const fetchAggRows = async (from: string, to: string): Promise<any[]> => {
        const data = await fetchCachedProductieCustomerSegmentsAgg(from, to, { refreshKey });
        return (data || []).filter((row: any) => {
          if (locationParam && mapProductionLocation(row.locatie) !== locationParam) return false;
          if (isProductionProductExcluded(row.product, excludedNames, hideExternal, italyConfig)) return false;
          if (!matchesPressureFilter(row, pressureFilter)) return false;
          return true;
        });
      };

      const comparison = getComparisonRange(new Date(fDate + "T00:00:00"), new Date(tDate + "T00:00:00"));
      const prevFDate = format(comparison.from, "yyyy-MM-dd");
      const prevTDate = format(comparison.to, "yyyy-MM-dd");

      const [currentRows, prevRows] = await Promise.all([fetchAggRows(fDate, tDate), fetchAggRows(prevFDate, prevTDate)]);

      // Group by normalized customer name so spelling variants merge consistently with YoYInsights/TopCustomers
      const custMap = new Map<string, { total: number; count: number; firstDate: string; lastDate: string }>();
      const labelVotes = new Map<string, Map<string, number>>();
      for (const row of currentRows) {
        const original = String(row.klant || "Onbekend").trim() || "Onbekend";
        const key = normalizeKlant(original);
        const qty = Number(row.totaal_aantal) || 0;
        const first = row.first_order_date || "";
        const last = row.last_order_date || "";
        const c = custMap.get(key) || { total: 0, count: 0, firstDate: first, lastDate: last };
        c.total += qty;
        c.count += Number(row.order_count) || 0;
        if (first && (!c.firstDate || first < c.firstDate)) c.firstDate = first;
        if (last && (!c.lastDate || last > c.lastDate)) c.lastDate = last;
        custMap.set(key, c);
        let votes = labelVotes.get(key);
        if (!votes) { votes = new Map(); labelVotes.set(key, votes); }
        votes.set(original, (votes.get(original) || 0) + qty);
      }
      const labelFor = (key: string) => {
        const votes = labelVotes.get(key);
        if (!votes) return key;
        let best = key;
        let bestVol = -1;
        for (const [lbl, v] of votes) if (v > bestVol) { bestVol = v; best = lbl; }
        return best;
      };
      const prevMap = new Map<string, number>();
      for (const row of prevRows) {
        const key = normalizeKlant(row.klant);
        prevMap.set(key, (prevMap.get(key) || 0) + (Number(row.totaal_aantal) || 0));
      }

      const sorted = Array.from(custMap.entries()).sort((a, b) => b[1].total - a[1].total);
      const goldCut = Math.ceil(sorted.length * 0.2);
      const silverCut = Math.ceil(sorted.length * 0.5);

      const today = new Date();
      const todayStr = format(today, "yyyy-MM-dd");
      const isCurrentPeriod = tDate >= todayStr;

      const segments: CustomerSegment[] = sorted.map(([key, d], i) => {
        const displayName = labelFor(key);
        const tier: "gold"|"silver"|"bronze" = i < goldCut ? "gold" : i < silverCut ? "silver" : "bronze";
        const prev = prevMap.get(key) || 0;
        const trend: "new"|"growing"|"stable"|"declining" = prev === 0 ? "new"
          : d.total > prev * 1.1 ? "growing" : d.total < prev * 0.9 ? "declining" : "stable";
        const lastOrderStr = d.lastDate || "";
        let churnRisk = false;
        if (isCurrentPeriod && lastOrderStr) {
          const daysSinceLast = Math.floor((today.getTime() - new Date(lastOrderStr).getTime()) / 86400000);
          let threshold = 60;
          if (d.count >= 2 && d.firstDate && d.lastDate) {
            const totalSpan = Math.floor(
              (new Date(d.lastDate).getTime() - new Date(d.firstDate).getTime()) / 86400000
            );
            const avgInterval = totalSpan / (d.count - 1);
            threshold = Math.max(60, avgInterval * 1.5);
          }
          churnRisk = daysSinceLast > threshold;
        }
        const entityKind = classifyReportCustomer(displayName);
        if (entityKind !== "extern") {
          churnRisk = false;
        }
        return { customer_id: key, customer_name: displayName, entity_kind: entityKind, total_cylinders: d.total, total_dry_ice_kg: 0,
          order_count: d.count, first_order_date: d.firstDate || "", last_order_date: lastOrderStr,
          avg_order_size: d.count > 0 ? Math.round((d.total/d.count)*10)/10 : 0, tier, trend, churnRisk };
      });
      setCustomers(segments);
    } catch (error) {
      console.error("[CustomerSegmentation] Error fetching segments:", error);
      setLoadError(true);
    }
    setLoading(false);
  };

  const scopedCustomers = useMemo(() => {
    const pool = externalOnly ? customers.filter((c) => c.entity_kind === "extern") : customers;
    const activePool = pool.length > 0 ? pool : customers;
    const goldCut = Math.ceil(activePool.length * 0.2);
    const silverCut = Math.ceil(activePool.length * 0.5);
    return activePool.map((c, idx) => ({
      ...c,
      tier: (idx < goldCut ? "gold" : idx < silverCut ? "silver" : "bronze") as "gold" | "silver" | "bronze",
    }));
  }, [customers, externalOnly]);

  const nonExternalCount = useMemo(
    () => customers.filter((c) => c.entity_kind !== "extern").length,
    [customers],
  );

  const filteredCustomers = useMemo(() => {
    if (!searchQuery) return scopedCustomers;
    const query = searchQuery.toLowerCase();
    return scopedCustomers.filter((c) => c.customer_name.toLowerCase().includes(query));
  }, [scopedCustomers, searchQuery]);

  const tierStats = useMemo(() => {
    const stats = { gold: 0, silver: 0, bronze: 0 };
    scopedCustomers.forEach((c) => {
      stats[c.tier]++;
    });
    return stats;
  }, [scopedCustomers]);

  const trendStats = useMemo(() => {
    const stats = { growing: 0, stable: 0, declining: 0, new: 0 };
    scopedCustomers.forEach((c) => {
      stats[c.trend]++;
    });
    return stats;
  }, [scopedCustomers]);

  const totalCylinders = useMemo(() => {
    return scopedCustomers.reduce((sum, c) => sum + c.total_cylinders, 0);
  }, [scopedCustomers]);

  const churnCount = useMemo(() => scopedCustomers.filter((c) => c.churnRisk).length, [scopedCustomers]);

  const getTierIcon = (tier: string) => {
    switch (tier) {
      case "gold": return <Trophy className="h-4 w-4 text-warning" />;
      case "silver": return <Medal className="h-4 w-4 text-muted-foreground" />;
      case "bronze": return <Award className="h-4 w-4 text-warning" />;
      default: return null;
    }
  };

  const getTierBadge = (tier: string) => {
    switch (tier) {
      case "gold":
        return (
          <Badge variant="secondary">Goud</Badge>
        );
      case "silver":
        return (
          <Badge variant="secondary">Zilver</Badge>
        );
      case "bronze":
        return (
          <Badge variant="secondary">Brons</Badge>
        );
      default:
        return null;
    }
  };

  const getTrendIcon = (trend: string) => {
    switch (trend) {
      case "growing": return <TrendingUp className="h-3 w-3 text-success" />;
      case "declining": return <TrendingDown className="h-3 w-3 text-destructive" />;
      case "stable": return <Minus className="h-3 w-3 text-muted-foreground" />;
      case "new": return <Sparkles className="h-3 w-3 text-primary" />;
      default: return null;
    }
  };

  const getTrendLabel = (trend: string) => {
    switch (trend) {
      case "growing": return "Groeiend";
      case "declining": return "Dalend";
      case "stable": return "Stabiel";
      case "new": return "Nieuw";
      default: return trend;
    }
  };

  const getTrendBadgeVariant = (trend: string): "default" | "secondary" | "destructive" | "outline" => {
    switch (trend) {
      case "growing": return "default";
      case "declining": return "destructive";
      case "new": return "secondary";
      default: return "outline";
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <div className="h-6 w-48 bg-muted rounded animate-pulse" />
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map(i => (
              <div key={i} className="h-16 bg-muted/30 rounded-lg animate-pulse" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (loadError) return <div role="alert" className="border border-destructive/40 rounded-lg p-4 text-sm text-destructive">De rapportgegevens konden niet volledig worden geladen. Wijzig de periode om opnieuw te laden; ontbrekende gegevens zijn niet nul.</div>;

  return (
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
      <Card className="overflow-hidden">
        {inHeader && (
          <ReportExcelButton
            filename="klantsegmentatie.xlsx"
            getData={() => ({
              title: "Klantsegmentatie",
              columns: [
                { header: "Klant", key: "klant", width: 34 },
                { header: "Type", key: "type", width: 20 },
                { header: "Cilinders", key: "cilinders", width: 12 },
                { header: "Droogijs (kg)", key: "droogijs", width: 14 },
                { header: "Productieregels", key: "regels", width: 16 },
                { header: "Gem. per regel", key: "gemiddeld", width: 14 },
                { header: "Klasse", key: "klasse", width: 10 },
                { header: "Ontwikkeling", key: "ontwikkeling", width: 14 },
              ],
              rows: scopedCustomers.map((customer) => ({
                klant: customer.customer_name,
                type: {
                  extern: "Extern (commercieel)",
                  intern: "Intern (SOL voorraad)",
                  verzamel: "Verzamel / onbekend",
                }[customer.entity_kind],
                cilinders: customer.total_cylinders,
                droogijs: customer.total_dry_ice_kg,
                regels: customer.order_count,
                gemiddeld: customer.avg_order_size,
                klasse: { gold: "Goud", silver: "Zilver", bronze: "Brons" }[customer.tier],
                ontwikkeling: { new: "Nieuw", growing: "Groei", stable: "Stabiel", declining: "Daling" }[customer.trend],
              })),
            })}
          />
        )}
        <CollapsibleTrigger asChild>
          <CardHeader className="pb-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  Klant Segmentatie
                  <Badge variant="outline" className="ml-2 text-xs">
                    {scopedCustomers.length} {externalOnly ? "externe klanten" : "klanten"}
                  </Badge>
                  {hideDigital && hasDigitalTypes && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border text-muted-foreground bg-muted font-normal">
                      Alleen fysiek
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Productievolume per klant (geen omzet) · groei &gt;10%, daling &lt;−10%, anders stabiel. Goud = hoogste 20%, zilver = volgende 30%. Nieuw = geen productie in de vergelijkingsperiode, niet noodzakelijk een nieuwe klant.
                </CardDescription>
              </div>
              <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                {isExpanded ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </Button>
            </div>
          </CardHeader>
        </CollapsibleTrigger>

        <CollapsibleContent>
          <CardContent className="pt-0">
            <FadeIn show={true}>
              {/* Trend Segment Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                {([
                  { key: "growing" as const, label: "Groeiend", icon: <TrendingUp className="h-4 w-4 text-success" />, cardClass: " border border-success/20", textClass: "text-success", barClass: "bg-success" },
                  { key: "stable" as const, label: "Stabiel", icon: <Minus className="h-4 w-4 text-muted-foreground" />, cardClass: " border border-border", textClass: "text-foreground", barClass: "bg-muted-foreground/60" },
                  { key: "declining" as const, label: "Dalend", icon: <TrendingDown className="h-4 w-4 text-destructive" />, cardClass: " border border-destructive/20", textClass: "text-destructive", barClass: "bg-destructive" },
                  { key: "new" as const, label: "Nieuw", icon: <Sparkles className="h-4 w-4 text-primary" />, cardClass: " border border-primary/20", textClass: "text-primary", barClass: "bg-primary" },
                ]).map((seg) => {
                  const count = trendStats[seg.key];
                  const pct = scopedCustomers.length > 0 ? Math.round((count / scopedCustomers.length) * 100) : 0;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className={`p-3 rounded-lg text-left transition-all hover:scale-[1.02] ${seg.cardClass}`}
                      title={`${count} klanten in segment "${seg.label}"`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          {seg.icon}
                          <span className="text-xs font-medium">{seg.label}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">{pct}%</span>
                      </div>
                      <p className={`text-2xl font-bold ${seg.textClass}`}>{count}</p>
                      <div className="mt-2 h-1.5 rounded-full bg-muted/50 overflow-hidden">
                        <div className={`h-full rounded-full ${seg.barClass} transition-all duration-500`} style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                {/* Tier Distribution with proportion bars */}
                {([
                  { key: "gold" as const, label: "Goud", icon: <Trophy className="h-4 w-4 text-warning" />, cardClass: " border border-warning/20", textClass: "text-warning", barClass: "bg-warning" },
                  { key: "silver" as const, label: "Zilver", icon: <Medal className="h-4 w-4 text-muted-foreground" />, cardClass: " border border-border", textClass: "text-muted-foreground", barClass: "bg-muted" },
                  { key: "bronze" as const, label: "Brons", icon: <Award className="h-4 w-4 text-warning" />, cardClass: " border border-warning/20", textClass: "text-warning", barClass: "bg-warning" },
                ]).map((tier) => {
                  const count = tierStats[tier.key];
                  const pct = scopedCustomers.length > 0 ? Math.round((count / scopedCustomers.length) * 100) : 0;
                  return (
                    <div key={tier.key} className={`p-3 rounded-lg ${tier.cardClass}`}>
                      <div className="flex items-center justify-between mb-1">
                        <div className="flex items-center gap-2">
                          {tier.icon}
                          <span className="text-xs font-medium">{tier.label}</span>
                        </div>
                        <span className="text-[11px] text-muted-foreground">{pct}%</span>
                      </div>
                      <p className={`text-2xl font-bold ${tier.textClass}`}>{count}</p>
                      <div className="mt-2 h-1.5 rounded-full bg-muted/50 overflow-hidden">
                        <div className={`h-full rounded-full ${tier.barClass} transition-all duration-500`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}

                {/* Risk Alert */}
                <div className={cn(
                  "p-3 rounded-lg border",
                  trendStats.declining > 0
                    ? " border-destructive/20"
                    : " border-success/20"
                )}>
                  <div className="flex items-center gap-2 mb-1">
                    {trendStats.declining > 0 ? (
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                    ) : (
                      <TrendingUp className="h-4 w-4 text-success" />
                    )}
                    <span className="text-xs font-medium">
                      {trendStats.declining > 0 ? "Let op" : "Groei"}
                    </span>
                  </div>
                  <p className={cn(
                    "text-2xl font-bold",
                    trendStats.declining > 0 ? "text-destructive" : "text-success"
                  )}>
                    {trendStats.declining > 0 ? trendStats.declining : trendStats.growing}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {trendStats.declining > 0 ? "Dalende klanten" : "Groeiende klanten"}
                  </p>
                </div>
              </div>

              {/* Churn Risk Alert */}
              {churnCount > 0 && (
                <div className="mb-4 p-2.5 rounded-lg border border-warning/30 bg-warning/10 flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
                  <p className="text-xs text-warning">
                    <span className="font-semibold">{churnCount} klant{churnCount !== 1 ? "en" : ""}</span> met churn risico — langer inactief dan verwacht o.b.v. orderfrequentie
                  </p>
                </div>
              )}

              {/* Search & External/Internal Filter */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 mb-4">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Zoek klant..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                  />
                </div>
                {nonExternalCount > 0 && (
                  <div
                    role="group"
                    aria-label="Klantselectie"
                    className="inline-flex items-center rounded-md border bg-slate-100/90 p-0.5 dark:bg-muted/50 shrink-0"
                  >
                    <button
                      type="button"
                      aria-pressed={externalOnly}
                      onClick={() => setExternalOnly(true)}
                      className={cn(
                        "h-8 rounded-[5px] px-3 text-xs font-medium transition-colors",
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
                        "h-8 rounded-[5px] px-3 text-xs font-medium transition-colors",
                        !externalOnly
                          ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      Incl. intern & verzamel ({customers.length})
                    </button>
                  </div>
                )}
              </div>

              {/* Customer List */}
              <ScrollArea className="h-[400px] pr-4">
                <div className="space-y-2">
                  {filteredCustomers.map((customer, index) => (
                    <Popover key={customer.customer_id || index}>
                      <PopoverTrigger asChild>
                          <div className={cn(
                            "p-3 rounded-lg border cursor-pointer transition-all duration-200",
                            "hover:bg-muted/50 hover:border-primary/30 hover:shadow-sm",
                            customer.tier === "gold" && "border-l-4 border-l-yellow-500",
                            customer.tier === "silver" && "border-l-4 border-l-slate-400",
                            customer.tier === "bronze" && "border-l-4 border-l-amber-600"
                          )}>
                            <div className="flex items-start justify-between">
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 mb-1 flex-wrap">
                                  {getTierIcon(customer.tier)}
                                  <span className="font-medium truncate">
                                    {customer.customer_name}
                                  </span>
                                  {customer.entity_kind === "intern" && (
                                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 border-sol-teal/40 text-sol-teal bg-sol-teal/10">
                                      Intern (SOL)
                                    </Badge>
                                  )}
                                  {customer.entity_kind === "verzamel" && (
                                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 text-muted-foreground">
                                      Verzamel
                                    </Badge>
                                  )}
                                  <Badge
                                    variant={getTrendBadgeVariant(customer.trend)}
                                    className="text-xs h-5 gap-1"
                                  >
                                    {getTrendIcon(customer.trend)}
                                    {getTrendLabel(customer.trend)}
                                  </Badge>
                                  {customer.churnRisk && (
                                    <Badge variant="outline" className="text-xs h-5 gap-1 border-warning/50 text-warning bg-warning/10">
                                      <AlertTriangle className="h-3 w-3" />
                                      Churn risico
                                    </Badge>
                                  )}
                                </div>
                                <div className="flex items-center gap-4 text-sm text-muted-foreground">
                                  <span>{formatNumber(customer.total_cylinders, 0)} cilinders</span>
                                  {totalCylinders > 0 && (
                                    <span className="text-xs font-medium text-primary/70">
                                      {((customer.total_cylinders / totalCylinders) * 100).toFixed(1)}%
                                    </span>
                                  )}
                                  <span>•</span>
                                  <span>{customer.order_count} productieregels</span>
                                  <span>•</span>
                                  <span>Gem. {formatNumber(customer.avg_order_size, 0)}/productieregel</span>
                                </div>
                              </div>
                              {getTierBadge(customer.tier)}
                            </div>
                          </div>
                      </PopoverTrigger>
                      <PopoverContent side="left" collisionPadding={16} className="max-w-xs">
                          <div className="space-y-2">
                            <p className="font-semibold">{customer.customer_name}</p>
                            <div className="grid grid-cols-2 gap-2 text-xs">
                              <div>
                                <span className="text-muted-foreground">Eerste order:</span>
                                <p>{customer.first_order_date ? format(new Date(customer.first_order_date), "d MMM yyyy", { locale: nl }) : "-"}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Laatste order:</span>
                                <p>{customer.last_order_date ? format(new Date(customer.last_order_date), "d MMM yyyy", { locale: nl }) : "-"}</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Droogijs:</span>
                                <p>{formatNumber(customer.total_dry_ice_kg, 0)} kg</p>
                              </div>
                              <div>
                                <span className="text-muted-foreground">Tier:</span>
                                <p className="capitalize">{customer.tier}</p>
                              </div>
                            </div>
                          </div>
                      </PopoverContent>
                    </Popover>
                  ))}

                  {filteredCustomers.length === 0 && (
                    <div className="text-center py-8 text-muted-foreground">
                      <Users className="h-8 w-8 mx-auto mb-2 opacity-50" />
                      <p>Geen klanten gevonden</p>
                    </div>
                  )}
                </div>
              </ScrollArea>
            </FadeIn>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
