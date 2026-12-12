import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { format, formatDistanceToNow } from "date-fns";
import { nl } from "date-fns/locale";
import { CheckCircle2, ChevronRight, CircleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAdminLeaveData } from "@/hooks/useAdminLeaveData";
import { absentOn, statusCounts } from "@/lib/admin/leave";
import { taskViewCounts } from "@/lib/admin/tasks";
import { toolboxGaps } from "@/lib/admin/toolbox";
import { syncTaskState } from "@/lib/admin/sync";
import { getDayPartLabel } from "@/lib/calendar-utils";

interface AttentionRow {
  id: string;
  label: string;
  /** null while loading, "error" when the figure could not be read. */
  count: number | null | "error";
  detail: string;
  calm: string;
  to: string;
}

const SITES: { value: string | null; label: string }[] = [
  { value: "sol_emmen", label: "SOL Emmen" },
  { value: "sol_tilburg", label: "SOL Tilburg" },
  { value: null, label: "Geen vestiging" },
];

const countOf = <T,>(query: { isLoading: boolean; isError: boolean; data?: T }, pick: (data: T) => number): number | null | "error" =>
  query.isError ? "error" : query.isLoading || query.data === undefined ? null : pick(query.data);

/** Start page of Beheer: only what needs action today, each line linking to the right section. */
export function AdminOverview() {
  const today = format(new Date(), "yyyy-MM-dd");
  const leave = useAdminLeaveData();

  const signups = useQuery({
    queryKey: ["admin-overview", "signups"],
    queryFn: async () => {
      const { count, error } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_approved", false).not("user_id", "is", null);
      if (error) throw error;
      return count ?? 0;
    },
  });

  const tasks = useQuery({
    queryKey: ["admin-overview", "tasks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("tasks").select("due_date, status, assigned_to");
      if (error) throw error;
      return taskViewCounts(data ?? [], today);
    },
  });

  const toolbox = useQuery({
    queryKey: ["admin-overview", "toolbox"],
    queryFn: async () => {
      const [completions, toolboxes, staff] = await Promise.all([
        supabase.from("toolbox_completions").select("user_id, toolbox_id, completed_at"),
        supabase.from("toolboxes").select("id, title, validity_months, is_mandatory, status"),
        supabase.from("profiles").select("user_id, is_approved").not("user_id", "is", null),
      ]);
      if (completions.error) throw completions.error;
      if (toolboxes.error) throw toolboxes.error;
      if (staff.error) throw staff.error;
      const userIds = (staff.data ?? []).filter((p) => p.is_approved !== false).map((p) => p.user_id as string);
      const gaps = toolboxGaps(userIds, toolboxes.data ?? [], completions.data ?? [], new Date()).filter((g) => g.state !== "warning");
      return { gaps: gaps.length, people: new Set(gaps.map((g) => g.userId)).size };
    },
  });

  const sync = useQuery({
    queryKey: ["admin-overview", "sync"],
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).from("sql_sync_saved_queries").select("name, updated_at, query_data");
      if (error) throw error;
      const states = ((data ?? []) as { name: string; updated_at: string; query_data: Record<string, unknown> }[]).map((row) => syncTaskState(row, new Date()));
      const last = states.map((s) => s.lastSync).filter(Boolean).sort().pop() ?? null;
      return { overdue: states.filter((s) => s.overdue), total: states.length, last };
    },
  });

  const pending = countOf(leave, (data) => statusCounts(data.requests).pending);
  const rows: AttentionRow[] = [
    { id: "verlof", label: "Verlofaanvragen te beoordelen", count: pending, detail: "Wachten op goedkeuring of afwijzing", calm: "Alles is beoordeeld", to: "/admin?tab=requests" },
    { id: "aanmeldingen", label: "Nieuwe aanmeldingen", count: countOf(signups, (n) => n), detail: "Wachten op goedkeuring en een rol", calm: "Geen nieuwe aanmeldingen", to: "/admin?tab=employees" },
    { id: "taken", label: "Taken te laat", count: countOf(tasks, (c) => c["te-laat"]), detail: "Openstaand met een datum in het verleden", calm: "Geen taken te laat", to: "/admin?tab=tasks&weergave=te-laat" },
    {
      id: "toolbox",
      label: "Verplichte toolboxen ontbreken of zijn verlopen",
      count: countOf(toolbox, (t) => t.gaps),
      detail: toolbox.data ? `Bij ${toolbox.data.people} ${toolbox.data.people === 1 ? "medewerker" : "medewerkers"}` : "",
      calm: "Iedereen is bij",
      to: "/admin?tab=logbook",
    },
    {
      id: "sync",
      label: "Synchronisatietaken lopen achter",
      count: countOf(sync, (s) => s.overdue.length),
      detail: sync.data?.overdue.map((s) => s.name).slice(0, 3).join(", ") ?? "",
      calm: sync.data?.last
        ? `Laatste synchronisatie ${formatDistanceToNow(new Date(sync.data.last), { locale: nl, addSuffix: true })}`
        : sync.data?.total === 0
          ? "Geen synchronisatietaken ingesteld"
          : "Alles loopt op schema",
      to: "/sync-instellingen",
    },
  ];

  const absentBySite = useMemo(() => {
    const absent = absentOn(today, leave.data?.requests ?? []);
    return SITES.map((site) => ({
      ...site,
      people: absent.filter((r) => (r.profiles?.production_location ?? null) === site.value),
    })).filter((site) => site.value !== null || site.people.length > 0);
  }, [leave.data?.requests, today]);

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="aandacht-kop" className="rounded-lg border border-border bg-card">
        <h2 id="aandacht-kop" className="border-b border-border px-4 py-3 text-base font-semibold">Vraagt aandacht</h2>
        <ul className="divide-y divide-border">
          {rows.map((row) => {
            const needsAction = typeof row.count === "number" && row.count > 0;
            return (
              <li key={row.id}>
                <Link to={row.to} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none">
                  <span
                    className={cn(
                      "flex h-10 min-w-10 shrink-0 items-center justify-center rounded-md px-2 text-lg font-bold tabular-nums",
                      needsAction ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground"
                    )}
                  >
                    {row.count === null ? "…" : row.count === "error" ? <CircleAlert className="h-5 w-5" aria-label="Niet geladen" /> : row.count === 0 ? <CheckCircle2 className="h-5 w-5 text-success" aria-label="0" /> : row.count}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-foreground">{row.label}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {row.count === "error" ? "Kon niet worden geladen — open het onderdeel om het te bekijken" : needsAction ? row.detail : row.count === null ? "Laden…" : row.calm}
                    </span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="afwezig-kop" className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="afwezig-kop" className="text-base font-semibold">Vandaag afwezig</h2>
          <Link to="/admin?tab=calendar" className="text-sm font-medium text-primary hover:underline">Teamkalender</Link>
        </div>
        {leave.isError ? (
          <p role="alert" className="px-4 py-4 text-sm text-muted-foreground">De afwezigheid kon niet worden geladen.</p>
        ) : leave.isLoading ? (
          <p role="status" className="px-4 py-4 text-sm text-muted-foreground">Laden…</p>
        ) : (
          <div className="divide-y divide-border">
            {absentBySite.map((site) => (
              <div key={site.label} className="px-4 py-3">
                <p className="text-sm font-semibold">
                  {site.label} <span className="font-normal text-muted-foreground">· {site.people.length === 0 ? "iedereen aanwezig" : `${site.people.length} afwezig`}</span>
                </p>
                {site.people.length > 0 && (
                  <ul className="mt-1.5 space-y-1">
                    {site.people.map((request) => (
                      <li key={request.id} className="text-sm text-foreground">
                        {request.profiles?.full_name || request.profiles?.email || "Onbekend"}
                        {getDayPartLabel(request.day_part) && <span className="text-muted-foreground"> · {getDayPartLabel(request.day_part)}</span>}
                        {request.status === "pending" && <span className="text-muted-foreground"> · nog te beoordelen</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
