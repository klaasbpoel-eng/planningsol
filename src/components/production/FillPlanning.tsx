import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Printer,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  INTAKE_CHECK_MINUTES,
  useFillDataReload,
  useGasFlowPredictor,
  useLatestIntakeMoment,
  useLatestStockSignature,
} from "@/hooks/useGasFlowPredictor";
import {
  formatIntakeDay,
  formatIntakeMoment,
  hasNewIntake,
  hasStockChanged,
  missedWorkdays,
  type IntakeFreshness,
  type StockFreshness,
} from "@/lib/fillPlanFreshness";
import {
  computeFillPlan,
  filterFillPlan,
  type FillPlanDay,
  type FillPlanDayProductItem,
  type FillPlanItem,
  type FillPlanMethod,
} from "@/lib/fillPlanning";
import { cn } from "@/lib/utils";
import {
  coveredByStock,
  dayRangeLabel,
  formatLiters,
  groupByLocation,
  shortageAfterDemand,
  summarizeByUnit,
  summarizeLocations,
  type LocationSummary,
  unitWord,
  type UnitTotals,
} from "@/lib/fillPlanPresentation";
import {
  exportDays,
  fillProductSelection,
  readFillView,
  sortFillItems,
  validFillDay,
  type ExportScope,
} from "@/lib/fillPlanViewState";
import { buildFillWorkbook } from "@/lib/fillPlanExport";

const nl = (n: number) => n.toLocaleString("nl-NL");
const fullDay = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
const METHODS: Record<FillPlanMethod, { label: string; description: string }> =
  {
    ewma_seasonal: {
      label: "Gewogen met seizoensfactor (aanbevolen)",
      description:
        "Recente weken wegen zwaarder; eenmalige uitschieters worden gedempt. De seizoensfactor van vorig jaar wordt meegenomen.",
    },
    hybrid: {
      label: "Gecombineerd: klant en weekdag",
      description:
        "Combineert het gebruikelijke bestelinterval van klanten met de gemiddelde afname per weekdag.",
    },
    customer_interval: {
      label: "Klantpatronen",
      description:
        "Voorspelt herbestellingen op basis van het gebruikelijke bestelinterval en recente afname per klant.",
    },
    weekday_avg: {
      label: "Weekdaggemiddelde",
      description:
        "Gebruikt de gemiddelde afname per werkdag over de afgelopen twaalf weken.",
    },
  };
const selectClass =
  "h-10 max-w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function UnitText({
  totals,
  compact = false,
}: {
  totals: UnitTotals;
  compact?: boolean;
}) {
  return (
    <span className="tabular-nums">
      {nl(totals.cylinders)}{" "}
      {compact ? "cil." : unitWord(false, totals.cylinders)}
      {totals.bundles > 0 && (
        <span>
          {" "}
          · {nl(totals.bundles)} {unitWord(true, totals.bundles)}
        </span>
      )}
    </span>
  );
}
function EmptyList({ text, onClear }: { text: string; onClear?: () => void }) {
  return (
    <div className="rounded-md border border-dashed py-10 px-4 text-center">
      <p className="text-muted-foreground">{text}</p>
      {onClear && (
        <Button variant="outline" className="mt-3" onClick={onClear}>
          Filters wissen
        </Button>
      )}
    </div>
  );
}

export function FillPlanning() {
  const { data, isLoading, error, isFetching, dataUpdatedAt } =
    useGasFlowPredictor();
  const reload = useFillDataReload();
  const latestIntake = useLatestIntakeMoment();
  const latestStock = useLatestStockSignature();
  const stock = data?.stock;
  const loadedStock = stock?.signature ?? null;
  const stockRequestedFor = useRef<string | null>(null);
  const intake = data?.intake;
  const loadedIntake = intake?.lastReceivedAt ?? null;
  const requestedFor = useRef<string | null>(null);
  // Nieuwe afname binnengekomen → vuladvies opnieuw berekenen (één keer per nieuw moment).
  useEffect(() => {
    const latest = latestIntake.data;
    if (
      data &&
      !isFetching &&
      hasNewIntake(latest, loadedIntake) &&
      requestedFor.current !== latest
    ) {
      requestedFor.current = latest ?? null;
      reload("intake");
    }
  }, [latestIntake.data, loadedIntake, data, isFetching, reload]);
  // Voorraad gewijzigd → alleen de voorraad opnieuw ophalen en het vuladvies opnieuw berekenen.
  useEffect(() => {
    const latest = latestStock.data;
    if (
      data &&
      !isFetching &&
      hasStockChanged(latest, loadedStock) &&
      stockRequestedFor.current !== latest
    ) {
      stockRequestedFor.current = latest ?? null;
      reload("stock");
    }
  }, [latestStock.data, loadedStock, data, isFetching, reload]);
  const stockOf = (location: string) =>
    stock?.locations.find((entry) => entry.location === location);
  const stockLoadedText = stock?.loadedAt
    ? formatIntakeMoment(stock.loadedAt)
    : "onbekend";
  const intakeOf = (location: string) =>
    intake?.locations.find((entry) => entry.location === location);
  const intakeText = (location: string) => {
    const entry = intakeOf(location);
    return entry?.lastDeliveryDate
      ? `t/m ${formatIntakeDay(entry.lastDeliveryDate)}${entry.lastReceivedAt ? `, binnengekomen ${formatIntakeMoment(entry.lastReceivedAt)}` : ""}`
      : "geen afname geladen";
  };
  const [params, setParams] = useSearchParams();
  const state = readFillView(params);
  const {
    view,
    loc,
    packageFilter,
    q,
    horizonDays,
    safetyBuffer,
    safetyBufferMode,
    method,
    sort,
    onlyFill,
    details,
  } = state;
  const [scope, setScope] = useState<ExportScope>("day");
  const update = (
    values: Record<string, string | number | null>,
    replace = false,
  ) =>
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        Object.entries(values).forEach(([key, value]) =>
          value === null || value === ""
            ? next.delete(`vul_${key}`)
            : next.set(`vul_${key}`, String(value)),
        );
        return next;
      },
      { replace },
    );
  const clearFilters = () =>
    update({ locatie: null, type: null, zoek: null, acties: null });
  const resetSettings = () =>
    update({ buffer: null, buffermodus: null, methode: null });
  const computed = useMemo(() => {
    const inputs = data?.fillPlanInputs ?? [];
    return inputs.length
      ? computeFillPlan(inputs, {
          horizonDays,
          safetyBuffer,
          safetyBufferMode,
          method,
        })
      : {
          fillPlan: data?.fillPlan ?? [],
          fillPlanByDay: data?.fillPlanByDay ?? [],
        };
  }, [data, horizonDays, safetyBuffer, safetyBufferMode, method]);
  const filtered = useMemo(
    () =>
      filterFillPlan(computed.fillPlan, computed.fillPlanByDay, {
        location: loc,
        search: q,
        packageFilter,
      }),
    [computed, loc, q, packageFilter],
  );
  const days = filtered.fillPlanByDay;
  const selectedDay = validFillDay(days, state.selectedDay);
  useEffect(() => {
    if (selectedDay && selectedDay !== params.get("vul_dag")) {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          next.set("vul_dag", selectedDay);
          return next;
        },
        { replace: true },
      );
    }
  }, [selectedDay, params, setParams]);
  const products = fillProductSelection(filtered.fillPlan, onlyFill);
  const activeDay = days.find((d) => d.date === selectedDay);
  const fillTotals = summarizeByUnit(
    filtered.fillPlan,
    (i) => i.totalSuggestedFill,
  );
  const demandTotals = summarizeByUnit(
    filtered.fillPlan,
    (i) => i.totalExpectedDemand,
  );
  const period = dayRangeLabel(days);
  const periodLocations = summarizeLocations(filtered.fillPlan);
  const dayLocations = summarizeLocations(filtered.fillPlan, selectedDay);
  const splitLocations = periodLocations.length > 1;
  const productsToFill = filtered.fillPlan.filter(
    (i) => i.totalSuggestedFill > 0,
  ).length;
  const hasFilters =
    loc !== "Alle" || packageFilter !== "Alle" || q !== "" || onlyFill;
  const bufferLabel =
    safetyBufferMode === "service_level"
      ? `Servicegraad ${safetyBuffer}%`
      : safetyBuffer > 0
        ? `Buffer ${safetyBuffer}${safetyBufferMode === "percent" ? "%" : " per product"}`
        : "Geen buffer";
  const scopeDays = exportDays(days, selectedDay, scope);
  const metadata = {
    Locatie: loc,
    Type: packageFilter,
    Zoekfilter: q || "Geen",
    Productselectie: onlyFill ? "Alleen met vuladvies" : "Alle producten",
    Berekening: METHODS[method].label,
    Buffer: bufferLabel,
    Bereik: scope === "day" ? "Geselecteerde dag" : "Volledige periode",
    "Gegevens opgehaald": dataUpdatedAt
      ? new Date(dataUpdatedAt).toLocaleString("nl-NL")
      : "Onbekend",
    ...Object.fromEntries(
      (intake?.locations ?? []).map((entry) => [
        `Afname ${entry.location} bijgewerkt`,
        intakeText(entry.location),
      ]),
    ),
    "Voorraad opgehaald": stockLoadedText,
  };
  const doExport = () => {
    const workbook = buildFillWorkbook(scopeDays, products, metadata);
    XLSX.writeFile(
      workbook,
      `Vulplanning_${loc}_${scope === "day" ? selectedDay : `${days[0]?.date}_${horizonDays}werkdagen`}.xlsx`,
    );
  };
  if (isLoading)
    return (
      <Card>
        <CardContent className="p-5 space-y-4">
          <Skeleton className="h-8 w-60" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-80 w-full" />
        </CardContent>
      </Card>
    );
  if (error && !data)
    return (
      <Card>
        <CardContent className="p-6">
          <h2 className="text-lg font-semibold">
            Vulplanning kan niet worden geladen
          </h2>
          <p className="mt-2 text-muted-foreground">
            De gegevens konden niet worden opgehaald. Probeer het opnieuw.
          </p>
          <Button
            variant="outline"
            className="mt-4"
            disabled={isFetching}
            onClick={() => reload()}
          >
            Opnieuw proberen
          </Button>
        </CardContent>
      </Card>
    );

  return (
    <div className="fill-planning min-w-0 space-y-4">
      <Card className="print:hidden">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold">Vulplanning</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Vuladvies op basis van historische afname — geen bevestigde
                orders.
              </p>
              <p className="mt-1 text-sm font-medium">
                {period || `${horizonDays} werkdagen`}
              </p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              <div className="flex flex-col gap-1">
                <Label
                  htmlFor="fill-export-scope"
                  className="text-xs text-muted-foreground"
                >
                  Exportbereik
                </Label>
                <select
                  id="fill-export-scope"
                  className={selectClass}
                  value={scope}
                  onChange={(e) => setScope(e.target.value as ExportScope)}
                >
                  <option value="day">Geselecteerde dag</option>
                  <option value="period">Volledige periode</option>
                </select>
              </div>
              <Button
                variant="outline"
                className="mt-5 gap-2"
                disabled={!scopeDays.length}
                onClick={doExport}
              >
                <Download className="h-4 w-4" />
                Excel
              </Button>
              <Button
                variant="outline"
                className="mt-5 gap-2"
                disabled={!scopeDays.length}
                onClick={() => window.print()}
              >
                <Printer className="h-4 w-4" />
                Afdrukken
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-xs text-muted-foreground">
            <span>
              {dataUpdatedAt
                ? `Gegevens opgehaald om ${new Date(dataUpdatedAt).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`
                : "Ophaaltijd niet beschikbaar"}
              {loadedIntake
                ? ` · Laatste afname binnengekomen ${formatIntakeMoment(loadedIntake)}`
                : ""}
              {isFetching
                ? " · Bezig met vernieuwen…"
                : ` · Afname en voorraad worden elke ${INTAKE_CHECK_MINUTES} minuten gecontroleerd; het vuladvies werkt dan vanzelf bij`}
            </span>
            <Button
              variant="ghost"
              size="sm"
              disabled={isFetching}
              onClick={() => reload()}
              className="gap-2"
            >
              <RefreshCw
                className={cn("h-4 w-4", isFetching && "animate-spin")}
              />
              Vernieuwen
            </Button>
          </div>
          {error && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
            >
              Vernieuwen is niet gelukt. Je ziet nog de eerder opgehaalde
              gegevens.{" "}
              <Button
                variant="outline"
                size="sm"
                disabled={isFetching}
                onClick={() => reload()}
              >
                Opnieuw proberen
              </Button>
            </div>
          )}
          <div className="grid grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_auto_auto_auto] gap-3 items-end">
            <div className="col-span-2 xl:col-span-1">
              <Label htmlFor="fill-search">Product of verpakking</Label>
              <div className="relative mt-1">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input
                  id="fill-search"
                  placeholder="Zoek product of verpakking…"
                  className="pl-9"
                  value={q}
                  onChange={(e) => update({ zoek: e.target.value }, true)}
                />
              </div>
            </div>
            <Choice
              label="Locatie"
              value={loc}
              options={["Alle", "Emmen", "Tilburg"]}
              onChange={(v) => update({ locatie: v })}
            />
            <Choice
              label="Type"
              value={packageFilter}
              options={["Alle", "Cilinders", "Bundels"]}
              onChange={(v) => update({ type: v })}
            />
            <div className="col-span-2 xl:col-span-1">
              <Label htmlFor="fill-horizon">Periode</Label>
              <select
                id="fill-horizon"
                className={`${selectClass} mt-1 w-full`}
                value={horizonDays}
                onChange={(e) => update({ periode: e.target.value })}
              >
                {[5, 10, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} werkdagen
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Choice
              label="Weergave"
              value={view}
              options={["perDag", "perProduct"]}
              labels={["Per dag", "Per product"]}
              onChange={(v) => update({ weergave: v })}
            />
            {hasFilters && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Filters wissen
              </Button>
            )}
          </div>
          <div className="grid gap-3 lg:grid-cols-2 border-t pt-3">
            <details className="min-w-0">
              <summary className="cursor-pointer text-sm font-medium py-2">
                Planningsinstellingen{" "}
                <span className="font-normal text-muted-foreground">
                  · {bufferLabel}
                  {method !== "ewma_seasonal"
                    ? ` · ${METHODS[method].label}`
                    : ""}
                </span>
              </summary>
              <div className="space-y-3 rounded-md border bg-muted/20 p-3 mt-2">
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="fill-buffer-mode">Veiligheidsbuffer</Label>
                    <select
                      id="fill-buffer-mode"
                      className={`${selectClass} mt-1 w-full`}
                      value={safetyBufferMode}
                      onChange={(e) =>
                        update({
                          buffermodus: e.target.value,
                          buffer:
                            e.target.value === "service_level"
                              ? 95
                              : safetyBufferMode === "service_level"
                                ? 0
                                : safetyBuffer,
                        })
                      }
                    >
                      <option value="units">Aantal per product</option>
                      <option value="percent">
                        Percentage van de dagvraag
                      </option>
                      <option value="service_level">Servicegraad</option>
                    </select>
                  </div>
                  <div>
                    <Label htmlFor="safety-buffer">
                      {safetyBufferMode === "service_level"
                        ? "Servicegraad"
                        : safetyBufferMode === "percent"
                          ? "Buffer (%)"
                          : "Buffer per product"}
                    </Label>
                    {safetyBufferMode === "service_level" ? (
                      <select
                        id="safety-buffer"
                        className={`${selectClass} mt-1 w-full`}
                        value={safetyBuffer}
                        onChange={(e) => update({ buffer: e.target.value })}
                      >
                        {[90, 95, 99].map((n) => (
                          <option key={n} value={n}>
                            {n}%
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Input
                        id="safety-buffer"
                        className="mt-1"
                        type="number"
                        min={0}
                        max={500}
                        value={safetyBuffer}
                        onChange={(e) =>
                          update(
                            {
                              buffer: Math.max(
                                0,
                                Math.min(500, Number(e.target.value) || 0),
                              ),
                            },
                            true,
                          )
                        }
                      />
                    )}
                  </div>
                </div>
                <div>
                  <Label htmlFor="fill-method">Voorspelmethode</Label>
                  <select
                    id="fill-method"
                    className={`${selectClass} mt-1 w-full`}
                    value={method}
                    onChange={(e) => update({ methode: e.target.value })}
                  >
                    {Object.entries(METHODS).map(([key, m]) => (
                      <option key={key} value={key}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-sm text-muted-foreground mt-2">
                    {METHODS[method].description}
                  </p>
                </div>
                <p className="text-sm text-muted-foreground">
                  De buffer houdt extra voorraad achter de hand. Cilinders en
                  bundels gebruiken hun eigen eenheid. Servicegraad is een
                  statistisch doel, geen gegarandeerde levering.
                </p>
                <Button variant="outline" size="sm" onClick={resetSettings}>
                  Standaardinstellingen herstellen
                </Button>
              </div>
            </details>
            <details>
              <summary className="cursor-pointer text-sm font-medium py-2">
                Toelichting: hoe lees ik deze cijfers?
              </summary>
              <div className="rounded-md border p-3 mt-2 space-y-2 text-sm text-muted-foreground">
                <p>
                  <b className="text-foreground">Verwachte beginvoorraad:</b> de
                  volle voorraad vóór de afname van die dag. Op de eerste dag is
                  dit de actuele voorraad; latere dagen zijn berekend, inclusief
                  eerder geadviseerde vullingen.
                </p>
                <p>
                  <b className="text-foreground">Verwachte vraag:</b> voorspelde
                  afname, geen bevestigde orders.
                </p>
                <p>
                  <b className="text-foreground">Te vullen:</b> advies om de
                  verwachte voorraad na de vraag tot het bufferdoel aan te
                  vullen.
                </p>
                <p>
                  <b className="text-foreground">Capaciteit:</b> waterinhoud in
                  liters per cilinder of per bundel.
                </p>
                <p>
                  <b className="text-foreground">Afgeleid uit voorraad:</b>{" "}
                  verwachte vraag minus vuladvies, minimaal nul. Dit is geen
                  gemeten voorraadprestatie en vuladvies kan ook bufferopbouw
                  bevatten.
                </p>
                <p>
                  <UnitText
                    totals={{
                      cylinders: coveredByStock(
                        demandTotals.cylinders,
                        fillTotals.cylinders,
                      ),
                      bundles: coveredByStock(
                        demandTotals.bundles,
                        fillTotals.bundles,
                      ),
                      bundleCylinders: 0,
                    }}
                  />{" "}
                  (afgeleide maat over de volledige periode).
                </p>
                <p>
                  Bundels tellen apart. De te vullen bundels in deze periode
                  bevatten samen {nl(fillTotals.bundleCylinders)} cilinders.
                </p>
                <p>{METHODS[method].description}</p>
              </div>
            </details>
          </div>
          <div className="rounded-md bg-muted/30 border p-3">
            <p className="text-xs font-medium text-muted-foreground mb-2">
              Volledige periode · {period}
            </p>
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
              <div>
                Te vullen{" "}
                <strong className="block mt-1">
                  <UnitText totals={fillTotals} />
                </strong>
              </div>
              <div>
                Verwachte vraag{" "}
                <strong className="block mt-1">
                  <UnitText totals={demandTotals} />
                </strong>
              </div>
              <div>
                Producten met vuladvies{" "}
                <strong className="block mt-1 tabular-nums">
                  {nl(productsToFill)}
                </strong>
              </div>
            </div>
          </div>
          {periodLocations.length > 0 && (
            <section aria-label="Per vestiging">
              <p className="text-sm font-medium mb-2">
                Per vestiging · {period}
              </p>
              <div className="grid gap-3 md:grid-cols-2">
                {periodLocations.map((row) => (
                  <LocationCard
                    key={row.location}
                    row={row}
                    stockLabel="Voorraad nu"
                    intake={intakeOf(row.location)}
                    stock={stockOf(row.location)}
                    stockLoadedAt={stock?.loadedAt ?? null}
                    onFilter={
                      loc === "Alle" && splitLocations
                        ? () => update({ locatie: row.location })
                        : undefined
                    }
                  />
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">
                Elke vestiging rekent alleen met haar eigen voorraad en afname;
                voorraad van de ene vestiging dekt geen tekort van de andere.
              </p>
            </section>
          )}
        </CardContent>
      </Card>
      <div className="print:hidden space-y-4">
        {view === "perDag" ? (
          <>
            <DayNavigation
              days={days}
              selected={selectedDay}
              onSelect={(date) => update({ dag: date })}
            />
            <Card>
              <CardContent className="p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold capitalize">
                      {activeDay ? fullDay(activeDay.date) : "Dagplanning"}
                    </h3>
                    {activeDay && (
                      <p className="mt-1 font-semibold text-primary">
                        Te vullen:{" "}
                        <UnitText
                          totals={summarizeByUnit(
                            activeDay.items,
                            (i) => i.suggestedFill,
                          )}
                        />
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={details}
                        onChange={(e) =>
                          update({ details: e.target.checked ? "1" : null })
                        }
                        className="h-4 w-4 accent-primary"
                      />
                      Toon onderbouwing
                    </label>
                    <Label className="sr-only" htmlFor="fill-sort">
                      Sortering
                    </Label>
                    <select
                      id="fill-sort"
                      className={selectClass}
                      value={sort}
                      onChange={(e) => update({ sortering: e.target.value })}
                    >
                      <option value="fill">Meeste te vullen eerst</option>
                      <option value="product">Productnaam</option>
                      <option value="package">Verpakking</option>
                    </select>
                  </div>
                </div>
                {!filtered.fillPlan.length ? (
                  <EmptyList
                    text={
                      hasFilters
                        ? "Geen producten gevonden voor deze filters."
                        : "Geen vulplanning beschikbaar voor deze periode."
                    }
                    onClear={hasFilters ? clearFilters : undefined}
                  />
                ) : splitLocations ? (
                  dayLocations.map((row) => {
                    const own = (activeDay?.items ?? []).filter(
                      (i) => i.location === row.location,
                    );
                    return (
                      <section
                        key={row.location}
                        aria-label={row.location}
                        className="space-y-3"
                      >
                        <LocationDayHeading row={row} />
                        {own.length ? (
                          <DayList
                            items={sortFillItems(own, sort)}
                            details={details}
                            grouped
                          />
                        ) : (
                          <p className="rounded-md border border-dashed px-4 py-3 text-sm text-muted-foreground">
                            Geen vuladvies nodig in {row.location} op{" "}
                            {activeDay?.dayLabel ?? "deze dag"}.
                          </p>
                        )}
                      </section>
                    );
                  })
                ) : !activeDay?.items.length ? (
                  <EmptyList
                    text={`Geen vuladvies nodig op ${activeDay?.dayLabel ?? "deze dag"}.`}
                  />
                ) : (
                  <DayList
                    items={sortFillItems(activeDay.items, sort)}
                    details={details}
                  />
                )}
              </CardContent>
            </Card>
          </>
        ) : (
          <Card>
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <h3 className="text-lg font-semibold">
                  Per product · {horizonDays} werkdagen
                </h3>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={onlyFill}
                    onChange={(e) =>
                      update({ acties: e.target.checked ? "1" : null })
                    }
                  />
                  Alleen producten met vuladvies
                </label>
              </div>
              <p className="text-sm text-muted-foreground">
                Gesorteerd op eerste vuldag. Open ‘Dagverdeling’ voor voorraad
                en vraag per dag.
              </p>
              {products.length && splitLocations ? (
                groupByLocation(products).map((group) => {
                  const row = periodLocations.find(
                    (r) => r.location === group.location,
                  );
                  return (
                    <section
                      key={group.location}
                      aria-label={group.location}
                      className="space-y-3"
                    >
                      {row && <LocationDayHeading row={row} stockLabel="Voorraad nu" />}
                      <ProductList items={group.items} days={days} grouped />
                    </section>
                  );
                })
              ) : products.length ? (
                <ProductList items={products} days={days} />
              ) : (
                <EmptyList
                  text="Geen producten gevonden voor deze selectie."
                  onClear={hasFilters ? clearFilters : undefined}
                />
              )}
            </CardContent>
          </Card>
        )}
      </div>
      <div className="hidden print:block print-area fill-print">
        <h1>
          Vulplanning —{" "}
          {scope === "day" ? "geselecteerde dag" : "volledige periode"}
        </h1>
        <p>
          {dayRangeLabel(scopeDays)} · Locatie: {loc} · Type: {packageFilter}
        </p>
        <p>
          Vuladvies op basis van historische afname — geen bevestigde orders.
        </p>
        <p>
          {METHODS[method].label} · {bufferLabel}
          {q ? ` · Zoekfilter: ${q}` : ""}
        </p>
        <p>
          Afgedrukt op {new Date().toLocaleString("nl-NL")} ·{" "}
          {metadata["Gegevens opgehaald"]} gegevens opgehaald
        </p>
        {periodLocations.map((row) => (
          <p key={row.location}>
            Afname {row.location} bijgewerkt {intakeText(row.location)}
          </p>
        ))}
        <p>Voorraad opgehaald {stockLoadedText}</p>
        {scopeDays.map((day) => (
          <section key={day.date}>
            <h2>{fullDay(day.date)}</h2>
            <p>
              Te vullen:{" "}
              <UnitText
                totals={summarizeByUnit(day.items, (i) => i.suggestedFill)}
              />
            </p>
            {summarizeLocations(filtered.fillPlan, day.date).map((row) => {
              const own = day.items.filter((i) => i.location === row.location);
              return (
                <div key={row.location}>
                  <h3>
                    {row.location} — beginvoorraad{" "}
                    <UnitText totals={row.stock} />, verwachte vraag{" "}
                    <UnitText totals={row.demand} />, te vullen{" "}
                    <UnitText totals={row.fill} />
                  </h3>
                  {own.length ? (
                    <DayTable
                      items={sortFillItems(own, sort)}
                      details={true}
                      print
                      grouped
                    />
                  ) : (
                    <p>Geen vuladvies nodig in {row.location} op deze dag.</p>
                  )}
                </div>
              );
            })}
          </section>
        ))}
      </div>
    </div>
  );
}

function LocationFigures({
  row,
  stockLabel,
}: {
  row: LocationSummary;
  stockLabel: string;
}) {
  return (
    <dl className="grid grid-cols-3 gap-3 text-sm">
      <div>
        <dt className="text-muted-foreground">{stockLabel}</dt>
        <dd className="mt-1 font-semibold">
          <UnitText totals={row.stock} compact />
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Verwachte vraag</dt>
        <dd className="mt-1 font-semibold">
          <UnitText totals={row.demand} compact />
        </dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Te vullen</dt>
        <dd className="mt-1 font-semibold text-primary">
          <UnitText totals={row.fill} compact />
        </dd>
      </div>
    </dl>
  );
}
function LocationCard({
  row,
  stockLabel,
  intake,
  stock,
  stockLoadedAt,
  onFilter,
}: {
  row: LocationSummary;
  stockLabel: string;
  intake?: IntakeFreshness;
  stock?: StockFreshness;
  stockLoadedAt?: string | null;
  onFilter?: () => void;
}) {
  const missed = intake?.lastDeliveryDate
    ? missedWorkdays(intake.lastDeliveryDate, new Date())
    : 0;
  return (
    <div
      role="group"
      aria-label={`Vestiging ${row.location}`}
      className="rounded-md border p-3 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{row.location}</h3>
        <span className="text-xs text-muted-foreground">
          {nl(row.productsToFill)} van {nl(row.products)} producten met
          vuladvies
        </span>
      </div>
      <LocationFigures row={row} stockLabel={stockLabel} />
      {stockLoadedAt && (
        <p className="text-sm text-muted-foreground">
          Voorraad opgehaald{" "}
          <span className="font-medium text-foreground">
            {formatIntakeMoment(stockLoadedAt)}
          </span>
          {stock
            ? ` · ${nl(stock.rows)} voorraadregels${stock.newestRowAt ? `, nieuwste toegevoegd ${formatIntakeMoment(stock.newestRowAt)}` : ""}`
            : " · geen voorraadregels voor deze vestiging"}
        </p>
      )}
      <p className="text-sm text-muted-foreground">
        {intake?.lastDeliveryDate ? (
          <>
            Afname bijgewerkt t/m{" "}
            <span className="font-medium text-foreground">
              {formatIntakeDay(intake.lastDeliveryDate)}
            </span>
            {intake.lastReceivedAt
              ? ` · binnengekomen ${formatIntakeMoment(intake.lastReceivedAt)}`
              : ""}
          </>
        ) : (
          "Geen afname geladen voor deze vestiging"
        )}
      </p>
      {missed > 0 && (
        <p
          role="status"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm"
        >
          Afname loopt {missed} {missed === 1 ? "werkdag" : "werkdagen"} achter
          — de verwachte vraag kan te laag uitvallen.
        </p>
      )}
      {onFilter && (
        <Button variant="outline" size="sm" onClick={onFilter}>
          Alleen {row.location} tonen
        </Button>
      )}
    </div>
  );
}
function LocationDayHeading({
  row,
  stockLabel = "Beginvoorraad",
}: {
  row: LocationSummary;
  stockLabel?: string;
}) {
  return (
    <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-2">
      <h4 className="font-semibold">{row.location}</h4>
      <LocationFigures row={row} stockLabel={stockLabel} />
    </div>
  );
}
function Choice({
  label,
  value,
  options,
  labels,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  labels?: string[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="min-w-0">
      <span className="text-sm font-medium">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex mt-1 rounded-md border p-1 bg-muted/30 gap-1"
      >
        {options.map((option, i) => (
          <Button
            key={option}
            variant={value === option ? "secondary" : "ghost"}
            aria-pressed={value === option}
            size="sm"
            className={cn(
              "flex-1 min-h-9",
              value === option && "bg-background shadow-sm ring-1 ring-border",
            )}
            onClick={() => onChange(option)}
          >
            {labels?.[i] ??
              (label === "Type" && option === "Alle" ? "Alle types" : option)}
          </Button>
        ))}
      </div>
    </div>
  );
}
function DayNavigation({
  days,
  selected,
  onSelect,
}: {
  days: FillPlanDay[];
  selected: string;
  onSelect: (date: string) => void;
}) {
  const index = days.findIndex((d) => d.date === selected);
  const dayButton = (day: FillPlanDay) => (
    <button
      type="button"
      key={day.date}
      aria-pressed={day.date === selected}
      onClick={() => onSelect(day.date)}
      className={cn(
        "min-w-36 md:min-w-0 shrink-0 rounded-md border px-3 py-3 text-left focus-visible:ring-2 focus-visible:ring-ring",
        day.date === selected
          ? "bg-primary/10 border-primary text-foreground ring-1 ring-primary"
          : "bg-card border-border hover:bg-muted/40",
      )}
    >
      <span className="block capitalize font-medium text-sm">
        {day.dayLabel}
      </span>
      <span
        className={cn(
          "block mt-1 text-sm",
          day.items.length ? "text-primary" : "text-muted-foreground",
        )}
      >
        {day.items.length ? (
          <UnitText
            totals={summarizeByUnit(day.items, (i) => i.suggestedFill)}
            compact
          />
        ) : (
          "Niets te vullen"
        )}
      </span>
    </button>
  );
  return (
    <div className="space-y-2">
      <div className="md:hidden flex justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={index <= 0}
          onClick={() => onSelect(days[index - 1].date)}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Vorige dag
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={index < 0 || index >= days.length - 1}
          onClick={() => onSelect(days[index + 1].date)}
        >
          Volgende dag
          <ChevronRight className="h-4 w-4 ml-1" />
        </Button>
      </div>
      <div
        className="md:hidden flex gap-2 overflow-x-auto pb-2"
        role="group"
        aria-label="Kies planningsdag"
      >
        {days.map(dayButton)}
      </div>
      <div
        className="hidden md:block space-y-2"
        role="group"
        aria-label="Kies planningsdag"
      >
        {Array.from({ length: Math.ceil(days.length / 5) }, (_, i) => (
          <div key={i}>
            {days.length > 5 && (
              <p className="text-xs text-muted-foreground mb-1">
                {dayRangeLabel(days.slice(i * 5, i * 5 + 5))}
              </p>
            )}
            <div className="grid grid-cols-5 gap-2">
              {days.slice(i * 5, i * 5 + 5).map(dayButton)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
const keyFor = (item: {
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  isBundle: boolean;
}) =>
  `${item.product}_${item.packageType}_${item.location}_${item.capacityPerUnit}_${item.isBundle}`;
function ProductName({
  item,
}: {
  item: {
    product: string;
    packageType: string;
    isBundle: boolean;
    packSize: number;
  };
}) {
  return (
    <div className="min-w-0">
      <span className="font-medium break-words">{item.product}</span>
      <span className="block text-sm text-muted-foreground mt-1 break-words">
        {item.packageType || (item.isBundle ? "Bundel" : "Cilinder")}
        {item.isBundle && item.packSize > 1
          ? ` · ${item.packSize} cilinders per bundel`
          : ""}
      </span>
    </div>
  );
}
function DayTable({
  items,
  details,
  print = false,
  grouped = false,
}: {
  items: FillPlanDayProductItem[];
  details: boolean;
  print?: boolean;
  grouped?: boolean;
}) {
  const showLocation =
    !grouped && (print || new Set(items.map((i) => i.location)).size > 1);
  return (
    <div className={cn("rounded-md border", !print && "overflow-x-auto")}>
      <Table>
        <TableHeader className="bg-muted/50">
          <TableRow>
            <TableHead>Product en verpakking</TableHead>
            {showLocation && <TableHead>Locatie</TableHead>}
            <TableHead className="text-right">Capaciteit</TableHead>
            <TableHead className="text-right">
              Verwachte beginvoorraad
            </TableHead>
            <TableHead className="text-right">Verwachte vraag</TableHead>
            {details && (
              <>
                <TableHead className="text-right">Bufferdoel</TableHead>
                <TableHead className="text-right">Tekort</TableHead>
              </>
            )}
            <TableHead className="text-right">Te vullen</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={keyFor(item)}>
              <TableCell className="min-w-56">
                <ProductName item={item} />
                {!showLocation && !grouped && (
                  <span className="text-xs text-muted-foreground">
                    {item.location}
                  </span>
                )}
              </TableCell>
              {showLocation && <TableCell>{item.location}</TableCell>}
              <TableCell className="text-right whitespace-nowrap">
                {formatLiters(item.displayCapacityLiters)}
              </TableCell>
              <TableCell className="text-right">
                {nl(item.projectedStockBefore)}
              </TableCell>
              <TableCell className="text-right">
                {nl(item.expectedDemand)}
              </TableCell>
              {details && (
                <>
                  <TableCell className="text-right">
                    {nl(item.safetyTarget)}
                  </TableCell>
                  <TableCell className="text-right">
                    {nl(shortageAfterDemand(item))}
                  </TableCell>
                </>
              )}
              <TableCell className="text-right whitespace-nowrap font-semibold text-primary">
                {nl(item.suggestedFill)}
                <span className="block font-normal text-xs text-muted-foreground">
                  {unitWord(item.isBundle, item.suggestedFill)}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
function DayList({
  items,
  details,
  grouped = false,
}: {
  items: FillPlanDayProductItem[];
  details: boolean;
  grouped?: boolean;
}) {
  return (
    <>
      <div className="hidden lg:block">
        <DayTable items={items} details={details} grouped={grouped} />
      </div>
      <div className="lg:hidden space-y-3">
        {items.map((item) => (
          <div key={keyFor(item)} className="rounded-md border p-4 space-y-3">
            <ProductName item={item} />
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">
                {item.location} · {formatLiters(item.displayCapacityLiters)}
              </span>
              <span className="font-semibold text-primary text-right">
                {nl(item.suggestedFill)}{" "}
                {unitWord(item.isBundle, item.suggestedFill)} te vullen
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 bg-muted/30 rounded p-3 text-sm">
              <div>
                <span className="text-muted-foreground">Beginvoorraad</span>
                <strong className="block">
                  {nl(item.projectedStockBefore)}
                </strong>
              </div>
              <div>
                <span className="text-muted-foreground">Verwachte vraag</span>
                <strong className="block">{nl(item.expectedDemand)}</strong>
              </div>
            </div>
            <details open={details || undefined}>
              <summary className="cursor-pointer text-sm font-medium py-1">
                Onderbouwing
              </summary>
              <div className="text-sm mt-2 text-muted-foreground">
                Bufferdoel: {nl(item.safetyTarget)} · Tekort:{" "}
                {nl(shortageAfterDemand(item))}{" "}
                {unitWord(item.isBundle, shortageAfterDemand(item))}
              </div>
            </details>
          </div>
        ))}
      </div>
    </>
  );
}
function ProductDetails({
  item,
  days,
}: {
  item: FillPlanItem;
  days: FillPlanDay[];
}) {
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium py-2">
        Dagverdeling
      </summary>
      <div className="space-y-2 mt-1">
        {item.perDay.map((day) => (
          <div key={day.date} className="border-t pt-2 text-sm">
            <p className="font-medium capitalize">
              {days.find((d) => d.date === day.date)?.dayLabel ?? day.date} ·{" "}
              {nl(day.suggestedFill)}{" "}
              {unitWord(item.isBundle, day.suggestedFill)} te vullen
            </p>
            <p className="text-muted-foreground">
              Beginvoorraad {nl(day.projectedStockBefore)} · Vraag{" "}
              {nl(day.expectedDemand)} · Buffer {nl(day.safetyTarget)} ·
              Eindvoorraad {nl(day.endStock)}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
}
function ProductList({
  items,
  days,
  grouped = false,
}: {
  items: FillPlanItem[];
  days: FillPlanDay[];
  grouped?: boolean;
}) {
  const showLocation =
    !grouped && new Set(items.map((i) => i.location)).size > 1;
  return (
    <>
      <div className="hidden lg:block rounded-md border overflow-x-auto">
        <Table>
          <TableHeader className="bg-muted/50">
            <TableRow>
              <TableHead className="sticky left-0 bg-muted z-10">
                Product en verpakking
              </TableHead>
              {showLocation && <TableHead>Locatie</TableHead>}
              <TableHead className="text-right">Capaciteit</TableHead>
              <TableHead className="text-right">Startvoorraad</TableHead>
              {days.map((day) => (
                <TableHead
                  key={day.date}
                  className="text-right min-w-24 capitalize"
                >
                  {day.dayLabel}
                </TableHead>
              ))}
              <TableHead className="text-right min-w-28">
                Totaal te vullen
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item) => (
              <TableRow key={keyFor(item)}>
                <TableCell className="sticky left-0 bg-card z-10 min-w-64 max-w-80">
                  <ProductName item={item} />
                  {!showLocation && !grouped && (
                    <span className="text-xs text-muted-foreground">
                      {item.location}
                    </span>
                  )}
                  <ProductDetails item={item} days={days} />
                </TableCell>
                {showLocation && <TableCell>{item.location}</TableCell>}
                <TableCell className="text-right whitespace-nowrap">
                  {formatLiters(item.displayCapacityLiters)}
                </TableCell>
                <TableCell className="text-right">
                  {nl(item.startStock)}
                </TableCell>
                {item.perDay.map((day) => (
                  <TableCell
                    key={day.date}
                    className="text-right whitespace-nowrap"
                  >
                    <span
                      className={
                        day.suggestedFill
                          ? "font-semibold text-primary"
                          : "text-muted-foreground"
                      }
                    >
                      {day.suggestedFill ? nl(day.suggestedFill) : "—"}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      vraag {nl(day.expectedDemand)}
                    </span>
                  </TableCell>
                ))}
                <TableCell className="text-right font-semibold">
                  {item.totalSuggestedFill ? (
                    <>
                      {nl(item.totalSuggestedFill)}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {unitWord(item.isBundle, item.totalSuggestedFill)}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-normal text-muted-foreground">
                      Geen vuladvies
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <div className="lg:hidden space-y-3">
        {items.map((item) => (
          <div key={keyFor(item)} className="rounded-md border p-4 space-y-2">
            <ProductName item={item} />
            <p className="text-sm text-muted-foreground">
              {item.location} · {formatLiters(item.displayCapacityLiters)} ·
              Startvoorraad {nl(item.startStock)}
            </p>
            <p className="font-semibold text-primary">
              {nl(item.totalSuggestedFill)}{" "}
              {unitWord(item.isBundle, item.totalSuggestedFill)} te vullen in de
              periode
            </p>
            <p className="text-sm">
              Verwachte vraag: {nl(item.totalExpectedDemand)}{" "}
              {unitWord(item.isBundle, item.totalExpectedDemand)}
            </p>
            <ProductDetails item={item} days={days} />
          </div>
        ))}
      </div>
    </>
  );
}
