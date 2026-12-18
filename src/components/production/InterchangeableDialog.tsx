import { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, Plus, Search, Trash2 } from "lucide-react";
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
import {
  buildGroupLabel,
  DEFAULT_STIKSTOF_BUNDLE_GROUP,
  normalizeInterchangeableProductKey,
  type InterchangeableConfig,
  type InterchangeableGroup,
  type InterchangeableScope,
} from "@/lib/fillPlanInterchangeable";
import { cleanFillProductName } from "@/lib/fillPlanPresentation";
import { cn } from "@/lib/utils";
import type { MinStockSelectableItem } from "./MinStockDialog";

const SCOPE_LABELS: Record<InterchangeableScope, string> = {
  bundles: "Alleen bundels",
  cylinders: "Alleen cilinders",
  both: "Bundels én cilinders",
};

const QUICK_PRESETS: Omit<InterchangeableGroup, "enabled">[] = [
  {
    id: DEFAULT_STIKSTOF_BUNDLE_GROUP.id,
    label: DEFAULT_STIKSTOF_BUNDLE_GROUP.label,
    products: DEFAULT_STIKSTOF_BUNDLE_GROUP.products,
    scope: "bundles",
  },
  {
    id: "argon-48-50-bundels",
    label: "Argon 4.8 ↔ Argon 5.0",
    products: ["argon 4.8", "argon 5.0"],
    scope: "bundles",
  },
];

export function InterchangeableDialog({
  open,
  onOpenChange,
  items,
  config,
  isSaving,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MinStockSelectableItem[];
  config: InterchangeableConfig;
  isSaving: boolean;
  onSave: (nextConfig: InterchangeableConfig) => Promise<void> | void;
}) {
  const [groups, setGroups] = useState<InterchangeableGroup[]>([]);
  const [search, setSearch] = useState("");
  const [pickedKeys, setPickedKeys] = useState<string[]>([]);
  const [newScope, setNewScope] = useState<InterchangeableScope>("bundles");

  const distinctProducts = useMemo(() => {
    const byNorm = new Map<
      string,
      { key: string; displayName: string; hasBundles: boolean; hasCylinders: boolean }
    >();
    for (const item of items) {
      if (!item.product) continue;
      const key = normalizeInterchangeableProductKey(item.product);
      if (!key) continue;
      const clean = cleanFillProductName(item.product)
        .replace(/\b(?:200|300)\s*bar\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      const existing = byNorm.get(key);
      if (!existing) {
        byNorm.set(key, {
          key,
          displayName: clean || item.product,
          hasBundles: item.isBundle,
          hasCylinders: !item.isBundle,
        });
      } else {
        existing.hasBundles = existing.hasBundles || item.isBundle;
        existing.hasCylinders = existing.hasCylinders || !item.isBundle;
      }
    }
    return Array.from(byNorm.values()).sort((a, b) =>
      a.displayName.localeCompare(b.displayName, "nl"),
    );
  }, [items]);

  useEffect(() => {
    if (!open) return;
    setGroups(config.groups.map((g) => ({ ...g, products: [...g.products] })));
    setSearch("");
    setPickedKeys([]);
    setNewScope("bundles");
  }, [open, config]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return distinctProducts.filter((p) => {
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) || p.key.includes(q)
      );
    });
  }, [distinctProducts, search]);

  const togglePick = (key: string) => {
    setPickedKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const addCustomGroup = () => {
    if (pickedKeys.length < 2) return;
    const sorted = [...pickedKeys].sort();
    const displayNames = sorted.map(
      (k) => distinctProducts.find((p) => p.key === k)?.displayName ?? k,
    );
    const id = `${sorted.join("__")}__${newScope}`;
    setGroups((prev) => {
      const existingIdx = prev.findIndex((g) => g.id === id);
      if (existingIdx >= 0) {
        const copy = [...prev];
        copy[existingIdx] = { ...copy[existingIdx], enabled: true };
        return copy;
      }
      return [
        ...prev,
        {
          id,
          label: displayNames.join(" ↔ ") || buildGroupLabel(sorted),
          products: sorted,
          scope: newScope,
          enabled: true,
        },
      ];
    });
    setPickedKeys([]);
    setSearch("");
  };

  const addPreset = (preset: Omit<InterchangeableGroup, "enabled">) => {
    setGroups((prev) => {
      if (
        prev.some(
          (g) =>
            g.products.length === preset.products.length &&
            preset.products.every((p) => g.products.includes(p)),
        )
      ) {
        return prev;
      }
      return [...prev, { ...preset, enabled: true }];
    });
  };

  const availablePresets = QUICK_PRESETS.filter(
    (preset) =>
      !groups.some(
        (g) =>
          g.products.length === preset.products.length &&
          preset.products.every((p) => g.products.includes(p)),
      ),
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
            Uitwisselbare producten (overloopvoorraad)
          </DialogTitle>
          <DialogDescription>
            Producten blijven als aparte regels zichtbaar, maar een vrij
            voorraadoverschot (boven de eigen vraag en minimumvoorraad) wordt
            onderling verrekend binnen dezelfde vestiging, literinhoud en
            drukklasse (200 of 300 bar) voordat bijvullen wordt geadviseerd.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Actieve koppels */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Ingestelde koppels ({groups.filter((g) => g.enabled).length} actief)
              </span>
              {availablePresets.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {availablePresets.map((preset) => (
                    <Button
                      key={preset.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 gap-1 px-2 text-xs"
                      onClick={() => addPreset(preset)}
                    >
                      <Plus className="h-3 w-3" />
                      {preset.label}
                    </Button>
                  ))}
                </div>
              )}
            </div>

            {groups.length === 0 ? (
              <p className="rounded-md border border-dashed p-4 text-center text-sm text-muted-foreground">
                Geen uitwisselbare koppels ingesteld. Voeg hieronder een koppel
                toe of kies een snelkoppeling.
              </p>
            ) : (
              <div className="divide-y rounded-md border">
                {groups.map((group, idx) => (
                  <div
                    key={group.id}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-sm",
                      !group.enabled && "opacity-60",
                    )}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <Switch
                        checked={group.enabled}
                        aria-label={`Koppel ${group.label} actief`}
                        onCheckedChange={(checked) =>
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === idx ? { ...g, enabled: checked } : g,
                            ),
                          )
                        }
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                            style={{
                              backgroundColor: getGasColor(
                                group.label,
                                "#004B86",
                              ),
                            }}
                            aria-hidden="true"
                          />
                          <span className="font-semibold text-foreground">
                            {group.label}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          Geldt binnen dezelfde vestiging, inhoud en druk (200 /
                          300 bar gescheiden)
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label htmlFor={`scope-${group.id}`} className="sr-only">
                        Toepassing voor {group.label}
                      </label>
                      <select
                        id={`scope-${group.id}`}
                        value={group.scope}
                        className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                        onChange={(e) =>
                          setGroups((prev) =>
                            prev.map((g, i) =>
                              i === idx
                                ? {
                                    ...g,
                                    scope: e.target.value as InterchangeableScope,
                                  }
                                : g,
                            ),
                          )
                        }
                      >
                        {(
                          Object.entries(SCOPE_LABELS) as [
                            InterchangeableScope,
                            string,
                          ][]
                        ).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        aria-label={`Koppel ${group.label} verwijderen`}
                        onClick={() =>
                          setGroups((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nieuw koppel samenstellen */}
          <div className="space-y-2.5 rounded-lg border bg-slate-100/60 p-3 dark:bg-muted/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Nieuw koppel toevoegen (vink 2 of meer producten aan)
              </span>
              {pickedKeys.length > 0 && (
                <span className="text-xs font-medium text-[#004B86] dark:text-[#62B5E5]">
                  {pickedKeys.length} geselecteerd
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-[200px] flex-1">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Zoek producten om te koppelen (bv. Stikstof, Argon)…"
                  className="h-9 bg-background pl-9 text-sm"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <select
                value={newScope}
                aria-label="Verpakkingsbereik nieuw koppel"
                className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                onChange={(e) =>
                  setNewScope(e.target.value as InterchangeableScope)
                }
              >
                {(
                  Object.entries(SCOPE_LABELS) as [
                    InterchangeableScope,
                    string,
                  ][]
                ).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-9 gap-1"
                disabled={pickedKeys.length < 2}
                onClick={addCustomGroup}
              >
                <Plus className="h-4 w-4" />
                Koppel toevoegen
              </Button>
            </div>

            <div className="max-h-44 overflow-y-auto rounded-md border bg-background divide-y">
              {filteredProducts.length === 0 ? (
                <p className="p-4 text-center text-xs text-muted-foreground">
                  Geen producten gevonden.
                </p>
              ) : (
                filteredProducts.map((prod) => {
                  const checked = pickedKeys.includes(prod.key);
                  return (
                    <label
                      key={prod.key}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs hover:bg-muted/40",
                        checked && "bg-[#004B86]/[0.06]",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePick(prod.key)}
                          className="h-3.5 w-3.5 accent-[#004B86]"
                        />
                        <span
                          className="h-2 w-2 rounded-full ring-1 ring-black/10"
                          style={{
                            backgroundColor: getGasColor(
                              prod.displayName,
                              "#004B86",
                            ),
                          }}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-foreground">
                          {prod.displayName}
                        </span>
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {[
                          prod.hasBundles ? "bundels" : "",
                          prod.hasCylinders ? "cilinders" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </label>
                  );
                })
              )}
            </div>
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
                initialized: true,
                groups,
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
