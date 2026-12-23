import { REPORT_COLORS } from "@/lib/reportPresentation";
import { ReportExcelButton, ReportSlot, ReportYearScopeToggle, useInsideReportHeader, useReportExportAll } from "./ReportHeader";
import { reportChange as excelChange } from "@/lib/reportPresentation";
import { reportChange } from "@/lib/reportPresentation";
import { calculatePercentageChange, mapProductionLocation, matchesPressureFilter, ytdCutoffIso, type PressureFilter } from "@/lib/productionMetrics";
import { fetchCachedGasTypes, fetchCachedProductiePeriodAgg } from "@/lib/productieReportCache";
import { cn, normalizeDatum } from "@/lib/utils";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, TrendingUp, TrendingDown, Minus, Cylinder, Snowflake, Award, AlertTriangle, X, Filter, Users, Building2, Ruler, Sparkles, Calendar, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { GasTypeMultiSelect } from "./GasTypeMultiSelect";
import { CustomerMultiSelect } from "./CustomerMultiSelect";
import { CylinderSizeMultiSelect } from "./CylinderSizeMultiSelect";
import { CumulativeYearChart } from "./CumulativeYearChart";
import { CumulativeGasTypeChart } from "./CumulativeGasTypeChart";
import { getGasColor } from "@/constants/gasColors";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { isItalyOrderedProduct } from "@/lib/fillPlanItaly";
import { supabase } from "@/integrations/supabase/client";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  LineChart,
  Line,
  AreaChart,
  Area,
  ReferenceLine,
  Cell,
} from "recharts";

interface MonthlyData {
  month: number;
  monthName: string;
  currentYear: number;
  previousYear: number;
  change: number;
  changePercent: number;
}

interface YearlyTotals {
  currentYear: number;
  previousYear: number;
  change: number;
  changePercent: number;
}

interface GasTypeMonthlyData {
  gas_type_id: string;
  gas_type_name: string;
  gas_type_color: string;
  months: number[];
  total: number;
}

interface GasTypeYearComparison {
  gas_type_id: string;
  gas_type_name: string;
  gas_type_color: string;
  currentYear: number;
  previousYear: number;
  change: number;
  changePercent: number;
  rankDelta?: number; // positive = moved up, negative = moved down
}

interface MonthlyGasTypeChartData {
  monthName: string;
  month: number;
  [key: string]: number | string; // Dynamic keys for each gas type
}

interface CustomerComparison {
  customer_id: string | null;
  customer_name: string;
  currentCylinders: number;
  previousCylinders: number;
  cylinderChange: number;
  cylinderChangePercent: number;
  currentDryIce: number;
  previousDryIce: number;
  dryIceChange: number;
  dryIceChangePercent: number;
}

interface CylinderSizeComparison {
  cylinder_size: string;
  currentYear: number;
  previousYear: number;
  change: number;
  changePercent: number;
}

const MONTH_NAMES = [
  "Jan", "Feb", "Mrt", "Apr", "Mei", "Jun",
  "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"
];

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

interface YearComparisonReportProps {
  location?: ProductionLocation;
  hideDigital?: boolean;
  onHideDigitalChange?: (value: boolean) => void;
  hideExternal?: boolean;
  onHideExternalChange?: (value: boolean) => void;
  pressureFilter?: PressureFilter;
  periodYear?: number;
  periodYtd?: boolean;
}

interface MonthlyCustomerCylinderData {
  month: number;
  customer_id: string | null;
  customer_name: string;
  total_cylinders: number;
}

const COMPARISON_SECTIONS = [
  { value: "totaal", label: "Totaal" },
  { value: "product", label: "Per product" },
  { value: "maand", label: "Per maand" },
  { value: "klant", label: "Per klant" },
] as const;
type ComparisonSection = (typeof COMPARISON_SECTIONS)[number]["value"];

export const YearComparisonReport = React.memo(function YearComparisonReport({ location = "all", hideDigital: externalHideDigital, onHideDigitalChange, hideExternal: externalHideExternal, onHideExternalChange, pressureFilter = "all", periodYear, periodYtd }: YearComparisonReportProps) {
  const showDryIce = location !== "sol_tilburg";
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedYear, setSelectedYear] = useState<number>(periodYear ?? new Date().getFullYear());
  const [ytdMode, setYtdMode] = useState<boolean>((periodYear ?? new Date().getFullYear()) === new Date().getFullYear() && (periodYtd ?? true));
  const [rawCurrentRows, setRawCurrentRows] = useState<any[]>([]);
  const [rawPreviousRows, setRawPreviousRows] = useState<any[]>([]);
  const [dryIceData, setDryIceData] = useState<MonthlyData[]>([]);
  const [dryIceTotals, setDryIceTotals] = useState<YearlyTotals | null>(null);
  const [availableYears, setAvailableYears] = useState<number[]>([]);
  const [highlightSignificant, setHighlightSignificant] = useState(false);
  const [gasTypes, setGasTypes] = useState<{ id: string; name: string; color: string; is_digital?: boolean; is_external?: boolean }[]>([]);
  const [selectedGasTypes, setSelectedGasTypes] = useState<string[]>([]);
  const [customerSortBy, setCustomerSortBy] = useState<"cylinders" | "dryIce" | "total">("total");
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);

  // Cylinder size filter state
  const [selectedCylinderSizes, setSelectedCylinderSizes] = useState<string[]>([]);
  const hideDigital = externalHideDigital ?? false;
  const inHeader = useInsideReportHeader();
  const [section, setSection] = useState<ComparisonSection>("totaal");
  const exportAll = useReportExportAll();
  const showSection = (value: ComparisonSection) => exportAll || section === value;
  const setHideDigital = (val: boolean) => onHideDigitalChange?.(val);
  const hideExternal = externalHideExternal ?? false;
  const setHideExternal = (val: boolean) => onHideExternalChange?.(val);
  const { config: italyConfig } = useItalyProductsSetting();

  const hasDigitalTypes = useMemo(() => {
    return gasTypes.some((gt: any) => gt.is_digital);
  }, [gasTypes]);
  const hasExternalTypes = useMemo(() => {
    return gasTypes.some((gt: any) => gt.is_external);
  }, [gasTypes]);

  const digitalGasTypeIds = useMemo(() => {
    const set = new Set<string>();
    for (const gt of gasTypes) {
      if ((gt as any).is_digital) {
        if (gt.id) set.add(gt.id);
        if (gt.name) set.add(gt.name);
      }
    }
    return set;
  }, [gasTypes]);
  const externalGasTypeIds = useMemo(() => {
    const set = new Set<string>();
    for (const gt of gasTypes) {
      if ((gt as any).is_external) {
        if (gt.id) set.add(gt.id);
        if (gt.name) set.add(gt.name);
      }
    }
    return set;
  }, [gasTypes]);
  const isSignificantGrowth = (percent: number) => percent > 10 || percent < -10;

  const getRowMonth = useCallback((row: any): number | null => {
    const raw = row.Datum;
    if (!raw) return null;
    const iso = typeof raw === "string" && raw.includes("T") ? raw.substring(0, 10) : String(raw);
    if (!iso || iso.length < 7) return null;
    const m = parseInt(iso.substring(5, 7), 10);
    return Number.isFinite(m) && m >= 1 && m <= 12 ? m : null;
  }, []);
  const getRowProduct = useCallback((row: any): string => String(row.Product || "Onbekend"), []);
  const getRowCustomer = useCallback((row: any): string => String(row.Klant || "Onbekend"), []);
  const getRowSize = useCallback((row: any): string => {
    if (row.Capaciteit == null || row.Capaciteit === "") return "Onbekend";
    const num = Number(row.Capaciteit);
    return Number.isFinite(num) && num > 0 ? `${num}L` : `${row.Capaciteit}L`;
  }, []);

  // 1. Bronfilter (Digitaal, Extern besteld & Vuldruk uit ReportHeader)
  const isRowAllowedBySource = useCallback(
    (row: any) => {
      const prod = getRowProduct(row);
      if (hideDigital && digitalGasTypeIds.has(prod)) return false;
      if (
        hideExternal &&
        (externalGasTypeIds.has(prod) || isItalyOrderedProduct(prod, italyConfig))
      ) {
        return false;
      }
      if (!matchesPressureFilter(row, pressureFilter)) return false;
      return true;
    },
    [hideDigital, hideExternal, pressureFilter, digitalGasTypeIds, externalGasTypeIds, italyConfig, getRowProduct],
  );

  const scopedCurrentRows = useMemo(
    () => rawCurrentRows.filter(isRowAllowedBySource),
    [rawCurrentRows, isRowAllowedBySource],
  );
  const scopedPreviousRows = useMemo(
    () => rawPreviousRows.filter(isRowAllowedBySource),
    [rawPreviousRows, isRowAllowedBySource],
  );

  // 2. Keuzelijsten voor de 3 filterdropdowns rechtstreeks uit de werkelijke rapportdata
  const gasTypeFilterOptions = useMemo(() => {
    const counts = new Map<string, { current: number; previous: number }>();
    for (const row of scopedCurrentRows) {
      const p = getRowProduct(row);
      const entry = counts.get(p) || { current: 0, previous: 0 };
      entry.current += Number(row.Aantal) || 0;
      counts.set(p, entry);
    }
    for (const row of scopedPreviousRows) {
      const p = getRowProduct(row);
      const entry = counts.get(p) || { current: 0, previous: 0 };
      entry.previous += Number(row.Aantal) || 0;
      counts.set(p, entry);
    }
    return Array.from(counts.entries()).map(([name, c]) => ({
      id: name,
      name,
      color: getGasColor(name, "#004B86"),
      count: c.current,
    }));
  }, [scopedCurrentRows, scopedPreviousRows, getRowProduct]);

  const cylinderSizeFilterOptions = useMemo(() => {
    const counts = new Map<string, { liters: number | null; current: number }>();
    const addRow = (row: any, isCurrent: boolean) => {
      const label = getRowSize(row);
      const num = Number(row.Capaciteit);
      const liters = Number.isFinite(num) && num > 0 ? num : null;
      const entry = counts.get(label) || { liters, current: 0 };
      if (isCurrent) entry.current += Number(row.Aantal) || 0;
      counts.set(label, entry);
    };
    for (const row of scopedCurrentRows) addRow(row, true);
    for (const row of scopedPreviousRows) addRow(row, false);
    return Array.from(counts.entries()).map(([name, info]) => ({
      id: name,
      name,
      capacity_liters: info.liters,
      count: info.current,
    }));
  }, [scopedCurrentRows, scopedPreviousRows, getRowSize]);

  const customerFilterOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of scopedCurrentRows) {
      const c = getRowCustomer(row);
      counts.set(c, (counts.get(c) || 0) + (Number(row.Aantal) || 0));
    }
    for (const row of scopedPreviousRows) {
      const c = getRowCustomer(row);
      if (!counts.has(c)) counts.set(c, 0);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({
      id: null,
      name,
      count,
    }));
  }, [scopedCurrentRows, scopedPreviousRows, getRowCustomer]);

  // 3. Gecombineerde kruisfiltering over Product + Cilindergrootte + Klant voor ALLE tabbladen
  const matchesCrossFilters = useCallback(
    (row: any) => {
      if (selectedGasTypes.length > 0 && !selectedGasTypes.includes(getRowProduct(row))) {
        return false;
      }
      if (selectedCylinderSizes.length > 0 && !selectedCylinderSizes.includes(getRowSize(row))) {
        return false;
      }
      if (selectedCustomers.length > 0 && !selectedCustomers.includes(getRowCustomer(row))) {
        return false;
      }
      return true;
    },
    [selectedGasTypes, selectedCylinderSizes, selectedCustomers, getRowProduct, getRowSize, getRowCustomer],
  );

  const activeCurrentRows = useMemo(
    () => scopedCurrentRows.filter(matchesCrossFilters),
    [scopedCurrentRows, matchesCrossFilters],
  );
  const activePreviousRows = useMemo(
    () => scopedPreviousRows.filter(matchesCrossFilters),
    [scopedPreviousRows, matchesCrossFilters],
  );

  const digitalPhysicalSplit = useMemo(() => {
    let digital = 0;
    let physical = 0;
    for (const row of rawCurrentRows) {
      const prod = getRowProduct(row);
      if (
        hideExternal &&
        (externalGasTypeIds.has(prod) || isItalyOrderedProduct(prod, italyConfig))
      ) {
        continue;
      }
      if (!matchesCrossFilters(row)) continue;
      const qty = Number(row.Aantal) || 0;
      if (digitalGasTypeIds.has(prod)) digital += qty;
      else physical += qty;
    }
    const total = digital + physical;
    return {
      digital,
      physical,
      total,
      digitalPercent: total > 0 ? Math.round((digital / total) * 100) : 0,
      physicalPercent: total > 0 ? Math.round((physical / total) * 100) : 0,
    };
  }, [rawCurrentRows, hideExternal, externalGasTypeIds, italyConfig, matchesCrossFilters, digitalGasTypeIds, getRowProduct]);

  const {
    filteredCylinderDataByCustomer,
    filteredCylinderTotalsByCustomer,
    gasTypeComparison,
    filteredGasTypeData,
    filteredMonthlyGasTypeData,
    gasTypeInfo,
    cylinderSizeComparison,
    filteredCylinderSizeComparison,
    customerComparison,
    filteredCustomerComparison,
  } = useMemo(() => {
    const aggMonths = (rows: any[]) => {
      const monthMap = new Map<number, number>();
      for (const row of rows) {
        const m = getRowMonth(row);
        if (!m) continue;
        monthMap.set(m, (monthMap.get(m) || 0) + (Number(row.Aantal) || 0));
      }
      return Array.from(monthMap.entries()).map(([month, total_value]) => ({
        month,
        total_value,
      }));
    };

    const aggGasTypes = (rows: any[]) => {
      const map = new Map<string, { month: number; name: string; total: number }>();
      for (const row of rows) {
        const month = getRowMonth(row);
        if (!month) continue;
        const name = getRowProduct(row);
        const key = `${month}::${name}`;
        const existing = map.get(key) || { month, name, total: 0 };
        existing.total += Number(row.Aantal) || 0;
        map.set(key, existing);
      }
      return Array.from(map.values()).map((v) => ({
        month: v.month,
        gas_type_id: v.name,
        gas_type_name: v.name,
        gas_type_color: getGasColor(v.name, "#8b5cf6"),
        total_cylinders: v.total,
      }));
    };

    const aggSizes = (rows: any[]) => {
      const map = new Map<string, { month: number; size: string; total: number }>();
      for (const row of rows) {
        const month = getRowMonth(row);
        if (!month) continue;
        const size = getRowSize(row);
        const key = `${month}::${size}`;
        const existing = map.get(key) || { month, size, total: 0 };
        existing.total += Number(row.Aantal) || 0;
        map.set(key, existing);
      }
      return Array.from(map.values()).map((v) => ({
        month: v.month,
        cylinder_size: v.size,
        total_cylinders: v.total,
      }));
    };

    const aggCustomers = (rows: any[]) => {
      const map = new Map<string, number>();
      for (const row of rows) {
        const name = getRowCustomer(row);
        map.set(name, (map.get(name) || 0) + (Number(row.Aantal) || 0));
      }
      return Array.from(map.entries()).map(([customer_name, total_cylinders]) => ({
        customer_id: null as string | null,
        customer_name,
        total_cylinders,
        total_dry_ice_kg: 0,
      }));
    };

    const monthlyCyl = processMonthlyDataFromAggregated(
      aggMonths(activeCurrentRows),
      aggMonths(activePreviousRows),
    );
    const totalsCyl = calculateTotals(monthlyCyl);
    const gasProcessed = processGasTypeData(
      aggGasTypes(activeCurrentRows),
      aggGasTypes(activePreviousRows),
    );
    const sizesProcessed = processCylinderSizeComparison(
      aggSizes(activeCurrentRows),
      aggSizes(activePreviousRows),
    );
    const custProcessed = processCustomerComparison(
      aggCustomers(activeCurrentRows),
      aggCustomers(activePreviousRows),
    );

    return {
      filteredCylinderDataByCustomer: monthlyCyl,
      filteredCylinderTotalsByCustomer: totalsCyl,
      gasTypeComparison: gasProcessed.comparison,
      filteredGasTypeData: gasProcessed.comparison,
      filteredMonthlyGasTypeData: gasProcessed.monthlyData,
      gasTypeInfo: gasProcessed.typeInfo,
      cylinderSizeComparison: sizesProcessed,
      filteredCylinderSizeComparison: sizesProcessed,
      customerComparison: custProcessed,
      filteredCustomerComparison: custProcessed,
    };
  }, [activeCurrentRows, activePreviousRows, getRowMonth, getRowProduct, getRowSize, getRowCustomer]);

  const filteredDryIceTotals = useMemo(() => {
    if (selectedCustomers.length === 0) return dryIceTotals;
    if (!dryIceTotals) return null;
    const currentTotal = filteredCustomerComparison.reduce((sum, c) => sum + c.currentDryIce, 0);
    const previousTotal = filteredCustomerComparison.reduce((sum, c) => sum + c.previousDryIce, 0);
    const change = currentTotal - previousTotal;
    const changePercent = previousTotal > 0 ? ((change / previousTotal) * 100) : (currentTotal > 0 ? 100 : 0);
    return { currentYear: currentTotal, previousYear: previousTotal, change, changePercent };
  }, [dryIceTotals, filteredCustomerComparison, selectedCustomers]);

  const hasActiveFilters =
    selectedGasTypes.length > 0 ||
    selectedCylinderSizes.length > 0 ||
    selectedCustomers.length > 0;
  const activeFilterGroupCount =
    (selectedGasTypes.length > 0 ? 1 : 0) +
    (selectedCylinderSizes.length > 0 ? 1 : 0) +
    (selectedCustomers.length > 0 ? 1 : 0);
  const clearAllFilters = () => {
    setSelectedGasTypes([]);
    setSelectedCylinderSizes([]);
    setSelectedCustomers([]);
  };

  useEffect(() => {
    setYtdMode(selectedYear === new Date().getFullYear() && (periodYtd ?? true));
  }, [selectedYear]);

  // Volg de periodekeuze bovenaan Rapportage
  useEffect(() => {
    if (periodYear != null) setSelectedYear(periodYear);
    if (periodYtd != null) setYtdMode((periodYear ?? new Date().getFullYear()) === new Date().getFullYear() && periodYtd);
  }, [periodYear, periodYtd]);

  useEffect(() => {
    // Generate years from 2024 to current year + 1
    const currentYear = new Date().getFullYear();
    const years: number[] = [];
    for (let y = currentYear + 1; y >= 2024; y--) {
      years.push(y);
    }
    setAvailableYears(years);

    // Fetch gas types metadata (digital / external flags)
    fetchGasTypes();
  }, []);

  const fetchGasTypes = async () => {
    const data = await fetchCachedGasTypes();

    if (data) {
      setGasTypes(data);
    }
  };

  useEffect(() => {
    if (selectedYear) {
      fetchYearComparisonData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedYear, location, ytdMode]);

  const fetchYearComparisonData = async () => {
    setLoading(true);
    setLoadError(false);

    const currentYear = selectedYear;
    const previousYear = selectedYear - 1;
    const locationFilter = location === "all" ? null : location;

    const fetchAllRowsForYear = async (year: number, locationParam: string | null): Promise<any[]> => {
      // YTD: t/m dezelfde kalenderdag als vandaag (niet t/m einde van de huidige maand)
      const rows = await fetchCachedProductiePeriodAgg(
        `${year}-01-01`,
        ytdMode ? ytdCutoffIso(year) : `${year}-12-31`,
      );
      if (!locationParam) return rows;
      return rows.filter((r: any) => mapProductionLocation(r.Locatie) === locationParam);
    };

    try {
      // Fetch rows from Productie for current and previous year in parallel
      const [allCurrentRows, allPreviousRows] = await Promise.all([
        fetchAllRowsForYear(currentYear, locationFilter),
        fetchAllRowsForYear(previousYear, locationFilter),
      ]);

      // YTD-filter: rijen zijn al t/m dezelfde kalenderdag opgehaald; maandfilter als extra zekerheid
      const todayMonth = new Date().getMonth() + 1;
      const currentRows = ytdMode
        ? allCurrentRows.filter(row => { const m = getRowMonth(row); return m !== null && m <= todayMonth; })
        : allCurrentRows;
      const previousRows = ytdMode
        ? allPreviousRows.filter(row => { const m = getRowMonth(row); return m !== null && m <= todayMonth; })
        : allPreviousRows;

      setRawCurrentRows(currentRows);
      setRawPreviousRows(previousRows);

      // Dry ice data still uses the old API (not in Productie)
      const [currentDryIceRes, previousDryIceRes] = await Promise.all([
        api.reports.getMonthlyOrderTotals(currentYear, "dry_ice", locationFilter).then(data => ({ data })).catch(error => ({ data: [], error })),
        api.reports.getMonthlyOrderTotals(previousYear, "dry_ice", locationFilter).then(data => ({ data })).catch(error => ({ data: [], error })),
      ]);

      // Process dry ice data from API results
      const dryIceMonthly = processMonthlyDataFromAggregated(
        currentDryIceRes.data || [],
        previousDryIceRes.data || []
      );
      setDryIceData(dryIceMonthly);
      setDryIceTotals(calculateTotals(dryIceMonthly));
    } catch (err) {
      console.error("Error fetching year comparison data:", err);
      setLoadError(true);
    }

    setLoading(false);
  };

  function processCustomerComparison(
    currentData: { customer_id: string | null; customer_name: string; total_cylinders: number; total_dry_ice_kg: number }[],
    previousData: { customer_id: string | null; customer_name: string; total_cylinders: number; total_dry_ice_kg: number }[]
  ): CustomerComparison[] {
    // Create maps for quick lookup
    const currentMap = new Map<string, { cylinders: number; dryIce: number }>();
    const previousMap = new Map<string, { cylinders: number; dryIce: number }>();

    currentData.forEach(item => {
      const key = item.customer_id || item.customer_name;
      currentMap.set(key, {
        cylinders: Number(item.total_cylinders) || 0,
        dryIce: Number(item.total_dry_ice_kg) || 0
      });
    });

    previousData.forEach(item => {
      const key = item.customer_id || item.customer_name;
      previousMap.set(key, {
        cylinders: Number(item.total_cylinders) || 0,
        dryIce: Number(item.total_dry_ice_kg) || 0
      });
    });

    // Get all unique customer keys
    const allCustomers = new Map<string, string>();
    currentData.forEach(item => {
      const key = item.customer_id || item.customer_name;
      allCustomers.set(key, item.customer_name);
    });
    previousData.forEach(item => {
      const key = item.customer_id || item.customer_name;
      if (!allCustomers.has(key)) {
        allCustomers.set(key, item.customer_name);
      }
    });

    const result: CustomerComparison[] = [];

    allCustomers.forEach((name, key) => {
      const current = currentMap.get(key) || { cylinders: 0, dryIce: 0 };
      const previous = previousMap.get(key) || { cylinders: 0, dryIce: 0 };

      const cylinderChange = current.cylinders - previous.cylinders;
      const cylinderChangePercent = previous.cylinders > 0
        ? ((cylinderChange / previous.cylinders) * 100)
        : (current.cylinders > 0 ? 100 : 0);

      const dryIceChange = current.dryIce - previous.dryIce;
      const dryIceChangePercent = previous.dryIce > 0
        ? ((dryIceChange / previous.dryIce) * 100)
        : (current.dryIce > 0 ? 100 : 0);

      result.push({
        customer_id: key.includes('-') ? key : null,
        customer_name: name,
        currentCylinders: current.cylinders,
        previousCylinders: previous.cylinders,
        cylinderChange,
        cylinderChangePercent,
        currentDryIce: current.dryIce,
        previousDryIce: previous.dryIce,
        dryIceChange,
        dryIceChangePercent
      });
    });

    return result;
  };

  function processCylinderSizeComparison(
    currentData: { month: number; cylinder_size: string; total_cylinders: number }[],
    previousData: { month: number; cylinder_size: string; total_cylinders: number }[]
  ): CylinderSizeComparison[] {
    // Create maps for yearly totals
    const currentYearMap = new Map<string, number>();
    const previousYearMap = new Map<string, number>();

    currentData.forEach(item => {
      if (!item.cylinder_size) return;
      const existing = currentYearMap.get(item.cylinder_size) || 0;
      currentYearMap.set(item.cylinder_size, existing + (Number(item.total_cylinders) || 0));
    });

    previousData.forEach(item => {
      if (!item.cylinder_size) return;
      const existing = previousYearMap.get(item.cylinder_size) || 0;
      previousYearMap.set(item.cylinder_size, existing + (Number(item.total_cylinders) || 0));
    });

    // Get all unique cylinder sizes
    const allSizes = new Set([...currentYearMap.keys(), ...previousYearMap.keys()]);
    const result: CylinderSizeComparison[] = [];

    allSizes.forEach(size => {
      const currentTotal = currentYearMap.get(size) || 0;
      const previousTotal = previousYearMap.get(size) || 0;
      const change = currentTotal - previousTotal;
      const changePercent = previousTotal > 0 ? ((change / previousTotal) * 100) : (currentTotal > 0 ? 100 : 0);

      result.push({
        cylinder_size: size,
        currentYear: currentTotal,
        previousYear: previousTotal,
        change,
        changePercent
      });
    });

    // Sort by current year total descending
    result.sort((a, b) => b.currentYear - a.currentYear);

    return result;
  };

  function processGasTypeData(
    currentData: { month: number; gas_type_id: string; gas_type_name: string; gas_type_color: string; total_cylinders: number }[],
    previousData: { month: number; gas_type_id: string; gas_type_name: string; gas_type_color: string; total_cylinders: number }[]
  ) {
    // Build gas type info map
    const typeInfo = new Map<string, { name: string; color: string }>();

    // Process for yearly comparison
    const currentYearMap = new Map<string, { name: string; color: string; total: number }>();
    const previousYearMap = new Map<string, { name: string; color: string; total: number }>();

    // Build monthly data structures
    const currentMonthlyMap = new Map<number, Map<string, number>>();
    const previousMonthlyMap = new Map<number, Map<string, number>>();

    // Initialize months
    for (let m = 1; m <= 12; m++) {
      currentMonthlyMap.set(m, new Map());
      previousMonthlyMap.set(m, new Map());
    }

    currentData.forEach(item => {
      if (!item.gas_type_id) return;

      // Store type info
      if (!typeInfo.has(item.gas_type_id)) {
        typeInfo.set(item.gas_type_id, {
          name: item.gas_type_name || "Onbekend",
          color: getGasColor(item.gas_type_name || "", item.gas_type_color || "#94a3b8")
        });
      }

      // Yearly totals
      const existing = currentYearMap.get(item.gas_type_id);
      if (existing) {
        existing.total += Number(item.total_cylinders) || 0;
      } else {
        currentYearMap.set(item.gas_type_id, {
          name: item.gas_type_name || "Onbekend",
          color: getGasColor(item.gas_type_name || "", item.gas_type_color || "#94a3b8"),
          total: Number(item.total_cylinders) || 0
        });
      }

      // Monthly data
      const monthMap = currentMonthlyMap.get(item.month);
      if (monthMap) {
        monthMap.set(item.gas_type_id, (monthMap.get(item.gas_type_id) || 0) + Number(item.total_cylinders));
      }
    });

    previousData.forEach(item => {
      if (!item.gas_type_id) return;

      // Store type info
      if (!typeInfo.has(item.gas_type_id)) {
        typeInfo.set(item.gas_type_id, {
          name: item.gas_type_name || "Onbekend",
          color: getGasColor(item.gas_type_name || "", item.gas_type_color || "#94a3b8")
        });
      }

      // Yearly totals
      const existing = previousYearMap.get(item.gas_type_id);
      if (existing) {
        existing.total += Number(item.total_cylinders) || 0;
      } else {
        previousYearMap.set(item.gas_type_id, {
          name: item.gas_type_name || "Onbekend",
          color: getGasColor(item.gas_type_name || "", item.gas_type_color || "#94a3b8"),
          total: Number(item.total_cylinders) || 0
        });
      }

      // Monthly data
      const monthMap = previousMonthlyMap.get(item.month);
      if (monthMap) {
        monthMap.set(item.gas_type_id, (monthMap.get(item.gas_type_id) || 0) + Number(item.total_cylinders));
      }
    });

    // Build yearly comparison
    const allGasTypeIds = new Set([...currentYearMap.keys(), ...previousYearMap.keys()]);
    const comparison: GasTypeYearComparison[] = [];

    allGasTypeIds.forEach(id => {
      const current = currentYearMap.get(id);
      const previous = previousYearMap.get(id);
      const currentTotal = current?.total || 0;
      const previousTotal = previous?.total || 0;
      const change = currentTotal - previousTotal;
      const changePercent = previousTotal > 0 ? ((change / previousTotal) * 100) : (currentTotal > 0 ? 100 : 0);

      comparison.push({
        gas_type_id: id,
        gas_type_name: current?.name || previous?.name || "Onbekend",
        gas_type_color: current?.color || previous?.color || "#94a3b8",
        currentYear: currentTotal,
        previousYear: previousTotal,
        change,
        changePercent
      });
    });

    // Compute rank deltas: rank by previousYear first, then by currentYear
    const prevRanked = [...comparison].sort((a, b) => b.previousYear - a.previousYear);
    const prevRankMap = new Map<string, number>();
    prevRanked.forEach((gt, idx) => prevRankMap.set(gt.gas_type_id, idx + 1));

    comparison.sort((a, b) => b.currentYear - a.currentYear);

    comparison.forEach((gt, idx) => {
      const currentRank = idx + 1;
      const prevRank = prevRankMap.get(gt.gas_type_id);
      gt.rankDelta = prevRank !== undefined ? prevRank - currentRank : undefined;
    });

    // Build monthly chart data
    const currentMonthlyData: MonthlyGasTypeChartData[] = [];
    const previousMonthlyData: MonthlyGasTypeChartData[] = [];

    for (let m = 1; m <= 12; m++) {
      const currentEntry: MonthlyGasTypeChartData = {
        monthName: MONTH_NAMES[m - 1],
        month: m
      };
      const previousEntry: MonthlyGasTypeChartData = {
        monthName: MONTH_NAMES[m - 1],
        month: m
      };

      allGasTypeIds.forEach(id => {
        currentEntry[id] = currentMonthlyMap.get(m)?.get(id) || 0;
        previousEntry[id] = previousMonthlyMap.get(m)?.get(id) || 0;
      });

      currentMonthlyData.push(currentEntry);
      previousMonthlyData.push(previousEntry);
    }

    return {
      comparison,
      monthlyData: { current: currentMonthlyData, previous: previousMonthlyData },
      typeInfo
    };
  };

  function processMonthlyDataFromAggregated(
    currentData: { month: number; total_value: number }[],
    previousData: { month: number; total_value: number }[]
  ): MonthlyData[] {
    const monthlyData: MonthlyData[] = [];

    // Create lookup maps for quick access
    const currentMap = new Map(currentData.map(d => [d.month, Number(d.total_value) || 0]));
    const previousMap = new Map(previousData.map(d => [d.month, Number(d.total_value) || 0]));

    for (let month = 1; month <= 12; month++) {
      const currentValue = currentMap.get(month) || 0;
      const previousValue = previousMap.get(month) || 0;
      const change = currentValue - previousValue;
      const changePercent = previousValue > 0 ? ((change / previousValue) * 100) : (currentValue > 0 ? 100 : 0);

      monthlyData.push({
        month,
        monthName: MONTH_NAMES[month - 1],
        currentYear: currentValue,
        previousYear: previousValue,
        change,
        changePercent
      });
    }

    return monthlyData;
  };

  function calculateTotals(monthlyData: MonthlyData[]): YearlyTotals {
    const currentYear = monthlyData.reduce((sum, m) => sum + m.currentYear, 0);
    const previousYear = monthlyData.reduce((sum, m) => sum + m.previousYear, 0);
    const change = currentYear - previousYear;
    const changePercent = previousYear > 0 ? ((change / previousYear) * 100) : (currentYear > 0 ? 100 : 0);

    return { currentYear, previousYear, change, changePercent };
  };

  const getGrowthHighlights = (data: MonthlyData[]) => {
    // Filter months with data (at least one of the years has values)
    const validMonths = data.filter(m => m.previousYear > 0);

    if (validMonths.length === 0) {
      return { best: null, worst: null };
    }

    const sorted = [...validMonths].sort((a, b) => b.changePercent - a.changePercent);
    return {
      best: sorted[0],
      worst: sorted[sorted.length - 1]
    };
  };

  const getTrendIcon = (changePercent: number) => {
    if (changePercent > 5) return <TrendingUp className="h-4 w-4 text-success" />;
    if (changePercent < -5) return <TrendingDown className="h-4 w-4 text-destructive" />;
    return <Minus className="h-4 w-4 text-muted-foreground" />;
  };

  const getChangeColor = (changePercent: number) => {
    if (changePercent > 5) return "text-success";
    if (changePercent < -5) return "text-destructive";
    return "text-muted-foreground";
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (loadError) return <div role="alert" className="border border-destructive/40 rounded-lg p-4 text-sm text-destructive">De rapportgegevens konden niet volledig worden geladen. Wijzig de periode om opnieuw te laden; ontbrekende gegevens zijn niet nul.</div>;

  return (
    <div className="space-y-6">
      {/* Year Selector */}
      <ReportSlot name="period">
        <p className={inHeader ? undefined : "text-sm text-muted-foreground"}>
          {selectedYear} t.o.v. {selectedYear - 1}
          {ytdMode ? ` · 1 jan t/m ${new Date().toLocaleString("nl-NL", { day: "numeric", month: "long" })} in beide jaren` : " · hele jaren"}
        </p>
      </ReportSlot>
      <Card>
        {!inHeader && (
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">Jaarvergelijking</CardTitle>
          </CardHeader>
        )}
        <CardContent className={cn("space-y-4", inHeader && "pt-4")}>
          <div className={cn("flex flex-wrap items-center gap-4", inHeader && "hidden")}>
            <div className="flex items-center gap-2">
              <ReportSlot name="controls">
              <Select value={selectedYear.toString()} onValueChange={(v) => setSelectedYear(parseInt(v))}>
                <SelectTrigger className="w-28 h-9" aria-label="Jaar">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {availableYears.map(year => (
                    <SelectItem key={year} value={year.toString()}>
                      {year}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ReportYearScopeToggle ytd={ytdMode} onChange={setYtdMode} />
              </ReportSlot>
              <ReportSlot name="actions">
                <ReportExcelButton
                  filename={`jaarvergelijking-${selectedYear}${ytdMode ? "-tm-vandaag" : ""}.xlsx`}
                  getData={() => ({
                    title: `Jaarvergelijking ${selectedYear} t.o.v. ${selectedYear - 1}`,
                    subtitle: `Cilinders per maand | ${ytdMode ? "1 jan t/m vandaag in beide jaren" : "hele jaren"}`,
                    columns: [
                      { header: "Maand", key: "maand", width: 14 },
                      { header: String(selectedYear), key: "huidig", width: 12 },
                      { header: String(selectedYear - 1), key: "vorig", width: 12 },
                      { header: "Verschil", key: "verschil", width: 12 },
                      { header: "Verschil (%)", key: "procent", width: 14 },
                    ],
                    rows: filteredCylinderDataByCustomer.map((row) => ({
                      maand: row.monthName,
                      huidig: row.currentYear,
                      vorig: row.previousYear,
                      verschil: row.currentYear - row.previousYear,
                      procent: excelChange(row.currentYear, row.previousYear),
                    })),
                  })}
                />
              </ReportSlot>
            </div>
          </div>

          {/* Verduidelijkt filterpaneel */}
          <div className="space-y-3 rounded-lg border bg-slate-100/65 p-3.5 dark:bg-muted/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Filter className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
                  Cilindervergelijking filteren
                </span>
                <span className="text-xs text-muted-foreground">
                  Geldt tegelijk voor Totaal, Per product, Per maand en Per klant
                </span>
              </div>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearAllFilters}
                  className="h-7 gap-1.5 bg-background text-xs font-medium"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Alle filters wissen ({activeFilterGroupCount})
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Product / Gas Type Filter */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  1. Product / gastype
                </Label>
                <GasTypeMultiSelect
                  gasTypes={gasTypeFilterOptions}
                  selectedGasTypes={selectedGasTypes}
                  onSelectionChange={setSelectedGasTypes}
                  placeholder="Alle producten / gastypes"
                  className="w-full"
                />
              </div>

              {/* Cylinder Size Filter */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  2. Inhoud / cilindergrootte
                </Label>
                <CylinderSizeMultiSelect
                  cylinderSizes={cylinderSizeFilterOptions}
                  selectedCylinderSizes={selectedCylinderSizes}
                  onSelectionChange={setSelectedCylinderSizes}
                  placeholder="Alle groottes (cilinders & bundels)"
                  className="w-full"
                />
              </div>

              {/* Customer Filter */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  3. Klant
                </Label>
                <CustomerMultiSelect
                  customers={customerFilterOptions}
                  selectedCustomers={selectedCustomers}
                  onSelectionChange={setSelectedCustomers}
                  placeholder="Alle klanten"
                  className="w-full"
                />
              </div>
            </div>

            {/* Actieve filterchips + direct resultaat */}
            {hasActiveFilters && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-muted-foreground">
                    Actief:
                  </span>
                  {selectedGasTypes.map((gt) => (
                    <span
                      key={`chip-gt-${gt}`}
                      className="inline-flex items-center gap-1 rounded-full border border-sol-blue/35 bg-sol-blue/10 px-2.5 py-0.5 font-medium text-sol-blue dark:border-sol-sky/40 dark:bg-sol-sky/15 dark:text-sol-sky"
                    >
                      Product: {gt}
                      <button
                        type="button"
                        aria-label={`Verwijder productfilter ${gt}`}
                        onClick={() =>
                          setSelectedGasTypes((prev) =>
                            prev.filter((x) => x !== gt),
                          )
                        }
                        className="ml-0.5 rounded-full p-0.5 hover:bg-sol-blue/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {selectedCylinderSizes.map((sz) => (
                    <span
                      key={`chip-sz-${sz}`}
                      className="inline-flex items-center gap-1 rounded-full border border-sol-blue/35 bg-sol-blue/10 px-2.5 py-0.5 font-medium text-sol-blue dark:border-sol-sky/40 dark:bg-sol-sky/15 dark:text-sol-sky"
                    >
                      Inhoud: {sz}
                      <button
                        type="button"
                        aria-label={`Verwijder groottefilter ${sz}`}
                        onClick={() =>
                          setSelectedCylinderSizes((prev) =>
                            prev.filter((x) => x !== sz),
                          )
                        }
                        className="ml-0.5 rounded-full p-0.5 hover:bg-sol-blue/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                  {selectedCustomers.map((cust) => (
                    <span
                      key={`chip-cust-${cust}`}
                      className="inline-flex items-center gap-1 rounded-full border border-sol-blue/35 bg-sol-blue/10 px-2.5 py-0.5 font-medium text-sol-blue dark:border-sol-sky/40 dark:bg-sol-sky/15 dark:text-sol-sky"
                    >
                      Klant: {cust}
                      <button
                        type="button"
                        aria-label={`Verwijder klantfilter ${cust}`}
                        onClick={() =>
                          setSelectedCustomers((prev) =>
                            prev.filter((x) => x !== cust),
                          )
                        }
                        className="ml-0.5 rounded-full p-0.5 hover:bg-sol-blue/20"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
                {filteredCylinderTotalsByCustomer && (
                  <span className="font-semibold tabular-nums text-foreground">
                    Selectie {selectedYear}:{" "}
                    {formatNumber(
                      filteredCylinderTotalsByCustomer.currentYear,
                      0,
                    )}{" "}
                    cil. (t.o.v.{" "}
                    {formatNumber(
                      filteredCylinderTotalsByCustomer.previousYear,
                      0,
                    )}{" "}
                    in {selectedYear - 1})
                  </span>
                )}
              </div>
            )}
          </div>

        </CardContent>
      </Card>

      <div role="tablist" aria-label="Onderdeel van de jaarvergelijking" className="flex gap-1 overflow-x-auto border-b">
        {COMPARISON_SECTIONS.map((item) => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={section === item.value}
            onClick={() => setSection(item.value)}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors",
              section === item.value ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {item.label}
          </button>
        ))}
      </div>
      {showSection("totaal") && (<>
      {/* Digital t.o.v. Physical Summary */}
      {hasDigitalTypes && digitalPhysicalSplit.total > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="shadow-sm border-primary/20">
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cylinder className="h-4 w-4 text-primary" />
                  <div>
                    <p className="text-sm text-muted-foreground">Fysieke cilinders ({selectedYear})</p>
                    <p className="text-xl font-bold">{formatNumber(digitalPhysicalSplit.physical, 0)}</p>
                  </div>
                </div>
                <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20">
                  {digitalPhysicalSplit.physicalPercent}%
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-border">
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-muted-foreground" />
                  <div>
                    <p className="text-sm text-muted-foreground">Digitale cilinders ({selectedYear})</p>
                    <p className="text-xl font-bold">{formatNumber(digitalPhysicalSplit.digital, 0)}</p>
                  </div>
                </div>
                <Badge variant="secondary" className="bg-muted text-muted-foreground border-border">
                  {digitalPhysicalSplit.digitalPercent}%
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <p className="text-sm text-muted-foreground">‘T/m vandaag’ vergelijkt beide jaren t/m dezelfde kalenderdag als vandaag; met ‘Heel jaar’ vergelijk je de volledige kalenderjaren. Bovenstaande filters werken door in alle vier de onderdelen (Totaal, Per product, Per maand en Per klant).</p>
      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Cylinder Totals */}
        <Card className="border-primary/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex flex-wrap items-center gap-2">
              Cilinders {ytdMode ? "totaal t/m vandaag" : "jaartotaal"}
              {hideDigital && hasDigitalTypes && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-border text-muted-foreground bg-muted font-normal">
                  Alleen fysiek
                </Badge>
              )}
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary">
                  {selectedGasTypes.length === 1 ? selectedGasTypes[0] : `${selectedGasTypes.length} producten`}
                </Badge>
              )}
              {selectedCylinderSizes.length > 0 && (
                <Badge variant="secondary">
                  {selectedCylinderSizes.join(", ")}
                </Badge>
              )}
              {selectedCustomers.length > 0 && (
                <Badge variant="secondary">
                  {selectedCustomers.length === 1 ? selectedCustomers[0] : `${selectedCustomers.length} klanten`}
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {filteredCylinderTotalsByCustomer && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">{selectedYear}</p>
                    <p className="text-2xl font-bold">{formatNumber(filteredCylinderTotalsByCustomer.currentYear, 0)}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">{selectedYear - 1}</p>
                    <p className="text-2xl font-bold text-muted-foreground">{formatNumber(filteredCylinderTotalsByCustomer.previousYear, 0)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {getTrendIcon(filteredCylinderTotalsByCustomer.changePercent)}
                  <span className={`font-medium ${getChangeColor(filteredCylinderTotalsByCustomer.changePercent)}`}>
                    {filteredCylinderTotalsByCustomer.change >= 0 ? "+" : ""}{formatNumber(filteredCylinderTotalsByCustomer.change, 0)}
                  </span>
                  <Badge variant={filteredCylinderTotalsByCustomer.changePercent >= 0 ? "default" : "destructive"}>
                    {reportChange(filteredCylinderTotalsByCustomer.currentYear, filteredCylinderTotalsByCustomer.previousYear)}
                  </Badge>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {showDryIce && (
          <Card className="border-dryice/20">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                Droogijs {ytdMode ? "totaal t/m vandaag" : "jaartotaal"} (kg)
                {selectedCustomers.length > 0 && (
                  <Badge variant="secondary" className="ml-2">
                    {selectedCustomers.length} klant(en) gefilterd
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {filteredDryIceTotals && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-sm text-muted-foreground">{selectedYear}</p>
                      <p className="text-2xl font-bold">{formatNumber(filteredDryIceTotals.currentYear, 0)}</p>
                    </div>
                    <div>
                      <p className="text-sm text-muted-foreground">{selectedYear - 1}</p>
                      <p className="text-2xl font-bold text-muted-foreground">{formatNumber(filteredDryIceTotals.previousYear, 0)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {getTrendIcon(filteredDryIceTotals.changePercent)}
                    <span className={`font-medium ${getChangeColor(filteredDryIceTotals.changePercent)}`}>
                      {filteredDryIceTotals.change >= 0 ? "+" : ""}{formatNumber(filteredDryIceTotals.change, 0)} kg
                    </span>
                    <Badge variant={filteredDryIceTotals.changePercent >= 0 ? "default" : "destructive"}>
                      {reportChange(filteredDryIceTotals.currentYear, filteredDryIceTotals.previousYear)}
                    </Badge>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Cumulative Year Charts */}
      <div className={`grid grid-cols-1 ${showDryIce ? 'xl:grid-cols-2' : ''} gap-6`}>
        <CumulativeYearChart type="cylinders" location={location} hideDigital={hideDigital} hideExternal={hideExternal} pressureFilter={pressureFilter} />
        {showDryIce && <CumulativeYearChart type="dryIce" location={location} />}
      </div>

      </>)}
      {showSection("product") && (<>
      {/* Cumulative Gas Type Chart */}
      <CumulativeGasTypeChart location={location ?? "all"} hideDigital={hideDigital} hideExternal={hideExternal} pressureFilter={pressureFilter} />

      </>)}
      {showSection("totaal") && (<>
      {/* Growth Highlights Summary */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            Grootste stijgers en dalers
            {hasActiveFilters && (
              <Badge variant="secondary" className="ml-2">
                Gefilterd
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            Beste en slechtste maanden qua groei t.o.v. {selectedYear - 1}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Cylinder Highlights */}
            <div className="space-y-4">
              <h4 className="font-medium flex items-center gap-2">
                Cilinders
                {selectedGasTypes.length > 0 && (
                  <span className="text-xs text-muted-foreground">({selectedGasTypes.length} gastype(s))</span>
                )}
                {selectedCustomers.length > 0 && (
                  <span className="text-xs text-muted-foreground">({selectedCustomers.length} klant(en))</span>
                )}
              </h4>
              {(() => {
                const highlights = getGrowthHighlights(filteredCylinderDataByCustomer);
                const bestIsNegative = highlights.best && highlights.best.changePercent < 0;
                return (
                  <div className="grid grid-cols-2 gap-3">
                    {/* Best Month */}
                    <div className={`p-3 rounded-lg ${bestIsNegative ? "bg-warning/10 border border-warning/20" : "bg-success/10 border border-success/20"}`}>
                      <div className={`flex items-center gap-1.5 mb-1 ${bestIsNegative ? "text-warning" : "text-success"}`}>
                        <TrendingUp className="h-4 w-4" />
                        <span className="text-xs font-medium">{bestIsNegative ? "Kleinste daling" : "Beste maand"}</span>
                      </div>
                      {highlights.best ? (
                        <>
                          <p className="text-lg font-bold">{highlights.best.monthName}</p>
                          <p className={`text-sm ${bestIsNegative ? "text-warning" : "text-success"}`}>
                            {reportChange(highlights.best.currentYear, highlights.best.previousYear)}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatNumber(highlights.best.currentYear, 0)} t.o.v. {formatNumber(highlights.best.previousYear, 0)}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground italic">Geen data beschikbaar</p>
                      )}
                    </div>
                    {/* Worst Month */}
                    <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20">
                      <div className="flex items-center gap-1.5 text-destructive mb-1">
                        <TrendingDown className="h-4 w-4" />
                        <span className="text-xs font-medium">Zwakste maand</span>
                      </div>
                      {highlights.worst ? (
                        <>
                          <p className="text-lg font-bold">{highlights.worst.monthName}</p>
                          <p className="text-sm text-destructive">
                            {reportChange(highlights.worst.currentYear, highlights.worst.previousYear)}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatNumber(highlights.worst.currentYear, 0)} t.o.v. {formatNumber(highlights.worst.previousYear, 0)}
                          </p>
                        </>
                      ) : (
                        <p className="text-sm text-muted-foreground italic">Geen data beschikbaar</p>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Dry Ice Highlights */}
            {showDryIce && (
              <div className="space-y-4">
                <h4 className="font-medium flex items-center gap-2">
                  Droogijs
                </h4>
                {(() => {
                  const highlights = getGrowthHighlights(dryIceData);
                  const bestIsNegative = highlights.best && highlights.best.changePercent < 0;
                  return (
                    <div className="grid grid-cols-2 gap-3">
                      {/* Best Month */}
                      <div className={`p-3 rounded-lg ${bestIsNegative ? "bg-warning/10 border border-warning/20" : "bg-success/10 border border-success/20"}`}>
                        <div className={`flex items-center gap-1.5 mb-1 ${bestIsNegative ? "text-warning" : "text-success"}`}>
                          <TrendingUp className="h-4 w-4" />
                          <span className="text-xs font-medium">{bestIsNegative ? "Kleinste daling" : "Beste maand"}</span>
                        </div>
                        {highlights.best ? (
                          <>
                            <p className="text-lg font-bold">{highlights.best.monthName}</p>
                            <p className={`text-sm ${bestIsNegative ? "text-warning" : "text-success"}`}>
                              {reportChange(highlights.best.currentYear, highlights.best.previousYear)}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {formatNumber(highlights.best.currentYear, 0)} kg t.o.v. {formatNumber(highlights.best.previousYear, 0)} kg
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground italic">Geen data beschikbaar</p>
                        )}
                      </div>
                      {/* Worst Month */}
                      <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20">
                        <div className="flex items-center gap-1.5 text-destructive mb-1">
                          <TrendingDown className="h-4 w-4" />
                          <span className="text-xs font-medium">Zwakste maand</span>
                        </div>
                        {highlights.worst ? (
                          <>
                            <p className="text-lg font-bold">{highlights.worst.monthName}</p>
                            <p className="text-sm text-destructive">
                              {reportChange(highlights.worst.currentYear, highlights.worst.previousYear)}
                            </p>
                            <p className="text-xs text-muted-foreground mt-1">
                              {formatNumber(highlights.worst.currentYear, 0)} kg t.o.v. {formatNumber(highlights.worst.previousYear, 0)} kg
                            </p>
                          </>
                        ) : (
                          <p className="text-sm text-muted-foreground italic">Geen data beschikbaar</p>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      </>)}
      {showSection("product") && (<>
      {/* Gas Type Year Comparison */}
      {gasTypeComparison.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Cilinders per gastype
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selectedGasTypes.length} gefilterd
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Jaarvergelijking {selectedYear} t.o.v. {selectedYear - 1} per gastype
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              // Filter gas type comparison based on selected gas types and digital filter
              let filteredGasTypeComparison = filteredGasTypeData;
              if (hideDigital) {
                filteredGasTypeComparison = filteredGasTypeComparison.filter(gt => !digitalGasTypeIds.has(gt.gas_type_id));
              }
              if (selectedGasTypes.length > 0) {
                filteredGasTypeComparison = filteredGasTypeComparison.filter(gt => selectedGasTypes.includes(gt.gas_type_id));
              }

              if (filteredGasTypeComparison.length === 0) {
                return (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <Cylinder className="h-8 w-8 mb-2 opacity-40" />
                    <p className="text-sm">Geen data voor geselecteerde gastypes</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Bar Chart */}
                  <div>
                    <ResponsiveContainer width="100%" height={300}>
                      <BarChart
                        data={filteredGasTypeComparison}
                        layout="vertical"
                        margin={{ left: 80 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis type="number" className="text-xs" />
                        <YAxis
                          type="category"
                          dataKey="gas_type_name"
                          className="text-xs"
                          width={75}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            border: "1px solid hsl(var(--border))",
                            boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                            backgroundColor: "hsl(var(--background))",
                            padding: "10px 14px",
                            fontSize: "13px"
                          }}
                          formatter={(value: number, name: string) => [
                            formatNumber(value, 0),
                            name === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()
                          ]}
                        />
                        <Legend
                          formatter={(value) => value === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()}
                        />
                        <Bar dataKey="previousYear" name="previousYear" fill={REPORT_COLORS.previous} radius={[0, 4, 4, 0]} />
                        <Bar dataKey="currentYear" name="currentYear" radius={[0, 4, 4, 0]}>
                          {filteredGasTypeComparison.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.gas_type_color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Details Table */}
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-muted-foreground mb-3">
                      Overzicht per gastype
                    </div>
                    <div className="space-y-2 max-h-[280px] overflow-y-auto">
                      {filteredGasTypeComparison.map((gasType) => (
                        <div
                          key={gasType.gas_type_id}
                          className={`flex items-center justify-between p-3 rounded-lg border bg-card/50 ${gasType.changePercent <= -30 ? "border-destructive/40 bg-destructive/5" : ""}`}
                        >
                          <div className="flex items-center gap-3">
                            <div
                              className="w-3 h-3 rounded-full flex-shrink-0"
                              style={{ backgroundColor: gasType.gas_type_color }}
                            />
                            <span className="font-medium">{gasType.gas_type_name}</span>
                            {digitalGasTypeIds.has(gasType.gas_type_id) && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0 border-border text-muted-foreground bg-muted">ⓓ</Badge>
                            )}
                            {gasType.changePercent <= -30 && (
                              <Badge variant="destructive" className="text-[9px] px-1.5 py-0 gap-0.5">
                                <AlertTriangle className="h-2.5 w-2.5" />
                                Groot verlies
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-sm">
                            {gasType.rankDelta !== undefined && gasType.rankDelta !== 0 && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${gasType.rankDelta > 0 ? "text-success bg-success/10" : "text-destructive bg-destructive/10"}`}
                                title={`Rang: ${gasType.rankDelta > 0 ? `+${gasType.rankDelta} plekken gestegen` : `${gasType.rankDelta} plekken gedaald`} t.o.v. ${selectedYear - 1}`}
                              >
                                {gasType.rankDelta > 0 ? `↑${gasType.rankDelta}` : `↓${Math.abs(gasType.rankDelta)}`}
                              </span>
                            )}
                            <div className="text-right">
                              <div className="font-medium">{formatNumber(gasType.currentYear, 0)}</div>
                              <div className="text-xs text-muted-foreground">
                                t.o.v. {formatNumber(gasType.previousYear, 0)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 min-w-[80px] justify-end">
                              {getTrendIcon(gasType.changePercent)}
                              <Badge
                                variant={gasType.changePercent >= 0 ? "default" : "destructive"}
                                className="text-xs"
                              >
                                {reportChange(gasType.currentYear, gasType.previousYear)}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Cylinder Size Year Comparison */}
      {cylinderSizeComparison.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Cilinders per cilindergrootte
              {selectedCylinderSizes.length > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selectedCylinderSizes.length} gefilterd
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Jaarvergelijking {selectedYear} t.o.v. {selectedYear - 1} per cilindergrootte
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              if (filteredCylinderSizeComparison.length === 0) {
                return (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <Ruler className="h-8 w-8 mb-2 opacity-40" />
                    <p className="text-sm">Geen data voor geselecteerde cilindergroottes</p>
                  </div>
                );
              }

              return (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Bar Chart */}
                  <div>
                    <ResponsiveContainer width="100%" height={Math.max(300, filteredCylinderSizeComparison.length * 40)}>
                      <BarChart
                        data={filteredCylinderSizeComparison}
                        layout="vertical"
                        margin={{ left: 80 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis type="number" className="text-xs" />
                        <YAxis
                          type="category"
                          dataKey="cylinder_size"
                          className="text-xs"
                          width={75}
                        />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            border: "1px solid hsl(var(--border))",
                            boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                            backgroundColor: "hsl(var(--background))",
                            padding: "10px 14px",
                            fontSize: "13px"
                          }}
                          formatter={(value: number, name: string) => [
                            formatNumber(value, 0),
                            name === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()
                          ]}
                        />
                        <Legend
                          formatter={(value) => value === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()}
                        />
                        <Bar dataKey="previousYear" name="previousYear" fill={REPORT_COLORS.previous} radius={[0, 4, 4, 0]} />
                        <Bar dataKey="currentYear" name="currentYear" fill={REPORT_COLORS.current} radius={[0, 4, 4, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Details Table */}
                  <div className="space-y-2">
                    <div className="text-sm font-medium text-muted-foreground mb-3">
                      Overzicht per cilindergrootte
                    </div>
                    <div className="space-y-2 max-h-[380px] overflow-y-auto">
                      {filteredCylinderSizeComparison.map((size) => (
                        <div
                          key={size.cylinder_size}
                          className="flex items-center justify-between p-3 rounded-lg border bg-card/50"
                        >
                          <div className="flex items-center gap-3">
                            <Ruler className="h-4 w-4 text-primary" />
                            <span className="font-medium">{size.cylinder_size}</span>
                          </div>
                          <div className="flex items-center gap-4 text-sm">
                            <div className="text-right">
                              <div className="font-medium">{formatNumber(size.currentYear, 0)}</div>
                              <div className="text-xs text-muted-foreground">
                                t.o.v. {formatNumber(size.previousYear, 0)}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 min-w-[80px] justify-end">
                              {getTrendIcon(size.changePercent)}
                              <Badge
                                variant={size.changePercent >= 0 ? "default" : "destructive"}
                                className="text-xs"
                              >
                                {reportChange(size.currentYear, size.previousYear)}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Combined Year Comparison per Gas Type */}
      {gasTypeComparison.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Gecombineerde jaarvergelijking per gastype
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selectedGasTypes.length} gefilterd
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Beide jaren naast elkaar per gastype — {selectedYear} t.o.v. {selectedYear - 1}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              // Get all gas type IDs to display
              const displayGasTypes = selectedGasTypes.length > 0
                ? gasTypeComparison.filter(gt => selectedGasTypes.includes(gt.gas_type_id))
                : gasTypeComparison;

              if (displayGasTypes.length === 0) {
                return (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <Cylinder className="h-8 w-8 mb-2 opacity-40" />
                    <p className="text-sm">Geen data voor geselecteerde gastypes</p>
                  </div>
                );
              }

              // Build combined data for grouped bar chart
              const combinedData = displayGasTypes.map(gasType => ({
                name: gasType.gas_type_name,
                color: gasType.gas_type_color,
                currentYear: gasType.currentYear,
                previousYear: gasType.previousYear,
                changePercent: gasType.changePercent
              }));

              return (
                <div className="space-y-6">
                  {/* Combined Grouped Bar Chart */}
                  <ResponsiveContainer width="100%" height={350}>
                    <BarChart data={combinedData} margin={{ bottom: 60 }}>
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis
                        dataKey="name"
                        className="text-xs"
                        angle={-45}
                        textAnchor="end"
                        height={80}
                        interval={0}
                      />
                      <YAxis className="text-xs" tickFormatter={(value) => formatNumber(value, 0)} />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "10px",
                          border: "1px solid hsl(var(--border))",
                          boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                          backgroundColor: "hsl(var(--background))",
                          padding: "10px 14px",
                          fontSize: "13px"
                        }}
                        formatter={(value: number, name: string) => [
                          formatNumber(value, 0),
                          name === "currentYear" ? `${selectedYear}` : `${selectedYear - 1}`
                        ]}
                        labelFormatter={(label) => label}
                      />
                      <Legend
                        formatter={(value) => value === "currentYear" ? `${selectedYear}` : `${selectedYear - 1}`}
                        verticalAlign="top"
                      />
                      <Bar
                        dataKey="previousYear"
                        name="previousYear"
                        fill={REPORT_COLORS.previous}
                        radius={[4, 4, 0, 0]}
                      />
                      <Bar
                        dataKey="currentYear"
                        name="currentYear"
                        radius={[4, 4, 0, 0]}
                      >
                        {combinedData.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>

                  {/* Growth Summary per Gas Type */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3">
                    {displayGasTypes.map((gasType) => (
                      <div
                        key={gasType.gas_type_id}
                        className={`p-3 rounded-lg border bg-card/50 text-center relative ${gasType.changePercent <= -30 ? "border-destructive/40 bg-destructive/5" : ""}`}
                      >
                        {gasType.rankDelta !== undefined && gasType.rankDelta !== 0 && (
                          <span
                            className={`absolute top-1.5 right-1.5 text-[9px] font-bold px-1 py-0.5 rounded leading-none ${gasType.rankDelta > 0 ? "text-success bg-success/15" : "text-destructive bg-destructive/15"}`}
                          >
                            {gasType.rankDelta > 0 ? `↑${gasType.rankDelta}` : `↓${Math.abs(gasType.rankDelta)}`}
                          </span>
                        )}
                        {gasType.changePercent <= -30 && (
                          <span className="absolute top-1.5 left-1.5 text-[9px] text-destructive" title="Groot verlies (>30%)">
                            <AlertTriangle className="h-3 w-3" />
                          </span>
                        )}
                        <div
                          className="w-3 h-3 rounded-full mx-auto mb-2"
                          style={{ backgroundColor: gasType.gas_type_color }}
                        />
                        <p className="text-xs font-medium truncate mb-1">{gasType.gas_type_name}</p>
                        <div className="flex items-center justify-center gap-1">
                          {getTrendIcon(gasType.changePercent)}
                          <span className={`text-sm font-bold ${getChangeColor(gasType.changePercent)}`}>
                            {reportChange(gasType.currentYear, gasType.previousYear)}
                          </span>
                        </div>
                        <div className="text-[10px] text-muted-foreground mt-1">
                          {formatNumber(gasType.currentYear, 0)} t.o.v. {formatNumber(gasType.previousYear, 0)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* Monthly Gas Type Breakdown */}
      {gasTypeComparison.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Maandoverzicht per gastype
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selectedGasTypes.length} gefilterd
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Cilinders per maand uitgesplitst per gastype — {selectedYear} t.o.v. {selectedYear - 1}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {(() => {
              // Get all gas type IDs to display
              const displayGasTypes = selectedGasTypes.length > 0
                ? gasTypeComparison.filter(gt => selectedGasTypes.includes(gt.gas_type_id))
                : gasTypeComparison;

              if (displayGasTypes.length === 0) {
                return (
                  <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                    <Cylinder className="h-8 w-8 mb-2 opacity-40" />
                    <p className="text-sm">Geen data voor geselecteerde gastypes</p>
                  </div>
                );
              }

              return (
                <div className="space-y-6">
                  {/* Current Year Chart */}
                  <div>
                    <h4 className="text-sm font-medium mb-3">{selectedYear}</h4>
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={filteredMonthlyGasTypeData.current}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="monthName" className="text-xs" />
                        <YAxis className="text-xs" tickFormatter={(value) => formatNumber(value, 0)} />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            border: "1px solid hsl(var(--border))",
                            boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                            backgroundColor: "hsl(var(--background))",
                            padding: "10px 14px",
                            fontSize: "13px"
                          }}
                          formatter={(value: number, name: string) => {
                            const info = gasTypeInfo.get(name);
                            return [formatNumber(value, 0), info?.name || name];
                          }}
                        />
                        <Legend
                          formatter={(value) => {
                            const info = gasTypeInfo.get(value);
                            return info?.name || value;
                          }}
                        />
                        {displayGasTypes.map((gasType) => (
                          <Bar
                            key={gasType.gas_type_id}
                            dataKey={gasType.gas_type_id}
                            name={gasType.gas_type_id}
                            stackId="a"
                            fill={gasType.gas_type_color}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  {/* Previous Year Chart */}
                  <div>
                    <h4 className="text-sm font-medium mb-3">{selectedYear - 1}</h4>
                    <ResponsiveContainer width="100%" height={250}>
                      <BarChart data={filteredMonthlyGasTypeData.previous}>
                        <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                        <XAxis dataKey="monthName" className="text-xs" />
                        <YAxis className="text-xs" tickFormatter={(value) => formatNumber(value, 0)} />
                        <Tooltip
                          contentStyle={{
                            borderRadius: "10px",
                            border: "1px solid hsl(var(--border))",
                            boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                            backgroundColor: "hsl(var(--background))",
                            padding: "10px 14px",
                            fontSize: "13px"
                          }}
                          formatter={(value: number, name: string) => {
                            const info = gasTypeInfo.get(name);
                            return [formatNumber(value, 0), info?.name || name];
                          }}
                        />
                        <Legend
                          formatter={(value) => {
                            const info = gasTypeInfo.get(value);
                            return info?.name || value;
                          }}
                        />
                        {displayGasTypes.map((gasType) => (
                          <Bar
                            key={gasType.gas_type_id}
                            dataKey={gasType.gas_type_id}
                            name={gasType.gas_type_id}
                            stackId="a"
                            fill={gasType.gas_type_color}
                          />
                        ))}
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      </>)}
      {showSection("maand") && (<>
      {/* Monthly Comparison Charts */}
      <div className="grid grid-cols-1 gap-6">
        {/* Cylinder Monthly Comparison */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Cilinders per maand
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary" className="ml-2">
                  {selectedGasTypes.length} gastype(s) gefilterd
                </Badge>
              )}
            </CardTitle>
            <CardDescription>
              Vergelijking {selectedYear} t.o.v. {selectedYear - 1}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={filteredCylinderDataByCustomer}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="monthName" className="text-xs" />
                <YAxis className="text-xs" tickFormatter={(value) => formatNumber(value, 0)} />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid hsl(var(--border))",
                    boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                    backgroundColor: "hsl(var(--background))",
                    padding: "10px 14px",
                    fontSize: "13px"
                  }}
                  formatter={(value: number, name: string) => [
                    formatNumber(value, 0),
                    name === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()
                  ]}
                />
                <Legend
                  formatter={(value) => value === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()}
                />
                <Bar dataKey="previousYear" name="previousYear" fill={REPORT_COLORS.previous} radius={[4, 4, 0, 0]} />
                <Bar dataKey="currentYear" name="currentYear" fill={REPORT_COLORS.current} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Dry Ice Monthly Comparison */}
        {showDryIce && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                Droogijs per maand (kg)
              </CardTitle>
              <CardDescription>
                Vergelijking {selectedYear} t.o.v. {selectedYear - 1}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={dryIceData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="monthName" className="text-xs" />
                  <YAxis className="text-xs" tickFormatter={(value) => formatNumber(value, 0)} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))'
                    }}
                    formatter={(value: number, name: string) => [
                      formatNumber(value, 0) + " kg",
                      name === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()
                    ]}
                  />
                  <Legend
                    formatter={(value) => value === "currentYear" ? selectedYear.toString() : (selectedYear - 1).toString()}
                  />
                  <Bar dataKey="previousYear" name="previousYear" fill={REPORT_COLORS.previous} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="currentYear" name="currentYear" fill={REPORT_COLORS.dryIce} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Growth Trend Area Chart */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            Groeipercentage per maand
            {hasActiveFilters && (
              <Badge variant="secondary" className="ml-2">
                Gefilterd
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            Procentuele verandering t.o.v. {selectedYear - 1} — boven 0% = groei, onder 0% = daling
          </CardDescription>
        </CardHeader>
        <CardContent>
          {(() => {
            const activeMonths = filteredCylinderDataByCustomer.filter(m => m.previousYear > 0);
            const avgGrowth = activeMonths.length > 0
              ? parseFloat((activeMonths.reduce((s, m) => s + m.changePercent, 0) / activeMonths.length).toFixed(1))
              : null;
            return (
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart
              data={filteredCylinderDataByCustomer.map((c, i) => ({
                monthName: c.monthName,
                cylinders: calculatePercentageChange(c.currentYear, c.previousYear),
                dryIce: calculatePercentageChange(dryIceData[i]?.currentYear ?? 0, dryIceData[i]?.previousYear ?? 0)
              }))}
            >
              <defs>
                <linearGradient id="colorCylinders" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={REPORT_COLORS.current} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={REPORT_COLORS.current} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorDryIce" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={REPORT_COLORS.dryIce} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={REPORT_COLORS.dryIce} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="monthName" className="text-xs" />
              <YAxis
                className="text-xs"
                tickFormatter={(v) => `${v}%`}
                domain={['dataMin - 10', 'dataMax + 10']}
              />
              <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" />
              {avgGrowth !== null && (
                <ReferenceLine
                  y={avgGrowth}
                  stroke={REPORT_COLORS.current}
                  strokeDasharray="5 3"
                  strokeOpacity={0.6}
                  label={{ value: `Gem: ${avgGrowth >= 0 ? "+" : ""}${avgGrowth}%`, fill: REPORT_COLORS.current, fontSize: 10, position: "insideTopRight" }}
                />
              )}
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid hsl(var(--border))",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                  backgroundColor: "hsl(var(--background))",
                  padding: "10px 14px",
                  fontSize: "13px"
                }}
                formatter={(value: number, name: string) => [
                  `${value >= 0 ? '+' : ''}${value.toFixed(1)}%`,
                  name
                ]}
                labelFormatter={(label) => `Maand: ${label}`}
              />
              <Legend />
              <Area
                type="monotone"
                dataKey="cylinders"
                name="Cilinders"
                stroke={REPORT_COLORS.current}
                strokeWidth={2}
                fillOpacity={1}
                fill="url(#colorCylinders)"
              />
              {showDryIce && (
                <Area
                  type="monotone"
                  dataKey="dryIce"
                  name="Droogijs"
                  stroke={REPORT_COLORS.dryIce}
                  strokeWidth={2}
                  fillOpacity={1}
                  fill="url(#colorDryIce)"
                />
              )}
            </AreaChart>
          </ResponsiveContainer>
            );
          })()}
        </CardContent>
      </Card>

      {/* Growth Line Chart Detail */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card className="border-primary/20">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center gap-2">
              Cilinders groeitrend
              {selectedGasTypes.length > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5">
                  Gefilterd
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={filteredCylinderDataByCustomer}>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis dataKey="monthName" className="text-xs" tick={{ fontSize: 10 }} />
                <YAxis className="text-xs" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10 }} />
                <ReferenceLine y={0} stroke={REPORT_COLORS.previous} strokeDasharray="3 3" />
                <Tooltip
                  contentStyle={{
                    borderRadius: "10px",
                    border: "1px solid hsl(var(--border))",
                    boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                    backgroundColor: "hsl(var(--background))",
                    padding: "10px 14px",
                    fontSize: "13px"
                  }}
                  formatter={(value: number) => [`${value >= 0 ? '+' : ''}${value.toFixed(1)}%`, 'Groei']}
                />
                <Line
                  type="monotone"
                  dataKey="changePercent"
                  name="Groei %"
                  stroke={REPORT_COLORS.current}
                  strokeWidth={2}
                  dot={{ fill: REPORT_COLORS.current, r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {showDryIce && (
          <Card className="border-dryice/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-base flex items-center gap-2">
                Droogijs groeitrend
              </CardTitle>
            </CardHeader>
            <CardContent>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={dryIceData}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis dataKey="monthName" className="text-xs" tick={{ fontSize: 10 }} />
                  <YAxis className="text-xs" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10 }} />
                  <ReferenceLine y={0} stroke={REPORT_COLORS.previous} strokeDasharray="3 3" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))'
                    }}
                    formatter={(value: number) => [`${value >= 0 ? '+' : ''}${value.toFixed(1)}%`, 'Groei']}
                  />
                  <Line
                    type="monotone"
                    dataKey="changePercent"
                    name="Groei %"
                    stroke={REPORT_COLORS.dryIce}
                    strokeWidth={2}
                    dot={{ fill: REPORT_COLORS.dryIce, r: 4 }}
                    activeDot={{ r: 6 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Monthly Details Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                Maandelijks overzicht
                {(selectedGasTypes.length > 0 || selectedCustomers.length > 0) && (
                  <Badge variant="secondary" className="ml-2">
                    Gefilterd
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>Gedetailleerde vergelijking per maand</CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="highlight-significant"
                checked={highlightSignificant}
                onCheckedChange={setHighlightSignificant}
              />
              <Label htmlFor="highlight-significant" className="text-sm cursor-pointer">
                Markeer volumeverandering groter dan 10%
              </Label>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-3 px-2 font-medium">Maand</th>
                  <th className="text-right py-3 px-2 font-medium" colSpan={3}>Cilinders</th>
                  {showDryIce && <th className="text-right py-3 px-2 font-medium" colSpan={3}>Droogijs (kg)</th>}
                </tr>
                <tr className="border-b text-muted-foreground">
                  <th></th>
                  <th className="text-right py-2 px-2 text-xs">{selectedYear}</th>
                  <th className="text-right py-2 px-2 text-xs">{selectedYear - 1}</th>
                  <th className="text-right py-2 px-2 text-xs">Δ%</th>
                  {showDryIce && (
                    <>
                      <th className="text-right py-2 px-2 text-xs">{selectedYear}</th>
                      <th className="text-right py-2 px-2 text-xs">{selectedYear - 1}</th>
                      <th className="text-right py-2 px-2 text-xs">Δ%</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {filteredCylinderDataByCustomer.map((cylinder, i) => {
                  const dryIce = dryIceData[i];
                  const cylinderSignificant = isSignificantGrowth(cylinder.changePercent);
                  const dryIceSignificant = isSignificantGrowth(dryIce?.changePercent || 0);
                  const rowHighlight = highlightSignificant && (cylinderSignificant || (showDryIce && dryIceSignificant));

                  return (
                    <tr
                      key={cylinder.month}
                      className={`border-b hover:bg-muted/50 transition-colors ${rowHighlight
                        ? cylinderSignificant && cylinder.changePercent > 10 || (showDryIce && dryIceSignificant && (dryIce?.changePercent || 0) > 10)
                          ? "bg-success/10"
                          : "bg-destructive/10"
                        : i % 2 === 1 ? "bg-muted/20" : ""
                        }`}
                    >
                      <td className="py-3 px-2 font-medium">
                        {cylinder.monthName}
                        {highlightSignificant && (cylinderSignificant || (showDryIce && dryIceSignificant)) && (
                          <Badge
                            variant={cylinder.changePercent > 10 || (showDryIce && (dryIce?.changePercent || 0) > 10) ? "default" : "destructive"}
                            className="ml-2 text-[10px] px-1.5 py-0"
                          >
                            Significant
                          </Badge>
                        )}
                      </td>
                      <td className={`text-right py-3 px-2 ${highlightSignificant && cylinderSignificant ? "font-semibold" : ""}`}>
                        {formatNumber(cylinder.currentYear, 0)}
                      </td>
                      <td className="text-right py-3 px-2 text-muted-foreground">{formatNumber(cylinder.previousYear, 0)}</td>
                      <td className={`text-right py-3 px-2 ${getChangeColor(cylinder.changePercent)} ${highlightSignificant && cylinderSignificant ? "font-bold" : ""}`}>
                        {reportChange(cylinder.currentYear, cylinder.previousYear)}
                      </td>
                      {showDryIce && (
                        <>
                          <td className={`text-right py-3 px-2 ${highlightSignificant && dryIceSignificant ? "font-semibold" : ""}`}>
                            {formatNumber(dryIce?.currentYear || 0, 0)}
                          </td>
                          <td className="text-right py-3 px-2 text-muted-foreground">{formatNumber(dryIce?.previousYear || 0, 0)}</td>
                          <td className={`text-right py-3 px-2 ${getChangeColor(dryIce?.changePercent || 0)} ${highlightSignificant && dryIceSignificant ? "font-bold" : ""}`}>
                            {reportChange(dryIce?.currentYear ?? 0, dryIce?.previousYear ?? 0)}
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
                {/* Totals row */}
                <tr className="bg-muted/30 font-bold">
                  <td className="py-3 px-2">Totaal</td>
                  <td className="text-right py-3 px-2">{formatNumber(filteredCylinderTotalsByCustomer?.currentYear || 0, 0)}</td>
                  <td className="text-right py-3 px-2 text-muted-foreground">{formatNumber(filteredCylinderTotalsByCustomer?.previousYear || 0, 0)}</td>
                  <td className={`text-right py-3 px-2 ${getChangeColor(filteredCylinderTotalsByCustomer?.changePercent || 0)}`}>
                    {reportChange(filteredCylinderTotalsByCustomer?.currentYear ?? 0, filteredCylinderTotalsByCustomer?.previousYear ?? 0)}
                  </td>
                  {showDryIce && (
                    <>
                      <td className="text-right py-3 px-2">{formatNumber(filteredDryIceTotals?.currentYear || 0, 0)}</td>
                      <td className="text-right py-3 px-2 text-muted-foreground">{formatNumber(filteredDryIceTotals?.previousYear || 0, 0)}</td>
                      <td className={`text-right py-3 px-2 ${getChangeColor(filteredDryIceTotals?.changePercent || 0)}`}>
                        {reportChange(filteredDryIceTotals?.currentYear ?? 0, filteredDryIceTotals?.previousYear ?? 0)}
                      </td>
                    </>
                  )}
                </tr>
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      </>)}
      {showSection("klant") && (<>
      {/* Customer Comparison */}
      {customerComparison.length > 0 && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <CardTitle className="text-lg flex items-center gap-2">
                  Vergelijking per klant
                </CardTitle>
                <CardDescription>
                  Productietotalen per klant — {selectedYear} t.o.v. {selectedYear - 1}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-sm text-muted-foreground">Sorteer op:</Label>
                <Select value={customerSortBy} onValueChange={(v) => setCustomerSortBy(v as "cylinders" | "dryIce" | "total")}>
                  <SelectTrigger className="w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="total">Totaal</SelectItem>
                    <SelectItem value="cylinders">Cilinders</SelectItem>
                    {showDryIce && <SelectItem value="dryIce">Droogijs</SelectItem>}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {(() => {
              // Filter customers based on selection
              const filteredCustomers = selectedCustomers.length === 0
                ? customerComparison
                : customerComparison.filter(c => {
                  const customerKey = c.customer_id || c.customer_name;
                  return selectedCustomers.includes(customerKey);
                });

              // Sort customers based on selected criteria
              const sortedCustomers = [...filteredCustomers].sort((a, b) => {
                switch (customerSortBy) {
                  case "cylinders":
                    return b.currentCylinders - a.currentCylinders;
                  case "dryIce":
                    return b.currentDryIce - a.currentDryIce;
                  case "total":
                  default:
                    return b.currentCylinders - a.currentCylinders;
                }
              });

              // Take top 15 for the chart
              const topCustomers = sortedCustomers.slice(0, 15);

              return (
                <div className="space-y-6">
                  {/* Customer Chart */}
                  <ResponsiveContainer width="100%" height={400}>
                    <BarChart
                      data={topCustomers}
                      layout="vertical"
                      margin={{ left: 120, right: 20 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                      <XAxis type="number" className="text-xs" />
                      <YAxis
                        type="category"
                        dataKey="customer_name"
                        className="text-xs"
                        width={115}
                        tick={{ fontSize: 11 }}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: "10px",
                          border: "1px solid hsl(var(--border))",
                          boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                          backgroundColor: "hsl(var(--background))",
                          padding: "10px 14px",
                          fontSize: "13px"
                        }}
                        formatter={(value: number, name: string) => {
                          const label = name === "currentCylinders" ? `Cilinders ${selectedYear}` :
                            name === "previousCylinders" ? `Cilinders ${selectedYear - 1}` :
                              name === "currentDryIce" ? `Droogijs ${selectedYear} (kg)` :
                                `Droogijs ${selectedYear - 1} (kg)`;
                          return [value.toLocaleString(), label];
                        }}
                      />
                      <Legend
                        formatter={(value) => {
                          if (value === "currentCylinders") return `Cilinders ${selectedYear}`;
                          if (value === "previousCylinders") return `Cilinders ${selectedYear - 1}`;
                          if (value === "currentDryIce") return `Droogijs ${selectedYear}`;
                          if (value === "previousDryIce") return `Droogijs ${selectedYear - 1}`;
                          return value;
                        }}
                      />
                      {customerSortBy !== "dryIce" && (
                        <>
                          <Bar dataKey="previousCylinders" name="previousCylinders" fill={REPORT_COLORS.previous} radius={[0, 4, 4, 0]} />
                          <Bar dataKey="currentCylinders" name="currentCylinders" fill={REPORT_COLORS.current} radius={[0, 4, 4, 0]} />
                        </>
                      )}
                      {customerSortBy !== "cylinders" && showDryIce && (
                        <>
                          <Bar dataKey="previousDryIce" name="previousDryIce" fill={REPORT_COLORS.previous} radius={[0, 4, 4, 0]} />
                          <Bar dataKey="currentDryIce" name="currentDryIce" fill={REPORT_COLORS.dryIce} radius={[0, 4, 4, 0]} />
                        </>
                      )}
                    </BarChart>
                  </ResponsiveContainer>

                  {/* Customer Details Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left py-3 px-2 font-medium">Klant</th>
                          <th className="text-right py-3 px-2 font-medium" colSpan={3}>Cilinders</th>
                          {showDryIce && <th className="text-right py-3 px-2 font-medium" colSpan={3}>Droogijs (kg)</th>}
                        </tr>
                        <tr className="border-b text-muted-foreground">
                          <th></th>
                          <th className="text-right py-2 px-2 text-xs">{selectedYear}</th>
                          <th className="text-right py-2 px-2 text-xs">{selectedYear - 1}</th>
                          <th className="text-right py-2 px-2 text-xs">Δ%</th>
                          {showDryIce && (
                            <>
                              <th className="text-right py-2 px-2 text-xs">{selectedYear}</th>
                              <th className="text-right py-2 px-2 text-xs">{selectedYear - 1}</th>
                              <th className="text-right py-2 px-2 text-xs">Δ%</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {sortedCustomers.map((customer, idx) => {
                          const cylinderSignificant = isSignificantGrowth(customer.cylinderChangePercent);
                          const dryIceSignificant = isSignificantGrowth(customer.dryIceChangePercent);

                          return (
                            <tr
                              key={customer.customer_id || customer.customer_name}
                              className={`border-b hover:bg-muted/50 transition-colors ${idx % 2 === 1 ? "bg-muted/20" : ""}`}
                            >
                              <td className="py-3 px-2 font-medium max-w-[200px] truncate">
                                {customer.customer_name}
                              </td>
                              <td className="text-right py-3 px-2">
                                {customer.currentCylinders.toLocaleString()}
                              </td>
                              <td className="text-right py-3 px-2 text-muted-foreground">
                                {customer.previousCylinders.toLocaleString()}
                              </td>
                              <td className={`text-right py-3 px-2 ${getChangeColor(customer.cylinderChangePercent)}`}>
                                {reportChange(customer.currentCylinders, customer.previousCylinders)}
                                {cylinderSignificant && (
                                  <span className="ml-1">
                                    {customer.cylinderChangePercent > 0 ?
                                      <TrendingUp className="h-3 w-3 inline" /> :
                                      <TrendingDown className="h-3 w-3 inline" />
                                    }
                                  </span>
                                )}
                              </td>
                              {showDryIce && (
                                <>
                                  <td className="text-right py-3 px-2">
                                    {customer.currentDryIce.toLocaleString()}
                                  </td>
                                  <td className="text-right py-3 px-2 text-muted-foreground">
                                    {customer.previousDryIce.toLocaleString()}
                                  </td>
                                  <td className={`text-right py-3 px-2 ${getChangeColor(customer.dryIceChangePercent)}`}>
                                    {reportChange(customer.currentDryIce, customer.previousDryIce)}
                                    {dryIceSignificant && (
                                      <span className="ml-1">
                                        {customer.dryIceChangePercent > 0 ?
                                          <TrendingUp className="h-3 w-3 inline" /> :
                                          <TrendingDown className="h-3 w-3 inline" />
                                        }
                                      </span>
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}
      </>)}
    </div>
  );
});

YearComparisonReport.displayName = "YearComparisonReport";
