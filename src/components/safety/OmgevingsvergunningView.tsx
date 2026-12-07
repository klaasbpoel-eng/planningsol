import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Cylinder,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Flame,
  HeartPulse,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Scale,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn, formatNumber } from "@/lib/utils";
import { toast } from "sonner";
import {
  buildPermitComplianceModel,
  getPermitStatusLabel,
  type PermitComplianceStatus,
  type PermitSubstanceRow,
  type VoorraadGemeenteCilinderRow,
  type VoorraadGemeenteMedischRow,
  type VoorraadGemeenteRow,
} from "@/lib/omgevingsvergunning";
import type { ProductionLocationKey } from "@/lib/productionMetrics";

const OVERRIDES_SETTING_KEY = "omgevingsvergunning_limit_overrides";

interface OmgevingsvergunningViewProps {
  location: "all" | "sol_emmen" | "sol_tilburg";
  isAdmin?: boolean;
}

type ViewMode = "substances" | "cylinders";
type CylinderSegmentFilter = "all" | "medical" | "industrial";
type StatusFilter = "all" | "attention" | "exceeded";
type SortField = "pct" | "actueelKg" | "vergundKg" | "name" | "cylinders";

async function fetchAllTableRows<T>(tableName: string): Promise<T[]> {
  const all: T[] = [];
  const PAGE = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await (supabase.from(tableName as never) as any)
      .select("*")
      .range(from, from + PAGE - 1);
    if (error) {
      throw error;
    }
    if (!data || data.length === 0) break;
    all.push(...(data as T[]));
    if (data.length < PAGE) break;
    from += PAGE;
  }
  return all;
}

function getStatusBadgeClasses(status: PermitComplianceStatus): string {
  switch (status) {
    case "exceeded":
      return "bg-destructive/15 text-destructive border-destructive/35 font-semibold";
    case "critical":
      return "bg-[#F26B43]/15 text-[#C94822] dark:text-[#F26B43] border-[#F26B43]/40 font-semibold";
    case "warning":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/35 font-medium";
    default:
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-medium";
  }
}

function getProgressBarColor(status: PermitComplianceStatus): string {
  switch (status) {
    case "exceeded":
      return "bg-destructive";
    case "critical":
      return "bg-[#F26B43]";
    case "warning":
      return "bg-amber-500";
    default:
      return "bg-[#004B86] dark:bg-[#62B5E5]";
  }
}

export function OmgevingsvergunningView({
  location,
  isAdmin = false,
}: OmgevingsvergunningViewProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [hoofdRows, setHoofdRows] = useState<VoorraadGemeenteRow[]>([]);
  const [cilinderRows, setCilinderRows] = useState<VoorraadGemeenteCilinderRow[]>([]);
  const [medischRows, setMedischRows] = useState<VoorraadGemeenteMedischRow[]>([]);
  const [syncTaskUpdatedAt, setSyncTaskUpdatedAt] = useState<string | null>(null);
  const [limitOverrides, setLimitOverrides] = useState<Record<string, number>>({});
  const [showBaselineWhenEmpty, setShowBaselineWhenEmpty] = useState(false);

  // UI filters & state
  const [viewMode, setViewMode] = useState<ViewMode>("substances");
  const [searchQuery, setSearchQuery] = useState("");
  const [adrFilter, setAdrFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [segmentFilter, setSegmentFilter] = useState<CylinderSegmentFilter>("all");
  const [sortField, setSortField] = useState<SortField>("pct");
  const [sortAsc, setSortAsc] = useState(false);
  const [expandedSubstances, setExpandedSubstances] = useState<Set<string>>(new Set());

  // Inline limit override editor (Admin)
  const [editingSubstance, setEditingSubstance] = useState<string | null>(null);
  const [editingMaxInput, setEditingMaxInput] = useState<string>("");
  const [savingOverride, setSavingOverride] = useState(false);

  const fetchAllData = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    try {
      const [hoofd, cilinders, medisch, settingsRes, syncMetaRes] = await Promise.all([
        fetchAllTableRows<VoorraadGemeenteRow>("Voorraad_Gemeente"),
        fetchAllTableRows<VoorraadGemeenteCilinderRow>("Voorraad_Gemeente_Cilinders"),
        fetchAllTableRows<VoorraadGemeenteMedischRow>("Voorraad_Gemeente_Cilinders_Medisch"),
        supabase
          .from("app_settings")
          .select("value")
          .eq("key", OVERRIDES_SETTING_KEY)
          .maybeSingle(),
        supabase
          .from("sql_sync_saved_queries" as any)
          .select("updated_at")
          .eq("target_table", "Voorraad_Gemeente")
          .maybeSingle(),
      ]);

      setHoofdRows(hoofd);
      setCilinderRows(cilinders);
      setMedischRows(medisch);

      if (settingsRes.data?.value) {
        try {
          const parsed = JSON.parse(settingsRes.data.value);
          if (parsed && typeof parsed === "object") {
            setLimitOverrides(parsed);
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      const syncMeta = syncMetaRes.data as { updated_at?: string } | null;
      setSyncTaskUpdatedAt(syncMeta?.updated_at || null);
    } catch (err: any) {
      console.error("[OmgevingsvergunningView] Fout bij laden:", err);
      setLoadError(err?.message || "Kon de Voorraad_Gemeente-tabellen niet ophalen.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchAllData(false);
  }, [fetchAllData]);

  const hasSyncedData =
    hoofdRows.length > 0 || cilinderRows.length > 0 || medischRows.length > 0;

  const model = useMemo(
    () =>
      buildPermitComplianceModel({
        hoofdRows,
        cilinderRows,
        medischRows,
        locationFilter: location as "all" | ProductionLocationKey,
        limitOverrides,
        includeZeroBaseline: !hasSyncedData && showBaselineWhenEmpty,
      }),
    [hoofdRows, cilinderRows, medischRows, location, limitOverrides, hasSyncedData, showBaselineWhenEmpty]
  );

  const persistLimitOverrides = async (nextOverrides: Record<string, number>) => {
    setSavingOverride(true);
    try {
      const serialized = JSON.stringify(nextOverrides);
      const { data: existing } = await supabase
        .from("app_settings")
        .select("id")
        .eq("key", OVERRIDES_SETTING_KEY)
        .maybeSingle();

      const { error } = existing
        ? await supabase
            .from("app_settings")
            .update({
              value: serialized,
              updated_at: new Date().toISOString(),
            })
            .eq("key", OVERRIDES_SETTING_KEY)
        : await supabase.from("app_settings").insert({
            key: OVERRIDES_SETTING_KEY,
            value: serialized,
            description: "Handmatige overrides op Vergunde_Max_Kg per Handelsnaam voor de Omgevingsvergunning",
          });

      if (error) throw error;
      setLimitOverrides(nextOverrides);
      setEditingSubstance(null);
      toast.success("Vergunde limiet bijgewerkt");
    } catch (err: any) {
      toast.error("Opslaan mislukt: " + (err?.message || "Onbekende fout"));
    } finally {
      setSavingOverride(false);
    }
  };

  const handleSaveLimit = async (substance: PermitSubstanceRow) => {
    const num = Number(editingMaxInput.replace(",", "."));
    if (!Number.isFinite(num) || num <= 0) {
      toast.error("Voer een geldige vergunde hoeveelheid (> 0 kg) in");
      return;
    }
    const next = { ...limitOverrides, [substance.handelsnaam]: num };
    await persistLimitOverrides(next);
  };

  const handleResetLimit = async (handelsnaam: string) => {
    const next = { ...limitOverrides };
    delete next[handelsnaam];
    await persistLimitOverrides(next);
  };

  const adrOptions = useMemo(
    () => Array.from(new Set(model.substances.map((s) => s.adrKlasse))).sort(),
    [model.substances]
  );

  const filteredSubstances = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = model.substances.filter((s) => {
      if (adrFilter !== "all" && s.adrKlasse !== adrFilter) return false;
      if (statusFilter === "attention" && s.status === "ok") return false;
      if (statusFilter === "exceeded" && s.status !== "exceeded") return false;
      if (!q) return true;
      const matchesMain = `${s.handelsnaam} ${s.unNummer} ${s.adrKlasse}`
        .toLowerCase()
        .includes(q);
      const matchesCyl = s.cylinderBreakdown.some((c) =>
        c.cdContentType.toLowerCase().includes(q)
      );
      return matchesMain || matchesCyl;
    });

    list.sort((a, b) => {
      const dir = sortAsc ? 1 : -1;
      switch (sortField) {
        case "name":
          return dir * a.handelsnaam.localeCompare(b.handelsnaam);
        case "actueelKg":
          return dir * (a.actueelKg - b.actueelKg);
        case "vergundKg":
          return dir * (a.vergundMaxKg - b.vergundMaxKg);
        case "cylinders":
          return dir * (a.totalCylinders - b.totalCylinders);
        case "pct":
        default:
          return dir * (a.utilizationPct - b.utilizationPct);
      }
    });
    return list;
  }, [model.substances, adrFilter, statusFilter, searchQuery, sortField, sortAsc]);

  const filteredCylinderMatrix = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return model.allCylinderRows.filter((c) => {
      if (segmentFilter === "medical" && c.medicalCount <= 0) return false;
      if (segmentFilter === "industrial" && c.industrialCount <= 0) return false;
      if (!q) return true;
      return `${c.handelsnaam} ${c.cdContentType} ${c.capacityLiters}L`
        .toLowerCase()
        .includes(q);
    });
  }, [model.allCylinderRows, segmentFilter, searchQuery]);

  const toggleExpand = (handelsnaam: string) => {
    setExpandedSubstances((prev) => {
      const next = new Set(prev);
      if (next.has(handelsnaam)) next.delete(handelsnaam);
      else next.add(handelsnaam);
      return next;
    });
  };

  const expandOrCollapseAll = () => {
    const expandable = filteredSubstances
      .filter((s) => s.cylinderBreakdown.length > 0)
      .map((s) => s.handelsnaam);
    if (expandedSubstances.size >= expandable.length && expandable.length > 0) {
      setExpandedSubstances(new Set());
    } else {
      setExpandedSubstances(new Set(expandable));
    }
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc((v) => !v);
    } else {
      setSortField(field);
      setSortAsc(field === "name");
    }
  };

  const activeLocationLabel = useMemo(() => {
    if (model.detectedLocationLabels.length > 0) {
      return model.detectedLocationLabels.join(" · ");
    }
    if (location === "sol_emmen") return "SOL Emmen";
    if (location === "sol_tilburg") return "SOL Tilburg";
    return "SOL Nederland (ERP Locatie 140)";
  }, [model.detectedLocationLabels, location]);

  const syncTimestampLabel = useMemo(() => {
    const ts = model.latestSyncedAt || syncTaskUpdatedAt;
    if (!ts) return "Nog niet gesynchroniseerd";
    try {
      return format(new Date(ts), "d MMM yyyy 'om' HH:mm", { locale: nl });
    } catch {
      return ts;
    }
  }, [model.latestSyncedAt, syncTaskUpdatedAt]);

  const exportToExcel = async () => {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();

      const mainSheetRows = model.substances.map((s) => ({
        Handelsnaam: s.handelsnaam,
        "UN-nummer": s.unNummer,
        "ADR-klasse": s.adrKlasse,
        "Cilinders (Totaal)": s.totalCylinders,
        "Cilinders (Medisch)": s.medicalCylinders,
        "Cilinders (Industrieel)": s.industrialCylinders,
        "Waterinhoud (L)": Math.round(s.liters),
        "Actueel Gewicht (kg)": Number(s.actueelKg.toFixed(1)),
        "Vergund Maximum (kg)": Number(s.vergundMaxKg.toFixed(1)),
        "Vrije Ruimte (kg)": Number(s.remainingKg.toFixed(1)),
        "Benutting (%)": Number(s.utilizationPct.toFixed(1)),
        Status: getPermitStatusLabel(s.status),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(mainSheetRows),
        "1. Vergunningstoets"
      );

      const cylSheetRows = model.allCylinderRows.map((c) => ({
        Handelsnaam: c.handelsnaam,
        "ERP-code (CdContentType)": c.cdContentType,
        "Cilindermaat (L)": c.capacityLiters,
        "Aantal Totaal": c.totalCount,
        "Waarvan Medisch (M)": c.medicalCount,
        "Waarvan Industrieel": c.industrialCount,
        "Liters Totaal": Math.round(c.totalLiters),
        "Gewicht Totaal (kg)": Number(c.totalKg.toFixed(1)),
        "Gewicht Medisch (kg)": Number(c.medicalKg.toFixed(1)),
        "Gewicht Industrieel (kg)": Number(c.industrialKg.toFixed(1)),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(cylSheetRows),
        "2. Cilinderopbouw & Medisch"
      );

      const adrSheetRows = model.adrSummaries.map((a) => ({
        "ADR-klasse": a.adrKlasse,
        "Aantal Stoffen": a.substanceCount,
        "Aantal Cilinders": a.totalCylinders,
        "Actueel Gewicht (kg)": Number(a.actueelKg.toFixed(1)),
        "Vergund Maximum (kg)": Number(a.vergundMaxKg.toFixed(1)),
        "Benutting (%)": Number(a.utilizationPct.toFixed(1)),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(adrSheetRows),
        "3. Samenvatting ADR"
      );

      const dateSlug = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `SOL_Omgevingsvergunning_Toetsing_${dateSlug}.xlsx`);
      toast.success("Excel-inspectierapport gedownload");
    } catch (err) {
      console.error(err);
      toast.error("Excel-export mislukt");
    }
  };

  const exportToPDF = async () => {
    try {
      const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
        import("jspdf"),
        import("jspdf-autotable"),
      ]);
      const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
      const nowStr = format(new Date(), "d MMMM yyyy HH:mm", { locale: nl });

      // SOL Header Banner
      doc.setFillColor(0, 75, 134);
      doc.rect(0, 0, 297, 22, "F");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(14);
      doc.text("SOL Nederland B.V. — Toetsing Omgevingsvergunning Actuele Voorraad", 14, 11);
      doc.setFontSize(9);
      doc.text(
        `Vestiging: ${activeLocationLabel}   |   Laatste ERP-sync: ${syncTimestampLabel}   |   Gegenereerd: ${nowStr}`,
        14,
        17.5
      );

      // Summary Line
      doc.setTextColor(30, 41, 59);
      doc.setFontSize(10);
      doc.text(
        `Algehele status: ${getPermitStatusLabel(model.overallStatus)}   |   Conform: ${model.totals.compliantSubstanceCount}/${model.totals.substanceCount} stoffen   |   Totaal: ${formatNumber(model.totals.actueelKg, 1)} / ${formatNumber(model.totals.vergundMaxKg, 0)} kg (${formatNumber(model.totals.utilizationPct, 1)}%)   |   Cilinders: ${formatNumber(model.totals.totalCylinders, 0)} (waarvan ${formatNumber(model.totals.medicalCylinders, 0)} medisch)`,
        14,
        29
      );

      autoTable(doc, {
        startY: 34,
        head: [
          [
            "Handelsnaam",
            "UN-nr.",
            "ADR-klasse",
            "Cilinders (Tot / Med)",
            "Waterinhoud (L)",
            "Actueel (kg)",
            "Vergund max (kg)",
            "Vrije ruimte (kg)",
            "Benutting",
            "Status",
          ],
        ],
        body: model.substances.map((s) => [
          s.handelsnaam,
          s.unNummer,
          s.adrKlasse,
          `${formatNumber(s.totalCylinders, 0)} (${formatNumber(s.medicalCylinders, 0)} med.)`,
          `${formatNumber(s.liters, 0)} L`,
          `${formatNumber(s.actueelKg, 1)} kg`,
          `${formatNumber(s.vergundMaxKg, 0)} kg`,
          `${s.remainingKg >= 0 ? "+" : ""}${formatNumber(s.remainingKg, 1)} kg`,
          `${formatNumber(s.utilizationPct, 1)}%`,
          getPermitStatusLabel(s.status),
        ]),
        headStyles: { fillColor: [0, 75, 134], textColor: 255, fontSize: 8.5 },
        bodyStyles: { fontSize: 8 },
        alternateRowStyles: { fillColor: [246, 249, 252] },
        didParseCell: (data) => {
          if (data.section === "body" && (data.column.index === 8 || data.column.index === 9)) {
            const row = model.substances[data.row.index];
            if (!row) return;
            if (row.status === "exceeded" || row.status === "critical") {
              data.cell.styles.textColor = [201, 72, 34];
              data.cell.styles.fontStyle = "bold";
            } else if (row.status === "warning") {
              data.cell.styles.textColor = [180, 83, 9];
              data.cell.styles.fontStyle = "bold";
            }
          }
        },
      });

      if (model.allCylinderRows.length > 0) {
        doc.addPage();
        doc.setFillColor(0, 75, 134);
        doc.rect(0, 0, 297, 16, "F");
        doc.setTextColor(255, 255, 255);
        doc.setFontSize(12);
        doc.text("Bijlage: Cilinderopbouw & Splitsing Medisch / Industrieel", 14, 10.5);

        autoTable(doc, {
          startY: 22,
          head: [
            [
              "Handelsnaam",
              "ERP-code (CdContentType)",
              "Inhoud (L)",
              "Totaal cilinders",
              "Medisch (M)",
              "Industrieel",
              "Totaal Liters",
              "Gewicht (kg)",
            ],
          ],
          body: model.allCylinderRows.map((c) => [
            c.handelsnaam,
            c.cdContentType,
            `${formatNumber(c.capacityLiters, 0)} L`,
            formatNumber(c.totalCount, 0),
            formatNumber(c.medicalCount, 0),
            formatNumber(c.industrialCount, 0),
            `${formatNumber(c.totalLiters, 0)} L`,
            `${formatNumber(c.totalKg, 1)} kg`,
          ]),
          headStyles: { fillColor: [0, 75, 134], textColor: 255, fontSize: 8.5 },
          bodyStyles: { fontSize: 8 },
          alternateRowStyles: { fillColor: [246, 249, 252] },
        });
      }

      const pageCount = doc.getNumberOfPages();
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i);
        doc.setFontSize(7.5);
        doc.setTextColor(130);
        doc.text(
          `SOL Nederland B.V. — Inspectierapport Omgevingsvergunning — Pagina ${i} van ${pageCount}`,
          14,
          203
        );
      }

      const dateSlug = new Date().toISOString().slice(0, 10);
      doc.save(`SOL_Omgevingsvergunning_Inspectierapport_${dateSlug}.pdf`);
      toast.success("PDF-inspectierapport gedownload");
    } catch (err) {
      console.error(err);
      toast.error("PDF-export mislukt");
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-14 flex items-center justify-center gap-2.5 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin text-[#004B86] dark:text-[#62B5E5]" />
          Vergunningstoets en actuele voorraad laden...
        </CardContent>
      </Card>
    );
  }

  const exceededNames = model.substances
    .filter((s) => s.status === "exceeded")
    .map((s) => `${s.handelsnaam} (+${formatNumber(Math.abs(s.remainingKg), 1)} kg)`);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Inspection Compliance Header Banner */}
      <div className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "p-2.5 rounded-xl shrink-0",
                model.overallStatus === "exceeded"
                  ? "bg-destructive/15 text-destructive"
                  : model.overallStatus === "critical"
                  ? "bg-[#F26B43]/15 text-[#F26B43]"
                  : model.overallStatus === "warning"
                  ? "bg-amber-500/15 text-amber-600"
                  : "bg-[#004B86]/10 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]"
              )}
            >
              {model.overallStatus === "ok" ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <ShieldAlert className="h-6 w-6" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                  Toetsing Omgevingsvergunning
                </h2>
                {model.substances.length > 0 && (
                  <Badge
                    variant="outline"
                    className={cn("text-xs px-2.5 py-0.5", getStatusBadgeClasses(model.overallStatus))}
                  >
                    {model.overallStatus === "ok" && "Volledig conform vergunning"}
                    {model.overallStatus === "warning" && "Conform · Aandachtsdrempel (≥80%)"}
                    {model.overallStatus === "critical" && "Conform · Kritieke drempel (≥95%)"}
                    {model.overallStatus === "exceeded" && "Overschrijding vergunde limiet"}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Vestiging: <strong className="text-foreground">{activeLocationLabel}</strong>
                </span>
                <span>•</span>
                <span>
                  Laatste ERP-sync: <strong className="text-foreground">{syncTimestampLabel}</strong>
                </span>
                <span>•</span>
                <span>Bron: 3 gekoppelde Voorraad_Gemeente-tabellen (excl. klantcilinders CL*)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchAllData(true)}
              disabled={refreshing}
              className="gap-1.5"
            >
              <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
              Vernieuwen
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  disabled={model.substances.length === 0}
                  className="gap-1.5 bg-[#004B86] hover:bg-[#003B6B] text-white"
                >
                  <Download className="h-4 w-4" />
                  Inspectierapport
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs">
                  Rapportage Gemeente / Omgevingsdienst
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void exportToPDF()}>
                  <FileText className="h-4 w-4 mr-2 text-[#004B86] dark:text-[#62B5E5]" />
                  PDF-inspectierapport (incl. bijlage)
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportToExcel()}>
                  <FileSpreadsheet className="h-4 w-4 mr-2 text-emerald-600" />
                  Excel-werkmap (3 tabbladen)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {exceededNames.length > 0 && (
          <div className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 flex items-start gap-3 text-sm text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Let op: Vergunde opslaglimiet overschreden voor {exceededNames.join(", ")}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Controleer de cilinderopbouw hieronder of plan afvoer / herverdeling in om binnen de
                omgevingsvergunning te blijven.
              </p>
            </div>
          </div>
        )}

        {loadError && (
          <div className="mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            Fout bij laden van gegevens: {loadError}
          </div>
        )}
      </div>

      {/* Empty Sync State Notice (before first desktop SQL sync run) */}
      {!hasSyncedData && (
        <Card className="border border-[#62B5E5]/40 bg-[#62B5E5]/5">
          <CardContent className="py-6 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-[#004B86]/10 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5] shrink-0">
                <Database className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold text-sm sm:text-base">
                  Wachtend op eerste ERP-synchronisatie van Voorraad_Gemeente
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground max-w-2xl">
                  De drie tabellen (<code>Voorraad_Gemeente</code>,{" "}
                  <code>Voorraad_Gemeente_Cilinders</code> en{" "}
                  <code>Voorraad_Gemeente_Cilinders_Medisch</code>) staan geconfigureerd op{" "}
                  <strong>Volledige verversing (Hard Sync)</strong>. Zodra de SOL SQL Sync
                  desktop-app draait, verschijnt hier automatisch de actuele voorraadtoetsing.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant={showBaselineWhenEmpty ? "secondary" : "outline"}
                size="sm"
                onClick={() => setShowBaselineWhenEmpty((v) => !v)}
              >
                {showBaselineWhenEmpty
                  ? "Referentielimieten verbergen"
                  : "Vergunde referentielimieten tonen"}
              </Button>
              {isAdmin && (
                <Button variant="outline" size="sm" asChild>
                  <Link to="/sync-instellingen">Sync-instellingen</Link>
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 4 Compliance KPI Cards */}
      {model.substances.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Stoffen binnen vergunning */}
          <Card className="border border-border/80 border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Stoffen binnen limiet
                </span>
                <Scale className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5]" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-extrabold tabular-nums">
                  {model.totals.compliantSubstanceCount} / {model.totals.substanceCount}
                </span>
                <span className="text-xs text-muted-foreground">conform</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {model.totals.exceededCount > 0 && (
                  <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                    {model.totals.exceededCount} overschrijding
                  </Badge>
                )}
                {model.totals.criticalCount > 0 && (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-[#F26B43]/40 text-[#F26B43]"
                  >
                    {model.totals.criticalCount} kritiek (≥95%)
                  </Badge>
                )}
                {model.totals.warningCount > 0 && (
                  <Badge
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 border-amber-500/40 text-amber-600"
                  >
                    {model.totals.warningCount} aandacht (≥80%)
                  </Badge>
                )}
                {model.totals.exceededCount === 0 &&
                  model.totals.criticalCount === 0 &&
                  model.totals.warningCount === 0 && (
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Alle stoffen ruim onder 80%
                    </span>
                  )}
              </div>
            </CardContent>
          </Card>

          {/* KPI 2: Totale massa vs. Totaal vergund */}
          <Card className="border border-border/80 border-t-[3px] border-t-[#62B5E5]">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Totale opslag vs. vergund
                </span>
                <Cylinder className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5]" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold tabular-nums">
                  {formatNumber(model.totals.actueelKg, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {formatNumber(model.totals.vergundMaxKg, 0)} kg
                  </span>
                </span>
                <span className="text-sm font-bold tabular-nums text-[#004B86] dark:text-[#62B5E5]">
                  {formatNumber(model.totals.utilizationPct, 1)}%
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#004B86] dark:bg-[#62B5E5] transition-all"
                    style={{ width: `${Math.min(100, model.totals.utilizationPct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground">
                  <span>{formatNumber(model.totals.liters, 0)} L waterinhoud</span>
                  <span>
                    Restruimte: {model.totals.remainingKg >= 0 ? "+" : ""}
                    {formatNumber(model.totals.remainingKg, 0)} kg
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* KPI 3: Opbouw per ADR-gevarenklasse */}
          <Card className="border border-border/80 border-t-[3px] border-t-[#F26B43]">
            <CardContent className="pt-4 pb-4 px-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Opbouw per ADR-klasse
                </span>
                <Flame className="h-4 w-4 text-[#F26B43]" />
              </div>
              <div className="space-y-1.5 pt-0.5">
                {model.adrSummaries.map((adr) => (
                  <div
                    key={adr.adrKlasse}
                    className="flex items-center justify-between text-xs gap-2"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <img
                        src={adr.adrIconSrc}
                        alt={adr.adrKlasse}
                        className="w-4 h-4 shrink-0"
                      />
                      <span className="font-medium truncate">{adr.adrKlasse}</span>
                    </div>
                    <span className="tabular-nums text-muted-foreground shrink-0">
                      <strong className="text-foreground">
                        {formatNumber(adr.actueelKg, 0)}
                      </strong>{" "}
                      / {formatNumber(adr.vergundMaxKg, 0)} kg
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* KPI 4: Medisch vs. Industrieel */}
          <Card className="border border-border/80 border-t-[3px] border-t-emerald-500">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Medisch vs. Industrieel
                </span>
                <HeartPulse className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold tabular-nums">
                  {formatNumber(model.totals.totalCylinders, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">cilinders</span>
                </span>
                <span className="text-xs font-semibold text-[#004B86] dark:text-[#62B5E5] tabular-nums">
                  {formatNumber(model.totals.medicalCylinderSharePct, 0)}% medisch
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-[#004B86]/20 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, model.totals.medicalCylinderSharePct)}%` }}
                    title="Medische cilinders"
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    Medisch: <strong className="text-foreground">{formatNumber(model.totals.medicalCylinders, 0)}</strong> (
                    {formatNumber(model.totals.medicalKg, 0)} kg)
                  </span>
                  <span>
                    Ind.: <strong className="text-foreground">{formatNumber(model.totals.industrialCylinders, 0)}</strong>
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Main Content Card: Mode Toggle + Filters + Master-Detail or Flat Cylinder Matrix */}
      {model.substances.length > 0 && (
        <Card className="border border-border/80">
          <CardHeader className="pb-4 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg">
                  {viewMode === "substances"
                    ? "Vergunningstoets per Handelsnaam & UN-nummer"
                    : "Volledige Cilinderopbouw (Totaal vs. Medisch)"}
                </CardTitle>
                <CardDescription>
                  {viewMode === "substances"
                    ? "Klik op een stof om de onderliggende cilindermaten en de splitsing Medisch (M) / Industrieel te bekijken."
                    : "Gecombineerde detailweergave van Voorraad_Gemeente_Cilinders en Voorraad_Gemeente_Cilinders_Medisch."}
                </CardDescription>
              </div>

              {/* View Mode Switcher */}
              <div className="inline-flex rounded-lg border border-border bg-muted/40 p-1 self-start">
                <button
                  type="button"
                  onClick={() => setViewMode("substances")}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                    viewMode === "substances"
                      ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Vergunningstoets ({model.substances.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cylinders")}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                    viewMode === "cylinders"
                      ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Alle cilindermaten ({model.allCylinderRows.length})
                </button>
              </div>
            </div>

            {/* Filter Toolbar */}
            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
              <div className="relative flex-1 min-w-[220px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    viewMode === "substances"
                      ? "Zoek op handelsnaam, UN-nummer, ADR-klasse of ERP-code..."
                      : "Zoek op handelsnaam, ERP-code (CdContentType) of cilindermaat..."
                  }
                  className="pl-9 h-9"
                />
              </div>

              {viewMode === "substances" ? (
                <>
                  <Select value={adrFilter} onValueChange={setAdrFilter}>
                    <SelectTrigger className="w-full sm:w-[185px] h-9">
                      <SelectValue placeholder="ADR-klasse" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle ADR-klassen</SelectItem>
                      {adrOptions.map((adr) => (
                        <SelectItem key={adr} value={adr}>
                          {adr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Select
                    value={statusFilter}
                    onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                  >
                    <SelectTrigger className="w-full sm:w-[195px] h-9">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Alle statussen</SelectItem>
                      <SelectItem value="attention">Aandacht &amp; Kritiek (≥80%)</SelectItem>
                      <SelectItem value="exceeded">Alleen overschrijding (&gt;100%)</SelectItem>
                    </SelectContent>
                  </Select>

                  {model.allCylinderRows.length > 0 && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9"
                      onClick={expandOrCollapseAll}
                    >
                      {expandedSubstances.size > 0 ? "Alles inklappen" : "Alles uitklappen"}
                    </Button>
                  )}
                </>
              ) : (
                <Select
                  value={segmentFilter}
                  onValueChange={(v) => setSegmentFilter(v as CylinderSegmentFilter)}
                >
                  <SelectTrigger className="w-full sm:w-[210px] h-9">
                    <SelectValue placeholder="Bestemming" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle cilinders (Medisch + Ind.)</SelectItem>
                    <SelectItem value="medical">Alleen Medisch (CdUseDestination = M)</SelectItem>
                    <SelectItem value="industrial">Alleen Industrieel / Technisch</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </div>
          </CardHeader>

          <CardContent>
            {viewMode === "substances" ? (
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/35">
                      <TableHead className="w-9" />
                      <TableHead>
                        <button
                          type="button"
                          onClick={() => toggleSort("name")}
                          className="font-semibold hover:text-foreground inline-flex items-center gap-1"
                        >
                          Stof &amp; UN-nummer
                        </button>
                      </TableHead>
                      <TableHead>ADR-klasse</TableHead>
                      <TableHead className="text-right">
                        <button
                          type="button"
                          onClick={() => toggleSort("cylinders")}
                          className="font-semibold hover:text-foreground inline-flex items-center gap-1 ml-auto"
                        >
                          Cilinders
                        </button>
                      </TableHead>
                      <TableHead className="text-right">Waterinhoud</TableHead>
                      <TableHead className="text-right">
                        <button
                          type="button"
                          onClick={() => toggleSort("actueelKg")}
                          className="font-semibold hover:text-foreground inline-flex items-center gap-1 ml-auto"
                        >
                          Actueel (kg)
                        </button>
                      </TableHead>
                      <TableHead className="text-right">
                        <button
                          type="button"
                          onClick={() => toggleSort("vergundKg")}
                          className="font-semibold hover:text-foreground inline-flex items-center gap-1 ml-auto"
                        >
                          Vergund max (kg)
                        </button>
                      </TableHead>
                      <TableHead className="text-right">Vrije ruimte</TableHead>
                      <TableHead className="min-w-[190px]">
                        <button
                          type="button"
                          onClick={() => toggleSort("pct")}
                          className="font-semibold hover:text-foreground inline-flex items-center gap-1"
                        >
                          Benutting vergunning
                        </button>
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {filteredSubstances.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-10 text-muted-foreground">
                          Geen stoffen gevonden voor het huidige filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredSubstances.map((s) => {
                        const isExpanded = expandedSubstances.has(s.handelsnaam);
                        const hasBreakdown = s.cylinderBreakdown.length > 0;
                        const isEditingLimit = editingSubstance === s.handelsnaam;

                        return (
                          <Fragment key={s.handelsnaam}>
                            <TableRow
                              onClick={() => hasBreakdown && toggleExpand(s.handelsnaam)}
                              className={cn(
                                "transition-colors",
                                hasBreakdown && "cursor-pointer hover:bg-muted/40",
                                s.status === "exceeded" && "bg-destructive/5 hover:bg-destructive/10",
                                isExpanded && "bg-muted/25"
                              )}
                            >
                              <TableCell className="pr-0">
                                {hasBreakdown ? (
                                  isExpanded ? (
                                    <ChevronDown className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5]" />
                                  ) : (
                                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                                  )
                                ) : (
                                  <span className="inline-block w-4" />
                                )}
                              </TableCell>

                              <TableCell>
                                <div className="flex items-center gap-2.5">
                                  <img
                                    src={s.adrIconSrc}
                                    alt={s.adrKlasse}
                                    className="w-7 h-7 shrink-0"
                                  />
                                  <div>
                                    <div className="font-semibold text-sm text-foreground">
                                      {s.handelsnaam}
                                    </div>
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-mono px-1.5 py-0 mt-0.5"
                                    >
                                      {s.unNummer}
                                    </Badge>
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell>
                                <span className="text-xs font-medium text-muted-foreground">
                                  {s.adrKlasse}
                                </span>
                              </TableCell>

                              <TableCell className="text-right tabular-nums">
                                <div className="font-semibold text-sm">
                                  {formatNumber(s.totalCylinders, 0)}
                                </div>
                                {s.medicalCylinders > 0 && (
                                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                    waarvan {formatNumber(s.medicalCylinders, 0)} med.
                                  </div>
                                )}
                              </TableCell>

                              <TableCell className="text-right tabular-nums text-sm text-muted-foreground">
                                {formatNumber(s.liters, 0)} L
                              </TableCell>

                              <TableCell className="text-right tabular-nums font-bold text-sm">
                                {formatNumber(s.actueelKg, 1)} kg
                              </TableCell>

                              <TableCell
                                className="text-right tabular-nums text-sm"
                                onClick={(e) => e.stopPropagation()}
                              >
                                {isEditingLimit ? (
                                  <div className="inline-flex items-center justify-end gap-1">
                                    <Input
                                      type="number"
                                      min={1}
                                      step="any"
                                      value={editingMaxInput}
                                      onChange={(e) => setEditingMaxInput(e.target.value)}
                                      className="h-7 w-24 text-right text-xs px-2"
                                      autoFocus
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") void handleSaveLimit(s);
                                        if (e.key === "Escape") setEditingSubstance(null);
                                      }}
                                    />
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7 text-emerald-600"
                                      disabled={savingOverride}
                                      onClick={() => void handleSaveLimit(s)}
                                      aria-label="Vergunde limiet opslaan"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                    </Button>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-7 w-7"
                                      onClick={() => setEditingSubstance(null)}
                                      aria-label="Bewerken annuleren"
                                    >
                                      <X className="h-3.5 w-3.5" />
                                    </Button>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center justify-end gap-1.5 group">
                                    <span>{formatNumber(s.vergundMaxKg, 0)} kg</span>
                                    {s.hasCustomOverride && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] px-1 py-0 border-[#62B5E5]/50 text-[#004B86] dark:text-[#62B5E5]"
                                        title={`Aangepaste limiet (standaard SQL: ${formatNumber(s.defaultVergundMaxKg, 0)} kg)`}
                                      >
                                        Aangepast
                                      </Badge>
                                    )}
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingSubstance(s.handelsnaam);
                                          setEditingMaxInput(String(s.vergundMaxKg));
                                        }}
                                        className="opacity-60 hover:opacity-100 text-muted-foreground hover:text-foreground p-0.5 rounded"
                                        title="Vergunde limiet aanpassen"
                                        aria-label={`Vergunde limiet aanpassen voor ${s.handelsnaam}`}
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                    )}
                                    {isAdmin && s.hasCustomOverride && (
                                      <button
                                        type="button"
                                        onClick={() => void handleResetLimit(s.handelsnaam)}
                                        className="opacity-60 hover:opacity-100 text-muted-foreground hover:text-destructive p-0.5 rounded"
                                        title="Terugzetten naar standaard SQL-limiet"
                                        aria-label={`Standaardlimiet herstellen voor ${s.handelsnaam}`}
                                      >
                                        <RotateCcw className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </TableCell>

                              <TableCell
                                className={cn(
                                  "text-right tabular-nums text-xs font-semibold",
                                  s.remainingKg < 0
                                    ? "text-destructive"
                                    : "text-emerald-700 dark:text-emerald-400"
                                )}
                              >
                                {s.remainingKg >= 0 ? "+" : ""}
                                {formatNumber(s.remainingKg, 1)} kg
                              </TableCell>

                              <TableCell>
                                <div className="space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <Badge
                                      variant="outline"
                                      className={cn(
                                        "text-[10px] px-1.5 py-0",
                                        getStatusBadgeClasses(s.status)
                                      )}
                                    >
                                      {getPermitStatusLabel(s.status)}
                                    </Badge>
                                    <span className="text-xs font-bold tabular-nums">
                                      {formatNumber(s.utilizationPct, 1)}%
                                    </span>
                                  </div>
                                  <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                                    <div
                                      className={cn(
                                        "h-full rounded-full transition-all",
                                        getProgressBarColor(s.status)
                                      )}
                                      style={{ width: `${Math.min(100, s.utilizationPct)}%` }}
                                    />
                                  </div>
                                </div>
                              </TableCell>
                            </TableRow>

                            {/* Expandable Level 2 & 3 Drill-Down: Cilinders + Medisch Matrix */}
                            {isExpanded && hasBreakdown && (
                              <TableRow className="bg-muted/20 hover:bg-muted/20">
                                <TableCell colSpan={9} className="p-0">
                                  <div className="px-4 sm:px-8 py-4 border-l-4 border-l-[#004B86] dark:border-l-[#62B5E5] space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                                        <Cylinder className="h-3.5 w-3.5 text-[#004B86] dark:text-[#62B5E5]" />
                                        Cilinderonderbouwing voor {s.handelsnaam} ({s.unNummer})
                                      </span>
                                      <span className="text-muted-foreground tabular-nums">
                                        Medisch: <strong>{formatNumber(s.medicalKg, 1)} kg</strong> ·
                                        Industrieel: <strong>{formatNumber(s.industrialKg, 1)} kg</strong>
                                      </span>
                                    </div>

                                    <div className="rounded-md border bg-background overflow-x-auto">
                                      <Table>
                                        <TableHeader>
                                          <TableRow className="text-xs">
                                            <TableHead className="h-8">ERP-code (CdContentType)</TableHead>
                                            <TableHead className="h-8 text-right">Cilindermaat</TableHead>
                                            <TableHead className="h-8 text-right">Totaal aantal</TableHead>
                                            <TableHead className="h-8 text-right">Waarvan Medisch (M)</TableHead>
                                            <TableHead className="h-8 text-right">Waarvan Industrieel</TableHead>
                                            <TableHead className="h-8 text-right">Waterinhoud</TableHead>
                                            <TableHead className="h-8 text-right">Gewicht (kg)</TableHead>
                                            <TableHead className="h-8 text-right">Aandeel stof</TableHead>
                                          </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                          {s.cylinderBreakdown.map((c) => (
                                            <TableRow key={c.key} className="text-xs">
                                              <TableCell className="py-2 font-mono font-medium">
                                                {c.cdContentType}
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums">
                                                {formatNumber(c.capacityLiters, 0)} L
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums font-semibold">
                                                {formatNumber(c.totalCount, 0)}
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums">
                                                {c.medicalCount > 0 ? (
                                                  <Badge
                                                    variant="outline"
                                                    className="text-[10px] px-1.5 py-0 border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                                                  >
                                                    {formatNumber(c.medicalCount, 0)} med.
                                                  </Badge>
                                                ) : (
                                                  <span className="text-muted-foreground">0</span>
                                                )}
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums">
                                                {formatNumber(c.industrialCount, 0)}
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums text-muted-foreground">
                                                {formatNumber(c.totalLiters, 0)} L
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums font-semibold">
                                                {formatNumber(c.totalKg, 1)} kg
                                              </TableCell>
                                              <TableCell className="py-2 text-right tabular-nums text-muted-foreground">
                                                {formatNumber(c.shareOfSubstanceKgPct, 1)}%
                                              </TableCell>
                                            </TableRow>
                                          ))}
                                        </TableBody>
                                      </Table>
                                    </div>
                                  </div>
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </div>
            ) : (
              /* Flat Cylinder Matrix View (Tables 2 & 3 Combined) */
              <div className="rounded-lg border overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/35">
                      <TableHead>Handelsnaam</TableHead>
                      <TableHead>ERP-code (CdContentType)</TableHead>
                      <TableHead className="text-right">Cilindermaat (L)</TableHead>
                      <TableHead className="text-right">Totaal cilinders</TableHead>
                      <TableHead className="text-right">Medisch (M)</TableHead>
                      <TableHead className="text-right">Industrieel</TableHead>
                      <TableHead className="text-right">Waterinhoud (L)</TableHead>
                      <TableHead className="text-right">Totaal gewicht (kg)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredCylinderMatrix.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={8} className="text-center py-10 text-muted-foreground">
                          Geen cilinderregels gevonden voor het geselecteerde filter.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredCylinderMatrix.map((c) => (
                        <TableRow key={c.key}>
                          <TableCell className="font-semibold text-sm">{c.handelsnaam}</TableCell>
                          <TableCell className="font-mono text-xs">{c.cdContentType}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatNumber(c.capacityLiters, 0)} L
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-semibold">
                            {formatNumber(c.totalCount, 0)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {c.medicalCount > 0 ? (
                              <Badge
                                variant="outline"
                                className="text-xs border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              >
                                {formatNumber(c.medicalCount, 0)} ({formatNumber(c.medicalKg, 1)} kg)
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground text-xs">—</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatNumber(c.industrialCount, 0)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-muted-foreground">
                            {formatNumber(c.totalLiters, 0)} L
                          </TableCell>
                          <TableCell className="text-right tabular-nums font-bold">
                            {formatNumber(c.totalKg, 1)} kg
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}

            {/* Footnote explaining methodology */}
            <div className="mt-4 flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3.5 py-2.5 border border-border/50">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#004B86] dark:text-[#62B5E5]" />
              <span>
                <strong>Rekenmethodiek Omgevingsvergunning:</strong> Gebaseerd op gevulde cilinders
                op locatie (unieke serienummers, exclusief klanteigendom <code>CL*</code>).
                Gasgewichten worden berekend uit waterinhoud (L) × soortelijke vulfactor (o.a. O₂
                0,286 · Ar 0,364 · N₂ 0,250 · CO₂/N₂O 0,750 · Acetyleen 0,185 · He 0,036 · H₂
                0,018 kg/L).
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
