import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, ChevronUp, Clock, Factory, Layers, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getGasColor } from "@/constants/gasColors";
import { cn } from "@/lib/utils";
import type { useLiveFillPlanData } from "@/hooks/useLiveFillPlanData";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useInterchangeableSetting } from "@/hooks/useInterchangeableSetting";
import { useLeadTimeSetting } from "@/hooks/useLeadTimeSetting";
import { useMinStockSetting } from "@/hooks/useMinStockSetting";
import type { DailyLocation } from "@/lib/dailyOverview";
import { isItalyOrderedProduct } from "@/lib/fillPlanItaly";
import { resolveEffectiveMinStockMap } from "@/lib/fillPlanMinStock";
import { filterFillPlan, type FillPlanDayProductItem, type FillPlanResult } from "@/lib/fillPlanning";
import { SubstitutionsBanner } from "@/components/production/SubstitutionsBanner";
import { computeDailyFillPlan, dailyFillLink, dailyFillLocations } from "@/lib/dailyFillPlan";
import {
  cleanFillProductName,
  containerUnitWord,
  detectFillPlanPressure,
  fillRackCount,
  type FillWorkGroupKey,
  formatFillWorkParts,
  formatLeadTimeDemandNote,
  formatPackageBadge,
  formatTilburgDemandNote,
  formatWorkdayLeadLabel,
  groupFillItemsByWork,
  rackWord,
  shortageAfterDemand,
  summarizeFillWork,
  type UnitTotals,
  unitWord,
} from "@/lib/fillPlanPresentation";
import { formatIntakeDay, formatIntakeMoment, missedWorkdays } from "@/lib/fillPlanFreshness";
import { dayLabel } from "./DailyCards";

const nl = (n: number) => n.toLocaleString("nl-NL");

function Units({ value, compact = false }: { value: UnitTotals; compact?: boolean }) {
  return (
    <span className="tabular-nums">
      {nl(value.cylinders)} {compact ? "cil." : unitWord(false, value.cylinders)}
      {value.bundles > 0 && ` · ${nl(value.bundles)} ${unitWord(true, value.bundles)}`}
    </span>
  );
}

const GROUP_STYLES: Record<FillWorkGroupKey, { header: string; pill: string }> = {
  racks: {
    header:
      "border-l-4 border-l-sol-blue bg-sol-blue/[0.08] text-sol-blue dark:border-l-sol-sky dark:bg-sol-sky/15 dark:text-sol-sky",
    pill: "rounded-full bg-sol-blue px-2 py-0.5 text-[11px] font-semibold text-white dark:bg-sol-sky dark:text-slate-950",
  },
  loose: {
    header:
      "border-l-4 border-l-sol-teal bg-sol-teal/[0.09] text-[#176874] dark:bg-sol-teal/15 dark:text-[#7dd3fc]",
    pill: "rounded-full bg-sol-teal/15 px-2 py-0.5 text-[11px] font-semibold text-[#176874] dark:bg-sol-teal/25 dark:text-[#7dd3fc]",
  },
  bundles: {
    header:
      "border-l-4 border-l-sol-coral bg-sol-coral/[0.09] text-[#b5411f] dark:bg-sol-coral/15 dark:text-[#fdba74]",
    pill: "rounded-full bg-sol-coral/15 px-2 py-0.5 text-[11px] font-semibold text-[#b5411f] dark:bg-sol-coral/25 dark:text-[#fdba74]",
  },
};

function FillAmount({ item, groupKey }: { item: FillPlanDayProductItem; groupKey: FillWorkGroupKey }) {
  const racks = fillRackCount(item, item.suggestedFill);
  if (racks > 0) {
    return (
      <span className="inline-flex items-center gap-1.5 tabular-nums">
        <span className="rounded bg-sol-blue px-1.5 py-0.5 text-xs font-semibold text-white dark:bg-sol-sky dark:text-slate-950">
          {nl(racks)} {rackWord(racks)}
        </span>
        <span className="text-xs font-medium text-muted-foreground">({nl(item.suggestedFill)})</span>
      </span>
    );
  }
  const unit = containerUnitWord(item, item.suggestedFill);
  const shortUnit = unit === "cilinders" || unit === "cilinder" ? "cil." : unit;
  return (
    <span
      className={cn(
        "inline-block rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums",
        groupKey === "bundles"
          ? "bg-sol-coral/15 text-[#b5411f] dark:bg-sol-coral/25 dark:text-[#fdba74]"
          : "bg-sol-teal/15 text-[#176874] dark:bg-sol-teal/25 dark:text-[#7dd3fc]",
      )}
    >
      {nl(item.suggestedFill)} {shortUnit}
    </span>
  );
}

/** Compact, op de vulvloer ingedeeld dagadvies (vulrekken ×16, losse cilinders & bundels/vloeibaar). */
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
  // Standaard open zodat de planner direct ziet wát er gevuld moet worden; per kaart in te klappen.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const { config: italyConfig } = useItalyProductsSetting();
  const { minStockConfig } = useMinStockSetting();
  const { leadTimeConfig } = useLeadTimeSetting();
  const { interchangeableConfig } = useInterchangeableSetting();
  const effectiveMinStockMap = useMemo(
    () =>
      resolveEffectiveMinStockMap(
        query.data?.fillPlanInputs ?? [],
        minStockConfig,
        { leadTimeConfig, italyConfig },
      ),
    [query.data?.fillPlanInputs, minStockConfig, leadTimeConfig, italyConfig],
  );
  const basePlan = query.data?.fillPlanInputs?.length
    ? computeDailyFillPlan(
        query.data.fillPlanInputs,
        now,
        effectiveMinStockMap,
        leadTimeConfig,
        interchangeableConfig,
      )
    : plan;
  const visiblePlan = filterFillPlan(
    basePlan.fillPlan,
    basePlan.fillPlanByDay,
    {
      location: "Alle",
      search: "",
      packageFilter: "Alle",
      italyFilter: "exclude",
      italyConfig,
    },
    basePlan.zeroStockWarnings ?? [],
    basePlan.substitutions ?? [],
  );
  const visibleSubstitutions = (visiblePlan.substitutions ?? []).filter(
    (s) => location === "Alle" || s.location === location,
  );

  return (
    <section
      aria-label="Vuladvies"
      className="space-y-3 rounded-xl border border-sol-blue/20 bg-slate-100/55 p-3 sm:p-4 dark:border-sol-sky/25 dark:bg-muted/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Factory className="h-4 w-4 text-primary" />
            Vuladvies
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Voorspelling uit voorraad en afname · doorlooptijd {formatWorkdayLeadLabel(leadTimeConfig.defaultDays).toLowerCase()} vóór levering · 50 L O₂/Weldmix/N₂/Ar, 10 L medische O₂ en 5 L O₂ per rek van 16 · 2 L 300 bar per 60 · 300 bar vullen in Emmen (rit Tilburg op wo/vr) · excl. extern bestelde producten.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 print:hidden"
          disabled={query.isFetching}
          onClick={() => query.reload()}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Vuladvies vernieuwen
        </Button>
      </div>

      {query.isLoading && !query.data ? (
        <Skeleton className="h-24 w-full" aria-label="Vuladvies laden" />
      ) : !query.data ? (
        <p role="alert" className="text-sm text-destructive">
          Vuladvies kon niet worden geladen. Probeer het opnieuw met Vuladvies vernieuwen.
        </p>
      ) : (
        <>
          {(query.error || query.monitoringError) && (
            <p role="alert" className="text-sm text-destructive">
              {query.error
                ? "Verversen van het vuladvies is mislukt; de getoonde cijfers zijn mogelijk niet actueel."
                : "De automatische controle is mislukt; vernieuw het vuladvies om de cijfers te controleren."}
            </p>
          )}

          {/* Uitwisselbare vrije voorraad */}
          <SubstitutionsBanner substitutions={visibleSubstitutions} compact />

          {/* Weekoverzicht / afdruktabel */}
          <div className={days.length > 1 ? "hidden lg:block print:block" : "hidden print:block"}>
            <table className="w-full text-sm print:text-xs">
              <thead>
                <tr className="border-b bg-muted/40 text-left">
                  <th className="p-2">Dag</th>
                  <th className="p-2">Vestiging</th>
                  <th className="p-2">Beginvoorraad</th>
                  <th className="p-2">Verwachte vraag</th>
                  <th className="p-2">Te vullen</th>
                  <th className="p-2 print:hidden">
                    <span className="sr-only">Vulplanning openen</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {days.flatMap((day) => {
                  const dayItems = visiblePlan.fillPlanByDay.find((entry) => entry.date === day)?.items ?? [];
                  return dailyFillLocations(visiblePlan, day, location).map((entry) => {
                    const ownItems = dayItems.filter((i) => i.location === entry.location && i.suggestedFill > 0);
                    const workParts = formatFillWorkParts(summarizeFillWork(ownItems, (i) => i.suggestedFill), true);
                    return (
                      <tr key={`${day}-${entry.location}`} className="border-b">
                        <td className="p-2">{dayLabel(day, "EEE d MMM")}</td>
                        <td className="p-2 font-medium">{entry.location}</td>
                        <td className="p-2 text-muted-foreground">
                          <Units value={entry.stock} compact />
                        </td>
                        <td className="p-2 text-muted-foreground">
                          <Units value={entry.demand} compact />
                        </td>
                        <td className="p-2 font-semibold text-primary">
                          {workParts.length ? workParts.join(" · ") : <Units value={entry.fill} compact />}
                        </td>
                        <td className="p-2 print:hidden">
                          <Link
                            className="text-primary underline underline-offset-2"
                            to={dailyFillLink(day, entry.location)}
                            aria-label={`Vulplanning ${entry.location} ${dayLabel(day)} openen`}
                          >
                            Open
                          </Link>
                        </td>
                      </tr>
                    );
                  });
                })}
              </tbody>
            </table>
            {!days.some((day) => dailyFillLocations(plan, day, location).length > 0) && (
              <p className="py-2 text-sm text-muted-foreground">
                Geen vuladvies voor deze dagen of vestiging; de planning omvat de komende 15 werkdagen.
              </p>
            )}
            <p className="mt-2 text-xs text-muted-foreground">
              Voorraad opgehaald: {query.data.stock?.loadedAt ? formatIntakeMoment(query.data.stock.loadedAt) : "onbekend"}.
            </p>
            {query.data.intake?.locations
              .filter((entry) => location === "Alle" || entry.location === location)
              .map((entry) => (
                <p className="text-xs text-muted-foreground" key={entry.location}>
                  {entry.location}: afname{" "}
                  {entry.lastDeliveryDate ? `t/m ${formatIntakeDay(entry.lastDeliveryDate)}` : "niet geladen"}
                  {entry.lastDeliveryDate && missedWorkdays(entry.lastDeliveryDate, now) > 0
                    ? " · afname loopt achter, advies kan te laag zijn"
                    : ""}
                  .
                </p>
              ))}
          </div>

          {/* Dagkaarten per vestiging */}
          <div className={days.length > 1 ? "space-y-3 lg:hidden print:hidden" : "space-y-3 print:hidden"}>
            {days.map((day) => {
              const summaries = dailyFillLocations(visiblePlan, day, location);
              const available = visiblePlan.fillPlanByDay.some((entry) => entry.date === day);
              return (
                <div key={day} className="space-y-2">
                  {days.length > 1 && (
                    <h4 className="text-sm font-semibold first-letter:uppercase">{dayLabel(day)}</h4>
                  )}
                  {!summaries.length ? (
                    <p className="text-sm text-muted-foreground">
                      {!available
                        ? `Geen vuladvies voor ${dayLabel(day)}: de planning omvat de komende 15 werkdagen, niet het weekend of eerdere dagen.`
                        : "Geen producten in de vulplanning voor deze vestiging."}
                    </p>
                  ) : (
                    <div className="grid items-start gap-3 lg:grid-cols-2">
                      {summaries.map((summary) => {
                        const key = `${day}-${summary.location}`;
                        const intake = query.data.intake?.locations.find(
                          (entry) => entry.location === summary.location,
                        );
                        const stock = query.data.stock;
                        const behind = intake?.lastDeliveryDate
                          ? missedWorkdays(intake.lastDeliveryDate, now)
                          : 0;
                        const items = (
                          visiblePlan.fillPlanByDay.find((entry) => entry.date === day)?.items ?? []
                        )
                          .filter((item) => item.location === summary.location && item.suggestedFill > 0)
                          .filter((item) => !isItalyOrderedProduct(item.product, italyConfig))
                          .sort((a, b) => b.suggestedFill - a.suggestedFill);

                        const work = summarizeFillWork(items, (i) => i.suggestedFill);
                        const workParts = formatFillWorkParts(work, true);
                        const groups = groupFillItemsByWork(items, (i) => i.suggestedFill);
                        const isOpen = !collapsed[key];

                        const isEmmen = summary.location === "Emmen";
                        return (
                          <article
                            key={key}
                            aria-label={`Vuladvies ${summary.location} ${day}`}
                            className={cn(
                              "min-w-0 space-y-2.5 rounded-lg border border-l-4 bg-card p-3.5 shadow-sm",
                              isEmmen
                                ? "border-l-plant-emmen"
                                : "border-l-plant-tilburg",
                            )}
                          >
                            {/* Kop van de vestigingskaart */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span
                                  className={cn(
                                    "h-2.5 w-2.5 rounded-full",
                                    isEmmen ? "bg-plant-emmen" : "bg-plant-tilburg",
                                  )}
                                  aria-hidden="true"
                                />
                                <h4 className="text-base font-semibold">{summary.location}</h4>
                                <span className="text-xs text-muted-foreground">
                                  {summary.productsToFill === 1
                                    ? "1 product te vullen"
                                    : `${nl(summary.productsToFill)} producten te vullen`}
                                </span>
                              </div>
                              {workParts.length > 0 && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {work.racks > 0 && (
                                    <Badge
                                      variant="default"
                                      className="gap-1 px-2 py-0.5 text-xs font-semibold tabular-nums"
                                    >
                                      <Layers className="h-3 w-3" />
                                      {nl(work.racks)} {rackWord(work.racks)} ({nl(work.rackCylinders)})
                                    </Badge>
                                  )}
                                  {work.looseCylinders > 0 && (
                                    <Badge
                                      variant="secondary"
                                      className="px-2 py-0.5 text-xs font-medium tabular-nums"
                                    >
                                      {nl(work.looseCylinders)} losse cil.
                                    </Badge>
                                  )}
                                  {work.bundles > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="px-2 py-0.5 text-xs font-medium tabular-nums"
                                    >
                                      {nl(work.bundles)} {unitWord(true, work.bundles)}
                                    </Badge>
                                  )}
                                  {work.dewars > 0 && (
                                    <Badge
                                      variant="outline"
                                      className="px-2 py-0.5 text-xs font-medium tabular-nums"
                                    >
                                      {nl(work.dewars)} {work.dewars === 1 ? "dewar" : "dewars"}
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Compacte kerncijfers (voorraad / vraag / te vullen) */}
                            <dl className="grid grid-cols-3 gap-2 text-xs">
                              <div className="rounded-md border bg-slate-100/75 px-2.5 py-2 dark:bg-muted/30">
                                <dt className="text-muted-foreground">Beginvoorraad</dt>
                                <dd className="mt-0.5 font-semibold text-foreground">
                                  <Units value={summary.stock} compact />
                                </dd>
                              </div>
                              <div className="rounded-md border bg-slate-100/75 px-2.5 py-2 dark:bg-muted/30">
                                <dt className="text-muted-foreground">Verwachte vraag</dt>
                                <dd className="mt-0.5 font-semibold text-foreground">
                                  <Units value={summary.demand} compact />
                                  {(summary.tilburgTransport.cylinders > 0 ||
                                    summary.tilburgTransport.bundles > 0) && (
                                    <span className="mt-0.5 block text-[11px] font-medium text-sol-blue dark:text-sol-sky">
                                      incl. <Units value={summary.tilburgTransport} compact /> rit Tilburg
                                    </span>
                                  )}
                                </dd>
                              </div>
                              <div className="rounded-md border border-sol-blue/25 bg-sol-blue/[0.08] px-2.5 py-2 dark:border-sol-sky/30 dark:bg-sol-sky/15">
                                <dt className="font-medium text-sol-blue dark:text-sol-sky">Te vullen</dt>
                                <dd className="mt-0.5 font-bold text-sol-blue dark:text-sol-sky">
                                  {workParts.length ? workParts.join(" · ") : <Units value={summary.fill} compact />}
                                </dd>
                              </div>
                            </dl>

                            {behind > 0 && (
                              <p className="flex items-center gap-1.5 rounded-md border border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs font-medium text-warning">
                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                Afname loopt {behind} {behind === 1 ? "werkdag" : "werkdagen"} achter; het advies kan te laag zijn.
                              </p>
                            )}

                            {!items.length && (
                              <p className="py-1 text-sm text-muted-foreground">
                                Geen vulling geadviseerd voor deze dag.
                              </p>
                            )}

                            {/* Gegroepeerde productregels per werkstroom */}
                            {items.length > 0 && (
                              <div className={`${isOpen ? "block" : "hidden"} space-y-2.5 print:block`}>
                                {groups.map((group) => {
                                  const gStyle = GROUP_STYLES[group.key];
                                  return (
                                    <div
                                      key={group.key}
                                      className="overflow-hidden rounded-md border bg-background"
                                    >
                                      <div
                                        className={cn(
                                          "flex items-center justify-between gap-2 border-b px-2.5 py-1.5",
                                          gStyle.header,
                                        )}
                                      >
                                        <span className="text-[11px] font-bold uppercase tracking-wide">
                                          {group.title}
                                        </span>
                                        <span className={cn("tabular-nums", gStyle.pill)}>
                                          {group.subtotalLabel}
                                        </span>
                                      </div>
                                      <ul className="divide-y">
                                        {group.items.map((item, index) => {
                                          const shortage = shortageAfterDemand(item);
                                          const isRack = group.key === "racks";
                                          const cleanName = cleanFillProductName(item.product);
                                          const pressure = detectFillPlanPressure(item);
                                          const tilburgQty = item.tilburgTransport ?? 0;
                                          const tilburgNote = formatTilburgDemandNote(item);
                                          const leadNote = formatLeadTimeDemandNote(item);
                                          return (
                                            <li
                                              key={index}
                                              className={cn(
                                                "flex items-center justify-between gap-2 px-2.5 py-1.5 text-sm",
                                                index % 2 === 1 && "bg-slate-50/80 dark:bg-muted/20",
                                              )}
                                            >
                                              <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                  <span
                                                    className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                                                    style={{ backgroundColor: getGasColor(cleanName, "#004B86") }}
                                                    aria-hidden="true"
                                                  />
                                                  <span className="break-words font-medium leading-snug">
                                                    {cleanName}
                                                  </span>
                                                  {pressure === 300 && (
                                                    <Badge
                                                      variant="outline"
                                                      className="h-5 shrink-0 px-1.5 text-[11px] font-semibold tabular-nums border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                                                    >
                                                      300 bar
                                                    </Badge>
                                                  )}
                                                  {pressure === 200 && (
                                                    <Badge
                                                      variant="outline"
                                                      className="h-5 shrink-0 px-1.5 text-[11px] font-medium tabular-nums border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky"
                                                    >
                                                      200 bar
                                                    </Badge>
                                                  )}
                                                  <span className="inline-flex shrink-0 items-center rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground">
                                                    {formatPackageBadge(item, { omitPressure: pressure !== null })}
                                                  </span>
                                                  {tilburgQty > 0 && (
                                                    <span className="inline-flex shrink-0 items-center rounded border border-sol-blue/30 bg-sol-blue/10 px-1.5 py-0.5 text-[11px] font-semibold text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky">
                                                      Rit Tilburg: {nl(tilburgQty)}
                                                    </span>
                                                  )}
                                                  {(item.leadTimeDays ?? 0) > 1 && (
                                                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-sol-coral/35 bg-sol-coral/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#b5411f] dark:text-[#fdba74]">
                                                      <Clock className="h-2.5 w-2.5" />
                                                      {nl(item.leadTimeDays!)} wd
                                                    </span>
                                                  )}
                                                </div>
                                              </div>
                                              <div className="flex shrink-0 items-center gap-3">
                                                <span className="hidden text-xs tabular-nums text-muted-foreground sm:inline">
                                                  <span
                                                    className={cn(
                                                      item.currentStock <= 0
                                                        ? "font-semibold text-amber-700 dark:text-amber-300"
                                                        : "font-medium text-foreground/80",
                                                    )}
                                                  >
                                                    actuele vrd {nl(item.currentStock)}
                                                  </span>
                                                  {item.tilburgStartStock !== undefined && (
                                                    <span>
                                                      {" "}
                                                      (Tilburg: {nl(item.tilburgStartStock)})
                                                    </span>
                                                  )}{" "}
                                                  · vraag {nl(item.expectedDemand)}
                                                  {tilburgNote ? ` (${tilburgNote})` : ""}
                                                  {leadNote ? ` · ${leadNote}` : ""}
                                                  {item.safetyTarget > 0
                                                    ? ` · min ${nl(item.safetyTarget)}`
                                                    : ""}
                                                  {isRack && shortage > 0 && shortage < item.suggestedFill
                                                    ? ` · tekort ${nl(shortage)}`
                                                    : ""}
                                                </span>
                                                <div className="min-w-[5.25rem] text-right">
                                                  <FillAmount item={item} groupKey={group.key} />
                                                  <span className="block text-[11px] tabular-nums text-muted-foreground sm:hidden">
                                                    <span
                                                      className={cn(
                                                        item.currentStock <= 0
                                                          ? "font-semibold text-amber-700 dark:text-amber-300"
                                                          : "font-medium text-foreground/80",
                                                      )}
                                                    >
                                                      act. vrd {nl(item.currentStock)}
                                                    </span>
                                                    {item.tilburgStartStock !== undefined
                                                      ? ` (Tilb. ${nl(item.tilburgStartStock)})`
                                                      : ""}{" "}
                                                    · vrg {nl(item.expectedDemand)}
                                                    {leadNote ? ` (${leadNote})` : ""}
                                                    {item.safetyTarget > 0
                                                      ? ` · min ${nl(item.safetyTarget)}`
                                                      : ""}
                                                    {tilburgQty > 0 ? ` (Tilburg ${nl(tilburgQty)})` : ""}
                                                  </span>
                                                </div>
                                              </div>
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {/* Compacte voettekst met actualiteit + acties */}
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-[11px] text-muted-foreground">
                              <span>
                                Voorraad {stock?.loadedAt ? formatIntakeMoment(stock.loadedAt) : "onbekend"} · Afname{" "}
                                {intake?.lastDeliveryDate
                                  ? `t/m ${formatIntakeDay(intake.lastDeliveryDate)}`
                                  : "niet geladen"}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                                {items.length > 0 && (
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 gap-1 px-2 text-xs"
                                    aria-expanded={isOpen}
                                    onClick={() =>
                                      setCollapsed((current) => ({ ...current, [key]: !current[key] }))
                                    }
                                  >
                                    {isOpen ? (
                                      <ChevronUp className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    )}
                                    {isOpen ? "Producten verbergen" : "Toon producten"}
                                  </Button>
                                )}
                                <Button asChild variant="outline" size="sm" className="h-7 px-2.5 text-xs">
                                  <Link to={dailyFillLink(day, summary.location)}>Open vulplanning</Link>
                                </Button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
