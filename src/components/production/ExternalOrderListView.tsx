import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Globe,
  Layers,
  Minus,
  PackageCheck,
  Plus,
  ShoppingCart,
  Truck,
  XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { getGasColor } from "@/constants/gasColors";
import {
  useExternalPurchaseOrders,
  type CreateExternalOrderInput,
} from "@/hooks/useExternalPurchaseOrders";
import {
  computeExternalOrderList,
  loadExternalOrderSettings,
  saveExternalOrderSettings,
  type ExternalOrderItem,
  type ExternalOrderSettings,
  type ExternalOrderUrgency,
} from "@/lib/externalOrderList";
import type { ItalyProductsConfig } from "@/lib/fillPlanItaly";
import type { MinStockMap } from "@/lib/fillPlanMinStock";
import type { FillPlanProductInput, LocFilter, PackageFilter } from "@/lib/fillPlanning";
import type { ExternalOrderExportLine } from "@/lib/pdf/externalOrderListPdf";
import { cn } from "@/lib/utils";

type UrgencyFilter = "actie" | ExternalOrderUrgency | "alle";

const URGENCY_META: Record<
  ExternalOrderUrgency,
  { label: string; badgeClass: string; rowClass: string }
> = {
  direct: {
    label: "Direct bestellen",
    badgeClass:
      "border-destructive/35 bg-destructive/10 text-destructive dark:border-red-500/40 dark:bg-red-500/15 dark:text-red-300",
    rowClass: "bg-destructive/[0.025]",
  },
  binnenkort: {
    label: "Binnenkort",
    badgeClass:
      "border-amber-500/40 bg-amber-500/10 text-amber-800 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300",
    rowClass: "",
  },
  onderweg: {
    label: "Onderweg",
    badgeClass:
      "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky",
    rowClass: "bg-sol-blue/[0.02]",
  },
  ok: {
    label: "Op orde",
    badgeClass:
      "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-400/15 dark:text-emerald-300",
    rowClass: "",
  },
};

function fmtNum(n: number): string {
  return Math.round(n).toLocaleString("nl-NL");
}

function fmtWeekly(n: number): string {
  return n.toLocaleString("nl-NL", {
    minimumFractionDigits: n > 0 && n < 10 ? 1 : 0,
    maximumFractionDigits: 1,
  });
}

function fmtWeeks(w: number): string {
  if (!Number.isFinite(w)) return "∞";
  if (w >= 52) return `${(w / 52).toFixed(1).replace(".", ",")} jr`;
  return `${w.toFixed(1).replace(".", ",")} wk`;
}

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("nl-NL", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function splitQtyAcrossSources(
  item: ExternalOrderItem,
  totalQty: number,
): { location: "Emmen" | "Tilburg"; itemKey: string; quantity: number }[] {
  if (item.sourceKeys.length <= 1) {
    const src = item.sourceKeys[0];
    return [
      {
        location: src?.location ?? (item.location === "Tilburg" ? "Tilburg" : "Emmen"),
        itemKey: src?.itemKey ?? item.itemKey,
        quantity: totalQty,
      },
    ];
  }

  const totalSuggested = item.sourceKeys.reduce((s, k) => s + Math.max(0, k.suggestedQty), 0);
  const allocations: { location: "Emmen" | "Tilburg"; itemKey: string; quantity: number }[] = [];
  let remaining = totalQty;

  item.sourceKeys.forEach((src, idx) => {
    const isLast = idx === item.sourceKeys.length - 1;
    let share: number;
    if (isLast) {
      share = remaining;
    } else if (totalSuggested > 0) {
      share = Math.round((Math.max(0, src.suggestedQty) / totalSuggested) * totalQty);
    } else {
      share = Math.ceil(totalQty / item.sourceKeys.length);
    }
    share = Math.max(0, Math.min(remaining, share));
    remaining -= share;
    if (share > 0) {
      allocations.push({
        location: src.location,
        itemKey: src.itemKey,
        quantity: share,
      });
    }
  });

  if (allocations.length === 0 && totalQty > 0) {
    const first = item.sourceKeys[0];
    allocations.push({
      location: first.location,
      itemKey: first.itemKey,
      quantity: totalQty,
    });
  }
  return allocations;
}

export interface ExternalOrderListViewProps {
  inputs: FillPlanProductInput[];
  italyConfig: ItalyProductsConfig;
  minStockMap: MinStockMap;
  location: LocFilter;
  packageFilter: PackageFilter;
  search: string;
  onOpenItalyConfig: () => void;
}

export function ExternalOrderListView({
  inputs,
  italyConfig,
  minStockMap,
  location,
  packageFilter,
  search,
  onOpenItalyConfig,
}: ExternalOrderListViewProps) {
  const [settings, setSettings] = useState<ExternalOrderSettings>(() =>
    loadExternalOrderSettings(),
  );
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>("actie");
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set());
  const [qtyOverrides, setQtyOverrides] = useState<Record<string, number>>({});
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  // "Markeer als besteld" dialoog
  const [orderDialogOpen, setOrderDialogOpen] = useState(false);
  const [supplier, setSupplier] = useState(settings.defaultSupplier);
  const [orderReference, setOrderReference] = useState("");
  const [expectedDate, setExpectedDate] = useState(() =>
    addDaysIso(settings.leadTimeWeeks * 7),
  );
  const [notes, setNotes] = useState("");

  const { orders, isLoading: ordersLoading, createOrders, markReceived, cancelOrder } =
    useExternalPurchaseOrders();

  const updateSettings = (patch: Partial<ExternalOrderSettings>) => {
    setSettings((prev) => {
      const next: ExternalOrderSettings = {
        ...prev,
        ...patch,
        leadTimeWeeks: Math.max(1, Math.min(26, Math.round(patch.leadTimeWeeks ?? prev.leadTimeWeeks))),
        orderCycleWeeks: Math.max(1, Math.min(26, Math.round(patch.orderCycleWeeks ?? prev.orderCycleWeeks))),
      };
      saveExternalOrderSettings(next);
      return next;
    });
  };

  const summary = useMemo(
    () =>
      computeExternalOrderList(inputs, {
        italyConfig,
        openOrders: orders,
        settings,
        minStockMap,
        location,
        packageFilter,
        search,
        urgencyFilter,
      }),
    [inputs, italyConfig, orders, settings, minStockMap, location, packageFilter, search, urgencyFilter],
  );

  const totalProducts =
    summary.counts.direct +
    summary.counts.binnenkort +
    summary.counts.onderweg +
    summary.counts.ok;
  const actionCount = summary.counts.direct + summary.counts.binnenkort;

  const getOrderQty = (item: ExternalOrderItem): number => {
    if (Object.prototype.hasOwnProperty.call(qtyOverrides, item.itemKey)) {
      return Math.max(0, qtyOverrides[item.itemKey]);
    }
    return item.suggestedOrderQty;
  };

  const setItemQty = (item: ExternalOrderItem, nextQty: number) => {
    const clamped = Math.max(0, Math.min(9999, Math.round(nextQty)));
    setQtyOverrides((prev) => ({ ...prev, [item.itemKey]: clamped }));
    if (clamped > 0) {
      setSelectedKeys((prev) => {
        if (prev.has(item.itemKey)) return prev;
        const next = new Set(prev);
        next.add(item.itemKey);
        return next;
      });
    }
  };

  const toggleRow = (item: ExternalOrderItem, checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(item.itemKey);
        if (getOrderQty(item) === 0) {
          setQtyOverrides((q) => ({ ...q, [item.itemKey]: Math.max(1, item.suggestedOrderQty) }));
        }
      } else {
        next.delete(item.itemKey);
      }
      return next;
    });
  };

  const visibleSelectedCount = summary.items.filter((i) => selectedKeys.has(i.itemKey)).length;
  const allVisibleSelected =
    summary.items.length > 0 && visibleSelectedCount === summary.items.length;

  const toggleSelectAllVisible = (checked: boolean) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      for (const item of summary.items) {
        if (checked) {
          next.add(item.itemKey);
          if (getOrderQty(item) === 0) {
            setQtyOverrides((q) => ({
              ...q,
              [item.itemKey]: Math.max(1, item.suggestedOrderQty),
            }));
          }
        } else {
          next.delete(item.itemKey);
        }
      }
      return next;
    });
  };

  const selectAllSuggested = () => {
    const next = new Set<string>();
    for (const item of summary.items) {
      if (getOrderQty(item) > 0) next.add(item.itemKey);
    }
    setSelectedKeys(next);
    if (next.size === 0) {
      toast.info("Geen producten met besteladvies in de huidige selectie.");
    }
  };

  const selectedLines = useMemo<ExternalOrderExportLine[]>(() => {
    return summary.items
      .filter((item) => selectedKeys.has(item.itemKey))
      .map((item) => ({ item, orderQty: getOrderQty(item) }))
      .filter((l) => l.orderQty > 0);
  }, [summary.items, selectedKeys, qtyOverrides]);

  // Voor PDF/Excel: gebruik expliciete selectie als die er is, anders automatisch alle geadviseerde regels
  const exportLines = useMemo<ExternalOrderExportLine[]>(() => {
    if (selectedLines.length > 0) return selectedLines;
    return summary.items
      .map((item) => ({ item, orderQty: getOrderQty(item) }))
      .filter((l) => l.orderQty > 0);
  }, [selectedLines, summary.items, qtyOverrides]);

  const exportTotalUnits = exportLines.reduce((s, l) => s + l.orderQty, 0);
  const locationLabel =
    location === "Alle"
      ? settings.combineLocations
        ? "Emmen + Tilburg (NL samengevoegd)"
        : "Emmen & Tilburg"
      : location;

  const openOrderDialog = () => {
    if (exportLines.length === 0) {
      toast.info("Selecteer eerst één of meer producten met een aantal groter dan 0.");
      return;
    }
    // Als gebruiker nog niets had aangevinkt maar wel op Markeer als besteld klikt, selecteer het advies
    if (selectedLines.length === 0) {
      setSelectedKeys(new Set(exportLines.map((l) => l.item.itemKey)));
    }
    setSupplier(settings.defaultSupplier);
    setExpectedDate(addDaysIso(settings.leadTimeWeeks * 7));
    setOrderDialogOpen(true);
  };

  const handleConfirmOrder = async () => {
    const linesToOrder = selectedLines.length > 0 ? selectedLines : exportLines;
    if (linesToOrder.length === 0) return;
    const cleanSupplier = supplier.trim() || "SOL Italië";
    if (cleanSupplier !== settings.defaultSupplier) {
      updateSettings({ defaultSupplier: cleanSupplier });
    }

    const rows: CreateExternalOrderInput[] = [];
    for (const { item, orderQty } of linesToOrder) {
      const splits = splitQtyAcrossSources(item, orderQty);
      for (const split of splits) {
        rows.push({
          item_key: split.itemKey,
          product: item.product,
          package_type: item.packageType,
          location: split.location,
          capacity_liters: item.capacityLiters,
          is_bundle: item.isBundle,
          quantity: split.quantity,
          supplier: cleanSupplier,
          order_reference: orderReference.trim() || null,
          expected_delivery_date: expectedDate || null,
          notes: notes.trim() || null,
        });
      }
    }

    try {
      await createOrders.mutateAsync(rows);
      toast.success(
        `${linesToOrder.length} ${linesToOrder.length === 1 ? "product" : "producten"} (${fmtNum(
          linesToOrder.reduce((s, l) => s + l.orderQty, 0),
        )} stuks) gemarkeerd als besteld bij ${cleanSupplier}.`,
      );
      setOrderDialogOpen(false);
      setOrderReference("");
      setNotes("");
      setSelectedKeys(new Set());
      setQtyOverrides({});
    } catch (err: any) {
      toast.error(err?.message || "Opslaan van bestelling is mislukt.");
    }
  };

  const handleExportPdf = async () => {
    if (exportLines.length === 0) {
      toast.info("Geen producten om te exporteren.");
      return;
    }
    setExportingPdf(true);
    try {
      const { exportExternalOrderListPdf } = await import("@/lib/pdf/externalOrderListPdf");
      await exportExternalOrderListPdf({
        lines: exportLines,
        settings,
        locationLabel,
        supplier: settings.defaultSupplier,
      });
      toast.success(`Bestellijst PDF gedownload (${exportLines.length} regels).`);
    } catch (err: any) {
      toast.error(err?.message || "PDF genereren is mislukt.");
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportExcel = async () => {
    if (exportLines.length === 0) {
      toast.info("Geen producten om te exporteren.");
      return;
    }
    setExportingExcel(true);
    try {
      const { exportExternalOrderListExcel } = await import("@/lib/externalOrderListExcel");
      await exportExternalOrderListExcel({
        lines: exportLines,
        settings,
        supplier: settings.defaultSupplier,
      });
      toast.success(`Bestellijst Excel gedownload (${exportLines.length} regels).`);
    } catch (err: any) {
      toast.error(err?.message || "Excel genereren is mislukt.");
    } finally {
      setExportingExcel(false);
    }
  };

  const openOrdersList = useMemo(() => {
    return orders.filter(
      (o) =>
        o.status === "ordered" &&
        (location === "Alle" || o.location === location),
    );
  }, [orders, location]);

  const recentClosedOrders = useMemo(() => {
    return orders
      .filter(
        (o) =>
          o.status !== "ordered" &&
          (location === "Alle" || o.location === location),
      )
      .slice(0, 10);
  }, [orders, location]);

  const todayIso = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* 1. Inkoop-KPI's & instellingen voor Italië-levertijd */}
      <Card className="overflow-hidden border-border/80 shadow-xs">
        <CardContent className="p-4 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <ShoppingCart className="h-4.5 w-4.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                  Bestellijst externe producten
                </h3>
                <Badge
                  variant="outline"
                  className="border-sol-blue/25 bg-sol-blue/[0.07] text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky text-xs font-medium"
                >
                  Levertijd {settings.leadTimeWeeks} wk · Bestelcyclus +{settings.orderCycleWeeks} wk
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground max-w-3xl">
                Producten die extern worden besteld (o.a. SOL Italië, levertijd 8–12 weken) verschijnen niet op de dagelijkse vullijst.
                Hier zie je op basis van 12-wekenafname, actuele voorraad én wat al onderweg is precies wanneer je moet nabestellen.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 text-xs"
              onClick={onOpenItalyConfig}
            >
              <Globe className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
              Externe lijst beheren
            </Button>
          </div>

          {/* Compacte parameterbalk */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3 rounded-lg border border-border/75 bg-slate-50/90 px-3.5 py-2.5 dark:bg-muted/25">
            {/* Levertijd */}
            <div className="flex flex-wrap items-center gap-2">
              <Label
                htmlFor="ext-lead-time"
                className="text-xs font-medium text-muted-foreground whitespace-nowrap"
              >
                Levertijd:
              </Label>
              <div className="inline-flex rounded-md border bg-background p-0.5 gap-0.5">
                {[8, 10, 12].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => updateSettings({ leadTimeWeeks: w })}
                    className={cn(
                      "rounded px-2 py-1 text-xs font-medium transition-colors",
                      settings.leadTimeWeeks === w
                        ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {w} wk
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1">
                <Input
                  id="ext-lead-time"
                  type="number"
                  min={1}
                  max={26}
                  value={settings.leadTimeWeeks}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 1 && v <= 26) {
                      updateSettings({ leadTimeWeeks: v });
                    }
                  }}
                  className="h-7 w-14 bg-background px-2 text-center text-xs tabular-nums"
                  aria-label="Levertijd in weken"
                />
                <span className="text-xs text-muted-foreground">wk</span>
              </div>
            </div>

            <span className="hidden md:inline h-5 w-px bg-border/80" aria-hidden="true" />

            {/* Bestelcyclus */}
            <div className="flex flex-wrap items-center gap-2">
              <Label
                htmlFor="ext-order-cycle"
                className="text-xs font-medium text-muted-foreground whitespace-nowrap"
                title="Hoeveel weken extra dekking je bovenop de levertijd wilt bestellen"
              >
                Bestelcyclus:
              </Label>
              <div className="inline-flex rounded-md border bg-background p-0.5 gap-0.5">
                {[2, 4, 6, 8].map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => updateSettings({ orderCycleWeeks: w })}
                    className={cn(
                      "rounded px-2 py-1 text-xs font-medium transition-colors",
                      settings.orderCycleWeeks === w
                        ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    +{w} wk
                  </button>
                ))}
              </div>
            </div>

            {location === "Alle" && (
              <>
                <span className="hidden md:inline h-5 w-px bg-border/80" aria-hidden="true" />
                <div className="flex items-center gap-2">
                  <Switch
                    id="ext-combine-locations"
                    checked={settings.combineLocations}
                    onCheckedChange={(checked) => {
                      updateSettings({ combineLocations: checked });
                      setSelectedKeys(new Set());
                      setQtyOverrides({});
                    }}
                  />
                  <Label
                    htmlFor="ext-combine-locations"
                    className="flex items-center gap-1.5 text-xs font-medium cursor-pointer"
                  >
                    <Layers className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                    Emmen + Tilburg samenvoegen
                  </Label>
                </div>
              </>
            )}
          </div>

          {/* 4 KPI-kaarten */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <button
              type="button"
              onClick={() => setUrgencyFilter("direct")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                urgencyFilter === "direct"
                  ? "border-destructive bg-destructive/[0.06]"
                  : "border-border/80 bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-destructive">
                  Direct bestellen
                </span>
                <AlertCircle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {fmtNum(summary.counts.direct)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Dekking &lt; {settings.leadTimeWeeks} wk levertijd
              </p>
            </button>

            <button
              type="button"
              onClick={() => setUrgencyFilter("binnenkort")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                urgencyFilter === "binnenkort"
                  ? "border-amber-500 bg-amber-500/[0.06]"
                  : "border-border/80 bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Binnenkort
                </span>
                <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {fmtNum(summary.counts.binnenkort)}
              </p>
              <p className="text-[11px] text-muted-foreground">
                Mee te nemen in eerstvolgende order
              </p>
            </button>

            <button
              type="button"
              onClick={() => setUrgencyFilter("onderweg")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                urgencyFilter === "onderweg"
                  ? "border-sol-blue bg-sol-blue/[0.06]"
                  : "border-border/80 bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-sol-blue dark:text-sol-sky">
                  Onderweg
                </span>
                <Truck className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                {fmtNum(summary.totalInTransitUnits)}{" "}
                <span className="text-xs font-normal text-muted-foreground">stuks</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                {openOrdersList.length}{" "}
                {openOrdersList.length === 1 ? "openstaande bestelling" : "openstaande bestellingen"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => setUrgencyFilter("alle")}
              className={cn(
                "rounded-lg border p-3 text-left transition-colors",
                urgencyFilter === "alle"
                  ? "border-sol-blue bg-sol-blue/[0.06]"
                  : "border-border/80 bg-card hover:bg-muted/40",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Totaal besteladvies
                </span>
                <ShoppingCart className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-sol-blue dark:text-sol-sky">
                {fmtNum(summary.totalSuggestedUnits)}{" "}
                <span className="text-xs font-normal text-muted-foreground">stuks</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                Over {fmtNum(totalProducts)} externe producten
              </p>
            </button>
          </div>
        </CardContent>
      </Card>

      {/* 2. Filter- & actiebalk + tabel */}
      <Card className="border-border/80 shadow-xs">
        <CardContent className="p-4 space-y-3.5">
          {/* Statusfilter-chips + actieknoppen */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter op bestelurgentie">
              {(
                [
                  ["actie", `Actie nodig (${actionCount})`],
                  ["direct", `Direct (${summary.counts.direct})`],
                  ["binnenkort", `Binnenkort (${summary.counts.binnenkort})`],
                  ["onderweg", `Onderweg (${summary.counts.onderweg})`],
                  ["ok", `Op orde (${summary.counts.ok})`],
                  ["alle", `Alles (${totalProducts})`],
                ] as [UrgencyFilter, string][]
              ).map(([key, label]) => {
                const active = urgencyFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setUrgencyFilter(key)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-sol-blue bg-sol-blue text-white dark:border-sol-sky dark:bg-sol-sky dark:text-slate-950"
                        : "border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={selectAllSuggested}
              >
                Selecteer advies
              </Button>
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1.5 bg-sol-blue text-white hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950 text-xs font-semibold"
                disabled={exportLines.length === 0 || createOrders.isPending}
                onClick={openOrderDialog}
              >
                <ShoppingCart className="h-3.5 w-3.5" aria-hidden="true" />
                Markeer als besteld
                {exportLines.length > 0 && (
                  <span className="ml-0.5 rounded-full bg-white/20 px-1.5 py-0.2 text-[11px] tabular-nums">
                    {selectedLines.length > 0 ? selectedLines.length : exportLines.length}
                  </span>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={exportLines.length === 0 || exportingPdf}
                onClick={handleExportPdf}
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                {exportingPdf ? "Bezig…" : "PDF"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                disabled={exportLines.length === 0 || exportingExcel}
                onClick={handleExportExcel}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {exportingExcel ? "Bezig…" : "Excel"}
              </Button>
            </div>
          </div>

          {exportLines.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-sol-blue/20 bg-sol-blue/[0.04] px-3 py-1.5 text-xs text-muted-foreground">
              <span>
                {selectedLines.length > 0 ? (
                  <>
                    <strong className="font-semibold text-foreground">
                      {selectedLines.length}{" "}
                      {selectedLines.length === 1 ? "product" : "producten"} geselecteerd
                    </strong>{" "}
                    · totaal{" "}
                    <strong className="font-semibold text-sol-blue dark:text-sol-sky tabular-nums">
                      {fmtNum(exportTotalUnits)} stuks
                    </strong>{" "}
                    klaar voor bestelling of export.
                  </>
                ) : (
                  <>
                    Geen vinkjes gekozen — knoppen gebruiken het complete zichtbare advies (
                    <strong className="font-semibold text-foreground tabular-nums">
                      {exportLines.length} regels · {fmtNum(exportTotalUnits)} stuks
                    </strong>
                    ).
                  </>
                )}
              </span>
              {selectedLines.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedKeys(new Set())}
                  className="text-xs font-medium text-sol-blue hover:underline dark:text-sol-sky"
                >
                  Selectie wissen
                </button>
              )}
            </div>
          )}

          {/* Tabel */}
          {summary.items.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/80 bg-muted/20 px-4 py-10 text-center space-y-2.5">
              {totalProducts === 0 ? (
                <>
                  <p className="text-sm font-medium text-foreground">
                    Geen externe producten gevonden voor deze filters.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Controleer het zoekfilter of beheer welke producten als extern besteld staan gemarkeerd.
                  </p>
                </>
              ) : urgencyFilter === "actie" ? (
                <>
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">
                    Alle externe producten hebben voldoende dekking voor {settings.leadTimeWeeks} weken levertijd.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {summary.counts.onderweg > 0
                      ? `${summary.counts.onderweg} ${summary.counts.onderweg === 1 ? "product is" : "producten zijn"} al onderweg vanuit de leverancier.`
                      : "Er zijn op dit moment geen urgente nabestellingen nodig."}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-1 h-8 text-xs"
                    onClick={() => setUrgencyFilter("alle")}
                  >
                    Bekijk alle {totalProducts} externe producten
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Geen producten in deze categorie.
                </p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/80">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/90 hover:bg-slate-50/90 dark:bg-muted/40">
                    <TableHead className="w-10 text-center">
                      <Checkbox
                        aria-label="Alle zichtbare producten selecteren"
                        checked={allVisibleSelected}
                        onCheckedChange={(v) => toggleSelectAllVisible(Boolean(v))}
                      />
                    </TableHead>
                    <TableHead className="w-32 text-xs font-semibold">Status</TableHead>
                    <TableHead className="min-w-[220px] text-xs font-semibold">Product & verpakking</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Voorraad</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Onderweg</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Afname / wk</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Dekking</TableHead>
                    <TableHead className="w-40 text-right text-xs font-semibold">Te bestellen</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {summary.items.map((item) => {
                    const checked = selectedKeys.has(item.itemKey);
                    const qty = getOrderQty(item);
                    const meta = URGENCY_META[item.urgency];
                    const dotColor = getGasColor(item.product);
                    return (
                      <TableRow
                        key={item.itemKey}
                        className={cn(
                          "transition-colors",
                          checked ? "bg-sol-blue/[0.06] dark:bg-sol-sky/[0.09]" : meta.rowClass,
                        )}
                      >
                        <TableCell className="text-center">
                          <Checkbox
                            aria-label={`Selecteer ${item.cleanProduct}`}
                            checked={checked}
                            onCheckedChange={(v) => toggleRow(item, Boolean(v))}
                          />
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn("text-[11px] font-semibold whitespace-nowrap", meta.badgeClass)}
                          >
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-start gap-2">
                            <span
                              className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                              style={{ backgroundColor: dotColor }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-foreground leading-snug">
                                {item.cleanProduct}
                              </div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                <span className="rounded border bg-slate-100 px-1.5 py-0.2 font-medium text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground">
                                  {item.capacityLiters} L {item.isBundle ? "bundel" : "cilinder"}
                                </span>
                                <span
                                  className={cn(
                                    "rounded border px-1.5 py-0.2 font-medium",
                                    item.pressure === "300"
                                      ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                      : "border-sol-blue/25 bg-sol-blue/[0.07] text-sol-blue dark:text-sol-sky",
                                  )}
                                >
                                  {item.pressure} bar
                                </span>
                                <span className="font-medium text-foreground/80">
                                  {item.location}
                                </span>
                                {item.sourceKeys.length > 1 && (
                                  <span className="text-[11px] text-muted-foreground tabular-nums">
                                    ({item.sourceKeys
                                      .map((s) => `${s.location}: ${s.currentStock} vrd / +${s.suggestedQty}`)
                                      .join(" · ")})
                                  </span>
                                )}
                                {item.minStock > 0 && (
                                  <span className="rounded border border-teal-500/30 bg-teal-500/10 px-1.5 py-0.2 text-teal-800 dark:text-teal-300 tabular-nums">
                                    Min: {item.minStock}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">
                          {fmtNum(item.currentStock)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {item.inTransit > 0 ? (
                            <div className="inline-flex flex-col items-end">
                              <span className="font-semibold text-sol-blue dark:text-sol-sky">
                                +{fmtNum(item.inTransit)}
                              </span>
                              {item.earliestExpectedDate && (
                                <span className="text-[10px] text-muted-foreground">
                                  {fmtShortDate(item.earliestExpectedDate)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {item.weeklyDemand > 0 ? fmtWeekly(item.weeklyDemand) : "0"}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          <div className="inline-flex flex-col items-end">
                            <span
                              className={cn(
                                "font-semibold",
                                item.urgency === "direct"
                                  ? "text-destructive"
                                  : item.urgency === "binnenkort"
                                    ? "text-amber-700 dark:text-amber-300"
                                    : "text-foreground",
                              )}
                            >
                              {fmtWeeks(item.coverageWeeksEffective)}
                            </span>
                            {item.inTransit > 0 && (
                              <span className="text-[10px] text-muted-foreground">
                                voorraad: {fmtWeeks(item.coverageWeeksStock)}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Verminder bestelaantal voor ${item.cleanProduct}`}
                              onClick={() => setItemQty(item, Math.max(0, qty - 1))}
                            >
                              <Minus className="h-3 w-3" />
                            </Button>
                            <Input
                              type="number"
                              min={0}
                              max={9999}
                              aria-label={`Bestelaantal voor ${item.cleanProduct}`}
                              value={qty}
                              onChange={(e) => {
                                const parsed = Number(e.target.value);
                                setItemQty(item, Number.isFinite(parsed) ? parsed : 0);
                              }}
                              className={cn(
                                "h-7 w-16 px-1.5 text-center text-xs font-semibold tabular-nums",
                                qty > 0 && "border-sol-blue/40 bg-sol-blue/[0.04] text-sol-blue dark:text-sol-sky",
                              )}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              className="h-7 w-7"
                              aria-label={`Verhoog bestelaantal voor ${item.cleanProduct}`}
                              onClick={() => setItemQty(item, qty + 1)}
                            >
                              <Plus className="h-3 w-3" />
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. Openstaande bestellingen ("Onderweg") */}
      <Card className="border-border/80 shadow-xs">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Truck className="h-4 w-4 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
              <h4 className="text-sm font-semibold text-foreground">
                Onderweg / Openstaande bestellingen
              </h4>
              <Badge variant="secondary" className="text-xs tabular-nums">
                {openOrdersList.length}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Openstaande bestellingen worden direct meegeteld in de dekkingsberekening hierboven.
            </p>
          </div>

          {ordersLoading ? (
            <p className="text-xs text-muted-foreground py-3">Openstaande bestellingen laden…</p>
          ) : openOrdersList.length === 0 ? (
            <p className="rounded-md border border-dashed border-border/80 bg-muted/20 px-3.5 py-4 text-xs text-muted-foreground text-center">
              Nog geen openstaande bestellingen geregistreerd. Selecteer hierboven producten en klik op{" "}
              <strong className="font-semibold text-foreground">Markeer als besteld</strong> zodra je een order bij Italië plaatst.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border/80">
              <Table>
                <TableHeader>
                  <TableRow className="bg-slate-50/90 hover:bg-slate-50/90 dark:bg-muted/40">
                    <TableHead className="text-xs font-semibold">Product</TableHead>
                    <TableHead className="text-xs font-semibold">Vestiging</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Aantal</TableHead>
                    <TableHead className="text-xs font-semibold">Leverancier / Ref.</TableHead>
                    <TableHead className="text-xs font-semibold">Besteld op</TableHead>
                    <TableHead className="text-xs font-semibold">Verwachte levering</TableHead>
                    <TableHead className="text-right text-xs font-semibold">Acties</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {openOrdersList.map((order) => {
                    const isOverdue =
                      Boolean(order.expected_delivery_date) &&
                      order.expected_delivery_date! < todayIso;
                    return (
                      <TableRow key={order.id}>
                        <TableCell>
                          <div className="font-medium text-sm text-foreground">
                            {order.product}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {order.capacity_liters} L {order.is_bundle ? "bundel" : "cilinder"}
                            {order.notes ? ` · ${order.notes}` : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs font-medium">{order.location}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums text-sol-blue dark:text-sol-sky">
                          +{fmtNum(order.quantity)}
                        </TableCell>
                        <TableCell className="text-xs">
                          <div className="font-medium text-foreground">{order.supplier}</div>
                          {order.order_reference && (
                            <div className="text-muted-foreground">Ref: {order.order_reference}</div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums text-muted-foreground">
                          {fmtShortDate(order.ordered_at)}
                        </TableCell>
                        <TableCell className="text-xs tabular-nums">
                          <span
                            className={cn(
                              "font-medium",
                              isOverdue ? "text-destructive" : "text-foreground",
                            )}
                          >
                            {fmtShortDate(order.expected_delivery_date)}
                          </span>
                          {isOverdue && (
                            <Badge
                              variant="outline"
                              className="ml-1.5 border-destructive/35 bg-destructive/10 text-destructive text-[10px] py-0"
                            >
                              Verwacht gepasseerd
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 gap-1 border-emerald-500/40 bg-emerald-500/[0.06] text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300 text-xs"
                              disabled={markReceived.isPending}
                              onClick={async () => {
                                try {
                                  await markReceived.mutateAsync(order.id);
                                  toast.success(
                                    `${order.product} (+${order.quantity}) gemarkeerd als ontvangen.`,
                                  );
                                } catch (err: any) {
                                  toast.error(err?.message || "Bijwerken mislukt.");
                                }
                              }}
                            >
                              <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              Ontvangen
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 text-xs text-muted-foreground hover:text-destructive"
                              disabled={cancelOrder.isPending}
                              onClick={async () => {
                                try {
                                  await cancelOrder.mutateAsync(order.id);
                                  toast.info(`Bestelling voor ${order.product} geannuleerd.`);
                                } catch (err: any) {
                                  toast.error(err?.message || "Annuleren mislukt.");
                                }
                              }}
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              Annuleren
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}

          {recentClosedOrders.length > 0 && (
            <details className="pt-1">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
                Recent afgeronde bestellingen ({recentClosedOrders.length})
              </summary>
              <div className="mt-2 divide-y rounded-md border border-border/70 bg-muted/15 text-xs">
                {recentClosedOrders.map((order) => (
                  <div
                    key={order.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-foreground">{order.product}</span>{" "}
                      <span className="text-muted-foreground">
                        · {order.capacity_liters} L · {order.location} · {order.quantity} stuks ·{" "}
                        {order.supplier}
                        {order.order_reference ? ` (${order.order_reference})` : ""}
                      </span>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        order.status === "received"
                          ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                          : "border-border text-muted-foreground",
                      )}
                    >
                      {order.status === "received"
                        ? `Ontvangen ${fmtShortDate(order.received_at)}`
                        : "Geannuleerd"}
                    </Badge>
                  </div>
                ))}
              </div>
            </details>
          )}
        </CardContent>
      </Card>

      {/* 4. Dialoog "Markeer als besteld" */}
      <Dialog open={orderDialogOpen} onOpenChange={setOrderDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShoppingCart className="h-4.5 w-4.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
              Markeer als besteld
            </DialogTitle>
            <DialogDescription>
              Registreer {(selectedLines.length > 0 ? selectedLines : exportLines).length}{" "}
              {(selectedLines.length > 0 ? selectedLines : exportLines).length === 1
                ? "product"
                : "producten"}{" "}
              (totaal {fmtNum(exportTotalUnits)} stuks) als onderweg. De bestelling telt direct mee
              in de dekkingsberekening zodat je niet dubbel bestelt.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="max-h-36 overflow-y-auto rounded-md border bg-muted/25 divide-y text-xs">
              {(selectedLines.length > 0 ? selectedLines : exportLines).map(({ item, orderQty }) => (
                <div
                  key={item.itemKey}
                  className="flex items-center justify-between gap-2 px-3 py-1.5"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-foreground">{item.cleanProduct}</span>{" "}
                    <span className="text-muted-foreground">
                      · {item.capacityLiters} L · {item.location}
                    </span>
                  </div>
                  <span className="font-semibold tabular-nums text-sol-blue dark:text-sol-sky shrink-0">
                    {fmtNum(orderQty)} {item.unitLabel}
                  </span>
                </div>
              ))}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ext-order-supplier" className="text-xs">
                  Leverancier
                </Label>
                <Input
                  id="ext-order-supplier"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  placeholder="SOL Italië"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ext-order-ref" className="text-xs">
                  Ordernummer / referentie (optioneel)
                </Label>
                <Input
                  id="ext-order-ref"
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                  placeholder="bijv. PO-2026-104"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="ext-order-eta" className="text-xs">
                Verwachte leverdatum (standaard +{settings.leadTimeWeeks} weken)
              </Label>
              <Input
                id="ext-order-eta"
                type="date"
                value={expectedDate}
                onChange={(e) => setExpectedDate(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="ext-order-notes" className="text-xs">
                Opmerking (optioneel)
              </Label>
              <Textarea
                id="ext-order-notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Bijv. meenemen op container zending week 14"
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOrderDialogOpen(false)}
            >
              Annuleren
            </Button>
            <Button
              type="button"
              className="bg-sol-blue text-white hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950"
              disabled={createOrders.isPending}
              onClick={handleConfirmOrder}
            >
              {createOrders.isPending ? "Opslaan…" : "Bevestig bestelling"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
