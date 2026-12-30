import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { FileSpreadsheet, Info, Loader2, Printer } from "lucide-react";
import { toast } from "sonner";
import { exportToExcel, type ExportData } from "@/lib/export-utils";
import type { BarChartSpec } from "@/lib/reportWorkbook";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { ReportReadingGuide } from "./ReportReadingGuide";

type SlotName = "controls" | "period" | "actions";
type Slots = Record<SlotName, HTMLElement | null>;
const SlotContext = createContext<Slots | null>(null);

interface ExcelSource {
  getData: () => ExportData;
  filename: string;
  /** Grafieken die het rapport niet op het scherm toont maar wel in de export hoort, zoals in de PDF. */
  getCharts?: () => BarChartSpec[];
}
/** Cijfers die de rapporten zelf aanleveren voor de Excel-knop in de rapportkop. */
const ExcelSourcesContext = createContext<MutableRefObject<Map<string, ExcelSource>> | null>(null);

/**
 * Plaatst de periodekeuze, periodetekst of exportknoppen van een rapport in de gedeelde rapportkop.
 * Zonder rapportkop (losse weergave of test) blijft de inhoud op zijn eigen plek staan.
 */
export function ReportSlot({ name, children }: { name: SlotName; children: ReactNode }) {
  const slots = useContext(SlotContext);
  if (!slots) return <>{children}</>;
  const target = slots[name];
  return target ? createPortal(children, target) : null;
}

/** True wanneer het rapport binnen de gedeelde rapportkop staat en zijn eigen titel kan weglaten. */
export function useInsideReportHeader() {
  return useContext(SlotContext) !== null;
}

/** Tijdens een Excel-export tonen rapporten met secties al hun secties, zodat alle tabellen en grafieken meegaan. */
const ExportAllContext = createContext<{ active: boolean; consumers: MutableRefObject<number> } | null>(null);

export function useReportExportAll() {
  const context = useContext(ExportAllContext);
  const consumers = context?.consumers;
  useEffect(() => {
    if (!consumers) return;
    consumers.current += 1;
    return () => { consumers.current -= 1; };
  }, [consumers]);
  return context?.active ?? false;
}

/** Tijd die grafieken nodig hebben om hun openingsanimatie af te maken. */
const CHART_SETTLE_MS = 2200;

interface ReportToggle {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

/**
 * Duidelijke 2-keuze schakelaar tussen 'T/m vandaag' (vergelijkt dezelfde kalenderdagen)
 * en 'Heel jaar' (volledige kalenderjaren), zodat beide opties zichtbaar zijn.
 */
export function ReportYearScopeToggle({
  ytd,
  onChange,
  size = "default",
}: {
  ytd: boolean;
  onChange: (nextYtd: boolean) => void;
  size?: "sm" | "default";
}) {
  const btnHeight = size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-xs";
  return (
    <div
      role="group"
      aria-label="Vergelijkingsbereik"
      className="inline-flex items-center rounded-md border bg-slate-100/90 p-0.5 shadow-xs dark:bg-muted/50"
    >
      <button
        type="button"
        aria-pressed={ytd}
        onClick={() => onChange(true)}
        className={cn(
          "rounded-[5px] font-medium transition-colors",
          btnHeight,
          ytd
            ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        T/m vandaag
      </button>
      <button
        type="button"
        aria-pressed={!ytd}
        onClick={() => onChange(false)}
        className={cn(
          "rounded-[5px] font-medium transition-colors",
          btnHeight,
          !ytd
            ? "bg-sol-blue text-white shadow-xs dark:bg-sol-sky dark:text-slate-950"
            : "text-muted-foreground hover:text-foreground",
        )}
      >
        Heel jaar
      </button>
    </div>
  );
}

interface ReportHeaderProps {
  title: string;
  guideSection: string;
  toggles?: ReportToggle[];
  toggleActions?: ReactNode;
  /** Periodekeuze van de kop zelf; rapporten met een eigen keuze vullen dit via ReportSlot. */
  controls?: ReactNode;
  period?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}

export function ReportHeader({ title, guideSection, toggles = [], toggleActions, controls, period, actions, children }: ReportHeaderProps) {
  const [controlsEl, setControlsEl] = useState<HTMLElement | null>(null);
  const [periodEl, setPeriodEl] = useState<HTMLElement | null>(null);
  const [actionsEl, setActionsEl] = useState<HTMLElement | null>(null);
  const slots = useMemo<Slots>(() => ({ controls: controlsEl, period: periodEl, actions: actionsEl }), [controlsEl, periodEl, actionsEl]);
  const excelSources = useRef(new Map<string, ExcelSource>());
  const reportRef = useRef<HTMLDivElement>(null);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [exportAll, setExportAll] = useState(false);
  const exportConsumers = useRef(0);
  const exportAllValue = useMemo(() => ({ active: exportAll, consumers: exportConsumers }), [exportAll]);

  const handleExcel = async () => {
    if (!reportRef.current) return;
    setExportingExcel(true);
    try {
      const sources = Array.from(excelSources.current.values());
      const { exportReportToExcel } = await import("@/lib/reportWorkbook");
      if (exportConsumers.current > 0) {
        setExportAll(true);
        await new Promise((resolve) => setTimeout(resolve, CHART_SETTLE_MS));
      }
      await exportReportToExcel({
        container: reportRef.current,
        title,
        period: periodEl?.parentElement?.textContent?.replace(/\s+/g, " ").trim() || undefined,
        sheets: sources.map((source) => source.getData()),
        extraCharts: sources.flatMap((source) => source.getCharts?.() ?? []),
        filename: sources[0]?.filename ?? `rapportage-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toLocaleDateString("sv-SE")}.xlsx`,
      });
      toast.success("Excel-bestand gedownload");
    } catch (error) {
      console.error("Excel export error:", error);
      toast.error("Exporteren is niet gelukt");
    } finally {
      setExportAll(false);
      setExportingExcel(false);
    }
  };

  return (
    <ExcelSourcesContext.Provider value={excelSources}>
    <ExportAllContext.Provider value={exportAllValue}>
    <SlotContext.Provider value={slots}>
      <header className="report-header space-y-3 rounded-md border border-border/90 border-t-[3px] border-t-[#1c4a81] bg-card p-4 shadow-[0_1px_2px_rgba(15,35,66,0.05),0_4px_12px_-2px_rgba(15,35,66,0.04)] dark:border-t-sol-sky print:hidden">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-xl font-semibold leading-tight text-foreground">{title}</h2>
            <div className="mt-1 text-sm text-muted-foreground">
              {period}
              <div ref={setPeriodEl} className="contents" />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {controls}
            <div ref={setControlsEl} className="contents" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-slate-100/75 px-3 py-2 dark:bg-muted/30">
          {toggles.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Bronselectie:
              </span>
              {toggles.map((toggle) => (
                <div
                  key={toggle.id}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-md border px-2.5 py-1 transition-colors",
                    toggle.checked
                      ? "border-sol-blue/35 bg-sol-blue/[0.08] dark:border-sol-sky/40 dark:bg-sol-sky/15"
                      : "border-border/80 bg-background/85",
                  )}
                >
                  <Switch id={toggle.id} checked={toggle.checked} onCheckedChange={toggle.onChange} />
                  <Label htmlFor={toggle.id} className="cursor-pointer text-xs font-medium sm:text-sm">
                    {toggle.label}
                  </Label>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[11px] font-semibold",
                      toggle.checked
                        ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                        : "bg-slate-200/80 text-slate-600 dark:bg-muted dark:text-muted-foreground",
                    )}
                  >
                    {toggle.checked ? "Aan" : "Uit"}
                  </span>
                </div>
              ))}
            </div>
          )}
          {toggleActions}
          <div className={cn("flex flex-wrap items-center gap-2", "sm:ml-auto")}>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-1.5"><Info className="h-4 w-4" />Toelichting</Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(92vw,40rem)] max-h-[70vh] overflow-y-auto">
                <ReportReadingGuide section={guideSection} />
              </PopoverContent>
            </Popover>
            <Button variant="outline" size="sm" className="gap-1.5 bg-background" onClick={handleExcel} disabled={exportingExcel} title="Cijfers en grafieken van dit rapport als Excel-bestand">
              {exportingExcel ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
              Excel
            </Button>
            {actions}
            <div ref={setActionsEl} className="contents" />
            <Button variant="outline" size="sm" className="hidden gap-1.5 bg-background sm:inline-flex" onClick={() => window.print()}>
              <Printer className="h-4 w-4" />Afdrukken
            </Button>
          </div>
        </div>
      </header>
      <div ref={reportRef} className="print-area space-y-4">
        <p className="hidden text-lg font-semibold print:block">{title}</p>
        {children}
      </div>
    </SlotContext.Provider>
    </ExportAllContext.Provider>
    </ExcelSourcesContext.Provider>
  );
}

export type ReportKpiAccent = "blue" | "sky" | "teal" | "coral" | "amber";

interface ReportKpiTileProps {
  label: string;
  value: ReactNode;
  /** Verschil t.o.v. de vergelijkingsperiode, al opgemaakt (bijv. "+4,2%"). */
  change?: string;
  changeTone?: "up" | "down" | "neutral";
  note?: ReactNode;
  accent?: ReportKpiAccent;
  children?: ReactNode;
}

const KPI_ACCENT_BORDER: Record<ReportKpiAccent, string> = {
  blue: "border-t-[#1c4a81] dark:border-t-sol-sky",
  sky: "border-t-[#8bb8e8]",
  teal: "border-t-dryice",
  coral: "border-t-[#f2ca48]",
  amber: "border-t-amber-500",
};

export function ReportKpiTile({
  label,
  value,
  change,
  changeTone = "neutral",
  note,
  accent = "blue",
  children,
}: ReportKpiTileProps) {
  return (
    <div
      className={cn(
        "rounded-md border border-border/90 border-t-[2.5px] bg-card p-4 shadow-[0_1px_2px_rgba(15,35,66,0.05),0_4px_12px_-2px_rgba(15,35,66,0.04)] dark:shadow-none transition-colors hover:border-primary/40",
        KPI_ACCENT_BORDER[accent],
      )}
      data-report-kpi
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground" data-kpi="label">
          {label}
        </p>
        {change && (
          <span
            data-kpi="change"
            className={cn(
              "inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
              changeTone === "up" &&
                "bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
              changeTone === "down" && "bg-destructive/12 text-destructive dark:bg-destructive/20",
              changeTone === "neutral" && "bg-muted text-muted-foreground",
            )}
          >
            {change}
          </span>
        )}
      </div>
      <p className="mt-1.5 font-display text-2xl font-bold tabular-nums leading-tight text-foreground" data-kpi="value">
        {value}
      </p>
      {note && (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground tabular-nums" data-kpi="note">
          {note}
        </p>
      )}
      {children}
    </div>
  );
}

/**
 * Levert de cijfers van een rapport aan voor Excel. Binnen de rapportkop komen ze als tabblad in het
 * Excel-bestand van de kop (met tabellen en grafieken); los daarvan is het een eigen Excel-knop.
 */
export function ReportExcelButton({ getData, filename, disabled, getCharts }: { getData: () => ExportData; filename: string; disabled?: boolean; getCharts?: () => BarChartSpec[] }) {
  const sources = useContext(ExcelSourcesContext);
  const id = useId();
  const latest = useRef<ExcelSource>({ getData, filename, getCharts });
  latest.current = { getData, filename, getCharts };
  useEffect(() => {
    if (!sources) return;
    const map = sources.current;
    map.set(id, { getData: () => latest.current.getData(), getCharts: () => latest.current.getCharts?.() ?? [], get filename() { return latest.current.filename; } });
    return () => { map.delete(id); };
  }, [sources, id]);
  if (sources) return null;
  const handleClick = () => {
    try {
      const data = getData();
      if (data.rows.length === 0) {
        toast.error("Geen gegevens om te exporteren");
        return;
      }
      exportToExcel(data, filename);
      toast.success("Excel-bestand gedownload");
    } catch (error) {
      console.error("Excel export error:", error);
      toast.error("Exporteren is niet gelukt");
    }
  };
  return (
    <Button variant="outline" size="sm" className="gap-1.5" onClick={handleClick} disabled={disabled}>
      <FileSpreadsheet className="h-3.5 w-3.5" />
      Excel
    </Button>
  );
}
