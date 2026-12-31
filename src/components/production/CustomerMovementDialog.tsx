import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ArrowDownRight,
  ArrowRightLeft,
  ArrowUpRight,
  Search,
  TrendingDown,
  TrendingUp,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import { cn, formatNumber } from "@/lib/utils";
import type { CustomerMovementRow, CustomerMovementSummary } from "@/lib/customerNormalize";

export type CustomerMovementTab = "new" | "returning" | "lost";
type ReturningSortMode = "risers" | "fallers" | "volume";

interface CustomerMovementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locationLabel: string;
  selectedYear: string;
  prevYear: string;
  initialTab: CustomerMovementTab;
  movement: CustomerMovementSummary;
}

export function CustomerMovementDialog({
  open,
  onOpenChange,
  locationLabel,
  selectedYear,
  prevYear,
  initialTab,
  movement,
}: CustomerMovementDialogProps) {
  const [activeTab, setActiveTab] = useState<CustomerMovementTab>(initialTab);
  const [search, setSearch] = useState("");
  const [returningSort, setReturningSort] = useState<ReturningSortMode>("fallers");

  // Keep selected tab synced when user opens dialog from a specific tile
  const [lastInitialTab, setLastInitialTab] = useState<CustomerMovementTab>(initialTab);
  if (initialTab !== lastInitialTab) {
    setLastInitialTab(initialTab);
    setActiveTab(initialTab);
  }

  const filterRows = (rows: CustomerMovementRow[]) => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.topProducts.some((p) => p.toLowerCase().includes(q)) ||
        (r.otherLocationNote?.toLowerCase().includes(q) ?? false),
    );
  };

  const filteredNew = useMemo(() => filterRows(movement.newCustomers), [movement.newCustomers, search]);
  const filteredLost = useMemo(() => filterRows(movement.lostCustomers), [movement.lostCustomers, search]);
  const filteredReturning = useMemo(() => {
    const base = filterRows(movement.returningCustomers);
    const copy = [...base];
    if (returningSort === "fallers") {
      copy.sort((a, b) => a.delta - b.delta || b.cylindersPrev - a.cylindersPrev);
    } else if (returningSort === "risers") {
      copy.sort((a, b) => b.delta - a.delta || b.cylindersCurrent - a.cylindersCurrent);
    } else {
      copy.sort((a, b) => b.cylindersCurrent - a.cylindersCurrent);
    }
    return copy;
  }, [movement.returningCustomers, search, returningSort]);

  const topRiser = useMemo(
    () =>
      [...movement.returningCustomers]
        .filter((r) => r.delta > 0)
        .sort((a, b) => b.delta - a.delta)[0] ?? null,
    [movement.returningCustomers],
  );
  const topFaller = useMemo(
    () =>
      [...movement.returningCustomers]
        .filter((r) => r.delta < 0)
        .sort((a, b) => a.delta - b.delta)[0] ?? null,
    [movement.returningCustomers],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[86vh] flex flex-col p-0 overflow-hidden gap-0">
        <div className="h-1 w-full sol-accent-bar shrink-0" />
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-border/80 bg-card shrink-0">
          <DialogTitle className="flex items-center gap-2.5 text-lg font-bold text-primary dark:text-foreground">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Users className="h-4 w-4" />
            </span>
            <span>
              Externe klantbeweging — {locationLabel} ({selectedYear} vs. {prevYear})
            </span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Overzicht van nieuwe, terugkerende en weggevallen commerciële klanten (exclusief eigen SOL-vloot en verzamelcodes).
          </DialogDescription>
        </DialogHeader>

        <div className="px-5 py-3.5 space-y-3 border-b border-border/70 bg-secondary/30 shrink-0">
          {/* KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab("new")}
              className={cn(
                "text-left rounded-md border p-2.5 transition-colors bg-card",
                activeTab === "new" ? "border-success ring-1 ring-success/30" : "border-border/80 hover:border-success/50",
              )}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-success">
                  <UserPlus className="h-3.5 w-3.5" />
                  Nieuwe klanten
                </span>
                <span className="font-mono text-[11px] font-semibold text-success tabular-nums">
                  +{formatNumber(movement.totalNewCylinders, 0)} cil.
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold tabular-nums text-foreground">{movement.newCustomers.length}</span>
                {movement.shiftedNewCount > 0 && (
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    waarvan {movement.shiftedNewCount} vanaf zusterlocatie
                  </span>
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("returning")}
              className={cn(
                "text-left rounded-md border p-2.5 transition-colors bg-card",
                activeTab === "returning" ? "border-primary ring-1 ring-primary/30" : "border-border/80 hover:border-primary/50",
              )}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-primary dark:text-sol-sky">
                  <Users className="h-3.5 w-3.5" />
                  Terugkerend
                </span>
                <span
                  className={cn(
                    "font-mono text-[11px] font-semibold tabular-nums",
                    movement.netReturningDelta >= 0 ? "text-success" : "text-destructive",
                  )}
                >
                  {movement.netReturningDelta > 0 ? "+" : ""}
                  {formatNumber(movement.netReturningDelta, 0)} cil.
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-xl font-bold tabular-nums text-foreground">{movement.returningCustomers.length}</span>
                <span className="text-[11px] text-muted-foreground truncate">
                  netto volumeverschil t.o.v. {prevYear}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("lost")}
              className={cn(
                "text-left rounded-md border p-2.5 transition-colors bg-card",
                activeTab === "lost" ? "border-destructive ring-1 ring-destructive/30" : "border-border/80 hover:border-destructive/50",
              )}
            >
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                  <UserMinus className="h-3.5 w-3.5" />
                  Verloren / niet teruggezien
                </span>
                <span className="font-mono text-[11px] font-semibold text-destructive tabular-nums">
                  -{formatNumber(movement.totalLostCylinders, 0)} cil.
                </span>
              </div>
              <div className="mt-1 flex items-baseline justify-between">
                <span className="text-xl font-bold tabular-nums text-foreground">{movement.lostCustomers.length}</span>
                {movement.shiftedLostCount > 0 && (
                  <span className="text-[11px] text-primary dark:text-sol-sky font-medium tabular-nums">
                    {movement.shiftedLostCount} actief op zusterlocatie
                  </span>
                )}
              </div>
            </button>
          </div>

          {/* Highlight Insights */}
          {(topRiser || topFaller) && (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
              {topRiser && (
                <span className="inline-flex items-center gap-1.5">
                  <TrendingUp className="h-3.5 w-3.5 text-success shrink-0" />
                  <span>
                    Sterkste stijger:{" "}
                    <strong className="text-foreground">{topRiser.name}</strong>{" "}
                    <span className="text-success font-mono tabular-nums">
                      (+{formatNumber(topRiser.delta, 0)} cil.)
                    </span>
                  </span>
                </span>
              )}
              {topFaller && (
                <span className="inline-flex items-center gap-1.5">
                  <TrendingDown className="h-3.5 w-3.5 text-destructive shrink-0" />
                  <span>
                    Sterkste daler:{" "}
                    <strong className="text-foreground">{topFaller.name}</strong>{" "}
                    <span className="text-destructive font-mono tabular-nums">
                      ({formatNumber(topFaller.delta, 0)} cil.)
                    </span>
                  </span>
                </span>
              )}
            </div>
          )}

          {/* Search + Tabs */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as CustomerMovementTab)}>
              <TabsList className="h-8">
                <TabsTrigger value="new" className="text-xs px-3 h-7 tabular-nums">
                  Nieuw ({movement.newCustomers.length})
                </TabsTrigger>
                <TabsTrigger value="returning" className="text-xs px-3 h-7 tabular-nums">
                  Terugkerend ({movement.returningCustomers.length})
                </TabsTrigger>
                <TabsTrigger value="lost" className="text-xs px-3 h-7 tabular-nums">
                  Verloren ({movement.lostCustomers.length})
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <div className="relative sm:w-64">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Zoek klant of gassoort..."
                className="h-8 pl-8 text-xs"
              />
            </div>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-3">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as CustomerMovementTab)}>
            <TabsContent value="new" className="mt-0 space-y-2">
              {filteredNew.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">Geen nieuwe klanten gevonden in deze selectie.</p>
              ) : (
                <div className="border border-border/80 rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-secondary/60 text-muted-foreground border-b border-border/80">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Klant</th>
                        <th className="text-left font-semibold px-3 py-2 hidden sm:table-cell">Belangrijkste producten</th>
                        <th className="text-right font-semibold px-3 py-2 w-28">Cilinders {selectedYear}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredNew.map((row) => (
                        <tr key={row.key} className="hover:bg-primary/[0.03]">
                          <td className="px-3 py-2">
                            <div className="font-medium text-foreground">{row.name}</div>
                            {row.otherLocationNote && (
                              <span className="inline-flex items-center gap-1 mt-0.5 text-[11px] text-primary dark:text-sol-sky">
                                <ArrowRightLeft className="h-3 w-3" />
                                {row.otherLocationNote}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                            {row.topProducts.length > 0 ? row.topProducts.join(", ") : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-success">
                            +{formatNumber(row.cylindersCurrent, 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="returning" className="mt-0 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">Sortering:</span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={returningSort === "fallers" ? "default" : "outline"}
                    className="h-7 text-xs px-2.5 gap-1"
                    onClick={() => setReturningSort("fallers")}
                  >
                    <ArrowDownRight className="h-3.5 w-3.5" />
                    Grootste dalers
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={returningSort === "risers" ? "default" : "outline"}
                    className="h-7 text-xs px-2.5 gap-1"
                    onClick={() => setReturningSort("risers")}
                  >
                    <ArrowUpRight className="h-3.5 w-3.5" />
                    Grootste stijgers
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={returningSort === "volume" ? "default" : "outline"}
                    className="h-7 text-xs px-2.5"
                    onClick={() => setReturningSort("volume")}
                  >
                    Volume {selectedYear}
                  </Button>
                </div>
              </div>
              {filteredReturning.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">Geen terugkerende klanten gevonden in deze selectie.</p>
              ) : (
                <div className="border border-border/80 rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-secondary/60 text-muted-foreground border-b border-border/80">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Klant</th>
                        <th className="text-right font-semibold px-3 py-2 w-24">{prevYear}</th>
                        <th className="text-right font-semibold px-3 py-2 w-24">{selectedYear}</th>
                        <th className="text-right font-semibold px-3 py-2 w-32">Verschil</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredReturning.map((row) => (
                        <tr key={row.key} className="hover:bg-primary/[0.03]">
                          <td className="px-3 py-2">
                            <div className="font-medium text-foreground">{row.name}</div>
                            {row.topProducts.length > 0 && (
                              <div className="text-[11px] text-muted-foreground truncate max-w-[360px]">
                                {row.topProducts.join(", ")}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right font-mono tabular-nums text-muted-foreground">
                            {formatNumber(row.cylindersPrev, 0)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-foreground">
                            {formatNumber(row.cylindersCurrent, 0)}
                          </td>
                          <td
                            className={cn(
                              "px-3 py-2 text-right font-mono font-semibold tabular-nums",
                              row.delta > 0 ? "text-success" : row.delta < 0 ? "text-destructive" : "text-muted-foreground",
                            )}
                          >
                            {row.delta > 0 ? "+" : ""}
                            {formatNumber(row.delta, 0)}
                            {row.deltaPct !== null && (
                              <span className="ml-1 text-[10px] font-normal opacity-85">
                                ({row.deltaPct > 0 ? "+" : ""}
                                {row.deltaPct}%)
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="lost" className="mt-0 space-y-2">
              {movement.shiftedLostCount > 0 && (
                <div className="rounded-md border border-primary/25 bg-primary/[0.05] px-3 py-2 text-xs text-foreground flex items-center gap-2">
                  <ArrowRightLeft className="h-3.5 w-3.5 text-primary shrink-0" />
                  <span>
                    <strong>{movement.shiftedLostCount}</strong> van de {movement.lostCustomers.length} klanten zijn niet echt verloren, maar worden in {selectedYear} op de zusterlocatie gevuld.
                  </span>
                </div>
              )}
              {filteredLost.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">Geen verloren klanten gevonden in deze selectie.</p>
              ) : (
                <div className="border border-border/80 rounded-md overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-secondary/60 text-muted-foreground border-b border-border/80">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Klant</th>
                        <th className="text-left font-semibold px-3 py-2 hidden sm:table-cell">Producten in {prevYear}</th>
                        <th className="text-right font-semibold px-3 py-2 w-28">Cilinders {prevYear}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {filteredLost.map((row) => (
                        <tr key={row.key} className="hover:bg-primary/[0.03]">
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium text-foreground">{row.name}</span>
                              {row.otherLocationNote && (
                                <Badge variant="outline" className="text-[10px] h-4 px-1.5 border-primary/30 text-primary bg-primary/[0.06] font-normal">
                                  <ArrowRightLeft className="h-2.5 w-2.5 mr-1" />
                                  {row.otherLocationNote}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground hidden sm:table-cell">
                            {row.topProducts.length > 0 ? row.topProducts.join(", ") : "—"}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums text-destructive">
                            {formatNumber(row.cylindersPrev, 0)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
