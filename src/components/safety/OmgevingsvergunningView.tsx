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
  Container,
  Cylinder,
  Database,
  Download,
  FileCheck2,
  FileSpreadsheet,
  FileText,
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
  EMMEN_PERMIT_METADATA,
  getPermitStatusLabel,
  type OxygenAssessmentMode,
  type PermitComplianceStatus,
  type PermitSubstanceRow,
  type VoorraadGemeenteCilinderRow,
  type VoorraadGemeenteMedischRow,
  type VoorraadGemeenteRow,
} from "@/lib/omgevingsvergunning";
import type { ProductionLocationKey } from "@/lib/productionMetrics";

const OVERRIDES_SETTING_KEY = "omgevingsvergunning_limit_overrides";
const PERMIT_CACHE_TTL_MS = 5 * 60 * 1000;

interface PermitCachedBundle {
  hoofd: VoorraadGemeenteRow[];
  cilinders: VoorraadGemeenteCilinderRow[];
  medisch: VoorraadGemeenteMedischRow[];
  limitOverrides: Record<string, number>;
  syncTaskUpdatedAt: string | null;
  ts: number;
}

let permitDataCache: PermitCachedBundle | null = null;

interface OmgevingsvergunningViewProps {
  location: "all" | "sol_emmen" | "sol_tilburg";
  isAdmin?: boolean;
}

type ViewMode = "substances" | "cylinders";
type SubstanceScopeFilter = "all" | "regulated" | "inert";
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
      return "bg-sol-coral/15 text-[#C94822] dark:text-sol-coral border-sol-coral/40 font-semibold";
    case "warning":
      return "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/35 font-medium";
    case "exempt":
      return "bg-muted text-muted-foreground border-border font-normal";
    default:
      return "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-medium";
  }
}

function getProgressBarColor(status: PermitComplianceStatus): string {
  switch (status) {
    case "exceeded":
      return "bg-destructive";
    case "critical":
      return "bg-sol-coral";
    case "warning":
      return "bg-amber-500";
    default:
      return "bg-sol-blue dark:bg-sol-sky";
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
  const [showBaselineWhenEmpty, setShowBaselineWhenEmpty] = useState(true);
  const [oxygenMode, setOxygenMode] = useState<OxygenAssessmentMode>("cylinders_only");

  // UI filters & state
  const [viewMode, setViewMode] = useState<ViewMode>("substances");
  const [scopeFilter, setScopeFilter] = useState<SubstanceScopeFilter>("all");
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
    if (
      !isManualRefresh &&
      import.meta.env.MODE !== "test" &&
      permitDataCache &&
      Date.now() - permitDataCache.ts < PERMIT_CACHE_TTL_MS
    ) {
      setHoofdRows(permitDataCache.hoofd);
      setCilinderRows(permitDataCache.cilinders);
      setMedischRows(permitDataCache.medisch);
      setLimitOverrides(permitDataCache.limitOverrides);
      setSyncTaskUpdatedAt(permitDataCache.syncTaskUpdatedAt);
      setLoading(false);
      return;
    }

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

      let parsedOverrides: Record<string, number> = {};
      if (settingsRes.data?.value) {
        try {
          const parsed = JSON.parse(settingsRes.data.value);
          if (parsed && typeof parsed === "object") {
            parsedOverrides = parsed;
            setLimitOverrides(parsed);
          }
        } catch {
          // Ignore malformed JSON
        }
      }

      const syncMeta = syncMetaRes.data as { updated_at?: string } | null;
      const updatedAt = syncMeta?.updated_at || null;
      setSyncTaskUpdatedAt(updatedAt);

      if (import.meta.env.MODE !== "test") {
        permitDataCache = {
          hoofd,
          cilinders,
          medisch,
          limitOverrides: parsedOverrides,
          syncTaskUpdatedAt: updatedAt,
          ts: Date.now(),
        };
      }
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
        oxygenMode,
        includeZeroBaseline: showBaselineWhenEmpty,
      }),
    [
      hoofdRows,
      cilinderRows,
      medischRows,
      location,
      limitOverrides,
      oxygenMode,
      showBaselineWhenEmpty,
    ]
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
            description:
              "Handmatige overrides op Vergunde_Max_Kg per Handelsnaam voor de Omgevingsvergunning",
          });

      if (error) throw error;
      setLimitOverrides(nextOverrides);
      if (permitDataCache) {
        permitDataCache = { ...permitDataCache, limitOverrides: nextOverrides };
      }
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
      if (scopeFilter === "regulated" && s.vergundMaxKg === null) return false;
      if (scopeFilter === "inert" && s.vergundMaxKg !== null) return false;
      if (adrFilter !== "all" && s.adrKlasse !== adrFilter) return false;
      if (statusFilter === "attention" && (s.status === "ok" || s.status === "exempt"))
        return false;
      if (statusFilter === "exceeded" && s.status !== "exceeded") return false;
      if (!q) return true;
      const matchesMain = `${s.displayName} ${s.handelsnaam} ${s.unNummer} ${s.adrKlasse} ${s.erpCodes.join(" ")}`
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
          return dir * a.displayName.localeCompare(b.displayName);
        case "actueelKg":
          return dir * (a.actueelKg - b.actueelKg);
        case "vergundKg":
          return dir * ((a.vergundMaxKg ?? -1) - (b.vergundMaxKg ?? -1));
        case "cylinders":
          return dir * (a.totalCylinders - b.totalCylinders);
        case "pct":
        default: {
          const aReg = a.utilizationPct !== null ? 1 : 0;
          const bReg = b.utilizationPct !== null ? 1 : 0;
          if (aReg !== bReg) return bReg - aReg;
          if (a.utilizationPct !== null && b.utilizationPct !== null) {
            return dir * (a.utilizationPct - b.utilizationPct);
          }
          return b.actueelKg - a.actueelKg;
        }
      }
    });
    return list;
  }, [
    model.substances,
    scopeFilter,
    adrFilter,
    statusFilter,
    searchQuery,
    sortField,
    sortAsc,
  ]);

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

  const syncTimestampLabel = useMemo(() => {
    const ts = model.latestSyncedAt || syncTaskUpdatedAt;
    if (!ts) return "Nog niet gesynchroniseerd";
    try {
      return format(new Date(ts), "d MMM yyyy 'om' HH:mm", { locale: nl });
    } catch {
      return ts;
    }
  }, [model.latestSyncedAt, syncTaskUpdatedAt]);

  const oxygenRow = useMemo(
    () => model.substances.find((s) => s.permitCategoryKey === "zuurstof"),
    [model.substances]
  );

  const exportToExcel = async () => {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();

      const catSheetRows = model.permitCategories.map((c) => ({
        "Vergunningscategorie (Besluit 97809)": c.title,
        "BRZO-categorie": c.brzoCode,
        "Wm-aanduiding": c.wmsClassification,
        "ADR-klasse": c.adrLabel,
        "Cilinders (kg)": Number(c.cylinderKg.toFixed(1)),
        "Bulk tank/auto (kg)": Number(c.bulkKg.toFixed(1)),
        "Totaal Actueel (kg)": Number(c.actueelKg.toFixed(1)),
        "Vergund Maximum (kg)": Number(c.vergundMaxKg.toFixed(1)),
        "Vrije Ruimte (kg)": Number(c.remainingKg.toFixed(1)),
        "Benutting Vergunning (%)": Number(c.utilizationPct.toFixed(1)),
        "BRZO-drempel (kg)": c.brzoThresholdKg,
        "Afstand tot BRZO (%)": Number(c.brzoRatioPct.toFixed(1)),
        Status: getPermitStatusLabel(c.status),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(catSheetRows),
        "1. Vergunningscategorieen"
      );

      const mainSheetRows = model.substances.map((s) => ({
        Stofnaam: s.displayName,
        "ERP-sleutel": s.handelsnaam,
        "UN-nummer": s.unNummer,
        "ADR-klasse": s.adrKlasse,
        "BRZO-referentie": s.brzoReference || "Vrijgesteld (Inert)",
        "Cilinders (Totaal)": s.totalCylinders,
        "Cilinders (Medisch)": s.medicalCylinders,
        "Cilinders (Industrieel)": s.industrialCylinders,
        "Waterinhoud (L)": Math.round(s.liters),
        "Cilindergewicht (kg)": Number(s.cylinderActueelKg.toFixed(1)),
        "Gereserveerd Bulk (kg)": Number(s.bulkReservedKg.toFixed(1)),
        "Totaal Toetsgewicht (kg)": Number(s.actueelKg.toFixed(1)),
        "Vergund Maximum (kg)": s.vergundMaxKg !== null ? Number(s.vergundMaxKg.toFixed(1)) : "Vrijgesteld",
        "Vrije Ruimte (kg)": s.remainingKg !== null ? Number(s.remainingKg.toFixed(1)) : "—",
        "Benutting (%)": s.utilizationPct !== null ? Number(s.utilizationPct.toFixed(1)) : "—",
        Status: getPermitStatusLabel(s.status),
      }));
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(mainSheetRows),
        "2. Voorraad per Stof"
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
        "3. Cilinderopbouw & Medisch"
      );

      const dateSlug = new Date().toISOString().slice(0, 10);
      XLSX.writeFile(wb, `SOL_Emmen_Omgevingsvergunning_97809_${dateSlug}.xlsx`);
      toast.success("Excel-inspectierapport gedownload");
    } catch (err) {
      console.error(err);
      toast.error("Excel-export mislukt");
    }
  };

  const exportToPDF = async () => {
    try {
      const [{ default: autoTable }, { SolReport, SOL, safe }] = await Promise.all([
        import("jspdf-autotable"),
        import("@/lib/pdf/solPdfTheme"),
      ]);
      const now = new Date();
      const statusRgb = (status: PermitComplianceStatus) =>
        status === "exceeded"
          ? SOL.neg
          : status === "critical" || status === "warning"
            ? SOL.accent
            : status === "exempt"
              ? SOL.muted
              : SOL.pos;

      const rep = await new SolReport({
        orientation: "landscape",
        runningTitle: "Toetsing Omgevingsvergunning Gemeente Emmen (Zaaknr. 97809)",
        runningRight: `SOL Emmen · ${EMMEN_PERMIT_METADATA.decisionDate}`,
        generatedAt: now,
      }).init();

      rep.corporateBanner(
        "Toetsing Omgevingsvergunning Emmen",
        `${EMMEN_PERMIT_METADATA.address} (${EMMEN_PERMIT_METADATA.cadastral}) · Zaaknr. 97809`,
        [
          ["Algehele status", getPermitStatusLabel(model.overallStatus)],
          ["Besluitdatum", EMMEN_PERMIT_METADATA.decisionDate],
          ["Laatste ERP-sync", syncTimestampLabel],
          ["Categorieën conform", `${model.totals.compliantCategoryCount} / ${model.totals.totalCategoryCount}`],
        ],
      );

      rep.kpiRow([
        {
          label: "Vergunningsstatus",
          value: getPermitStatusLabel(model.overallStatus),
          footnote: `${model.totals.compliantCategoryCount}/${model.totals.totalCategoryCount} categorieën conform`,
          accent: statusRgb(model.overallStatus),
        },
        {
          label: "BEVI / PGS 15 verpakt",
          value: `${formatNumber(model.totals.beviPackagedHazardousKg, 1)}`,
          unit: "kg",
          footnote: "Vergund max: 10.000 kg",
          accent: model.totals.beviPackagedHazardousKg > 10000 ? SOL.neg : SOL.blue,
        },
        {
          label: "Totaal cilinders",
          value: formatNumber(model.totals.totalCylinders, 0),
          unit: "stuks",
          footnote: `${formatNumber(model.totals.medicalCylinders, 0)} medisch`,
          accent: SOL.lightBlue,
        },
        {
          label: "Gassoorten in toets",
          value: String(model.substances.length),
          footnote: "Vergunningsplichtig & ADR 2.2",
          accent: SOL.navy,
        },
      ]);

      // Table 1: Official Permit Categories (Besluit 28-03-2014)
      rep.section("Vergunningscategorieën", "Besluit 28-03-2014 · BRZO & Wm toetsing", 34);
      autoTable(
        rep.doc,
        rep.tableDefaults({
          head: [
            [
              "Vergunningscategorie (Besluit 28-03-2014)",
              "BRZO",
              "Wm",
              "ADR",
              "Actueel (kg)",
              "Vergund max (kg)",
              "Vrije ruimte",
              "Benutting",
              "BRZO-drempel",
              "Status",
            ],
          ],
          body: model.permitCategories.map((c) => [
            safe(c.title),
            safe(c.brzoCode),
            safe(c.wmsClassification),
            safe(c.adrLabel),
            `${formatNumber(c.actueelKg, 1)} kg`,
            `${formatNumber(c.vergundMaxKg, 0)} kg`,
            `${c.remainingKg >= 0 ? "+" : ""}${formatNumber(c.remainingKg, 1)} kg`,
            `${formatNumber(c.utilizationPct, 1)}%`,
            `${formatNumber(c.brzoThresholdKg, 0)} kg (${formatNumber(c.brzoRatioPct, 1)}%)`,
            safe(getPermitStatusLabel(c.status)),
          ]),
          styles: { font: "helvetica", fontSize: 7.6, cellPadding: { top: 1.8, bottom: 1.8, left: 2, right: 2 }, textColor: SOL.text, halign: "right" },
          columnStyles: {
            0: { halign: "left", fontStyle: "bold" },
            1: { halign: "center" },
            2: { halign: "center" },
            3: { halign: "center" },
            7: { fontStyle: "bold" },
            9: { halign: "center", fontStyle: "bold" },
          },
          didParseCell: (data) => {
            if (data.section === "head") {
              if (data.column.index === 0) data.cell.styles.halign = "left";
              if (data.column.index === 1 || data.column.index === 2 || data.column.index === 3 || data.column.index === 9) {
                data.cell.styles.halign = "center";
              }
              return;
            }
            const cat = model.permitCategories[data.row.index];
            if (cat && (data.column.index === 7 || data.column.index === 9)) {
              data.cell.styles.textColor = statusRgb(cat.status);
            }
          },
        }),
      );
      rep.afterTable(6);

      rep.section("Actuele voorraad per gassoort", "Vergunningsplichtig & inerte ADR 2.2 gassen", 32);
      autoTable(
        rep.doc,
        rep.tableDefaults({
          head: [
            [
              "Stofnaam",
              "UN-nr.",
              "ADR-klasse",
              "Cilinders (Tot / Med)",
              "Waterinhoud",
              "Actueel (kg)",
              "Vergund max (kg)",
              "Vrije ruimte",
              "Status",
            ],
          ],
          body: model.substances.map((s) => [
            safe(s.displayName),
            safe(s.unNummer),
            safe(s.adrKlasse),
            `${formatNumber(s.totalCylinders, 0)} (${formatNumber(s.medicalCylinders, 0)} med.)`,
            `${formatNumber(s.liters, 0)} L`,
            `${formatNumber(s.actueelKg, 1)} kg`,
            s.vergundMaxKg !== null ? `${formatNumber(s.vergundMaxKg, 0)} kg` : "Vrijgesteld",
            s.remainingKg !== null
              ? `${s.remainingKg >= 0 ? "+" : ""}${formatNumber(s.remainingKg, 1)} kg`
              : "-",
            safe(
              s.utilizationPct !== null
                ? `${getPermitStatusLabel(s.status)} (${formatNumber(s.utilizationPct, 1)}%)`
                : getPermitStatusLabel(s.status),
            ),
          ]),
          styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "right" },
          columnStyles: {
            0: { halign: "left", fontStyle: "bold" },
            1: { halign: "center" },
            2: { halign: "center" },
            8: { halign: "left", fontStyle: "bold" },
          },
          didParseCell: (data) => {
            if (data.section === "head") {
              if (data.column.index === 0 || data.column.index === 8) data.cell.styles.halign = "left";
              if (data.column.index === 1 || data.column.index === 2) data.cell.styles.halign = "center";
              return;
            }
            const sub = model.substances[data.row.index];
            if (sub && data.column.index === 8) {
              data.cell.styles.textColor = statusRgb(sub.status);
            }
          },
        }),
      );
      rep.afterTable(6);

      if (model.allCylinderRows.length > 0) {
        rep.addPage();
        rep.section("Bijlage: Cilinderopbouw & Splitsing", "Medisch (M) vs. Industrieel", 34);
        autoTable(
          rep.doc,
          rep.tableDefaults({
            head: [
              [
                "Handelsnaam",
                "ERP-code",
                "Inhoud (L)",
                "Totaal cilinders",
                "Medisch (M)",
                "Industrieel",
                "Totaal Liters",
                "Gewicht (kg)",
              ],
            ],
            body: model.allCylinderRows.map((c) => [
              safe(c.handelsnaam),
              safe(c.cdContentType),
              `${formatNumber(c.capacityLiters, 0)} L`,
              formatNumber(c.totalCount, 0),
              formatNumber(c.medicalCount, 0),
              formatNumber(c.industrialCount, 0),
              `${formatNumber(c.totalLiters, 0)} L`,
              `${formatNumber(c.totalKg, 1)} kg`,
            ]),
            styles: { font: "helvetica", fontSize: 7.4, cellPadding: { top: 1.6, bottom: 1.6, left: 1.8, right: 1.8 }, textColor: SOL.text, halign: "right" },
            columnStyles: {
              0: { halign: "left", fontStyle: "bold" },
              1: { halign: "left" },
              3: { fontStyle: "bold" },
            },
            didParseCell: (data) => {
              if (data.section === "head" && (data.column.index === 0 || data.column.index === 1)) {
                data.cell.styles.halign = "left";
              }
            },
          }),
        );
        rep.afterTable(5);
      }

      const dateSlug = now.toISOString().slice(0, 10);
      rep.save(`SOL_Emmen_Omgevingsvergunning_97809_${dateSlug}.pdf`);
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
          <Loader2 className="h-5 w-5 animate-spin text-sol-blue dark:text-sol-sky" />
          Omgevingsvergunning en actuele voorraad laden...
        </CardContent>
      </Card>
    );
  }

  // If user specifically filtered on Tilburg while permit 97809 is for Emmen
  if (location === "sol_tilburg" && model.substances.length === 0) {
    return (
      <Card className="border border-border/80">
        <CardContent className="py-12 text-center space-y-2">
          <Scale className="h-8 w-8 mx-auto text-muted-foreground" />
          <h3 className="font-semibold text-base">
            Omgevingsvergunning (Zaaknr. 97809) geldt voor vestiging SOL Emmen
          </h3>
          <p className="text-sm text-muted-foreground max-w-lg mx-auto">
            De gekoppelde <code>Voorraad_Gemeente</code>-tabellen en vergunning van Gemeente Emmen
            (James Cookstraat 3) hebben betrekking op locatie Emmen. Kies bovenaan{" "}
            <strong>Alle locaties</strong> of <strong>Emmen</strong> om de toetsing te bekijken.
          </p>
        </CardContent>
      </Card>
    );
  }

  const exceededNames = model.regulatedSubstances
    .filter((s) => s.status === "exceeded" && s.remainingKg !== null)
    .map((s) => `${s.displayName} (+${formatNumber(Math.abs(s.remainingKg!), 1)} kg)`);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Official Permit Header Banner (Gemeente Emmen — Zaaknummer 97809) */}
      <div className="rounded-xl border border-border/80 bg-card p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                "p-2.5 rounded-xl shrink-0",
                model.overallStatus === "exceeded"
                  ? "bg-destructive/15 text-destructive"
                  : model.overallStatus === "critical"
                  ? "bg-sol-coral/15 text-sol-coral"
                  : model.overallStatus === "warning"
                  ? "bg-amber-500/15 text-amber-600"
                  : "bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky"
              )}
            >
              {model.overallStatus === "ok" ? (
                <ShieldCheck className="h-6 w-6" />
              ) : (
                <ShieldAlert className="h-6 w-6" />
              )}
            </div>

            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
                  Toetsing Omgevingsvergunning — Gemeente Emmen
                </h2>
                <Badge
                  variant="outline"
                  className="font-mono text-xs border-sol-blue/30 text-sol-blue dark:text-sol-sky"
                >
                  Zaaknr. {EMMEN_PERMIT_METADATA.caseNumber} · {EMMEN_PERMIT_METADATA.decisionDate}
                </Badge>
                {model.permitCategories.length > 0 && (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs px-2.5 py-0.5",
                      getStatusBadgeClasses(model.overallStatus)
                    )}
                  >
                    {model.overallStatus === "ok" && "Volledig conform vergunning & niet-BRZO"}
                    {model.overallStatus === "warning" && "Conform · Aandachtsdrempel (≥80%)"}
                    {model.overallStatus === "critical" && "Conform · Kritieke drempel (≥95%)"}
                    {model.overallStatus === "exceeded" && "Overschrijding vergunde limiet"}
                  </Badge>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  Inrichting:{" "}
                  <strong className="text-foreground">{EMMEN_PERMIT_METADATA.address}</strong> (
                  {EMMEN_PERMIT_METADATA.cadastral})
                </span>
                <span>•</span>
                <span>
                  Laatste ERP-sync: <strong className="text-foreground">{syncTimestampLabel}</strong>
                </span>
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
                  className="gap-1.5 bg-sol-blue hover:bg-[#003B6B] text-white"
                >
                  <Download className="h-4 w-4" />
                  Inspectierapport
                  <ChevronDown className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="text-xs">
                  Rapportage Gemeente Emmen / Omgevingsdienst
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void exportToPDF()}>
                  <FileText className="h-4 w-4 mr-2 text-sol-blue dark:text-sol-sky" />
                  PDF-inspectierapport (Zaaknr. 97809)
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void exportToExcel()}>
                  <FileSpreadsheet className="h-4 w-4 mr-2 text-emerald-600" />
                  Excel-werkmap (3 tabbladen)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Oxygen Bulk Toggle Bar (per page 3 of Besluit 97809) */}
        <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="text-muted-foreground flex items-center gap-2">
            <Container className="h-4 w-4 text-sol-blue dark:text-sol-sky shrink-0" />
            <span>
              <strong>Zuurstof-toetswijze (p. 3 besluit):</strong> Vergund totaal{" "}
              <strong>37.350 kg</strong> = <strong>6.000 kg</strong> bulktank +{" "}
              <strong>25.000 kg</strong> bulkauto (31.000 kg bulk) + <strong>6.350 kg</strong>{" "}
              verpakte cilinders.
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 shrink-0 self-start">
            <button
              type="button"
              onClick={() => setOxygenMode("cylinders_only")}
              className={cn(
                "px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                oxygenMode === "cylinders_only"
                  ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950 shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Cilinderopslag (max 6.350 kg O₂)
            </button>
            <button
              type="button"
              onClick={() => setOxygenMode("including_bulk")}
              className={cn(
                "px-2.5 py-1 rounded-md text-xs font-medium transition-colors",
                oxygenMode === "including_bulk"
                  ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950 shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Totaal incl. tank &amp; bulkauto (37.350 kg)
            </button>
          </div>
        </div>

        {exceededNames.length > 0 && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 flex items-start gap-3 text-sm text-destructive">
            <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Let op: Vergunde opslaglimiet overschreden voor {exceededNames.join(", ")}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                Controleer de cilinderopbouw hieronder of plan afvoer / herverdeling in om binnen
                voorschrift 1.2 van de omgevingsvergunning te blijven.
              </p>
            </div>
          </div>
        )}

        {loadError && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            Fout bij laden van gegevens: {loadError}
          </div>
        )}
      </div>

      {/* Empty Sync State Notice */}
      {!hasSyncedData && (
        <Card className="border border-sol-sky/40 bg-sol-sky/5">
          <CardContent className="py-5 px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 rounded-xl bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky shrink-0">
                <Database className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-semibold text-sm sm:text-base">
                  Nog geen gesynchroniseerde cilinders geladen — vergunde limieten uit Besluit 97809
                  worden alvast getoond
                </h3>
                <p className="text-xs text-muted-foreground max-w-2xl">
                  Zodra de SOL SQL Sync desktop-app synchroniseert met{" "}
                  <code>Voorraad_Gemeente</code>, worden de actuele gewichten hier automatisch
                  ingevuld.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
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
      {model.permitCategories.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {/* KPI 1: Officiële Vergunningscategorieën */}
          <Card className="border border-border/80 border-t-[3px] border-t-sol-blue dark:border-t-sol-sky">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Vergunningscategorieën
                </span>
                <FileCheck2 className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-extrabold tabular-nums">
                  {model.totals.compliantCategoryCount} / {model.totals.totalCategoryCount}
                </span>
                <span className="text-xs text-muted-foreground">conform besluit 97809</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {model.totals.exceededCount > 0 ? (
                  <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                    {model.totals.exceededCount} overschrijding
                  </Badge>
                ) : (
                  <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Ruim onder alle BRZO-drempels
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* KPI 2: BEVI / PGS 15 Grens Verpakte Gevaarlijke Stoffen (10.000 kg) */}
          <Card className="border border-border/80 border-t-[3px] border-t-sol-coral">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Verpakte gevaarlijke stoffen
                </span>
                <Scale className="h-4 w-4 text-sol-coral" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold tabular-nums">
                  {formatNumber(model.totals.beviPackagedHazardousKg, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {formatNumber(model.totals.beviLimitKg, 0)} kg
                  </span>
                </span>
                <span className="text-sm font-bold tabular-nums text-sol-blue dark:text-sol-sky">
                  {formatNumber(model.totals.beviUtilizationPct, 1)}%
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all",
                      model.totals.beviUtilizationPct > 100
                        ? "bg-destructive"
                        : model.totals.beviUtilizationPct >= 80
                        ? "bg-amber-500"
                        : "bg-sol-blue dark:bg-sol-sky"
                    )}
                    style={{ width: `${Math.min(100, model.totals.beviUtilizationPct)}%` }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground">
                  BEVI-vrijstellingsgrens: max. 10 ton per opslagvoorziening (p. 3)
                </p>
              </div>
            </CardContent>
          </Card>

          {/* KPI 3: Zuurstof Cilinders vs. Bulk (37.350 kg) */}
          <Card className="border border-border/80 border-t-[3px] border-t-sol-sky">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Zuurstof (UN 1072)
                </span>
                <Cylinder className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold tabular-nums">
                  {formatNumber(oxygenRow?.cylinderActueelKg ?? 0, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">
                    / {formatNumber(EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg, 0)} kg
                  </span>
                </span>
                <span className="text-xs font-bold tabular-nums text-sol-blue dark:text-sol-sky">
                  {formatNumber(
                    ((oxygenRow?.cylinderActueelKg ?? 0) /
                      EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg) *
                      100,
                    1
                  )}
                  % cil.
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-sol-sky transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        ((oxygenRow?.cylinderActueelKg ?? 0) /
                          EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg) *
                          100
                      )}%`,
                    }}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  + 31.000 kg bulk (6t tank + 25t auto) ={" "}
                  <strong>
                    {formatNumber(
                      (oxygenRow?.cylinderActueelKg ?? 0) +
                        EMMEN_PERMIT_METADATA.oxygenBulkTotalKg,
                      0
                    )}
                  </strong>{" "}
                  / 37.350 kg
                </p>
              </div>
            </CardContent>
          </Card>

          {/* KPI 4: Totaal Cilinders & Medisch vs. Industrieel */}
          <Card className="border border-border/80 border-t-[3px] border-t-emerald-500">
            <CardContent className="pt-4 pb-4 px-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Cilinders (Medisch / Ind.)
                </span>
                <HeartPulse className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-extrabold tabular-nums">
                  {formatNumber(model.totals.totalCylinders, 0)}{" "}
                  <span className="text-sm font-normal text-muted-foreground">cilinders</span>
                </span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatNumber(model.totals.medicalCylinderSharePct, 0)}% medisch
                </span>
              </div>
              <div className="space-y-1">
                <div className="h-2 w-full rounded-full bg-sol-blue/20 overflow-hidden flex">
                  <div
                    className="h-full bg-emerald-500 transition-all"
                    style={{ width: `${Math.min(100, model.totals.medicalCylinderSharePct)}%` }}
                  />
                </div>
                <div className="flex justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    Medisch:{" "}
                    <strong className="text-foreground">
                      {formatNumber(model.totals.medicalCylinders, 0)}
                    </strong>
                  </span>
                  <span>
                    Industrieel:{" "}
                    <strong className="text-foreground">
                      {formatNumber(model.totals.industrialCylinders, 0)}
                    </strong>
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Official Permit Table (Pages 2 & 3 of Besluit Gemeente Emmen d.d. 28 maart 2014) */}
      {model.permitCategories.length > 0 && (
        <Card className="border border-border/80 border-t-[3px] border-t-sol-blue dark:border-t-sol-sky">
          <CardHeader className="pb-3">
            <CardTitle className="text-base sm:text-lg flex items-center gap-2">
              <Scale className="h-5 w-5 text-sol-blue dark:text-sol-sky" />
              Wettelijke Vergunningstoets per Categorie (Besluit Gemeente Emmen d.d. 28 maart 2014)
            </CardTitle>
            <CardDescription>
              Exacte toetsing aan de tabel uit de omgevingsvergunning (pagina 2–3, zaaknr. 97809)
              inclusief afstand tot de BRZO-drempelwaarden.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/35 text-xs">
                    <TableHead>Gevaarlijke stof (BRZO deel, categorie)</TableHead>
                    <TableHead>Wm &amp; ADR-etikettering</TableHead>
                    <TableHead className="text-right">Actueel aanwezig</TableHead>
                    <TableHead className="text-right">Vergund max. (kg)</TableHead>
                    <TableHead className="text-right">Vrije ruimte</TableHead>
                    <TableHead className="text-right">BRZO-drempel</TableHead>
                    <TableHead className="min-w-[185px]">Benutting vergunning</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {model.permitCategories.map((cat) => (
                    <TableRow
                      key={cat.id}
                      className={cn(cat.status === "exceeded" && "bg-destructive/5")}
                    >
                      <TableCell>
                        <div className="font-semibold text-sm text-foreground">{cat.title}</div>
                        <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5 mt-0.5">
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                            {cat.brzoCode}
                          </Badge>
                          {cat.footnote && <span>· {cat.footnote}</span>}
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <img
                            src={cat.adrIconSrc}
                            alt={cat.adrLabel}
                            className="w-6 h-6 shrink-0"
                          />
                          <div className="text-xs">
                            <div className="font-medium">{cat.adrLabel}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {cat.wmsClassification}
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="text-right tabular-nums">
                        <div className="font-bold text-sm">{formatNumber(cat.actueelKg, 1)} kg</div>
                        {cat.bulkKg > 0 && (
                          <div className="text-[10px] text-muted-foreground">
                            {formatNumber(cat.cylinderKg, 1)} cil. + {formatNumber(cat.bulkKg, 0)}{" "}
                            bulk
                          </div>
                        )}
                      </TableCell>

                      <TableCell className="text-right tabular-nums font-semibold text-sm">
                        {formatNumber(cat.vergundMaxKg, 0)} kg
                      </TableCell>

                      <TableCell
                        className={cn(
                          "text-right tabular-nums text-xs font-semibold",
                          cat.remainingKg < 0
                            ? "text-destructive"
                            : "text-emerald-700 dark:text-emerald-400"
                        )}
                      >
                        {cat.remainingKg >= 0 ? "+" : ""}
                        {formatNumber(cat.remainingKg, 1)} kg
                      </TableCell>

                      <TableCell className="text-right tabular-nums text-xs text-muted-foreground">
                        <div>{formatNumber(cat.brzoThresholdKg, 0)} kg</div>
                        <div className="text-[10px]">
                          ({formatNumber(cat.brzoRatioPct, 1)}% van BRZO)
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] px-1.5 py-0",
                                getStatusBadgeClasses(cat.status)
                              )}
                            >
                              {getPermitStatusLabel(cat.status)}
                            </Badge>
                            <span className="text-xs font-bold tabular-nums">
                              {formatNumber(cat.utilizationPct, 1)}%
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                getProgressBarColor(cat.status)
                              )}
                              style={{ width: `${Math.min(100, cat.utilizationPct)}%` }}
                            />
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Detailed Stock Card: All Substances (Regulated + Exempt Inert ADR 2.2) & Cylinder Matrix */}
      {model.substances.length > 0 && (
        <Card className="border border-border/80">
          <CardHeader className="pb-4 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-lg">
                  {viewMode === "substances"
                    ? "Actuele Voorraad per Gassoort & Cilinderonderbouwing"
                    : "Volledige Cilinderopbouw (Totaal vs. Medisch)"}
                </CardTitle>
                <CardDescription>
                  {viewMode === "substances"
                    ? "Vergunningsplichtige gassen bovenaan, gevolgd door vrijgestelde inerte gassen (ADR 2.2). Klik op een rij voor de cilindermaten en splitsing Medisch (M) / Industrieel."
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
                      ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950 shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per gassoort ({model.substances.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("cylinders")}
                  className={cn(
                    "px-3 py-1.5 rounded-md text-xs font-semibold transition-colors",
                    viewMode === "cylinders"
                      ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950 shadow-sm"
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
                      ? "Zoek op stofnaam, UN-nummer, ADR-klasse of ERP-code..."
                      : "Zoek op stofnaam, ERP-code (CdContentType) of cilindermaat..."
                  }
                  className="pl-9 h-9"
                />
              </div>

              {viewMode === "substances" ? (
                <>
                  <Select
                    value={scopeFilter}
                    onValueChange={(v) => setScopeFilter(v as SubstanceScopeFilter)}
                  >
                    <SelectTrigger className="w-full sm:w-[215px] h-9">
                      <SelectValue placeholder="Reikwijdte vergunning" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">
                        Alle gassen ({model.substances.length})
                      </SelectItem>
                      <SelectItem value="regulated">
                        Vergunningsplichtig ({model.regulatedSubstances.length})
                      </SelectItem>
                      <SelectItem value="inert">
                        Inert / Vrijgesteld ADR 2.2 ({model.inertSubstances.length})
                      </SelectItem>
                    </SelectContent>
                  </Select>

                  <Select value={adrFilter} onValueChange={setAdrFilter}>
                    <SelectTrigger className="w-full sm:w-[195px] h-9">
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
                    <SelectTrigger className="w-full sm:w-[190px] h-9">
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
                  <SelectTrigger className="w-full sm:w-[225px] h-9">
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
                      <TableHead>ADR &amp; Vergunning</TableHead>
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
                          Status / Benutting
                        </button>
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {filteredSubstances.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={9} className="text-center py-10 text-muted-foreground">
                          Geen gassen gevonden voor het huidige filter.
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
                                s.status === "exceeded" &&
                                  "bg-destructive/5 hover:bg-destructive/10",
                                s.status === "exempt" && "opacity-90",
                                isExpanded && "bg-muted/25"
                              )}
                            >
                              <TableCell className="pr-0">
                                {hasBreakdown ? (
                                  isExpanded ? (
                                    <ChevronDown className="h-4 w-4 text-sol-blue dark:text-sol-sky" />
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
                                      {s.displayName}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                      <Badge
                                        variant="outline"
                                        className="text-[10px] font-mono px-1.5 py-0"
                                      >
                                        {s.unNummer}
                                      </Badge>
                                      {s.erpCodes.length > 0 &&
                                        s.erpCodes[0] !== s.displayName && (
                                          <span className="text-[10px] font-mono text-muted-foreground">
                                            ERP: {s.erpCodes.join(", ")}
                                          </span>
                                        )}
                                    </div>
                                  </div>
                                </div>
                              </TableCell>

                              <TableCell>
                                <div className="text-xs font-medium text-foreground">
                                  {s.adrKlasse}
                                </div>
                                <div className="text-[11px] text-muted-foreground">
                                  {s.brzoReference || "Niet-BRZO (Inert)"}
                                </div>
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

                              <TableCell className="text-right tabular-nums">
                                <div className="font-bold text-sm">
                                  {formatNumber(s.actueelKg, 1)} kg
                                </div>
                                {s.bulkReservedKg > 0 && (
                                  <div className="text-[10px] text-muted-foreground">
                                    incl. {formatNumber(s.bulkReservedKg, 0)} kg bulk
                                  </div>
                                )}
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
                                    {s.vergundMaxKg !== null ? (
                                      <span>{formatNumber(s.vergundMaxKg, 0)} kg</span>
                                    ) : (
                                      <span className="text-xs text-muted-foreground">
                                        Geen limiet
                                      </span>
                                    )}
                                    {s.hasCustomOverride && (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] px-1 py-0 border-sol-sky/50 text-sol-blue dark:text-sol-sky"
                                      >
                                        Richtwaarde
                                      </Badge>
                                    )}
                                    {isAdmin && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingSubstance(s.handelsnaam);
                                          setEditingMaxInput(
                                            String(
                                              s.vergundMaxKg ??
                                                Math.max(1000, Math.ceil(s.cylinderActueelKg))
                                            )
                                          );
                                        }}
                                        className="opacity-60 hover:opacity-100 text-muted-foreground hover:text-foreground p-0.5 rounded"
                                        title={
                                          s.vergundMaxKg !== null
                                            ? "Vergunde cilinderlimiet aanpassen"
                                            : "Interne richtwaarde instellen"
                                        }
                                        aria-label={`Limiet aanpassen voor ${s.displayName}`}
                                      >
                                        <Pencil className="h-3 w-3" />
                                      </button>
                                    )}
                                    {isAdmin && s.hasCustomOverride && (
                                      <button
                                        type="button"
                                        onClick={() => void handleResetLimit(s.handelsnaam)}
                                        className="opacity-60 hover:opacity-100 text-muted-foreground hover:text-destructive p-0.5 rounded"
                                        title="Terugzetten naar vergunningswaarde"
                                        aria-label={`Standaardlimiet herstellen voor ${s.displayName}`}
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
                                  s.remainingKg === null
                                    ? "text-muted-foreground font-normal"
                                    : s.remainingKg < 0
                                    ? "text-destructive"
                                    : "text-emerald-700 dark:text-emerald-400"
                                )}
                              >
                                {s.remainingKg === null
                                  ? "—"
                                  : `${s.remainingKg >= 0 ? "+" : ""}${formatNumber(
                                      s.remainingKg,
                                      1
                                    )} kg`}
                              </TableCell>

                              <TableCell>
                                {s.utilizationPct !== null ? (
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
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      "text-[10px] px-2 py-0.5",
                                      getStatusBadgeClasses("exempt")
                                    )}
                                  >
                                    Vrijgesteld (Inert 2.2)
                                  </Badge>
                                )}
                              </TableCell>
                            </TableRow>

                            {/* Expandable Level 2 & 3 Drill-Down: Cilinders + Medisch Matrix */}
                            {isExpanded && hasBreakdown && (
                              <TableRow className="bg-muted/20 hover:bg-muted/20">
                                <TableCell colSpan={9} className="p-0">
                                  <div className="px-4 sm:px-8 py-4 border-l-4 border-l-sol-blue dark:border-l-sol-sky space-y-2.5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                      <span className="font-semibold text-foreground flex items-center gap-1.5">
                                        <Cylinder className="h-3.5 w-3.5 text-sol-blue dark:text-sol-sky" />
                                        Cilinderonderbouwing voor {s.displayName} ({s.unNummer})
                                      </span>
                                      <span className="text-muted-foreground tabular-nums">
                                        {s.permitNote && <span className="mr-3">{s.permitNote} ·</span>}
                                        Medisch: <strong>{formatNumber(s.medicalKg, 1)} kg</strong>{" "}
                                        · Industrieel:{" "}
                                        <strong>{formatNumber(s.industrialKg, 1)} kg</strong>
                                      </span>
                                    </div>

                                    <div className="rounded-md border bg-background overflow-x-auto">
                                      <Table>
                                        <TableHeader>
                                          <TableRow className="text-xs">
                                            <TableHead className="h-8">
                                              ERP-code (CdContentType)
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Cilindermaat
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Totaal aantal
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Waarvan Medisch (M)
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Waarvan Industrieel
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Waterinhoud
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Gewicht (kg)
                                            </TableHead>
                                            <TableHead className="h-8 text-right">
                                              Aandeel stof
                                            </TableHead>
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

            {/* Legal & Calculation Footnote */}
            <div className="mt-4 flex items-start gap-2 text-xs text-muted-foreground bg-muted/30 rounded-lg px-3.5 py-2.5 border border-border/50">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-sol-blue dark:text-sol-sky" />
              <span>
                <strong>Grondslag Omgevingsvergunning Gemeente Emmen (Zaaknr. 97809, 28-03-2014):</strong>{" "}
                Acetyleen max. <strong>2.000 kg</strong> · Waterstof max. <strong>175 kg</strong> ·
                Zeer licht ontvlambare (vloeibare) gassen &amp; aardgas max.{" "}
                <strong>4.275 kg</strong> · Zuurstof max. <strong>37.350 kg</strong> (waarvan
                6.000 kg bulktank + 25.000 kg bulkauto = 31.000 kg bulk, netto{" "}
                <strong>6.350 kg</strong> cilinders) · Oxiderend totaal max.{" "}
                <strong>38.350 kg</strong> (netto <strong>1.000 kg</strong> overige oxiderende
                gassen naast Zuurstof) · Verpakte gevaarlijke stoffen max.{" "}
                <strong>10.000 kg</strong> per opslagvoorziening (BEVI/PGS 15). Inerte gassen (ADR
                2.2 niet-brandbaar, niet-oxiderend) kennen geen vergunningsplafond in dit besluit.
              </span>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
