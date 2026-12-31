import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getISOWeek } from "date-fns";
import { nl } from "date-fns/locale";
import { toast } from "sonner";
import {
  AlertTriangle, CalendarDays, CheckCheck, ChevronLeft, ChevronRight, ChevronsDownUp, ChevronsUpDown, Keyboard,
  Maximize2, Minimize2, Plus, Printer, RefreshCw, Search, SlidersHorizontal, X as XIcon,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { getPrimarySupabaseClient } from "@/lib/api";
import { cn } from "@/lib/utils";
const DryIceOrderDialog = lazy(() =>
  import("@/components/calendar/DryIceOrderDialog").then((m) => ({ default: m.DryIceOrderDialog }))
);
const AmbulanceTripDialog = lazy(() =>
  import("@/components/calendar/AmbulanceTripDialog").then((m) => ({ default: m.AmbulanceTripDialog }))
);
const CalendarItemDialog = lazy(() =>
  import("@/components/calendar/CalendarItemDialog").then((m) => ({ default: m.CalendarItemDialog }))
);
const CreateAmbulanceTripDialog = lazy(() =>
  import("@/components/calendar/CreateAmbulanceTripDialog").then((m) => ({ default: m.CreateAmbulanceTripDialog }))
);
const CreateDryIceOrderCalendarDialog = lazy(() =>
  import("@/components/calendar/CreateDryIceOrderCalendarDialog").then((m) => ({ default: m.CreateDryIceOrderCalendarDialog }))
);
const CreateTaskDialog = lazy(() =>
  import("@/components/calendar/CreateTaskDialog").then((m) => ({ default: m.CreateTaskDialog }))
);
const CreateLeaveRequestDialog = lazy(() =>
  import("@/components/calendar/CreateLeaveRequestDialog").then((m) => ({ default: m.CreateLeaveRequestDialog }))
);
const KeyboardShortcutsDialog = lazy(() =>
  import("@/components/dashboard/KeyboardShortcutsDialog").then((m) => ({ default: m.KeyboardShortcutsDialog }))
);
import { useUserPermissions, type ProductionLocation, type RolePermissions } from "@/hooks/useUserPermissions";
import { getCachedUserProfileMeta } from "@/lib/userProfileCache";
import { useDebounce } from "@/hooks/use-debounce";
import { useIsMobile } from "@/hooks/use-mobile";
import { DAILY_QUERY_KEY, useDailyBacklog, useDailyOverviewData, useDailyRealtime } from "@/hooks/useDailyOverviewData";
import {
  BACKLOG_DAYS, DATE_FIELD, EMPTY_DAILY_DATA, applyStatus, backlogItems, dryIceKg, filterDailyData, hasAnything, localDay,
  locationFromCode, nextWorkDay, parseDay, progressOf, readDailyView, shiftDay, sliceDay, sliceRange, statusFilterCounts,
  weekDays, weekStart, workDates, workItems, writeDailyView,
  type BacklogItem, type BacklogTable, type DailyData, type DailyKind, type DailyLocation, type DailyStatusFilter, type DailyView, type TaskItem,
} from "@/lib/dailyOverview";
import { DayBlock, KIND_META, dayLabel, type DailyHandlers } from "./daily/DailyCards";
import { DailyWeekGrid } from "./daily/DailyWeekGrid";
import { DailyPrintDialog, type PrintOverviewConfig } from "./daily/DailyPrintDialog";
import { DailyBacklog } from "./daily/DailyBacklog";
import { DailyFillPlanning } from "./daily/DailyFillPlanning";
import { useLiveFillPlanData } from "@/hooks/useLiveFillPlanData";
import { useItalyProductsSetting } from "@/hooks/useItalyProductsSetting";
import { useInterchangeableSetting } from "@/hooks/useInterchangeableSetting";
import { useLeadTimeSetting } from "@/hooks/useLeadTimeSetting";
import { useMinStockSetting } from "@/hooks/useMinStockSetting";
import { computeDailyFillPlan, dailyFillWorkDates } from "@/lib/dailyFillPlan";
import { resolveEffectiveMinStockMap } from "@/lib/fillPlanMinStock";

const COLLAPSED_KEY = "vandaag-ingeklapt";
const LAST_VISIT_KEY = "vandaag-laatste-bezoek";
const DAY_MS = 24 * 60 * 60 * 1000;
const STATUS_FILTERS: { value: DailyStatusFilter; label: string }[] = [
  { value: "alles", label: "Alles" }, { value: "open", label: "Open" }, { value: "afgerond", label: "Afgerond" },
];
const LOCATIONS: DailyLocation[] = ["Alle", "Emmen", "Tilburg"];
const SECTION_KINDS: DailyKind[] = ["ambulance", "droogijs", "taken"];
const TABLE_SLICE: Record<string, keyof DailyData> = {
  tasks: "tasks", dry_ice_orders: "dryIce", ambulance_trips: "ambulance", time_off_requests: "timeOff",
};

function readStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export interface DailyOverviewProps {
  userId?: string;
  isAdmin?: boolean;
  permissions?: RolePermissions;
  productionLocation?: ProductionLocation;
}

export function DailyOverview(props: DailyOverviewProps = {}) {
  const [params, setParams] = useSearchParams();
  const view = useMemo(() => readDailyView(params), [params]);
  const setView = useCallback((patch: Partial<DailyView>, replace = false) => {
    setParams((current) => writeDailyView(current, patch), { replace });
  }, [setParams]);

  const queryClient = useQueryClient();
  const isMobile = useIsMobile();

  // Wie is ingelogd en wat mag die persoon (gebruik props van ProtectedRoute waar beschikbaar om extra queries te vermijden)
  const [sessionUserId, setSessionUserId] = useState<string | undefined>(props.userId);
  useEffect(() => {
    if (props.userId) {
      setSessionUserId(props.userId);
      return;
    }
    supabase.auth.getSession().then(({ data }) => setSessionUserId(data.session?.user?.id));
  }, [props.userId]);
  const userId = props.userId ?? sessionUserId;
  const fallbackPermissions = useUserPermissions(props.permissions ? undefined : userId);
  const isAdmin = props.isAdmin ?? fallbackPermissions.isAdmin;
  const permissions = props.permissions ?? fallbackPermissions.permissions;
  const productionLocation =
    props.productionLocation !== undefined ? props.productionLocation : fallbackPermissions.productionLocation;
  const canAdd = isAdmin || permissions.canCreateOrders;
  const canAddLeave = isAdmin || permissions.canManageOwnTimeOff;
  const canMove = isAdmin || permissions.canEditOrders;
  const canApproveLeave = isAdmin || permissions.canApproveRequests;

  // Vensters (boven mensen-query gedeclareerd zodat medewerkers alleen opgehaald worden als een modal of "Alleen mijn taken" ze nodig heeft)
  const [dryIceOrder, setDryIceOrder] = useState<any>(null);
  const [ambulanceTrip, setAmbulanceTrip] = useState<any>(null);
  const [taskItem, setTaskItem] = useState<any>(null);
  const [createKind, setCreateKind] = useState<DailyKind | null>(null);

  const cachedOwnProfileId = getCachedUserProfileMeta(userId)?.id ?? undefined;
  const needsPeopleData = Boolean(
    taskItem || createKind === "taken" || createKind === "afwezig" || (view.mine && !cachedOwnProfileId)
  );

  const { data: people } = useQuery({
    queryKey: ["vandaag-medewerkers", userId, isAdmin],
    enabled: !!userId && needsPeopleData,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const db = getPrimarySupabaseClient();
      const [profilesRes, ownRes, typesRes] = await Promise.all([
        db.from(isAdmin ? "profiles" : "profiles_limited").select("id, full_name, user_id").order("full_name"),
        cachedOwnProfileId
          ? Promise.resolve({ data: { id: cachedOwnProfileId } })
          : db.from("profiles").select("id").eq("user_id", userId).maybeSingle(),
        db.from("time_off_types").select("id, name, color, is_active").eq("is_active", true).order("name"),
      ]);
      return {
        profiles: (profilesRes.data ?? []) as any[],
        ownProfileId: ((ownRes.data as any)?.id as string | undefined) ?? cachedOwnProfileId,
        timeOffTypes: (typesRes.data ?? []) as any[],
      };
    },
  });
  const profiles = people?.profiles ?? [];
  const ownProfileId = people?.ownProfileId ?? cachedOwnProfileId ?? profiles.find((p) => p.user_id === userId)?.id;

  // Tijd: elke minuut bijwerken zodat "na 17:00 uur" en de datumwissel vanzelf kloppen
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const interval = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(interval);
  }, []);
  const today = localDay(now);

  // Zoeken: typen is direct zichtbaar, het adres volgt kort daarna
  const [search, setSearch] = useState(view.q);
  const debouncedSearch = useDebounce(search, 300);
  useEffect(() => {
    if (debouncedSearch !== view.q) setView({ q: debouncedSearch }, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);
  useEffect(() => {
    setSearch((current) => (current === debouncedSearch ? view.q : current));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.q]);

  const location: DailyLocation = view.location ?? locationFromCode(productionLocation);
  const selectedDay = view.day ?? today;
  const isWeek = view.mode === "week";
  const canViewFill = !!permissions.canViewKPIDashboard;
  const fillQuery = useLiveFillPlanData(canViewFill);
  const { config: italyConfig } = useItalyProductsSetting();
  const { minStockConfig } = useMinStockSetting();
  const { leadTimeConfig } = useLeadTimeSetting();
  const { interchangeableConfig } = useInterchangeableSetting();
  const effectiveMinStockMap = useMemo(
    () =>
      resolveEffectiveMinStockMap(
        fillQuery.data?.fillPlanInputs ?? [],
        minStockConfig,
        { leadTimeConfig, italyConfig },
      ),
    [fillQuery.data?.fillPlanInputs, minStockConfig, leadTimeConfig, italyConfig],
  );
  const fillPlan = useMemo(
    () =>
      computeDailyFillPlan(
        fillQuery.data?.fillPlanInputs ?? [],
        parseDay(today),
        effectiveMinStockMap,
        leadTimeConfig,
        interchangeableConfig,
      ),
    [fillQuery.data, today, effectiveMinStockMap, leadTimeConfig, interchangeableConfig],
  );
  const fillDates = useMemo(() => canViewFill ? dailyFillWorkDates(fillPlan, location) : [], [canViewFill, fillPlan, location]);

  // Gegevens
  const rangeFrom = isWeek ? weekStart(selectedDay) : selectedDay;
  const rangeTo = isWeek ? shiftDay(rangeFrom, 6) : shiftDay(selectedDay, 7);
  const query = useDailyOverviewData(rangeFrom, rangeTo);
  const backlogQuery = useDailyBacklog(shiftDay(today, -BACKLOG_DAYS), today);
  const [realtimeFlash, setRealtimeFlash] = useState(false);
  useDailyRealtime(() => {
    setRealtimeFlash(true);
    setTimeout(() => setRealtimeFlash(false), 2000);
  });
  const data = query.data ?? EMPTY_DAILY_DATA;
  const refresh = useCallback(() => queryClient.invalidateQueries({ queryKey: [DAILY_QUERY_KEY] }), [queryClient]);

  // Filters
  const baseFilters = { q: "", status: "alles" as const, kind: null, location, mine: view.mine, profileId: ownProfileId };
  const base = useMemo(() => filterDailyData(data, baseFilters), [data, location, view.mine, ownProfileId]); // eslint-disable-line react-hooks/exhaustive-deps
  const searched = useMemo(() => filterDailyData(data, { ...baseFilters, q: debouncedSearch }), [data, location, view.mine, ownProfileId, debouncedSearch]); // eslint-disable-line react-hooks/exhaustive-deps
  const filtered = useMemo(() => filterDailyData(data, { ...baseFilters, q: debouncedSearch, kind: view.kind }), [data, location, view.mine, ownProfileId, debouncedSearch, view.kind]); // eslint-disable-line react-hooks/exhaustive-deps

  // Welke dag(en) staan er werkelijk in beeld
  const selectedHasItems = hasAnything(sliceDay(base, selectedDay)) || fillDates.includes(selectedDay);
  const upcoming = isWeek ? null : nextWorkDay(selectedDay, [...workDates(base), ...fillDates]);
  const jumped = !isWeek && view.day === null && !selectedHasItems && !!upcoming && !query.isLoading && (!canViewFill || !fillQuery.isLoading);
  const shownDay = jumped ? upcoming! : selectedDay;
  const shownFrom = isWeek ? rangeFrom : shownDay;
  const shownTo = isWeek ? rangeTo : shownDay;
  const days = isWeek ? weekDays(selectedDay, [...workDates(base), ...base.timeOff.flatMap((t) => [t.start_date.slice(0, 10), t.end_date.slice(0, 10)])]) : [shownDay];

  const kpi = useMemo(() => sliceRange(searched, shownFrom, shownTo), [searched, shownFrom, shownTo]);
  const inRange = useMemo(() => sliceRange(filtered, shownFrom, shownTo), [filtered, shownFrom, shownTo]);
  const shown = useMemo(() => applyStatus(inRange, view.status), [inRange, view.status]);
  const counts = statusFilterCounts(workItems(inRange));
  const progress = progressOf(workItems(kpi));
  const isFiltering = debouncedSearch !== "" || view.status !== "alles" || view.kind !== null || view.mine;

  const backlog = useMemo(
    () => backlogItems(filterDailyData(backlogQuery.data ?? EMPTY_DAILY_DATA, baseFilters), now),
    [backlogQuery.data, location, view.mine, ownProfileId, now], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [backlogOpen, setBacklogOpen] = useState(true);

  // Nieuw sinds het vorige bezoek
  const [newSince, setNewSince] = useState(() => readStored<number>(LAST_VISIT_KEY, Date.now() - DAY_MS));
  const [seen, setSeen] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    const remember = () => localStorage.setItem(LAST_VISIT_KEY, JSON.stringify(Date.now()));
    remember();
    document.addEventListener("visibilitychange", remember);
    return () => {
      document.removeEventListener("visibilitychange", remember);
      remember();
    };
  }, []);
  const markSeen = useCallback((id: string) => setSeen((prev) => (prev.has(id) ? prev : new Set(prev).add(id))), []);

  // In- en uitklappen
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(() => readStored(COLLAPSED_KEY, {}));
  const storeCollapsed = (next: Record<string, boolean>) => {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next));
    return next;
  };
  const toggleSection = useCallback((kind: DailyKind) => setCollapsed((prev) => storeCollapsed({ ...prev, [kind]: !prev[kind] })), []);
  const allCollapsed = SECTION_KINDS.every((k) => collapsed[k]);
  const toggleAll = () => setCollapsed(storeCollapsed(Object.fromEntries(SECTION_KINDS.map((k) => [k, !allCollapsed]))));

  // Navigatie
  const step = isWeek ? 7 : 1;
  const go = useCallback((direction: -1 | 1) => setView({ day: shiftDay(isWeek ? selectedDay : shownDay, direction * step) }), [isWeek, selectedDay, shownDay, step, setView]);
  const goToday = useCallback(() => setView({ day: null }), [setView]);
  const [dateOpen, setDateOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const tag = (active?.tagName || "").toLowerCase();
      if (["input", "textarea", "select"].includes(tag) || active?.isContentEditable) return;
      if (document.querySelector("[role='dialog'], [role='menu']")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (e.key === "ArrowLeft") goRef.current(-1);
      else if (e.key === "ArrowRight") goRef.current(1);
      else if (key === "t") setView({ day: null });
      else if (key === "d") setView({ mode: "dag" });
      else if (key === "w") setView({ mode: "week" });
      else if (key === "f") setIsFullscreen((f) => !f);
      else if (e.key === "Escape") setIsFullscreen(false);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setView]);

  const touchStartX = useRef<number | null>(null);
  const onTouchStart = (e: React.TouchEvent) => { touchStartX.current = e.touches[0].clientX; };
  const onTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const diff = e.changedTouches[0].clientX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(diff) >= 60) go(diff > 0 ? -1 : 1);
  };

  // Afdrukken & PDF-export: kies flexibel bereik, onderdelen en detailniveau in één dialoog
  const [printDialogOpen, setPrintDialogOpen] = useState(false);
  const [printConfig, setPrintConfig] = useState<PrintOverviewConfig | null>(null);
  const [pdfConfig, setPdfConfig] = useState<PrintOverviewConfig | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const modeBeforePrint = useRef<DailyView["mode"]>("dag");
  const requestPrint = (config: PrintOverviewConfig) => {
    modeBeforePrint.current = view.mode;
    if (view.mode !== config.scope) setView({ mode: config.scope }, true);
    setPrintConfig(config);
  };
  const requestPdf = (config: PrintOverviewConfig) => {
    modeBeforePrint.current = view.mode;
    if (view.mode !== config.scope) setView({ mode: config.scope }, true);
    setPdfConfig(config);
  };
  useEffect(() => {
    if (!printConfig || query.isFetching || (canViewFill && fillQuery.isFetching) || view.mode !== printConfig.scope) return;
    const timer = setTimeout(() => {
      window.print();
      if (modeBeforePrint.current !== printConfig.scope) setView({ mode: modeBeforePrint.current }, true);
      setPrintConfig(null);
    }, 250);
    return () => clearTimeout(timer);
  }, [printConfig, query.isFetching, canViewFill, fillQuery.isFetching, view.mode, setView]);
  useEffect(() => {
    if (!pdfConfig || query.isFetching || (canViewFill && fillQuery.isFetching) || view.mode !== pdfConfig.scope) return;
    let cancelled = false;
    setExportingPdf(true);
    (async () => {
      try {
        const { exportDailyOverviewPdf } = await import("@/lib/pdf/dailyOverviewPdf");
        const filterNotes = [
          debouncedSearch ? `Zoekterm: "${debouncedSearch}"` : "",
          view.status !== "alles" ? `Status: ${view.status}` : "",
          view.mine ? "Alleen mijn taken" : "",
        ].filter(Boolean);
        const filename = await exportDailyOverviewPdf({
          config: pdfConfig,
          days,
          today,
          selectedDay: shownDay,
          location,
          data: shown,
          backlog,
          canViewFill,
          fillPlan,
          activeFilterNote: filterNotes.join(" · "),
          generatedAt: now,
        });
        if (!cancelled) toast.success(`PDF gedownload: ${filename}`);
      } catch (e: any) {
        if (!cancelled) toast.error(`PDF maken mislukt: ${e?.message ?? "onbekende fout"}`);
      } finally {
        if (!cancelled) {
          if (modeBeforePrint.current !== pdfConfig.scope) setView({ mode: modeBeforePrint.current }, true);
          setPdfConfig(null);
          setExportingPdf(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfConfig, query.isFetching, canViewFill, fillQuery.isFetching, view.mode, view.status, view.mine, debouncedSearch, days, today, shownDay, location, shown, backlog, fillPlan, now, setView]);

  // Vensters (state hierboven gedeclareerd)
  const [createDay, setCreateDay] = useState(today);
  // Vaste datum per gekozen dag, zodat een open invulvenster niet elke minuut wordt teruggezet.
  const createDate = useMemo(() => parseDay(createDay), [createDay]);

  const openItem = useCallback(async (table: BacklogTable, id: string) => {
    markSeen(id);
    const db = getPrimarySupabaseClient();
    if (table === "tasks") {
      const task: TaskItem | undefined = [...data.tasks, ...(backlogQuery.data?.tasks ?? [])].find((t) => t.id === id);
      if (!task) return;
      setTaskItem({
        type: "task" as const,
        data: {
          ...task,
          created_at: task.created_at ?? new Date().toISOString(),
          created_by: "",
          updated_at: task.updated_at ?? new Date().toISOString(),
          priority: task.priority || "medium",
          task_type: task.task_types ? { id: task.type_id || "", name: task.task_types.name, color: task.task_types.color, is_active: true, sort_order: 0, created_at: "", updated_at: "", description: null, parent_id: null } : null,
          profile: task.assignee_name ? ({ full_name: task.assignee_name } as any) : null,
        },
      });
      return;
    }
    if (table === "dry_ice_orders") {
      const { data: order, error } = await db.from("dry_ice_orders")
        .select("*, product_type_info:product_type_id(id, name, description, is_active, sort_order, created_at, updated_at), packaging_info:packaging_id(id, name, capacity_kg, description, is_active, sort_order, created_at, updated_at)")
        .eq("id", id).single();
      if (error || !order) toast.error("Order openen mislukt");
      else setDryIceOrder(order);
      return;
    }
    const { data: trip, error } = await db.from("ambulance_trips").select("*, ambulance_trip_customers(*)").eq("id", id).single();
    if (error || !trip) toast.error("Rit openen mislukt");
    else setAmbulanceTrip({ ...trip, customers: (trip as any).ambulance_trip_customers || [] });
  }, [data.tasks, backlogQuery.data, markSeen]);

  const patchCache = useCallback((table: string, id: string, patch: Record<string, unknown>) => {
    const slice = TABLE_SLICE[table];
    queryClient.setQueriesData<DailyData>({ queryKey: [DAILY_QUERY_KEY] }, (old) =>
      old ? { ...old, [slice]: (old[slice] as any[]).map((item) => (item.id === id ? { ...item, ...patch } : item)) } : old);
  }, [queryClient]);

  const changeStatus = useCallback(async (table: BacklogTable | "time_off_requests", id: string, next: string, previous: string) => {
    if (next === previous) return;
    markSeen(id);
    patchCache(table, id, { status: next });
    const { error } = await getPrimarySupabaseClient().from(table).update({ status: next }).eq("id", id);
    if (error) {
      patchCache(table, id, { status: previous });
      toast.error("Status wijzigen mislukt");
      return;
    }
    refresh();
    toast.success("Status bijgewerkt", { action: { label: "Ongedaan maken", onClick: () => changeStatus(table, id, previous, next) } });
  }, [markSeen, patchCache, refresh]);

  const [busyId, setBusyId] = useState<string | null>(null);
  const moveItem = useCallback(async (item: Pick<BacklogItem, "id" | "table" | "title">, toDay: string, fromDay: string | null) => {
    setBusyId(item.id);
    markSeen(item.id);
    const { error } = await getPrimarySupabaseClient().from(item.table).update({ [DATE_FIELD[item.table]]: toDay }).eq("id", item.id);
    setBusyId(null);
    if (error) {
      toast.error("Verplaatsen mislukt");
      return;
    }
    await refresh();
    toast.success(`${item.title} staat nu op ${toDay === today ? "vandaag" : dayLabel(toDay, "EEEE d MMMM")}`, fromDay
      ? { action: { label: "Ongedaan maken", onClick: () => moveItem(item, fromDay, null) } }
      : undefined);
  }, [markSeen, refresh, today]);

  const handlers: DailyHandlers = {
    now, newSince, seen, collapsed, toggleSection, canAdd, canAddLeave, canApproveLeave,
    onAdd: (kind, day) => { setCreateDay(day); setCreateKind(kind); },
    onOpen: openItem,
    onStatus: changeStatus,
  };

  // Teksten
  const weekFrom = weekStart(selectedDay);
  const weekTo = shiftDay(weekFrom, 6);
  const weekSummaryLabel = `${dayLabel(weekFrom, "d MMM")} – ${dayLabel(weekTo, "d MMM yyyy")} · Wk ${getISOWeek(parseDay(weekFrom))}`;
  const daySummaryLabel = capitalize(dayLabel(shownDay, "EEEE d MMMM yyyy"));
  const headerLabel = isWeek
    ? weekSummaryLabel
    : `${shownDay === today ? `Vandaag, ${dayLabel(shownDay, "d MMMM yyyy")}` : daySummaryLabel} · Wk ${getISOWeek(parseDay(shownDay))}`;
  const progressLabel = isWeek ? "Voortgang deze week" : shownDay === today ? "Voortgang vandaag" : `Voortgang ${dayLabel(shownDay, "EEEE d MMMM")}`;
  const atToday = isWeek ? weekStart(selectedDay) === weekStart(today) : view.day === null || view.day === today;
  const nothingShown = !hasAnything(shown);
  const showGrid = isWeek && (!isMobile || printConfig?.scope === "week");
  const hasNew = [...shown.ambulance, ...shown.dryIce, ...shown.tasks].some((item) => !seen.has(item.id) && Date.parse(item.updated_at ?? item.created_at ?? "") > newSince);

  const tiles: { key: DailyKind | "open"; label: string; value: string; active: boolean; onClick: () => void }[] = [
    { key: "ambulance", label: "Ambulanceritten", value: String(kpi.ambulance.length) },
    { key: "droogijs", label: "Droogijs", value: `${dryIceKg(kpi.dryIce).toLocaleString("nl-NL")} kg` },
    { key: "taken", label: "Taken", value: String(kpi.tasks.length) },
    { key: "afwezig", label: "Afwezig", value: String(kpi.timeOff.length) },
  ].map((tile) => ({
    ...tile,
    key: tile.key as DailyKind,
    active: view.kind === tile.key,
    onClick: () => setView({ kind: view.kind === tile.key ? null : (tile.key as DailyKind) }),
  }));
  tiles.push({ key: "open", label: "Nog open", value: String(progress.open), active: view.status === "open", onClick: () => setView({ status: view.status === "open" ? "alles" : "open" }) });

  const clearFilters = () => {
    setSearch("");
    setView({ q: "", status: "alles", kind: null, mine: false });
  };

  const viewToggle = (
    <div className="flex rounded-md border bg-muted p-0.5 print:hidden" role="group" aria-label="Weergave">
      {(["dag", "week"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          aria-pressed={view.mode === mode}
          onClick={() => setView({ mode })}
          className={cn("rounded px-3 py-1.5 text-sm font-medium transition-colors", view.mode === mode ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
        >
          {mode === "dag" ? "Dag" : "Week"}
        </button>
      ))}
    </div>
  );

  return (
    <div className={cn(isFullscreen && "fixed inset-0 z-50 overflow-auto bg-background p-4", "pb-20 md:pb-0")}>
      <Card className="mb-6 print-daily-overview">
        <div className="hidden print-header">
          <div>
            <div className="print-header-title">{isWeek ? "Weekoverzicht" : "Dagoverzicht"}</div>
            <div className="text-sm">{headerLabel}{location !== "Alle" ? ` · ${location}` : ""}</div>
          </div>
          <div className="print-header-meta">Afgedrukt: {new Intl.DateTimeFormat("nl-NL", { dateStyle: "long", timeStyle: "short" }).format(now)}</div>
        </div>

        <CardHeader className="pb-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1">
              <Button variant="ghost" size="icon" className="h-11 w-11 md:h-9 md:w-9 shrink-0" onClick={() => go(-1)} aria-label={isWeek ? "Vorige week" : "Vorige dag"}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <h2 className="truncate px-1 text-base font-semibold md:text-lg" aria-live="polite">{headerLabel}</h2>
              <Button variant="ghost" size="icon" className="h-11 w-11 md:h-9 md:w-9 shrink-0" onClick={() => go(1)} aria-label={isWeek ? "Volgende week" : "Volgende dag"}>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Popover open={dateOpen} onOpenChange={setDateOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="ml-1 h-11 md:h-9 shrink-0 gap-1.5">
                    <CalendarDays className="h-4 w-4" /> <span className="hidden sm:inline">Kies datum</span><span className="sr-only sm:hidden">Kies datum</span>
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    locale={nl}
                    weekStartsOn={1}
                    selected={parseDay(isWeek ? selectedDay : shownDay)}
                    defaultMonth={parseDay(isWeek ? selectedDay : shownDay)}
                    onSelect={(date) => { if (date) { setView({ day: localDay(date) }); setDateOpen(false); } }}
                    className="pointer-events-auto p-3"
                  />
                </PopoverContent>
              </Popover>
              {!atToday && <Button variant="outline" size="sm" className="h-11 md:h-9 shrink-0" onClick={goToday}>Vandaag</Button>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {realtimeFlash && <span className="inline-flex items-center gap-1 text-xs text-primary"><RefreshCw className="h-3 w-3" /> Bijgewerkt</span>}
              <Button variant="outline" size="sm" className="h-9 gap-1.5" onClick={() => setPrintDialogOpen(true)}>
                <Printer className="h-4 w-4" /> Afdrukken
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 gap-1.5"><SlidersHorizontal className="h-4 w-4" /> Weergave</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={toggleAll}>
                    {allCollapsed ? <ChevronsUpDown className="mr-2 h-4 w-4" /> : <ChevronsDownUp className="mr-2 h-4 w-4" />}
                    {allCollapsed ? "Alles uitklappen" : "Alles inklappen"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setIsFullscreen((f) => !f)}>
                    {isFullscreen ? <Minimize2 className="mr-2 h-4 w-4" /> : <Maximize2 className="mr-2 h-4 w-4" />}
                    {isFullscreen ? "Volledig scherm sluiten" : "Volledig scherm"}
                  </DropdownMenuItem>
                  {hasNew && (
                    <DropdownMenuItem onClick={() => setNewSince(Date.now())}>
                      <CheckCheck className="mr-2 h-4 w-4" /> Alles als gezien markeren
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="hidden md:flex" onClick={() => setShortcutsOpen(true)}>
                    <Keyboard className="mr-2 h-4 w-4" /> Sneltoetsen
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              {viewToggle}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          {query.isError && !query.data ? (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                <span>De gegevens konden niet worden opgehaald.</span>
                <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>Opnieuw proberen</Button>
              </AlertDescription>
            </Alert>
          ) : query.isLoading ? (
            <div className="space-y-3" aria-busy="true" aria-label="Gegevens laden">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : (
            <>
              {query.isError && (
                <Alert variant="destructive" className="print:hidden">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                    <span>Verversen is mislukt. Wat hieronder staat is mogelijk niet actueel.</span>
                    <Button size="sm" variant="outline" onClick={() => query.refetch()} disabled={query.isFetching}>Opnieuw proberen</Button>
                  </AlertDescription>
                </Alert>
              )}
              {jumped && (
                <p className="rounded-md border bg-muted/40 px-3 py-2 text-sm print:hidden">
                  Vandaag niets gepland — eerstvolgende werkdag: <strong>{dayLabel(shownDay)}</strong>.
                </p>
              )}

              {(!printConfig || printConfig.showBacklog) && (
                <DailyBacklog
                  items={backlog}
                  today={today}
                  open={backlogOpen}
                  onToggle={() => setBacklogOpen((v) => !v)}
                  canMove={canMove}
                  busyId={busyId}
                  onOpen={openItem}
                  onComplete={(item) => changeStatus(item.table, item.id, "completed", item.status)}
                  onMove={(item) => moveItem(item, today, item.day)}
                />
              )}
              {backlogQuery.isError && (
                <p className="text-sm text-destructive print:hidden">Werk van eerdere dagen kon niet worden opgehaald.</p>
              )}

              <div className="grid grid-cols-2 gap-2.5 print:hidden sm:grid-cols-3 lg:grid-cols-5" role="group" aria-label="Kerncijfers">
                {tiles.map((tile) => {
                  const meta = tile.key === "open" ? null : KIND_META[tile.key];
                  const Icon = meta?.icon;
                  return (
                    <button
                      key={tile.key}
                      type="button"
                      aria-pressed={tile.active}
                      onClick={tile.onClick}
                      title={tile.active ? "Filter opheffen" : `Alleen ${tile.label.toLowerCase()} tonen`}
                      className={cn(
                        "rounded-md border border-border/90 border-t-2 border-t-[#1c4a81]/30 dark:border-t-sol-sky/40 bg-card p-3 text-left shadow-[0_1px_2px_rgba(15,35,66,0.04)] transition-all duration-150 hover:border-primary/45 hover:border-t-[#1c4a81] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        tile.active && "border-primary border-t-[#f2ca48] bg-primary/[0.06] ring-1 ring-primary/20 dark:bg-primary/15",
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.03em] text-[#1c4a81]/85 dark:text-sol-sky">
                        {Icon && <Icon className={cn("h-3.5 w-3.5", meta!.text)} />}{tile.label}
                      </span>
                      <span className="mt-1.5 block text-xl font-bold font-display leading-tight tabular-nums text-foreground sm:text-2xl">{tile.value}</span>
                    </button>
                  );
                })}
              </div>

              {progress.total > 0 && (
                <div className="space-y-1.5 print:hidden">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="font-medium first-letter:uppercase">{progressLabel}</span>
                    <span className="tabular-nums text-muted-foreground"><strong className="text-foreground">{progress.completed}</strong> van {progress.total} afgerond ({progress.percentage}%)</span>
                  </div>
                  <Progress
                    value={progress.percentage}
                    aria-label={progressLabel}
                    className={cn("h-2 bg-muted", progress.percentage >= 100 ? "[&>div]:bg-success" : "[&>div]:bg-primary")}
                  />
                </div>
              )}

              <div className="flex flex-col gap-3 print:hidden lg:flex-row lg:flex-wrap lg:items-end">
                <div className="relative min-w-0 lg:w-72">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input aria-label="Zoek op klant of taak" placeholder="Zoek op klant of taak…" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10 pl-9 pr-9" />
                  {search && (
                    <button type="button" onClick={() => setSearch("")} aria-label="Zoekopdracht wissen" className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-muted-foreground hover:text-foreground">
                      <XIcon className="h-4 w-4" />
                    </button>
                  )}
                </div>
                <div className="flex rounded-md border bg-muted p-0.5" role="group" aria-label="Status">
                  {STATUS_FILTERS.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={view.status === value}
                      onClick={() => setView({ status: value })}
                      className={cn("flex-1 whitespace-nowrap rounded px-3 py-1.5 text-sm font-medium transition-colors", view.status === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
                    >
                      {label} <span className="tabular-nums">({counts[value]})</span>
                    </button>
                  ))}
                </div>
                <div className="flex rounded-md border bg-muted p-0.5" role="group" aria-label="Vestiging">
                  {LOCATIONS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={location === value}
                      onClick={() => setView({ location: value })}
                      className={cn("flex-1 whitespace-nowrap rounded px-3 py-1.5 text-sm font-medium transition-colors", location === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}
                    >
                      {value === "Alle" ? "Alle vestigingen" : value}
                    </button>
                  ))}
                </div>
                <div className="flex min-h-10 items-center gap-2">
                  <Switch id="vandaag-mijn-taken" checked={view.mine} onCheckedChange={(checked) => setView({ mine: checked })} />
                  <Label htmlFor="vandaag-mijn-taken" className="text-sm font-normal">Alleen mijn taken</Label>
                </div>
                {isFiltering && <Button variant="ghost" size="sm" className="h-10" onClick={clearFilters}>Filters wissen</Button>}
              </div>
              {location !== "Alle" && (
                <p className="text-xs text-muted-foreground print:hidden">
                  Vestiging {location} geldt voor vulprioriteit, droogijs en afwezigheid. Ambulanceritten en taken hebben geen vestiging en blijven zichtbaar.
                </p>
              )}

              {isWeek && isMobile && !printConfig && days.length > 0 && (
                <nav aria-label="Dagen van deze week" className="sticky top-0 z-10 -mx-2 flex gap-1 overflow-x-auto bg-card px-2 py-2">
                  {days.map((day) => (
                    <a key={day} href={`#dag-${day}`} className={cn("shrink-0 rounded-md border px-3 py-2 text-sm font-medium", day === today && "border-primary bg-primary/10")}>
                      {dayLabel(day, "EEEEEE d")}
                    </a>
                  ))}
                </nav>
              )}

              {canViewFill && (!printConfig || printConfig.showFillPlanning) && (
                <DailyFillPlanning days={days} location={location} plan={fillPlan} query={fillQuery} now={now} />
              )}

              {nothingShown ? (
                <div className="space-y-3 rounded-md border border-dashed bg-muted/20 px-4 py-10 text-center">
                  <CalendarDays className="mx-auto h-9 w-9 text-muted-foreground/50" />
                  <p className="text-sm font-semibold">
                    {isFiltering ? "Geen taken of orders met deze filters" : isWeek ? "Deze week staan er geen taken of orders gepland" : `Geen taken of orders gepland op ${dayLabel(shownDay)}`}
                  </p>
                  <div className="flex flex-wrap justify-center gap-2">
                    {isFiltering && <Button variant="outline" size="sm" onClick={clearFilters}>Filters wissen</Button>}
                    {!isFiltering && upcoming && <Button variant="outline" size="sm" onClick={() => setView({ day: upcoming })}>Ga naar {dayLabel(upcoming)}</Button>}
                    {!atToday && <Button variant="outline" size="sm" onClick={goToday}>Ga naar vandaag</Button>}
                    {!isFiltering && canAdd && <Button size="sm" onClick={() => handlers.onAdd("taken", shownDay)}><Plus className="mr-1 h-4 w-4" /> Taak toevoegen</Button>}
                  </div>
                </div>
              ) : showGrid ? (
                <DailyWeekGrid
                  days={days}
                  data={shown}
                  today={today}
                  printing={printConfig?.scope === "week"}
                  overrideOptions={printConfig?.options}
                  onOpenDay={(day) => setView({ day, mode: "dag" })}
                  onOpenItem={openItem}
                />
              ) : (
                <div className="space-y-6">
                  {days.map((day) => {
                    const dayData = sliceDay(shown, day);
                    if (isWeek && !hasAnything(dayData)) return null;
                    return (
                      <div key={day} id={`dag-${day}`} className="daily-day scroll-mt-16 space-y-2">
                        {isWeek && (
                          <h3 className="text-sm font-semibold first-letter:uppercase">
                            {dayLabel(day)}{day === today && <span className="ml-2 font-normal text-muted-foreground">vandaag</span>}
                          </h3>
                        )}
                        <DayBlock day={day} data={dayData} handlers={handlers} displayOptions={printConfig?.options} />
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <DailyPrintDialog
        open={printDialogOpen}
        onOpenChange={setPrintDialogOpen}
        currentMode={view.mode}
        daySummary={daySummaryLabel}
        weekSummary={weekSummaryLabel}
        canViewFill={canViewFill}
        hasBacklog={backlog.length > 0}
        exportingPdf={exportingPdf}
        onConfirmPrint={requestPrint}
        onDownloadPdf={requestPdf}
      />

      {/* Telefoon: zwevende + knop ruim boven de mobiele navigatiebalk */}
      {(canAdd || canAddLeave) && (
        <div className="fixed bottom-[4.75rem] right-4 z-30 print:hidden md:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button className="h-14 w-14 rounded-full p-0 shadow-lg" aria-label="Nieuw toevoegen"><Plus className="h-6 w-6" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" side="top" className="mb-2">
              {canAdd && SECTION_KINDS.map((kind) => {
                const Icon = KIND_META[kind].icon;
                return (
                  <DropdownMenuItem key={kind} className="min-h-11" onClick={() => handlers.onAdd(kind, shownDay)}>
                    <Icon className="mr-2 h-4 w-4" /> {kind === "ambulance" ? "Ambulancerit" : kind === "droogijs" ? "Droogijsorder" : "Taak"}
                  </DropdownMenuItem>
                );
              })}
              {canAddLeave && (
                <DropdownMenuItem className="min-h-11" onClick={() => handlers.onAdd("afwezig", shownDay)}>
                  <KIND_META.afwezig.icon className="mr-2 h-4 w-4" /> Verlofaanvraag
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {shortcutsOpen && (
        <Suspense fallback={null}>
          <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
        </Suspense>
      )}

      {dryIceOrder && (
        <Suspense fallback={null}>
          <DryIceOrderDialog order={dryIceOrder} open={!!dryIceOrder} onOpenChange={(open) => !open && setDryIceOrder(null)} onUpdate={refresh} isAdmin={isAdmin} canEdit={permissions.canEditOrders} />
        </Suspense>
      )}
      {ambulanceTrip && (
        <Suspense fallback={null}>
          <AmbulanceTripDialog trip={ambulanceTrip} open={!!ambulanceTrip} onOpenChange={(open) => !open && setAmbulanceTrip(null)} onUpdate={refresh} isAdmin={isAdmin} />
        </Suspense>
      )}
      {taskItem && (
        <Suspense fallback={null}>
          <CalendarItemDialog item={taskItem} open={!!taskItem} onOpenChange={(open) => !open && setTaskItem(null)} onUpdate={refresh} isAdmin={isAdmin} profiles={profiles} timeOffTypes={people?.timeOffTypes ?? []} />
        </Suspense>
      )}

      {createKind === "ambulance" && (
        <Suspense fallback={null}>
          <CreateAmbulanceTripDialog open onOpenChange={(open) => !open && setCreateKind(null)} onCreate={refresh} initialDate={createDate} />
        </Suspense>
      )}
      {createKind === "droogijs" && (
        <Suspense fallback={null}>
          <CreateDryIceOrderCalendarDialog open onOpenChange={(open) => !open && setCreateKind(null)} onCreate={refresh} initialDate={createDate} />
        </Suspense>
      )}
      {createKind === "taken" && (
        <Suspense fallback={null}>
          <CreateTaskDialog open onOpenChange={(open) => !open && setCreateKind(null)} onCreate={refresh} initialDate={createDate} profiles={profiles} currentUserId={userId} />
        </Suspense>
      )}
      {createKind === "afwezig" && (
        <Suspense fallback={null}>
          <CreateLeaveRequestDialog open onOpenChange={(open) => !open && setCreateKind(null)} onCreate={refresh} initialDate={createDate} profiles={profiles} currentUserId={userId} currentProfileId={ownProfileId} isAdmin={isAdmin} />
        </Suspense>
      )}
    </div>
  );
}
