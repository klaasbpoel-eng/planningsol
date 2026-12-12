import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronLeft, ChevronRight, Circle, PackageCheck, Printer, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageLayout } from "@/components/layout/PageLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type { AppRole } from "@/hooks/useUserPermissions";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { dayOf, latestImportOnly, groupByDriver, localDay, pickDefaultDay, totalsByArticle, type PlanningLine } from "@/lib/orderPicking";

const PLANNING_TABLE = "PlanningRamses";
const PICKS_TABLE = "PlanningRamsesPicks";
const PICK_ROLES: AppRole[] = ["admin", "supervisor", "operator"];

const nlNumber = (n: number) => n.toLocaleString("nl-NL");
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

export default function OrderPickingPage() {
  return (
    <ProtectedRoute>
      {({ user, role, isAdmin }) => <OrderPickingContent userEmail={user.email} userId={user.id} role={role} isAdmin={isAdmin} />}
    </ProtectedRoute>
  );
}

function OrderPickingContent({ userEmail, userId, role, isAdmin }: { userEmail?: string; userId: string; role: AppRole; isAdmin: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const canPick = PICK_ROLES.includes(role);
  const [saveState, setSaveState] = useState<"idle" | "saved" | "error">("idle");
  const picksKey = ["planning-ramses-picks", userId];

  const planning = useQuery({
    queryKey: ["planning-ramses"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from(PLANNING_TABLE).select("id,Datum,Klant,Artikelnummer,Omschrijving,Aantal,Chauffeur,created_at").order("Datum").limit(5000);
      if (error) throw error;
      return latestImportOnly((data ?? []) as PlanningLine[]);
    },
  });

  const picks = useQuery({
    queryKey: picksKey,
    refetchInterval: 30_000,
    queryFn: async () => {
      const ids = new Set<string>();
      const batchSize = 500;
      for (let offset = 0; ; offset += batchSize) {
        const { data, error } = await (supabase as any).from(PICKS_TABLE)
          .select("planning_id").order("planning_id").range(offset, offset + batchSize - 1);
        if (error) throw error;
        for (const row of data ?? []) ids.add(row.planning_id);
        if ((data ?? []).length < batchSize) break;
      }
      return ids;
    },
  });
  const picked = picks.data ?? new Set<string>();

  const days = useMemo(() => [...new Set((planning.data ?? []).map((l) => dayOf(l.Datum)).filter(Boolean) as string[])].sort(), [planning.data]);
  const day = params.get("dag") ?? pickDefaultDay(localDay(new Date()));
  const driver = params.get("chauffeur") ?? "alle";
  const viewParam = params.get("weergave");
  const view = viewParam === "artikel" ? "artikel" : viewParam === "chauffeur" ? "chauffeur" : "klant";
  const onlyOpen = params.get("open") === "1";

  const setParam = (key: string, value: string | null) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value === null) next.delete(key);
      else next.set(key, value);
      return next;
    });

  const dayLines = useMemo(() => (planning.data ?? []).filter((l) => dayOf(l.Datum) === day), [planning.data, day]);
  const drivers = useMemo(() => groupByDriver(dayLines, picked).map((g) => g.chauffeur), [dayLines, picked]);
  const lines = driver === "alle" ? dayLines : dayLines.filter((l) => (l.Chauffeur?.trim() || "Zonder chauffeur") === driver);
  const groups = groupByDriver(lines, picked);
  const totals = totalsByArticle(lines, picked);
  const customerList = groups.flatMap((g) => g.customers.map((c) => ({ ...c, chauffeur: g.chauffeur })));
  const visibleCustomers = onlyOpen ? customerList.filter((c) => c.picked < c.total) : customerList;
  const rawIndex = Number(params.get("klant") ?? 0);
  const customerIndex = Math.min(Math.max(Number.isFinite(rawIndex) ? rawIndex : 0, 0), Math.max(visibleCustomers.length - 1, 0));
  const currentCustomer = visibleCustomers[customerIndex];
  const goCustomer = (i: number) => { setParam("klant", i === 0 ? null : String(i)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const pickedCount = lines.filter((l) => picked.has(l.id)).length;
  const pct = lines.length ? Math.round((pickedCount / lines.length) * 100) : 0;

  const dayIndex = days.indexOf(day);
  const goDay = (delta: number) => {
    const target = dayIndex === -1 ? days.find((d) => (delta > 0 ? d > day : d < day)) : days[dayIndex + delta];
    if (target) setParams((prev) => { const n = new URLSearchParams(prev); n.set("dag", target); n.delete("chauffeur"); n.delete("klant"); return n; });
  };

  const toggle = useMutation({
    mutationFn: async ({ id, isPicked }: { id: string; isPicked: boolean }) => {
      const table = (supabase as any).from(PICKS_TABLE);
      const { error } = isPicked
        ? await table.delete().eq("planning_id", id)
        : await table.upsert({ planning_id: id, picked_by: userId }, { onConflict: "planning_id" });
      if (error) throw error;
    },
    onMutate: async () => {
      setSaveState("idle");
      await queryClient.cancelQueries({ queryKey: picksKey });
    },
    onSuccess: (_data, { id, isPicked }) => {
      const next = new Set(queryClient.getQueryData<Set<string>>(picksKey) ?? []);
      if (isPicked) next.delete(id);
      else next.add(id);
      queryClient.setQueryData(picksKey, next);
      setSaveState("saved");
      if (!isPicked) {
        const line = lines.find((l) => l.id === id);
        const g = groupByDriver(lines.filter((l) => (l.Chauffeur ?? "") === (line?.Chauffeur ?? "")), next)[0];
        if (g && g.picked === g.total) toast({ title: `${g.chauffeur} compleet`, description: "Alle regels voor deze chauffeur zijn gepickt." });
      }
    },
    onError: () => {
      setSaveState("error");
      toast({ title: "Opslaan mislukt", description: "De pickstatus is niet bewaard. Probeer het opnieuw.", variant: "destructive" });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: picksKey }),
  });

  const pickable = canPick && picks.isSuccess && !picks.isError && !toggle.isPending;
  const LineRow = ({ line }: { line: PlanningLine }) => {
    const isPicked = picked.has(line.id);
    return (
      <Button
        variant="outline"
        type="button"
        disabled={!pickable}
        aria-pressed={isPicked}
        aria-label={`${line.Aantal}× ${line.Omschrijving ?? ""}${isPicked ? " (gepickt)" : ""}`}
        onClick={() => toggle.mutate({ id: line.id, isPicked })}
        className={cn(
          "flex h-auto w-full justify-start whitespace-normal items-center gap-3 sm:gap-4 rounded-lg border px-3.5 sm:px-4 py-3 text-left transition-all select-none min-h-[64px]",
          isPicked
            ? "border-primary/30 bg-primary/10 text-muted-foreground"
            : "bg-card border-border/80 hover:border-primary/40 hover:bg-accent/60 shadow-sm",
          !pickable && "cursor-default",
        )}
      >
        {isPicked ? (
          <CheckCircle2 className="h-7 w-7 shrink-0 text-primary" />
        ) : (
          <Circle className="h-7 w-7 shrink-0 text-muted-foreground/70" />
        )}
        <span className={cn("w-12 sm:w-14 shrink-0 text-2xl font-bold tabular-nums", isPicked && "line-through")}>{line.Aantal}×</span>
        <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-4">
          <span className={cn("break-words text-base font-medium sm:flex-1", isPicked && "line-through")}>{line.Omschrijving}</span>
          <span className="font-mono text-xs sm:text-sm text-muted-foreground">{line.Artikelnummer}</span>
        </span>
      </Button>
    );
  };

  const sortLines = (ls: PlanningLine[]) => (onlyOpen ? ls.filter((l) => !picked.has(l.id)) : [...ls.filter((l) => !picked.has(l.id)), ...ls.filter((l) => picked.has(l.id))]);

  return (
    <PageLayout userEmail={userEmail} role={role} isAdmin={isAdmin} title="Orderpicken" description="Zet per chauffeur de orders klaar en tik regels af zodra ze gepickt zijn." titleIcon={<PackageCheck className="h-6 w-6 text-primary" />}>
      <div className="space-y-4 print-area print-picklist">
        <Card className="glass-card print:hidden">
          <CardContent className="space-y-4 p-4 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="icon" aria-label="Vorige dag" onClick={() => goDay(-1)} disabled={!days.some((d) => d < day)}><ChevronLeft className="h-5 w-5" /></Button>
              <div className="min-w-0 flex-1 text-center sm:flex-none sm:min-w-[14rem]">
                <span className="block text-sm text-muted-foreground">Uitleverdatum</span>
                <span className="text-base sm:text-lg font-semibold capitalize">{dayLabel(day)}</span>
              </div>
              <Button variant="outline" size="icon" aria-label="Volgende dag" onClick={() => goDay(1)} disabled={!days.some((d) => d > day)}><ChevronRight className="h-5 w-5" /></Button>
              <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => { planning.refetch(); picks.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />Verversen</Button>
                <Button variant="outline" className="hidden sm:inline-flex" onClick={() => window.print()}><Printer className="mr-2 h-4 w-4" />Printen</Button>
              </div>
            </div>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label="Chauffeur">
              {["alle", ...drivers].map((d) => (
                <Button key={d} size="lg" className="shrink-0" variant={driver === d ? "default" : "outline"} onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); if (d === "alle") n.delete("chauffeur"); else n.set("chauffeur", d); n.delete("klant"); return n; })}>{d === "alle" ? "Alle chauffeurs" : d}</Button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-lg border border-border/70 bg-muted/70 p-1 gap-0.5" role="group" aria-label="Weergave">
                <button
                  type="button"
                  onClick={() => setParam("weergave", null)}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-all",
                    view === "klant" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per klant
                </button>
                <button
                  type="button"
                  onClick={() => setParam("weergave", "chauffeur")}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-all",
                    view === "chauffeur" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Hele lijst
                </button>
                <button
                  type="button"
                  onClick={() => setParam("weergave", "artikel")}
                  className={cn(
                    "rounded-md px-3 py-1.5 text-sm font-medium transition-all",
                    view === "artikel" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per artikel
                </button>
              </div>
              <Button
                className="w-full sm:ml-auto sm:w-auto"
                variant={onlyOpen ? "default" : "outline"}
                size="sm"
                aria-pressed={onlyOpen}
                onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); if (onlyOpen) n.delete("open"); else n.set("open", "1"); n.delete("klant"); return n; })}
              >
                Alleen nog te picken ({Math.max(0, lines.length - pickedCount)})
              </Button>
            </div>
            <div className="sticky top-0 z-10 -mx-4 space-y-1.5 bg-card/95 px-4 py-2 backdrop-blur sm:static sm:mx-0 sm:bg-transparent sm:p-0">
              <div className="flex justify-between text-sm"><span className="text-muted-foreground font-medium">Voortgang</span><span className="font-semibold tabular-nums">{pickedCount} van {lines.length} gepickt ({pct}%)</span></div>
              <Progress value={pct} aria-label="Voortgang picken" className="h-2.5 [&>div]:bg-[#004B86] dark:[&>div]:bg-[#62B5E5]" />
            </div>
            <p role="status" className={cn("text-sm", saveState === "error" || picks.isError ? "text-destructive" : "text-muted-foreground")}>
              {toggle.isPending ? "Pickstatus opslaan…" : picks.isError ? "Pickstatus kon niet worden geladen. Kies Verversen; afvinken is tijdelijk geblokkeerd." : picks.isLoading ? "Opgeslagen pickstatus laden…" : saveState === "error" ? "Niet opgeslagen. Probeer de order opnieuw af te vinken." : saveState === "saved" ? "Pickstatus opgeslagen." : "Opgeslagen pickstatus geladen."}
            </p>
            {!canPick && <p className="text-sm text-muted-foreground">Je kunt de picklijst bekijken; afvinken kan alleen een operator, supervisor of beheerder.</p>}
          </CardContent>
        </Card>

        <h2 className="hidden text-xl font-bold print:block">Picklijst — uitlevering {dayLabel(day)}{driver !== "alle" ? ` — ${driver}` : ""}</h2>

        {planning.isLoading || picks.isLoading ? (
          <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
        ) : planning.isError ? (
          <Card><CardContent className="py-8 text-center text-destructive">De planning kon niet worden geladen. Probeer het opnieuw met Verversen.</CardContent></Card>
        ) : lines.length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-2">
              <PackageCheck className="h-10 w-10 mx-auto text-muted-foreground/40" />
              <p className="font-semibold text-foreground">Geen orders gepland</p>
              <p className="text-sm text-muted-foreground">Er staan geen orders voor uitlevering op {dayLabel(day)}.</p>
            </CardContent>
          </Card>
        ) : view === "artikel" ? (
          <Card className="glass-card">
            <CardContent className="divide-y p-4 sm:p-6">
              {totals.filter((t) => !onlyOpen || t.pickedAantal < t.aantal).map((t) => (
                <div key={t.artikelnummer + t.omschrijving} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                  <span className="w-16 sm:w-20 text-2xl font-bold tabular-nums">{nlNumber(t.aantal)}×</span>
                  <span className="min-w-0 flex-1 break-words font-medium">{t.omschrijving}</span>
                  <span className="font-mono text-sm text-muted-foreground">{t.artikelnummer}</span>
                  <span className={cn("w-full pl-20 text-sm font-medium tabular-nums sm:w-28 sm:pl-0 sm:text-right", t.pickedAantal >= t.aantal ? "text-[#004B86] dark:text-[#62B5E5]" : "text-muted-foreground")}>{nlNumber(t.pickedAantal)} gepickt</span>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : (
          <>
          {view === "klant" && (
            <div className="space-y-4 pb-28 print:hidden">
              {!currentCustomer ? (
                <Card>
                  <CardContent className="py-10 text-center space-y-2">
                    <CheckCircle2 className="h-10 w-10 mx-auto text-[#004B86] dark:text-[#62B5E5]" />
                    <p className="font-semibold text-foreground">Alle klanten zijn gepickt</p>
                    <p className="text-sm text-muted-foreground">Alle openstaande regels voor deze selectie zijn afgevinkt.</p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="glass-card border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
                  <CardContent className="space-y-3 p-3 sm:p-6">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm text-muted-foreground">Klant {customerIndex + 1} van {visibleCustomers.length} · {currentCustomer.chauffeur}</p>
                        <h3 className="break-words text-xl font-bold">{currentCustomer.klant}</h3>
                      </div>
                      <span className={cn("shrink-0 rounded-full px-3 py-1 text-sm font-semibold tabular-nums", currentCustomer.picked === currentCustomer.total ? "bg-[#004B86]/12 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]" : "bg-muted text-foreground")}>{currentCustomer.picked === currentCustomer.total ? "Compleet" : `${currentCustomer.picked}/${currentCustomer.total}`}</span>
                    </div>
                    {sortLines(currentCustomer.lines).map((l) => <LineRow key={l.id} line={l} />)}
                  </CardContent>
                </Card>
              )}
              {visibleCustomers.length > 0 && (
                <nav aria-label="Klantnavigatie" className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 p-3 pb-safe backdrop-blur">
                  <div className="container mx-auto flex items-center gap-2">
                    <Button size="lg" variant="outline" className="h-14" aria-label="Vorige klant" disabled={customerIndex === 0} onClick={() => goCustomer(customerIndex - 1)}><ChevronLeft className="h-6 w-6" /></Button>
                    <select aria-label="Kies klant" value={customerIndex} onChange={(e) => goCustomer(Number(e.target.value))} className="h-14 min-w-0 flex-1 truncate rounded-md border bg-background px-3 text-base">
                      {visibleCustomers.map((c, i) => <option key={c.chauffeur + c.klant} value={i}>{c.picked === c.total ? "✓ " : ""}{i + 1}. {c.klant}</option>)}
                    </select>
                    <Button size="lg" className="h-14" variant={currentCustomer && currentCustomer.picked === currentCustomer.total ? "default" : "outline"} aria-label="Volgende klant" disabled={customerIndex >= visibleCustomers.length - 1} onClick={() => goCustomer(customerIndex + 1)}><span className="mr-1 hidden sm:inline">Volgende klant</span><ChevronRight className="h-6 w-6" /></Button>
                  </div>
                </nav>
              )}
            </div>
          )}
          <div className={cn("space-y-4", view === "klant" && "hidden print:block")}>
          {groups.map((g) => (
            <Card key={g.chauffeur} className="glass-card break-inside-avoid">
              <CardContent className="space-y-4 p-3 sm:p-6">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words text-xl font-bold">{g.chauffeur}</h3>
                  <span className={cn("rounded-full px-3 py-1 text-sm font-semibold tabular-nums", g.picked === g.total ? "bg-[#004B86]/12 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]" : "bg-muted")}>{g.picked === g.total ? "Compleet" : `${g.picked}/${g.total}`}</span>
                </div>
                {g.customers.map((c) => {
                  const shown = sortLines(c.lines);
                  if (shown.length === 0) return null;
                  return (
                    <section key={c.klant} className="space-y-2" aria-label={c.klant}>
                      <div className="flex items-center justify-between text-sm">
                        <span className="min-w-0 break-words font-semibold">{c.klant}</span>
                        <span className="text-muted-foreground">{c.picked}/{c.total}</span>
                      </div>
                      {shown.map((l) => <LineRow key={l.id} line={l} />)}
                    </section>
                  );
                })}
              </CardContent>
            </Card>
          ))}
          </div>
          </>
        )}
      </div>
    </PageLayout>
  );
}
