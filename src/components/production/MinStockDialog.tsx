import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Search, ShieldAlert } from "lucide-react";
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
import { getGasColor } from "@/constants/gasColors";
import { cleanFillProductName, formatPackageBadge } from "@/lib/fillPlanPresentation";
import { buildMinStockKey, type MinStockMap } from "@/lib/fillPlanMinStock";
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

type MinStockFilter = "all" | "configured" | "zero";

export function MinStockDialog({
  open,
  onOpenChange,
  items,
  minStockMap,
  initialSearch = "",
  isSaving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MinStockSelectableItem[];
  minStockMap: MinStockMap;
  initialSearch?: string;
  isSaving: boolean;
  onSave: (nextMap: MinStockMap) => Promise<void> | void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<MinStockFilter>("all");
  const [draft, setDraft] = useState<MinStockMap>({});

  const catalog = useMemo(() => {
    const byKey = new Map<
      string,
      MinStockSelectableItem & { key: string; cleanName: string; badge: string }
    >();
    for (const item of items) {
      if (!item.product || !item.location) continue;
      const key = buildMinStockKey(item);
      const unitDiv = item.isBundle && item.packSize > 1 ? item.packSize : 1;
      const stockUnits = Math.round(item.startStock / unitDiv);
      const demUnits = Math.round(item.demand12w / unitDiv);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, {
          ...item,
          key,
          cleanName: cleanFillProductName(item.product),
          badge: formatPackageBadge(item),
          startStock: stockUnits,
          demand12w: demUnits,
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
        a.displayCapacityLiters - b.displayCapacityLiters,
    );
  }, [items]);

  useEffect(() => {
    if (!open) return;
    setDraft({ ...minStockMap });
    setSearch(initialSearch);
    setFilter(initialSearch ? "all" : "all");
  }, [open, minStockMap, initialSearch]);

  const setVal = (key: string, raw: string) => {
    const n = Math.max(0, Math.min(9999, Math.round(Number(raw) || 0)));
    setDraft((prev) => {
      const next = { ...prev };
      if (n > 0) next[key] = n;
      else delete next[key];
      return next;
    });
  };

  const configuredCount = useMemo(
    () => Object.values(draft).filter((v) => v > 0).length,
    [draft],
  );
  const zeroStockCount = useMemo(
    () => catalog.filter((r) => r.startStock <= 0 && r.demand12w > 0).length,
    [catalog],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((row) => {
      if (filter === "configured" && !(draft[row.key] > 0)) return false;
      if (filter === "zero" && !(row.startStock <= 0 && row.demand12w > 0)) {
        return false;
      }
      if (!q) return true;
      return (
        row.cleanName.toLowerCase().includes(q) ||
        row.product.toLowerCase().includes(q) ||
        row.location.toLowerCase().includes(q)
      );
    });
  }, [catalog, draft, filter, search]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
            Minimumvoorraad per product
          </DialogTitle>
          <DialogDescription>
            Stel per product, inhoud en vestiging een minimumvoorraad (bestelpunt)
            in. Zodra de actuele voorraad onder dit minimum zakt, komt het product
            direct in de vulplanning — ook bij onregelmatige vraag.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Zoek product of vestiging (bv. Menggas 30% CO2, Tilburg)…"
              className="pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs">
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
            </div>
            <span className="text-xs text-muted-foreground">
              {configuredCount} {configuredCount === 1 ? "minimum" : "minima"}{" "}
              ingesteld
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-md border divide-y">
            {filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Geen producten gevonden voor deze selectie.
              </p>
            ) : (
              filtered.map((row) => {
                const val = draft[row.key] ?? 0;
                const isEmmen = row.location === "Emmen";
                return (
                  <div
                    key={row.key}
                    className={cn(
                      "flex items-center justify-between gap-3 px-3 py-2.5 text-sm",
                      val > 0 && "bg-[#004B86]/[0.04]",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                          style={{
                            backgroundColor: getGasColor(row.cleanName, "#004B86"),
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
                      </div>
                      <p className="mt-0.5 pl-4 text-xs text-muted-foreground tabular-nums">
                        Actuele voorraad:{" "}
                        <strong
                          className={
                            row.startStock <= 0
                              ? "text-destructive"
                              : "text-foreground"
                          }
                        >
                          {row.startStock}
                        </strong>{" "}
                        · afname 12 wkn: {row.demand12w}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <label htmlFor={`min-${row.key}`} className="sr-only">
                        Minimumvoorraad {row.cleanName} {row.location}
                      </label>
                      <Input
                        id={`min-${row.key}`}
                        type="number"
                        min={0}
                        max={9999}
                        value={val || ""}
                        placeholder="0"
                        className="h-8 w-20 text-right tabular-nums"
                        onChange={(e) => setVal(row.key, e.target.value)}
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
            onClick={() => onSave(draft)}
          >
            {isSaving ? "Opslaan…" : "Opslaan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
