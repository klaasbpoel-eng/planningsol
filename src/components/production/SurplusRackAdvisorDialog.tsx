import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Cylinder,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getGasColor } from "@/constants/gasColors";
import { supabase } from "@/integrations/supabase/client";
import type { ItalyProductsConfig } from "@/lib/fillPlanItaly";
import type { FillPlanProductInput, LocFilter } from "@/lib/fillPlanning";
import {
  buildSurplusOptionCatalog,
  computeProductionFillsMap,
  computeSurplusRackAdvice,
  defaultRackSizeForSelection,
  type ProductionFillRow,
  type SurplusPressure,
  type SurplusRackStrategy,
} from "@/lib/fillPlanSurplusRack";
import { cn } from "@/lib/utils";

interface SurplusRackAdvisorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputs?: FillPlanProductInput[];
  initialLocation?: LocFilter;
  italyConfig?: ItalyProductsConfig;
}

function fmtDays(days: number): string {
  if (!Number.isFinite(days)) return "∞";
  if (days >= 365) return `${(days / 365).toFixed(1).replace(".", ",")} jr`;
  return `${days.toFixed(1).replace(".", ",")} d`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

function coverageBadgeClass(days: number): string {
  if (days < 21) {
    return "border-destructive/30 bg-destructive/10 text-destructive";
  }
  if (days <= 45) {
    return "border-warning/30 bg-warning/10 text-warning";
  }
  return "border-success/30 bg-success/10 text-success";
}

function racksLabel(count: number): string {
  return count === 1 ? "1 bak" : `${count} bakken`;
}

export function SurplusRackAdvisorDialog({
  open,
  onOpenChange,
  inputs = [],
  initialLocation = "Alle",
  italyConfig,
}: SurplusRackAdvisorDialogProps) {
  const catalog = useMemo(() => buildSurplusOptionCatalog(inputs), [inputs]);

  const [location, setLocation] = useState<"Emmen" | "Tilburg">("Emmen");
  const [family, setFamily] = useState<string>("Weldmix");
  const [capacityLiters, setCapacityLiters] = useState<number>(50);
  const [pressure, setPressure] = useState<SurplusPressure>("200");
  const [rackCount, setRackCount] = useState<number>(2);
  const [customRackSize, setCustomRackSize] = useState<number | null>(null);
  const [strategy, setStrategy] = useState<SurplusRackStrategy>("coverage");

  // Vandaag in Productie geboekte vullingen (1 lichte query bij openen)
  const [todayProductionRows, setTodayProductionRows] = useState<ProductionFillRow[]>([]);
  const [productionStatus, setProductionStatus] = useState<
    "idle" | "loading" | "loaded" | "error"
  >("idle");
  // Handmatige correcties per genormaliseerde productsleutel (overschrijven Productie-waarde)
  const [manualOverrides, setManualOverrides] = useState<Record<string, number>>({});

  // Initialiseer filters bij openen op de actieve vestiging (of Emmen) en Weldmix 50L 200 bar als beschikbaar
  useEffect(() => {
    if (!open) return;
    const defaultLoc: "Emmen" | "Tilburg" =
      initialLocation === "Tilburg"
        ? "Tilburg"
        : catalog.locations.includes("Emmen")
          ? "Emmen"
          : catalog.locations[0] ?? "Emmen";
    setLocation(defaultLoc);

    const defaultFamily = catalog.families.includes("Weldmix")
      ? "Weldmix"
      : catalog.families[0] ?? "Weldmix";
    setFamily(defaultFamily);

    const caps = catalog.capacitiesByFamily[defaultFamily] ?? [50];
    const defaultCap = caps.includes(50) ? 50 : caps[0] ?? 50;
    setCapacityLiters(defaultCap);

    const pressures = catalog.pressuresByFamilyCap[`${defaultFamily}__${defaultCap}`] ?? ["200"];
    setPressure(pressures.includes("200") ? "200" : pressures[0] ?? "200");
    setCustomRackSize(null);
    setManualOverrides({});
  }, [open, initialLocation, catalog]);

  // Laad alleen de rijen van vandaag uit `Productie` wanneer de dialoog geopend is
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const todayIso = format(new Date(), "yyyy-MM-dd");

    async function loadTodayFills() {
      setProductionStatus("loading");
      try {
        const dynamicDb = supabase as unknown as {
          from: (table: string) => {
            select: (cols: string) => {
              gte: (col: string, val: string) => Promise<{
                data: ProductionFillRow[] | null;
                error: { message: string } | null;
              }>;
            };
          };
        };
        const { data, error } = await dynamicDb
          .from("Productie")
          .select("Product,Locatie,Capaciteit,Aantal,Druk,Datum")
          .gte("Datum", todayIso);
        if (cancelled) return;
        if (error) {
          setTodayProductionRows([]);
          setProductionStatus("error");
          return;
        }
        setTodayProductionRows(Array.isArray(data) ? data : []);
        setProductionStatus("loaded");
      } catch {
        if (!cancelled) {
          setTodayProductionRows([]);
          setProductionStatus("error");
        }
      }
    }

    void loadTodayFills();
    return () => {
      cancelled = true;
    };
  }, [open]);

  const availableCapacities = useMemo(
    () => catalog.capacitiesByFamily[family] ?? [],
    [catalog, family],
  );
  const availablePressures = useMemo<SurplusPressure[]>(
    () => catalog.pressuresByFamilyCap[`${family}__${capacityLiters}`] ?? ["200"],
    [catalog, family, capacityLiters],
  );

  // Houd inhoud en druk geldig bij wijziging van gasfamilie
  useEffect(() => {
    if (availableCapacities.length > 0 && !availableCapacities.includes(capacityLiters)) {
      setCapacityLiters(availableCapacities.includes(50) ? 50 : availableCapacities[0]);
      setCustomRackSize(null);
    }
  }, [availableCapacities, capacityLiters]);

  useEffect(() => {
    if (availablePressures.length > 0 && !availablePressures.includes(pressure)) {
      setPressure(availablePressures[0]);
    }
  }, [availablePressures, pressure]);

  const autoRackSize = defaultRackSizeForSelection(family, capacityLiters, pressure);
  const effectiveRackSize = customRackSize && customRackSize > 0 ? customRackSize : autoRackSize;

  const productionFillsMap = useMemo(
    () =>
      computeProductionFillsMap(todayProductionRows, {
        location,
        capacityLiters,
        pressure,
      }),
    [todayProductionRows, location, capacityLiters, pressure],
  );

  const extraFilledByKey = useMemo(() => {
    return { ...productionFillsMap, ...manualOverrides };
  }, [productionFillsMap, manualOverrides]);

  const totalExtraFilled = useMemo(
    () => Object.values(extraFilledByKey).reduce((s, v) => s + (v > 0 ? v : 0), 0),
    [extraFilledByKey],
  );
  const hasManualOverrides = Object.keys(manualOverrides).length > 0;

  const advice = useMemo(
    () =>
      computeSurplusRackAdvice(inputs, {
        location,
        family,
        capacityLiters,
        pressure,
        rackCount,
        rackSize: effectiveRackSize,
        strategy,
        extraFilledByKey,
        italyConfig,
      }),
    [
      inputs,
      location,
      family,
      capacityLiters,
      pressure,
      rackCount,
      effectiveRackSize,
      strategy,
      extraFilledByKey,
      italyConfig,
    ],
  );

  const allocationByKey = useMemo(() => {
    const map = new Map<string, { racks: number; cylinders: number; coverageAfter: number }>();
    for (const a of advice.primary?.allocations ?? []) {
      map.set(a.key, {
        racks: a.racks,
        cylinders: a.cylinders,
        coverageAfter: a.coverageAfter,
      });
    }
    return map;
  }, [advice.primary]);

  const setExtraForKey = (key: string, nextVal: number) => {
    const clamped = Math.max(0, Math.min(999, Math.round(nextVal)));
    setManualOverrides((prev) => ({ ...prev, [key]: clamped }));
  };

  const selectClass =
    "mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-4xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden sm:rounded-xl">
        <div className="h-1 w-full sol-accent-bar shrink-0" aria-hidden="true" />
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-border shrink-0 text-left">
          <DialogTitle className="flex items-center gap-2 text-lg font-display">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-sol-blue/15 bg-sol-blue/[0.08] text-sol-blue dark:border-sol-sky/25 dark:bg-sol-sky/15 dark:text-sol-sky">
              <Cylinder className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Bakken-advies (retour van keur / vrij)</span>
          </DialogTitle>
          <DialogDescription>
            Kies de beschikbare cilinders en zie direct welke mix op basis van voorraad en 12-wekenafname het slimst is om te vullen.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Selectiebalk */}
          <div className="rounded-lg border border-border bg-muted/35 p-3 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <Label htmlFor="surplus-loc" className="text-xs font-medium text-muted-foreground">
                  Vestiging
                </Label>
                <select
                  id="surplus-loc"
                  className={selectClass}
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value as "Emmen" | "Tilburg");
                    setManualOverrides({});
                  }}
                >
                  {catalog.locations.map((loc) => (
                    <option key={loc} value={loc}>
                      SOL {loc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="surplus-family" className="text-xs font-medium text-muted-foreground">
                  Gasfamilie
                </Label>
                <select
                  id="surplus-family"
                  className={selectClass}
                  value={family}
                  onChange={(e) => {
                    setFamily(e.target.value);
                    setManualOverrides({});
                  }}
                >
                  {catalog.families.map((fam) => (
                    <option key={fam} value={fam}>
                      {fam}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label htmlFor="surplus-cap" className="text-xs font-medium text-muted-foreground">
                  Inhoud
                </Label>
                <select
                  id="surplus-cap"
                  className={selectClass}
                  value={capacityLiters}
                  onChange={(e) => {
                    setCapacityLiters(Number(e.target.value));
                    setCustomRackSize(null);
                    setManualOverrides({});
                  }}
                >
                  {availableCapacities.map((cap) => (
                    <option key={cap} value={cap}>
                      {cap} L
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs font-medium text-muted-foreground">Druk</Label>
                <div className="mt-1 grid grid-cols-2 gap-1 rounded-md border border-input bg-background p-0.5 h-9">
                  {(["200", "300"] as const).map((p) => {
                    const enabled = availablePressures.includes(p);
                    const active = pressure === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={!enabled}
                        aria-pressed={active}
                        onClick={() => {
                          setPressure(p);
                          setManualOverrides({});
                        }}
                        className={cn(
                          "rounded text-xs font-semibold tabular-nums transition-colors disabled:opacity-35 disabled:cursor-not-allowed",
                          active
                            ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {p} bar
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/70">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-medium text-muted-foreground mr-1">
                  Vrije bakken ({effectiveRackSize} cil./bak):
                </span>
                {[1, 2, 3, 4].map((n) => {
                  const active = rackCount === n;
                  return (
                    <button
                      key={n}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRackCount(n)}
                      className={cn(
                        "rounded-md border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                        active
                          ? "border-sol-blue bg-sol-blue text-white dark:border-sol-sky dark:bg-sol-sky dark:text-slate-950"
                          : "border-border bg-background text-foreground hover:bg-muted",
                      )}
                    >
                      {racksLabel(n)} ({n * effectiveRackSize})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <Label htmlFor="surplus-racksize" className="text-xs text-muted-foreground whitespace-nowrap">
                  Per bak:
                </Label>
                <input
                  id="surplus-racksize"
                  type="number"
                  min={1}
                  max={100}
                  value={effectiveRackSize}
                  onChange={(e) => {
                    const n = Math.max(1, Math.min(100, Math.round(Number(e.target.value) || autoRackSize)));
                    setCustomRackSize(n);
                  }}
                  className="h-7 w-14 rounded-md border border-input bg-background px-2 text-center text-xs font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </div>
          </div>

          {/* Hoofdadvies */}
          {advice.primary ? (
            <div className="rounded-xl border border-sol-blue/25 bg-sol-blue/[0.05] dark:border-sol-sky/30 dark:bg-sol-sky/[0.08] p-4 space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-sol-blue dark:text-sol-sky">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Aanbevolen vulling · {racksLabel(advice.primary.totalRacks)} ({advice.primary.totalCylinders} st.)
                    </span>
                    {totalExtraFilled > 0 && (
                      <Badge variant="outline" className="text-xs border-sol-blue/30 text-sol-blue dark:border-sol-sky/35 dark:text-sol-sky">
                        Incl. +{totalExtraFilled} vandaag gevuld
                      </Badge>
                    )}
                  </div>
                  <p className="text-xl sm:text-2xl font-bold font-display text-foreground tracking-tight tabular-nums">
                    {advice.primary.headline}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed tabular-nums">
                    {advice.primary.summary}
                  </p>
                </div>

                {/* Strategie-keuze */}
                <div
                  role="group"
                  aria-label="Verdelingsstrategie"
                  className="inline-flex rounded-lg border border-border bg-background p-0.5 shrink-0"
                >
                  {(
                    [
                      ["coverage", "Laagste dekking"],
                      ["spread", "Spreiden"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = strategy === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setStrategy(key)}
                        className={cn(
                          "rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap",
                          active
                            ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {advice.alternative && (
                <div className="pt-2 border-t border-sol-blue/15 dark:border-sol-sky/20 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-muted-foreground">
                    <strong className="font-semibold text-foreground">
                      Alternatief ({advice.alternative.strategy === "spread" ? "spreiden" : "laagste dekking"}):
                    </strong>{" "}
                    <span className="tabular-nums">{advice.alternative.headline}</span> — {advice.alternative.summary}
                  </span>
                  <button
                    type="button"
                    onClick={() => setStrategy(advice.alternative!.strategy)}
                    className="font-semibold text-sol-blue dark:text-sol-sky hover:underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Gebruik dit
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-muted/30 p-4 text-sm text-muted-foreground flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Geen geschikte snellopers gevonden voor SOL {location} · {family} · {capacityLiters} L · {pressure} bar.
            </div>
          )}

          {/* Statusbalk Productie vandaag */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {productionStatus === "loading"
                ? "Vandaag gevulde batches uit Productie laden…"
                : productionStatus === "loaded"
                  ? "Vandaag gevulde aantallen uit Productie zijn meegenomen — pas aan met +/− of +16 als de sync nog loopt."
                  : "Vul bij 'Vandaag al gevuld' eventueel al gevulde aantallen in als de sync nog loopt."}
            </span>
            {hasManualOverrides && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs gap-1"
                onClick={() => setManualOverrides({})}
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset correcties
              </Button>
            )}
          </div>

          {/* Overzichtstabel geschikte mixen */}
          {advice.eligible.length > 0 && (
            <div className="rounded-lg border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Voorraad</TableHead>
                    <TableHead className="text-center">Vandaag al gevuld</TableHead>
                    <TableHead className="text-right">Afname/wk</TableHead>
                    <TableHead className="text-right">Dekking</TableHead>
                    <TableHead className="text-right">Advies</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {advice.eligible.map((item) => {
                    const alloc = allocationByKey.get(item.key);
                    const hasFill = item.extraFilledToday > 0;
                    return (
                      <TableRow
                        key={item.key}
                        className={cn(alloc && "bg-sol-blue/[0.04] dark:bg-sol-sky/[0.06]")}
                      >
                        <TableCell className="font-medium text-foreground">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="h-2.5 w-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: getGasColor(item.product) }}
                              aria-hidden="true"
                            />
                            <span className="truncate">{item.product}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {item.stockNow}
                          {hasFill && (
                            <span className="block text-xs font-semibold text-sol-blue dark:text-sol-sky">
                              → {item.effectiveStock}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              aria-label={`Minder vandaag gevuld voor ${item.product}`}
                              className="h-7 w-7"
                              disabled={item.extraFilledToday <= 0}
                              onClick={() =>
                                setExtraForKey(item.key, item.extraFilledToday - effectiveRackSize)
                              }
                            >
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            </Button>
                            <input
                              type="number"
                              min={0}
                              max={999}
                              aria-label={`Vandaag al gevuld voor ${item.product}`}
                              value={item.extraFilledToday}
                              onChange={(e) =>
                                setExtraForKey(item.key, Number(e.target.value) || 0)
                              }
                              className="h-7 w-12 rounded-md border border-input bg-background px-1 text-center text-xs font-semibold tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              aria-label={`Plus één bak (${effectiveRackSize}) voor ${item.product}`}
                              className="h-7 px-1.5 text-xs font-semibold tabular-nums gap-0.5"
                              onClick={() =>
                                setExtraForKey(item.key, item.extraFilledToday + effectiveRackSize)
                              }
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              {effectiveRackSize}
                            </Button>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {fmtNum(item.weeklyDemand)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <Badge
                            variant="outline"
                            className={cn("font-semibold", coverageBadgeClass(item.coverageDays))}
                          >
                            {fmtDays(item.coverageDays)}
                          </Badge>
                          {alloc && (
                            <span className="block text-xs text-muted-foreground mt-0.5">
                              → {fmtDays(alloc.coverageAfter)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap">
                          {alloc ? (
                            <Badge className="bg-sol-blue text-white hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950 font-semibold">
                              +{alloc.cylinders} ({racksLabel(alloc.racks)})
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {/* Uitgesloten / niet aanbevolen mixen */}
          {advice.ineligible.length > 0 && (
            <details className="group rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span>
                  Niet aanbevolen voor een volle bak ({advice.ineligible.length})
                </span>
                <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <ul className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5 text-xs">
                {advice.ineligible.map((item) => (
                  <li
                    key={item.key}
                    className="flex flex-wrap items-center justify-between gap-2 py-0.5"
                  >
                    <span className="font-medium text-foreground">
                      {item.product}{" "}
                      <span className="text-muted-foreground font-normal tabular-nums">
                        ({item.stockNow} op vrd · {fmtNum(item.weeklyDemand)}/wk)
                      </span>
                    </span>
                    <span className="text-muted-foreground">{item.ineligibleReason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 shrink-0 flex flex-row items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Gebaseerd op 12-wekenafname (84 kalenderdagen). Controleer fysiek ventiel en keurdatum.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Sluiten
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
