import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getPrimarySupabaseClient } from "@/lib/api";
import type { AmbulanceTrip, DailyData, DryIceOrder, TaskItem, TimeOffItem } from "@/lib/dailyOverview";

export const DAILY_QUERY_KEY = "daily-overview";

const TASK_COLUMNS = "id, title, due_date, start_time, end_time, status, priority, assigned_to, notes, type_id, series_id, created_at, updated_at, task_types:type_id(name, color)";
const DRY_ICE_COLUMNS = "id, customer_name, quantity_kg, box_count, status, scheduled_date, notes, parent_order_id, location, created_at, updated_at, dry_ice_packaging:packaging_id(name, capacity_kg)";
const AMBULANCE_COLUMNS = "id, scheduled_date, cylinders_2l_300_o2, cylinders_2l_200_o2, cylinders_5l_o2_integrated, cylinders_1l_pindex_o2, cylinders_10l_o2_integrated, cylinders_5l_air_integrated, cylinders_2l_air_integrated, model_5l, status, notes, series_id, created_at, updated_at, ambulance_trip_customers(customer_number, customer_name)";

const OPEN_STATUSES = ["pending", "in_progress"];

function must<T>(result: { data: T | null; error: unknown }, what: string): T {
  if (result.error) {
    console.error(`${what} ophalen mislukt`, result.error);
    throw new Error(`${what} ophalen mislukt`);
  }
  return (result.data ?? ([] as unknown as T));
}

async function withAssignees(db: ReturnType<typeof getPrimarySupabaseClient>, tasks: TaskItem[]): Promise<TaskItem[]> {
  const ids = [...new Set(tasks.map((t) => t.assigned_to).filter(Boolean))] as string[];
  if (ids.length === 0) return tasks;
  // Namen zijn een aanvulling: lukt het ophalen niet, dan blijven de taken zelf zichtbaar.
  const { data } = await db.from("profiles_limited").select("id, full_name").in("id", ids);
  const names = new Map<string, string | null>((data ?? []).map((p: any) => [String(p.id), typeof p.full_name === "string" ? p.full_name : null]));
  return tasks.map((t) => ({ ...t, assignee_name: t.assigned_to ? names.get(t.assigned_to) ?? null : null }));
}

const normalizeDryIce = (rows: any[]): DryIceOrder[] => rows.map((d) => ({
  ...d,
  dry_ice_packaging: Array.isArray(d.dry_ice_packaging) ? d.dry_ice_packaging[0] ?? null : d.dry_ice_packaging ?? null,
}));

async function fetchRange(from: string, to: string): Promise<DailyData> {
  const db = getPrimarySupabaseClient();
  const [tasksRes, timeOffRes, dryIceRes, ambulanceRes, typesRes] = await Promise.all([
    db.from("tasks").select(TASK_COLUMNS).gte("due_date", from).lte("due_date", to),
    db.from("time_off_requests").select("id, start_date, end_date, status, day_part, profile_id, type_id").lte("start_date", to).gte("end_date", from),
    db.from("dry_ice_orders").select(DRY_ICE_COLUMNS).gte("scheduled_date", from).lte("scheduled_date", to),
    db.from("ambulance_trips").select(AMBULANCE_COLUMNS).gte("scheduled_date", from).lte("scheduled_date", to),
    db.from("time_off_types").select("id, name, color"),
  ]);
  const rawTasks = must(tasksRes as any, "Taken") as unknown as TaskItem[];
  const rawTimeOff = must(timeOffRes as any, "Afwezigheid") as any[];
  const dryIce = normalizeDryIce(must(dryIceRes as any, "Droogijsorders") as any[]);
  const ambulance = must(ambulanceRes as any, "Ambulanceritten") as unknown as AmbulanceTrip[];

  const profileIds = [...new Set(rawTimeOff.map((t) => t.profile_id).filter(Boolean))] as string[];
  const [tasks, profilesRes] = await Promise.all([
    withAssignees(db, rawTasks),
    profileIds.length > 0
      ? db.from("profiles").select("id, full_name, production_location").in("id", profileIds)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const profiles = new Map<string, any>((profilesRes.data ?? []).map((p: any) => [p.id, p]));
  const types = new Map<string, { name: string; color: string }>((typesRes.data ?? []).map((t: any) => [t.id, { name: t.name, color: t.color }]));
  const timeOff: TimeOffItem[] = rawTimeOff.map((t) => ({
    ...t,
    profiles: t.profile_id
      ? { full_name: profiles.get(t.profile_id)?.full_name ?? null, production_location: profiles.get(t.profile_id)?.production_location ?? null }
      : null,
    time_off_types: t.type_id ? types.get(t.type_id) ?? null : null,
  }));
  return { tasks, timeOff, dryIce, ambulance };
}

/** Niet-afgerond werk met een datum in [from, to]; gebruikt voor "Nog open van eerdere dagen". */
async function fetchOpenWork(from: string, to: string): Promise<DailyData> {
  const db = getPrimarySupabaseClient();
  const [tasksRes, dryIceRes, ambulanceRes] = await Promise.all([
    db.from("tasks").select(TASK_COLUMNS).gte("due_date", from).lte("due_date", to).in("status", OPEN_STATUSES),
    db.from("dry_ice_orders").select(DRY_ICE_COLUMNS).gte("scheduled_date", from).lte("scheduled_date", to).in("status", OPEN_STATUSES),
    db.from("ambulance_trips").select(AMBULANCE_COLUMNS).gte("scheduled_date", from).lte("scheduled_date", to).in("status", OPEN_STATUSES),
  ]);
  const tasks = await withAssignees(db, must(tasksRes as any, "Taken") as unknown as TaskItem[]);
  return {
    tasks,
    timeOff: [],
    dryIce: normalizeDryIce(must(dryIceRes as any, "Droogijsorders") as any[]),
    ambulance: must(ambulanceRes as any, "Ambulanceritten") as unknown as AmbulanceTrip[],
  };
}

export function useDailyOverviewData(from: string, to: string) {
  return useQuery({
    queryKey: [DAILY_QUERY_KEY, "range", from, to],
    queryFn: () => fetchRange(from, to),
    placeholderData: (previous) => previous,
    staleTime: 30_000,
  });
}

export function useDailyBacklog(from: string, to: string) {
  return useQuery({
    queryKey: [DAILY_QUERY_KEY, "backlog", from, to],
    queryFn: () => fetchOpenWork(from, to),
    staleTime: 30_000,
  });
}

/** Ververst het scherm zodra iemand anders een taak, order, rit of verlof wijzigt (met 350ms debounce). */
export function useDailyRealtime(onChange?: () => void) {
  const queryClient = useQueryClient();
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const refresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        queryClient.invalidateQueries({ queryKey: [DAILY_QUERY_KEY] });
        onChange?.();
      }, 350);
    };
    const channel = supabase
      .channel("daily-overview-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "tasks" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "time_off_requests" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "dry_ice_orders" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "ambulance_trips" }, refresh)
      .subscribe();
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryClient]);
}
