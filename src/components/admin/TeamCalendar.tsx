import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, getISOWeek, isSameMonth, parseISO, startOfMonth, startOfWeek } from "date-fns";
import { nl } from "date-fns/locale";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAdminLeaveData, type AdminLeaveRequest } from "@/hooks/useAdminLeaveData";
import { AdminLoadState } from "@/components/admin/layout/AdminLoadState";
import { absentOn, dayStaffing } from "@/lib/admin/leave";
import { getDayPartLabel } from "@/lib/calendar-utils";

const WEEK_DAYS = ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"];
const SITE_LABEL: Record<string, string> = { sol_emmen: "Emmen", sol_tilburg: "Tilburg" };
const dayKey = (day: Date) => format(day, "yyyy-MM-dd");
const personName = (request: AdminLeaveRequest) => request.profiles?.full_name || request.profiles?.email || "Onbekend";

/** Team leave per day with staffing; filters and the shown period live in the web address. */
export function TeamCalendar() {
  const { data, isLoading, isError, refetch } = useAdminLeaveData();
  const [params, setParams] = useSearchParams();
  const view = params.get("weergave") === "week" ? "week" : "maand";
  const site = params.get("vestiging") ?? "all";
  const employeeId = params.get("medewerker") ?? "all";
  const today = dayKey(new Date());
  const anchor = parseISO(/^\d{4}-\d{2}-\d{2}$/.test(params.get("datum") ?? "") ? (params.get("datum") as string) : today);

  const setParam = (key: string, value: string | null) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (!value || value === "all") next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true }
    );

  const employees = data?.employees ?? [];
  const team = useMemo(
    () => employees.filter((e) => (site === "all" || e.production_location === site) && (employeeId === "all" || e.id === employeeId)),
    [employees, site, employeeId]
  );
  const teamIds = useMemo(() => team.map((e) => e.id), [team]);
  const requests = useMemo(() => {
    const ids = new Set(teamIds);
    return (data?.requests ?? []).filter((r) => r.profile_id && ids.has(r.profile_id));
  }, [data?.requests, teamIds]);

  const days = useMemo(() => {
    const start = view === "week" ? startOfWeek(anchor, { weekStartsOn: 1 }) : startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 });
    const end = view === "week" ? endOfWeek(anchor, { weekStartsOn: 1 }) : endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, dayKey(anchor)]);

  const step = (direction: 1 | -1) => setParam("datum", dayKey(view === "week" ? addWeeks(anchor, direction) : addMonths(anchor, direction)));
  const title =
    view === "week"
      ? `Week ${getISOWeek(anchor)} · ${format(days[0], "d MMM", { locale: nl })} t/m ${format(days[6], "d MMM yyyy", { locale: nl })}`
      : format(anchor, "MMMM yyyy", { locale: nl });

  const chip = (request: AdminLeaveRequest, full: boolean) => (
    <div
      key={request.id}
      title={`${personName(request)}${request.status === "pending" ? " — nog te beoordelen" : ""}${getDayPartLabel(request.day_part) ? ` — ${getDayPartLabel(request.day_part)}` : ""}`}
      className={cn(
        "truncate rounded px-1.5 py-0.5 text-xs",
        request.status === "pending" ? "border border-dashed border-warning bg-warning/10 text-foreground" : "bg-primary/15 text-foreground"
      )}
    >
      {full ? personName(request) : personName(request).split(" ")[0]}
      {getDayPartLabel(request.day_part) && <span className="text-muted-foreground"> · {getDayPartLabel(request.day_part)}</span>}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setParam("datum", null)}>Vandaag</Button>
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => step(-1)} aria-label={view === "week" ? "Vorige week" : "Vorige maand"}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="outline" size="icon" className="h-9 w-9" onClick={() => step(1)} aria-label={view === "week" ? "Volgende week" : "Volgende maand"}>
            <ChevronRight className="h-4 w-4" />
          </Button>
          <h2 className="ml-1 text-base font-semibold first-letter:uppercase">{title}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Weergave" className="flex rounded-md border border-border p-0.5">
            {(["maand", "week"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setParam("weergave", v === "maand" ? null : v)}
                className={cn("rounded px-3 py-1.5 text-sm capitalize", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}
              >
                {v}
              </button>
            ))}
          </div>
          <Select value={site} onValueChange={(value) => setParam("vestiging", value)}>
            <SelectTrigger className="w-40" aria-label="Vestiging"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle vestigingen</SelectItem>
              <SelectItem value="sol_emmen">Emmen</SelectItem>
              <SelectItem value="sol_tilburg">Tilburg</SelectItem>
            </SelectContent>
          </Select>
          <Select value={employeeId} onValueChange={(value) => setParam("medewerker", value)}>
            <SelectTrigger className="w-52" aria-label="Medewerker"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle medewerkers</SelectItem>
              {employees.map((e) => (
                <SelectItem key={e.id} value={e.id}>{e.full_name || e.email || "Naamloos"}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <AdminLoadState loading={isLoading} error={isError} onRetry={() => void refetch()} what="de teamkalender">
        <p className="text-sm text-muted-foreground">
          Bezetting {site === "all" ? "van alle vestigingen" : `van ${SITE_LABEL[site] ?? site}`}: {team.length} {team.length === 1 ? "medewerker" : "medewerkers"}. Een dag kleurt rood als de helft of meer afwezig is. Gestreept = nog te beoordelen.
        </p>

        {view === "maand" ? (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <div className="grid min-w-[640px] grid-cols-7">
              {WEEK_DAYS.map((d) => (
                <div key={d} className="border-b border-border bg-muted/50 px-2 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{d}</div>
              ))}
              {days.map((day) => {
                const key = dayKey(day);
                const dayRequests = absentOn(key, requests);
                const staffing = dayStaffing(key, requests, teamIds);
                const inMonth = isSameMonth(day, anchor);
                return (
                  <div
                    key={key}
                    className={cn(
                      "min-h-[92px] border-b border-r border-border p-1.5 [&:nth-child(7n)]:border-r-0",
                      !inMonth && "bg-muted/30 text-muted-foreground",
                      staffing.low && inMonth && "bg-destructive/10"
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <span className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded text-xs font-semibold", key === today && "bg-primary px-1 text-primary-foreground")}>
                        {format(day, "d")}
                      </span>
                      {staffing.absent > 0 && employeeId === "all" && (
                        <span className={cn("text-xs tabular-nums", staffing.low ? "font-semibold text-destructive" : "text-muted-foreground")}>
                          {staffing.absent} van {staffing.total}
                        </span>
                      )}
                    </div>
                    <div className="space-y-0.5">
                      {dayRequests.slice(0, 3).map((r) => chip(r, false))}
                      {dayRequests.length > 3 && <p className="px-1 text-xs text-muted-foreground">+{dayRequests.length - 3} meer</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
            {days.map((day) => {
              const key = dayKey(day);
              const dayRequests = absentOn(key, requests);
              const staffing = dayStaffing(key, requests, teamIds);
              return (
                <div key={key} className={cn("rounded-lg border border-border bg-card p-3", staffing.low && "border-destructive/50 bg-destructive/5")}>
                  <p className={cn("text-sm font-semibold first-letter:uppercase", key === today && "text-primary")}>{format(day, "EEEE d MMM", { locale: nl })}</p>
                  <p className={cn("mb-2 flex items-center gap-1 text-xs", staffing.low ? "font-semibold text-destructive" : "text-muted-foreground")}>
                    {staffing.low && <AlertTriangle className="h-3.5 w-3.5" />}
                    {staffing.absent} van {staffing.total} afwezig
                  </p>
                  <div className="space-y-1">
                    {dayRequests.length === 0 ? <p className="text-xs text-muted-foreground">Iedereen aanwezig</p> : dayRequests.map((r) => chip(r, true))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </AdminLoadState>
    </div>
  );
}

