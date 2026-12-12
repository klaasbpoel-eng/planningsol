import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, parseISO } from "date-fns";
import { nl } from "date-fns/locale";
import { Check, Download, Edit, Loader2, MoreHorizontal, Plus, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentPermissions } from "@/hooks/useUserPermissions";
import { ADMIN_LEAVE_KEY, useAdminLeaveData, type AdminLeaveRequest } from "@/hooks/useAdminLeaveData";
import { ADMIN_BADGES_KEY } from "@/components/admin/layout/AdminSidebar";
import { AdminLoadState } from "@/components/admin/layout/AdminLoadState";
import { RequestFormDialog } from "@/components/admin/RequestFormDialog";
import { getDayPartLabel } from "@/lib/calendar-utils";
import { formatDays, overlappingAbsences, remainingBalance, requestDays, statusCounts, type RequestStatusTab } from "@/lib/admin/leave";
import { downloadExcel } from "@/lib/admin/exportExcel";

const TABS: { value: RequestStatusTab; label: string }[] = [
  { value: "pending", label: "Te beoordelen" },
  { value: "approved", label: "Goedgekeurd" },
  { value: "rejected", label: "Afgewezen" },
  { value: "all", label: "Alles" },
];

const STATUS_LABEL: Record<string, string> = { pending: "Te beoordelen", approved: "Goedgekeurd", rejected: "Afgewezen" };
const STATUS_CLASS: Record<string, string> = {
  pending: "border-warning/40 bg-warning/10 text-foreground",
  approved: "border-success/40 bg-success/10 text-foreground",
  rejected: "border-destructive/40 bg-destructive/10 text-destructive",
};
const FALLBACK_TYPE: Record<string, string> = { vacation: "Vakantie", sick: "Ziekteverlof", personal: "Persoonlijk" };

const employeeName = (request: AdminLeaveRequest) => request.profiles?.full_name || request.profiles?.email || "Onbekende medewerker";

function periodText(request: AdminLeaveRequest) {
  const start = parseISO(request.start_date);
  const end = parseISO(request.end_date);
  if (request.start_date === request.end_date) return format(start, "EEE d MMM yyyy", { locale: nl });
  return `${format(start, "EEE d MMM", { locale: nl })} t/m ${format(end, "EEE d MMM yyyy", { locale: nl })}`;
}

export function AdminRequestsPage() {
  const queryClient = useQueryClient();
  const { permissions, loading: permissionsLoading } = useCurrentPermissions();
  const canApprove = !permissionsLoading && permissions.canApproveRequests;
  const { data, isLoading, isError, refetch } = useAdminLeaveData();
  const [params, setParams] = useSearchParams();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moreFilters, setMoreFilters] = useState(() => Boolean(params.get("van") || params.get("tot") || params.get("type")));
  const [formState, setFormState] = useState<{ mode: "create" | "edit"; request: AdminLeaveRequest | null } | null>(null);
  const [toDelete, setToDelete] = useState<AdminLeaveRequest | null>(null);
  const [deleteScope, setDeleteScope] = useState<"single" | "series">("single");
  const [confirmReject, setConfirmReject] = useState(false);

  const status = (TABS.find((t) => t.value === params.get("status"))?.value ?? "pending") as RequestStatusTab;
  const employeeId = params.get("medewerker") ?? "all";
  const typeId = params.get("type") ?? "all";
  const from = params.get("van") ?? "";
  const to = params.get("tot") ?? "";
  const search = params.get("q") ?? "";

  const setParam = (key: string, value: string | null) => {
    setSelected(new Set());
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value === null || value === "" || value === "all") next.delete(key);
        else next.set(key, value);
        return next;
      },
      { replace: true }
    );
  };

  const requests = data?.requests ?? [];
  const typeById = useMemo(() => new Map((data?.leaveTypes ?? []).map((t) => [t.id, t])), [data?.leaveTypes]);
  const typeMeta = (request: AdminLeaveRequest) => {
    const custom = request.type_id ? typeById.get(request.type_id) : undefined;
    return custom ? { label: custom.name, color: custom.color } : { label: FALLBACK_TYPE[request.type] ?? "Overig", color: null };
  };

  // Everything except the status tab, so the tab counters show what each tab holds for the current filters.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((request) => {
      if (employeeId !== "all" && request.profile_id !== employeeId) return false;
      if (typeId !== "all" && request.type_id !== typeId) return false;
      if (from && request.end_date.slice(0, 10) < from) return false;
      if (to && request.start_date.slice(0, 10) > to) return false;
      if (q && !`${employeeName(request)} ${request.profiles?.email ?? ""} ${request.reason ?? ""} ${typeMeta(request).label}`.toLowerCase().includes(q)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, employeeId, typeId, from, to, search, typeById]);

  const counts = statusCounts(filtered);
  const visible = useMemo(() => {
    const rows = status === "all" ? filtered : filtered.filter((r) => r.status === status);
    // Oldest first when reviewing, so the request that waits longest is on top.
    return status === "pending" ? [...rows].sort((a, b) => a.start_date.localeCompare(b.start_date)) : rows;
  }, [filtered, status]);

  const balanceFor = (request: AdminLeaveRequest) => {
    const userId = request.profiles?.user_id;
    if (!userId || !request.type_id) return null;
    const balance = data?.balances.find((b) => b.user_id === userId && b.type_id === request.type_id);
    return balance ? remainingBalance(balance) : null;
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ADMIN_LEAVE_KEY });
    void queryClient.invalidateQueries({ queryKey: ADMIN_BADGES_KEY });
  };

  const setStatus = useMutation({
    mutationFn: async ({ ids, next }: { ids: string[]; next: "approved" | "rejected" }) => {
      // One update per request, exactly like a single approval, so the same rules and rights apply.
      const results = await Promise.all(ids.map((id) => supabase.from("time_off_requests").update({ status: next }).eq("id", id)));
      const failed = results.filter((r) => r.error).length;
      return { done: ids.length - failed, failed, next };
    },
    onSuccess: ({ done, failed, next }) => {
      const word = next === "approved" ? "goedgekeurd" : "afgewezen";
      if (done > 0) toast.success(done === 1 ? `Aanvraag ${word}` : `${done} aanvragen ${word}`);
      if (failed > 0) toast.error(`${failed} ${failed === 1 ? "aanvraag kon" : "aanvragen konden"} niet worden bijgewerkt. Probeer het opnieuw.`);
      setSelected(new Set());
      refresh();
    },
    onError: () => toast.error("Bijwerken is mislukt. Probeer het opnieuw."),
  });

  const remove = useMutation({
    mutationFn: async ({ request, scope }: { request: AdminLeaveRequest; scope: "single" | "series" }) => {
      // series_id is newer than the generated table types.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const table = supabase.from("time_off_requests") as any;
      const { error } = scope === "series" && request.series_id ? await table.delete().eq("series_id", request.series_id) : await table.delete().eq("id", request.id);
      if (error) throw error;
      return scope;
    },
    onSuccess: (scope) => {
      toast.success(scope === "series" ? "Hele reeks verwijderd" : "Aanvraag verwijderd");
      setToDelete(null);
      refresh();
    },
    onError: () => toast.error("Verwijderen is mislukt. Probeer het opnieuw."),
  });

  const selectable = visible.filter((r) => r.status === "pending");
  const allSelected = selectable.length > 0 && selectable.every((r) => selected.has(r.id));
  const toggle = (id: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const exportExcel = async () => {
    if (visible.length === 0) return;
    await downloadExcel(
      `verlofaanvragen-${format(new Date(), "yyyy-MM-dd")}`,
      "Verlofaanvragen",
      visible.map((request) => ({
        Medewerker: employeeName(request),
        Vestiging: request.profiles?.location ?? "",
        Type: typeMeta(request).label,
        Van: request.start_date.slice(0, 10),
        "T/m": request.end_date.slice(0, 10),
        Dagdeel: getDayPartLabel(request.day_part) || "Hele dag",
        Dagen: requestDays(request),
        Status: STATUS_LABEL[request.status] ?? request.status,
        Toelichting: request.reason ?? "",
      }))
    );
  };

  const hasFilters = employeeId !== "all" || typeId !== "all" || Boolean(from || to || search);
  const busy = setStatus.isPending;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Status" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-muted/40 p-1">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              role="tab"
              type="button"
              aria-selected={status === tab.value}
              onClick={() => setParam("status", tab.value === "pending" ? null : tab.value)}
              className={cn(
                "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                status === tab.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {tab.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", tab.value === "pending" && counts.pending > 0 ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground")}>
                {counts[tab.value]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => void exportExcel()} disabled={visible.length === 0} className="gap-2">
            <Download className="h-4 w-4" />
            Excel
          </Button>
          <Button onClick={() => setFormState({ mode: "create", request: null })} className="gap-2">
            <Plus className="h-4 w-4" />
            Aanvraag toevoegen
          </Button>
        </div>
      </div>

      <div className="rounded-lg border border-border bg-card p-3 space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={search} onChange={(e) => setParam("q", e.target.value)} placeholder="Zoek op naam, type of toelichting" aria-label="Zoeken in verlofaanvragen" className="pl-9" />
          </div>
          <Select value={employeeId} onValueChange={(value) => setParam("medewerker", value)}>
            <SelectTrigger className="sm:w-56" aria-label="Medewerker">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle medewerkers</SelectItem>
              {(data?.employees ?? []).map((employee) => (
                <SelectItem key={employee.id} value={employee.id}>
                  {employee.full_name || employee.email || "Naamloos"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="sm" className="gap-2 self-start sm:self-auto" onClick={() => setMoreFilters((v) => !v)} aria-expanded={moreFilters}>
            <SlidersHorizontal className="h-4 w-4" />
            Meer filters
          </Button>
          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="gap-1 self-start text-muted-foreground sm:self-auto"
              onClick={() => {
                setSelected(new Set());
                setParams((prev) => {
                  const next = new URLSearchParams(prev);
                  ["medewerker", "type", "van", "tot", "q"].forEach((key) => next.delete(key));
                  return next;
                }, { replace: true });
              }}
            >
              <X className="h-4 w-4" />
              Filters wissen
            </Button>
          )}
        </div>
        {moreFilters && (
          <div className="grid gap-3 border-t border-border pt-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="verlof-van">Periode van</Label>
              <Input id="verlof-van" type="date" value={from} onChange={(e) => setParam("van", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="verlof-tot">Periode t/m</Label>
              <Input id="verlof-tot" type="date" value={to} min={from || undefined} onChange={(e) => setParam("tot", e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Verloftype</Label>
              <Select value={typeId} onValueChange={(value) => setParam("type", value)}>
                <SelectTrigger aria-label="Verloftype">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Alle types</SelectItem>
                  {(data?.leaveTypes ?? []).map((type) => (
                    <SelectItem key={type.id} value={type.id}>{type.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>

      <AdminLoadState loading={isLoading} error={isError} onRetry={() => void refetch()} what="de verlofaanvragen">
        <div className="rounded-lg border border-border bg-card">
          {canApprove && selectable.length > 0 && (
            <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5">
              <Checkbox
                id="verlof-alles"
                checked={allSelected}
                onCheckedChange={(on) => setSelected(on ? new Set(selectable.map((r) => r.id)) : new Set())}
              />
              <Label htmlFor="verlof-alles" className="cursor-pointer text-sm font-normal">
                {selected.size > 0 ? `${selected.size} geselecteerd` : "Alles selecteren"}
              </Label>
              {selected.size > 0 && (
                <div className="ml-auto flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => setStatus.mutate({ ids: [...selected], next: "approved" })} className="gap-1.5">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    Goedkeuren ({selected.size})
                  </Button>
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setConfirmReject(true)} className="gap-1.5">
                    <X className="h-4 w-4" />
                    Afwijzen ({selected.size})
                  </Button>
                </div>
              )}
            </div>
          )}

          {visible.length === 0 ? (
            <p className="px-4 py-12 text-center text-sm text-muted-foreground">
              {status === "pending" && !hasFilters ? "Er staan geen verlofaanvragen open. Alles is beoordeeld." : "Geen verlofaanvragen gevonden met deze filters."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {visible.map((request) => {
                const meta = typeMeta(request);
                const overlap = overlappingAbsences(request, requests);
                const balance = balanceFor(request);
                const days = requestDays(request);
                const pending = request.status === "pending";
                const names = [...new Set(overlap.map(employeeName))];
                return (
                  <li key={request.id} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-start">
                    {canApprove && pending && (
                      <Checkbox
                        className="mt-1 hidden sm:block"
                        checked={selected.has(request.id)}
                        onCheckedChange={(on) => toggle(request.id, Boolean(on))}
                        aria-label={`Selecteer aanvraag van ${employeeName(request)}`}
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">{employeeName(request)}</span>
                        <Badge variant="outline" className="gap-1.5 font-normal">
                          {meta.color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: meta.color }} />}
                          {meta.label}
                        </Badge>
                        {(status === "all" || !pending) && (
                          <Badge variant="outline" className={cn("font-normal", STATUS_CLASS[request.status])}>
                            {STATUS_LABEL[request.status] ?? request.status}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-foreground">
                        {periodText(request)}
                        <span className="text-muted-foreground"> · {formatDays(days)}</span>
                        {getDayPartLabel(request.day_part) && <span className="text-muted-foreground"> · {getDayPartLabel(request.day_part)}</span>}
                      </p>
                      {request.reason && <p className="text-sm text-muted-foreground">{request.reason}</p>}
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {balance !== null && (
                          <span className={cn(pending && balance < days ? "font-medium text-destructive" : "text-muted-foreground")}>
                            Saldo nu: {formatDays(balance)}
                            {pending && balance < days && " — onvoldoende voor deze aanvraag"}
                          </span>
                        )}
                        {names.length > 0 ? (
                          <span className="text-foreground">
                            Ook afwezig: {names.slice(0, 3).join(", ")}
                            {names.length > 3 && ` en ${names.length - 3} anderen`}
                          </span>
                        ) : (
                          pending && <span className="text-muted-foreground">Geen collega's afwezig in deze periode</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 sm:shrink-0">
                      {canApprove && pending && (
                        <>
                          <Button size="sm" className="h-10 flex-1 gap-1.5 sm:h-9 sm:flex-none" disabled={busy} onClick={() => setStatus.mutate({ ids: [request.id], next: "approved" })}>
                            <Check className="h-4 w-4" />
                            Goedkeuren
                          </Button>
                          <Button size="sm" variant="outline" className="h-10 flex-1 gap-1.5 sm:h-9 sm:flex-none" disabled={busy} onClick={() => setStatus.mutate({ ids: [request.id], next: "rejected" })}>
                            <X className="h-4 w-4" />
                            Afwijzen
                          </Button>
                        </>
                      )}
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-10 w-10 sm:h-9 sm:w-9" aria-label={`Meer acties voor aanvraag van ${employeeName(request)}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setFormState({ mode: "edit", request })}>
                            <Edit className="mr-2 h-4 w-4" />
                            Bewerken
                          </DropdownMenuItem>
                          {canApprove && request.status !== "approved" && !pending && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ ids: [request.id], next: "approved" })}>
                              <Check className="mr-2 h-4 w-4" />
                              Alsnog goedkeuren
                            </DropdownMenuItem>
                          )}
                          {canApprove && request.status !== "rejected" && !pending && (
                            <DropdownMenuItem onClick={() => setStatus.mutate({ ids: [request.id], next: "rejected" })}>
                              <X className="mr-2 h-4 w-4" />
                              Alsnog afwijzen
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={() => {
                              setDeleteScope("single");
                              setToDelete(request);
                            }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Verwijderen
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </AdminLoadState>

      <RequestFormDialog
        request={formState?.request ?? null}
        employees={data?.employees ?? []}
        open={formState !== null}
        onOpenChange={(open) => !open && setFormState(null)}
        onUpdate={refresh}
        mode={formState?.mode ?? "create"}
      />

      <AlertDialog open={confirmReject} onOpenChange={setConfirmReject}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{selected.size === 1 ? "1 aanvraag afwijzen?" : `${selected.size} aanvragen afwijzen?`}</AlertDialogTitle>
            <AlertDialogDescription>De medewerkers zien hun aanvraag daarna als afgewezen. Je kunt dit later per aanvraag terugdraaien.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction onClick={() => setStatus.mutate({ ids: [...selected], next: "rejected" })}>Afwijzen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={toDelete !== null} onOpenChange={(open) => !open && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Verlofaanvraag verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>Dit kan niet ongedaan worden gemaakt.</AlertDialogDescription>
          </AlertDialogHeader>
          {toDelete?.series_id && (
            <RadioGroup value={deleteScope} onValueChange={(v) => setDeleteScope(v as "single" | "series")} className="space-y-2 py-2">
              <div className="flex items-center gap-2">
                <RadioGroupItem value="single" id="del-single" />
                <Label htmlFor="del-single" className="cursor-pointer font-normal">Alleen deze dag</Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem value="series" id="del-series" />
                <Label htmlFor="del-series" className="cursor-pointer font-normal">De hele reeks</Label>
              </div>
            </RadioGroup>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={remove.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (toDelete) remove.mutate({ request: toDelete, scope: deleteScope });
              }}
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
