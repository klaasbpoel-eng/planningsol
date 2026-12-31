import { useEffect, useState } from "react";
import { Copy, FileDown, Printer, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import type { DailyKind, DailyMode } from "@/lib/dailyOverview";
import { KIND_META } from "./DailyCards";
import {
  COMPACT_WEEK_GRID_OPTIONS,
  DEFAULT_WEEK_GRID_OPTIONS,
  FULL_WEEK_GRID_OPTIONS,
  loadWeekGridOptions,
  optionsEqual,
  type WeekGridOptions,
} from "./DailyWeekGrid";

export interface PrintOverviewConfig {
  scope: DailyMode;
  options: WeekGridOptions;
  showFillPlanning: boolean;
  showBacklog: boolean;
}

export const PRINT_OPTIONS_KEY = "vandaag-print-opties";

const KINDS: DailyKind[] = ["ambulance", "droogijs", "taken", "afwezig"];

const DEFAULT_PRINT_CONFIG = (scope: DailyMode): PrintOverviewConfig => ({
  scope,
  options: { ...DEFAULT_WEEK_GRID_OPTIONS, kinds: { ...DEFAULT_WEEK_GRID_OPTIONS.kinds } },
  showFillPlanning: true,
  showBacklog: true,
});

export function loadPrintConfig(defaultScope: DailyMode): PrintOverviewConfig {
  try {
    const raw = localStorage.getItem(PRINT_OPTIONS_KEY);
    if (!raw) return DEFAULT_PRINT_CONFIG(defaultScope);
    const parsed = JSON.parse(raw) as Partial<PrintOverviewConfig>;
    return {
      scope: defaultScope,
      options: {
        ...DEFAULT_WEEK_GRID_OPTIONS,
        ...(parsed.options ?? {}),
        kinds: {
          ...DEFAULT_WEEK_GRID_OPTIONS.kinds,
          ...(parsed.options?.kinds ?? {}),
        },
      },
      showFillPlanning: parsed.showFillPlanning ?? true,
      showBacklog: parsed.showBacklog ?? true,
    };
  } catch {
    return DEFAULT_PRINT_CONFIG(defaultScope);
  }
}

function savePrintConfig(config: PrintOverviewConfig) {
  try {
    localStorage.setItem(PRINT_OPTIONS_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

function PrintSwitchRow({
  id,
  label,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 py-1">
      <Label htmlFor={id} className="cursor-pointer text-xs font-normal text-foreground">
        {label}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} className="scale-90" />
    </div>
  );
}

export function DailyPrintDialog({
  open,
  onOpenChange,
  currentMode,
  daySummary,
  weekSummary,
  canViewFill,
  hasBacklog,
  exportingPdf,
  onConfirmPrint,
  onDownloadPdf,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentMode: DailyMode;
  daySummary: string;
  weekSummary: string;
  canViewFill: boolean;
  hasBacklog: boolean;
  exportingPdf?: boolean;
  onConfirmPrint: (config: PrintOverviewConfig) => void;
  onDownloadPdf?: (config: PrintOverviewConfig) => void;
}) {
  const [config, setConfig] = useState<PrintOverviewConfig>(() => loadPrintConfig(currentMode));

  useEffect(() => {
    if (open) {
      setConfig(loadPrintConfig(currentMode));
    }
  }, [open, currentMode]);

  const update = (updater: (prev: PrintOverviewConfig) => PrintOverviewConfig) => {
    setConfig((prev) => {
      const next = updater(prev);
      savePrintConfig(next);
      return next;
    });
  };

  const updateOptions = (updater: (prev: WeekGridOptions) => WeekGridOptions) => {
    update((prev) => ({ ...prev, options: updater(prev.options) }));
  };

  const applyPreset = (preset: WeekGridOptions) => {
    updateOptions((prev) => ({
      ...preset,
      kinds: { ...prev.kinds },
      showWeekend: prev.showWeekend,
    }));
  };

  const copyFromScreen = () => {
    const screenOpts = loadWeekGridOptions();
    update((prev) => ({
      ...prev,
      options: { ...screenOpts, kinds: { ...screenOpts.kinds } },
    }));
  };

  const resetDefaults = () => {
    const next = DEFAULT_PRINT_CONFIG(config.scope);
    setConfig(next);
    savePrintConfig(next);
  };

  const activePreset =
    optionsEqual({ ...config.options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, COMPACT_WEEK_GRID_OPTIONS)
      ? "compact"
      : optionsEqual({ ...config.options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, DEFAULT_WEEK_GRID_OPTIONS)
        ? "standaard"
        : optionsEqual({ ...config.options, kinds: DEFAULT_WEEK_GRID_OPTIONS.kinds, showWeekend: false }, FULL_WEEK_GRID_OPTIONS)
          ? "volledig"
          : null;

  const hasAnySection =
    KINDS.some((k) => config.options.kinds[k]) ||
    (canViewFill && config.showFillPlanning) ||
    (hasBacklog && config.showBacklog);

  const isCustom =
    !optionsEqual(config.options, DEFAULT_WEEK_GRID_OPTIONS) || !config.showFillPlanning || !config.showBacklog;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl print:hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-primary" />
            Overzicht afdrukken
          </DialogTitle>
          <DialogDescription>
            Kies wat er op de afdruk komt. Je schermweergave blijft ongewijzigd en je afdrukvoorkeuren worden onthouden.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Bereik: Deze dag of Weekoverzicht */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Afdrukbereik</p>
            <div className="grid grid-cols-2 gap-2" role="group" aria-label="Afdrukbereik">
              {(
                [
                  { id: "dag", title: "Deze dag", sub: daySummary },
                  { id: "week", title: "Weekoverzicht", sub: weekSummary },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={config.scope === item.id}
                  onClick={() => update((p) => ({ ...p, scope: item.id }))}
                  className={cn(
                    "rounded-md border p-2.5 text-left transition-colors",
                    config.scope === item.id
                      ? "border-primary bg-primary/[0.07] ring-1 ring-primary/25"
                      : "border-border bg-background hover:bg-muted/50",
                  )}
                >
                  <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">{item.sub}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Onderdelen selecteren */}
          <div className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Onderdelen</p>
              <div className="flex items-center gap-1">
                <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={copyFromScreen}>
                  <Copy className="h-3 w-3" />
                  Overnemen van weekweergave
                </Button>
                {isCustom && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs text-muted-foreground" onClick={resetDefaults}>
                    <RotateCcw className="h-3 w-3" />
                    Herstellen
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Onderdelen om af te drukken">
              {KINDS.map((kind) => {
                const meta = KIND_META[kind];
                const Icon = meta.icon;
                const active = config.options.kinds[kind];
                return (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      updateOptions((p) => ({
                        ...p,
                        kinds: { ...p.kinds, [kind]: !p.kinds[kind] },
                      }))
                    }
                    className={cn(
                      "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                      active
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-background text-muted-foreground opacity-65 hover:opacity-100",
                    )}
                  >
                    <Icon className={cn("h-3.5 w-3.5 shrink-0", active ? meta.text : "text-muted-foreground")} />
                    {meta.label}
                  </button>
                );
              })}
              {canViewFill && (
                <button
                  type="button"
                  aria-pressed={config.showFillPlanning}
                  onClick={() => update((p) => ({ ...p, showFillPlanning: !p.showFillPlanning }))}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                    config.showFillPlanning
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-border bg-background text-muted-foreground opacity-65 hover:opacity-100",
                  )}
                >
                  Vulprioriteit
                </button>
              )}
              {hasBacklog && (
                <button
                  type="button"
                  aria-pressed={config.showBacklog}
                  onClick={() => update((p) => ({ ...p, showBacklog: !p.showBacklog }))}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
                    config.showBacklog
                      ? "border-primary/50 bg-primary/10 text-foreground"
                      : "border-border bg-background text-muted-foreground opacity-65 hover:opacity-100",
                  )}
                >
                  Nog open (eerder)
                </button>
              )}
            </div>
          </div>

          {/* Detailniveau presets */}
          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Detailniveau</p>
            <div className="grid grid-cols-3 gap-1 rounded-md border bg-muted/50 p-0.5" role="group" aria-label="Afdruk detailniveau">
              {(
                [
                  { id: "compact", label: "Compact", preset: COMPACT_WEEK_GRID_OPTIONS },
                  { id: "standaard", label: "Standaard", preset: DEFAULT_WEEK_GRID_OPTIONS },
                  { id: "volledig", label: "Volledig", preset: FULL_WEEK_GRID_OPTIONS },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={activePreset === item.id}
                  onClick={() => applyPreset(item.preset)}
                  className={cn(
                    "rounded px-2 py-1.5 text-xs font-medium transition-colors",
                    activePreset === item.id
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Granulaire schakelaars in 2 overzichtelijke kolommen */}
          <div className="grid gap-4 border-t pt-3 sm:grid-cols-2">
            <div className="space-y-0.5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Ambulance</p>
              <PrintSwitchRow
                id="print-opt-amb-cyl"
                label="Klaar te zetten cilinders"
                checked={config.options.ambulanceCylinders}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCylinders: v }))}
              />
              <PrintSwitchRow
                id="print-opt-amb-num"
                label="Klantnummers"
                checked={config.options.ambulanceCustomerNumbers}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCustomerNumbers: v }))}
              />
              <PrintSwitchRow
                id="print-opt-amb-name"
                label="Klantnamen"
                checked={config.options.ambulanceCustomerNames}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceCustomerNames: v }))}
              />
              <PrintSwitchRow
                id="print-opt-amb-notes"
                label="Opmerkingen bij rit"
                checked={config.options.ambulanceNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, ambulanceNotes: v }))}
              />
            </div>

            <div className="space-y-0.5">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Droogijs &amp; Taken</p>
              <PrintSwitchRow
                id="print-opt-ice-det"
                label="Verpakking & aantal dozen"
                checked={config.options.dryIceDetails}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, dryIceDetails: v }))}
              />
              <PrintSwitchRow
                id="print-opt-ice-notes"
                label="Droogijs opmerkingen"
                checked={config.options.dryIceNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, dryIceNotes: v }))}
              />
              <PrintSwitchRow
                id="print-opt-task-user"
                label="Medewerker bij taak"
                checked={config.options.taskAssignee}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, taskAssignee: v }))}
              />
              <PrintSwitchRow
                id="print-opt-task-notes"
                label="Taakopmerkingen"
                checked={config.options.taskNotes}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, taskNotes: v }))}
              />
            </div>
          </div>

          {config.scope === "week" && (
            <div className="grid gap-4 border-t pt-3 sm:grid-cols-2">
              <PrintSwitchRow
                id="print-opt-summary"
                label="Tellingen & openstaand per dag"
                checked={config.options.showCellSummary}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, showCellSummary: v }))}
              />
              <PrintSwitchRow
                id="print-opt-weekend"
                label="Ook za & zo tonen"
                checked={config.options.showWeekend}
                onCheckedChange={(v) => updateOptions((p) => ({ ...p, showWeekend: v }))}
              />
            </div>
          )}

          {!hasAnySection && (
            <p className="text-xs font-medium text-destructive">
              Selecteer minstens één onderdeel om af te drukken.
            </p>
          )}
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-end">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={exportingPdf}>
            Annuleren
          </Button>
          {onDownloadPdf && (
            <Button
              type="button"
              variant="secondary"
              disabled={!hasAnySection || exportingPdf}
              onClick={() => {
                onOpenChange(false);
                onDownloadPdf(config);
              }}
              className="gap-1.5"
            >
              <FileDown className="h-4 w-4" />
              {exportingPdf ? "PDF maken…" : "Download PDF"}
            </Button>
          )}
          <Button
            type="button"
            disabled={!hasAnySection || exportingPdf}
            onClick={() => {
              onOpenChange(false);
              onConfirmPrint(config);
            }}
            className="gap-1.5"
          >
            <Printer className="h-4 w-4" />
            Nu afdrukken
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
