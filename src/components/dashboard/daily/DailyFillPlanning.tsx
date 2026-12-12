import { useState } from "react";
import { Link } from "react-router-dom";
import { ChevronDown, ChevronUp, Factory, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { useLiveFillPlanData } from "@/hooks/useLiveFillPlanData";
import type { DailyLocation } from "@/lib/dailyOverview";
import type { FillPlanResult } from "@/lib/fillPlanning";
import { dailyFillLink, dailyFillLocations } from "@/lib/dailyFillPlan";
import { formatLiters, type UnitTotals, unitWord } from "@/lib/fillPlanPresentation";
import { formatIntakeDay, formatIntakeMoment, missedWorkdays } from "@/lib/fillPlanFreshness";
import { dayLabel } from "./DailyCards";

function Units({ value, compact = false }: { value: UnitTotals; compact?: boolean }) {
  return <span className="tabular-nums">{value.cylinders.toLocaleString("nl-NL")} {compact ? "cil." : unitWord(false, value.cylinders)} · {value.bundles.toLocaleString("nl-NL")} {unitWord(true, value.bundles)}</span>;
}

/** Compact dagadvies, bewust los van afvinkbare orders en hun statusfilters. */
export function DailyFillPlanning({ days, location, plan, query, now }: {
  days: string[]; location: DailyLocation; plan: FillPlanResult;
  query: ReturnType<typeof useLiveFillPlanData>; now: Date;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <section aria-label="Vuladvies" className="space-y-3 rounded-md border bg-muted/10 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold"><Factory className="h-4 w-4 text-primary" />Vuladvies</h3>
          <p className="mt-1 text-xs text-muted-foreground">Verwachte afname, geen bevestigde orders. Standaardinstellingen; telt niet mee in de taakvoortgang. Zoek- en statusfilters gelden voor taken en orders.</p>
          <p className="mt-1 text-xs text-muted-foreground">Cilinderadvies per product en vestiging in volle vulrekken van 16. Extra voorraad telt mee voor volgende dagen; bundels blijven apart.</p>
        </div>
        <Button size="sm" variant="outline" className="gap-1.5 print:hidden" disabled={query.isFetching} onClick={() => query.reload()}><RefreshCw className="h-3.5 w-3.5" />Vuladvies vernieuwen</Button>
      </div>
      {query.isLoading && !query.data ? <Skeleton className="h-24 w-full" aria-label="Vuladvies laden" /> : !query.data ? (
        <p role="alert" className="text-sm text-destructive">Vuladvies kon niet worden geladen. Probeer het opnieuw met Vuladvies vernieuwen.</p>
      ) : (
        <>
          {(query.error || query.monitoringError) && <p role="alert" className="text-sm text-destructive">{query.error ? "Verversen van het vuladvies is mislukt; de getoonde cijfers zijn mogelijk niet actueel." : "De automatische controle is mislukt; vernieuw het vuladvies om de cijfers te controleren."}</p>}
          <div className={days.length > 1 ? "hidden lg:block print:block" : "hidden print:block"}>
            <table className="w-full text-sm print:text-xs">
              <thead><tr className="border-b bg-muted/40 text-left"><th className="p-2">Dag</th><th className="p-2">Vestiging</th><th className="p-2">Beginvoorraad</th><th className="p-2">Verwachte vraag</th><th className="p-2">Te vullen</th><th className="p-2 print:hidden"><span className="sr-only">Vulplanning openen</span></th></tr></thead>
              <tbody>{days.flatMap((day) => dailyFillLocations(plan, day, location).map((entry) => <tr key={`${day}-${entry.location}`} className="border-b"><td className="p-2">{dayLabel(day, "EEE d MMM")}</td><td className="p-2">{entry.location}</td><td className="p-2"><Units value={entry.stock} compact /></td><td className="p-2"><Units value={entry.demand} compact /></td><td className="p-2 font-semibold text-primary"><Units value={entry.fill} compact /></td><td className="p-2 print:hidden"><Link className="text-primary underline underline-offset-2" to={dailyFillLink(day, entry.location)} aria-label={`Vulplanning ${entry.location} ${dayLabel(day)} openen`}>Open</Link></td></tr>))}</tbody>
            </table>
            {!days.some((day) => dailyFillLocations(plan, day, location).length > 0) && <p className="py-2 text-sm text-muted-foreground">Geen vuladvies voor deze dagen of vestiging; de planning omvat de komende 15 werkdagen.</p>}
            <p className="mt-2 text-xs text-muted-foreground">Voorraad opgehaald: {query.data.stock?.loadedAt ? formatIntakeMoment(query.data.stock.loadedAt) : "onbekend"}.</p>
            {query.data.intake?.locations.filter((entry) => location === "Alle" || entry.location === location).map((entry) => <p className="text-xs text-muted-foreground" key={entry.location}>{entry.location}: afname {entry.lastDeliveryDate ? `t/m ${formatIntakeDay(entry.lastDeliveryDate)}` : "niet geladen"}{entry.lastDeliveryDate && missedWorkdays(entry.lastDeliveryDate, now) > 0 ? " · afname loopt achter, advies kan te laag zijn" : ""}.</p>)}
          </div>
          <div className={days.length > 1 ? "space-y-3 lg:hidden print:hidden" : "space-y-3 print:hidden"}>
            {days.map((day) => {
              const summaries = dailyFillLocations(plan, day, location);
              const available = plan.fillPlanByDay.some((entry) => entry.date === day);
              return (
                <div key={day} className="space-y-2">
                  {days.length > 1 && <h4 className="text-sm font-semibold first-letter:uppercase">{dayLabel(day)}</h4>}
                  {!summaries.length ? <p className="text-sm text-muted-foreground">{!available ? `Geen vuladvies voor ${dayLabel(day)}: de planning omvat de komende 15 werkdagen, niet het weekend of eerdere dagen.` : "Geen producten in de vulplanning voor deze vestiging."}</p> : (
                    <div className="grid items-start gap-3 lg:grid-cols-2">
                      {summaries.map((summary) => {
                        const key = `${day}-${summary.location}`;
                        const intake = query.data.intake?.locations.find((entry) => entry.location === summary.location);
                        const stock = query.data.stock;
                        const behind = intake?.lastDeliveryDate ? missedWorkdays(intake.lastDeliveryDate, now) : 0;
                        const items = (plan.fillPlanByDay.find((entry) => entry.date === day)?.items ?? []).filter((item) => item.location === summary.location && item.suggestedFill > 0).sort((a, b) => b.suggestedFill - a.suggestedFill);
                        return (
                          <article key={key} aria-label={`Vuladvies ${summary.location} ${day}`} className="min-w-0 space-y-2 rounded-md border bg-card p-3">
                            <div className="flex flex-wrap items-baseline justify-between gap-2"><h4 className="font-semibold">{summary.location}</h4><span className="text-xs text-muted-foreground">{summary.productsToFill} producten te vullen</span></div>
                            <dl className="space-y-1 text-sm">
                              <div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Verwachte beginvoorraad</dt><dd><Units value={summary.stock} /></dd></div>
                              <div className="flex flex-wrap justify-between gap-x-3"><dt className="text-muted-foreground">Verwachte vraag</dt><dd><Units value={summary.demand} /></dd></div>
                              <div className="flex flex-wrap justify-between gap-x-3 border-t pt-1 font-semibold"><dt>Te vullen</dt><dd className="text-primary"><Units value={summary.fill} /></dd></div>
                            </dl>
                            <div className="text-xs text-muted-foreground">
                              <p>Voorraad opgehaald: {stock?.loadedAt ? formatIntakeMoment(stock.loadedAt) : "onbekend"}.</p>
                              <p>Afname {intake?.lastDeliveryDate ? `bijgewerkt t/m ${formatIntakeDay(intake.lastDeliveryDate)}${intake.lastReceivedAt ? ` · binnengekomen ${formatIntakeMoment(intake.lastReceivedAt)}` : ""}` : "niet geladen"}.</p>
                              {behind > 0 && <p className="mt-1 font-medium text-warning">Afname loopt {behind} werkdagen achter; het advies kan te laag zijn.</p>}
                            </div>
                            {!items.length && <p className="text-sm text-muted-foreground">Geen vulling geadviseerd voor deze dag.</p>}
                            <div className="flex flex-wrap gap-2 print:hidden">
                              {items.length > 0 && <Button variant="ghost" size="sm" className="gap-1.5" aria-expanded={!!expanded[key]} onClick={() => setExpanded((current) => ({ ...current, [key]: !current[key] }))}>{expanded[key] ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{expanded[key] ? "Producten verbergen" : "Toon producten"}</Button>}
                              <Button asChild variant="outline" size="sm"><Link to={dailyFillLink(day, summary.location)}>Open vulplanning</Link></Button>
                            </div>
                            {items.length > 0 && <ul className={`${expanded[key] ? "block" : "hidden"} space-y-2 border-t pt-2 print:block`}>
                              {items.map((item, index) => <li key={index} className="text-sm"><div className="flex items-start justify-between gap-3"><span className="min-w-0 break-words font-medium">{item.product}</span><span className="shrink-0 font-semibold tabular-nums">{item.suggestedFill.toLocaleString("nl-NL")} {unitWord(item.isBundle, item.suggestedFill)}</span></div><p className="break-words text-xs text-muted-foreground">{item.packageType} · {formatLiters(item.displayCapacityLiters)} · voorraad {item.projectedStockBefore.toLocaleString("nl-NL")} · vraag {item.expectedDemand.toLocaleString("nl-NL")}</p></li>)}
                            </ul>}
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