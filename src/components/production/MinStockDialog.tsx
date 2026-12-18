import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  RotateCcw,
  Search,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getGasColor } from "@/constants/gasColors";
import type { ItalyProductsConfig } from "@/lib/fillPlanItaly";
import type { LeadTimeConfig } from "@/lib/fillPlanLeadTime";
import type { FillPlanProductInput } from "@/lib/fillPlanning";
import {
  cleanFillProductName,
  containerUnitWord,
  formatPackageBadge,
} from "@/lib/fillPlanPresentation";
import {
  computeOptimalMinStockCatalog,
  type MinStockConfig,
  type MinStockMap,
  type MinStockRegime,
  type MinStockServiceLevel,
  type OptimalMinStockEntry,
} from "@/lib/fillPlanMinStock";
import { cn } from "@/lib/utils";

export interface MinStockSelectableItem {
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  startStock: number;
  demand12w: number;
}

type MinStockFilter = "all" | "below" | "zero" | "configured" | "manual";

const SERVICE_LEVEL_OPTIONS: {
  value: MinStockServiceLevel;
  label: string;
  hint: string;
}[] = [
  { value: 90, label: "90% · Zuinig", hint: "Lagere voorraad, snellere omloop" },
  {
    value: 95,
    label: "95% · Optimaal",
    hint: "Aanbevolen balans afname/vloerruimte",
  },
  { value: 98, label: "98% · Ruim", hint: "Extra buffer tegen piekafname" },
];

const REGIME_BADGES: Record<
  MinStockRegime,
  { label: string; className: string }
> = {
  snelloper: {
    label: "Snelloper",
    className:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
  },
  periodiek: {
    label: "Periodiek",
    className:
      "border-[#004B86]/25 bg-[#004B86]/10 text-[#004B86] dark:border-[#62B5E5]/30 dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]",
  },
  incidenteel: {
    label: "Incidenteel",
    className:
      "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  extern: {
    label: "Extern besteld",
    className: "border-border bg-muted text-muted-foreground",
  },
  via_emmen_300bar: {
    label: "Via Emmen (300 bar)",
    className: "border-border bg-muted text-muted-foreground",
  },
  geen_afname: {
    label: "Geen afname (12w)",
    className: "border-border bg-muted/60 text-muted-foreground",
  },
};

function fallbackInputsFromSelectable(
  items: MinStockSelectableItem[],
): FillPlanProductInput[] {
  return items.map((it, idx) => ({
    key: `fb_${idx}_${it.product}_${it.location}_${it.capacityPerUnit}`,
    product: it.product,
    packageType: it.packageType,
    location: it.location,
    capacityPerUnit: it.capacityPerUnit,
    displayCapacityLiters: it.displayCapacityLiters,
    isBundle: it.isBundle,
    packSize: it.packSize,
    startStock: it.startStock,
    weekdayTotals12w: [
      it.demand12w / 5,
      it.demand12w / 5,
      it.demand12w / 5,
      it.demand12w / 5,
      it.demand12w / 5,
    ],
    customerSchedules: [],
  }));
}

export function MinStockDialog({
  open,
  onOpenChange,
  inputs,
  items = [],
  minStockConfig,
  leadTimeConfig,
  italyConfig,
  initialSearch = "",
  isSaving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputs?: FillPlanProductInput[];
  items?: MinStockSelectableItem[];
  minStockConfig: MinStockConfig;
  leadTimeConfig?: LeadTimeConfig;
  italyConfig?: ItalyProductsConfig;
  initialSearch?: string;
  isSaving: boolean;
  onSave: (
    nextConfig: MinStockConfig,
    resolvedValues: MinStockMap,
  ) => Promise<void> | void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<MinStockFilter>("all");
  const [draft, setDraft] = useState<MinStockConfig>(minStockConfig);

  useEffect(() => {
    if (!open) return;
    setDraft({
      ...minStockConfig,
      overrides: { ...(minStockConfig.overrides || {}) },
    });
    setSearch(initialSearch);
    setFilter("all");
  }, [open, minStockConfig, initialSearch]);

  const sourceInputs = useMemo(
    () =>
      inputs && inputs.length > 0 ? inputs : fallbackInputsFromSelectable(items),
    [inputs, items],
  );

  const optimalCatalog = useMemo(
    () =>
      computeOptimalMinStockCatalog(sourceInputs, {
        serviceLevel: draft.serviceLevel,
        leadTimeConfig,
        italyConfig,
      }),
    [sourceInputs, draft.serviceLevel, leadTimeConfig, italyConfig],
  );

  const rows = useMemo(() => {
    return optimalCatalog.map((entry: OptimalMinStockEntry) => {
      const hasSpecificOverride = Object.prototype.hasOwnProperty.call(
        draft.overrides,
        entry.key,
      );
      const hasLegacyOverride =
        !hasSpecificOverride &&
        Object.prototype.hasOwnProperty.call(draft.overrides, entry.legacyKey);
      const isOverridden = hasSpecificOverride || hasLegacyOverride;
      const overrideVal = hasSpecificOverride
        ? draft.overrides[entry.key]
        : hasLegacyOverride
          ? draft.overrides[entry.legacyKey]
          : undefined;

      const effectiveMinStock = isOverridden
        ? (overrideVal ?? 0)
        : draft.autoOptimal
          ? entry.optimalMinStock
          : 0;

      return {
        ...entry,
        cleanName: cleanFillProductName(entry.product),
        badge: formatPackageBadge(entry),
        effectiveMinStock,
        isOverridden,
        belowMin:
          effectiveMinStock > 0 && entry.startStockUnits < effectiveMinStock,
      };
    });
  }, [optimalCatalog, draft.overrides, draft.autoOptimal]);

  const resolvedMap = useMemo<MinStockMap>(() => {
    const out: MinStockMap = {};
    for (const r of rows) {
      if (r.effectiveMinStock > 0) {
        out[r.key] = Math.round(r.effectiveMinStock);
      }
    }
    return out;
  }, [rows]);

  const configuredCount = useMemo(
    () => rows.filter((r) => r.effectiveMinStock > 0).length,
    [rows],
  );
  const belowMinCount = useMemo(
    () => rows.filter((r) => r.belowMin).length,
    [rows],
  );
  const zeroStockCount = useMemo(
    () =>
      rows.filter(
        (r) =>
          r.startStockUnits <= 0 &&
          r.demand12wUnits > 0 &&
          r.regime !== "extern" &&
          r.regime !== "via_emmen_300bar",
      ).length,
    [rows],
  );
  const manualOverrideCount = useMemo(
    () => rows.filter((r) => r.isOverridden).length,
    [rows],
  );

  const setRowValue = (
    row: (typeof rows)[number],
    raw: string,
  ) => {
    const trimmed = raw.trim();
    setDraft((prev) => {
      const nextOverrides = { ...prev.overrides };
      // Verwijder evt. verouderde legacyKey wanneer we op de specifieke sleutel schrijven
      if (row.legacyKey !== row.key) {
        delete nextOverrides[row.legacyKey];
      }

      if (trimmed === "") {
        if (prev.autoOptimal && row.optimalMinStock > 0) {
          nextOverrides[row.key] = 0;
        } else {
          delete nextOverrides[row.key];
        }
        return { ...prev, overrides: nextOverrides };
      }

      const n = Math.max(0, Math.min(9999, Math.round(Number(trimmed) || 0)));
      if (prev.autoOptimal) {
        if (n === row.optimalMinStock) {
          delete nextOverrides[row.key];
        } else {
          nextOverrides[row.key] = n;
        }
      } else {
        if (n > 0) nextOverrides[row.key] = n;
        else delete nextOverrides[row.key];
      }
      return { ...prev, overrides: nextOverrides };
    });
  };

  const resetRowToOptimal = (row: (typeof rows)[number]) => {
    setDraft((prev) => {
      const nextOverrides = { ...prev.overrides };
      delete nextOverrides[row.key];
      delete nextOverrides[row.legacyKey];
      return { ...prev, overrides: nextOverrides };
    });
  };

  const resetAllOverrides = () => {
    setDraft((prev) => ({
      ...prev,
      autoOptimal: true,
      overrides: {},
    }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "configured" && !(row.effectiveMinStock > 0)) return false;
      if (filter === "below" && !row.belowMin) return false;
      if (
        filter === "zero" &&
        !(
          row.startStockUnits <= 0 &&
          row.demand12wUnits > 0 &&
          row.regime !== "extern" &&
          row.regime !== "via_emmen_300bar"
        )
      ) {
        return false;
      }
      if (filter === "manual" && !row.isOverridden) return false;
      if (!q) return true;
      return (
        row.cleanName.toLowerCase().includes(q) ||
        row.product.toLowerCase().includes(q) ||
        row.packageType.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q) ||
        row.badge.toLowerCase().includes(q)
      );
    });
  }, [rows, filter, search]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
            Optimale minimumvoorraad per product
          </DialogTitle>
          <DialogDescription>
            Berekent per product, verpakking en vestiging automatisch de optimale
            minimumvoorraad uit de 12-weken afnamehistorie, dagvariatie,
            vulrekgrootte (16/60) en doorlooptijd. Je kunt elk product hieronder
            ook handmatig bijstellen.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Automatische modus + servicegraad */}
          <div className="rounded-lg border border-[#004B86]/25 bg-[#004B86]/[0.04] p-3 space-y-2.5 dark:border-[#62B5E5]/30 dark:bg-[#62B5E5]/[0.06]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Switch
                  id="auto-optimal-min-stock"
                  aria-label="Automatisch optimale minimumvoorraad uit afname"
                  checked={draft.autoOptimal}
                  onCheckedChange={(checked) =>
                    setDraft((prev) => ({ ...prev, autoOptimal: checked }))
                  }
                />
                <label
                  htmlFor="auto-optimal-min-stock"
                  className="cursor-pointer text-sm font-semibold text-foreground flex items-center gap-1.5"
                >
                  <Sparkles className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5]" />
                  Automatisch uit afname bepalen
                </label>
              </div>
              {manualOverrideCount > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1.5 text-xs bg-background"
                  onClick={resetAllOverrides}
                >
                  <RotateCcw className="h-3 w-3" />
                  Handmatige afwijkingen wissen ({manualOverrideCount})
                </Button>
              )}
            </div>

            {draft.autoOptimal && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#004B86]/15 dark:border-[#62B5E5]/20">
                <span className="text-xs font-medium text-muted-foreground">
                  Veiligheidsprofiel (servicegraad):
                </span>
                <div
                  role="group"
                  aria-label="Servicegraad minimumvoorraad"
                  className="inline-flex rounded-md border bg-background p-0.5 text-xs"
                >
                  {SERVICE_LEVEL_OPTIONS.map((opt) => {
                    const active = draft.serviceLevel === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        title={opt.hint}
                        aria-pressed={active}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            serviceLevel: opt.value,
                          }))
                        }
                        className={cn(
                          "rounded px-2.5 py-1 font-medium transition-colors",
                          active
                            ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Zoek product, inhoud of vestiging (bv. Argon 4.8, Menggas, Tilburg)…"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap rounded-md border bg-muted/40 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilter("all")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "all"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Alle ({rows.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("below")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "below"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Onder minimum ({belowMinCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter("zero")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "zero"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <AlertTriangle className="h-3 w-3 text-amber-500" />
                0-voorraad ({zeroStockCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter("configured")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "configured"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Ingesteld ({configuredCount})
              </button>
              {manualOverrideCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilter("manual")}
                  className={cn(
                    "rounded px-2.5 py-1 font-medium transition-colors",
                    filter === "manual"
                      ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Handmatig ({manualOverrideCount})
                </button>
              )}
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">
              {configuredCount} {configuredCount === 1 ? "product" : "producten"}{" "}
              met minimumvoorraad
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-md border divide-y">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Geen producten gevonden voor deze selectie.
              </p>
            ) : (
              filtered.map((row) => {
                const val = row.effectiveMinStock;
                const isEmmen = row.location === "Emmen";
                const regimeMeta = REGIME_BADGES[row.regime];
                const unit = containerUnitWord(row, val || row.optimalMinStock || 1);
                return (
                  <div
                    key={row.key}
                    className={cn(
                      "flex items-center justify-between gap-3 px-3 py-2.5 text-sm",
                      val > 0 && "bg-[#004B86]/[0.03]",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                          style={{
                            backgroundColor: getGasColor(
                              row.cleanName,
                              "#004B86",
                            ),
                          }}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-foreground break-words">
                          {row.cleanName}
                        </span>
                        <span className="rounded border bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground">
                          {row.badge}
                        </span>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                            isEmmen
                              ? "bg-[#F26B43]/15 text-[#b5411f] dark:text-[#fdba74]"
                              : "bg-[#004B86]/12 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]",
                          )}
                        >
                          {row.location}
                        </span>
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 text-[10px] font-medium",
                            regimeMeta.className,
                          )}
                        >
                          {regimeMeta.label}
                        </span>
                        {row.isOverridden && (
                          <span className="rounded border border-purple-500/30 bg-purple-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:text-purple-300">
                            Handmatig
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 pl-4 text-xs text-muted-foreground tabular-nums">
                        Actuele voorraad:{" "}
                        <strong
                          className={
                            row.startStockUnits <= 0
                              ? "text-destructive"
                              : row.belowMin
                                ? "text-amber-700 dark:text-amber-300"
                                : "text-foreground"
                          }
                        >
                          {row.startStockUnits}
                        </strong>{" "}
                        · afname 12 wkn: {row.demand12wUnits}
                        {row.optimalMinStock > 0 && (
                          <>
                            {" "}
                            ·{" "}
                            <span className="text-foreground/85">
                              advies: <strong>{row.optimalMinStock}</strong> (
                              {row.reason})
                            </span>
                          </>
                        )}
                        {row.optimalMinStock === 0 && (
                          <> · {row.reason}</>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {row.isOverridden && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                          title={`Herstel optimaal advies (${row.optimalMinStock} ${unit})`}
                          aria-label={`Herstel optimaal advies voor ${row.cleanName} ${row.location}`}
                          onClick={() => resetRowToOptimal(row)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <label htmlFor={`min-${row.key}`} className="sr-only">
                        Minimumvoorraad {row.cleanName} {row.location}
                      </label>
                      <Input
                        id={`min-${row.key}`}
                        type="number"
                        min={0}
                        max={9999}
                        value={val > 0 ? val : row.isOverridden ? 0 : ""}
                        placeholder="0"
                        className="h-8 w-20 text-right tabular-nums"
                        onChange={(e) => setRowValue(row, e.target.value)}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
          >
            Annuleren
          </Button>
          <Button
            type="button"
            disabled={isSaving}
            onClick={() => onSave(draft, resolvedMap)}
          >
            {isSaving ? "Opslaan…" : "Opslaan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
