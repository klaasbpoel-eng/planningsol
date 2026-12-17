import { useEffect, useMemo, useState } from "react";
import { Clock, RotateCcw, Search } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { getGasColor } from "@/constants/gasColors";
import { isLikelySpecialMixture } from "@/lib/fillPlanItaly";
import {
  buildLeadTimeKey,
  clampLeadTimeDays,
  MAX_LEAD_TIME_WORKDAYS,
  type LeadTimeConfig,
} from "@/lib/fillPlanLeadTime";
import { is300BarProduct } from "@/lib/fillPlanning";
import { cleanFillProductName, formatPackageBadge } from "@/lib/fillPlanPresentation";
import { cn } from "@/lib/utils";
import type { MinStockSelectableItem } from "./MinStockDialog";

type LeadTimeFilter = "all" | "heavy" | "mixtures" | "configured";

export function LeadTimeDialog({
  open,
  onOpenChange,
  items,
  leadTimeConfig,
  initialSearch = "",
  isSaving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MinStockSelectableItem[];
  leadTimeConfig: LeadTimeConfig;
  initialSearch?: string;
  isSaving: boolean;
  onSave: (nextConfig: LeadTimeConfig) => Promise<void> | void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<LeadTimeFilter>("all");
  const [defaultDays, setDefaultDays] = useState<number>(1);
  const [overrides, setOverrides] = useState<Record<string, number>>({});

  const catalog = useMemo(() => {
    const byKey = new Map<
      string,
      MinStockSelectableItem & {
        key: string;
        cleanName: string;
        badge: string;
        is300Bar: boolean;
        isMixture: boolean;
      }
    >();
    for (const item of items) {
      if (!item.product || !item.location) continue;
      const is300Bar = is300BarProduct(item);
      // 300 bar cilinders en pakketten worden altijd in Emmen gevuld
      const effectiveLocation = is300Bar ? "Emmen" : item.location;
      const normalizedItem = { ...item, location: effectiveLocation };
      const key = buildLeadTimeKey(normalizedItem);
      const unitDiv = item.isBundle && item.packSize > 1 ? item.packSize : 1;
      const stockUnits = Math.round(item.startStock / unitDiv);
      const demUnits = Math.round(item.demand12w / unitDiv);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          ...normalizedItem,
          key,
          cleanName: cleanFillProductName(item.product),
          badge: formatPackageBadge(item),
          startStock: stockUnits,
          demand12w: demUnits,
          is300Bar,
          isMixture: isLikelySpecialMixture(item.product),
        });
      } else {
        existing.startStock += stockUnits;
        existing.demand12w += demUnits;
      }
    }
    return Array.from(byKey.values()).sort(
      (a, b) =>
        a.cleanName.localeCompare(b.cleanName, "nl") ||
        a.location.localeCompare(b.location, "nl") ||
        Number(b.isBundle) - Number(a.isBundle) ||
        a.displayCapacityLiters - b.displayCapacityLiters,
    );
  }, [items]);

  useEffect(() => {
    if (!open) return;
    setDefaultDays(clampLeadTimeDays(leadTimeConfig.defaultDays, 1));
    setOverrides({ ...leadTimeConfig.overrides });
    setSearch(initialSearch);
    setFilter("all");
  }, [open, leadTimeConfig, initialSearch]);

  const setProductDays = (key: string, raw: string) => {
    const trimmed = raw.trim();
    setOverrides((prev) => {
      const next = { ...prev };
      if (trimmed === "") {
        delete next[key];
        return next;
      }
      const n = clampLeadTimeDays(trimmed, defaultDays);
      if (n === defaultDays) {
        delete next[key];
      } else {
        next[key] = n;
      }
      return next;
    });
  };

  const activeOverrides = useMemo(() => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(overrides)) {
      const clamped = clampLeadTimeDays(v, defaultDays);
      if (clamped !== defaultDays) out[k] = clamped;
    }
    return out;
  }, [overrides, defaultDays]);

  const configuredCount = Object.keys(activeOverrides).length;
  const heavyCount = useMemo(
    () => catalog.filter((r) => r.is300Bar || r.isBundle).length,
    [catalog],
  );
  const mixtureCount = useMemo(
    () => catalog.filter((r) => r.isMixture).length,
    [catalog],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((row) => {
      const hasOverride = Object.prototype.hasOwnProperty.call(
        activeOverrides,
        row.key,
      );
      if (filter === "configured" && !hasOverride) return false;
      if (filter === "heavy" && !(row.is300Bar || row.isBundle)) return false;
      if (filter === "mixtures" && !row.isMixture) return false;
      if (!q) return true;
      return (
        row.cleanName.toLowerCase().includes(q) ||
        row.product.toLowerCase().includes(q) ||
        row.badge.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q)
      );
    });
  }, [catalog, activeOverrides, filter, search]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Clock className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
            Productiedoorlooptijd & laadmoment
          </DialogTitle>
          <DialogDescription>
            Bepaal hoeveel werkdagen vóór uitlevering een product (cilinder of
            bundel) gevuld moet zijn. Met 1 werkdag staat alles voor levering
            morgen vandaag op de vullijst zodat vanmiddag geladen kan worden; voor
            mengsels of tijdintensieve producten kun je 2 of meer werkdagen
            instellen.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          {/* Standaard doorlooptijd voor alle producten */}
          <div className="rounded-lg border bg-slate-100/70 p-3 dark:bg-muted/30">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <Label
                  htmlFor="default-lead-time"
                  className="text-sm font-semibold"
                >
                  Standaard doorlooptijd (cilinders én bundels)
                </Label>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {defaultDays === 0
                    ? "0 werkdagen: vullen op de leverdag zelf (geen voorlooptijd voor middagladen)."
                    : defaultDays === 1
                      ? "1 werkdag (aanbevolen): levering morgen wordt vandaag gevuld om vanmiddag te laden."
                      : `${defaultDays} werkdagen: producten worden standaard ${defaultDays} werkdagen vóór de leverdag ingepland.`}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[0, 1, 2].map((preset) => (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={defaultDays === preset ? "default" : "outline"}
                    className={cn(
                      "h-8 px-2.5 text-xs",
                      defaultDays === preset &&
                        "bg-[#004B86] text-white hover:bg-[#003B6D] dark:bg-[#62B5E5] dark:text-slate-950",
                    )}
                    onClick={() => setDefaultDays(preset)}
                  >
                    {preset} wd
                  </Button>
                ))}
                <Input
                  id="default-lead-time"
                  type="number"
                  min={0}
                  max={MAX_LEAD_TIME_WORKDAYS}
                  value={defaultDays}
                  aria-label="Standaard doorlooptijd in werkdagen"
                  className="h-8 w-16 bg-background text-right tabular-nums"
                  onChange={(e) =>
                    setDefaultDays(clampLeadTimeDays(e.target.value, 1))
                  }
                />
              </div>
            </div>
          </div>

          {/* Zoek- en filterbalk voor afwijkende producten (>2 werkdagen etc.) */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Zoek product, druk of vestiging (bv. Argon 300 bar, Weldmix, Menggas)…"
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
                Alle ({catalog.length})
              </button>
              <button
                type="button"
                onClick={() => setFilter("heavy")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "heavy"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                300 bar & bundels ({heavyCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter("mixtures")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "mixtures"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Mengsels ({mixtureCount})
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
                Afwijkend ({configuredCount})
              </button>
            </div>
            <span className="text-xs text-muted-foreground">
              Werkdagen vóór levering (0–{MAX_LEAD_TIME_WORKDAYS})
            </span>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border divide-y">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Geen producten gevonden voor deze selectie.
              </p>
            ) : (
              filtered.map((row) => {
                const hasCustom = Object.prototype.hasOwnProperty.call(
                  activeOverrides,
                  row.key,
                );
                const customVal = hasCustom ? activeOverrides[row.key] : undefined;
                const isEmmen = row.location === "Emmen";
                return (
                  <div
                    key={row.key}
                    className={cn(
                      "flex items-center justify-between gap-3 px-3 py-2.5 text-sm",
                      hasCustom && "bg-[#004B86]/[0.04]",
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
                        <span
                          className={cn(
                            "rounded border px-1.5 py-0.5 text-[11px] font-medium",
                            row.is300Bar
                              ? "border-amber-500/35 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                              : "bg-slate-100 text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground",
                          )}
                        >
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
                      </div>
                      <p className="mt-0.5 pl-4 text-xs text-muted-foreground tabular-nums">
                        Voorraad: <strong className="text-foreground">{row.startStock}</strong>{" "}
                        · afname 12 wkn: {row.demand12w}
                        {hasCustom
                          ? ` · afwijkend: ${customVal} ${customVal === 1 ? "werkdag" : "werkdagen"}`
                          : ` · volgt standaard (${defaultDays} wd)`}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {hasCustom && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                          title={`Terugzetten op standaard (${defaultDays} wd)`}
                          aria-label={`Doorlooptijd ${row.cleanName} terugzetten op standaard`}
                          onClick={() => setProductDays(row.key, "")}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <label htmlFor={`lead-${row.key}`} className="sr-only">
                        Doorlooptijd {row.cleanName} {row.badge} {row.location}
                      </label>
                      <Input
                        id={`lead-${row.key}`}
                        type="number"
                        min={0}
                        max={MAX_LEAD_TIME_WORKDAYS}
                        value={customVal !== undefined ? customVal : ""}
                        placeholder={`${defaultDays}`}
                        className="h-8 w-20 text-right tabular-nums"
                        onChange={(e) => setProductDays(row.key, e.target.value)}
                      />
                      <span className="text-xs text-muted-foreground">wd</span>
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
            onClick={() =>
              onSave({
                defaultDays,
                overrides: activeOverrides,
              })
            }
          >
            {isSaving ? "Opslaan…" : "Opslaan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
