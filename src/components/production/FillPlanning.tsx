import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import * as XLSX from "xlsx";
import { toast } from "sonner";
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
  AlertTriangle,
  ArrowLeftRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  Cylinder,
  Download,
  Factory,
  Globe,
  Info,
  Layers,
  Package,
  Printer,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { getGasColor } from "@/constants/gasColors";
import {
  INTAKE_CHECK_MINUTES,
} from "@/hooks/useGasFlowPredictor";
import { useLiveFillPlanData } from "@/hooks/useLiveFillPlanData";
import { useInterchangeableSetting } from "@/hooks/useInterchangeableSetting";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useLeadTimeSetting } from "@/hooks/useLeadTimeSetting";
import { useMinStockSetting } from "@/hooks/useMinStockSetting";
import { InterchangeableDialog } from "@/components/production/InterchangeableDialog";
import { ItalyProductsDialog } from "@/components/production/ItalyProductsDialog";
import { LeadTimeDialog } from "@/components/production/LeadTimeDialog";
import { MinStockDialog, type MinStockSelectableItem } from "@/components/production/MinStockDialog";
import { SubstitutionsBanner } from "@/components/production/SubstitutionsBanner";
import {
  DEFAULT_LEAD_TIME_CONFIG,
  hasCustomLeadTime,
  type LeadTimeConfig,
} from "@/lib/fillPlanLeadTime";
import { resolveEffectiveMinStockMap } from "@/lib/fillPlanMinStock";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  getEffectiveItalyKeys,
  isItalyOrderedProduct,
  type ItalyFilterMode,
} from "@/lib/fillPlanItaly";
import {
  formatIntakeDay,
  formatIntakeMoment,
  missedWorkdays,
  type IntakeFreshness,
  type StockFreshness,
} from "@/lib/fillPlanFreshness";
import {
  computeFillPlan,
  fillRackSize,
  filterFillPlan,
  is300BarProduct,
  type FillPlanDay,
  type FillPlanDayProductItem,
  type FillPlanItem,
  type FillPlanMethod,
  type StockSubstitutionSource,
} from "@/lib/fillPlanning";
import { cn } from "@/lib/utils";
import {
  cleanFillProductName,
  containerUnitWord,
  coveredByStock,
  dayRangeLabel,
  fillRackCount,
  type FillWorkGroupKey,
  formatFillCalculationTooltip,
  formatFillReason,
  formatFillWorkParts,
  formatLiters,
  formatOutflowBreakdown,
  formatPackageBadge,
  formatWorkdayLeadLabel,
  groupByLocation,
  groupFillItemsByWork,
  rackWord,
  shortageAfterDemand,
  summarizeByUnit,
  summarizeFillWork,
  summarizeLocations,
  totalExpectedOutflow,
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
const ItalyConfigContext = createContext(DEFAULT_ITALY_PRODUCTS_CONFIG);
const LeadTimeConfigContext = createContext<LeadTimeConfig>(DEFAULT_LEAD_TIME_CONFIG);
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

const WORK_GROUP_STYLES: Record<
  FillWorkGroupKey,
  {
    headerBar: string;
    badge: string;
    pill: string;
  }
> = {
  racks: {
    headerBar:
      "border-l-4 border-l-sol-blue bg-sol-blue/[0.08] text-sol-blue dark:border-l-sol-sky dark:bg-sol-sky/15 dark:text-sol-sky",
    badge:
      "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950",
    pill:
      "inline-flex items-center gap-1 rounded-md bg-sol-blue px-2 py-0.5 text-xs font-semibold text-white dark:bg-sol-sky dark:text-slate-950",
  },
  loose: {
    headerBar:
      "border-l-4 border-l-sol-teal bg-sol-teal/[0.09] text-[#176874] dark:bg-sol-teal/15 dark:text-[#7dd3fc]",
    badge:
      "bg-sol-teal/15 text-[#176874] dark:bg-sol-teal/25 dark:text-[#7dd3fc]",
    pill:
      "inline-flex items-center rounded-md bg-sol-teal/15 px-2 py-0.5 text-xs font-semibold text-[#176874] dark:bg-sol-teal/25 dark:text-[#7dd3fc]",
  },
  bundles: {
    headerBar:
      "border-l-4 border-l-sol-coral bg-sol-coral/[0.09] text-[#b5411f] dark:bg-sol-coral/15 dark:text-[#fdba74]",
    badge:
      "bg-sol-coral/15 text-[#b5411f] dark:bg-sol-coral/25 dark:text-[#fdba74]",
    pill:
      "inline-flex items-center rounded-md bg-sol-coral/15 px-2 py-0.5 text-xs font-semibold text-[#b5411f] dark:bg-sol-coral/25 dark:text-[#fdba74]",
  },
};

const locationAccent = (location: string) =>
  location === "Emmen"
    ? {
        border: "border-l-4 border-l-sol-coral",
        dot: "bg-sol-coral",
        tag: "bg-sol-coral/12 text-[#b5411f] dark:text-[#fdba74]",
        banner: "border-l-4 border-l-sol-coral bg-sol-coral/[0.05] border-border",
      }
    : {
        border: "border-l-4 border-l-sol-blue dark:border-l-sol-sky",
        dot: "bg-sol-blue dark:bg-sol-sky",
        tag: "bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky",
        banner: "border-l-4 border-l-sol-blue bg-sol-blue/[0.05] border-border dark:border-l-sol-sky",
      };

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
  const { data, isLoading, error, isFetching, dataUpdatedAt, reload } =
    useLiveFillPlanData();
  const stock = data?.stock;
  const intake = data?.intake;
  const loadedIntake = intake?.lastReceivedAt ?? null;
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
    italyFilter,
  } = state;
  const [scope, setScope] = useState<ExportScope>("day");
  const [italyDialogOpen, setItalyDialogOpen] = useState(false);
  const [minStockDialogOpen, setMinStockDialogOpen] = useState(false);
  const [minStockInitialSearch, setMinStockInitialSearch] = useState("");
  const [leadTimeDialogOpen, setLeadTimeDialogOpen] = useState(false);
  const [leadTimeInitialSearch, setLeadTimeInitialSearch] = useState("");
  const [interchangeableDialogOpen, setInterchangeableDialogOpen] =
    useState(false);
  const {
    config: italyConfig,
    isSaving: isSavingItaly,
    saveConfig: saveItalyConfig,
  } = useItalyProductsSetting();
  const {
    minStockConfig,
    isSaving: isSavingMinStock,
    saveMinStockConfig,
    syncAutoOptimalIfNeeded,
  } = useMinStockSetting();
  const {
    leadTimeConfig,
    isSaving: isSavingLeadTime,
    saveLeadTimeConfig,
  } = useLeadTimeSetting();
  const {
    interchangeableConfig,
    isSaving: isSavingInterchangeable,
    saveInterchangeableConfig,
  } = useInterchangeableSetting();
  const effectiveMinStockMap = useMemo(
    () =>
      resolveEffectiveMinStockMap(
        data?.fillPlanInputs ?? [],
        minStockConfig,
        { leadTimeConfig, italyConfig },
      ),
    [data?.fillPlanInputs, minStockConfig, leadTimeConfig, italyConfig],
  );
  useEffect(() => {
    if ((data?.fillPlanInputs?.length ?? 0) > 0) {
      void syncAutoOptimalIfNeeded(effectiveMinStockMap);
    }
  }, [data?.fillPlanInputs?.length, effectiveMinStockMap, syncAutoOptimalIfNeeded]);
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
    update({
      locatie: null,
      type: null,
      zoek: null,
      acties: null,
      italie: null,
    });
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
          minStockMap: effectiveMinStockMap,
          leadTimeConfig,
          interchangeableConfig,
        })
      : {
          fillPlan: data?.fillPlan ?? [],
          fillPlanByDay: data?.fillPlanByDay ?? [],
          zeroStockWarnings: [],
        };
  }, [
    data,
    horizonDays,
    safetyBuffer,
    safetyBufferMode,
    method,
    effectiveMinStockMap,
    leadTimeConfig,
    interchangeableConfig,
  ]);
  const filtered = useMemo(
    () =>
      filterFillPlan(
        computed.fillPlan,
        computed.fillPlanByDay,
        {
          location: loc,
          search: q,
          packageFilter,
          italyFilter,
          italyConfig,
        },
        computed.zeroStockWarnings ?? [],
        computed.substitutions ?? [],
      ),
    [computed, loc, q, packageFilter, italyFilter, italyConfig],
  );
  const minStockSelectableItems = useMemo<MinStockSelectableItem[]>(() => {
    const inputs = data?.fillPlanInputs ?? [];
    if (inputs.length) {
      return inputs.map((i) => ({
        product: i.product,
        packageType: i.packageType,
        location: i.location,
        capacityPerUnit: i.capacityPerUnit,
        displayCapacityLiters: i.displayCapacityLiters,
        isBundle: i.isBundle,
        packSize: i.packSize,
        startStock: i.startStock,
        demand12w: i.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0),
      }));
    }
    return computed.fillPlan.map((i) => ({
      product: i.product,
      packageType: i.packageType,
      location: i.location,
      capacityPerUnit: i.capacityPerUnit,
      displayCapacityLiters: i.displayCapacityLiters,
      isBundle: i.isBundle,
      packSize: i.packSize,
      startStock: i.startStock,
      demand12w: i.totalExpectedDemand,
    }));
  }, [data?.fillPlanInputs, computed.fillPlan]);
  const minStockCount = useMemo(
    () => Object.values(effectiveMinStockMap).filter((v) => v > 0).length,
    [effectiveMinStockMap],
  );
  const minStockSummaryLabel = minStockConfig.autoOptimal
    ? `Automatisch uit afname (${minStockConfig.serviceLevel}% · ${minStockCount} producten)`
    : minStockCount > 0
      ? `Handmatig (${minStockCount} producten)`
      : "Geen";
  const leadTimeOverrideCount = useMemo(
    () => Object.keys(leadTimeConfig.overrides).length,
    [leadTimeConfig.overrides],
  );
  const leadTimeSummaryLabel =
    leadTimeOverrideCount > 0
      ? `${formatWorkdayLeadLabel(leadTimeConfig.defaultDays)} (+${leadTimeOverrideCount} afwijkend)`
      : formatWorkdayLeadLabel(leadTimeConfig.defaultDays);
  const activeInterchangeableGroups = useMemo(
    () =>
      interchangeableConfig.groups.filter(
        (g) => g.enabled && g.products.length >= 2,
      ),
    [interchangeableConfig.groups],
  );
  const selectableItalyProducts = useMemo(() => {
    const inputs = data?.fillPlanInputs ?? [];
    if (inputs.length) {
      return inputs.map((i) => ({
        product: i.product,
        location: i.location,
        displayCapacityLiters: i.displayCapacityLiters,
      }));
    }
    return computed.fillPlan.map((i) => ({
      product: i.product,
      location: i.location,
      displayCapacityLiters: i.displayCapacityLiters,
    }));
  }, [data?.fillPlanInputs, computed.fillPlan]);
  const selectedItalyCount = useMemo(
    () =>
      getEffectiveItalyKeys(
        selectableItalyProducts.map((p) => p.product),
        italyConfig,
      ).length,
    [selectableItalyProducts, italyConfig],
  );
  const italyFilterLabel: Record<ItalyFilterMode, string> = {
    exclude: "Alleen eigen vulling (excl. extern)",
    include: "Alles (incl. extern besteld)",
    only: "Alleen extern besteld",
  };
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
  // Wanneer de planner zoekt in Per product, toon dan ook voorraadproducten zonder recente 12-weken afname
  // (bv. offshore bundels met voorraad maar weinig recente afname) zodat ze altijd vindbaar blijven.
  const stockedWithoutRecentDemand = useMemo(() => {
    const qLower = q.trim().toLowerCase();
    if (!qLower || onlyFill) return [];
    const shownKeys = new Set(
      filtered.fillPlan.map((i) =>
        `${i.location.toLowerCase()}__${cleanFillProductName(i.product).toLowerCase()}__${(i.packageType || "").toLowerCase()}__${i.displayCapacityLiters}`,
      ),
    );
    return (data?.fillPlanInputs ?? [])
      .filter((input) => {
        if ((input.startStock || 0) <= 0) return false;
        if (loc !== "Alle" && input.location !== loc) return false;
        if (
          packageFilter !== "Alle" &&
          (packageFilter === "Bundels" ? !input.isBundle : input.isBundle)
        ) {
          return false;
        }
        if (italyFilter === "exclude" && isItalyOrderedProduct(input.product, italyConfig)) {
          return false;
        }
        if (italyFilter === "only" && !isItalyOrderedProduct(input.product, italyConfig)) {
          return false;
        }
        const combined = `${input.product} ${input.packageType || ""}`.toLowerCase();
        const offshoreHit =
          /\boff[-\s]?sh(?:ore)?\.?\b|\bdnv\b/.test(combined) &&
          "offshore".includes(qLower);
        if (!combined.includes(qLower) && !offshoreHit) return false;
        const k = `${input.location.toLowerCase()}__${cleanFillProductName(input.product).toLowerCase()}__${(input.packageType || "").toLowerCase()}__${input.displayCapacityLiters}`;
        return !shownKeys.has(k);
      })
      .map((input) => {
        const div = input.isBundle && input.packSize > 1 ? input.packSize : 1;
        return {
          ...input,
          stockUnits: Math.round((input.startStock || 0) / div),
        };
      })
      .sort((a, b) => b.stockUnits - a.stockUnits);
  }, [data?.fillPlanInputs, filtered.fillPlan, q, onlyFill, loc, packageFilter, italyFilter, italyConfig]);
  const activeDay = days.find((d) => d.date === selectedDay);
  const isFirstPlanningDay = days.length > 0 && activeDay?.date === days[0].date;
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
  const tilburg300BarStocks = useMemo(() => {
    const qLower = q.trim().toLowerCase();
    return computed.fillPlan.filter((item) => {
      if (!is300BarProduct(item) || item.tilburgStartStock === undefined) return false;
      if (
        qLower !== "" &&
        !item.product.toLowerCase().includes(qLower) &&
        !(item.packageType || "").toLowerCase().includes(qLower)
      ) {
        return false;
      }
      if (
        packageFilter !== "Alle" &&
        (packageFilter === "Bundels" ? !item.isBundle : item.isBundle)
      ) {
        return false;
      }
      if (italyFilter === "exclude") return !isItalyOrderedProduct(item.product, italyConfig);
      if (italyFilter === "only") return isItalyOrderedProduct(item.product, italyConfig);
      return true;
    });
  }, [computed.fillPlan, q, packageFilter, italyFilter, italyConfig]);
  const dayLocations = summarizeLocations(filtered.fillPlan, selectedDay);
  const splitLocations = periodLocations.length > 1;
  const productsToFill = filtered.fillPlan.filter(
    (i) => i.totalSuggestedFill > 0,
  ).length;
  const hasFilters =
    loc !== "Alle" ||
    packageFilter !== "Alle" ||
    q !== "" ||
    onlyFill ||
    italyFilter !== "exclude";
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
    "Externe bestellingen": italyFilterLabel[italyFilter],
    Berekening: METHODS[method].label,
    Buffer: bufferLabel,
    Minimumvoorraad: minStockSummaryLabel,
    Doorlooptijd: leadTimeSummaryLabel,
    "Uitwisselbare koppels":
      activeInterchangeableGroups.length > 0
        ? activeInterchangeableGroups.map((g) => g.label).join("; ")
        : "Geen",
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
    const workbook = buildFillWorkbook(
      scopeDays,
      products,
      metadata,
      italyConfig,
      filtered.substitutions ?? [],
    );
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

  const periodWork = summarizeFillWork(
    filtered.fillPlan,
    (i) => i.totalSuggestedFill,
  );
  const periodWorkParts = formatFillWorkParts(periodWork);

  return (
    <ItalyConfigContext.Provider value={italyConfig}>
    <LeadTimeConfigContext.Provider value={leadTimeConfig}>
    <div className="fill-planning min-w-0 space-y-5">
      {/* 1. Kop & Filterpaneel */}
      <Card className="print:hidden overflow-hidden border-t-[3px] border-t-sol-blue shadow-sm dark:border-t-sol-sky">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky">
                <Factory className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl font-semibold tracking-tight">
                    Vulplanning
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-sol-blue/10 px-2.5 py-0.5 text-xs font-semibold text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky">
                    <CalendarDays className="h-3.5 w-3.5" />
                    {period || `${horizonDays} werkdagen`}
                  </span>
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  Vuladvies op basis van afname/afzet · doorlooptijd{" "}
                  {leadTimeSummaryLabel.toLowerCase()} vóór levering · 50 L
                  O₂/Weldmix/N₂/Ar, 10 L medische O₂ en 5 L O₂ per 16 · 2 L 300
                  bar per 60 · 300 bar vullen in Emmen (rit Tilburg op wo/vr).
                </p>
              </div>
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

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-100/70 px-3 py-2 text-xs text-muted-foreground dark:bg-muted/30">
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
              variant="outline"
              size="sm"
              disabled={isFetching}
              onClick={() => reload()}
              className="h-7 bg-background gap-1.5 text-xs"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", isFetching && "animate-spin")}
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

          {/* Getint filtervlak zodat invoervelden en knoppen duidelijk loskomen */}
          <div className="space-y-3 rounded-lg border bg-slate-100/65 p-3.5 dark:bg-muted/25">
            <div className="grid grid-cols-2 xl:grid-cols-[minmax(220px,1fr)_auto_auto_auto] gap-3 items-end">
              <div className="col-span-2 xl:col-span-1">
                <Label htmlFor="fill-search">Product of verpakking</Label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="fill-search"
                    placeholder="Zoek product of verpakking…"
                    className="bg-background pl-9"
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
            <div className="flex flex-wrap items-end justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-end gap-3">
                <Choice
                  label="Weergave"
                  value={view}
                  options={["perDag", "perProduct"]}
                  labels={["Per dag", "Per product"]}
                  onChange={(v) => update({ weergave: v })}
                />
                <Choice
                  label="Externe bestellingen"
                  value={italyFilter}
                  options={["exclude", "include", "only"]}
                  labels={["Eigen vulling", "Alles", "Extern besteld"]}
                  onChange={(v) =>
                    update({ italie: v === "exclude" ? null : v })
                  }
                />
                <Button
                  type="button"
                  variant="outline"
                  className="bg-background gap-1.5"
                  onClick={() => setItalyDialogOpen(true)}
                >
                  <Globe className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  Extern besteld ({selectedItalyCount})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="bg-background gap-1.5"
                  onClick={() => {
                    setMinStockInitialSearch("");
                    setMinStockDialogOpen(true);
                  }}
                >
                  <ShieldAlert className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  Minimumvoorraad (
                  {minStockConfig.autoOptimal
                    ? `Auto · ${minStockCount}`
                    : minStockCount}
                  )
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="bg-background gap-1.5"
                  onClick={() => {
                    setLeadTimeInitialSearch("");
                    setLeadTimeDialogOpen(true);
                  }}
                >
                  <Clock className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  Doorlooptijd ({leadTimeConfig.defaultDays} wd
                  {leadTimeOverrideCount > 0 ? ` · +${leadTimeOverrideCount}` : ""})
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="bg-background gap-1.5"
                  onClick={() => setInterchangeableDialogOpen(true)}
                >
                  <ArrowLeftRight className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  Uitwisselbaar ({activeInterchangeableGroups.length})
                </Button>
              </div>
              {hasFilters && (
                <Button variant="outline" size="sm" className="bg-background" onClick={clearFilters}>
                  Filters wissen
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-2 border-t pt-2">
            <details className="min-w-0">
              <summary className="cursor-pointer text-sm font-medium py-1.5 hover:text-primary">
                Planningsinstellingen{" "}
                <span className="font-normal text-muted-foreground">
                  · {bufferLabel} · Doorlooptijd {leadTimeSummaryLabel.toLowerCase()}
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
              <summary className="cursor-pointer text-sm font-medium py-1.5 hover:text-primary">
                Toelichting: hoe lees ik deze cijfers?
              </summary>
              <div className="rounded-md border p-3 mt-2 space-y-2 text-sm text-muted-foreground">
                <p>
                  <b className="text-foreground">Werkvloer vs. Onderbouwing:</b>{" "}
                  de standaard <i>Werkvloer</i>-weergave toont alleen wat je bij
                  de vulstraat nodig hebt: product, <i>Voorraad nu</i>, een
                  korte reden en <i>Te vullen</i>. Kies <i>Onderbouwing</i> om
                  de volledige prognose (<i>Verwachte uitgifte</i>, verwachte
                  beginvoorraad, bufferdoel en tekort) te bekijken.
                </p>
                <p>
                  <b className="text-foreground">Voorraad nu:</b> de huidige
                  volle voorraad die op dit moment in het magazijn staat
                  (bijgewerkt op het weergegeven voorraadmoment). Bij
                  Emmen-regels staat ter inzage ook de voorraad in Tilburg
                  vermeld; deze wordt niet meegerekend in het vuladvies van
                  Emmen.
                </p>
                <p>
                  <b className="text-foreground">Verwachte uitgifte (prognose):</b>{" "}
                  een inschatting van hoeveel er naar verwachting de deur
                  uitgaat op basis van de afnamehistorie van de afgelopen 12
                  weken op die weekdag — dit zijn <i>geen vaste klantorders</i>.
                  Het getal telt de verwachte uitgifte van de dag zelf en het
                  laden voor de volgende werkdag(en) bij elkaar op, met de
                  uitsplitsing direct eronder.
                </p>
                <p>
                  <b className="text-foreground">Verwachte beginvoorraad:</b> de
                  volle voorraad vóór de afname van die dag. Op de eerste dag is
                  dit gelijk aan <i>Voorraad nu</i>; latere dagen zijn berekend,
                  inclusief eerder geadviseerde vullingen.
                </p>
                <p>
                  <b className="text-foreground">Optimale minimumvoorraad:</b>{" "}
                  per actief eigen-vulproduct wordt op basis van 12 weken afname,
                  dagvariatie, typische klantafname, doorlooptijd en vulrekgrootte
                  (16 of 60) automatisch een minimale voorraad bepaald zodat ook
                  periodieke en incidentele gassen niet op 0 voorraad vallen. Via{" "}
                  <i>Minimumvoorraad</i> kun je het profiel (90/95/98%) of
                  individuele producten bijstellen.
                </p>
                <p>
                  <b className="text-foreground">Uitwisselbare voorraad:</b>{" "}
                  alleen voor productkoppels die expliciet onder{" "}
                  <i>Uitwisselbaar</i> zijn ingeschakeld (standaard alleen{" "}
                  <i>Stikstof 4.8 ↔ Stikstof 5.0</i> bundels op dezelfde
                  vestiging, verpakking en druk) vangt vrije overloopvoorraad
                  het tekort op. Alle overige producten worden niet automatisch
                  uitgewisseld.
                </p>
                <p>
                  <b className="text-foreground">Productiedoorlooptijd & laden:</b>{" "}
                  standaard {formatWorkdayLeadLabel(leadTimeConfig.defaultDays).toLowerCase()}
                  {leadTimeOverrideCount > 0
                    ? ` (${leadTimeOverrideCount} ${leadTimeOverrideCount === 1 ? "product heeft" : "producten hebben"} een eigen doorlooptijd)`
                    : ""}
                  . Met 1 werkdag staat wat morgen geleverd wordt vandaag al op de
                  vullijst zodat vanmiddag geladen kan worden; bij langere
                  doorlooptijden (bv. 2–5+ werkdagen voor mengsels of pakketten)
                  schuift het vulmoment overeenkomstig naar voren zonder lopende
                  producties dubbel te plannen.
                </p>
                <p>
                  <b className="text-foreground">Te vullen:</b> advies om de
                  verwachte voorraad na de vraag tot het bufferdoel aan te
                  vullen. Losse 50 L cilinders van Zuurstof, Weldmix, Stikstof
                  en Argon (200 en 300 bar), 10 L Zuurstof Medicinaal Gasv. SOL
                  én 5 L Zuurstof worden per product en vestiging omhoog
                  afgerond op volle vulrekken van 16; 2 L 300 bar op volle
                  rekken van 60. Alle 300 bar cilinders en pakketten worden
                  uitsluitend in Emmen gevuld: op woensdag en vrijdag wordt uit
                  de klantafname van Tilburg berekend hoeveel
                  er mee moet op de rit naar Tilburg tot de eerstvolgende rit,
                  en dat aantal wordt bij Emmen meegeteld en apart vermeld. De
                  actuele voorraad in Tilburg wordt niet afgetrokken van het
                  vuladvies, maar blijft wel zichtbaar ter controle.
                  Extra voorraad telt mee voor volgende dagen; overige
                  cilinders, speciaalgassen, dewars en bundels blijven op het
                  exacte stuksaantal.
                </p>
                <p>
                  <b className="text-foreground">Capaciteit:</b> waterinhoud in
                  liters per cilinder of per bundel.
                </p>
                <p>
                  <b className="text-foreground">Afgeleid uit voorraad:</b>{" "}
                  verwachte vraag minus vuladvies, minimaal nul. Dit is geen
                  gemeten voorraadprestatie en vuladvies kan ook bufferopbouw
                  of extra voorraad door afronding op vulrekken bevatten.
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
        </CardContent>
      </Card>

      {/* 2. Drie losstaande KPI-kaarten voor de periode (SOL kleuraccenten) */}
      <div className="print:hidden grid gap-3 sm:grid-cols-3">
        <Card className="overflow-hidden border-t-[3px] border-t-sol-blue bg-sol-blue/[0.025] shadow-sm dark:border-t-sol-sky">
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Te vullen · {period}
              </p>
              <strong className="mt-1.5 block text-xl font-bold text-sol-blue dark:text-sol-sky">
                <UnitText totals={fillTotals} />
              </strong>
              {periodWorkParts.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {periodWorkParts.join(" · ")}
                </p>
              )}
            </div>
            <div className="rounded-lg bg-sol-blue/12 p-2.5 text-sol-blue shrink-0 dark:bg-sol-sky/15 dark:text-sol-sky">
              <Layers className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-t-[3px] border-t-sol-sky shadow-sm">
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verwachte uitgifte · {period}
              </p>
              <strong className="mt-1.5 block text-xl font-bold text-foreground">
                <UnitText totals={demandTotals} />
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                Prognose o.b.v. eerdere leveringen ({horizonDays} wd · geen vaste orders)
              </p>
            </div>
            <div className="rounded-lg bg-sol-sky/20 p-2.5 text-sol-blue shrink-0 dark:text-sol-sky">
              <TrendingUp className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-t-[3px] border-t-sol-coral shadow-sm">
          <CardContent className="p-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Producten met vuladvies
              </p>
              <strong className="mt-1.5 block text-2xl font-bold tabular-nums text-foreground">
                {nl(productsToFill)}
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                van {nl(filtered.fillPlan.length)} gevolgde producten
              </p>
            </div>
            <div className="rounded-lg bg-sol-coral/15 p-2.5 text-sol-coral shrink-0">
              <Package className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 2b. Signaal bij 0-voorraad met recente afname */}
      {(filtered.zeroStockWarnings?.length ?? 0) > 0 && (
        <details className="print:hidden rounded-lg border border-amber-500/40 bg-amber-500/[0.08] px-4 py-2.5">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-medium text-amber-950 dark:text-amber-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {nl(filtered.zeroStockWarnings!.length)}{" "}
                {filtered.zeroStockWarnings!.length === 1
                  ? "product staat op 0 voorraad met recente afname"
                  : "producten staan op 0 voorraad met recente afname"}
              </span>
            </span>
            <span className="text-xs font-normal text-amber-800 dark:text-amber-300">
              Klik om te bekijken of een minimumvoorraad in te stellen
            </span>
          </summary>
          <ul className="mt-3 divide-y divide-amber-500/20 border-t border-amber-500/20 pt-1">
            {filtered.zeroStockWarnings!.slice(0, 12).map((w) => {
              const clean = cleanFillProductName(w.product);
              return (
                <li
                  key={`${w.location}_${w.product}_${w.capacityPerUnit}_${w.isBundle}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-foreground">{clean}</span>{" "}
                    <span className="text-muted-foreground">
                      · {formatPackageBadge(w)} · {w.location}
                      {w.demand12w > 0 ? ` · afname 12 wkn: ${nl(w.demand12w)}` : ""}
                      {w.lastDeliveryDate ? ` · laatste levering ${w.lastDeliveryDate}` : ""}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 bg-background text-xs"
                    onClick={() => {
                      setMinStockInitialSearch(clean);
                      setMinStockDialogOpen(true);
                    }}
                  >
                    Min-voorraad instellen
                  </Button>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {/* 2c. Gedekt uit uitwisselbare vrije voorraad */}
      <SubstitutionsBanner substitutions={filtered.substitutions ?? []} />

      {/* 3. Vestigingskaarten met eigen kleuraccent (Emmen koraal / Tilburg SOL-blauw) */}
      {periodLocations.length > 0 && (
        <section aria-label="Per vestiging" className="print:hidden space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-semibold text-foreground">
              Per vestiging · {period}
            </p>
            <p className="text-xs text-muted-foreground">
              Elke vestiging rekent met eigen voorraad en afname; 300 bar wordt in Emmen gevuld incl. de rit naar Tilburg op woensdag en vrijdag.
            </p>
          </div>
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
          {(loc === "Tilburg" || loc === "Alle") &&
            tilburg300BarStocks.length > 0 && (
              <details
                open={loc === "Tilburg" || undefined}
                className="rounded-lg border border-sol-blue/25 bg-card px-4 py-2.5 shadow-xs dark:border-sol-sky/30"
              >
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-xs font-semibold text-sol-blue dark:text-sol-sky">
                  <span>
                    Voorraad in Tilburg — 300 bar ({nl(tilburg300BarStocks.length)}{" "}
                    {tilburg300BarStocks.length === 1 ? "product" : "producten"})
                  </span>
                  <span className="font-normal text-muted-foreground">
                    300 bar wordt in Emmen gevuld; voorraad Tilburg blijft hier inzichtelijk
                  </span>
                </summary>
                <div className="mt-2.5 overflow-x-auto border-t pt-2">
                  <table className="w-full text-xs tabular-nums">
                    <thead>
                      <tr className="border-b text-left text-muted-foreground">
                        <th className="py-1.5 pr-3 font-semibold">Product en verpakking</th>
                        <th className="py-1.5 px-3 text-right font-semibold">Capaciteit</th>
                        <th className="py-1.5 px-3 text-right font-semibold text-sol-blue dark:text-sol-sky">
                          Voorraad Tilburg
                        </th>
                        <th className="py-1.5 pl-3 text-right font-semibold">Voorraad Emmen</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {tilburg300BarStocks.map((item) => (
                        <tr key={`t300-${keyFor(item)}`}>
                          <td className="py-1.5 pr-3">
                            <span className="font-medium text-foreground">
                              {cleanFillProductName(item.product)}
                            </span>{" "}
                            <span className="text-muted-foreground">
                              ({formatPackageBadge(item)})
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right text-muted-foreground">
                            {formatLiters(item.displayCapacityLiters)}
                          </td>
                          <td
                            className={cn(
                              "py-1.5 px-3 text-right font-semibold",
                              (item.tilburgStartStock ?? 0) <= 0
                                ? "text-amber-700 dark:text-amber-300"
                                : "text-sol-blue dark:text-sol-sky",
                            )}
                          >
                            {nl(item.tilburgStartStock ?? 0)}{" "}
                            {containerUnitWord(item, item.tilburgStartStock ?? 0)}
                          </td>
                          <td className="py-1.5 pl-3 text-right text-muted-foreground">
                            {nl(item.startStock)} {containerUnitWord(item, item.startStock)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            )}
        </section>
      )}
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
                    {activeDay && (() => {
                      const workParts = formatFillWorkParts(
                        summarizeFillWork(activeDay.items, (i) => i.suggestedFill),
                      );
                      return (
                        <p className="mt-1 font-semibold text-primary">
                          Te vullen:{" "}
                          {workParts.length ? (
                            <span className="tabular-nums">{workParts.join(" · ")}</span>
                          ) : (
                            <UnitText
                              totals={summarizeByUnit(
                                activeDay.items,
                                (i) => i.suggestedFill,
                              )}
                            />
                          )}
                        </p>
                      );
                    })()}
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div
                      role="group"
                      aria-label="Weergavemodus"
                      className="inline-flex rounded-md border bg-slate-100/80 p-0.5 dark:bg-muted/50"
                    >
                      <Button
                        type="button"
                        size="sm"
                        variant={!details ? "default" : "ghost"}
                        aria-pressed={!details}
                        className={cn(
                          "h-8 px-3 text-xs font-semibold",
                          !details
                            ? "bg-sol-blue text-white shadow-xs hover:bg-[#003B6D] dark:bg-sol-sky dark:text-slate-950"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => update({ details: null })}
                      >
                        Werkvloer
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={details ? "default" : "ghost"}
                        aria-pressed={details}
                        className={cn(
                          "h-8 px-3 text-xs font-semibold",
                          details
                            ? "bg-sol-blue text-white shadow-xs hover:bg-[#003B6D] dark:bg-sol-sky dark:text-slate-950"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        onClick={() => update({ details: "1" })}
                      >
                        Onderbouwing
                      </Button>
                    </div>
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
                        <LocationDayHeading
                          row={row}
                          stockLabel={
                            isFirstPlanningDay
                              ? "Voorraad nu"
                              : "Verwachte voorraad"
                          }
                        />
                        {own.length ? (
                          <DayList
                            items={sortFillItems(own, sort)}
                            details={details}
                            dayDate={activeDay?.date}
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
                    dayDate={activeDay?.date}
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
                en verwachte uitgifte per dag.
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
              {stockedWithoutRecentDemand.length > 0 && (
                <div className="rounded-lg border border-dashed bg-muted/20 p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-foreground">
                    Op voorraad zonder afname in de afgelopen 12 weken ({stockedWithoutRecentDemand.length})
                  </p>
                  <div className="divide-y rounded-md border bg-background text-xs">
                    {stockedWithoutRecentDemand.map((item) => (
                      <div
                        key={`stocked-only-${item.key}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">
                            {cleanFillProductName(item.product)}
                          </span>{" "}
                          <span className="rounded border bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground">
                            {formatPackageBadge(item)}
                          </span>{" "}
                          <span className="text-muted-foreground">
                            · {item.location}
                            {item.packageType ? ` · ${item.packageType}` : ""}
                          </span>
                        </div>
                        <span className="font-semibold tabular-nums text-foreground">
                          Voorraad: {nl(item.stockUnits)}{" "}
                          {containerUnitWord(item, item.stockUnits)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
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
          50 L cilinders van Zuurstof, Weldmix, Stikstof en Argon, 10 L Zuurstof
          Medicinaal Gasv. SOL + 5 L Zuurstof in volle vulrekken van 16; 2 L 300
          bar per 60 stuks. Alle 300 bar cilinders en pakketten worden in Emmen
          gevuld (incl. bevoorradingsrit naar Tilburg op woensdag en vrijdag).
          Extra voorraad telt mee voor volgende dagen; overige cilinders, dewars
          en bundels op stuksaantal.
        </p>
        <p>
          {METHODS[method].label} · {bufferLabel} · Doorlooptijd:{" "}
          {leadTimeSummaryLabel}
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
                    {row.location} — voorraad{" "}
                    <UnitText totals={row.stock} />, verwachte uitgifte{" "}
                    <UnitText totals={row.demand} />, te vullen{" "}
                    <UnitText totals={row.fill} />
                  </h3>
                  {own.length ? (
                    <DayTable
                      items={sortFillItems(own, sort)}
                      details={true}
                      dayDate={day.date}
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
      <ItalyProductsDialog
        open={italyDialogOpen}
        onOpenChange={setItalyDialogOpen}
        products={selectableItalyProducts}
        config={italyConfig}
        isSaving={isSavingItaly}
        onSave={async (keys) => {
          const res = await saveItalyConfig(keys);
          setItalyDialogOpen(false);
          if (res.savedRemotely) {
            toast.success(
              `${keys.length} ${keys.length === 1 ? "product" : "producten"} opgeslagen als extern besteld voor het hele team`,
            );
          } else {
            toast.info(
              `${keys.length} ${keys.length === 1 ? "product" : "producten"} opgeslagen in deze browser`,
            );
          }
        }}
      />
      <MinStockDialog
        open={minStockDialogOpen}
        onOpenChange={setMinStockDialogOpen}
        inputs={data?.fillPlanInputs}
        items={minStockSelectableItems}
        minStockConfig={minStockConfig}
        leadTimeConfig={leadTimeConfig}
        italyConfig={italyConfig}
        initialSearch={minStockInitialSearch}
        isSaving={isSavingMinStock}
        onSave={async (nextConfig, resolvedValues) => {
          const res = await saveMinStockConfig(nextConfig, resolvedValues);
          setMinStockDialogOpen(false);
          const count = Object.values(resolvedValues).filter((v) => v > 0).length;
          const summary = res.minStockConfig.autoOptimal
            ? `Automatische optimale minimumvoorraad (${res.minStockConfig.serviceLevel}% · ${count} ${count === 1 ? "product" : "producten"})`
            : `${count} handmatige ${count === 1 ? "minimumvoorraad" : "minimumvoorraden"}`;
          if (res.savedRemotely) {
            toast.success(`${summary} opgeslagen voor het hele team`);
          } else {
            toast.info(`${summary} opgeslagen in deze browser`);
          }
        }}
      />
      <LeadTimeDialog
        open={leadTimeDialogOpen}
        onOpenChange={setLeadTimeDialogOpen}
        items={minStockSelectableItems}
        leadTimeConfig={leadTimeConfig}
        initialSearch={leadTimeInitialSearch}
        isSaving={isSavingLeadTime}
        onSave={async (nextConfig) => {
          const res = await saveLeadTimeConfig(nextConfig);
          setLeadTimeDialogOpen(false);
          const customCount = Object.keys(res.leadTimeConfig.overrides).length;
          const summary = `Standaard ${formatWorkdayLeadLabel(res.leadTimeConfig.defaultDays).toLowerCase()}${customCount > 0 ? ` en ${customCount} afwijkende ${customCount === 1 ? "doorlooptijd" : "doorlooptijden"}` : ""}`;
          if (res.savedRemotely) {
            toast.success(`${summary} opgeslagen voor het hele team`);
          } else {
            toast.info(`${summary} opgeslagen in deze browser`);
          }
        }}
      />
      <InterchangeableDialog
        open={interchangeableDialogOpen}
        onOpenChange={setInterchangeableDialogOpen}
        items={minStockSelectableItems}
        config={interchangeableConfig}
        isSaving={isSavingInterchangeable}
        onSave={async (nextConfig) => {
          const res = await saveInterchangeableConfig(nextConfig);
          setInterchangeableDialogOpen(false);
          const count = res.interchangeableConfig.groups.filter(
            (g) => g.enabled && g.products.length >= 2,
          ).length;
          const label = `${count} uitwisselbare ${count === 1 ? "productgroep" : "productgroepen"}`;
          if (res.savedRemotely) {
            toast.success(`${label} opgeslagen voor het hele team`);
          } else {
            toast.info(`${label} opgeslagen in deze browser`);
          }
        }}
      />
    </div>
    </LeadTimeConfigContext.Provider>
    </ItalyConfigContext.Provider>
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
    <dl className="grid grid-cols-3 gap-2.5 text-sm">
      <div className="rounded-md border bg-slate-100/75 px-3 py-2 dark:bg-muted/30">
        <dt className="text-xs text-muted-foreground">{stockLabel}</dt>
        <dd className="mt-0.5 font-semibold text-foreground">
          <UnitText totals={row.stock} compact />
        </dd>
      </div>
      <div
        className="rounded-md border bg-slate-100/75 px-3 py-2 dark:bg-muted/30"
        title="Prognose op basis van eerdere leveringen — geen vaste orders"
      >
        <dt className="text-xs text-muted-foreground">
          Verwachte uitgifte{" "}
          <span className="font-normal opacity-75">(prognose)</span>
        </dt>
        <dd className="mt-0.5 font-semibold text-foreground">
          <UnitText totals={row.demand} compact />
          {(row.tilburgTransport.cylinders > 0 ||
            row.tilburgTransport.bundles > 0) && (
            <span className="mt-0.5 block text-xs font-medium text-sol-blue dark:text-sol-sky">
              incl. <UnitText totals={row.tilburgTransport} compact /> rit Tilburg
            </span>
          )}
        </dd>
      </div>
      <div className="rounded-md border border-sol-blue/25 bg-sol-blue/[0.07] px-3 py-2 dark:border-sol-sky/30 dark:bg-sol-sky/15">
        <dt className="text-xs font-medium text-sol-blue dark:text-sol-sky">
          Te vullen
        </dt>
        <dd className="mt-0.5 font-bold text-sol-blue dark:text-sol-sky">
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
  const accent = locationAccent(row.location);
  return (
    <div
      role="group"
      aria-label={`Vestiging ${row.location}`}
      className={cn(
        "rounded-lg border bg-card p-4 shadow-sm space-y-3",
        accent.border,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn("h-2.5 w-2.5 rounded-full", accent.dot)} />
          <h3 className="text-base font-semibold">{row.location}</h3>
        </div>
        <span
          className={cn(
            "rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums",
            accent.tag,
          )}
        >
          {nl(row.productsToFill)} van {nl(row.products)} producten met
          vuladvies
        </span>
      </div>
      <LocationFigures row={row} stockLabel={stockLabel} />
      <div className="space-y-1 border-t pt-2.5 text-xs text-muted-foreground">
        {stockLoadedAt && (
          <p>
            Voorraad opgehaald{" "}
            <span className="font-medium text-foreground">
              {formatIntakeMoment(stockLoadedAt)}
            </span>
            {stock
              ? ` · ${nl(stock.rows)} voorraadregels${stock.newestRowAt ? `, nieuwste toegevoegd ${formatIntakeMoment(stock.newestRowAt)}` : ""}`
              : " · geen voorraadregels voor deze vestiging"}
          </p>
        )}
        <p>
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
      </div>
      {missed > 0 && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            Afname loopt {missed} {missed === 1 ? "werkdag" : "werkdagen"}{" "}
            achter — de verwachte uitgifte kan te laag uitvallen.
          </span>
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
  stockLabel = "Voorraad nu",
}: {
  row: LocationSummary;
  stockLabel?: string;
}) {
  const accent = locationAccent(row.location);
  return (
    <div className={cn("rounded-lg border p-3.5 space-y-2.5", accent.banner)}>
      <div className="flex items-center gap-2">
        <span className={cn("h-2.5 w-2.5 rounded-full", accent.dot)} />
        <h4 className="text-base font-semibold">{row.location}</h4>
      </div>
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
        className="flex mt-1 rounded-md border bg-background p-1 gap-1 shadow-xs"
      >
        {options.map((option, i) => {
          const active = value === option;
          return (
            <Button
              key={option}
              variant={active ? "default" : "ghost"}
              aria-pressed={active}
              size="sm"
              className={cn(
                "flex-1 min-h-8 font-medium",
                active
                  ? "bg-sol-blue text-white shadow-sm hover:bg-[#003B6D] dark:bg-sol-sky dark:text-slate-950"
                  : "text-muted-foreground hover:text-foreground",
              )}
              onClick={() => onChange(option)}
            >
              {labels?.[i] ??
                (label === "Type" && option === "Alle" ? "Alle types" : option)}
            </Button>
          );
        })}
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
  // Relatieve werklastbalk t.o.v. drukste dag in de horizon (bundel telt als ~12 cil. equivalent voor visuele schaal)
  const dayWeight = (day: FillPlanDay) => {
    const t = summarizeByUnit(day.items, (i) => i.suggestedFill);
    return t.cylinders + t.bundles * 12;
  };
  const maxWeight = Math.max(1, ...days.map(dayWeight));

  const dayButton = (day: FillPlanDay) => {
    const isSelected = day.date === selected;
    const hasWork = day.items.length > 0;
    const totals = summarizeByUnit(day.items, (i) => i.suggestedFill);
    const work = summarizeFillWork(day.items, (i) => i.suggestedFill);
    const pct = hasWork ? Math.max(10, Math.round((dayWeight(day) / maxWeight) * 100)) : 0;

    return (
      <button
        type="button"
        key={day.date}
        aria-pressed={isSelected}
        onClick={() => onSelect(day.date)}
        className={cn(
          "relative min-w-36 md:min-w-0 shrink-0 overflow-hidden rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring",
          isSelected
            ? "border-2 border-sol-blue bg-sol-blue/[0.09] shadow-sm dark:border-sol-sky dark:bg-sol-sky/15"
            : hasWork
              ? "border-border bg-card shadow-xs hover:border-sol-blue/50 hover:bg-sol-blue/[0.03]"
              : "border-dashed border-border/70 bg-muted/25 text-muted-foreground hover:bg-muted/40",
        )}
      >
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={cn(
              "block capitalize text-sm font-semibold",
              isSelected
                ? "text-sol-blue dark:text-sol-sky"
                : "text-foreground",
            )}
          >
            {day.dayLabel}
          </span>
          {isSelected && (
            <span className="h-2 w-2 rounded-full bg-sol-blue dark:bg-sol-sky" />
          )}
        </div>
        <span
          className={cn(
            "block mt-1 text-xs font-medium",
            hasWork
              ? "text-sol-blue dark:text-sol-sky"
              : "text-muted-foreground",
          )}
        >
          {hasWork ? (
            <UnitText totals={totals} compact />
          ) : (
            "Niets te vullen"
          )}
        </span>
        {work.racks > 0 && (
          <span className="mt-0.5 block text-[11px] text-muted-foreground tabular-nums">
            incl. {nl(work.racks)} {rackWord(work.racks)} ({nl(work.rackCylinders)} cil.)
          </span>
        )}
        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-muted">
          {pct > 0 && (
            <div
              className={cn(
                "h-full rounded-full",
                isSelected ? "bg-sol-blue dark:bg-sol-sky" : "bg-sol-sky dark:bg-sol-sky/80",
              )}
              style={{ width: `${pct}%` }}
            />
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="space-y-2.5 rounded-lg border bg-slate-100/60 p-3 dark:bg-muted/20">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Kies een planningsdag
        </span>
        <span className="text-xs text-muted-foreground">
          Balk toont relatieve drukte per dag
        </span>
      </div>
      <div className="md:hidden flex justify-between gap-2">
        <Button
          variant="outline"
          size="sm"
          className="bg-background"
          disabled={index <= 0}
          onClick={() => onSelect(days[index - 1].date)}
        >
          <ChevronLeft className="h-4 w-4 mr-1" />
          Vorige dag
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="bg-background"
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
        className="hidden md:block space-y-3"
        role="group"
        aria-label="Kies planningsdag"
      >
        {Array.from({ length: Math.ceil(days.length / 5) }, (_, i) => {
          const slice = days.slice(i * 5, i * 5 + 5);
          const weekTotals = summarizeByUnit(
            slice.flatMap((d) => d.items),
            (it) => it.suggestedFill,
          );
          return (
            <div key={i} className="space-y-1.5">
              {days.length > 5 && (
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-foreground">
                    Week {i + 1}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {dayRangeLabel(slice)}
                    </span>
                  </span>
                  <span className="font-medium text-muted-foreground tabular-nums">
                    Weeksubtotaal: <UnitText totals={weekTotals} compact />
                  </span>
                </div>
              )}
              <div className="grid grid-cols-5 gap-2.5">
                {slice.map(dayButton)}
              </div>
            </div>
          );
        })}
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
    location?: string;
    capacityPerUnit?: number;
    displayCapacityLiters: number;
    isBundle: boolean;
    packSize: number;
    tilburgTransport?: number;
    totalTilburgTransport?: number;
    minStock?: number;
    leadTimeDays?: number;
    substitutedUnits?: number;
    substitutedFrom?: StockSubstitutionSource[];
  };
}) {
  const italyConfig = useContext(ItalyConfigContext);
  const leadTimeConfig = useContext(LeadTimeConfigContext);
  const rackSize = fillRackSize(item);
  const cleanName = cleanFillProductName(item.product);
  const badgeText = formatPackageBadge(item);
  const is300 = /300\s*bar/i.test(`${item.product} ${item.packageType}`);
  const isItaly = isItalyOrderedProduct(item.product, italyConfig);
  const gasColor = getGasColor(cleanName, "#004B86");
  const dayTilburg = item.tilburgTransport ?? 0;
  const periodTilburg = item.totalTilburgTransport ?? 0;
  const customLead =
    item.location !== undefined &&
    hasCustomLeadTime(
      {
        location: item.location,
        product: item.product,
        packageType: item.packageType,
        capacityPerUnit: item.capacityPerUnit,
        displayCapacityLiters: item.displayCapacityLiters,
        isBundle: item.isBundle,
      },
      leadTimeConfig,
    );
  const effectiveLeadDays =
    item.leadTimeDays ?? (customLead ? 0 : undefined);
  const showLeadBadge = (effectiveLeadDays ?? 0) > 1 || customLead;
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
          style={{ backgroundColor: gasColor }}
          aria-hidden="true"
        />
        <span className="font-semibold text-foreground break-words">
          {cleanName}
        </span>
      </div>
      <div className="mt-1 pl-4 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        <span
          className={cn(
            "inline-flex items-center rounded px-1.5 py-0.5 font-medium",
            is300
              ? "border border-amber-500/35 bg-amber-500/15 text-amber-900 dark:text-amber-200"
              : "border border-slate-200 bg-slate-100 text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground",
          )}
        >
          {badgeText}
        </span>
        {rackSize !== null && (
          <span className="inline-flex items-center rounded bg-sol-blue/12 px-1.5 py-0.5 font-semibold text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky">
            Vulrek ×{rackSize}
          </span>
        )}
        {(item.minStock ?? 0) > 0 && (
          <span className="inline-flex items-center rounded border border-sol-teal/35 bg-sol-teal/10 px-1.5 py-0.5 font-semibold text-[#176874] dark:text-[#7dd3fc]">
            Min: {nl(item.minStock!)}
          </span>
        )}
        {showLeadBadge && effectiveLeadDays !== undefined && (
          <span className="inline-flex items-center gap-1 rounded border border-sol-coral/35 bg-sol-coral/10 px-1.5 py-0.5 font-semibold text-[#b5411f] dark:text-[#fdba74]">
            <Clock className="h-3 w-3" />
            {effectiveLeadDays === 0
              ? "Zelfde dag"
              : `${nl(effectiveLeadDays)} wd vooruit`}
          </span>
        )}
        {isItaly && (
          <span className="inline-flex items-center gap-1 rounded border border-indigo-500/35 bg-indigo-500/10 px-1.5 py-0.5 font-semibold text-indigo-800 dark:border-indigo-400/35 dark:bg-indigo-400/15 dark:text-indigo-200">
            <Globe className="h-3 w-3" />
            Extern besteld
          </span>
        )}
        {dayTilburg > 0 ? (
          <span className="inline-flex items-center rounded border border-sol-blue/30 bg-sol-blue/10 px-1.5 py-0.5 font-semibold text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky">
            Rit Tilburg: {nl(dayTilburg)}
          </span>
        ) : periodTilburg > 0 ? (
          <span className="inline-flex items-center rounded border border-sol-blue/30 bg-sol-blue/10 px-1.5 py-0.5 font-semibold text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky">
            Rit Tilburg (wo/vr): {nl(periodTilburg)}
          </span>
        ) : null}
        {item.isBundle && item.packSize > 1 && (
          <span>{item.packSize} cil. per bundel</span>
        )}
        {(item.substitutedUnits ?? 0) > 0 &&
          (item.substitutedFrom?.length ?? 0) > 0 && (
            <span className="inline-flex items-center rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 font-semibold text-emerald-800 dark:text-emerald-200">
              Alternatief:{" "}
              {item.substitutedFrom!
                .map(
                  (src) =>
                    `${nl(src.usedQuantity)}× ${cleanFillProductName(src.product)} (vrd ${nl(src.currentStock)}, ${nl(src.freeStock)} beschikbaar)`,
                )
                .join(" + ")}
            </span>
          )}
      </div>
    </div>
  );
}
const REASON_TONE_STYLES = {
  neutral:
    "border-slate-200 bg-slate-100/80 text-slate-700 dark:border-border dark:bg-muted dark:text-muted-foreground",
  amber:
    "border-amber-500/35 bg-amber-500/12 text-amber-900 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200",
  blue:
    "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky",
} as const;

function DayTable({
  items,
  details,
  dayDate,
  print = false,
  grouped = false,
}: {
  items: FillPlanDayProductItem[];
  details: boolean;
  dayDate?: string;
  print?: boolean;
  grouped?: boolean;
}) {
  const showLocation =
    !grouped && (print || new Set(items.map((i) => i.location)).size > 1);
  const colCount = 5 + (showLocation ? 1 : 0) + (details ? 3 : 0);
  const workGroups = groupFillItemsByWork(items, (i) => i.suggestedFill);

  return (
    <div className={cn("rounded-lg border shadow-xs", !print && "overflow-x-auto")}>
      <Table>
        <TableHeader className="bg-slate-100/90 dark:bg-muted/60">
          <TableRow>
            <TableHead className="font-semibold text-foreground">
              Product en verpakking
            </TableHead>
            {showLocation && (
              <TableHead className="font-semibold text-foreground">
                Locatie
              </TableHead>
            )}
            <TableHead className="text-right font-semibold text-foreground">
              Capaciteit
            </TableHead>
            <TableHead className="text-right font-semibold text-foreground">
              Voorraad nu
            </TableHead>
            {!details && (
              <TableHead className="text-right font-semibold text-foreground">
                Reden
              </TableHead>
            )}
            {details && (
              <>
                <TableHead className="text-right font-semibold text-foreground">
                  Verwachte beginvoorraad
                </TableHead>
                <TableHead
                  className="text-right font-semibold text-foreground"
                  title="Prognose op basis van eerdere leveringen — geen vaste orders"
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    Verwachte uitgifte
                    <Info
                      className="h-3.5 w-3.5 text-muted-foreground"
                      aria-hidden="true"
                    />
                  </span>
                </TableHead>
                <TableHead className="text-right font-semibold text-foreground">
                  Bufferdoel
                </TableHead>
                <TableHead className="text-right font-semibold text-foreground">
                  Tekort
                </TableHead>
              </>
            )}
            <TableHead className="text-right font-semibold text-sol-blue bg-sol-blue/[0.06] dark:text-sol-sky">
              Te vullen
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {workGroups.map((group) => (
            <FragmentGroup
              key={group.key}
              group={group}
              colCount={colCount}
              showHeader={workGroups.length > 1 || group.key === "racks"}
              showLocation={showLocation}
              grouped={grouped}
              details={details}
              dayDate={dayDate}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function FragmentGroup({
  group,
  colCount,
  showHeader,
  showLocation,
  grouped,
  details,
  dayDate,
}: {
  group: ReturnType<typeof groupFillItemsByWork<FillPlanDayProductItem>>[number];
  colCount: number;
  showHeader: boolean;
  showLocation: boolean;
  grouped: boolean;
  details: boolean;
  dayDate?: string;
}) {
  const style = WORK_GROUP_STYLES[group.key];
  return (
    <>
      {showHeader && (
        <TableRow className="hover:bg-transparent">
          <TableCell colSpan={colCount} className={cn("py-2 px-3", style.headerBar)}>
            <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide">
              <span>{group.title}</span>
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11px] font-semibold normal-case tabular-nums",
                  style.badge,
                )}
              >
                {group.subtotalLabel}
              </span>
            </div>
          </TableCell>
        </TableRow>
      )}
      {group.items.map((item, idx) => {
        const racks = fillRackCount(item, item.suggestedFill);
        const shortage = shortageAfterDemand(item);
        const reason = formatFillReason(item, dayDate);
        const outflowTotal = totalExpectedOutflow(item);
        const outflowNote = formatOutflowBreakdown(item, dayDate);
        const calcTooltip = formatFillCalculationTooltip(item, dayDate);
        return (
          <TableRow
            key={keyFor(item)}
            className={cn(
              idx % 2 === 1 && "bg-slate-50/75 dark:bg-muted/20",
              "hover:bg-sol-blue/[0.04]",
            )}
          >
            <TableCell className="min-w-56">
              <ProductName item={item} />
              {!showLocation && !grouped && (
                <span className="pl-4 text-xs text-muted-foreground">
                  {item.location}
                </span>
              )}
            </TableCell>
            {showLocation && <TableCell>{item.location}</TableCell>}
            <TableCell className="text-right whitespace-nowrap tabular-nums">
              {formatLiters(item.displayCapacityLiters)}
            </TableCell>
            <TableCell
              className={cn(
                "text-right tabular-nums font-medium",
                item.currentStock <= 0
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-foreground",
              )}
            >
              {nl(item.currentStock)}
              {item.tilburgStartStock !== undefined && (
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  Tilburg: {nl(item.tilburgStartStock)}
                </span>
              )}
              {(item.inProductionBefore ?? 0) > 0 && !details && (
                <span className="mt-0.5 block text-[11px] font-normal text-sol-blue dark:text-sol-sky">
                  + {nl(item.inProductionBefore!)} in prod.
                </span>
              )}
            </TableCell>
            {!details && (
              <TableCell className="text-right whitespace-nowrap">
                <span
                  title={calcTooltip}
                  className={cn(
                    "inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium",
                    REASON_TONE_STYLES[reason.tone],
                  )}
                >
                  {reason.label}
                </span>
              </TableCell>
            )}
            {details && (
              <>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {nl(item.projectedStockBefore)}
                  {(item.inProductionBefore ?? 0) > 0 && (
                    <span className="mt-0.5 block text-xs text-sol-blue dark:text-sol-sky">
                      + {nl(item.inProductionBefore!)} in prod.
                    </span>
                  )}
                  {(item.substitutedUnits ?? 0) > 0 && (
                    <span className="mt-0.5 block text-xs text-emerald-700 dark:text-emerald-300">
                      incl. {nl(item.substitutedUnits!)} alternatief
                    </span>
                  )}
                </TableCell>
                <TableCell
                  className="text-right tabular-nums font-medium"
                  title="Prognose op basis van eerdere leveringen — geen vaste orders"
                >
                  {nl(outflowTotal)}
                  {outflowNote && (
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                      {outflowNote}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {nl(item.safetyTarget)}
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">
                  {nl(shortage)}
                </TableCell>
              </>
            )}
            <TableCell
              className="text-right whitespace-nowrap bg-sol-blue/[0.035] font-semibold"
              title={calcTooltip}
            >
              {racks > 0 ? (
                <>
                  <span className={style.pill}>
                    {nl(racks)} {rackWord(racks)}
                  </span>
                  <span className="mt-0.5 block font-normal text-xs text-muted-foreground tabular-nums">
                    {nl(item.suggestedFill)} cil.
                    {!details && shortage > 0 && shortage < item.suggestedFill
                      ? ` · tekort ${nl(shortage)}`
                      : ""}
                  </span>
                </>
              ) : (
                <>
                  <span className={style.pill}>
                    {nl(item.suggestedFill)}{" "}
                    {containerUnitWord(item, item.suggestedFill)}
                  </span>
                </>
              )}
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}
function DayList({
  items,
  details,
  dayDate,
  grouped = false,
}: {
  items: FillPlanDayProductItem[];
  details: boolean;
  dayDate?: string;
  grouped?: boolean;
}) {
  const workGroups = groupFillItemsByWork(items, (i) => i.suggestedFill);
  return (
    <>
      <div className="hidden lg:block">
        <DayTable
          items={items}
          details={details}
          dayDate={dayDate}
          grouped={grouped}
        />
      </div>
      <div className="lg:hidden space-y-4">
        {workGroups.map((group) => {
          const style = WORK_GROUP_STYLES[group.key];
          return (
            <div key={group.key} className="space-y-2.5">
              <div
                className={cn(
                  "flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs font-bold uppercase tracking-wide",
                  style.headerBar,
                )}
              >
                <span>{group.title}</span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] normal-case tabular-nums",
                    style.badge,
                  )}
                >
                  {group.subtotalLabel}
                </span>
              </div>
              {group.items.map((item) => {
                const racks = fillRackCount(item, item.suggestedFill);
                const reason = formatFillReason(item, dayDate);
                const outflowTotal = totalExpectedOutflow(item);
                const outflowNote = formatOutflowBreakdown(item, dayDate);
                return (
                  <div
                    key={keyFor(item)}
                    className="rounded-lg border bg-card p-4 shadow-xs space-y-3"
                  >
                    <ProductName item={item} />
                    <div className="flex justify-between gap-3 text-sm">
                      <span className="text-muted-foreground">
                        {item.location} ·{" "}
                        {formatLiters(item.displayCapacityLiters)}
                      </span>
                      <span className="font-semibold text-primary text-right">
                        {racks > 0
                          ? `${nl(racks)} ${rackWord(racks)} (${nl(item.suggestedFill)} cil.)`
                          : `${nl(item.suggestedFill)} ${containerUnitWord(item, item.suggestedFill)} te vullen`}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-3 bg-muted/30 rounded p-3 text-sm">
                      <div>
                        <span className="text-muted-foreground">
                          Voorraad nu
                        </span>
                        <strong
                          className={cn(
                            "block",
                            item.currentStock <= 0 &&
                              "text-amber-700 dark:text-amber-300",
                          )}
                        >
                          {nl(item.currentStock)}
                        </strong>
                        {item.tilburgStartStock !== undefined && (
                          <span className="block text-[11px] text-muted-foreground">
                            Tilburg: {nl(item.tilburgStartStock)}
                          </span>
                        )}
                        {(item.inProductionBefore ?? 0) > 0 && (
                          <span className="block text-xs font-medium text-sol-blue dark:text-sol-sky">
                            + {nl(item.inProductionBefore!)} in productie
                          </span>
                        )}
                      </div>
                      {details ? (
                        <div>
                          <span className="text-muted-foreground">
                            Verwachte uitgifte
                          </span>
                          <strong className="block tabular-nums">
                            {nl(outflowTotal)}
                          </strong>
                          {outflowNote && (
                            <span className="block text-xs text-muted-foreground">
                              {outflowNote}
                            </span>
                          )}
                        </div>
                      ) : (
                        <div>
                          <span className="text-muted-foreground">Reden</span>
                          <span
                            className={cn(
                              "mt-1 inline-flex items-center rounded border px-2 py-0.5 text-xs font-medium",
                              REASON_TONE_STYLES[reason.tone],
                            )}
                          >
                            {reason.label}
                          </span>
                        </div>
                      )}
                    </div>
                    <details open={details || undefined}>
                      <summary className="cursor-pointer text-sm font-medium py-1">
                        Onderbouwing & prognose
                      </summary>
                      <div className="text-sm mt-2 space-y-1 text-muted-foreground">
                        {!details && (
                          <p>
                            Verwachte uitgifte (prognose):{" "}
                            <span className="font-medium text-foreground tabular-nums">
                              {nl(outflowTotal)}
                            </span>
                            {outflowNote ? ` (${outflowNote})` : ""}
                          </p>
                        )}
                        <p>
                          Berekende dagvoorraad: {nl(item.projectedStockBefore)}{" "}
                          · Bufferdoel: {nl(item.safetyTarget)} · Tekort:{" "}
                          {nl(shortageAfterDemand(item))}{" "}
                          {containerUnitWord(item, shortageAfterDemand(item))}
                        </p>
                      </div>
                    </details>
                  </div>
                );
              })}
            </div>
          );
        })}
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
        <p className="text-xs font-medium text-foreground">
          Voorraad nu: {nl(item.startStock)}{" "}
          {containerUnitWord(item, item.startStock)}
          {item.tilburgStartStock !== undefined
            ? ` · Tilburg: ${nl(item.tilburgStartStock)}`
            : ""}
        </p>
        {item.perDay.map((day) => {
          const outflowTotal = totalExpectedOutflow(day);
          const outflowNote = formatOutflowBreakdown(day, day.date);
          return (
            <div key={day.date} className="border-t pt-2 text-sm">
              <p className="font-medium capitalize">
                {days.find((d) => d.date === day.date)?.dayLabel ?? day.date} ·{" "}
                {nl(day.suggestedFill)}{" "}
                {unitWord(item.isBundle, day.suggestedFill)} te vullen
              </p>
              <p className="text-muted-foreground">
                Startvoorraad {nl(day.projectedStockBefore)}
                {(day.inProductionBefore ?? 0) > 0
                  ? ` (+${nl(day.inProductionBefore!)} in prod.)`
                  : ""}{" "}
                · Verwachte uitgifte {nl(outflowTotal)}
                {outflowNote ? ` (${outflowNote})` : ""} · Buffer{" "}
                {nl(day.safetyTarget)} · Eindvoorraad {nl(day.endStock)}
              </p>
            </div>
          );
        })}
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
      <div className="hidden lg:block rounded-lg border shadow-xs overflow-x-auto">
        <Table>
          <TableHeader className="bg-slate-100/90 dark:bg-muted/60">
            <TableRow>
              <TableHead className="sticky left-0 bg-slate-100 dark:bg-muted z-10 font-semibold text-foreground">
                Product en verpakking
              </TableHead>
              {showLocation && (
                <TableHead className="font-semibold text-foreground">
                  Locatie
                </TableHead>
              )}
              <TableHead className="text-right font-semibold text-foreground">
                Capaciteit
              </TableHead>
              <TableHead className="text-right font-semibold text-foreground">
                Voorraad nu
              </TableHead>
              {days.map((day) => (
                <TableHead
                  key={day.date}
                  className="text-right min-w-24 capitalize font-semibold text-foreground"
                >
                  {day.dayLabel}
                </TableHead>
              ))}
              <TableHead className="text-right min-w-28 font-semibold text-sol-blue bg-sol-blue/[0.06] dark:text-sol-sky">
                Totaal te vullen
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => (
              <TableRow
                key={keyFor(item)}
                className={cn(
                  idx % 2 === 1 && "bg-slate-50/75 dark:bg-muted/20",
                  "hover:bg-sol-blue/[0.04]",
                )}
              >
                <TableCell
                  className={cn(
                    "sticky left-0 z-10 min-w-64 max-w-80 border-r",
                    idx % 2 === 1
                      ? "bg-slate-50 dark:bg-card"
                      : "bg-card",
                  )}
                >
                  <ProductName item={item} />
                  {!showLocation && !grouped && (
                    <span className="pl-4 text-xs text-muted-foreground">
                      {item.location}
                    </span>
                  )}
                  <ProductDetails item={item} days={days} />
                </TableCell>
                {showLocation && <TableCell>{item.location}</TableCell>}
                <TableCell className="text-right whitespace-nowrap tabular-nums">
                  {formatLiters(item.displayCapacityLiters)}
                </TableCell>
                <TableCell
                  className={cn(
                    "text-right tabular-nums font-medium",
                    item.startStock <= 0
                      ? "text-amber-700 dark:text-amber-300"
                      : "text-foreground",
                  )}
                >
                  {nl(item.startStock)}
                  {item.tilburgStartStock !== undefined && (
                    <span className="block text-[11px] font-normal text-muted-foreground">
                      Tilburg: {nl(item.tilburgStartStock)}
                    </span>
                  )}
                </TableCell>
                {item.perDay.map((day) => {
                  const dayRacks = fillRackCount(item, day.suggestedFill);
                  return (
                    <TableCell
                      key={day.date}
                      className={cn(
                        "text-right whitespace-nowrap tabular-nums",
                        day.suggestedFill > 0 && "bg-sol-blue/[0.045]",
                      )}
                    >
                      <span
                        className={
                          day.suggestedFill
                            ? "inline-block rounded bg-sol-blue/12 px-1.5 py-0.5 text-xs font-bold text-sol-blue dark:bg-sol-sky/20 dark:text-sol-sky"
                            : "text-muted-foreground"
                        }
                      >
                        {dayRacks > 0
                          ? `${nl(dayRacks)} ${rackWord(dayRacks)} (${nl(day.suggestedFill)})`
                          : day.suggestedFill
                            ? nl(day.suggestedFill)
                            : "—"}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        uitgifte ~{nl(day.expectedDemand)}
                      </span>
                      {(day.tilburgTransport ?? 0) > 0 && (
                        <span className="block text-[11px] font-medium text-sol-blue dark:text-sol-sky">
                          incl. {nl(day.tilburgTransport!)} Tilburg
                        </span>
                      )}
                    </TableCell>
                  );
                })}
                <TableCell className="text-right font-semibold bg-sol-blue/[0.04]">
                  {item.totalSuggestedFill ? (
                    (() => {
                      const totalRacks = fillRackCount(
                        item,
                        item.totalSuggestedFill,
                      );
                      return totalRacks > 0 ? (
                        <>
                          {nl(totalRacks)} {rackWord(totalRacks)}
                          <span className="block text-xs font-normal text-muted-foreground">
                            {nl(item.totalSuggestedFill)} cilinders
                          </span>
                        </>
                      ) : (
                        <>
                          {nl(item.totalSuggestedFill)}
                          <span className="block text-xs font-normal text-muted-foreground">
                            {containerUnitWord(item, item.totalSuggestedFill)}
                          </span>
                        </>
                      );
                    })()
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
              Voorraad nu {nl(item.startStock)}
              {item.tilburgStartStock !== undefined
                ? ` · Tilburg: ${nl(item.tilburgStartStock)}`
                : ""}
            </p>
            <p className="font-semibold text-primary">
              {nl(item.totalSuggestedFill)}{" "}
              {unitWord(item.isBundle, item.totalSuggestedFill)} te vullen in de
              periode
            </p>
            <p className="text-sm">
              Verwachte uitgifte (prognose): {nl(item.totalExpectedDemand)}{" "}
              {unitWord(item.isBundle, item.totalExpectedDemand)}
              {(item.totalTilburgTransport ?? 0) > 0
                ? ` (waarvan ${nl(item.totalTilburgTransport!)} rit Tilburg)`
                : ""}
            </p>
            <ProductDetails item={item} days={days} />
          </div>
        ))}
      </div>
    </>
  );
}
