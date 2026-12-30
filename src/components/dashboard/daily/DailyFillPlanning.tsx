import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cylinder,
  ListFilter,
  RefreshCw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getGasColor } from "@/constants/gasColors";
import { cn } from "@/lib/utils";
import type { useLiveFillPlanData } from "@/hooks/useLiveFillPlanData";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import type { DailyLocation } from "@/lib/dailyOverview";
import type { FillPlanResult, LocFilter } from "@/lib/fillPlanning";
import { SubstitutionsBanner } from "@/components/production/SubstitutionsBanner";
import { SurplusRackAdvisorDialog } from "@/components/production/SurplusRackAdvisorDialog";
import { dailyFillLink } from "@/lib/dailyFillPlan";
import {
  formatIntakeDay,
  formatIntakeMoment,
  missedWorkdays,
} from "@/lib/fillPlanFreshness";
import {
  computeUrgencyFillList,
  type UrgencyFillItem,
  type UrgencyLevel,
} from "@/lib/fillPlanSurplusRack";

type PackageScope = "Alle" | "Cilinders" | "Bundels";

const TOP_URGENT_LIMIT = 5;
const WATCH_FALLBACK_LIMIT = 3;

const URGENCY_STYLE: Record<
  UrgencyLevel,
  {
    label: string;
    badgeClass: string;
    barClass: string;
  }
> = {
  kritiek: {
    label: "Kritiek",
    badgeClass: "border-destructive/35 bg-destructive/10 text-destructive",
    barClass: "bg-destructive",
  },
  krap: {
    label: "Krap",
    badgeClass: "border-warning/35 bg-warning/10 text-warning",
    barClass: "bg-warning",
  },
  let_op: {
    label: "Let op",
    badgeClass:
      "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky",
    barClass: "bg-sol-blue dark:bg-sol-sky",
  },
  ok: {
    label: "Op orde",
    badgeClass: "border-success/35 bg-success/10 text-success",
    barClass: "bg-success",
  },
};

function fmtDays(days: number): string {
  if (!Number.isFinite(days)) return "∞";
  if (days >= 365) return `${(days / 365).toFixed(1).replace(".", ",")} jr`;
  return `${days.toFixed(1).replace(".", ",")} d`;
}

function fmtWeekly(n: number): string {
  return n.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

function coverageBarPct(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 4;
  return Math.max(6, Math.min(100, Math.round((days / 35) * 100)));
}

/**
 * Compact overzicht van de actuele Vulprioriteit op Vandaag (zowel cilinders als bundels):
 * toont alleen de meest urgente voorraadpunten per vestiging zodat taken, ritten en
 * droogijsorders direct daaronder zichtbaar blijven.
 */
export function DailyFillPlanning({
  days,
  location,
  plan,
  query,
  now,
}: {
  days: string[];
  location: DailyLocation;
  plan: FillPlanResult;
  query: ReturnType<typeof useLiveFillPlanData>;
  now: Date;
}) {
  const [packageFilter, setPackageFilter] = useState<PackageScope>("Alle");
  const [expandedPlants, setExpandedPlants] = useState<Record<string, boolean>>({});
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogLocation, setDialogLocation] = useState<LocFilter>("Alle");

  const { config: italyConfig } = useItalyProductsSetting();
  const inputs = query.data?.fillPlanInputs ?? [];
  const primaryDay = days[0] ?? now.toISOString().slice(0, 10);

  const visibleLocations: ("Emmen" | "Tilburg")[] =
    location === "Emmen"
      ? ["Emmen"]
      : location === "Tilburg"
        ? ["Tilburg"]
        : ["Emmen", "Tilburg"];

  const overallList = useMemo(
    () =>
      computeUrgencyFillList(inputs, {
        location,
        packageFilter,
        italyConfig,
      }),
    [inputs, location, packageFilter, italyConfig],
  );

  const listByPlant = useMemo(() => {
    const empty = () => ({
      urgent: [] as UrgencyFillItem[],
      counts: { kritiek: 0, krap: 0, let_op: 0, ok: 0 } as Record<UrgencyLevel, number>,
    });
    const emmen = empty();
    const tilburg = empty();
    for (const item of overallList.urgent) {
      if (item.location === "Emmen") {
        emmen.urgent.push(item);
        emmen.counts[item.urgencyLevel]++;
      } else if (item.location === "Tilburg") {
        tilburg.urgent.push(item);
        tilburg.counts[item.urgencyLevel]++;
      }
    }
    return { Emmen: emmen, Tilburg: tilburg };
  }, [overallList]);

  const visibleSubstitutions = useMemo(
    () =>
      (plan.substitutions ?? []).filter(
        (s) =>
          (location === "Alle" || s.location === location) &&
          (packageFilter === "Alle" ||
            (packageFilter === "Bundels" ? s.isBundle : !s.isBundle)),
      ),
    [plan.substitutions, location, packageFilter],
  );

  const openAdvisor = (targetLoc: LocFilter) => {
    setDialogLocation(targetLoc);
    setDialogOpen(true);
  };

  return (
    <section
      aria-label="Vulprioriteit"
      className="space-y-3 rounded-md border border-border/90 border-t-[2.5px] border-t-[#1c4a81] dark:border-t-sol-sky bg-muted/45 p-3.5 sm:p-4 dark:bg-muted/20"
    >
      {/* Compacte kopregel + snelfilter cilinders/bundels + acties */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-[0.03em] text-[#1c4a81] dark:text-white sm:text-[15px]">
              <Cylinder className="h-4 w-4 text-primary shrink-0" aria-hidden="true" />
              <span>Vulprioriteit</span>
              <span className="sol-deco ml-0.5" aria-hidden="true" />
            </h3>
            <span className="rounded-full border border-border bg-background/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
              Actuele voorraaddekking
            </span>
            {query.data && (
              <div className="hidden sm:flex flex-wrap items-center gap-1">
                {overallList.counts.kritiek > 0 && (
                  <Badge
                    variant="outline"
                    className="px-1.5 py-0 text-[11px] font-semibold tabular-nums border-destructive/35 bg-destructive/10 text-destructive"
                  >
                    {overallList.counts.kritiek} kritiek
                  </Badge>
                )}
                {overallList.counts.krap > 0 && (
                  <Badge
                    variant="outline"
                    className="px-1.5 py-0 text-[11px] font-semibold tabular-nums border-warning/35 bg-warning/10 text-warning"
                  >
                    {overallList.counts.krap} krap
                  </Badge>
                )}
              </div>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Meest urgente cilinders en bundels op basis van actuele voorraad en 12-wekenafname (excl. extern besteld).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
          <div
            role="group"
            aria-label="Verpakkingstype vulprioriteit"
            className="inline-flex rounded-md border border-border bg-background p-0.5 gap-0.5"
          >
            {(
              [
                { value: "Alle", label: "Alles" },
                { value: "Cilinders", label: "Cilinders" },
                { value: "Bundels", label: "Bundels" },
              ] as const
            ).map((opt) => {
              const active = packageFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPackageFilter(opt.value)}
                  className={cn(
                    "rounded px-2 py-1 text-xs font-semibold transition-colors",
                    active
                      ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {query.data && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 bg-background px-2.5 text-xs"
              onClick={() => openAdvisor(location)}
            >
              <ListFilter className="h-3.5 w-3.5" aria-hidden="true" />
              Volledige lijst ({overallList.urgent.length})
            </Button>
          )}

          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-7 gap-1 bg-background px-2.5 text-xs"
          >
            <Link to={dailyFillLink(primaryDay, location)}>
              Vulplanning
              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 bg-background px-2 text-xs"
            disabled={query.isFetching}
            onClick={() => query.reload()}
            aria-label="Vulprioriteit vernieuwen"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", query.isFetching && "animate-spin")} />
            <span className="hidden xl:inline">Vernieuwen</span>
          </Button>
        </div>
      </div>

      {query.isLoading && !query.data ? (
        <Skeleton className="h-24 w-full" aria-label="Vulprioriteit laden" />
      ) : !query.data ? (
        <p role="alert" className="text-sm text-destructive">
          Vulprioriteit kon niet worden geladen. Probeer het opnieuw met Vernieuwen.
        </p>
      ) : (
        <>
          {(query.error || query.monitoringError) && (
            <p role="alert" className="text-xs text-destructive">
              {query.error
                ? "Verversen van de vulprioriteit is mislukt; de getoonde cijfers zijn mogelijk niet actueel."
                : "De automatische controle is mislukt; vernieuw de vulprioriteit om de cijfers te controleren."}
            </p>
          )}

          <SubstitutionsBanner substitutions={visibleSubstitutions} compact />

          <div
            className={cn(
              "grid items-start gap-2.5",
              visibleLocations.length > 1 && "lg:grid-cols-2",
            )}
          >
            {visibleLocations.map((plant) => {
              const plantList = listByPlant[plant];
              const isEmmen = plant === "Emmen";
              const intake = query.data?.intake?.locations.find(
                (entry) => entry.location === plant,
              );
              const stock = query.data?.stock;
              const behind = intake?.lastDeliveryDate
                ? missedWorkdays(intake.lastDeliveryDate, now)
                : 0;

              // Primair: Kritiek (<14 d) en Krap (14–21 d). Als alles ≥21 d staat, toon max. 3 'Let op' (<35 d).
              const urgentItems = plantList.urgent.filter(
                (i) => i.urgencyLevel === "kritiek" || i.urgencyLevel === "krap",
              );
              const watchItems = plantList.urgent.filter(
                (i) => i.urgencyLevel === "let_op",
              );
              const usingWatchFallback =
                urgentItems.length === 0 && watchItems.length > 0;
              const pool: UrgencyFillItem[] = usingWatchFallback
                ? watchItems.slice(0, WATCH_FALLBACK_LIMIT)
                : urgentItems;

              const isExpanded = !!expandedPlants[plant];
              const shownItems = isExpanded ? pool : pool.slice(0, TOP_URGENT_LIMIT);
              const hiddenUrgentCount = Math.max(0, pool.length - shownItems.length);

              return (
                <article
                  key={plant}
                  aria-label={`Vulprioriteit ${plant}`}
                  className={cn(
                    "min-w-0 rounded-md border border-border/90 border-t-[3px] bg-card px-3.5 py-3 shadow-[0_1px_2px_rgba(15,35,66,0.04)] space-y-2.5",
                    isEmmen ? "border-t-plant-emmen" : "border-t-plant-tilburg",
                  )}
                >
                  {/* Vestigingskop */}
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "h-2.5 w-2.5 rounded-full shrink-0",
                          isEmmen ? "bg-plant-emmen" : "bg-plant-tilburg",
                        )}
                        aria-hidden="true"
                      />
                      <h4 className="text-sm font-semibold">{plant}</h4>
                      {plantList.counts.kritiek > 0 && (
                        <Badge
                          variant="outline"
                          className="px-1.5 py-0 text-[11px] font-semibold tabular-nums border-destructive/35 bg-destructive/10 text-destructive"
                        >
                          {plantList.counts.kritiek} kritiek
                        </Badge>
                      )}
                      {plantList.counts.krap > 0 && (
                        <Badge
                          variant="outline"
                          className="px-1.5 py-0 text-[11px] font-semibold tabular-nums border-warning/35 bg-warning/10 text-warning"
                        >
                          {plantList.counts.krap} krap
                        </Badge>
                      )}
                      {plantList.counts.kritiek === 0 &&
                        plantList.counts.krap === 0 &&
                        plantList.counts.let_op > 0 && (
                          <Badge
                            variant="outline"
                            className="px-1.5 py-0 text-[11px] font-medium tabular-nums border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky"
                          >
                            {plantList.counts.let_op} let op (21–35 d)
                          </Badge>
                        )}
                      {plantList.counts.kritiek === 0 &&
                        plantList.counts.krap === 0 &&
                        plantList.counts.let_op === 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Op orde
                          </span>
                        )}
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground print:hidden"
                      onClick={() => openAdvisor(plant)}
                    >
                      Alle {plantList.urgent.length} →
                    </Button>
                  </div>

                  {behind > 0 && (
                    <p className="flex items-center gap-1.5 rounded border border-warning/40 bg-warning/10 px-2 py-1 text-[11px] font-medium text-warning">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Afname loopt {behind} {behind === 1 ? "werkdag" : "werkdagen"} achter; voorraaddekking kan te ruim lijken.
                    </p>
                  )}

                  {/* Compacte prioriteitsregels */}
                  {shownItems.length === 0 ? (
                    <p className="py-1 text-xs text-muted-foreground">
                      Geen urgente producten onder 35 dagen voorraaddekking.
                    </p>
                  ) : (
                    <ul className="divide-y rounded-md border bg-background overflow-hidden">
                      {shownItems.map((item, idx) => {
                        const meta = URGENCY_STYLE[item.urgencyLevel];
                        const stockUnit = item.isBundle ? "bdl" : "st";
                        return (
                          <li
                            key={item.key}
                            title={`Voorraad: ${item.stockNow} · Afname: ${fmtWeekly(item.weeklyDemand)}/wk · +${item.stepSize} → ${fmtDays(item.coverageAfterOneStep)}`}
                            className={cn(
                              "flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs",
                              idx % 2 === 1 && "bg-slate-50/80 dark:bg-muted/20",
                            )}
                          >
                            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "px-1.5 py-0 text-[10px] font-semibold shrink-0",
                                  meta.badgeClass,
                                )}
                              >
                                {meta.label}
                              </Badge>
                              <span
                                className="h-2 w-2 shrink-0 rounded-full ring-1 ring-black/10"
                                style={{
                                  backgroundColor: getGasColor(item.product, "#1c4a81"),
                                }}
                                aria-hidden="true"
                              />
                              <span className="font-medium text-foreground truncate max-w-[14rem] sm:max-w-none">
                                {item.product}
                              </span>
                              <span
                                className={cn(
                                  "inline-flex shrink-0 items-center rounded border px-1.5 py-0 text-[11px] font-medium",
                                  item.isBundle
                                    ? "border-sol-coral/35 bg-sol-coral/10 text-[#b5411f] dark:border-sol-coral/40 dark:bg-sol-coral/20 dark:text-[#fdba74]"
                                    : "border-slate-200 bg-slate-100 text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground",
                                )}
                              >
                                {item.packageBadge}
                              </span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "px-1.5 py-0 text-[10px] font-semibold tabular-nums shrink-0",
                                  item.pressure === "300"
                                    ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                                    : "border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky",
                                )}
                              >
                                {item.pressure} bar
                              </Badge>
                            </div>

                            <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                              <span
                                className={cn(
                                  "text-[11px]",
                                  item.stockNow <= 0
                                    ? "font-semibold text-destructive"
                                    : "text-muted-foreground",
                                )}
                              >
                                vrd{" "}
                                <strong
                                  className={cn(
                                    item.stockNow <= 0
                                      ? "text-destructive"
                                      : "text-foreground",
                                  )}
                                >
                                  {item.stockNow}
                                </strong>
                                {item.isBundle ? ` ${stockUnit}` : ""}
                              </span>
                              <span className="hidden sm:inline text-[11px] text-muted-foreground">
                                {fmtWeekly(item.weeklyDemand)}/wk
                              </span>
                              <div className="w-14 text-right space-y-0.5">
                                <span className="block text-xs font-semibold text-foreground leading-none">
                                  {fmtDays(item.coverageDays)}
                                </span>
                                <div
                                  className="h-1 w-full overflow-hidden rounded-full bg-muted"
                                  aria-hidden="true"
                                >
                                  <div
                                    className={cn("h-full rounded-full", meta.barClass)}
                                    style={{ width: `${coverageBarPct(item.coverageDays)}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  {/* Compacte voettekst per vestiging */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-muted-foreground">
                    <span>
                      Voorraad {stock?.loadedAt ? formatIntakeMoment(stock.loadedAt) : "onbekend"} · Afname{" "}
                      {intake?.lastDeliveryDate
                        ? `t/m ${formatIntakeDay(intake.lastDeliveryDate)}`
                        : "niet geladen"}
                    </span>
                    <div className="flex items-center gap-1.5 print:hidden">
                      {pool.length > TOP_URGENT_LIMIT && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedPlants((prev) => ({
                              ...prev,
                              [plant]: !isExpanded,
                            }))
                          }
                          className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="h-3 w-3" />
                              Top {TOP_URGENT_LIMIT} tonen
                            </>
                          ) : (
                            <>
                              <ChevronDown className="h-3 w-3" />
                              +{hiddenUrgentCount} urgente tonen
                            </>
                          )}
                        </button>
                      )}
                      <Link
                        to={dailyFillLink(primaryDay, plant)}
                        className="font-medium text-muted-foreground hover:text-foreground hover:underline"
                      >
                        Vulplanning
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {dialogOpen && (
        <SurplusRackAdvisorDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          inputs={inputs}
          initialLocation={dialogLocation}
          initialPackageFilter={packageFilter}
          italyConfig={italyConfig}
        />
      )}
    </section>
  );
}
