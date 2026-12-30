import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import {
  buildStoredPickRecord,
  dayOf,
  latestImportOnly,
  groupByDriver,
  localDay,
  pickDefaultDay,
  resolvePickedLines,
  stepOrderDay,
  totalsByArticle,
  type PlanningLine,
  type StoredPickRecord,
} from "@/lib/orderPicking";

const PLANNING_TABLE = "PlanningRamses";
const PICKS_TABLE = "PlanningRamsesPicks";
const PICK_BACKUP_STORAGE_KEY = "sol_order_picking_backup_v1";
const PICK_ROLES: AppRole[] = ["admin", "supervisor", "operator"];

function readPickBackup(): StoredPickRecord[] {
  try {
    if (typeof window === "undefined") return [];
    const raw = window.localStorage.getItem(PICK_BACKUP_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is StoredPickRecord =>
        Boolean(r) &&
        typeof r === "object" &&
        typeof (r as StoredPickRecord).planningId === "string" &&
        typeof (r as StoredPickRecord).fingerprint === "string",
    );
  } catch {
    return [];
  }
}

function writePickBackup(records: StoredPickRecord[]) {
  try {
    if (typeof window === "undefined") return;
    // Bewaar maximaal de laatste 35 dagen zodat localStorage klein blijft
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 35);
    const minDay = localDay(cutoff);
    const pruned = records.filter((r) => !r.day || r.day >= minDay);
    window.localStorage.setItem(PICK_BACKUP_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // negeer opslagfout
  }
}

const nlNumber = (n: number) => n.toLocaleString("nl-NL");
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

const LineRow = memo(function LineRow({
  line,
  isPicked,
  pickable,
  onToggle,
}: {
  line: PlanningLine;
  isPicked: boolean;
  pickable: boolean;
  onToggle: (id: string, isPicked: boolean) => void;
}) {
  return (
    <Button
      variant="outline"
      type="button"
      disabled={!pickable}
      aria-pressed={isPicked}
      aria-label={`${line.Aantal}× ${line.Omschrijving ?? ""}${isPicked ? " (gepickt)" : ""}`}
      onClick={() => onToggle(line.id, isPicked)}
      className={cn(
        "flex h-auto w-full justify-start whitespace-normal items-center gap-3 sm:gap-4 rounded-md border px-3.5 sm:px-4 py-3 text-left transition-all select-none touch-manipulation active:scale-[0.99] min-h-[64px]",
        isPicked
          ? "border-primary/25 bg-primary/[0.08] text-muted-foreground shadow-none"
          : "bg-card border-border/90 hover:border-primary/45 hover:bg-accent/55 shadow-[0_1px_2px_rgba(15,35,66,0.05)]",
        !pickable && "cursor-default",
      )}
    >
      {isPicked ? (
        <CheckCircle2 className="h-7 w-7 shrink-0 text-primary" />
      ) : (
        <Circle className="h-7 w-7 shrink-0 text-muted-foreground/70" />
      )}
      <span className={cn("min-w-[2.75rem] sm:w-14 shrink-0 text-xl sm:text-2xl font-bold tabular-nums", isPicked && "line-through")}>{line.Aantal}×</span>
      <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-4">
        <span className={cn("break-words text-[15px] sm:text-base font-medium leading-snug sm:flex-1", isPicked && "line-through")}>{line.Omschrijving}</span>
        {line.Artikelnummer && (
          <span className="font-mono text-xs sm:text-sm text-muted-foreground mt-0.5 sm:mt-0">{line.Artikelnummer}</span>
        )}
      </span>
    </Button>
  );
});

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
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const rows: PlanningLine[] = [];
      const batchSize = 1000;
      const maxRows = 20_000;
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 45);
      const minDatumIso = localDay(cutoff);
      for (let offset = 0; offset < maxRows; offset += batchSize) {
        let q = (supabase as any)
          .from(PLANNING_TABLE)
          .select("id,Datum,Klant,Artikelnummer,Omschrijving,Aantal,Chauffeur,created_at");
        if (typeof q.gte === "function") {
          q = q.gte("Datum", minDatumIso);
        }
        const { data, error } = await q
          .order("Datum", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + batchSize - 1);
        if (error) throw error;
        const batch = (data ?? []) as PlanningLine[];
        rows.push(...batch);
        if (batch.length < batchSize) break;
      }
      return {
        latest: latestImportOnly(rows),
        all: rows,
      };
    },
  });

  const latestPlanningLines = planning.data?.latest ?? [];
  const allPlanningLines = planning.data?.all ?? [];
  const allPlanningIds = useMemo(() => allPlanningLines.map((l) => l.id), [allPlanningLines]);
  const picksSupportsIn = typeof (supabase as any).from(PICKS_TABLE).select("planning_id")?.in === "function";

  const picks = useQuery({
    queryKey: picksSupportsIn ? [...picksKey, allPlanningIds.length > 0 ? allPlanningIds[0] : "none"] : picksKey,
    enabled: planning.isSuccess || !picksSupportsIn,
    staleTime: 60_000,
    refetchInterval: 2 * 60_000,
    queryFn: async () => {
      const ids = new Set<string>();
      if (picksSupportsIn) {
        if (allPlanningIds.length === 0) return ids;
        const chunkSize = 400;
        const chunks: string[][] = [];
        for (let i = 0; i < allPlanningIds.length; i += chunkSize) {
          chunks.push(allPlanningIds.slice(i, i + chunkSize));
        }
        const results = await Promise.all(
          chunks.map((chunk) =>
            (supabase as any)
              .from(PICKS_TABLE)
              .select("planning_id")
              .in("planning_id", chunk),
          ),
        );
        for (const res of results) {
          if (res.error) throw res.error;
          for (const row of res.data ?? []) ids.add(row.planning_id);
        }
        return ids;
      }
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
  const rawPicked = picks.data ?? new Set<string>();
  const [backupVersion, setBackupVersion] = useState(0);
  const storedBackup = useMemo(
    () => (picks.isSuccess && !picks.isError ? readPickBackup() : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [picks.isSuccess, picks.isError, backupVersion],
  );
  const resolvedPicks = useMemo(
    () =>
      picks.isSuccess && !picks.isError
        ? resolvePickedLines(latestPlanningLines, allPlanningLines, rawPicked, storedBackup)
        : { pickedIds: new Set<string>(), linkedDbIds: new Map<string, string[]>(), idsToMigrate: [] },
    [picks.isSuccess, picks.isError, latestPlanningLines, allPlanningLines, rawPicked, storedBackup],
  );
  const picked = resolvedPicks.pickedIds;

  // Migreer gematchte picks na een Ramses-resync automatisch naar de nieuwe planning_id's in PlanningRamsesPicks,
  // zodat alle operators/tablets direct dezelfde gepickte status zien en oude backup-records netjes worden bijgewerkt.
  const migratedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!canPick || !picks.isSuccess || picks.isError || !planning.isSuccess) return;
    const toMigrate = resolvedPicks.idsToMigrate.filter((id) => !migratedRef.current.has(id));
    if (toMigrate.length === 0) return;

    for (const id of toMigrate) migratedRef.current.add(id);
    const table = (supabase as any).from(PICKS_TABLE);
    let cancelled = false;
    (async () => {
      const succeeded: string[] = [];
      if (toMigrate.length === 1) {
        try {
          const { error } = await table.upsert(
            { planning_id: toMigrate[0], picked_by: userId },
            { onConflict: "planning_id" },
          );
          if (!error) succeeded.push(toMigrate[0]);
        } catch {
          // probeer een volgende verversing opnieuw
        }
      } else {
        const chunkSize = 200;
        for (let i = 0; i < toMigrate.length; i += chunkSize) {
          const slice = toMigrate.slice(i, i + chunkSize);
          try {
            const { error } = await table.upsert(
              slice.map((id) => ({ planning_id: id, picked_by: userId })),
              { onConflict: "planning_id" },
            );
            if (!error) succeeded.push(...slice);
          } catch {
            // probeer een volgende verversing opnieuw
          }
        }
      }
      if (cancelled || succeeded.length === 0) return;
      queryClient.setQueriesData<Set<string>>({ queryKey: picksKey }, (prev) => {
        const next = new Set(prev ?? []);
        for (const id of succeeded) next.add(id);
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [canPick, picks.isSuccess, picks.isError, planning.isSuccess, resolvedPicks.idsToMigrate, userId, queryClient, picksKey]);

  // Houd lokale backup in sync met actuele database-picks (voorkomt dat een door een collega verwijderde pick terugkomt)
  useEffect(() => {
    if (!picks.isSuccess || picks.isError || !planning.isSuccess) return;
    const latestIdSet = new Set(latestPlanningLines.map((l) => l.id));
    const allIdSet = new Set(allPlanningLines.map((l) => l.id));
    const currentBackup = readPickBackup();
    const keptOtherDays = currentBackup.filter((rec) => !latestIdSet.has(rec.planningId) && !allIdSet.has(rec.planningId));
    const currentRecords = latestPlanningLines
      .filter((l) => resolvedPicks.pickedIds.has(l.id))
      .map(buildStoredPickRecord);
    const nextBackup = [...keptOtherDays, ...currentRecords];
    const prevJson = JSON.stringify(currentBackup);
    const nextJson = JSON.stringify(nextBackup);
    if (prevJson !== nextJson) {
      writePickBackup(nextBackup);
    }
  }, [picks.isSuccess, picks.isError, planning.isSuccess, latestPlanningLines, allPlanningLines, resolvedPicks.pickedIds]);

  const days = useMemo(() => [...new Set(latestPlanningLines.map((l) => dayOf(l.Datum)).filter(Boolean) as string[])].sort(), [latestPlanningLines]);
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

  const dayLines = useMemo(() => latestPlanningLines.filter((l) => dayOf(l.Datum) === day), [latestPlanningLines, day]);
  const driverGroupsForDay = useMemo(() => groupByDriver(dayLines, picked), [dayLines, picked]);
  const lines = useMemo(
    () => (driver === "alle" ? dayLines : dayLines.filter((l) => (l.Chauffeur?.trim() || "Zonder chauffeur") === driver)),
    [dayLines, driver],
  );
  const groups = useMemo(
    () => (driver === "alle" ? driverGroupsForDay : groupByDriver(lines, picked)),
    [driver, driverGroupsForDay, lines, picked],
  );
  const totals = useMemo(() => totalsByArticle(lines, picked), [lines, picked]);
  const customerList = useMemo(
    () => groups.flatMap((g) => g.customers.map((c) => ({ ...c, chauffeur: g.chauffeur }))),
    [groups],
  );
  const visibleCustomers = useMemo(
    () => (onlyOpen ? customerList.filter((c) => c.picked < c.total) : customerList),
    [customerList, onlyOpen],
  );
  const rawIndex = Number(params.get("klant") ?? 0);
  const customerIndex = Math.min(Math.max(Number.isFinite(rawIndex) ? rawIndex : 0, 0), Math.max(visibleCustomers.length - 1, 0));
  const currentCustomer = visibleCustomers[customerIndex];
  const goCustomer = (i: number) => { setParam("klant", i === 0 ? null : String(i)); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const pickedCount = useMemo(() => lines.reduce((acc, l) => acc + (picked.has(l.id) ? 1 : 0), 0), [lines, picked]);
  const openCount = Math.max(0, lines.length - pickedCount);
  const pct = lines.length ? Math.round((pickedCount / lines.length) * 100) : 0;
  const driverOpenCounts = useMemo(() => {
    const map = new Map<string, { open: number; total: number }>();
    let allOpen = 0;
    let allTotal = 0;
    for (const g of driverGroupsForDay) {
      const open = Math.max(0, g.total - g.picked);
      map.set(g.chauffeur, { open, total: g.total });
      allOpen += open;
      allTotal += g.total;
    }
    map.set("alle", { open: allOpen, total: allTotal });
    return map;
  }, [driverGroupsForDay]);
  const drivers = useMemo(() => driverGroupsForDay.map((g) => g.chauffeur), [driverGroupsForDay]);

  const goToDay = (target: string) => {
    if (!target) return;
    setParams((prev) => {
      const n = new URLSearchParams(prev);
      n.set("dag", target);
      n.delete("chauffeur");
      n.delete("klant");
      return n;
    });
  };
  const goDay = (delta: 1 | -1) => goToDay(stepOrderDay(day, delta, days));

  const toggle = useMutation({
    mutationFn: async ({ id, isPicked }: { id: string; isPicked: boolean }) => {
      const table = (supabase as any).from(PICKS_TABLE);
      if (isPicked) {
        const dbIds = Array.from(new Set([id, ...(resolvedPicks.linkedDbIds.get(id) ?? [])]));
        const delQuery = table.delete();
        if (dbIds.length > 1 && typeof delQuery?.in === "function") {
          const { error } = await delQuery.in("planning_id", dbIds);
          if (error) throw error;
        } else {
          for (const dbId of dbIds) {
            const { error } = await table.delete().eq("planning_id", dbId);
            if (error) throw error;
          }
        }
        return dbIds;
      }
      const { error } = await table.upsert({ planning_id: id, picked_by: userId }, { onConflict: "planning_id" });
      if (error) throw error;
      return [id];
    },
    onMutate: async () => {
      setSaveState("idle");
      await queryClient.cancelQueries({ queryKey: picksKey });
    },
    onSuccess: (affectedIds, { id, isPicked }) => {
      queryClient.setQueriesData<Set<string>>({ queryKey: picksKey }, (prev) => {
        const next = new Set(prev ?? []);
        if (isPicked) {
          for (const dbId of affectedIds) next.delete(dbId);
        } else {
          next.add(id);
        }
        return next;
      });

      // Werk ook lokale fingerprint-backup direct bij
      const lineObj = latestPlanningLines.find((l) => l.id === id);
      if (lineObj) {
        const currentBackup = readPickBackup();
        const fp = buildStoredPickRecord(lineObj).fingerprint;
        if (isPicked) {
          let removedOne = false;
          const filtered = currentBackup.filter((rec) => {
            if (affectedIds.includes(rec.planningId)) return false;
            if (!removedOne && rec.fingerprint === fp) {
              removedOne = true;
              return false;
            }
            return true;
          });
          writePickBackup(filtered);
        } else {
          const withoutDup = currentBackup.filter((rec) => rec.planningId !== id);
          writePickBackup([...withoutDup, buildStoredPickRecord(lineObj)]);
        }
        setBackupVersion((v) => v + 1);
      }

      setSaveState("saved");
      if (!isPicked) {
        const effectiveNext = new Set(picked);
        effectiveNext.add(id);
        const line = lines.find((l) => l.id === id);
        const g = groupByDriver(lines.filter((l) => (l.Chauffeur ?? "") === (line?.Chauffeur ?? "")), effectiveNext)[0];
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
  const handleToggleLine = useCallback(
    (id: string, isPicked: boolean) => {
      toggle.mutate({ id, isPicked });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toggle.mutate],
  );

  const sortLines = (ls: PlanningLine[]) => (onlyOpen ? ls.filter((l) => !picked.has(l.id)) : [...ls.filter((l) => !picked.has(l.id)), ...ls.filter((l) => picked.has(l.id))]);

  return (
    <PageLayout userEmail={userEmail} role={role} isAdmin={isAdmin} title="Orderpicken" description="Zet per chauffeur de orders klaar en tik regels af zodra ze gepickt zijn." titleIcon={<PackageCheck className="h-6 w-6 text-primary" />}>
      <div className="space-y-3 sm:space-y-4 print-area print-picklist">
        <Card className="glass-card print:hidden">
          <CardContent className="space-y-3 sm:space-y-4 p-3 sm:p-5">
            {/* Datum + snelle acties op één compacte rij op mobiel */}
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 touch-manipulation" aria-label="Vorige dag" onClick={() => goDay(-1)}>
                <ChevronLeft className="h-5 w-5" />
              </Button>
              <div className="min-w-0 flex-1 text-center sm:flex-none sm:min-w-[15rem] px-1">
                <label htmlFor="orderpick-datum" className="block text-[11px] sm:text-xs font-medium text-muted-foreground leading-tight">
                  Uitleverdatum
                </label>
                <div className="relative inline-flex max-w-full items-center justify-center">
                  <span className="truncate text-sm sm:text-lg font-semibold capitalize leading-snug">{dayLabel(day)}</span>
                  <input
                    id="orderpick-datum"
                    type="date"
                    aria-label="Kies uitleverdatum"
                    value={day}
                    onChange={(e) => goToDay(e.target.value)}
                    className="absolute inset-0 cursor-pointer opacity-0"
                  />
                </div>
              </div>
              <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 touch-manipulation" aria-label="Volgende dag" onClick={() => goDay(1)}>
                <ChevronRight className="h-5 w-5" />
              </Button>
              <div className="flex shrink-0 gap-2 sm:ml-auto">
                <Button
                  variant="outline"
                  aria-label="Verversen"
                  className="h-11 w-11 p-0 sm:h-10 sm:w-auto sm:px-3.5 touch-manipulation"
                  onClick={() => { planning.refetch(); picks.refetch(); }}
                >
                  <RefreshCw className={cn("h-4 w-4 sm:mr-2", (planning.isFetching || picks.isFetching) && "animate-spin")} />
                  <span className="hidden sm:inline">Verversen</span>
                </Button>
                <Button variant="outline" className="hidden sm:inline-flex h-10" onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />Printen
                </Button>
              </div>
            </div>

            {/* Horizontaal scrollbare chauffeur-chips met open-teller */}
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Chauffeur">
              {["alle", ...drivers].map((d) => {
                const stats = driverOpenCounts.get(d);
                const isActive = driver === d;
                const isDone = stats && stats.total > 0 && stats.open === 0;
                const label = d === "alle" ? "Alle chauffeurs" : d;
                return (
                  <Button
                    key={d}
                    type="button"
                    aria-label={label}
                    aria-pressed={isActive}
                    className={cn(
                      "h-10 shrink-0 gap-1.5 rounded-full px-3.5 text-sm font-medium touch-manipulation",
                      isDone && !isActive && "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-500/15",
                    )}
                    variant={isActive ? "default" : "outline"}
                    onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); if (d === "alle") n.delete("chauffeur"); else n.set("chauffeur", d); n.delete("klant"); return n; })}
                  >
                    <span>{label}</span>
                    {stats && stats.total > 0 && (
                      <span
                        aria-hidden="true"
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[11px] font-semibold tabular-nums leading-none",
                          isActive
                            ? "bg-white/20 text-white"
                            : isDone
                              ? "bg-emerald-600/15 text-emerald-800 dark:text-emerald-200"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        {isDone ? "✓" : stats.open}
                      </span>
                    )}
                  </Button>
                );
              })}
            </div>

            {/* Weergaveschakelaar + filterknop */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="grid grid-cols-3 sm:inline-flex rounded-lg border border-border/70 bg-muted/70 p-1 gap-0.5" role="group" aria-label="Weergave">
                <button
                  type="button"
                  onClick={() => setParam("weergave", null)}
                  className={cn(
                    "min-h-[38px] sm:min-h-0 rounded-md px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all touch-manipulation whitespace-nowrap",
                    view === "klant" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per klant
                </button>
                <button
                  type="button"
                  onClick={() => setParam("weergave", "chauffeur")}
                  className={cn(
                    "min-h-[38px] sm:min-h-0 rounded-md px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all touch-manipulation whitespace-nowrap",
                    view === "chauffeur" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Hele lijst
                </button>
                <button
                  type="button"
                  onClick={() => setParam("weergave", "artikel")}
                  className={cn(
                    "min-h-[38px] sm:min-h-0 rounded-md px-2 sm:px-3 py-1.5 text-xs sm:text-sm font-medium transition-all touch-manipulation whitespace-nowrap",
                    view === "artikel" ? "bg-card text-primary font-semibold shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Per artikel
                </button>
              </div>
              <Button
                className="h-10 w-full sm:ml-auto sm:h-9 sm:w-auto touch-manipulation"
                variant={onlyOpen ? "default" : "outline"}
                size="sm"
                aria-pressed={onlyOpen}
                onClick={() => setParams((prev) => { const n = new URLSearchParams(prev); if (onlyOpen) n.delete("open"); else n.set("open", "1"); n.delete("klant"); return n; })}
              >
                Alleen nog te picken ({openCount})
              </Button>
            </div>
            {!canPick && <p className="text-xs sm:text-sm text-muted-foreground">Je kunt de picklijst bekijken; afvinken kan alleen een operator, supervisor of beheerder.</p>}
          </CardContent>
        </Card>

        {/* Plakkende voortgangsbalk (blijft echt bovenaan staan bij scrollen op mobiel) */}
        <div className="sticky top-0 z-20 rounded-xl border border-border/70 bg-card/95 px-3.5 py-2.5 shadow-sm backdrop-blur print:hidden">
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm mb-1.5">
            <span className="text-muted-foreground font-medium">Voortgang</span>
            <span className="font-semibold tabular-nums text-foreground">{pickedCount} van {lines.length} gepickt ({pct}%)</span>
          </div>
          <Progress value={pct} aria-label="Voortgang picken" className="h-2 [&>div]:bg-sol-blue dark:[&>div]:bg-sol-sky" />
          <p role="status" className={cn("mt-1.5 text-xs", saveState === "error" || picks.isError ? "text-destructive font-medium" : "text-muted-foreground")}>
            {toggle.isPending ? "Pickstatus opslaan…" : picks.isError ? "Pickstatus kon niet worden geladen. Kies Verversen; afvinken is tijdelijk geblokkeerd." : picks.isLoading ? "Opgeslagen pickstatus laden…" : saveState === "error" ? "Niet opgeslagen. Probeer de order opnieuw af te vinken." : saveState === "saved" ? "Pickstatus opgeslagen." : "Opgeslagen pickstatus geladen."}
          </p>
        </div>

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
            <CardContent className="divide-y p-3 sm:p-5">
              {totals.filter((t) => !onlyOpen || t.pickedAantal < t.aantal).map((t) => {
                const done = t.pickedAantal >= t.aantal;
                return (
                  <div key={t.artikelnummer + t.omschrijving} className="flex items-start sm:items-center gap-3 py-3 first:pt-1 last:pb-1">
                    <span className="min-w-[3.25rem] sm:w-20 shrink-0 text-xl sm:text-2xl font-bold tabular-nums leading-tight">{nlNumber(t.aantal)}×</span>
                    <div className="min-w-0 flex-1 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4">
                      <span className="break-words text-[15px] sm:text-base font-medium leading-snug sm:flex-1">{t.omschrijving}</span>
                      <div className="flex items-center gap-2 flex-wrap sm:justify-end">
                        {t.artikelnummer && <span className="font-mono text-xs sm:text-sm text-muted-foreground">{t.artikelnummer}</span>}
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
                            done
                              ? "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          {nlNumber(t.pickedAantal)}/{nlNumber(t.aantal)} gepickt
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : (
          <>
          {view === "klant" && (
            <div className="space-y-3 sm:space-y-4 pb-36 md:pb-24 print:hidden">
              {!currentCustomer ? (
                <Card>
                  <CardContent className="py-10 text-center space-y-2">
                    <CheckCircle2 className="h-10 w-10 mx-auto text-sol-blue dark:text-sol-sky" />
                    <p className="font-semibold text-foreground">Alle klanten zijn gepickt</p>
                    <p className="text-sm text-muted-foreground">Alle openstaande regels voor deze selectie zijn afgevinkt.</p>
                  </CardContent>
                </Card>
              ) : (
                <Card
                  className={cn(
                    "glass-card transition-colors",
                    currentCustomer.picked === currentCustomer.total
                      ? "border-emerald-500/40 bg-emerald-500/[0.03]"
                      : "border-sol-blue/20 dark:border-sol-sky/25",
                  )}
                >
                  <CardContent className="space-y-2.5 sm:space-y-3 p-3 sm:p-5">
                    <div className="flex items-start justify-between gap-2 pb-1">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm text-muted-foreground">Klant {customerIndex + 1} van {visibleCustomers.length} · {currentCustomer.chauffeur}</p>
                        <h3 className="break-words text-lg sm:text-xl font-bold leading-snug">{currentCustomer.klant}</h3>
                      </div>
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2.5 py-1 text-xs sm:text-sm font-semibold tabular-nums",
                          currentCustomer.picked === currentCustomer.total
                            ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                            : "bg-muted text-foreground",
                        )}
                      >
                        {currentCustomer.picked === currentCustomer.total ? "Compleet" : `${currentCustomer.picked}/${currentCustomer.total}`}
                      </span>
                    </div>
                    {sortLines(currentCustomer.lines).map((l) => (
                      <LineRow key={l.id} line={l} isPicked={picked.has(l.id)} pickable={pickable} onToggle={handleToggleLine} />
                    ))}
                  </CardContent>
                </Card>
              )}
              {visibleCustomers.length > 0 && (
                <nav
                  aria-label="Klantnavigatie"
                  className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom,0px))] md:bottom-0 z-30 border-t bg-card/95 px-3 py-2.5 md:p-3 md:pb-safe shadow-[0_-4px_12px_rgba(0,0,0,0.06)] backdrop-blur"
                >
                  <div className="container mx-auto flex items-center gap-2 px-0">
                    <Button size="lg" variant="outline" className="h-12 w-12 p-0 sm:h-14 sm:w-14 shrink-0 touch-manipulation" aria-label="Vorige klant" disabled={customerIndex === 0} onClick={() => goCustomer(customerIndex - 1)}>
                      <ChevronLeft className="h-6 w-6" />
                    </Button>
                    <select
                      aria-label="Kies klant"
                      value={customerIndex}
                      onChange={(e) => goCustomer(Number(e.target.value))}
                      className="h-12 sm:h-14 min-w-0 flex-1 truncate rounded-md border bg-background px-2.5 sm:px-3 text-sm sm:text-base font-medium"
                    >
                      {visibleCustomers.map((c, i) => <option key={c.chauffeur + c.klant} value={i}>{c.picked === c.total ? "✓ " : ""}{i + 1}. {c.klant}</option>)}
                    </select>
                    <Button
                      size="lg"
                      className="h-12 w-12 p-0 sm:h-14 sm:w-auto sm:px-4 shrink-0 touch-manipulation"
                      variant={currentCustomer && currentCustomer.picked === currentCustomer.total ? "default" : "outline"}
                      aria-label="Volgende klant"
                      disabled={customerIndex >= visibleCustomers.length - 1}
                      onClick={() => goCustomer(customerIndex + 1)}
                    >
                      <span className="mr-1 hidden sm:inline">Volgende klant</span>
                      <ChevronRight className="h-6 w-6" />
                    </Button>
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
                  <span className={cn("rounded-full px-3 py-1 text-sm font-semibold tabular-nums", g.picked === g.total ? "bg-sol-blue/12 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky" : "bg-muted")}>{g.picked === g.total ? "Compleet" : `${g.picked}/${g.total}`}</span>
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
                      {shown.map((l) => (
                        <LineRow key={l.id} line={l} isPicked={picked.has(l.id)} pickable={pickable} onToggle={handleToggleLine} />
                      ))}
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
