import { ReportExcelButton, ReportSlot } from "./ReportHeader";
import { reportChange as excelChange } from "@/lib/reportPresentation";
import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { TrendingUp, TrendingDown, Users, Flame, Container, ChevronDown, ChevronUp, ArrowUpDown, Search } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { cn, formatNumber, normalizeDatum } from "@/lib/utils";
import { buildExcludedProductNames, isProductionProductExcluded } from "@/lib/gasTypeUtils";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { mapProductionLocation, matchesPressureFilter, type PressureFilter } from "@/lib/productionMetrics";
import { fetchCachedGasPackages, fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";
import { classifyReportCustomer, normalizeKlant, type CustomerEntityKind } from "@/lib/customerNormalize";
import { format, subYears, differenceInCalendarDays } from "date-fns";
import { nl } from "date-fns/locale";

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

interface YoYInsightsProps {
  location: ProductionLocation;
  refreshKey?: number;
  dateRange?: { from: Date; to: Date };
  year?: number;
  hideDigital?: boolean;
  hideExternal?: boolean;
  hasDigitalTypes?: boolean;
  pressureFilter?: PressureFilter;
}

interface Row {
  Datum: string;
  Locatie: string;
  Product: string;
  Capaciteit: number | string | null;
  Aantal: number;
  Klant: string;
  Druk?: number | string | null;
}

interface DeltaRow {
  key: string;
  label: string;
  current: number;
  previous: number;
  delta: number;
  pct: number;
  /** Share of current period total volume (0–1) */
  share: number;
}

type SortMode = "pct" | "abs";

const MIN_VOLUME_DEFAULT = 50;

function bucketCapacity(cap: number | string | null | undefined): string {
  const n = Number(cap);
  if (!isFinite(n) || n <= 0) return "Onbekend";
  if (n <= 5) return "≤ 5L";
  if (n <= 10) return "10L";
  if (n <= 20) return "20L";
  if (n <= 50) return "50L";
  return `${n}L (bundel)`;
}

function buildDelta(
  curr: Map<string, number>,
  prev: Map<string, number>,
): DeltaRow[] {
  const keys = new Set<string>([...curr.keys(), ...prev.keys()]);
  const currTotal = Array.from(curr.values()).reduce((a, b) => a + b, 0);
  const out: DeltaRow[] = [];
  for (const k of keys) {
    const c = curr.get(k) || 0;
    const p = prev.get(k) || 0;
    const d = c - p;
    const pct = p > 0 ? (d / p) * 100 : c > 0 ? 100 : 0;
    const share = currTotal > 0 ? c / currTotal : 0;
    out.push({ key: k, label: k, current: c, previous: p, delta: d, pct, share });
  }
  return out;
}

export function YoYInsights({
  location,
  refreshKey = 0,
  dateRange,
  year,
  hideDigital = false,
  hideExternal = false,
  hasDigitalTypes = false,
  pressureFilter = "all",
}: YoYInsightsProps) {
  const { config: italyConfig } = useItalyProductsSetting();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [rowsCurrent, setRowsCurrent] = useState<Row[]>([]);
  const [rowsPrevious, setRowsPrevious] = useState<Row[]>([]);
  const [isExpanded, setIsExpanded] = useState(true);
  const [tab, setTab] = useState<"klanten" | "gas" | "capaciteit">("klanten");
  const [sortMode, setSortMode] = useState<SortMode>("abs");
  const [search, setSearch] = useState("");
  const [minVol, setMinVol] = useState<number>(MIN_VOLUME_DEFAULT);
  const [showAll, setShowAll] = useState(false);
  const [externalOnly, setExternalOnly] = useState(true);
  const [periodMode, setPeriodMode] = useState<"ytd" | "selection" | "full">(
    dateRange ? "selection" : "ytd",
  );

  // Switch to "selection" automatically when the page-level dateRange changes
  useEffect(() => {
    if (dateRange) setPeriodMode("selection");
  }, [dateRange?.from?.getTime(), dateRange?.to?.getTime()]);

  // Determine current period based on mode
  const today = new Date();
  const baseYear = year ?? today.getFullYear();
  let currentFrom: Date;
  let currentTo: Date;
  if (periodMode === "selection" && dateRange) {
    currentFrom = dateRange.from;
    currentTo = dateRange.to;
  } else if (periodMode === "full") {
    currentFrom = new Date(baseYear, 0, 1);
    currentTo = new Date(baseYear, 11, 31);
  } else {
    // YTD: 1 jan t/m vandaag
    currentFrom = new Date(baseYear, 0, 1);
    currentTo = today;
  }
  const prevFrom = subYears(currentFrom, 1);
  const prevTo = subYears(currentTo, 1);

  const fromDate = format(currentFrom, "yyyy-MM-dd");
  const toDate = format(currentTo, "yyyy-MM-dd");
  const prevFromDate = format(prevFrom, "yyyy-MM-dd");
  const prevToDate = format(prevTo, "yyyy-MM-dd");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(false);
    (async () => {
      try {
        const locationParam = location === "all" ? null : location;
        const [digitalNames, pkgRows] = await Promise.all([
          buildExcludedProductNames(hideDigital, hideExternal, italyConfig),
          fetchCachedGasPackages({ refreshKey }),
        ]);
        const pkgMap = new Map<number, { mult: number; unitCap: number }>();
        for (const p of pkgRows || []) {
          if (p.is_active === false) continue;
          const cap = Number(p.bundle_capacity_liters);
          const mult = Math.max(1, Number(p.cylinders_per_pack) || 1);
          const unitCap = Math.max(1, Number(p.single_cylinder_liters) || 50);
          if (cap > 0) pkgMap.set(cap, { mult, unitCap });
        }

        const fetchRange = async (f: string, t: string): Promise<Row[]> => {
          const data = await fetchCachedProductiePeriodAgg(f, t, { refreshKey });
          return ((data as Row[]) || []).filter((row) => {
            if (locationParam) {
              const loc = mapProductionLocation(row.Locatie);
              if (loc !== locationParam) return false;
            }
            if (isProductionProductExcluded(row.Product, digitalNames, hideExternal, italyConfig)) return false;
            if (!matchesPressureFilter(row, pressureFilter)) return false;
            return true;
          });
        };

        // Map bundle capacity to its single-cylinder capacity without multiplying Aantal:
        // public."Productie"."Aantal" is already converted to individual cylinders during sync.
        const expand = (rows: Row[]): Row[] =>
          rows.map((r) => {
            const rawCap = Number(r.Capaciteit);
            const aantal = Number(r.Aantal) || 0;
            const m = pkgMap.get(rawCap);
            if (!m) return { ...r, Aantal: aantal, Capaciteit: rawCap };
            return { ...r, Capaciteit: m.unitCap, Aantal: aantal };
          });

        const [curr, prev] = await Promise.all([
          fetchRange(fromDate, toDate),
          fetchRange(prevFromDate, prevToDate),
        ]);
        if (cancelled) return;
        setRowsCurrent(expand(curr));
        setRowsPrevious(expand(prev));
      } catch (e) {
        console.error("[YoYInsights] fetch error", e);
      setLoadError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, refreshKey, fromDate, toDate, hideDigital, hideExternal, italyConfig, pressureFilter]);

  // Aggregations
  const agg = useMemo(() => {
    const groupBy = (rows: Row[], pick: (r: Row) => string) => {
      const m = new Map<string, number>();
      for (const r of rows) {
        const k = pick(r) || "Onbekend";
        m.set(k, (m.get(k) || 0) + (Number(r.Aantal) || 0));
      }
      return m;
    };
    // Klanten: group by normalized name, but keep the most-frequent original spelling as display label
    const groupKlanten = (rows: Row[]) => {
      const m = new Map<string, number>();
      const labelVotes = new Map<string, Map<string, number>>();
      for (const r of rows) {
        const original = (r.Klant || "Onbekend").trim() || "Onbekend";
        const key = normalizeKlant(original);
        const aantal = Number(r.Aantal) || 0;
        m.set(key, (m.get(key) || 0) + aantal);
        let votes = labelVotes.get(key);
        if (!votes) {
          votes = new Map();
          labelVotes.set(key, votes);
        }
        votes.set(original, (votes.get(original) || 0) + aantal);
      }
      return { totals: m, labelVotes };
    };
    const kc = groupKlanten(rowsCurrent);
    const kp = groupKlanten(rowsPrevious);
    // Build display label per normalized key: highest combined volume wins
    const klantenLabel = new Map<string, string>();
    const allKeys = new Set<string>([...kc.totals.keys(), ...kp.totals.keys()]);
    for (const key of allKeys) {
      const combined = new Map<string, number>();
      for (const [lbl, v] of kc.labelVotes.get(key) || []) {
        combined.set(lbl, (combined.get(lbl) || 0) + v);
      }
      for (const [lbl, v] of kp.labelVotes.get(key) || []) {
        combined.set(lbl, (combined.get(lbl) || 0) + v);
      }
      let bestLabel = key;
      let bestVol = -1;
      for (const [lbl, v] of combined) {
        if (v > bestVol) {
          bestVol = v;
          bestLabel = lbl;
        }
      }
      klantenLabel.set(key, bestLabel);
    }
    return {
      klanten: {
        curr: kc.totals,
        prev: kp.totals,
        labels: klantenLabel,
      },
      gas: {
        curr: groupBy(rowsCurrent, (r) => r.Product),
        prev: groupBy(rowsPrevious, (r) => r.Product),
        labels: null as Map<string, string> | null,
      },
      capaciteit: {
        curr: groupBy(rowsCurrent, (r) => bucketCapacity(r.Capaciteit)),
        prev: groupBy(rowsPrevious, (r) => bucketCapacity(r.Capaciteit)),
        labels: null as Map<string, string> | null,
      },
    };
  }, [rowsCurrent, rowsPrevious]);

  const totals = useMemo(() => {
    const sum = (m: Map<string, number>) => Array.from(m.values()).reduce((a, b) => a + b, 0);
    const c = sum(agg.klanten.curr);
    const p = sum(agg.klanten.prev);
    return { c, p, delta: c - p, pct: p > 0 ? ((c - p) / p) * 100 : 0 };
  }, [agg]);

  const active = agg[tab];
  const deltas = useMemo(() => {
    const d = buildDelta(active.curr, active.prev);
    // Apply display labels (e.g. canonical klant name)
    const labeled = active.labels
      ? d.map((r) => ({ ...r, label: active.labels!.get(r.key) ?? r.label }))
      : d;
    const customerScoped =
      tab === "klanten" && externalOnly
        ? labeled.filter((row) => classifyReportCustomer(row.label) === "extern")
        : labeled;
    // For capacity tab keep all buckets; for others apply min volume filter
    const filtered = tab === "capaciteit"
      ? customerScoped
      : customerScoped.filter((row) => Math.max(row.current, row.previous) >= minVol);
    const searched = search
      ? filtered.filter((r) => r.label.toLowerCase().includes(search.toLowerCase()))
      : filtered;
    return searched;
  }, [active, tab, externalOnly, minVol, search]);

  const risers = useMemo(() => {
    const positive = deltas.filter((d) => d.delta > 0);
    return [...positive].sort((a, b) =>
      sortMode === "pct" ? b.pct - a.pct : b.delta - a.delta,
    );
  }, [deltas, sortMode]);

  const fallers = useMemo(() => {
    const negative = deltas.filter((d) => d.delta < 0);
    return [...negative].sort((a, b) =>
      sortMode === "pct" ? a.pct - b.pct : a.delta - b.delta,
    );
  }, [deltas, sortMode]);

  const periodDays = Math.max(1, differenceInCalendarDays(currentTo, currentFrom) + 1);
  const fmtRange = (a: Date, b: Date) =>
    `${format(a, "d MMM yyyy", { locale: nl })} - ${format(b, "d MMM yyyy", { locale: nl })}`;
  const periodLabel =
    periodMode === "full"
      ? `${currentFrom.getFullYear()}`
      : periodMode === "ytd"
      ? `YTD ${currentFrom.getFullYear()} (t/m ${format(currentTo, "d MMM", { locale: nl })})`
      : fmtRange(currentFrom, currentTo);
  const prevPeriodLabel =
    periodMode === "full"
      ? `${prevFrom.getFullYear()}`
      : periodMode === "ytd"
      ? `YTD ${prevFrom.getFullYear()} (t/m ${format(prevTo, "d MMM", { locale: nl })})`
      : fmtRange(prevFrom, prevTo);

  const formatPct = (p: number) => {
    if (!isFinite(p)) return "—";
    if (p > 999) return ">+999%";
    if (p < -999) return "<-999%";
    return `${p >= 0 ? "+" : ""}${p.toFixed(0)}%`;
  };

  const renderRow = (r: DeltaRow, kind: "up" | "down") => {
    const positive = kind === "up";
    const maxBar = Math.max(r.current, r.previous, 1);
    const sharePct = (r.share * 100).toFixed(r.share >= 0.1 ? 0 : 1);
    return (
      <div
        key={r.key}
        className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-muted/30 hover:bg-muted/50 transition-colors"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <p className="font-medium text-sm truncate flex-1">{r.label}</p>
            {tab === "klanten" && (() => {
              const kind: CustomerEntityKind = classifyReportCustomer(r.label);
              if (kind === "intern") {
                return (
                  <Badge variant="outline" className="text-[9px] h-4 px-1 border-sol-teal/40 text-sol-teal bg-sol-teal/10 shrink-0">
                    Intern
                  </Badge>
                );
              }
              if (kind === "verzamel") {
                return (
                  <Badge variant="outline" className="text-[9px] h-4 px-1 text-muted-foreground shrink-0">
                    Verzamel
                  </Badge>
                );
              }
              return null;
            })()}
            <span
              className="text-[10px] text-muted-foreground shrink-0 tabular-nums"
              title="Aandeel in totaal volume huidige periode"
            >
              {sharePct}%
            </span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-0.5">
            <span>{formatNumber(r.previous, 0)}</span>
            <span>→</span>
            <span className="text-foreground font-medium">{formatNumber(r.current, 0)}</span>
          </div>
          <div className="mt-1.5 flex gap-1 h-1 rounded-full overflow-hidden bg-muted/40">
            <div
              className="bg-muted-foreground/40"
              style={{ width: `${(r.previous / maxBar) * 100}%` }}
            />
          </div>
          <div className="mt-1 flex gap-1 h-1.5 rounded-full overflow-hidden bg-muted/40">
            <div
              className={positive ? "bg-success" : "bg-destructive"}
              style={{ width: `${(r.current / maxBar) * 100}%` }}
            />
          </div>
        </div>
        <div className="text-right shrink-0">
          <Badge
            variant={positive ? "default" : "destructive"}
            className={cn(
              "text-xs font-semibold",
              positive && "bg-success text-success-foreground hover:bg-success/90",
            )}
          >
            {positive ? (
              <TrendingUp className="h-3 w-3 mr-1" />
            ) : (
              <TrendingDown className="h-3 w-3 mr-1" />
            )}
            {formatPct(r.pct)}
          </Badge>
          <p className={cn("text-[11px] mt-1", positive ? "text-success" : "text-destructive")}>
            {r.delta >= 0 ? "+" : ""}
            {formatNumber(r.delta, 0)}
          </p>
        </div>
      </div>
    );
  };

  const topN = showAll ? 1000 : 5;

  return (
    <Collapsible open={isExpanded} onOpenChange={setIsExpanded}>
      <Card className="overflow-hidden">
        <CollapsibleTrigger asChild>
          <CardHeader className="pb-3 cursor-pointer hover:bg-muted/30 transition-colors">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-lg flex items-center gap-2 flex-wrap">
                  Ontwikkeling t.o.v. vorig jaar
                  <Badge variant="outline" className="text-xs">
                    {periodLabel} t.o.v. {prevPeriodLabel}
                  </Badge>
                  {hideDigital && hasDigitalTypes && (
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-border text-muted-foreground bg-muted font-normal"
                    >
                      Alleen fysiek
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription>
                  Stijgers en dalers t.o.v. dezelfde periode vorig jaar in cilinder-equivalenten (bundels herleid naar hun onderliggende cilindermaat).
                </CardDescription>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                {!loading && (
                  <div className="text-right">
                    <p className="text-lg font-bold">
                      {formatNumber(totals.c, 0)}{" "}
                      <span className="text-xs text-muted-foreground font-normal">
                        t.o.v. {formatNumber(totals.p, 0)}
                      </span>
                    </p>
                    <Badge
                      variant={totals.delta >= 0 ? "default" : "destructive"}
                      className={cn(
                        "text-xs",
                        totals.delta >= 0 && "bg-success text-success-foreground hover:bg-success/90",
                      )}
                    >
                      {totals.delta >= 0 ? (
                        <TrendingUp className="h-3 w-3 mr-1" />
                      ) : (
                        <TrendingDown className="h-3 w-3 mr-1" />
                      )}
                      {formatPct(totals.pct)} ({totals.delta >= 0 ? "+" : ""}
                      {formatNumber(totals.delta, 0)})
                    </Badge>
                  </div>
                )}
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                  {isExpanded ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-0 space-y-4">
            <ReportSlot name="actions">
              <ReportExcelButton
                filename={`klanten-ontwikkeling-${tab}.xlsx`}
                getData={() => ({
                  title: tab === "klanten" ? "Ontwikkeling per klant" : tab === "gas" ? "Ontwikkeling per gastype" : "Ontwikkeling per cilinderinhoud",
                  subtitle: `${periodLabel} t.o.v. ${prevPeriodLabel}`,
                  columns: [
                    { header: tab === "klanten" ? "Klant" : tab === "gas" ? "Gastype" : "Inhoud", key: "naam", width: 32 },
                    { header: "Huidige periode", key: "huidig", width: 16 },
                    { header: "Vergelijkingsperiode", key: "vorig", width: 20 },
                    { header: "Verschil", key: "verschil", width: 12 },
                    { header: "Verschil (%)", key: "procent", width: 14 },
                  ],
                  rows: deltas.map((row) => ({
                    naam: row.label,
                    huidig: row.current,
                    vorig: row.previous,
                    verschil: row.delta,
                    procent: excelChange(row.current, row.previous),
                  })),
                })}
              />
            </ReportSlot>
            <Tabs value={tab} onValueChange={(v) => setTab(v as any)}>
              <div className="flex flex-wrap items-center gap-3 justify-between">
                <TabsList className="bg-muted">
                  <TabsTrigger value="klanten" className="gap-2">
                    <Users className="h-4 w-4" />
                    Klanten
                  </TabsTrigger>
                  <TabsTrigger value="gas" className="gap-2">
                    <Flame className="h-4 w-4" />
                    Gassoort
                  </TabsTrigger>
                  <TabsTrigger value="capaciteit" className="gap-2">
                    <Container className="h-4 w-4" />
                    Capaciteit
                  </TabsTrigger>
                </TabsList>
                <div className="flex items-center gap-2 flex-wrap">
                  {tab === "klanten" && (
                    <div className="flex rounded-md border bg-muted/30 text-xs">
                      <button
                        type="button"
                        onClick={() => setExternalOnly(true)}
                        className={cn(
                          "px-2 py-1 rounded-l-md transition-colors",
                          externalOnly
                            ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                            : "hover:bg-muted",
                        )}
                      >
                        Externe klanten
                      </button>
                      <button
                        type="button"
                        onClick={() => setExternalOnly(false)}
                        className={cn(
                          "px-2 py-1 rounded-r-md transition-colors",
                          !externalOnly
                            ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                            : "hover:bg-muted",
                        )}
                      >
                        Incl. intern
                      </button>
                    </div>
                  )}
                  {tab !== "capaciteit" && (
                    <>
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Zoek..."
                          className="h-8 w-40 pl-7 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <span>Min. cilinders:</span>
                        <Input
                          type="number"
                          value={minVol}
                          onChange={(e) => setMinVol(Math.max(0, Number(e.target.value) || 0))}
                          className="h-8 w-16 text-xs"
                        />
                      </div>
                    </>
                  )}
                  <div className="flex rounded-md border bg-muted/30 text-xs">
                    {([
                      { k: "ytd" as const, label: "T/m vandaag", disabled: false },
                      { k: "full" as const, label: "Heel jaar", disabled: false },
                      { k: "selection" as const, label: "Selectie", disabled: !dateRange },
                    ]).map((opt, i, arr) => (
                      <button
                        key={opt.k}
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => setPeriodMode(opt.k)}
                        className={cn(
                          "px-2 py-1 transition-colors",
                          i === 0 && "rounded-l-md",
                          i === arr.length - 1 && "rounded-r-md",
                          periodMode === opt.k
                            ? "bg-primary text-primary-foreground"
                            : opt.disabled
                            ? "opacity-40 cursor-not-allowed"
                            : "hover:bg-muted",
                        )}
                        title={opt.disabled ? "Kies eerst een datumbereik bovenaan de pagina" : undefined}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex rounded-md border bg-muted/30 text-xs">
                    <button
                      type="button"
                      onClick={() => setSortMode("abs")}
                      className={cn(
                        "px-2 py-1 rounded-l-md transition-colors",
                        sortMode === "abs"
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-muted",
                      )}
                    >
                      Δ abs
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortMode("pct")}
                      className={cn(
                        "px-2 py-1 rounded-r-md transition-colors",
                        sortMode === "pct"
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-muted",
                      )}
                    >
                      Δ %
                    </button>
                  </div>
                </div>
              </div>

              <TabsContent value={tab} className="mt-4">
                {loading ? (
                  <div className="space-y-2">
                    {Array.from({ length: 6 }).map((_, i) => (
                      <div key={i} className="h-16 bg-muted/30 rounded-lg animate-pulse" />
                    ))}
                  </div>
                ) : deltas.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-6">
                    Geen vergelijkbare data in deze periode
                  </p>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 mb-1">
                        <TrendingUp className="h-4 w-4 text-success" />
                        <h4 className="text-sm font-semibold">
                          Top stijgers{" "}
                          <span className="text-xs text-muted-foreground font-normal">
                            ({risers.length})
                          </span>
                        </h4>
                      </div>
                      {risers.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic py-2">Geen stijgers</p>
                      ) : (
                        risers.slice(0, topN).map((r) => renderRow(r, "up"))
                      )}
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 mb-1">
                        <TrendingDown className="h-4 w-4 text-destructive" />
                        <h4 className="text-sm font-semibold">
                          Top dalers{" "}
                          <span className="text-xs text-muted-foreground font-normal">
                            ({fallers.length})
                          </span>
                        </h4>
                      </div>
                      {fallers.length === 0 ? (
                        <p className="text-xs text-muted-foreground italic py-2">Geen dalers</p>
                      ) : (
                        fallers.slice(0, topN).map((r) => renderRow(r, "down"))
                      )}
                    </div>
                  </div>
                )}

                {!loading && deltas.length > 10 && (
                  <div className="mt-3 text-center">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowAll((s) => !s)}
                    >
                      {showAll ? "Toon top 5" : `Toon alles (${deltas.length})`}
                    </Button>
                  </div>
                )}

                {!loading && deltas.length > 0 && (() => {
                  const top5Up = risers.slice(0, 5).reduce((a, b) => a + b.delta, 0);
                  const top5Down = fallers.slice(0, 5).reduce((a, b) => a + b.delta, 0);
                  const netto = totals.delta;
                  const rest = netto - top5Up - top5Down;
                  return (
                    <div className="mt-3 p-3 rounded-lg bg-muted/20 border border-border/40 text-xs space-y-1.5">
                      <p className="font-medium text-foreground">Bijdrage-samenvatting</p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-muted-foreground">
                        <span>
                          Top 5 stijgers:{" "}
                          <span className="text-success font-medium">
                            {top5Up >= 0 ? "+" : ""}{formatNumber(top5Up, 0)}
                          </span>
                        </span>
                        <span>
                          Top 5 dalers:{" "}
                          <span className="text-destructive font-medium">
                            {formatNumber(top5Down, 0)}
                          </span>
                        </span>
                        <span>
                          Overige beweging:{" "}
                          <span className={cn("font-medium", rest >= 0 ? "text-success" : "text-destructive")}>
                            {rest >= 0 ? "+" : ""}{formatNumber(rest, 0)}
                          </span>
                        </span>
                      </div>
                      <p className="text-muted-foreground/80">
                        Totaal verschil: <span className={cn("font-semibold", netto >= 0 ? "text-success" : "text-destructive")}>
                          {netto >= 0 ? "+" : ""}{formatNumber(netto, 0)}
                        </span> cilinders ({formatPct(totals.pct)})
                      </p>
                    </div>
                  );
                })()}

                <p className="text-[11px] text-muted-foreground mt-3 italic">
                  Periode: {periodDays} dagen. Bundels worden uitgesplitst naar individuele
                  cilinders (bv. 800L = 16×50L).
                </p>
              </TabsContent>
            </Tabs>
          </CardContent>
        </CollapsibleContent>
      </Card>
    </Collapsible>
  );
}
