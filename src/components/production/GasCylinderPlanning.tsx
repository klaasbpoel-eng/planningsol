import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Cylinder,
  Calendar,
  Filter,
  CalendarIcon,
  X,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  MapPin,
  RefreshCw,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn, formatNumber } from "@/lib/utils";
import { mapProductionLocation } from "@/lib/productionMetrics";
import { isTransientDbError } from "@/lib/productieReportCache";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { toast } from "sonner";
import { getGasColor } from "@/constants/gasColors";

interface ProductieRow {
  id: string;
  Jaar: number;
  Datum: string;
  Locatie: string;
  Product: string;
  Capaciteit: number;
  Aantal: number;
  Klant: string;
  Druk?: number | string | null;
}

export interface CylinderFilling {
  id: string;
  customer_name: string;
  gas_type: string;
  cylinder_count: number;
  cylinder_size: number;
  scheduled_date: string; // YYYY-MM-DD
  location: "sol_emmen" | "sol_tilburg" | "unknown";
  pressure?: 200 | 300 | null;
}

export type LocationTab = "sol_emmen" | "sol_tilburg";
export type SortColumn =
  | "customer_name"
  | "gas_type"
  | "cylinder_count"
  | "cylinder_size"
  | "scheduled_date";
export type SortDirection = "asc" | "desc";
type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

interface GasCylinderPlanningProps {
  onDataChanged?: () => void;
  location?: ProductionLocation;
}

export interface VulwachtrijFilterCriteria {
  locationTab: LocationTab;
  monthFilter: number;
  dateFilter?: Date;
  customerFilter: string;
  productFilter: string;
  capacityFilter: string;
  sortColumn: SortColumn;
  sortDirection: SortDirection;
}

export interface VulwachtrijExportPayload {
  fileName: string;
  dataRows: Array<{
    Datum: string;
    Locatie: string;
    Klant: string;
    Product: string;
    Aantal: number;
    "Capaciteit (L)": number;
    "Totaal Volume (L)": number;
  }>;
  summaryRows: Array<{ Onderdeel: string; Waarde: string | number }>;
  productBreakdownRows: Array<{
    Product: string;
    Regels: number;
    Cilinders: number;
    "Totaal Volume (L)": number;
  }>;
}

const SORT_COLUMN_LABELS: Record<SortColumn, string> = {
  customer_name: "Klant",
  gas_type: "Product",
  cylinder_count: "Aantal",
  cylinder_size: "Capaciteit",
  scheduled_date: "Datum",
};

// Convert datum to "YYYY-MM-DD"
// Handles both ISO "2020-01-02T00:00:00.000Z" (new) and "DD-MM-YYYY" (legacy)
function mapDatum(datum: string): string {
  if (!datum) return "";
  if (datum.includes("T")) return datum.substring(0, 10);
  const parts = datum.split("-");
  if (parts.length === 3 && parts[0].length === 4) return datum.substring(0, 10);
  if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
  return datum;
}

function formatDisplayDate(isoDate: string): string {
  if (!isoDate) return "–";
  const parts = isoDate.split("-");
  if (parts.length === 3 && parts[0].length === 4) {
    return `${parts[2]}-${parts[1]}-${parts[0]}`;
  }
  try {
    return format(new Date(isoDate), "dd-MM-yyyy");
  } catch {
    return isoDate;
  }
}

function sanitizeFileSegment(value: string): string {
  return value
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 28);
}

/** Pure filter + sort helper so UI table and Excel export are guaranteed 100% identical */
export function filterAndSortFillings(
  orders: CylinderFilling[],
  criteria: VulwachtrijFilterCriteria
): CylinderFilling[] {
  const productQuery = criteria.productFilter.trim().toLowerCase();
  const dateIso = criteria.dateFilter ? format(criteria.dateFilter, "yyyy-MM-dd") : null;
  const capacityNum =
    criteria.capacityFilter !== "all" ? Number(criteria.capacityFilter) : null;

  const filtered = orders.filter((o) => {
    if (o.location !== criteria.locationTab) return false;
    if (criteria.monthFilter !== 0) {
      const month = parseInt(o.scheduled_date.split("-")[1], 10);
      if (month !== criteria.monthFilter) return false;
    }
    if (dateIso && o.scheduled_date !== dateIso) return false;
    if (criteria.customerFilter !== "all" && o.customer_name !== criteria.customerFilter) {
      return false;
    }
    if (productQuery) {
      const pressureText = o.pressure ? ` ${o.pressure} bar ${o.pressure}bar` : "";
      if (!`${o.gas_type}${pressureText}`.toLowerCase().includes(productQuery)) {
        return false;
      }
    }
    if (capacityNum !== null && o.cylinder_size !== capacityNum) return false;
    return true;
  });

  return [...filtered].sort((a, b) => {
    let comparison = 0;
    switch (criteria.sortColumn) {
      case "customer_name":
      case "gas_type":
        comparison = (a[criteria.sortColumn] || "").localeCompare(
          b[criteria.sortColumn] || ""
        );
        break;
      case "cylinder_count":
      case "cylinder_size":
        comparison = a[criteria.sortColumn] - b[criteria.sortColumn];
        break;
      case "scheduled_date":
        comparison = a.scheduled_date.localeCompare(b.scheduled_date);
        break;
    }
    return criteria.sortDirection === "asc" ? comparison : -comparison;
  });
}

/** Bepaalt of een vulregel een drukbadge (200/300 bar) toont (cilinders en bundels, excl. vloeibaar/dewar/droogijs). */
export function hasPressureBadge(product: string): boolean {
  const lower = (product || "").toLowerCase();
  if (
    lower.includes("vloeib") ||
    lower.includes("liquid") ||
    lower.includes("droogijs") ||
    lower.includes("dewar")
  ) {
    return false;
  }
  return true;
}

/** Herkent cilinderbundels/-pakketten (≥ 300 L, exclusief cryogeen/vloeibaar/droogijs). */
export function isBundleFilling(product: string, capacity: number): boolean {
  if (!Number.isFinite(capacity) || capacity < 300) return false;
  return hasPressureBadge(product);
}

/** Bepaalt de vuldruk (200 of 300 bar) uit kolom Druk of productnaam. */
export function detectFillingPressure(
  product: string,
  druk?: number | string | null
): 200 | 300 | null {
  const numericDruk =
    druk !== undefined && druk !== null && druk !== "" ? Number(druk) : NaN;
  if (numericDruk === 300) return 300;
  if (numericDruk === 200) return 200;
  const prod = product || "";
  if (/300\s*b(?:ar)?\b/i.test(prod)) return 300;
  if (/200\s*b(?:ar)?\b/i.test(prod)) return 200;
  return null;
}

/**
 * Normalizes cylinder bundle entries where the number of bundles (instead of individual cylinders)
 * was recorded in Ramses, while leaving cryogenic liquid tanks and dry-ice containers untouched.
 */
export function normalizePackageCylinderCount(
  product: string,
  capacity: number,
  count: number
): number {
  if (!Number.isFinite(capacity) || !Number.isFinite(count) || count <= 0) {
    return count;
  }
  const lower = (product || "").toLowerCase();
  if (
    lower.includes("vloeib") ||
    lower.includes("liquid") ||
    lower.includes("droogijs")
  ) {
    return count;
  }
  if ((capacity === 480 || capacity === 600 || capacity === 960) && count < 12) {
    return count * 12;
  }
  if ((capacity === 640 || capacity === 800) && count < 16 && count !== 12) {
    return count * 16;
  }
  if (capacity === 300 && count < 6) {
    return count * 6;
  }
  if (capacity === 720 && count < 9) {
    return count * 9;
  }
  return count;
}

function isTransientFetchError(err: unknown): boolean {
  return isTransientDbError(err);
}

/** Builds the worksheet rows and descriptive filename for the active filtered & sorted selection */
export function buildVulwachtrijExportPayload(
  sortedOrders: CylinderFilling[],
  options: {
    locationTab: LocationTab;
    periodLabel: string;
    yearFilter: number;
    monthFilter: number;
    dateFilter?: Date;
    customerFilter: string;
    productFilter: string;
    capacityFilter: string;
    sortColumn: SortColumn;
    sortDirection: SortDirection;
    exportedAt?: Date;
  }
): VulwachtrijExportPayload {
  const siteLabel = options.locationTab === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg";
  const siteSlug = options.locationTab === "sol_emmen" ? "SOL_Emmen" : "SOL_Tilburg";
  const periodSlug = options.dateFilter
    ? format(options.dateFilter, "dd-MM-yyyy")
    : options.monthFilter === 0
    ? `${options.yearFilter}`
    : `${options.yearFilter}-${String(options.monthFilter).padStart(2, "0")}`;

  const extraSlugs: string[] = [];
  if (options.customerFilter !== "all") {
    const s = sanitizeFileSegment(options.customerFilter);
    if (s) extraSlugs.push(s);
  }
  if (options.productFilter.trim()) {
    const s = sanitizeFileSegment(options.productFilter);
    if (s) extraSlugs.push(s);
  }
  if (options.capacityFilter !== "all") {
    extraSlugs.push(`${options.capacityFilter}L`);
  }

  const suffix = extraSlugs.length > 0 ? `_${extraSlugs.join("_")}` : "";
  const fileName = `Vulwachtrij_${siteSlug}_${periodSlug}${suffix}.xlsx`;

  const dataRows = sortedOrders.map((order) => {
    const count = Number(order.cylinder_count) || 0;
    const cap = Number(order.cylinder_size) || 0;
    return {
      Datum: formatDisplayDate(order.scheduled_date),
      Locatie: siteLabel,
      Klant: order.customer_name || "Onbekend",
      Product: order.gas_type || "Onbekend",
      Aantal: count,
      "Capaciteit (L)": cap,
      "Totaal Volume (L)": count * cap,
    };
  });

  const totalCylinders = dataRows.reduce((sum, r) => sum + r.Aantal, 0);
  const totalVolume = dataRows.reduce((sum, r) => sum + r["Totaal Volume (L)"], 0);

  const productAgg = new Map<string, { regels: number; cilinders: number; volume: number }>();
  for (const r of dataRows) {
    const cur = productAgg.get(r.Product) || { regels: 0, cilinders: 0, volume: 0 };
    cur.regels += 1;
    cur.cilinders += r.Aantal;
    cur.volume += r["Totaal Volume (L)"];
    productAgg.set(r.Product, cur);
  }

  const productBreakdownRows = Array.from(productAgg.entries())
    .sort((a, b) => b[1].cilinders - a[1].cilinders)
    .map(([product, stats]) => ({
      Product: product,
      Regels: stats.regels,
      Cilinders: stats.cilinders,
      "Totaal Volume (L)": stats.volume,
    }));

  const exportedAt = options.exportedAt || new Date();
  const summaryRows: Array<{ Onderdeel: string; Waarde: string | number }> = [
    { Onderdeel: "Vestiging", Waarde: siteLabel },
    { Onderdeel: "Periode", Waarde: options.periodLabel },
    {
      Onderdeel: "Datumfilter",
      Waarde: options.dateFilter ? format(options.dateFilter, "dd-MM-yyyy") : "Alle dagen",
    },
    {
      Onderdeel: "Klantfilter",
      Waarde: options.customerFilter === "all" ? "Alle klanten" : options.customerFilter,
    },
    {
      Onderdeel: "Productfilter",
      Waarde: options.productFilter.trim() ? options.productFilter.trim() : "Alle producten",
    },
    {
      Onderdeel: "Capaciteitsfilter",
      Waarde:
        options.capacityFilter === "all" ? "Alle cilindermaten" : `${options.capacityFilter} L`,
    },
    {
      Onderdeel: "Sortering",
      Waarde: `${SORT_COLUMN_LABELS[options.sortColumn]} (${
        options.sortDirection === "asc" ? "oplopend" : "aflopend"
      })`,
    },
    { Onderdeel: "Aantal geëxporteerde regels", Waarde: dataRows.length },
    { Onderdeel: "Totaal aantal cilinders", Waarde: totalCylinders },
    { Onderdeel: "Totaal watervolume (L)", Waarde: totalVolume },
    {
      Onderdeel: "Geëxporteerd op",
      Waarde: format(exportedAt, "dd-MM-yyyy HH:mm", { locale: nl }),
    },
  ];

  return {
    fileName,
    dataRows,
    summaryRows,
    productBreakdownRows,
  };
}

const GAS_CYLINDER_CACHE_TTL_MS = 5 * 60 * 1000;
const gasCylinderOrdersCache = new Map<string, { rows: CylinderFilling[]; ts: number }>();

export function GasCylinderPlanning({ location = "all" }: GasCylinderPlanningProps) {
  const getInitialTab = (): LocationTab => {
    if (location === "sol_emmen" || location === "sol_tilburg") return location;
    return "sol_emmen";
  };

  const [orders, setOrders] = useState<CylinderFilling[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [dateFilter, setDateFilter] = useState<Date | undefined>(undefined);
  const [customerFilter, setCustomerFilter] = useState<string>("all");
  const [productFilter, setProductFilter] = useState<string>("");
  const [capacityFilter, setCapacityFilter] = useState<string>("all");
  const [sortColumn, setSortColumn] = useState<SortColumn>("scheduled_date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear());
  // Default to current month so opening /productie fetches ~2,500 rows in 1 fast indexed query instead of 35,000+ rows
  const [monthFilter, setMonthFilter] = useState<number>(new Date().getMonth() + 1);
  const [visibleCount, setVisibleCount] = useState<number>(100);
  const [locationTab, setLocationTab] = useState<LocationTab>(getInitialTab());

  useEffect(() => {
    if (location === "sol_emmen" || location === "sol_tilburg") {
      setLocationTab(location);
    }
  }, [location]);

  const showLocationTabs = location === "all";

  const monthNames = [
    "Januari", "Februari", "Maart", "April", "Mei", "Juni",
    "Juli", "Augustus", "September", "Oktober", "November", "December",
  ];

  const locationOrders = useMemo(
    () => orders.filter((o) => o.location === locationTab),
    [orders, locationTab]
  );

  const uniqueCustomers = useMemo(
    () => [...new Set(locationOrders.map((o) => o.customer_name))].filter(Boolean).sort(),
    [locationOrders]
  );

  const uniqueCapacities = useMemo(
    () =>
      [...new Set(locationOrders.map((o) => o.cylinder_size))]
        .filter((cap) => cap > 0)
        .sort((a, b) => a - b),
    [locationOrders]
  );

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const SortIcon = ({ column }: { column: SortColumn }) => {
    if (sortColumn !== column) return <ArrowUpDown className="h-4 w-4 ml-1 opacity-50" />;
    return sortDirection === "asc"
      ? <ArrowUp className="h-4 w-4 ml-1" />
      : <ArrowDown className="h-4 w-4 ml-1" />;
  };

  useEffect(() => {
    setVisibleCount(100);
  }, [
    yearFilter,
    monthFilter,
    locationTab,
    dateFilter,
    customerFilter,
    productFilter,
    capacityFilter,
    sortColumn,
    sortDirection,
  ]);

  useEffect(() => {
    fetchOrders();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [yearFilter, monthFilter]);

  const handleDateSelect = (selected: Date | undefined) => {
    setDateFilter(selected);
    if (selected) {
      const y = selected.getFullYear();
      const m = selected.getMonth() + 1;
      if (y !== yearFilter) setYearFilter(y);
      if (monthFilter !== 0 && m !== monthFilter) setMonthFilter(m);
    }
  };

  const fetchSeqRef = useRef(0);

  const fetchOrders = async (forceRefresh = false) => {
    const seq = ++fetchSeqRef.current;
    const cacheKey = `${yearFilter}-${monthFilter}`;
    if (!forceRefresh && import.meta.env.MODE !== "test") {
      const cached = gasCylinderOrdersCache.get(cacheKey);
      if (cached && Date.now() - cached.ts < GAS_CYLINDER_CACHE_TTL_MS) {
        setOrders(cached.rows);
        setLoading(false);
        return;
      }
    }
    setLoading(true);
    try {
      const PAGE = 1000;
      const BATCH = 6;

      // Build indexed date window when a specific month is selected
      const monthStartIso =
        monthFilter > 0
          ? `${yearFilter}-${String(monthFilter).padStart(2, "0")}-01T00:00:00`
          : null;
      const nextMonthYear = monthFilter === 12 ? yearFilter + 1 : yearFilter;
      const nextMonthNum = monthFilter === 12 ? 1 : monthFilter + 1;
      const monthEndIso =
        monthFilter > 0
          ? `${nextMonthYear}-${String(nextMonthNum).padStart(2, "0")}-01T00:00:00`
          : null;

      const buildBaseQuery = (headCount = false) => {
        let q = (supabase.from("Productie" as never) as any).select(
          headCount ? "id" : "id,Jaar,Datum,Locatie,Product,Capaciteit,Aantal,Klant,Druk",
          headCount ? { count: "exact", head: true } : undefined
        );
        if (monthStartIso && monthEndIso) {
          q = q.gte("Datum", monthStartIso).lt("Datum", monthEndIso);
        } else {
          q = q.eq("Jaar", yearFilter);
        }
        return q;
      };

      const runWithRetry = async <T,>(fn: () => Promise<T>): Promise<T> => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await fn();
          } catch (err) {
            lastError = err;
            if (!isTransientFetchError(err) || attempt === 2) {
              throw err;
            }
            await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          }
        }
        throw lastError;
      };

      // Fast path: haal pagina 0 direct op; bij < 1000 rijen (bijv. dagselectie of rustige maand) is geen aparte HEAD count nodig.
      const firstPage = await runWithRetry<ProductieRow[]>(async () => {
        const { data, error } = await buildBaseQuery(false)
          .order("Datum", { ascending: false })
          .order("id", { ascending: true })
          .range(0, PAGE - 1);
        if (error) throw error;
        return (data as ProductieRow[]) ?? [];
      });

      if (seq !== fetchSeqRef.current) return;

      const allData: ProductieRow[] = [...firstPage];

      if (firstPage.length === PAGE) {
        const total = await runWithRetry(async () => {
          const { count, error: countError } = await buildBaseQuery(true);
          if (countError) throw countError;
          return count || 0;
        });

        if (seq !== fetchSeqRef.current) return;

        const totalPages = Math.ceil(total / PAGE);

        for (let startPage = 1; startPage < totalPages; startPage += BATCH) {
          const endPage = Math.min(startPage + BATCH, totalPages);
          const results = await runWithRetry(async () => {
            const batch = [];
            for (let p = startPage; p < endPage; p++) {
              batch.push(
                buildBaseQuery(false)
                  .order("Datum", { ascending: false })
                  .order("id", { ascending: true })
                  .range(p * PAGE, (p + 1) * PAGE - 1)
              );
            }
            const batchRes = await Promise.all(batch);
            for (const res of batchRes) {
              if (res.error) throw res.error;
            }
            return batchRes;
          });

          if (seq !== fetchSeqRef.current) return;
          for (const res of results) {
            if (res.data) allData.push(...res.data);
          }
        }
      }

      if (seq !== fetchSeqRef.current) return;

      const mappedOrders: CylinderFilling[] = allData.map((row) => {
        const product = (row.Product || "").trim();
        const cap = Number(row.Capaciteit) || 0;
        const rawCount = Number(row.Aantal) || 0;
        return {
          id: row.id,
          customer_name: (row.Klant || "").trim(),
          gas_type: product,
          cylinder_count: normalizePackageCylinderCount(product, cap, rawCount),
          cylinder_size: cap,
          scheduled_date: mapDatum(row.Datum),
          location: mapProductionLocation(row.Locatie),
          pressure: detectFillingPressure(product, row.Druk),
        };
      });
      if (import.meta.env.MODE !== "test") {
        gasCylinderOrdersCache.set(cacheKey, { rows: mappedOrders, ts: Date.now() });
      }
      setOrders(mappedOrders);
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      console.error("Fetch error:", err);
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === "object" && err !== null && "message" in err
            ? String((err as { message?: unknown }).message)
            : String(err);
      toast.error(`Fout bij ophalen productiedata: ${msg}`, { duration: 10000 });
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  // Available years: 2020 to current year
  const availableYears = Array.from(
    { length: new Date().getFullYear() - 2019 + 1 },
    (_, i) => 2020 + i
  );

  const sortedOrders = useMemo(
    () =>
      filterAndSortFillings(orders, {
        locationTab,
        monthFilter,
        dateFilter,
        customerFilter,
        productFilter,
        capacityFilter,
        sortColumn,
        sortDirection,
      }),
    [
      orders,
      locationTab,
      monthFilter,
      dateFilter,
      customerFilter,
      productFilter,
      capacityFilter,
      sortColumn,
      sortDirection,
    ]
  );

  const { emmenCount, tilburgCount } = useMemo(() => {
    let emmen = 0;
    let tilburg = 0;
    for (const o of orders) {
      if (monthFilter !== 0) {
        const month = parseInt(o.scheduled_date.split("-")[1], 10);
        if (month !== monthFilter) continue;
      }
      if (o.location === "sol_emmen") emmen++;
      else if (o.location === "sol_tilburg") tilburg++;
    }
    return { emmenCount: emmen, tilburgCount: tilburg };
  }, [orders, monthFilter]);
  const totalCylinderCount = useMemo(
    () => sortedOrders.reduce((sum, o) => sum + o.cylinder_count, 0),
    [sortedOrders]
  );

  const periodLabel =
    monthFilter === 0 ? `${yearFilter}` : `${monthNames[monthFilter - 1]} ${yearFilter}`;

  const hasActiveFilters =
    dateFilter !== undefined ||
    customerFilter !== "all" ||
    productFilter !== "" ||
    capacityFilter !== "all" ||
    yearFilter !== new Date().getFullYear() ||
    monthFilter !== new Date().getMonth() + 1;

  const clearFilters = () => {
    setDateFilter(undefined);
    setCustomerFilter("all");
    setProductFilter("");
    setCapacityFilter("all");
    setYearFilter(new Date().getFullYear());
    setMonthFilter(new Date().getMonth() + 1);
  };

  const handleExportExcel = async () => {
    if (sortedOrders.length === 0) return;
    setExporting(true);
    try {
      const XLSX = await import("xlsx");
      const payload = buildVulwachtrijExportPayload(sortedOrders, {
        locationTab,
        periodLabel,
        yearFilter,
        monthFilter,
        dateFilter,
        customerFilter,
        productFilter,
        capacityFilter,
        sortColumn,
        sortDirection,
      });

      const wb = XLSX.utils.book_new();

      // Sheet 1: Filtered & sorted Vulwachtrij rows (clean flat table ready for Excel AutoFilter / PivotTables)
      const wsData = XLSX.utils.json_to_sheet(payload.dataRows);
      wsData["!cols"] = [
        { wch: 13 }, // Datum
        { wch: 14 }, // Locatie
        { wch: 28 }, // Klant
        { wch: 36 }, // Product
        { wch: 11 }, // Aantal
        { wch: 15 }, // Capaciteit (L)
        { wch: 18 }, // Totaal Volume (L)
      ];
      XLSX.utils.book_append_sheet(wb, wsData, "Vulwachtrij");

      // Sheet 2: Active Filter Metadata + Product Totals
      const wsSummary = XLSX.utils.json_to_sheet(payload.summaryRows);
      wsSummary["!cols"] = [{ wch: 28 }, { wch: 36 }];
      XLSX.utils.book_append_sheet(wb, wsSummary, "Filters & Totalen");

      if (payload.productBreakdownRows.length > 0) {
        const wsProducts = XLSX.utils.json_to_sheet(payload.productBreakdownRows);
        wsProducts["!cols"] = [{ wch: 36 }, { wch: 11 }, { wch: 14 }, { wch: 18 }];
        XLSX.utils.book_append_sheet(wb, wsProducts, "Per Product");
      }

      XLSX.writeFile(wb, payload.fileName);
      toast.success(
        `${formatNumber(sortedOrders.length, 0)} regels geëxporteerd naar ${payload.fileName}`
      );
    } catch (err) {
      console.error("Excel export error:", err);
      toast.error("Excel-export mislukt");
    } finally {
      setExporting(false);
    }
  };

  const renderOrderContent = () => (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2">
        <Card className="glass-card">
          <CardHeader>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  <Calendar className="h-5 w-5" />
                  Vulwachtrij – {locationTab === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg"}
                </CardTitle>
                <CardDescription>Productiedata uit de externe bron · alleen-lezen</CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 gap-1.5 border-emerald-600/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
                  onClick={() => void handleExportExcel()}
                  disabled={loading || exporting || sortedOrders.length === 0}
                  title="Download de huidige gefilterde selectie als Excel-bestand (.xlsx)"
                >
                  {exporting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  )}
                  <span>Excel</span>
                  {!loading && sortedOrders.length > 0 && (
                    <span className="text-xs opacity-80 tabular-nums">
                      ({formatNumber(sortedOrders.length, 0)})
                    </span>
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => void fetchOrders(true)}
                  disabled={loading}
                  title="Data herladen"
                >
                  <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                </Button>
                <Filter className="h-4 w-4 text-muted-foreground" />
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-[160px] justify-start text-left font-normal bg-background",
                        !dateFilter && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4 shrink-0" />
                      <span className="truncate">
                        {dateFilter ? format(dateFilter, "dd-MM-yyyy") : "Datum"}
                      </span>
                      {dateFilter && (
                        <span
                          role="button"
                          tabIndex={0}
                          aria-label="Datumfilter wissen"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDateFilter(undefined);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              e.stopPropagation();
                              setDateFilter(undefined);
                            }
                          }}
                          className="ml-auto hover:bg-muted rounded-full p-0.5"
                        >
                          <X className="h-3.5 w-3.5" />
                        </span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 bg-background border shadow-lg z-50" align="start">
                    <CalendarComponent
                      mode="single"
                      selected={dateFilter}
                      onSelect={handleDateSelect}
                      locale={nl}
                      initialFocus
                    />
                  </PopoverContent>
                </Popover>
                <Select
                  value={yearFilter.toString()}
                  onValueChange={(v) => {
                    setYearFilter(parseInt(v, 10));
                    setDateFilter(undefined);
                  }}
                >
                  <SelectTrigger className="w-[100px] bg-background">
                    <SelectValue placeholder="Jaar" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    {availableYears.map((year) => (
                      <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={monthFilter.toString()}
                  onValueChange={(v) => {
                    setMonthFilter(parseInt(v, 10));
                    setDateFilter(undefined);
                  }}
                >
                  <SelectTrigger className="w-[130px] bg-background">
                    <SelectValue placeholder="Maand" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    <SelectItem value="0">Hele jaar</SelectItem>
                    {monthNames.map((name, i) => (
                      <SelectItem key={i + 1} value={(i + 1).toString()}>{name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {hasActiveFilters && (
                  <Button variant="outline" size="sm" className="h-9" onClick={clearFilters}>
                    <X className="h-4 w-4 mr-1" />
                    Wis filters
                  </Button>
                )}
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="rounded-md border">
                <div className="border-b bg-muted/30 p-3">
                  <div className="flex gap-4">
                    {Array.from({ length: 5 }).map((_, i) => (
                      <div key={i} className="h-4 w-20 rounded bg-muted animate-pulse" />
                    ))}
                  </div>
                </div>
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4 p-3 border-b last:border-0">
                    {Array.from({ length: 5 }).map((_, j) => (
                      <div key={j} className="h-4 w-20 rounded bg-muted animate-pulse" />
                    ))}
                  </div>
                ))}
              </div>
            ) : sortedOrders.length === 0 ? (
              <EmptyState
                variant={hasActiveFilters ? "search" : "gascylinder"}
                title="Geen vulorders gevonden"
                description={
                  hasActiveFilters
                    ? "Pas de filters aan."
                    : "Geen productiedata voor deze periode."
                }
                size="md"
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>
                      <div className="space-y-1">
                        <div
                          className="flex items-center cursor-pointer select-none"
                          onClick={() => handleSort("customer_name")}
                        >
                          Klant<SortIcon column="customer_name" />
                        </div>
                        <Select value={customerFilter} onValueChange={(v) => setCustomerFilter(v)}>
                          <SelectTrigger className="h-7 text-xs bg-background w-full">
                            <SelectValue placeholder="Alle" />
                          </SelectTrigger>
                          <SelectContent className="bg-background border shadow-lg z-50 max-h-[300px]">
                            <SelectItem value="all">Alle klanten</SelectItem>
                            {uniqueCustomers.map((customer) => (
                              <SelectItem key={customer} value={customer}>{customer}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </TableHead>
                    <TableHead>
                      <div className="space-y-1">
                        <div
                          className="flex items-center cursor-pointer select-none"
                          onClick={() => handleSort("gas_type")}
                        >
                          Product<SortIcon column="gas_type" />
                        </div>
                        <Input
                          placeholder="Filter..."
                          value={productFilter}
                          onChange={(e) => setProductFilter(e.target.value)}
                          className="h-7 text-xs bg-background w-full"
                        />
                      </div>
                    </TableHead>
                    <TableHead
                      className="cursor-pointer hover:bg-muted/50 select-none align-top pt-3"
                      onClick={() => handleSort("cylinder_count")}
                    >
                      <div className="flex items-center">
                        Aantal<SortIcon column="cylinder_count" />
                      </div>
                    </TableHead>
                    <TableHead>
                      <div className="space-y-1">
                        <div
                          className="flex items-center cursor-pointer select-none"
                          onClick={() => handleSort("cylinder_size")}
                        >
                          Capaciteit<SortIcon column="cylinder_size" />
                        </div>
                        <Select value={capacityFilter} onValueChange={(v) => setCapacityFilter(v)}>
                          <SelectTrigger className="h-7 text-xs bg-background w-full min-w-[95px]">
                            <SelectValue placeholder="Alle" />
                          </SelectTrigger>
                          <SelectContent className="bg-background border shadow-lg z-50 max-h-[300px]">
                            <SelectItem value="all">Alle maten</SelectItem>
                            {uniqueCapacities.map((cap) => (
                              <SelectItem key={cap} value={String(cap)}>
                                {cap} L
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </TableHead>
                    <TableHead
                      className="cursor-pointer hover:bg-muted/50 select-none align-top pt-3"
                      onClick={() => handleSort("scheduled_date")}
                    >
                      <div className="flex items-center">
                        Datum<SortIcon column="scheduled_date" />
                      </div>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sortedOrders.slice(0, visibleCount).map((order) => {
                    const displayPressure = hasPressureBadge(order.gas_type)
                      ? order.pressure
                      : null;
                    return (
                      <TableRow key={order.id}>
                        <TableCell className="font-medium">{order.customer_name}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <div
                              className="w-3 h-3 rounded-full flex-shrink-0"
                              style={{ backgroundColor: getGasColor(order.gas_type, "#6b7280") }}
                            />
                            <span>{order.gas_type}</span>
                            {displayPressure === 300 && (
                              <Badge
                                variant="outline"
                                className="h-5 px-1.5 text-[11px] font-semibold tabular-nums border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                              >
                                300 bar
                              </Badge>
                            )}
                            {displayPressure === 200 && (
                              <Badge
                                variant="outline"
                                className="h-5 px-1.5 text-[11px] font-medium tabular-nums border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky"
                              >
                                200 bar
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="tabular-nums">{order.cylinder_count}</TableCell>
                        <TableCell className="tabular-nums">
                          {order.cylinder_size > 0 ? `${order.cylinder_size} L` : "–"}
                        </TableCell>
                        <TableCell className="tabular-nums">
                          {formatDisplayDate(order.scheduled_date)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
            {!loading && sortedOrders.length > visibleCount && (
              <div className="mt-4 flex items-center justify-between border-t pt-3 text-xs text-muted-foreground">
                <span>
                  Toont {formatNumber(visibleCount, 0)} van {formatNumber(sortedOrders.length, 0)} vulorders
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setVisibleCount((c) => c + 200)}
                >
                  Toon 200 meer ({formatNumber(sortedOrders.length - visibleCount, 0)} resterend)
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Stats sidebar */}
      <div className="space-y-6">
        <Card className="glass-card">
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <Cylinder className="h-5 w-5" />
              Samenvatting
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <span className="text-muted-foreground text-xs">Regels</span>
                <p className="font-medium text-lg">{formatNumber(sortedOrders.length, 0)}</p>
              </div>
              <div className="text-center p-3 rounded-lg bg-muted/50">
                <span className="text-muted-foreground text-xs">Cilinders</span>
                <p className="font-medium text-lg">{formatNumber(totalCylinderCount)}</p>
              </div>
            </div>
            <Button
              variant="outline"
              className="w-full gap-2 border-emerald-600/35 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10"
              onClick={() => void handleExportExcel()}
              disabled={loading || exporting || sortedOrders.length === 0}
            >
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              )}
              Download selectie als Excel ({formatNumber(sortedOrders.length, 0)})
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Cylinder className="h-5 w-5 text-orange-500" />
            Gascilinders Vulling
          </h2>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <p className="text-sm text-muted-foreground">{periodLabel}</p>
            <Badge variant="secondary" className="text-xs">
              {formatNumber(sortedOrders.length)} regels
            </Badge>
            <Badge variant="outline" className="text-xs">
              {formatNumber(totalCylinderCount)} cilinders
            </Badge>
          </div>
        </div>
      </div>

      {showLocationTabs ? (
        <Tabs
          value={locationTab}
          onValueChange={(v) => setLocationTab(v as LocationTab)}
          className="w-full"
        >
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="sol_emmen" className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              SOL Emmen
              <Badge variant="secondary" className="ml-1 text-xs">{emmenCount}</Badge>
            </TabsTrigger>
            <TabsTrigger value="sol_tilburg" className="flex items-center gap-2">
              <MapPin className="h-4 w-4" />
              SOL Tilburg
              <Badge variant="secondary" className="ml-1 text-xs">{tilburgCount}</Badge>
            </TabsTrigger>
          </TabsList>
          <TabsContent value={locationTab} className="mt-6">
            {renderOrderContent()}
          </TabsContent>
        </Tabs>
      ) : (
        <div className="mt-6">
          <div className="flex items-center gap-2 mb-4">
            <MapPin className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">
              {locationTab === "sol_emmen" ? "SOL Emmen" : "SOL Tilburg"}
            </span>
            <Badge variant="secondary" className="text-xs">
              {sortedOrders.length} regels
            </Badge>
          </div>
          {renderOrderContent()}
        </div>
      )}
    </div>
  );
}
