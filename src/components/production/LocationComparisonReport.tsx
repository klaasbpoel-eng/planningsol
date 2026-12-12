import React, { useState, useEffect, useMemo, useRef } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Building2, TrendingUp, TrendingDown, Minus, Cylinder, Sparkles, Calendar, RefreshCw, Download } from "lucide-react";
import { api } from "@/lib/api";
import { formatNumber, normalizeDatum } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getGasColor } from "@/constants/gasColors";
import { supabase } from "@/integrations/supabase/client";
import { periodLabel, yearWithYtdSuffix, totalsRowLabel } from "@/lib/periodLabels";
import { calculatePercentageChange, mapProductionLocation } from "@/lib/productionMetrics";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
  LabelList,
  LineChart,
  Line,
} from "recharts";

const MONTH_NAMES = [
  "Jan", "Feb", "Mrt", "Apr", "Mei", "Jun",
  "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"
];

interface MonthlyLocationData {
  monthName: string;
  month: number;
  emmen: number;
  tilburg: number;
  total: number;
}

interface GasTypeLocationData {
  gas_type_name: string;
  gas_type_color: string;
  gas_type_id?: string;
  is_digital?: boolean;
  emmen: number;
  tilburg: number;
  total: number;
  emmen_prev?: number;
  tilburg_prev?: number;
  total_prev?: number;
  emmen_months?: number[];
  tilburg_months?: number[];
  emmen_months_prev?: number[];
  tilburg_months_prev?: number[];
  /** Volledig voorgaand kalenderjaar (los van YTD), ter referentie. */
  emmen_prev_full?: number;
  tilburg_prev_full?: number;
  total_prev_full?: number;
}

interface LocationComparisonReportProps {
  hideDigital?: boolean;
  hideExternal?: boolean;
  onHideDigitalChange?: (value: boolean) => void;
  /** Jaar uit de periodekeuze bovenaan Rapportage (stuurt de jaarselectie). */
  periodYear?: number;
  /** YTD (true) of heel kalenderjaar (false), volgend uit de periodekeuze. */
  periodYtd?: boolean;
}

export const LocationComparisonReport = React.memo(function LocationComparisonReport({ hideDigital: externalHideDigital, onHideDigitalChange, hideExternal = false, periodYear, periodYtd }: LocationComparisonReportProps) {
  const hideDigital = externalHideDigital ?? false;
  const setHideDigital = (val: boolean) => onHideDigitalChange?.(val);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [exporting, setExporting] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);

  const exportPDF = async () => {
    setExporting(true);
    try {
      const { generateLocationComparisonPDF } = await import("@/utils/generateLocationComparisonPDF");
      await generateLocationComparisonPDF({
        year: selectedYear,
        ytdMode,
        showComparison,
        hideDigital,
        hideExternal,
        months: displayMonthlyData,
        prevMonths: prevDisplayData,
        gasTypes: filteredGasTypeData,
        emmenTotal: filteredEmmenTotal,
        tilburgTotal: filteredTilburgTotal,
      });
    } catch (e) {
      console.error("PDF export failed", e);
    } finally {
      setExporting(false);
    }
  };
  const currentYear = new Date().getFullYear();
  const todayMonth = new Date().getMonth() + 1;
  const [selectedYear, setSelectedYear] = useState<number>(periodYear ?? currentYear);
  const [ytdMode, setYtdMode] = useState<boolean>((periodYear ?? currentYear) === currentYear && (periodYtd ?? true));
  const [showComparison, setShowComparison] = useState<boolean>(true);
  const [monthlyData, setMonthlyData] = useState<MonthlyLocationData[]>([]);
  const [prevMonthlyData, setPrevMonthlyData] = useState<MonthlyLocationData[]>([]);
  const [gasTypeData, setGasTypeData] = useState<GasTypeLocationData[]>([]);
  const [emmenTotal, setEmmenTotal] = useState(0);
  const [tilburgTotal, setTilburgTotal] = useState(0);
  const [hasDigitalTypes, setHasDigitalTypes] = useState(false);

  const availableYears = useMemo(() => {
    const years: number[] = [];
    for (let y = currentYear + 1; y >= 2024; y--) years.push(y);
    return years;
  }, []);

  // Auto-enable YTD when switching to current year (tenzij de periodekeuze 'heel jaar' is)
  useEffect(() => {
    setYtdMode(selectedYear === currentYear && (periodYtd ?? true));
  }, [selectedYear]);

  // Volg de periodekeuze bovenaan Rapportage (bijv. 'Dit jaar' vs 'Heel jaar')
  useEffect(() => {
    if (periodYear != null) setSelectedYear(periodYear);
    if (periodYtd != null) setYtdMode((periodYear ?? currentYear) === currentYear && periodYtd);
  }, [periodYear, periodYtd]);

  useEffect(() => {
    fetchData();
  }, [selectedYear, hideDigital, hideExternal, ytdMode]);

  const fetchData = async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const fetchYearDailyRows = async (year: number): Promise<any[]> => {
        const { data, error } = await (supabase as any).rpc("get_productie_daily_agg", {
          p_from: `${year}-01-01`,
          p_to: `${year}-12-31`,
        });
        if (error) throw error;
        return (data as any[]) || [];
      };

      // Helper: get month from a Datum field
      const getRowMonth = (row: any): number | null => {
        const raw = row.Datum;
        if (!raw) return null;
        const iso = normalizeDatum(raw);
        if (!iso || iso.length < 7) return null;
        return parseInt(iso.substring(5, 7));
      };

      // Fetch daily-aggregated rows for current + previous year in just 2 RPC calls instead of 80+ paginated calls
      const prevYear = selectedYear - 1;
      const [currAllRows, prevAllRows, gasTypes] = await Promise.all([
        fetchYearDailyRows(selectedYear),
        fetchYearDailyRows(prevYear),
        api.gasTypes.getAllIncludingInactive(),
      ]);

      const emmenRowsRaw = currAllRows.filter((r: any) => mapProductionLocation(r.Locatie) === "sol_emmen");
      const tilburgRowsRaw = currAllRows.filter((r: any) => mapProductionLocation(r.Locatie) === "sol_tilburg");
      const emmenRowsPrevRaw = prevAllRows.filter((r: any) => mapProductionLocation(r.Locatie) === "sol_emmen");
      const tilburgRowsPrevRaw = prevAllRows.filter((r: any) => mapProductionLocation(r.Locatie) === "sol_tilburg");

      const cutoffMonthDay = `${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`;
      const excludedNames = new Set((gasTypes || []).filter((type: any) => (hideDigital && type.is_digital) || (hideExternal && type.is_external)).map((type: any) => type.name));
      const throughYtdDay = (rows: any[], year: number) => rows.filter(row => {
        if (excludedNames.has(row.Product)) return false;
        if (!ytdMode) return true;
        const iso = normalizeDatum(row.Datum);
        return iso !== "" && iso <= `${year}-${cutoffMonthDay}`;
      });
      const emmenRows = throughYtdDay(emmenRowsRaw, selectedYear);
      const tilburgRows = throughYtdDay(tilburgRowsRaw, selectedYear);
      const emmenRowsPrev = throughYtdDay(emmenRowsPrevRaw, prevYear);
      const tilburgRowsPrev = throughYtdDay(tilburgRowsPrevRaw, prevYear);
      const digitalNames = new Set<string>((gasTypes || []).filter((type: any) => type.is_digital).map((type: any) => String(type.name)));

      // Volledig voorgaand jaar per product (niet afgekapt op de YTD-dag), ter referentie
      const prevFullMap = new Map<string, { emmen: number; tilburg: number }>();
      const addPrevFull = (rows: any[], loc: "emmen" | "tilburg") => {
        for (const row of rows) {
          if (excludedNames.has(row.Product)) continue;
          const name = row.Product || "Onbekend";
          const ex = prevFullMap.get(name) || { emmen: 0, tilburg: 0 };
          ex[loc] += Number(row.Aantal) || 0;
          prevFullMap.set(name, ex);
        }
      };
      addPrevFull(emmenRowsPrevRaw, "emmen");
      addPrevFull(tilburgRowsPrevRaw, "tilburg");

      // Aggregate monthly totals per location
      const buildMonthlyMap = (rows: any[]): Map<number, number> => {
        const m = new Map<number, number>();
        for (const row of rows) {
          const month = getRowMonth(row);
          if (!month) continue;
          m.set(month, (m.get(month) || 0) + (Number(row.Aantal) || 0));
        }
        return m;
      };

      const emmenMap = buildMonthlyMap(emmenRows);
      const tilburgMap = buildMonthlyMap(tilburgRows);
      const emmenMapPrev = buildMonthlyMap(emmenRowsPrev);
      const tilburgMapPrev = buildMonthlyMap(tilburgRowsPrev);

      const monthly: MonthlyLocationData[] = MONTH_NAMES.map((name, idx) => {
        const m = idx + 1;
        const e = emmenMap.get(m) || 0;
        const t = tilburgMap.get(m) || 0;
        return { monthName: name, month: m, emmen: e, tilburg: t, total: e + t };
      });
      const monthlyPrev: MonthlyLocationData[] = MONTH_NAMES.map((name, idx) => {
        const m = idx + 1;
        const e = emmenMapPrev.get(m) || 0;
        const t = tilburgMapPrev.get(m) || 0;
        return { monthName: name, month: m, emmen: e, tilburg: t, total: e + t };
      });
      setMonthlyData(monthly);
      setPrevMonthlyData(monthlyPrev);
      setEmmenTotal(monthly.reduce((s, m) => s + m.emmen, 0));
      setTilburgTotal(monthly.reduce((s, m) => s + m.tilburg, 0));

      setHasDigitalTypes(digitalNames.size > 0);

      // Aggregate gas type totals per location, per month
      const buildGasMap = (rows: any[], loc: "emmen" | "tilburg"): Map<string, { emmen: number; tilburg: number; emmenMonths: number[]; tilburgMonths: number[] }> => {
        const gasMap = new Map<string, { emmen: number; tilburg: number; emmenMonths: number[]; tilburgMonths: number[] }>();
        for (const row of rows) {
          const name = row.Product || "Onbekend";
          const existing = gasMap.get(name) || { emmen: 0, tilburg: 0, emmenMonths: new Array(12).fill(0), tilburgMonths: new Array(12).fill(0) };
          const amount = Number(row.Aantal) || 0;
          existing[loc] += amount;
          const month = getRowMonth(row);
          if (month) {
            if (loc === "emmen") existing.emmenMonths[month - 1] += amount;
            else existing.tilburgMonths[month - 1] += amount;
          }
          gasMap.set(name, existing);
        }
        return gasMap;
      };

      const emmenGasMap = buildGasMap(emmenRows, "emmen");
      const tilburgGasMap = buildGasMap(tilburgRows, "tilburg");
      const emmenGasMapPrev = buildGasMap(emmenRowsPrev, "emmen");
      const tilburgGasMapPrev = buildGasMap(tilburgRowsPrev, "tilburg");

      // Merge current year maps
      type CombinedGas = { emmen: number; tilburg: number; emmenMonths: number[]; tilburgMonths: number[] };
      const emptyCombined = (): CombinedGas => ({ emmen: 0, tilburg: 0, emmenMonths: new Array(12).fill(0), tilburgMonths: new Array(12).fill(0) });
      const combinedGasMap = new Map<string, CombinedGas>();
      emmenGasMap.forEach((val, name) => {
        const c = emptyCombined();
        c.emmen = val.emmen;
        c.emmenMonths = val.emmenMonths.slice();
        combinedGasMap.set(name, c);
      });
      tilburgGasMap.forEach((val, name) => {
        const existing = combinedGasMap.get(name) || emptyCombined();
        existing.tilburg += val.tilburg;
        existing.tilburgMonths = existing.tilburgMonths.map((v, i) => v + val.tilburgMonths[i]);
        combinedGasMap.set(name, existing);
      });

      // Merge prev year maps
      const combinedGasMapPrev = new Map<string, CombinedGas>();
      emmenGasMapPrev.forEach((val, name) => {
        const c = emptyCombined();
        c.emmen = val.emmen;
        c.emmenMonths = val.emmenMonths.slice();
        combinedGasMapPrev.set(name, c);
      });
      tilburgGasMapPrev.forEach((val, name) => {
        const existing = combinedGasMapPrev.get(name) || emptyCombined();
        existing.tilburg += val.tilburg;
        existing.tilburgMonths = existing.tilburgMonths.map((v, i) => v + val.tilburgMonths[i]);
        combinedGasMapPrev.set(name, existing);
      });

      // Also ensure prev-year-only products appear in combined map
      combinedGasMapPrev.forEach((_, name) => {
        if (!combinedGasMap.has(name)) combinedGasMap.set(name, emptyCombined());
      });

      const gasData: GasTypeLocationData[] = Array.from(combinedGasMap.entries())
        .map(([name, vals]) => {
          const prev = combinedGasMapPrev.get(name) || emptyCombined();
          const prevFull = prevFullMap.get(name) || { emmen: 0, tilburg: 0 };
          return {
            gas_type_name: name,
            emmen_prev_full: prevFull.emmen,
            tilburg_prev_full: prevFull.tilburg,
            total_prev_full: prevFull.emmen + prevFull.tilburg,
            gas_type_color: getGasColor(name, "#3b82f6"),
            is_digital: digitalNames.has(name),
            emmen: vals.emmen,
            tilburg: vals.tilburg,
            total: vals.emmen + vals.tilburg,
            emmen_prev: prev.emmen,
            tilburg_prev: prev.tilburg,
            total_prev: prev.emmen + prev.tilburg,
            emmen_months: vals.emmenMonths,
            tilburg_months: vals.tilburgMonths,
            emmen_months_prev: prev.emmenMonths,
            tilburg_months_prev: prev.tilburgMonths,
          };
        })
        .sort((a, b) => b.total - a.total);
      setGasTypeData(gasData);
    } catch (error) {
      console.error("Error fetching location comparison data:", error);
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  // Filtered gas type data (hide digital + YTD trim, sorted by current total)
  const filteredGasTypeData = useMemo(() => {
    const base = hideDigital ? gasTypeData.filter(gt => !gt.is_digital) : gasTypeData;
    if (!ytdMode) return base;
    const maxIdx = todayMonth; // months 1..todayMonth → indices 0..todayMonth-1
    const sumUpTo = (arr?: number[]) => (arr || []).slice(0, maxIdx).reduce((s, v) => s + v, 0);
    return base
      .map(gt => {
        const emmen = sumUpTo(gt.emmen_months);
        const tilburg = sumUpTo(gt.tilburg_months);
        const emmen_prev = sumUpTo(gt.emmen_months_prev);
        const tilburg_prev = sumUpTo(gt.tilburg_months_prev);
        return {
          ...gt,
          emmen,
          tilburg,
          total: emmen + tilburg,
          emmen_prev,
          tilburg_prev,
          total_prev: emmen_prev + tilburg_prev,
        };
      })
      .sort((a, b) => b.total - a.total);
  }, [gasTypeData, hideDigital, ytdMode, todayMonth]);

  const digitalPhysicalSplit = useMemo(() => {
    const digital = gasTypeData.filter(gt => gt.is_digital).reduce((s, gt) => s + gt.total, 0);
    const physical = gasTypeData.filter(gt => !gt.is_digital).reduce((s, gt) => s + gt.total, 0);
    const total = digital + physical;
    return {
      digital, physical, total,
      digitalPercent: total > 0 ? Math.round((digital / total) * 100) : 0,
      physicalPercent: total > 0 ? Math.round((physical / total) * 100) : 0,
    };
  }, [gasTypeData]);

  // YTD-filtered monthly data: only months up to today when ytdMode is active
  const displayMonthlyData = useMemo(() => {
    if (!ytdMode) return monthlyData;
    return monthlyData.filter(m => m.month <= todayMonth);
  }, [monthlyData, ytdMode, todayMonth]);

  const displayEmmenTotal = useMemo(() => displayMonthlyData.reduce((s, m) => s + m.emmen, 0), [displayMonthlyData]);
  const displayTilburgTotal = useMemo(() => displayMonthlyData.reduce((s, m) => s + m.tilburg, 0), [displayMonthlyData]);

  // Filtered totals (recalculate when hiding digital) — declared after displayEmmen/Tilburg totals exist
  const filteredEmmenTotal = useMemo(() => {
    if (!hideDigital) return displayEmmenTotal;
    return filteredGasTypeData.reduce((s, gt) => s + gt.emmen, 0);
  }, [hideDigital, displayEmmenTotal, filteredGasTypeData]);

  const filteredTilburgTotal = useMemo(() => {
    if (!hideDigital) return displayTilburgTotal;
    return filteredGasTypeData.reduce((s, gt) => s + gt.tilburg, 0);
  }, [hideDigital, displayTilburgTotal, filteredGasTypeData]);

  const grandTotal = filteredEmmenTotal + filteredTilburgTotal;
  const emmenPercent = grandTotal > 0 ? Math.round((filteredEmmenTotal / grandTotal) * 100) : 0;
  const tilburgPercent = grandTotal > 0 ? Math.round((filteredTilburgTotal / grandTotal) * 100) : 0;

  // Previous year display data (same months as current YTD/full)
  const prevDisplayData = useMemo(() => {
    if (!ytdMode) return prevMonthlyData;
    return prevMonthlyData.filter(m => m.month <= todayMonth);
  }, [prevMonthlyData, ytdMode, todayMonth]);

  const prevEmmenTotal = useMemo(() => prevDisplayData.reduce((s, m) => s + m.emmen, 0), [prevDisplayData]);
  const prevTilburgTotal = useMemo(() => prevDisplayData.reduce((s, m) => s + m.tilburg, 0), [prevDisplayData]);
  const prevGrandTotal = prevEmmenTotal + prevTilburgTotal;

  // Merged chart data (current + prev year per month)
  const comparisonChartData = useMemo(() => {
    return displayMonthlyData.map((m, idx) => ({
      ...m,
      emmen_prev: prevDisplayData[idx]?.emmen || 0,
      tilburg_prev: prevDisplayData[idx]?.tilburg || 0,
    }));
  }, [displayMonthlyData, prevDisplayData]);

  const cumulativeData = useMemo(() => {
    let cumE = 0, cumT = 0, cumEP = 0, cumTP = 0;
    return displayMonthlyData.map((m, idx) => {
      cumE += m.emmen;
      cumT += m.tilburg;
      cumEP += prevDisplayData[idx]?.emmen || 0;
      cumTP += prevDisplayData[idx]?.tilburg || 0;
      return {
        monthName: m.monthName,
        cumEmmen: cumE, cumTilburg: cumT, cumTotal: cumE + cumT,
        cumEmmenPrev: cumEP, cumTilburgPrev: cumTP, cumTotalPrev: cumEP + cumTP,
      };
    });
  }, [displayMonthlyData, prevDisplayData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (loadError) return <div role="alert" className="border border-destructive/40 rounded-lg p-4 text-sm text-destructive">De rapportgegevens konden niet volledig worden geladen. Wijzig de periode om opnieuw te laden; ontbrekende gegevens zijn niet nul.</div>;

  return (
    <div ref={reportRef} className="space-y-6 bg-background p-1">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Locatievergelijking
          </h3>
          <p className="text-sm text-muted-foreground">
            Vergelijk cilindervullingen tussen SOL Emmen en SOL Tilburg
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm text-muted-foreground">Jaar:</span>
          <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
            <SelectTrigger className="w-[100px] h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {availableYears.map(y => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant={ytdMode ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs gap-1"
            onClick={() => setYtdMode(!ytdMode)}
          >
            <Calendar className="h-3 w-3" />
            YTD
          </Button>
          <Button
            variant={showComparison ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs gap-1"
            onClick={() => setShowComparison(!showComparison)}
          >
            vs {selectedYear - 1}
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={exportPDF}
            disabled={exporting || loading}
            title="Download als PDF"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            {exporting ? "Bezig..." : "PDF"}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={fetchData}
            disabled={loading}
            title="Data herladen"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          {hasDigitalTypes && (
            <Button
              variant={hideDigital ? "default" : "outline"}
              size="sm"
              className="h-8 text-xs gap-1"
              onClick={() => setHideDigital(!hideDigital)}
            >
              ⓓ {hideDigital ? "Toon digitaal" : "Verberg digitaal"}
            </Button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      {(() => {
        const emmenDelta = prevEmmenTotal > 0 ? ((filteredEmmenTotal - prevEmmenTotal) / prevEmmenTotal) * 100 : null;
        const tilburgDelta = prevTilburgTotal > 0 ? ((filteredTilburgTotal - prevTilburgTotal) / prevTilburgTotal) * 100 : null;
        const totalDelta = prevGrandTotal > 0 ? ((grandTotal - prevGrandTotal) / prevGrandTotal) * 100 : null;
        const leader: "emmen" | "tilburg" | "tie" =
          filteredEmmenTotal > filteredTilburgTotal ? "emmen"
          : filteredTilburgTotal > filteredEmmenTotal ? "tilburg" : "tie";
        // Trend / share tie detection
        const trendTie = showComparison
          && emmenDelta !== null && tilburgDelta !== null
          && Math.abs(emmenDelta - tilburgDelta) < 0.05; // <0.05pp = effectively equal
        const shareTie = grandTotal > 0 && emmenPercent === tilburgPercent;
        const TieBadge = ({ label = "Gelijk spel" }: { label?: string }) => (
          <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
            <Minus className="h-2.5 w-2.5" /> {label}
          </span>
        );
        const DeltaBadge = ({ delta }: { delta: number | null }) => {
          if (!showComparison || delta === null) return null;
          if (trendTie) return <TieBadge label="Gelijke trend" />;
          const pos = delta >= 0;
          return (
            <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${pos ? "text-emerald-600" : "text-red-500"}`}>
              {pos ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {pos ? "+" : ""}{delta.toFixed(1)}%
            </span>
          );
        };
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className={`shadow-sm border-orange-500/30 ${leader === "emmen" ? "ring-2 ring-orange-500/40" : ""} relative overflow-hidden`}>
              {leader === "emmen" ? (
                <div className="absolute top-2 right-2 text-[9px] font-bold uppercase tracking-wide text-orange-500 bg-orange-500/10 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <TrendingUp className="h-2.5 w-2.5" /> Hoogste volume
                </div>
              ) : leader === "tie" && filteredEmmenTotal > 0 ? (
                <div className="absolute top-2 right-2 text-[9px] font-bold uppercase tracking-wide text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <Minus className="h-2.5 w-2.5" /> Gelijk volume
                </div>
              ) : null}
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-orange-500/10 shrink-0">
                    <Building2 className="h-5 w-5 text-orange-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 uppercase tracking-wide font-medium">SOL Emmen{hideDigital && hasDigitalTypes && (<span className="inline-flex items-center text-[9px] px-1 py-0 rounded border border-sky-400/40 text-sky-500 bg-sky-400/10 font-normal leading-tight normal-case tracking-normal">Alleen fysiek</span>)}</p>
                    <p className="text-3xl font-bold leading-tight">{formatNumber(filteredEmmenTotal, 0)}</p>
                    {showComparison && prevEmmenTotal > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">{selectedYear - 1}: {formatNumber(prevEmmenTotal, 0)} <DeltaBadge delta={emmenDelta} /></p>
                    )}
                  </div>
                  <Badge variant="secondary" className="bg-orange-500/10 text-orange-600 border-orange-500/20 shrink-0">
                    {emmenPercent}%
                  </Badge>
                </div>
                {shareTie && (
                  <div className="mt-2"><TieBadge label="Aandeel gelijk (50/50)" /></div>
                )}
              </CardContent>
            </Card>

            <Card className={`shadow-sm border-blue-500/30 ${leader === "tilburg" ? "ring-2 ring-blue-500/40" : ""} relative overflow-hidden`}>
              {leader === "tilburg" ? (
                <div className="absolute top-2 right-2 text-[9px] font-bold uppercase tracking-wide text-blue-500 bg-blue-500/10 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <TrendingUp className="h-2.5 w-2.5" /> Hoogste volume
                </div>
              ) : leader === "tie" && filteredTilburgTotal > 0 ? (
                <div className="absolute top-2 right-2 text-[9px] font-bold uppercase tracking-wide text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded flex items-center gap-1">
                  <Minus className="h-2.5 w-2.5" /> Gelijk volume
                </div>
              ) : null}
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-blue-500/10 shrink-0">
                    <Building2 className="h-5 w-5 text-blue-500" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 uppercase tracking-wide font-medium">SOL Tilburg{hideDigital && hasDigitalTypes && (<span className="inline-flex items-center text-[9px] px-1 py-0 rounded border border-sky-400/40 text-sky-500 bg-sky-400/10 font-normal leading-tight normal-case tracking-normal">Alleen fysiek</span>)}</p>
                    <p className="text-3xl font-bold leading-tight">{formatNumber(filteredTilburgTotal, 0)}</p>
                    {showComparison && prevTilburgTotal > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">{selectedYear - 1}: {formatNumber(prevTilburgTotal, 0)} <DeltaBadge delta={tilburgDelta} /></p>
                    )}
                  </div>
                  <Badge variant="secondary" className="bg-blue-500/10 text-blue-600 border-blue-500/20 shrink-0">
                    {tilburgPercent}%
                  </Badge>
                </div>
                {shareTie && (
                  <div className="mt-2"><TieBadge label="Aandeel gelijk (50/50)" /></div>
                )}
              </CardContent>
            </Card>

            <Card className="shadow-sm">
              <CardContent className="pt-4 pb-3">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-xl bg-primary/10 shrink-0">
                    <Cylinder className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-muted-foreground flex items-center gap-1.5 uppercase tracking-wide font-medium">Totaal{hideDigital && hasDigitalTypes && (<span className="inline-flex items-center text-[9px] px-1 py-0 rounded border border-sky-400/40 text-sky-500 bg-sky-400/10 font-normal leading-tight normal-case tracking-normal">Alleen fysiek</span>)}</p>
                    <p className="text-3xl font-bold leading-tight">{formatNumber(grandTotal, 0)}</p>
                    {showComparison && prevGrandTotal > 0 && (
                      <p className="text-xs text-muted-foreground mt-0.5">{selectedYear - 1}: {formatNumber(prevGrandTotal, 0)} <DeltaBadge delta={totalDelta} /></p>
                    )}
                  </div>
                </div>
                {/* Proportion bar */}
                <div className="mt-3 h-2 rounded-full bg-muted overflow-hidden flex">
                  <div className="h-full bg-orange-500 transition-all duration-500" style={{ width: `${emmenPercent}%` }} />
                  <div className="h-full bg-blue-500 transition-all duration-500" style={{ width: `${tilburgPercent}%` }} />
                </div>
                <div className="flex justify-between mt-1.5 text-[10px] text-muted-foreground">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" />Emmen {emmenPercent}%</span>
                  <span className="flex items-center gap-1">Tilburg {tilburgPercent}%<span className="w-2 h-2 rounded-full bg-blue-500" /></span>
                </div>
                {shareTie && (
                  <div className="mt-2 flex justify-center"><TieBadge label="Gelijk verdeeld" /></div>
                )}
              </CardContent>
            </Card>
          </div>
        );
      })()}

      <p className="text-sm text-muted-foreground">Locatie-aandeel gaat over geregistreerde aantallen, niet capaciteit, omzet of efficiëntie. Beide locaties kunnen een ander productassortiment hebben.</p>
      {/* Digital vs Physical Summary */}
      {hasDigitalTypes && !hideDigital && digitalPhysicalSplit.total > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card className="shadow-sm border-orange-500/20">
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Cylinder className="h-4 w-4 text-orange-500" />
                  <div>
                    <p className="text-sm text-muted-foreground">Fysieke cilinders</p>
                    <p className="text-xl font-bold">{formatNumber(digitalPhysicalSplit.physical, 0)}</p>
                  </div>
                </div>
                <Badge variant="secondary" className="bg-orange-500/10 text-orange-600 border-orange-500/20">
                  {digitalPhysicalSplit.physicalPercent}%
                </Badge>
              </div>
            </CardContent>
          </Card>
          <Card className="shadow-sm border-sky-400/20">
            <CardContent className="pt-4 pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sky-500" />
                  <div>
                    <p className="text-sm text-muted-foreground">Digitale cilinders</p>
                    <p className="text-xl font-bold">{formatNumber(digitalPhysicalSplit.digital, 0)}</p>
                  </div>
                </div>
                <Badge variant="secondary" className="bg-sky-400/10 text-sky-500 border-sky-400/20">
                  {digitalPhysicalSplit.digitalPercent}%
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      )}


      <Card className="shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-medium">Cilinders per maand</CardTitle>
          <CardDescription>
            {ytdMode ? `YTD t/m ${new Date().getDate()} ${MONTH_NAMES[todayMonth - 1]} ${selectedYear}` : `Maandelijkse vergelijking ${selectedYear}`}
            {showComparison && ` — vergeleken met ${selectedYear - 1}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={comparisonChartData} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="monthName" className="text-xs" tickLine={false} axisLine={false} />
              <YAxis className="text-xs" tickFormatter={(v) => formatNumber(v, 0)} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid hsl(var(--border))",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                  backgroundColor: "hsl(var(--background))",
                  padding: "10px 14px",
                  fontSize: "13px",
                }}
                formatter={(value: number, name: string) => [
                  formatNumber(value, 0),
                  name === "emmen" ? `Emmen ${selectedYear}` :
                  name === "tilburg" ? `Tilburg ${selectedYear}` :
                  name === "emmen_prev" ? `Emmen ${selectedYear - 1}` :
                  `Tilburg ${selectedYear - 1}`
                ]}
              />
              <Legend
                formatter={(value: string) =>
                  value === "emmen" ? `Emmen ${selectedYear}` :
                  value === "tilburg" ? `Tilburg ${selectedYear}` :
                  value === "emmen_prev" ? `Emmen ${selectedYear - 1}` :
                  `Tilburg ${selectedYear - 1}`
                }
              />
              <Bar dataKey="emmen" fill="#3b82f6" radius={[4, 4, 0, 0]} barSize={showComparison ? 12 : 20} />
              <Bar dataKey="tilburg" fill="#38bdf8" radius={[4, 4, 0, 0]} barSize={showComparison ? 12 : 20} />
              {showComparison && <Bar dataKey="emmen_prev" fill="#93c5fd" radius={[4, 4, 0, 0]} barSize={12} />}
              {showComparison && <Bar dataKey="tilburg_prev" fill="#7dd3fc" radius={[4, 4, 0, 0]} barSize={12} />}
            </BarChart>
          </ResponsiveContainer>

          {/* Monthly Table */}
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="text-left py-2 pr-4 font-medium text-muted-foreground">Locatie</th>
                  {displayMonthlyData.map(m => (
                    <th key={m.month} className="text-right py-2 px-1 font-medium text-muted-foreground">{m.monthName}</th>
                  ))}
                  <th className="text-right py-2 pl-3 font-semibold">Totaal</th>
                </tr>
              </thead>
              <tbody>
                {/* Current year rows */}
                <tr className={showComparison ? "" : "border-b"}>
                  <td className="py-2 pr-4 font-medium flex items-center gap-1.5">
                    <div className="h-2.5 w-2.5 rounded-full bg-blue-500" />
                    Emmen {selectedYear}
                  </td>
                  {displayMonthlyData.map(m => (
                    <td key={m.month} className="text-right py-2 px-1 tabular-nums">{formatNumber(m.emmen, 0)}</td>
                  ))}
                  <td className="text-right py-2 pl-3 font-semibold tabular-nums">{formatNumber(displayEmmenTotal, 0)}</td>
                </tr>
                {showComparison && (
                  <tr className="border-b">
                    <td className="py-1.5 pr-4 text-muted-foreground flex items-center gap-1.5">
                      <div className="h-2.5 w-2.5 rounded-full bg-blue-200" />
                      Emmen {selectedYear - 1}
                    </td>
                    {displayMonthlyData.map((m, idx) => {
                      const prev = prevDisplayData[idx]?.emmen || 0;
                      const delta = prev > 0 ? ((m.emmen - prev) / prev) * 100 : null;
                      return (
                        <td key={m.month} className="text-right py-1.5 px-1 tabular-nums text-muted-foreground">
                          {formatNumber(prev, 0)}
                          {delta !== null && (
                            <span className={`ml-1 text-[9px] ${delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                              {delta >= 0 ? "+" : ""}{delta.toFixed(0)}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="text-right py-1.5 pl-3 tabular-nums text-muted-foreground font-medium">{formatNumber(prevEmmenTotal, 0)}</td>
                  </tr>
                )}
                <tr className={showComparison ? "" : "border-b"}>
                  <td className="py-2 pr-4 font-medium flex items-center gap-1.5">
                    <div className="h-2.5 w-2.5 rounded-full bg-sky-400" />
                    Tilburg {selectedYear}
                  </td>
                  {displayMonthlyData.map(m => (
                    <td key={m.month} className="text-right py-2 px-1 tabular-nums">{formatNumber(m.tilburg, 0)}</td>
                  ))}
                  <td className="text-right py-2 pl-3 font-semibold tabular-nums">{formatNumber(displayTilburgTotal, 0)}</td>
                </tr>
                {showComparison && (
                  <tr className="border-b">
                    <td className="py-1.5 pr-4 text-muted-foreground flex items-center gap-1.5">
                      <div className="h-2.5 w-2.5 rounded-full bg-sky-200" />
                      Tilburg {selectedYear - 1}
                    </td>
                    {displayMonthlyData.map((m, idx) => {
                      const prev = prevDisplayData[idx]?.tilburg || 0;
                      const delta = prev > 0 ? ((m.tilburg - prev) / prev) * 100 : null;
                      return (
                        <td key={m.month} className="text-right py-1.5 px-1 tabular-nums text-muted-foreground">
                          {formatNumber(prev, 0)}
                          {delta !== null && (
                            <span className={`ml-1 text-[9px] ${delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                              {delta >= 0 ? "+" : ""}{delta.toFixed(0)}%
                            </span>
                          )}
                        </td>
                      );
                    })}
                    <td className="text-right py-1.5 pl-3 tabular-nums text-muted-foreground font-medium">{formatNumber(prevTilburgTotal, 0)}</td>
                  </tr>
                )}
                <tr>
                  <td className="py-2 pr-4 font-semibold">Totaal {selectedYear}</td>
                  {displayMonthlyData.map(m => (
                    <td key={m.month} className="text-right py-2 px-1 font-semibold tabular-nums">{formatNumber(m.total, 0)}</td>
                  ))}
                  <td className="text-right py-2 pl-3 font-bold tabular-nums">{formatNumber(grandTotal, 0)}</td>
                </tr>
                {showComparison && prevGrandTotal > 0 && (
                  <tr className="border-t">
                    <td className="py-1.5 pr-4 text-muted-foreground font-medium">Totaal {selectedYear - 1}</td>
                    {displayMonthlyData.map((m, idx) => {
                      const prev = (prevDisplayData[idx]?.emmen || 0) + (prevDisplayData[idx]?.tilburg || 0);
                      return (
                        <td key={m.month} className="text-right py-1.5 px-1 tabular-nums text-muted-foreground">{formatNumber(prev, 0)}</td>
                      );
                    })}
                    <td className="text-right py-1.5 pl-3 font-semibold tabular-nums text-muted-foreground">{formatNumber(prevGrandTotal, 0)}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Cumulative Line Chart */}
      <Card className="shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-medium">Cumulatief verloop</CardTitle>
          <CardDescription>
            {ytdMode ? `YTD t/m ${new Date().getDate()} ${MONTH_NAMES[todayMonth - 1]} ${selectedYear}` : `Lopend totaal cilinders per locatie — ${selectedYear}`}
            {showComparison && ` — vergeleken met ${selectedYear - 1}`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={350}>
            <LineChart data={cumulativeData} margin={{ left: 10, right: 10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis dataKey="monthName" className="text-xs" tickLine={false} axisLine={false} />
              <YAxis className="text-xs" tickFormatter={(v) => formatNumber(v, 0)} tickLine={false} axisLine={false} />
              <Tooltip
                contentStyle={{
                  borderRadius: "10px",
                  border: "1px solid hsl(var(--border))",
                  boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                  backgroundColor: "hsl(var(--background))",
                  padding: "10px 14px",
                  fontSize: "13px",
                }}
                formatter={(value: number, name: string) => [
                  formatNumber(value, 0),
                  name === "cumEmmen" ? `Emmen ${selectedYear}` :
                  name === "cumTilburg" ? `Tilburg ${selectedYear}` :
                  name === "cumTotal" ? `Totaal ${selectedYear}` :
                  name === "cumEmmenPrev" ? `Emmen ${selectedYear - 1}` :
                  name === "cumTilburgPrev" ? `Tilburg ${selectedYear - 1}` :
                  `Totaal ${selectedYear - 1}`
                ]}
              />
              <Legend
                formatter={(value: string) =>
                  value === "cumEmmen" ? `Emmen ${selectedYear}` :
                  value === "cumTilburg" ? `Tilburg ${selectedYear}` :
                  value === "cumTotal" ? `Totaal ${selectedYear}` :
                  value === "cumEmmenPrev" ? `Emmen ${selectedYear - 1}` :
                  value === "cumTilburgPrev" ? `Tilburg ${selectedYear - 1}` :
                  `Totaal ${selectedYear - 1}`
                }
              />
              <Line type="monotone" dataKey="cumEmmen" stroke="#3b82f6" strokeWidth={2.5} dot={{ r: 3.5 }} activeDot={{ r: 5 }} />
              <Line type="monotone" dataKey="cumTilburg" stroke="#38bdf8" strokeWidth={2.5} dot={{ r: 3.5 }} activeDot={{ r: 5 }} />
              <Line type="monotone" dataKey="cumTotal" stroke="#1e293b" strokeWidth={2} strokeDasharray="5 5" dot={{ r: 3 }} activeDot={{ r: 5 }} />
              {showComparison && <Line type="monotone" dataKey="cumEmmenPrev" stroke="#93c5fd" strokeWidth={1.5} strokeDasharray="4 3" dot={{ r: 2.5 }} activeDot={{ r: 4 }} />}
              {showComparison && <Line type="monotone" dataKey="cumTilburgPrev" stroke="#7dd3fc" strokeWidth={1.5} strokeDasharray="4 3" dot={{ r: 2.5 }} activeDot={{ r: 4 }} />}
              {showComparison && <Line type="monotone" dataKey="cumTotalPrev" stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="4 3" dot={{ r: 2 }} activeDot={{ r: 4 }} />}
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Gas Type Distribution per Location */}
      <Card className="shadow-sm">
        <CardHeader className="pb-2">
          <CardTitle className="text-base font-medium">Gastypeverdeling per locatie</CardTitle>
          <CardDescription>
            Cilinders per gastype — Emmen vs Tilburg ({periodLabel(selectedYear, ytdMode, todayMonth, MONTH_NAMES, new Date().getDate())})
            {showComparison && (ytdMode
              ? ` — vergeleken met dezelfde periode in ${selectedYear - 1} (t/m ${new Date().getDate()} ${MONTH_NAMES[todayMonth - 1].toLowerCase()} ${selectedYear - 1})`
              : ` — vergeleken met ${selectedYear - 1}`)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredGasTypeData.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height={Math.max(300, filteredGasTypeData.length * (showComparison ? 50 : 36))}>
                <BarChart data={filteredGasTypeData} layout="vertical" margin={{ left: 10, right: showComparison ? 155 : 70 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                  <XAxis type="number" className="text-xs" tickFormatter={(v) => formatNumber(v, 0)} tickLine={false} axisLine={false} />
                  <YAxis
                    dataKey="gas_type_name"
                    type="category"
                    width={200}
                    className="text-sm"
                    tickLine={false}
                    axisLine={false}
                    interval={0}
                  />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "10px",
                      border: "1px solid hsl(var(--border))",
                      boxShadow: "0 4px 16px rgba(0,0,0,0.1)",
                      backgroundColor: "hsl(var(--background))",
                      padding: "10px 14px",
                      fontSize: "13px",
                    }}
                    formatter={(value: number, name: string) => [
                      formatNumber(value, 0),
                      name === "emmen" ? `Emmen ${yearWithYtdSuffix(selectedYear, ytdMode)}` :
                      name === "tilburg" ? `Tilburg ${yearWithYtdSuffix(selectedYear, ytdMode)}` :
                      name === "emmen_prev" ? `Emmen ${yearWithYtdSuffix(selectedYear - 1, ytdMode)}` :
                      `Tilburg ${yearWithYtdSuffix(selectedYear - 1, ytdMode)}`
                    ]}
                    labelFormatter={(label: string, payload: any[]) => {
                      const item = payload?.[0]?.payload as GasTypeLocationData | undefined;
                      if (!item || !ytdMode || !showComparison || !item.total_prev_full) return label;
                      return `${label} — ${selectedYear - 1} heel jaar: ${formatNumber(item.total_prev_full, 0)}`;
                    }}
                  />
                  <Legend
                    formatter={(value: string) =>
                      value === "emmen" ? `Emmen ${yearWithYtdSuffix(selectedYear, ytdMode)}` :
                      value === "tilburg" ? `Tilburg ${yearWithYtdSuffix(selectedYear, ytdMode)}` :
                      value === "emmen_prev" ? `Emmen ${yearWithYtdSuffix(selectedYear - 1, ytdMode)}` :
                      `Tilburg ${yearWithYtdSuffix(selectedYear - 1, ytdMode)}`
                    }
                  />
                  <Bar dataKey="emmen" fill="#3b82f6" radius={[0, 2, 2, 0]} barSize={showComparison ? 9 : 14} stackId="cur" />
                  <Bar dataKey="tilburg" fill="#38bdf8" radius={[0, 4, 4, 0]} barSize={showComparison ? 9 : 14} stackId="cur">
                    <LabelList
                      dataKey="total"
                      position="right"
                      className="text-[11px] font-medium fill-foreground"
                      formatter={(v: number) => formatNumber(v, 0)}
                      content={showComparison ? (props) => {
                        const { x, y, width, height, index } = props;
                        const item = typeof index === "number" ? filteredGasTypeData[index] : undefined;
                        if (!item) return null;
                        const delta = calculatePercentageChange(item.total, item.total_prev ?? 0);
                        const changeLabel = delta === null ? "—" : `${delta > 0 ? "+" : ""}${delta.toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
                        const colorClass = delta === null || delta === 0 ? "fill-muted-foreground" : delta > 0 ? "fill-success" : "fill-destructive";
                        return (
                          <text x={Number(x) + Number(width) + 6} y={Number(y) + Number(height) / 2} dominantBaseline="central" className="text-[11px] font-medium fill-foreground">
                            {formatNumber(item.total, 0)}
                            <tspan dx={8} className={colorClass}>{changeLabel}</tspan>
                          </text>
                        );
                      } : undefined}
                    />
                  </Bar>
                  {showComparison && <Bar dataKey="emmen_prev" fill="#93c5fd" radius={[0, 2, 2, 0]} barSize={9} stackId="prev" />}
                  {showComparison && (
                    <Bar dataKey="tilburg_prev" fill="#bae6fd" radius={[0, 4, 4, 0]} barSize={9} stackId="prev">
                      <LabelList
                        dataKey="total_prev"
                        position="right"
                        className="text-[10px] fill-muted-foreground"
                        formatter={(v: number) => v > 0 ? formatNumber(v, 0) : ""}
                      />
                    </Bar>
                  )}
                </BarChart>
              </ResponsiveContainer>

              {/* Gas type table */}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2 pr-4 font-medium text-muted-foreground">Gastype</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">Emmen</th>
                      <th className="text-right py-2 px-3 font-medium text-muted-foreground">Tilburg</th>
                      <th className="text-right py-2 px-3 font-semibold">{yearWithYtdSuffix(selectedYear, ytdMode)}</th>
                      {showComparison && <th className="text-right py-2 px-3 font-medium text-muted-foreground">{yearWithYtdSuffix(selectedYear - 1, ytdMode)}</th>}
                      {showComparison && <th className="text-right py-2 pl-3 font-medium text-muted-foreground">Δ</th>}
                      {showComparison && ytdMode && <th className="text-right py-2 pl-3 font-medium text-muted-foreground" title={`Volledig kalenderjaar ${selectedYear - 1}, ter referentie`}>{selectedYear - 1} heel jaar</th>}
                      {!showComparison && <th className="text-right py-2 pl-3 font-medium text-muted-foreground">Verdeling</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {filteredGasTypeData.map((gt) => {
                      const pctEmmen = gt.total > 0 ? Math.round((gt.emmen / gt.total) * 100) : 0;
                      const prevTotal = gt.total_prev || 0;
                      const delta = prevTotal > 0 ? ((gt.total - prevTotal) / prevTotal) * 100 : null;
                      const prevEmmen = gt.emmen_prev || 0;
                      const prevTilburg = gt.tilburg_prev || 0;
                      const deltaEmmen = prevEmmen > 0 ? ((gt.emmen - prevEmmen) / prevEmmen) * 100 : null;
                      const deltaTilburg = prevTilburg > 0 ? ((gt.tilburg - prevTilburg) / prevTilburg) * 100 : null;
                      return (
                        <tr key={gt.gas_type_name} className="border-b last:border-0">
                          <td className="py-2 pr-4 font-medium flex items-center gap-1.5">
                            <div className="h-2.5 w-2.5 rounded-full shrink-0" style={{ backgroundColor: gt.gas_type_color }} />
                            {gt.gas_type_name}
                            {gt.is_digital && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0 border-sky-400/40 text-sky-500 bg-sky-400/10">ⓓ</Badge>
                            )}
                          </td>
                          <td className="text-right py-2 px-3 tabular-nums">
                            <div>{formatNumber(gt.emmen, 0)}</div>
                            {showComparison && (
                              <div className={`text-[10px] ${deltaEmmen === null ? "text-muted-foreground" : deltaEmmen >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                {deltaEmmen === null ? "—" : `${deltaEmmen >= 0 ? "+" : ""}${deltaEmmen.toFixed(0)}%`}
                              </div>
                            )}
                          </td>
                          <td className="text-right py-2 px-3 tabular-nums">
                            <div>{formatNumber(gt.tilburg, 0)}</div>
                            {showComparison && (
                              <div className={`text-[10px] ${deltaTilburg === null ? "text-muted-foreground" : deltaTilburg >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                {deltaTilburg === null ? "—" : `${deltaTilburg >= 0 ? "+" : ""}${deltaTilburg.toFixed(0)}%`}
                              </div>
                            )}
                          </td>
                          <td className="text-right py-2 px-3 font-semibold tabular-nums">{formatNumber(gt.total, 0)}</td>
                          {showComparison && (
                            <td className="text-right py-2 px-3 tabular-nums text-muted-foreground">{prevTotal > 0 ? formatNumber(prevTotal, 0) : "—"}</td>
                          )}
                          {showComparison && (
                            <td className="text-right py-2 pl-3 tabular-nums">
                              {delta !== null ? (
                                <span className={`font-medium ${delta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                  {delta >= 0 ? "+" : ""}{delta.toFixed(0)}%
                                </span>
                              ) : "—"}
                            </td>
                          )}
                          {showComparison && ytdMode && (
                            <td className="text-right py-2 pl-3 tabular-nums text-muted-foreground">{gt.total_prev_full ? formatNumber(gt.total_prev_full, 0) : "—"}</td>
                          )}
                          {!showComparison && (
                            <td className="text-right py-2 pl-3">
                              <div className="flex items-center justify-end gap-1">
                                <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden flex">
                                  <div className="h-full bg-blue-500" style={{ width: `${pctEmmen}%` }} />
                                  <div className="h-full bg-sky-400" style={{ width: `${100 - pctEmmen}%` }} />
                                </div>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {filteredGasTypeData.length > 0 && (() => {
                    const totalEmmen = filteredGasTypeData.reduce((s, gt) => s + (gt.emmen || 0), 0);
                    const totalTilburg = filteredGasTypeData.reduce((s, gt) => s + (gt.tilburg || 0), 0);
                    const totalCurrent = filteredGasTypeData.reduce((s, gt) => s + (gt.total || 0), 0);
                    const totalPrev = filteredGasTypeData.reduce((s, gt) => s + (gt.total_prev || 0), 0);
                    const totalDelta = totalPrev > 0 ? ((totalCurrent - totalPrev) / totalPrev) * 100 : null;
                    const totalPrevEmmen = filteredGasTypeData.reduce((s, gt) => s + (gt.emmen_prev || 0), 0);
                    const totalPrevTilburg = filteredGasTypeData.reduce((s, gt) => s + (gt.tilburg_prev || 0), 0);
                    const totalDeltaEmmen = totalPrevEmmen > 0 ? ((totalEmmen - totalPrevEmmen) / totalPrevEmmen) * 100 : null;
                    const totalDeltaTilburg = totalPrevTilburg > 0 ? ((totalTilburg - totalPrevTilburg) / totalPrevTilburg) * 100 : null;
                    return (
                      <tfoot>
                        <tr className="border-t-2 font-semibold bg-muted/20">
                          <td className="py-2 pr-4">{totalsRowLabel(selectedYear, ytdMode, todayMonth, MONTH_NAMES, new Date().getDate())}</td>
                          <td className="text-right py-2 px-3 tabular-nums">
                            <div>{formatNumber(totalEmmen, 0)}</div>
                            {showComparison && (
                              <div className={`text-[10px] font-medium ${totalDeltaEmmen === null ? "text-muted-foreground" : totalDeltaEmmen >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                {totalDeltaEmmen === null ? "—" : `${totalDeltaEmmen >= 0 ? "+" : ""}${totalDeltaEmmen.toFixed(0)}%`}
                              </div>
                            )}
                          </td>
                          <td className="text-right py-2 px-3 tabular-nums">
                            <div>{formatNumber(totalTilburg, 0)}</div>
                            {showComparison && (
                              <div className={`text-[10px] font-medium ${totalDeltaTilburg === null ? "text-muted-foreground" : totalDeltaTilburg >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                {totalDeltaTilburg === null ? "—" : `${totalDeltaTilburg >= 0 ? "+" : ""}${totalDeltaTilburg.toFixed(0)}%`}
                              </div>
                            )}
                          </td>
                          <td className="text-right py-2 px-3 font-bold tabular-nums">{formatNumber(totalCurrent, 0)}</td>
                          {showComparison && (
                            <td className="text-right py-2 px-3 tabular-nums text-muted-foreground">
                              {totalPrev > 0 ? formatNumber(totalPrev, 0) : "—"}
                            </td>
                          )}
                          {showComparison && (
                            <td className="text-right py-2 pl-3 tabular-nums">
                              {totalDelta !== null ? (
                                <span className={`font-medium ${totalDelta >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                                  {totalDelta >= 0 ? "+" : ""}{totalDelta.toFixed(0)}%
                                </span>
                              ) : "—"}
                            </td>
                          )}
                          {showComparison && ytdMode && (
                            <td className="text-right py-2 pl-3 tabular-nums text-muted-foreground">
                              {formatNumber(filteredGasTypeData.reduce((s, gt) => s + (gt.total_prev_full || 0), 0), 0)}
                            </td>
                          )}
                          {!showComparison && <td className="py-2 pl-3" />}
                        </tr>
                      </tfoot>
                    );
                  })()}
                </table>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-center h-[200px] text-muted-foreground text-sm">
              Geen gastype data beschikbaar voor {periodLabel(selectedYear, ytdMode, todayMonth, MONTH_NAMES)}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
});

export default LocationComparisonReport;
