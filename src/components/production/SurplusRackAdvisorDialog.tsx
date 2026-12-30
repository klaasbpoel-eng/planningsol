import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ChevronDown,
  Cylinder,
  FileDown,
  Loader2,
  Printer,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { getGasColor } from "@/constants/gasColors";
import type { ItalyProductsConfig } from "@/lib/fillPlanItaly";
import type { FillPlanProductInput, LocFilter } from "@/lib/fillPlanning";
import {
  computeUrgencyFillList,
  type UrgencyLevel,
} from "@/lib/fillPlanSurplusRack";
import { cn } from "@/lib/utils";

interface SurplusRackAdvisorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inputs?: FillPlanProductInput[];
  initialLocation?: LocFilter;
  initialPackageFilter?: "Cilinders" | "Bundels" | "Alle";
  initialUrgencyFilter?: UrgencyLevel | "alle";
  italyConfig?: ItalyProductsConfig;
}

const URGENCY_META: Record<
  UrgencyLevel,
  {
    label: string;
    range: string;
    badgeClass: string;
    activeChipClass: string;
    barClass: string;
  }
> = {
  kritiek: {
    label: "Kritiek",
    range: "< 14 d",
    badgeClass: "border-destructive/35 bg-destructive/10 text-destructive",
    activeChipClass:
      "border-destructive bg-destructive text-destructive-foreground",
    barClass: "bg-destructive",
  },
  krap: {
    label: "Krap",
    range: "14–21 d",
    badgeClass: "border-warning/35 bg-warning/10 text-warning",
    activeChipClass: "border-warning bg-warning text-warning-foreground",
    barClass: "bg-warning",
  },
  let_op: {
    label: "Let op",
    range: "21–35 d",
    badgeClass:
      "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:border-sol-sky/35 dark:bg-sol-sky/15 dark:text-sol-sky",
    activeChipClass:
      "border-sol-blue bg-sol-blue text-white dark:border-sol-sky dark:bg-sol-sky dark:text-slate-950",
    barClass: "bg-sol-blue dark:bg-sol-sky",
  },
  ok: {
    label: "Op orde",
    range: "≥ 35 d",
    badgeClass: "border-success/35 bg-success/10 text-success",
    activeChipClass: "border-success bg-success text-success-foreground",
    barClass: "bg-success",
  },
};

function fmtDays(days: number): string {
  if (!Number.isFinite(days)) return "∞";
  if (days >= 365) return `${(days / 365).toFixed(1).replace(".", ",")} jr`;
  return `${days.toFixed(1).replace(".", ",")} d`;
}

function fmtNum(n: number): string {
  return n.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

/** Balkschaal 0–35 dagen zodat krappe voorraad in één oogopslag opvalt. */
function coverageBarPct(days: number): number {
  if (!Number.isFinite(days) || days <= 0) return 0;
  return Math.max(4, Math.min(100, Math.round((days / 35) * 100)));
}

export function SurplusRackAdvisorDialog({
  open,
  onOpenChange,
  inputs = [],
  initialLocation = "Alle",
  initialPackageFilter = "Cilinders",
  initialUrgencyFilter = "alle",
  italyConfig,
}: SurplusRackAdvisorDialogProps) {
  const [location, setLocation] = useState<LocFilter>("Alle");
  const [packageFilter, setPackageFilter] = useState<"Cilinders" | "Bundels" | "Alle">(
    initialPackageFilter,
  );
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyLevel | "alle">(initialUrgencyFilter);
  const [search, setSearch] = useState("");
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!open) return;
    setLocation(initialLocation);
    setPackageFilter(initialPackageFilter);
    setUrgencyFilter(initialUrgencyFilter);
    setSearch("");
  }, [open, initialLocation, initialPackageFilter, initialUrgencyFilter]);

  const fullList = useMemo(
    () =>
      computeUrgencyFillList(inputs, {
        location,
        packageFilter,
        italyConfig,
      }),
    [inputs, location, packageFilter, italyConfig],
  );

  const normalizedQuery = search.trim().toLowerCase();

  const visibleUrgent = useMemo(() => {
    return fullList.urgent.filter((item) => {
      if (urgencyFilter !== "alle" && item.urgencyLevel !== urgencyFilter) {
        return false;
      }
      if (!normalizedQuery) return true;
      const haystack = `${item.product} ${item.rawProduct} ${item.packageBadge} ${item.packageDetail || ""} ${item.family} ${item.capacityLiters}l ${item.capacityLiters} l ${item.pressure} bar ${item.location}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [fullList.urgent, urgencyFilter, normalizedQuery]);

  const visibleIneligible = useMemo(() => {
    if (!normalizedQuery) return fullList.ineligible;
    return fullList.ineligible.filter((item) => {
      const haystack = `${item.product} ${item.rawProduct} ${item.packageBadge} ${item.packageDetail || ""} ${item.family} ${item.capacityLiters}l ${item.pressure} bar ${item.location} ${item.ineligibleReason || ""}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [fullList.ineligible, normalizedQuery]);

  const handlePrint = async () => {
    if (visibleUrgent.length === 0) return;
    const { printFillPriorityList } = await import("@/lib/pdf/fillPriorityPdf");
    printFillPriorityList({
      items: visibleUrgent,
      location,
      packageFilter,
      urgencyFilter,
      search,
      counts: fullList.counts,
    });
  };

  const handleDownloadPdf = async () => {
    if (visibleUrgent.length === 0 || exportingPdf) return;
    try {
      setExportingPdf(true);
      const { exportFillPriorityPdf } = await import("@/lib/pdf/fillPriorityPdf");
      await exportFillPriorityPdf({
        items: visibleUrgent,
        location,
        packageFilter,
        urgencyFilter,
        search,
        counts: fullList.counts,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-1.5rem)] max-w-5xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden sm:rounded-lg">
        <div className="h-[3px] w-full sol-accent-bar shrink-0" aria-hidden="true" />
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-border shrink-0 text-left">
          <DialogTitle className="flex items-center gap-2 text-lg font-display text-[#1c4a81] dark:text-white">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-[#1c4a81]/18 bg-[#1c4a81]/[0.07] text-[#1c4a81] dark:border-sol-sky/25 dark:bg-sol-sky/15 dark:text-sol-sky">
              <Cylinder className="h-4 w-4" aria-hidden="true" />
            </span>
            <span>Vulprioriteit — meest urgent bovenaan</span>
          </DialogTitle>
          <DialogDescription>
            Compleet overzicht over alle inhouden, drukken en varianten — gesorteerd van laagste naar hoogste voorraaddekking (12-wekenafname).
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 pt-3 pb-3 border-b border-border/70 bg-muted/25 space-y-2.5 shrink-0">
          {/* Klikbare urgentietellers */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              aria-pressed={urgencyFilter === "alle"}
              onClick={() => setUrgencyFilter("alle")}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                urgencyFilter === "alle"
                  ? "border-sol-blue bg-sol-blue text-white dark:border-sol-sky dark:bg-sol-sky dark:text-slate-950"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              Alles ({fullList.urgent.length})
            </button>
            {(["kritiek", "krap", "let_op", "ok"] as const).map((level) => {
              const meta = URGENCY_META[level];
              const active = urgencyFilter === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setUrgencyFilter(active ? "alle" : level)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors",
                    active ? meta.activeChipClass : meta.badgeClass,
                  )}
                >
                  {meta.label} {meta.range} ({fullList.counts[level]})
                </button>
              );
            })}
          </div>

          {/* Optionele snelfilters: vestiging, type, vrij zoeken */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Vestiging"
                className="inline-flex rounded-md border border-border bg-background p-0.5 gap-0.5"
              >
                {(["Alle", "Emmen", "Tilburg"] as const).map((loc) => {
                  const active = location === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setLocation(loc)}
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                        active
                          ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {loc === "Alle" ? "Alle vest." : loc}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Verpakkingstype"
                className="inline-flex rounded-md border border-border bg-background p-0.5 gap-0.5"
              >
                {(["Cilinders", "Bundels", "Alle"] as const).map((pkg) => {
                  const active = packageFilter === pkg;
                  return (
                    <button
                      key={pkg}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPackageFilter(pkg)}
                      className={cn(
                        "rounded px-2.5 py-1 text-xs font-semibold transition-colors",
                        active
                          ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-slate-950"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {pkg === "Alle" ? "Alles" : pkg}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                aria-label="Zoek in vulprioriteit"
                placeholder="Zoek bijv. Weldmix, 50L, 300 bar…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={cn("h-8 bg-background pl-8 text-xs", search && "pr-7")}
              />
              {search && (
                <button
                  type="button"
                  aria-label="Zoekterm wissen"
                  onClick={() => setSearch("")}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollbare lijst */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-4">
          {visibleUrgent.length > 0 ? (
            <div className="rounded-lg border border-border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10 text-right">#</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Voorraad</TableHead>
                    <TableHead className="text-right">Afname/wk</TableHead>
                    <TableHead className="w-36">Dekking</TableHead>
                    <TableHead className="text-right whitespace-nowrap">Effect 1 rek</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleUrgent.map((item, idx) => {
                    const meta = URGENCY_META[item.urgencyLevel];
                    const stepLabel = `+${item.stepSize}`;
                    return (
                      <TableRow key={item.key}>
                        <TableCell className="text-right text-xs font-semibold text-muted-foreground tabular-nums">
                          {idx + 1}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge variant="outline" className={cn("font-semibold", meta.badgeClass)}>
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-0.5 min-w-[230px]">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: getGasColor(item.product) }}
                                aria-hidden="true"
                              />
                              <span className="font-medium text-foreground">{item.product}</span>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs px-1.5 py-0 font-normal",
                                  item.isBundle &&
                                    "border-sol-coral/35 bg-sol-coral/10 font-medium text-[#b5411f] dark:border-sol-coral/40 dark:bg-sol-coral/20 dark:text-[#fdba74]",
                                )}
                                title={item.packageDetail || undefined}
                              >
                                {item.packageBadge}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-xs px-1.5 py-0 font-semibold",
                                  item.pressure === "300"
                                    ? "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200"
                                    : "text-muted-foreground",
                                )}
                              >
                                {item.pressure} bar
                              </Badge>
                              {location === "Alle" && (
                                <Badge variant="outline" className="text-xs px-1.5 py-0 text-muted-foreground">
                                  {item.location}
                                </Badge>
                              )}
                            </div>
                            {item.packageDetail && (
                              <p className="pl-4 text-xs text-muted-foreground">
                                {item.packageDetail}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-right font-semibold tabular-nums text-foreground">
                          {item.stockNow}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">
                          {fmtNum(item.weeklyDemand)}
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1 min-w-[110px]">
                            <div className="flex items-center justify-between gap-2 text-xs tabular-nums">
                              <span className="font-semibold text-foreground">
                                {fmtDays(item.coverageDays)}
                              </span>
                            </div>
                            <div
                              className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                              role="progressbar"
                              aria-label={`Voorraaddekking ${item.product} ${item.packageBadge}`}
                              aria-valuenow={Math.round(Math.min(35, item.coverageDays))}
                              aria-valuemin={0}
                              aria-valuemax={35}
                            >
                              <div
                                className={cn("h-full rounded-full transition-all", meta.barClass)}
                                style={{ width: `${coverageBarPct(item.coverageDays)}%` }}
                              />
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums whitespace-nowrap text-xs text-muted-foreground">
                          <span className="font-semibold text-foreground">{stepLabel}</span>
                          <span> → {fmtDays(item.coverageAfterOneStep)}</span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="rounded-lg border border-border bg-muted/30 p-6 text-sm text-muted-foreground flex items-center justify-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              Geen producten gevonden voor de huidige filterkeuze.
            </div>
          )}

          {/* Inklapbare lijst uitgesloten / laaglopers */}
          {visibleIneligible.length > 0 && (
            <details className="group rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
                <span>
                  Niet aanbevolen voor voorraadvulling ({visibleIneligible.length})
                </span>
                <ChevronDown
                  className="h-3.5 w-3.5 transition-transform duration-150 group-open:rotate-180"
                  aria-hidden="true"
                />
              </summary>
              <ul className="mt-2.5 space-y-1.5 border-t border-border/60 pt-2.5 text-xs">
                {visibleIneligible.map((item) => (
                  <li
                    key={item.key}
                    className="flex flex-wrap items-center justify-between gap-2 py-0.5"
                  >
                    <span className="font-medium text-foreground">
                      {item.product}{" "}
                      <span className="text-muted-foreground font-normal tabular-nums">
                        ({item.packageBadge}{!item.isBundle ? ` · ${item.pressure} bar` : ""}
                        {location === "Alle" ? ` · ${item.location}` : ""} · {item.stockNow} op vrd · {fmtNum(item.weeklyDemand)}/wk)
                      </span>
                    </span>
                    <span className="text-muted-foreground">{item.ineligibleReason}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <DialogFooter className="px-5 py-3 border-t border-border bg-muted/20 shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            Gebaseerd op 12-wekenafname (84 kalenderdagen) en de laatste voorraadsync. Controleer fysiek ventiel en keurdatum.
          </p>
          <div className="flex items-center justify-end gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={visibleUrgent.length === 0 || exportingPdf}
              onClick={handleDownloadPdf}
            >
              {exportingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              PDF
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={visibleUrgent.length === 0}
              onClick={handlePrint}
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              Printen
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Sluiten
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
