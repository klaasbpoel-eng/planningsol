import {
  createContext,
  lazy,
  Suspense,
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
  CheckCircle2,
  ChevronDown,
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
  X,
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
import { ExternalOrderListView } from "@/components/production/ExternalOrderListView";
import { InterchangeableDialog } from "@/components/production/InterchangeableDialog";
import { ItalyProductsDialog } from "@/components/production/ItalyProductsDialog";
import { LeadTimeDialog } from "@/components/production/LeadTimeDialog";
import { MinStockDialog, type MinStockSelectableItem } from "@/components/production/MinStockDialog";
import { SubstitutionsBanner } from "@/components/production/SubstitutionsBanner";
const SurplusRackAdvisorDialog = lazy(() =>
  import("@/components/production/SurplusRackAdvisorDialog").then((m) => ({
    default: m.SurplusRackAdvisorDialog,
  }))
);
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
  detectFillPlanPressure,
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
    dot: string;
    badge: string;
    pill: string;
  }
> = {
  racks: {
    headerBar:
      "border-y border-sol-blue/15 bg-sol-blue/[0.06] text-sol-blue dark:border-sol-sky/20 dark:bg-sol-sky/12 dark:text-sol-sky",
    dot: "bg-sol-blue dark:bg-sol-sky",
    badge:
      "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950",
    pill:
      "inline-flex items-center gap-1 rounded-md bg-sol-blue px-2.5 py-1 text-xs font-semibold text-white tabular-nums shadow-xs dark:bg-sol-sky dark:text-slate-950",
  },
  loose: {
    headerBar:
      "border-y border-sol-teal/20 bg-sol-teal/[0.07] text-teal-900 dark:border-sol-teal/25 dark:bg-sol-teal/14 dark:text-teal-200",
    dot: "bg-sol-teal",
    badge:
      "bg-sol-teal/15 text-teal-900 dark:bg-sol-teal/25 dark:text-teal-200",
    pill:
      "inline-flex items-center rounded-md border border-sol-teal/25 bg-sol-teal/12 px-2.5 py-1 text-xs font-semibold text-teal-900 tabular-nums dark:border-sol-teal/35 dark:bg-sol-teal/20 dark:text-teal-200",
  },
  bundles: {
    headerBar:
      "border-y border-sol-coral/20 bg-sol-coral/[0.07] text-orange-900 dark:border-sol-coral/25 dark:bg-sol-coral/14 dark:text-orange-200",
    dot: "bg-sol-coral",
    badge:
      "bg-sol-coral/15 text-orange-900 dark:bg-sol-coral/25 dark:text-orange-200",
    pill:
      "inline-flex items-center rounded-md border border-sol-coral/25 bg-sol-coral/12 px-2.5 py-1 text-xs font-semibold text-orange-900 tabular-nums dark:border-sol-coral/35 dark:bg-sol-coral/20 dark:text-orange-200",
  },
};

function WorkGroupIcon({ groupKey }: { groupKey: FillWorkGroupKey }) {
  if (groupKey === "racks") {
    return <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (groupKey === "bundles") {
    return <Package className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <Cylinder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

const locationAccent = (location: string) =>
  location === "Emmen"
    ? {
        border: "border-sol-coral/30 dark:border-sol-coral/35",
        dot: "bg-sol-coral",
        tag: "bg-sol-coral/12 text-orange-900 dark:bg-sol-coral/20 dark:text-orange-200",
        banner: "border-sol-coral/25 bg-sol-coral/[0.045] dark:border-sol-coral/30 dark:bg-sol-coral/[0.08]",
      }
    : {
        border: "border-sol-blue/25 dark:border-sol-sky/30",
        dot: "bg-sol-blue dark:bg-sol-sky",
        tag: "bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky",
        banner: "border-sol-blue/20 bg-sol-blue/[0.04] dark:border-sol-sky/25 dark:bg-sol-sky/[0.08]",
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
function EmptyList({
  text,
  hint,
  icon = "check",
  onClear,
  actionLabel,
  onAction,
}: {
  text: string;
  hint?: string;
  icon?: "check" | "search";
  onClear?: () => void;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/80 bg-muted/15 py-10 px-4 text-center">
      <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-muted/70 text-muted-foreground">
        {icon === "search" ? (
          <Search className="h-5 w-5" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        )}
      </div>
      <p className="font-medium text-foreground">{text}</p>
      {hint && (
        <p className="mt-1 max-w-md text-sm text-muted-foreground">{hint}</p>
      )}
      <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
        {onClear && (
          <Button
            variant="outline"
            className="min-h-10 sm:min-h-9 touch-manipulation"
            onClick={onClear}
          >
            Filters wissen
          </Button>
        )}
        {actionLabel && onAction && (
          <Button
            variant="outline"
            className="min-h-10 sm:min-h-9 touch-manipulation"
            onClick={onAction}
          >
            {actionLabel}
          </Button>
        )}
      </div>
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
  const deferredQ = useDeferredValue(q);
  const [scope, setScope] = useState<ExportScope>("day");
  const [italyDialogOpen, setItalyDialogOpen] = useState(false);
  const [minStockDialogOpen, setMinStockDialogOpen] = useState(false);
  const [minStockInitialSearch, setMinStockInitialSearch] = useState("");
  const [leadTimeDialogOpen, setLeadTimeDialogOpen] = useState(false);
  const [surplusDialogOpen, setSurplusDialogOpen] = useState(false);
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
  const isOrderListView = view === "bestellijst";
  const effectiveItalyFilter: ItalyFilterMode =
    view === "perDag" ? "exclude" : italyFilter;
  const filtered = useMemo(
    () =>
      filterFillPlan(
        computed.fillPlan,
        computed.fillPlanByDay,
        {
          location: loc,
          search: deferredQ,
          packageFilter,
          italyFilter: effectiveItalyFilter,
          italyConfig,
        },
        computed.zeroStockWarnings ?? [],
        computed.substitutions ?? [],
      ),
    [computed, loc, deferredQ, packageFilter, effectiveItalyFilter, italyConfig],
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
        if (effectiveItalyFilter === "exclude" && isItalyOrderedProduct(input.product, italyConfig)) {
          return false;
        }
        if (effectiveItalyFilter === "only" && !isItalyOrderedProduct(input.product, italyConfig)) {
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
  }, [data?.fillPlanInputs, filtered.fillPlan, q, onlyFill, loc, packageFilter, effectiveItalyFilter, italyConfig]);
  const activeDay = days.find((d) => d.date === selectedDay);
  const isFirstPlanningDay = days.length > 0 && activeDay?.date === days[0].date;
  const nextBusyDay = useMemo(() => {
    if (!days.length) return undefined;
    const currentIdx = days.findIndex((d) => d.date === selectedDay);
    const after = days.slice(Math.max(0, currentIdx + 1)).find((d) => d.items.length > 0);
    return after ?? days.find((d) => d.date !== selectedDay && d.items.length > 0);
  }, [days, selectedDay]);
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
      if (effectiveItalyFilter === "exclude") return !isItalyOrderedProduct(item.product, italyConfig);
      if (effectiveItalyFilter === "only") return isItalyOrderedProduct(item.product, italyConfig);
      return true;
    });
  }, [computed.fillPlan, q, packageFilter, effectiveItalyFilter, italyConfig]);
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
    "Externe bestellingen": italyFilterLabel[effectiveItalyFilter],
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
  const doExport = async () => {
    const [{ buildFillWorkbook }, XLSX] = await Promise.all([
      import("@/lib/fillPlanExport"),
      import("xlsx"),
    ]);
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
      <div
        className="space-y-4"
        aria-busy="true"
        aria-label="Vulplanning laden"
      >
        <Card className="border-border/80">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-7 w-52" />
                <Skeleton className="h-4 w-80 max-w-full" />
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-10 w-36" />
                <Skeleton className="h-10 w-24" />
              </div>
            </div>
            <Skeleton className="h-9 w-full rounded-lg" />
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          </CardContent>
        </Card>
        <div className="grid sm:grid-cols-3 gap-3">
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-24 w-full rounded-lg" />
          ))}
        </div>
        <Card className="border-border/80">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <Skeleton className="h-6 w-60" />
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-md" />
            ))}
          </CardContent>
        </Card>
      </div>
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
  const periodStockTotals: UnitTotals = periodLocations.reduce(
    (acc, r) => ({
      cylinders: acc.cylinders + r.stock.cylinders,
      bundles: acc.bundles + r.stock.bundles,
      bundleCylinders: acc.bundleCylinders + r.stock.bundleCylinders,
    }),
    { cylinders: 0, bundles: 0, bundleCylinders: 0 },
  );
  const periodTilburgTotals: UnitTotals = periodLocations.reduce(
    (acc, r) => ({
      cylinders: acc.cylinders + r.tilburgTransport.cylinders,
      bundles: acc.bundles + r.tilburgTransport.bundles,
      bundleCylinders: acc.bundleCylinders + r.tilburgTransport.bundleCylinders,
    }),
    { cylinders: 0, bundles: 0, bundleCylinders: 0 },
  );
  const singleLocationRow =
    periodLocations.length === 1 ? periodLocations[0] : null;
  const singleLocationIntake = singleLocationRow
    ? intakeOf(singleLocationRow.location)
    : undefined;
  const singleLocationStock = singleLocationRow
    ? stockOf(singleLocationRow.location)
    : undefined;
  const singleLocationMissed = singleLocationIntake?.lastDeliveryDate
    ? missedWorkdays(singleLocationIntake.lastDeliveryDate, new Date())
    : 0;

  const liveStatusText =
    view === "bestellijst"
      ? "Bestellijst externe producten weergegeven"
      : view === "perDag"
        ? activeDay
          ? activeDay.items.length > 0
            ? `${fullDay(activeDay.date)}: ${nl(activeDay.items.length)} ${activeDay.items.length === 1 ? "product" : "producten"} met vuladvies`
            : `${fullDay(activeDay.date)}: geen vuladvies nodig`
          : "Geen planningsdag geselecteerd"
        : `${nl(products.length)} ${products.length === 1 ? "product" : "producten"} weergegeven over ${horizonDays} werkdagen`;

  return (
    <ItalyConfigContext.Provider value={italyConfig}>
    <LeadTimeConfigContext.Provider value={leadTimeConfig}>
    <div className="fill-planning min-w-0 space-y-4">
      <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveStatusText}
      </span>
      {/* 1. Compacte kop- & filterbalk (dagkiezer en vullijst direct in beeld) */}
      <Card className="print:hidden overflow-hidden border-border/80 shadow-xs">
        <CardContent className="p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sol-blue/15 bg-sol-blue/[0.07] text-sol-blue dark:border-sol-sky/20 dark:bg-sol-sky/12 dark:text-sol-sky">
                <Factory className="h-4.5 w-4.5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground">
                    Vulplanning
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-sol-blue/20 bg-sol-blue/[0.07] px-2.5 py-0.5 text-xs font-semibold text-sol-blue dark:border-sol-sky/25 dark:bg-sol-sky/15 dark:text-sol-sky">
                    <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                    {period || `${horizonDays} werkdagen`}
                  </span>
                  <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                    <span className="text-border">·</span>
                    {dataUpdatedAt
                      ? `Bijgewerkt ${new Date(dataUpdatedAt).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}`
                      : "Ophaaltijd onbekend"}
                    {loadedIntake
                      ? ` · afname ${formatIntakeMoment(loadedIntake)}`
                      : ""}
                    {isFetching ? " · vernieuwen…" : ""}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSurplusDialogOpen(true)}
                title="Complete lijst van meest urgent naar minst urgent om direct te zien wat je het beste kunt vullen"
                className="min-h-10 sm:min-h-9 h-9 border-sol-blue/30 bg-sol-blue/[0.06] text-sol-blue hover:bg-sol-blue/[0.12] dark:border-sol-sky/35 dark:bg-sol-sky/10 dark:text-sol-sky gap-1.5 text-xs font-semibold touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
              >
                <Cylinder className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vulprioriteit</span>
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isFetching}
                aria-busy={isFetching}
                onClick={() => reload()}
                title={`Afname en voorraad worden elke ${INTAKE_CHECK_MINUTES} min automatisch gecontroleerd`}
                className="min-h-10 sm:min-h-9 h-9 bg-background gap-1.5 text-xs touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
              >
                <RefreshCw
                  className={cn(
                    "h-3.5 w-3.5",
                    isFetching && "animate-spin motion-reduce:animate-none",
                  )}
                  aria-hidden="true"
                />
                <span>Vernieuwen</span>
              </Button>
              {!isOrderListView && (
                <>
                  <Label htmlFor="fill-export-scope" className="sr-only">
                    Exportbereik
                  </Label>
                  <select
                    id="fill-export-scope"
                    aria-label="Exportbereik"
                    className="h-9 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={scope}
                    onChange={(e) => setScope(e.target.value as ExportScope)}
                  >
                    <option value="day">Geselecteerde dag</option>
                    <option value="period">Volledige periode</option>
                  </select>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-10 sm:min-h-9 h-9 gap-1.5 text-xs touch-manipulation"
                    disabled={!scopeDays.length}
                    onClick={doExport}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Excel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-10 sm:min-h-9 h-9 gap-1.5 text-xs touch-manipulation"
                    disabled={!scopeDays.length}
                    onClick={() => window.print()}
                  >
                    <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                    Afdrukken
                  </Button>
                </>
              )}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-2 text-sm"
            >
              <span>
                Vernieuwen is niet gelukt. Je ziet nog de eerder opgehaalde
                gegevens.
              </span>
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

          {/* Overzichtelijke 2-laags filterbalk: dagelijks filteren bovenaan, regels & drempels rustig eronder */}
          <div className="space-y-2.5 rounded-lg border border-border/75 bg-slate-50/90 p-3 dark:bg-muted/25">
            <div
              className={cn(
                "grid grid-cols-2 gap-2.5 items-end",
                isOrderListView
                  ? "lg:grid-cols-[minmax(200px,1.2fr)_auto_auto_auto]"
                  : "lg:grid-cols-[minmax(200px,1.2fr)_auto_auto_auto_auto]",
              )}
            >
              <div className="col-span-2 lg:col-span-1">
                <Label htmlFor="fill-search" className="text-xs font-medium text-muted-foreground">
                  Product of verpakking
                </Label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <Input
                    id="fill-search"
                    placeholder="Zoek product of verpakking…"
                    className={cn("h-9 bg-background pl-9 text-sm", q && "pr-9")}
                    value={q}
                    onChange={(e) => update({ zoek: e.target.value }, true)}
                  />
                  {q && (
                    <button
                      type="button"
                      aria-label="Zoekopdracht wissen"
                      onClick={() => update({ zoek: "" }, true)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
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
              {!isOrderListView && (
                <div>
                  <Label htmlFor="fill-horizon" className="text-xs font-medium text-muted-foreground">
                    Periode
                  </Label>
                  <select
                    id="fill-horizon"
                    className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
              )}
              <Choice
                label="Weergave"
                value={view}
                options={["perDag", "perProduct", "bestellijst"]}
                labels={["Per dag", "Per product", "Bestellijst extern"]}
                onChange={(v) => update({ weergave: v })}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                {view === "perProduct" && (
                  <>
                    <div
                      role="group"
                      aria-label="Externe bestellingen"
                      className="inline-flex rounded-md border bg-background p-0.5 gap-0.5 shadow-xs"
                    >
                      {(
                        [
                          ["exclude", "Eigen vulling"],
                          ["include", "Alles"],
                          ["only", "Extern besteld"],
                        ] as const
                      ).map(([opt, lbl]) => {
                        const active = italyFilter === opt;
                        return (
                          <Button
                            key={opt}
                            type="button"
                            size="sm"
                            variant={active ? "default" : "ghost"}
                            aria-pressed={active}
                            className={cn(
                              "min-h-9 sm:min-h-7 h-7 px-2.5 text-xs font-medium touch-manipulation transition-colors duration-150 motion-reduce:transition-none",
                              active
                                ? "bg-sol-blue text-white shadow-xs hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                            onClick={() =>
                              opt === "only"
                                ? update({ weergave: "bestellijst", italie: null })
                                : update({ italie: opt === "exclude" ? null : opt })
                            }
                          >
                            {lbl}
                          </Button>
                        );
                      })}
                    </div>
                    <span className="hidden sm:inline h-4 w-px bg-border/80" aria-hidden="true" />
                  </>
                )}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-9 sm:min-h-8 h-8 px-2.5 gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-background touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
                  onClick={() => setItalyDialogOpen(true)}
                >
                  <Globe className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                  Extern besteld ({selectedItalyCount})
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-9 sm:min-h-8 h-8 px-2.5 gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-background touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
                  onClick={() => {
                    setMinStockInitialSearch("");
                    setMinStockDialogOpen(true);
                  }}
                >
                  <ShieldAlert className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                  Minimumvoorraad (
                  {minStockConfig.autoOptimal
                    ? `Auto · ${minStockCount}`
                    : minStockCount}
                  )
                </Button>
                {!isOrderListView && (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-9 sm:min-h-8 h-8 px-2.5 gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-background touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
                      onClick={() => {
                        setLeadTimeInitialSearch("");
                        setLeadTimeDialogOpen(true);
                      }}
                    >
                      <Clock className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                      Doorlooptijd ({leadTimeConfig.defaultDays} wd
                      {leadTimeOverrideCount > 0 ? ` · +${leadTimeOverrideCount}` : ""})
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="min-h-9 sm:min-h-8 h-8 px-2.5 gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-background touch-manipulation transition-colors duration-150 motion-reduce:transition-none"
                      onClick={() => setInterchangeableDialogOpen(true)}
                    >
                      <ArrowLeftRight className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" aria-hidden="true" />
                      Uitwisselbaar ({activeInterchangeableGroups.length})
                    </Button>
                  </>
                )}
              </div>
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 px-2.5 text-xs text-muted-foreground hover:text-foreground touch-manipulation"
                  onClick={clearFilters}
                >
                  Filters wissen
                </Button>
              )}
            </div>
          </div>

          {!isOrderListView && (
          <div className="grid gap-2 lg:grid-cols-2 pt-0.5">
            <details className="group min-w-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 truncate">
                  <strong className="font-semibold text-foreground">
                    Planningsinstellingen
                  </strong>{" "}
                  · {bufferLabel} · Doorlooptijd {leadTimeSummaryLabel.toLowerCase()}
                  {method !== "ewma_seasonal"
                    ? ` · ${METHODS[method].label}`
                    : ""}
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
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
            <details className="group min-w-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                <span className="font-semibold text-foreground">
                  Toelichting: hoe lees ik deze cijfers?
                </span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform duration-150 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <div className="rounded-md border p-3.5 mt-2 space-y-2.5 text-sm leading-relaxed text-muted-foreground [&>p]:max-w-prose">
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
                  per actief product wordt uitsluitend op basis van de eigen
                  12-weken afname, vulrekgrootte (16 of 60) en doorlooptijd een
                  slanke minimumvoorraad bepaald — zonder rekening te houden met
                  andere zuiverheden of voorraad in Tilburg/Emmen. Incidentele
                  producten (≤2× in 12 weken) blijven op 0 (op bestelling
                  vullen).
                </p>
                <p>
                  <b className="text-foreground">Uitwisselbare voorraad:</b>{" "}
                  staat standaard uit zodat elke zuiverheid en elk product
                  volledig op zichzelf wordt gepland. Alleen als je handmatig
                  een koppel inschakelt onder <i>Uitwisselbaar</i> wordt vrije
                  overloopvoorraad meegenomen.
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
          )}
        </CardContent>
      </Card>

      {/* 2. Rustige samenvattingsbalk: Werkvloer toont alleen Te vullen + Producten; Onderbouwing toont alle 4 */}
      {!isOrderListView && (
      <>
      <div className="print:hidden overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
        <div
          className={cn(
            "grid divide-y sm:divide-y-0 sm:divide-x divide-border/75",
            details ? "grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-[1.6fr_1fr]",
          )}
        >
          <div
            className={cn(
              "flex items-start justify-between gap-3 bg-sol-blue/[0.055] px-4 py-3.5 dark:bg-sol-sky/[0.09]",
              details && "col-span-2 lg:col-span-1",
            )}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-sol-blue dark:text-sol-sky">
                Te vullen · {period}
              </p>
              <strong className="mt-1 block text-xl font-bold text-sol-blue dark:text-sol-sky">
                <UnitText totals={fillTotals} />
              </strong>
              {periodWorkParts.length > 0 && (
                <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                  {periodWorkParts.join(" · ")}
                </p>
              )}
            </div>
            <Layers
              className="mt-0.5 h-4 w-4 shrink-0 text-sol-blue/70 dark:text-sol-sky/80"
              aria-hidden="true"
            />
          </div>

          {details && (
            <>
              <div className="flex items-start justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Voorraad nu
                  </p>
                  <strong className="mt-1 block text-lg font-semibold text-foreground">
                    <UnitText totals={periodStockTotals} compact />
                  </strong>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {singleLocationRow
                      ? `Volle voorraad ${singleLocationRow.location}`
                      : "Per vestiging apart berekend"}
                  </p>
                </div>
                <Cylinder
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/65"
                  aria-hidden="true"
                />
              </div>

              <div className="flex items-start justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Verwachte uitgifte
                  </p>
                  <strong className="mt-1 block text-lg font-semibold text-foreground">
                    <UnitText totals={demandTotals} compact />
                  </strong>
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">
                    {periodTilburgTotals.cylinders > 0 ||
                    periodTilburgTotals.bundles > 0 ? (
                      <span className="font-medium text-sol-blue dark:text-sol-sky">
                        incl. <UnitText totals={periodTilburgTotals} compact /> rit Tilburg ·{" "}
                      </span>
                    ) : null}
                    prognose ({horizonDays} wd)
                  </p>
                </div>
                <TrendingUp
                  className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/65"
                  aria-hidden="true"
                />
              </div>
            </>
          )}

          <div
            className={cn(
              "flex items-start justify-between gap-3 px-4 py-3.5",
              details && "col-span-2 lg:col-span-1",
            )}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Producten met vuladvies
              </p>
              <strong className="mt-1 block text-lg font-semibold tabular-nums text-foreground">
                {nl(productsToFill)}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  / {nl(filtered.fillPlan.length)}
                </span>
              </strong>
              <p className="mt-1 text-xs text-muted-foreground">
                gevolgde producten in selectie
              </p>
            </div>
            <Package
              className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground/65"
              aria-hidden="true"
            />
          </div>
        </div>

        {/* Bij 1 geselecteerde vestiging tonen we de voorraad-/afnamestatus direct in de voettekst zonder dubbele kaart */}
        {singleLocationRow && (
          <div
            role="group"
            aria-label={`Vestiging ${singleLocationRow.location}`}
            className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-slate-50/75 px-4 py-2 text-xs text-muted-foreground dark:bg-muted/25"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <span
                  className={cn(
                    "h-2 w-2 rounded-full",
                    locationAccent(singleLocationRow.location).dot,
                  )}
                  aria-hidden="true"
                />
                {singleLocationRow.location}
              </span>
              {stock?.loadedAt && (
                <span>
                  Voorraad opgehaald{" "}
                  <span className="font-medium text-foreground">
                    {formatIntakeMoment(stock.loadedAt)}
                  </span>
                  {singleLocationStock
                    ? ` · ${nl(singleLocationStock.rows)} voorraadregels${singleLocationStock.newestRowAt ? `, nieuwste ${formatIntakeMoment(singleLocationStock.newestRowAt)}` : ""}`
                    : " · geen voorraadregels"}
                </span>
              )}
              <span>
                {singleLocationIntake?.lastDeliveryDate ? (
                  <>
                    Afname bijgewerkt t/m{" "}
                    <span className="font-medium text-foreground">
                      {formatIntakeDay(singleLocationIntake.lastDeliveryDate)}
                    </span>
                    {singleLocationIntake.lastReceivedAt
                      ? ` · binnengekomen ${formatIntakeMoment(singleLocationIntake.lastReceivedAt)}`
                      : ""}
                  </>
                ) : (
                  "Geen afname geladen"
                )}
              </span>
            </div>
            {singleLocationMissed > 0 && (
              <p
                role="status"
                className="inline-flex items-center gap-1.5 rounded border border-destructive/40 bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Afname loopt {singleLocationMissed}{" "}
                  {singleLocationMissed === 1 ? "werkdag" : "werkdagen"} achter
                </span>
              </p>
            )}
          </div>
        )}
      </div>

      {/* 2b. Signaal bij 0-voorraad met recente afname (alleen in Onderbouwing om de werkvloer rustig te houden) */}
      {details && (filtered.zeroStockWarnings?.length ?? 0) > 0 && (
        <details className="group print:hidden rounded-lg border border-amber-500/40 bg-amber-500/[0.08] px-4 py-2.5">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-medium text-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-amber-200 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {nl(filtered.zeroStockWarnings!.length)}{" "}
                {filtered.zeroStockWarnings!.length === 1
                  ? "product staat op 0 voorraad met recente afname"
                  : "producten staan op 0 voorraad met recente afname"}
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs font-normal text-amber-800 dark:text-amber-300">
              Bekijken of min. voorraad instellen
              <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" />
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

      {/* 3. Vestigingsvergelijking (alleen bij meerdere vestigingen; 300 bar Tilburg alleen in Onderbouwing) */}
      {(periodLocations.length > 1 ||
        (details &&
          (loc === "Tilburg" || loc === "Alle") &&
          tilburg300BarStocks.length > 0)) && (
        <section aria-label="Per vestiging" className="print:hidden space-y-2.5">
          {periodLocations.length > 1 && (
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
          )}
          {details &&
            (loc === "Tilburg" || loc === "Alle") &&
            tilburg300BarStocks.length > 0 && (
              <details
                open={loc === "Tilburg" || undefined}
                className="group rounded-lg border border-sol-blue/25 bg-card px-4 py-2.5 shadow-xs dark:border-sol-sky/30"
              >
                <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-xs font-semibold text-sol-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-sol-sky [&::-webkit-details-marker]:hidden">
                  <span>
                    Voorraad in Tilburg — 300 bar ({nl(tilburg300BarStocks.length)}{" "}
                    {tilburg300BarStocks.length === 1 ? "product" : "producten"})
                  </span>
                  <span className="inline-flex items-center gap-1.5 font-normal text-muted-foreground">
                    300 bar wordt in Emmen gevuld; voorraad Tilburg blijft hier inzichtelijk
                    <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" />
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
      </>
      )}
      <div className="print:hidden space-y-4">
        {view === "bestellijst" ? (
          <ExternalOrderListView
            inputs={data?.fillPlanInputs ?? []}
            italyConfig={italyConfig}
            minStockMap={effectiveMinStockMap}
            location={loc}
            packageFilter={packageFilter}
            search={deferredQ}
            onOpenItalyConfig={() => setItalyDialogOpen(true)}
          />
        ) : view === "perDag" ? (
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
                          "min-h-10 sm:min-h-8 px-3 text-xs font-semibold touch-manipulation transition-colors duration-150 motion-reduce:transition-none",
                          !details
                            ? "bg-sol-blue text-white shadow-xs hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950"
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
                          "min-h-10 sm:min-h-8 px-3 text-xs font-semibold touch-manipulation transition-colors duration-150 motion-reduce:transition-none",
                          details
                            ? "bg-sol-blue text-white shadow-xs hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950"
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
                    icon={hasFilters ? "search" : "check"}
                    text={
                      hasFilters
                        ? "Geen producten gevonden voor deze filters."
                        : "Geen vulplanning beschikbaar voor deze periode."
                    }
                    hint={
                      hasFilters
                        ? "Pas je zoekterm of locatie-/typefilters aan om weer resultaten te zien."
                        : undefined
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
                          details={details}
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
                    icon="check"
                    text={`Geen vuladvies nodig op ${activeDay?.dayLabel ?? "deze dag"}.`}
                    hint="Alle geselecteerde producten hebben voldoende voorraad voor deze dag."
                    actionLabel={
                      nextBusyDay
                        ? `Ga naar ${nextBusyDay.dayLabel}`
                        : undefined
                    }
                    onAction={
                      nextBusyDay
                        ? () => update({ dag: nextBusyDay.date })
                        : undefined
                    }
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
      {surplusDialogOpen && (
        <Suspense fallback={null}>
          <SurplusRackAdvisorDialog
            open={surplusDialogOpen}
            onOpenChange={setSurplusDialogOpen}
            inputs={data?.fillPlanInputs}
            initialLocation={loc}
            italyConfig={italyConfig}
          />
        </Suspense>
      )}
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
    <dl className="grid grid-cols-3 divide-x divide-border/70 rounded-lg border border-border/70 bg-slate-50/80 text-sm dark:bg-muted/25">
      <div className="px-3 py-2">
        <dt className="text-[11px] font-medium text-muted-foreground">
          {stockLabel}
        </dt>
        <dd className="mt-0.5 font-semibold text-foreground">
          <UnitText totals={row.stock} compact />
        </dd>
      </div>
      <div
        className="px-3 py-2"
        title="Prognose op basis van eerdere leveringen — geen vaste orders"
      >
        <dt className="text-[11px] font-medium text-muted-foreground">
          Verwachte uitgifte
        </dt>
        <dd className="mt-0.5 font-semibold text-foreground">
          <UnitText totals={row.demand} compact />
          {(row.tilburgTransport.cylinders > 0 ||
            row.tilburgTransport.bundles > 0) && (
            <span className="mt-0.5 block text-[11px] font-medium text-sol-blue dark:text-sol-sky">
              incl. <UnitText totals={row.tilburgTransport} compact /> Tilburg
            </span>
          )}
        </dd>
      </div>
      <div className="bg-sol-blue/[0.06] px-3 py-2 dark:bg-sol-sky/12">
        <dt className="text-[11px] font-semibold text-sol-blue dark:text-sol-sky">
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
        "rounded-xl border bg-card p-3.5 shadow-xs space-y-2.5",
        accent.border,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={cn("h-2.5 w-2.5 rounded-full", accent.dot)} />
          <h3 className="text-sm font-semibold text-foreground">{row.location}</h3>
          <span
            className={cn(
              "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
              accent.tag,
            )}
          >
            {nl(row.productsToFill)}/{nl(row.products)} met vuladvies
          </span>
        </div>
        {onFilter && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-xs text-sol-blue hover:bg-sol-blue/10 dark:text-sol-sky"
            onClick={onFilter}
          >
            Alleen {row.location}
          </Button>
        )}
      </div>
      <LocationFigures row={row} stockLabel={stockLabel} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
        {stockLoadedAt && (
          <span>
            Voorraad opgehaald{" "}
            <span className="font-medium text-foreground">
              {formatIntakeMoment(stockLoadedAt)}
            </span>
            {stock
              ? ` · ${nl(stock.rows)} voorraadregels${stock.newestRowAt ? `, nieuwste toegevoegd ${formatIntakeMoment(stock.newestRowAt)}` : ""}`
              : " · geen voorraadregels voor deze vestiging"}
          </span>
        )}
        <span>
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
        </span>
      </div>
      {missed > 0 && (
        <p
          role="status"
          className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-xs font-medium text-destructive"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Afname loopt {missed} {missed === 1 ? "werkdag" : "werkdagen"}{" "}
            achter — de verwachte uitgifte kan te laag uitvallen.
          </span>
        </p>
      )}
    </div>
  );
}
function LocationDayHeading({
  row,
  details = false,
  stockLabel = "Voorraad nu",
}: {
  row: LocationSummary;
  details?: boolean;
  stockLabel?: string;
}) {
  const accent = locationAccent(row.location);
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-lg border px-4 py-2.5",
        accent.banner,
      )}
    >
      <div className="flex items-center gap-2">
        <span className={cn("h-2.5 w-2.5 rounded-full", accent.dot)} />
        <h4 className="text-base font-semibold tracking-tight text-foreground">
          {row.location}
        </h4>
      </div>
      <dl className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm">
        {details && (
          <>
            <div className="flex items-baseline gap-1.5">
              <dt className="text-xs text-muted-foreground">{stockLabel}:</dt>
              <dd className="font-semibold text-foreground">
                <UnitText totals={row.stock} compact />
              </dd>
            </div>
            <div
              className="flex items-baseline gap-1.5 border-l border-border/70 pl-5"
              title="Prognose op basis van eerdere leveringen — geen vaste orders"
            >
              <dt className="text-xs text-muted-foreground">Verwachte uitgifte:</dt>
              <dd className="font-semibold text-foreground">
                <UnitText totals={row.demand} compact />
                {(row.tilburgTransport.cylinders > 0 ||
                  row.tilburgTransport.bundles > 0) && (
                  <span className="ml-1.5 text-xs font-medium text-sol-blue dark:text-sol-sky">
                    (incl. <UnitText totals={row.tilburgTransport} compact /> rit Tilburg)
                  </span>
                )}
              </dd>
            </div>
          </>
        )}
        <div
          className={cn(
            "flex items-baseline gap-1.5",
            details && "border-l border-border/70 pl-5",
          )}
        >
          <dt className="text-xs font-medium text-sol-blue dark:text-sol-sky">
            Te vullen:
          </dt>
          <dd className="font-bold text-sol-blue dark:text-sol-sky">
            <UnitText totals={row.fill} compact />
          </dd>
        </div>
      </dl>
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
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div
        role="group"
        aria-label={label}
        className="flex mt-1 rounded-md border bg-background p-0.5 gap-0.5 shadow-xs"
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
                "flex-1 min-h-9 sm:min-h-8 h-8 px-2.5 text-xs font-medium touch-manipulation transition-colors duration-150 motion-reduce:transition-none",
                active
                  ? "bg-sol-blue text-white shadow-xs hover:bg-sol-blue/90 dark:bg-sol-sky dark:text-slate-950"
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
          "relative flex h-full min-w-36 md:min-w-0 shrink-0 flex-col justify-between overflow-hidden rounded-lg border px-2.5 py-2 text-left touch-manipulation transition-all duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
          isSelected
            ? "border-sol-blue bg-sol-blue/[0.08] ring-1 ring-sol-blue/25 shadow-xs dark:border-sol-sky dark:bg-sol-sky/15 dark:ring-sol-sky/30"
            : hasWork
              ? "border-border bg-card hover:border-sol-blue/45 hover:bg-sol-blue/[0.025]"
              : "border-dashed border-border/70 bg-muted/25 text-muted-foreground hover:bg-muted/40",
        )}
      >
        <div>
          <div className="flex items-center justify-between gap-1">
            <span
              className={cn(
                "capitalize text-xs sm:text-sm font-semibold",
                isSelected
                  ? "text-sol-blue dark:text-sol-sky"
                  : "text-foreground",
              )}
            >
              {day.dayLabel}
            </span>
            {work.racks > 0 && (
              <span className="rounded bg-sol-blue/10 px-1.5 py-0.5 text-[10px] font-semibold text-sol-blue tabular-nums dark:bg-sol-sky/15 dark:text-sol-sky">
                {nl(work.racks)} {rackWord(work.racks)}
              </span>
            )}
          </div>
          <span
            className={cn(
              "block mt-1 text-xs font-medium",
              hasWork
                ? "text-foreground"
                : "text-muted-foreground",
            )}
          >
            {hasWork ? (
              <UnitText totals={totals} compact />
            ) : (
              "Niets te vullen"
            )}
          </span>
        </div>
        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-muted">
          {pct > 0 && (
            <div
              className={cn(
                "h-full rounded-full transition-all duration-200 motion-reduce:transition-none",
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
    <div className="space-y-2 rounded-lg border bg-slate-100/60 p-3 dark:bg-muted/20">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Kies een planningsdag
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
  compact = false,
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
  compact?: boolean;
}) {
  const italyConfig = useContext(ItalyConfigContext);
  const leadTimeConfig = useContext(LeadTimeConfigContext);
  const rackSize = fillRackSize(item);
  const cleanName = cleanFillProductName(item.product);
  const pressure = detectFillPlanPressure(item);
  const badgeText = formatPackageBadge(item, { omitPressure: pressure !== null });
  const isItaly = isItalyOrderedProduct(item.product, italyConfig);
  const gasColor = getGasColor(cleanName, "#1c4a81");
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
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10"
          style={{ backgroundColor: gasColor }}
          aria-hidden="true"
        />
        <span className="font-semibold text-foreground break-words">
          {cleanName}
        </span>
        {pressure === 300 && (
          <Badge
            variant="outline"
            className="h-5 px-1.5 text-[11px] font-semibold tabular-nums border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
          >
            300 bar
          </Badge>
        )}
        {pressure === 200 && (
          <Badge
            variant="outline"
            className="h-5 px-1.5 text-[11px] font-medium tabular-nums border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky"
          >
            200 bar
          </Badge>
        )}
      </div>
      <div className="mt-1 pl-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span className="font-medium text-muted-foreground">
          {badgeText}
        </span>
        {rackSize !== null && (
          <span className="inline-flex items-center rounded bg-sol-blue/10 px-1.5 py-0.5 font-semibold text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky">
            Vulrek ×{rackSize}
          </span>
        )}
        {(item.minStock ?? 0) > 0 && (
          <span className="inline-flex items-center rounded border border-sol-teal/30 bg-sol-teal/10 px-1.5 py-0.5 font-semibold text-teal-900 tabular-nums dark:text-teal-200">
            Min: {nl(item.minStock!)}
          </span>
        )}
        {showLeadBadge && effectiveLeadDays !== undefined && (
          <span className="inline-flex items-center gap-1 rounded border border-sol-coral/35 bg-sol-coral/10 px-1.5 py-0.5 font-semibold text-orange-900 dark:text-orange-200">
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
        {!compact &&
          (dayTilburg > 0 ? (
            <span className="inline-flex items-center rounded border border-sol-blue/30 bg-sol-blue/10 px-1.5 py-0.5 font-semibold text-sol-blue tabular-nums dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky">
              Rit Tilburg: {nl(dayTilburg)}
            </span>
          ) : periodTilburg > 0 ? (
            <span className="inline-flex items-center rounded border border-sol-blue/30 bg-sol-blue/10 px-1.5 py-0.5 font-semibold text-sol-blue tabular-nums dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky">
              Rit Tilburg (wo/vr): {nl(periodTilburg)}
            </span>
          ) : null)}
        {!compact && item.isBundle && item.packSize > 1 && (
          <span className="text-muted-foreground/85">· {item.packSize} cil./bundel</span>
        )}
        {!compact &&
          (item.substitutedUnits ?? 0) > 0 &&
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
    "border-slate-200 bg-slate-100/80 text-slate-700 hover:bg-slate-200/75 dark:border-border dark:bg-muted dark:text-muted-foreground dark:hover:bg-muted/80",
  amber:
    "border-amber-500/35 bg-amber-500/12 text-amber-900 hover:bg-amber-500/20 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200 dark:hover:bg-amber-400/25",
  blue:
    "border-sol-blue/30 bg-sol-blue/10 text-sol-blue hover:bg-sol-blue/15 dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky dark:hover:bg-sol-sky/25",
} as const;

/**
 * Interactieve redenbadge met klikbare/tikbare rekensom-popover (toegankelijk op pc, tablet en toetsenbord).
 */
function FillReasonPopover({
  item,
  dayDate,
  align = "end",
}: {
  item: FillPlanDayProductItem;
  dayDate?: string;
  align?: "start" | "center" | "end";
}) {
  const reason = formatFillReason(item, dayDate);
  const outflowTotal = totalExpectedOutflow(item);
  const outflowNote = formatOutflowBreakdown(item, dayDate);
  const shortage = shortageAfterDemand(item);
  const racks = fillRackCount(item, item.suggestedFill);
  const unit = containerUnitWord(item, item.suggestedFill);

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Bekijk rekensom: ${reason.label}`}
          className={cn(
            "inline-flex max-w-full items-center gap-1.5 whitespace-nowrap rounded border px-2 py-1 text-xs font-medium touch-manipulation transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1",
            REASON_TONE_STYLES[reason.tone],
          )}
        >
          <span className="truncate">{reason.label}</span>
          <Info className="h-3 w-3 shrink-0 opacity-70" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} className="w-72 p-3.5 text-left">
        <div className="space-y-2.5">
          <div>
            <p className="text-xs font-semibold text-foreground">
              Rekensom · {cleanFillProductName(item.product)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Prognose o.b.v. eerdere leveringen — geen vaste orders
            </p>
          </div>
          <dl className="space-y-1.5 border-y border-border/70 py-2 text-xs tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">Startvoorraad</dt>
              <dd className="font-medium text-foreground">
                {nl(item.projectedStockBefore)}
                {(item.inProductionBefore ?? 0) > 0 && (
                  <span className="ml-1 text-sol-blue dark:text-sol-sky">
                    (+{nl(item.inProductionBefore!)} in prod.)
                  </span>
                )}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-muted-foreground">
                Verwachte uitgifte
                {outflowNote && (
                  <span className="block text-[11px] text-muted-foreground/85">
                    {outflowNote}
                  </span>
                )}
              </dt>
              <dd className="font-medium text-foreground">
                − {nl(outflowTotal)}
              </dd>
            </div>
            {item.safetyTarget > 0 && (
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted-foreground">Minimum / buffer</dt>
                <dd className="font-medium text-foreground">
                  {nl(item.safetyTarget)}
                </dd>
              </div>
            )}
          </dl>
          <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span className="text-muted-foreground">
              Tekort: <strong className="text-foreground">{nl(shortage)}</strong>
            </span>
            <span className="font-semibold text-sol-blue dark:text-sol-sky">
              Advies:{" "}
              {racks > 0
                ? `${nl(racks)} ${rackWord(racks)} (${nl(item.suggestedFill)} cil.)`
                : `${nl(item.suggestedFill)} ${unit}`}
            </span>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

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
    <div className={cn("rounded-lg border border-border/80 bg-card shadow-xs", !print && "overflow-x-auto")}>
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs dark:bg-muted/80">
          <TableRow className="hover:bg-transparent">
            <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Product en verpakking
            </TableHead>
            {showLocation && (
              <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Locatie
              </TableHead>
            )}
            <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Capaciteit
            </TableHead>
            <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Voorraad nu
            </TableHead>
            {!details && (
              <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Reden
              </TableHead>
            )}
            {details && (
              <>
                <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Verwachte beginvoorraad
                </TableHead>
                <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <span className="inline-flex items-center justify-end gap-1">
                    Verwachte uitgifte
                    {!print && (
                      <Popover>
                        <PopoverTrigger asChild>
                          <button
                            type="button"
                            aria-label="Uitleg verwachte uitgifte"
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <Info className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </PopoverTrigger>
                        <PopoverContent align="end" className="w-72 p-3 text-left text-xs normal-case tracking-normal font-normal">
                          <p className="font-semibold text-foreground">
                            Verwachte uitgifte (prognose)
                          </p>
                          <p className="mt-1 leading-relaxed text-muted-foreground">
                            Inschatting op basis van de afnamehistorie van de afgelopen 12 weken op deze weekdag — dit zijn geen vaste klantorders. Het getal telt vandaag en het laden voor de volgende werkdag(en) bij elkaar op.
                          </p>
                        </PopoverContent>
                      </Popover>
                    )}
                  </span>
                </TableHead>
                <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Bufferdoel
                </TableHead>
                <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Tekort
                </TableHead>
              </>
            )}
            <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-sol-blue bg-sol-blue/[0.06] dark:text-sol-sky">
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
          <TableCell colSpan={colCount} className={cn("py-2 px-3.5", style.headerBar)}>
            <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wide">
              <span className="inline-flex items-center gap-2">
                <WorkGroupIcon groupKey={group.key} />
                {group.title}
              </span>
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
        const outflowTotal = totalExpectedOutflow(item);
        const outflowNote = formatOutflowBreakdown(item, dayDate);
        const calcTooltip = formatFillCalculationTooltip(item, dayDate);
        return (
          <TableRow
            key={keyFor(item)}
            className={cn(
              "transition-colors duration-150",
              idx % 2 === 1 && "bg-slate-50/70 dark:bg-muted/20",
              "hover:bg-sol-blue/[0.04]",
            )}
          >
            <TableCell className="min-w-56 py-3">
              <ProductName item={item} compact={!details} />
              {!showLocation && !grouped && (
                <span className="pl-4 text-xs text-muted-foreground">
                  {item.location}
                </span>
              )}
            </TableCell>
            {showLocation && <TableCell className="py-3">{item.location}</TableCell>}
            <TableCell className="py-3 text-right whitespace-nowrap tabular-nums text-muted-foreground">
              {formatLiters(item.displayCapacityLiters)}
            </TableCell>
            <TableCell className="py-3 text-right tabular-nums font-medium">
              {item.currentStock <= 0 ? (
                <span className="inline-flex min-w-7 justify-center rounded bg-amber-500/15 px-1.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-400/20 dark:text-amber-200">
                  {nl(item.currentStock)}
                </span>
              ) : (
                <span className="text-foreground">{nl(item.currentStock)}</span>
              )}
              {details && (item.tilburgStartStock ?? 0) > 0 && (
                <span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">
                  Tilburg: {nl(item.tilburgStartStock!)}
                </span>
              )}
              {(item.inProductionBefore ?? 0) > 0 && !details && (
                <span className="mt-0.5 block text-[11px] font-normal text-sol-blue dark:text-sol-sky">
                  + {nl(item.inProductionBefore!)} in prod.
                </span>
              )}
            </TableCell>
            {!details && (
              <TableCell className="py-3 text-right whitespace-nowrap">
                <FillReasonPopover item={item} dayDate={dayDate} />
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
                  "flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs font-bold uppercase tracking-wide",
                  style.headerBar,
                )}
              >
                <span className="inline-flex items-center gap-2">
                  <WorkGroupIcon groupKey={group.key} />
                  {group.title}
                </span>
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
                const outflowTotal = totalExpectedOutflow(item);
                const outflowNote = formatOutflowBreakdown(item, dayDate);
                return (
                  <div
                    key={keyFor(item)}
                    className="rounded-lg border bg-card p-4 shadow-xs space-y-3"
                  >
                    <ProductName item={item} compact={!details} />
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
                        {details && (item.tilburgStartStock ?? 0) > 0 && (
                          <span className="block text-[11px] text-muted-foreground">
                            Tilburg: {nl(item.tilburgStartStock!)}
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
                          <span className="block text-muted-foreground">
                            Reden
                          </span>
                          <div className="mt-1">
                            <FillReasonPopover
                              item={item}
                              dayDate={dayDate}
                              align="start"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                    <details open={details || undefined} className="group">
                      <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-medium transition-colors duration-150 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                        <span>Onderbouwing & prognose</span>
                        <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180" />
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
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 py-1.5 pl-4 text-xs font-medium text-sol-blue transition-colors duration-150 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:text-sol-sky [&::-webkit-details-marker]:hidden">
        <span>Dagverdeling</span>
        <ChevronDown className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180" />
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
      <div className="hidden lg:block rounded-lg border border-border/80 bg-card shadow-xs overflow-x-auto">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs dark:bg-muted/80">
            <TableRow className="hover:bg-transparent">
              <TableHead className="sticky left-0 bg-slate-100 dark:bg-muted z-20 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Product en verpakking
              </TableHead>
              {showLocation && (
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Locatie
                </TableHead>
              )}
              <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Capaciteit
              </TableHead>
              <TableHead className="text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Voorraad nu
              </TableHead>
              {days.map((day) => (
                <TableHead
                  key={day.date}
                  className="text-right min-w-24 capitalize text-[11px] font-semibold tracking-wider text-muted-foreground"
                >
                  {day.dayLabel}
                </TableHead>
              ))}
              <TableHead className="text-right min-w-28 text-[11px] font-semibold uppercase tracking-wider text-sol-blue bg-sol-blue/[0.06] dark:text-sol-sky">
                Totaal te vullen
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, idx) => (
              <TableRow
                key={keyFor(item)}
                className={cn(
                  "transition-colors duration-150",
                  idx % 2 === 1 && "bg-slate-50/70 dark:bg-muted/20",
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
