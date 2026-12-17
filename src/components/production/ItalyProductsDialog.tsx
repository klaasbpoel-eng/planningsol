import { useEffect, useMemo, useState } from "react";
import { Globe, Search, Sparkles } from "lucide-react";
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
import { cleanFillProductName } from "@/lib/fillPlanPresentation";
import {
  getEffectiveItalyKeys,
  isDefaultAcetyleneProduct,
  isLikelySpecialMixture,
  normalizeItalyProductKey,
  type ItalyProductsConfig,
} from "@/lib/fillPlanItaly";
import { cn } from "@/lib/utils";

export interface ItalySelectableProduct {
  product: string;
  location?: string;
  displayCapacityLiters?: number;
}

interface CatalogRow {
  key: string;
  cleanName: string;
  sampleProduct: string;
  locations: string[];
  capacities: number[];
  isAcetylene: boolean;
  isMixture: boolean;
}

type DialogFilter = "all" | "mixtures" | "selected";

export function ItalyProductsDialog({
  open,
  onOpenChange,
  products,
  config,
  isSaving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ItalySelectableProduct[];
  config: ItalyProductsConfig;
  isSaving: boolean;
  onSave: (selectedKeys: string[]) => Promise<void> | void;
}) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<DialogFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const catalog = useMemo<CatalogRow[]>(() => {
    const byKey = new Map<
      string,
      {
        cleanName: string;
        sampleProduct: string;
        locations: Set<string>;
        capacities: Set<number>;
        isAcetylene: boolean;
        isMixture: boolean;
      }
    >();

    for (const item of products) {
      if (!item.product) continue;
      const key = normalizeItalyProductKey(item.product);
      if (!key) continue;
      const cleanName = cleanFillProductName(item.product);
      let entry = byKey.get(key);
      if (!entry) {
        entry = {
          cleanName,
          sampleProduct: item.product,
          locations: new Set<string>(),
          capacities: new Set<number>(),
          isAcetylene: isDefaultAcetyleneProduct(item.product),
          isMixture: isLikelySpecialMixture(item.product),
        };
        byKey.set(key, entry);
      }
      if (item.location) entry.locations.add(item.location);
      if (item.displayCapacityLiters && item.displayCapacityLiters > 0) {
        entry.capacities.add(Math.round(item.displayCapacityLiters));
      }
    }

    return Array.from(byKey.entries())
      .map(([key, entry]) => ({
        key,
        cleanName: entry.cleanName,
        sampleProduct: entry.sampleProduct,
        locations: Array.from(entry.locations).sort(),
        capacities: Array.from(entry.capacities).sort((a, b) => a - b),
        isAcetylene: entry.isAcetylene,
        isMixture: entry.isMixture,
      }))
      .sort((a, b) => a.cleanName.localeCompare(b.cleanName, "nl"));
  }, [products]);

  useEffect(() => {
    if (!open) return;
    const effective = getEffectiveItalyKeys(
      products.map((p) => p.product),
      config,
    );
    setSelected(new Set(effective));
    setSearch("");
    setFilter("all");
  }, [open, products, config]);

  const toggleKey = (key: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const filteredCatalog = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.filter((row) => {
      if (filter === "selected" && !selected.has(row.key)) return false;
      if (filter === "mixtures" && !row.isMixture) return false;
      if (!q) return true;
      return (
        row.cleanName.toLowerCase().includes(q) ||
        row.sampleProduct.toLowerCase().includes(q)
      );
    });
  }, [catalog, filter, search, selected]);

  const selectedCount = selected.size;
  const mixtureCount = catalog.filter((r) => r.isMixture).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
            Extern bestelde producten
          </DialogTitle>
          <DialogDescription>
            Schakel de producten in die extern worden ingekocht (zoals acetyleen
            en speciale mengsels). Ze tellen standaard niet mee in de eigen
            vulling en productiecijfers, maar zijn via de toggle apart op te
            vragen.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Zoek product (bv. acetyleen, menggas, CO2, He)…"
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
                onClick={() => setFilter("mixtures")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "mixtures"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Sparkles className="h-3 w-3" />
                Acetyleen &amp; mengsels ({mixtureCount})
              </button>
              <button
                type="button"
                onClick={() => setFilter("selected")}
                className={cn(
                  "rounded px-2.5 py-1 font-medium transition-colors",
                  filter === "selected"
                    ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Geselecteerd ({selectedCount})
              </button>
            </div>
            <span className="text-xs text-muted-foreground">
              {selectedCount} {selectedCount === 1 ? "product" : "producten"}{" "}
              gemarkeerd
            </span>
          </div>

          <div className="max-h-80 overflow-y-auto rounded-md border divide-y">
            {filteredCatalog.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                Geen producten gevonden voor deze zoekopdracht.
              </p>
            ) : (
              filteredCatalog.map((row) => {
                const checked = selected.has(row.key);
                return (
                  <label
                    key={row.key}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm transition-colors hover:bg-muted/40",
                      checked && "bg-amber-500/[0.06]",
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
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
                        {row.isAcetylene && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                            Acetyleen
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 pl-4 text-xs text-muted-foreground">
                        {row.capacities.length > 0
                          ? `${row.capacities.map((c) => `${c} L`).join(", ")}`
                          : "Diverse inhouden"}
                        {row.locations.length > 0
                          ? ` · ${row.locations.join(", ")}`
                          : ""}
                      </p>
                    </div>
                    <Switch
                      checked={checked}
                      onCheckedChange={() => toggleKey(row.key)}
                      aria-label={`Extern besteld: ${row.cleanName}`}
                    />
                  </label>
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
            onClick={() => onSave(Array.from(selected))}
          >
            {isSaving ? "Opslaan…" : "Opslaan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
