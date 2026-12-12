import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AdminProfile = Database["public"]["Tables"]["profiles"]["Row"];
export type AdminLeaveType = Database["public"]["Tables"]["time_off_types"]["Row"];
export type AdminLeaveBalance = Database["public"]["Tables"]["employee_leave_balances"]["Row"];
export type AdminLeaveRequest = Database["public"]["Tables"]["time_off_requests"]["Row"] & {
  profiles: AdminProfile | null;
  /** Set on requests that belong to a recurring series. */
  series_id?: string | null;
};

export const ADMIN_LEAVE_KEY = ["admin-leave"] as const;

export interface AdminLeaveData {
  requests: AdminLeaveRequest[];
  employees: AdminProfile[];
  leaveTypes: AdminLeaveType[];
  /** This year's balances; empty when they could not be read (balances are optional context). */
  balances: AdminLeaveBalance[];
}

async function fetchAdminLeave(): Promise<AdminLeaveData> {
  const [requestsRes, profilesRes, typesRes, balancesRes] = await Promise.all([
    supabase.from("time_off_requests").select("*").order("start_date", { ascending: false }),
    supabase.from("profiles").select("*").order("full_name", { ascending: true }),
    supabase.from("time_off_types").select("*"),
    supabase.from("employee_leave_balances").select("*").eq("year", new Date().getFullYear()),
  ]);
  if (requestsRes.error) throw requestsRes.error;
  if (profilesRes.error) throw profilesRes.error;

  const employees = (profilesRes.data ?? []) as AdminProfile[];
  const byId = new Map(employees.map((p) => [p.id, p]));
  const byUserId = new Map(employees.filter((p) => p.user_id).map((p) => [p.user_id as string, p]));
  const requests = ((requestsRes.data ?? []) as AdminLeaveRequest[]).map((request) => {
    const profile = (request.profile_id && byId.get(request.profile_id)) || (request.user_id && byUserId.get(request.user_id)) || null;
    return { ...request, profile_id: profile?.id ?? request.profile_id, profiles: profile };
  });
  return {
    requests,
    employees,
    leaveTypes: (typesRes.data ?? []) as AdminLeaveType[],
    balances: balancesRes.error ? [] : ((balancesRes.data ?? []) as AdminLeaveBalance[]),
  };
}

/** Leave requests with their employee, shared by Verlofaanvragen, Teamkalender and the Beheer overview. */
export function useAdminLeaveData() {
  return useQuery({ queryKey: ADMIN_LEAVE_KEY, queryFn: fetchAdminLeave, staleTime: 15_000 });
}
