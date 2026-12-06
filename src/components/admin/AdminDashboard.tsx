import { useEffect, useState, useMemo, useCallback } from "react";
import { Header } from "@/components/layout/Header";
import { AdminRequestsPage } from "@/components/admin/pages/AdminRequestsPage";
import { TeamCalendar } from "@/components/admin/TeamCalendar";
import { UserApprovalManagement } from "./UserApprovalManagement";
import { EmployeeList } from "@/components/admin/EmployeeList";
import { TaskList } from "@/components/admin/TaskList";
import { FilterState } from "@/components/admin/AdminFilters";
import { AdminSettings } from "@/components/admin/AdminSettings";
import { ToolboxLogbook } from "@/components/admin/ToolboxLogbook";
import { AdminSidebar } from "@/components/admin/layout/AdminSidebar";
import { DailyOverview } from "@/components/dashboard/DailyOverview";
import { supabase } from "@/integrations/supabase/client";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { parseISO, isAfter, isBefore, startOfDay, endOfDay } from "date-fns";
import type { Database } from "@/integrations/supabase/types";
import type { RolePermissions, AppRole } from "@/hooks/useUserPermissions";
import { useSearchParams } from "react-router-dom";
import { useLayoutWidth } from "@/hooks/useLayoutWidth";

type TimeOffRequest = Database["public"]["Tables"]["time_off_requests"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];

interface RequestWithProfile extends TimeOffRequest {
  profiles?: Profile | null;
}

interface AdminDashboardProps {
  userEmail?: string;
  onSwitchView: () => void;
  permissions?: RolePermissions;
  role?: AppRole;
}

export function AdminDashboard({ userEmail, onSwitchView, role }: AdminDashboardProps) {
  const { width: layoutWidth } = useLayoutWidth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [requests, setRequests] = useState<RequestWithProfile[]>([]);
  const [allEmployees, setAllEmployees] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [badgeRefreshKey, setBadgeRefreshKey] = useState(0);
  const [employeeRefreshKey, setEmployeeRefreshKey] = useState(0);

  const VALID_TABS = [
    "requests",
    "tasks",
    "calendar",
    "logbook",
    "employees",
    "settings",
  ] as const;

  const tabParam = searchParams.get("tab");
  const activeTab =
    tabParam && (VALID_TABS as readonly string[]).includes(tabParam)
      ? tabParam
      : "requests";

  const handleTabChange = useCallback(
    (nextTab: string) => {
      if (
        searchParams.get("tab") === nextTab &&
        (nextTab === "settings" || !searchParams.has("subtab"))
      ) {
        return;
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("tab", nextTab);
          if (nextTab !== "settings") {
            next.delete("subtab");
          }
          return next;
        },
        { replace: true }
      );
    },
    [searchParams, setSearchParams]
  );

  const [filters, setFilters] = useState<FilterState>({
    employeeId: null,
    status: "all",
    startDate: undefined,
    endDate: undefined,
  });

  const fetchRequests = useCallback(async () => {
    try {
      const [requestsRes, profilesRes] = await Promise.all([
        supabase.from("time_off_requests").select("*").order("created_at", { ascending: false }),
        supabase.from("profiles").select("*").order("full_name", { ascending: true }),
      ]);

      if (requestsRes.error) throw requestsRes.error;

      const profilesData = profilesRes.data || [];
      setAllEmployees(profilesData);

      const profilesById = new Map(profilesData.map((p) => [p.id, p]));
      const profilesByUserId = new Map(
        profilesData.filter((p) => p.user_id).map((p) => [p.user_id!, p])
      );

      const requestsWithProfiles = (requestsRes.data || []).map((request) => {
        const requestAny = request as any;
        const profile = requestAny.profile_id
          ? profilesById.get(requestAny.profile_id)
          : request.user_id
          ? profilesByUserId.get(request.user_id) || null
          : null;
        return {
          ...request,
          profiles: profile || null,
        };
      });

      setRequests(requestsWithProfiles);
      setBadgeRefreshKey((k) => k + 1);
    } catch (error) {
      console.error("Error fetching requests:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const filteredRequests = useMemo(() => {
    return requests.filter((request) => {
      const requestAny = request as any;
      const profileId = requestAny.profile_id || request.profiles?.id;
      if (filters.employeeId && profileId !== filters.employeeId) {
        return false;
      }

      if (filters.status !== "all" && request.status !== filters.status) {
        return false;
      }

      const requestStart = parseISO(request.start_date);
      const requestEnd = parseISO(request.end_date);

      if (filters.startDate && isBefore(requestEnd, startOfDay(filters.startDate))) {
        return false;
      }

      if (filters.endDate && isAfter(requestStart, endOfDay(filters.endDate))) {
        return false;
      }

      return true;
    });
  }, [requests, filters]);

  const handleEmployeesOrApprovalsChanged = () => {
    setBadgeRefreshKey((k) => k + 1);
    setEmployeeRefreshKey((k) => k + 1);
    void fetchRequests();
  };

  if (loading) {
    return <BrandedLoader />;
  }

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <Header userEmail={userEmail} isAdmin onSwitchView={onSwitchView} role={role} />

      <div
        className={`flex-1 flex flex-col md:flex-row mx-auto w-full ${
          layoutWidth === "full" ? "max-w-none" : "max-w-[1800px]"
        }`}
      >
        <AdminSidebar
          activeTab={activeTab}
          onTabChange={handleTabChange}
          refreshKey={badgeRefreshKey}
        />

        <main className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto w-full min-w-0">
          <div
            className={`mx-auto w-full space-y-6 ${
              layoutWidth === "full" ? "max-w-none" : "max-w-[1400px]"
            }`}
          >
            {activeTab === "requests" && (
              <>
                <DailyOverview />
                <AdminRequestsPage
                  requests={filteredRequests}
                  filters={filters}
                  onFiltersChange={setFilters}
                  employees={allEmployees}
                  onUpdate={fetchRequests}
                />
              </>
            )}

            {activeTab === "tasks" && (
              <div className="animate-fade-in">
                <TaskList />
              </div>
            )}

            {activeTab === "calendar" && (
              <div className="animate-fade-in">
                <TeamCalendar requests={filteredRequests} />
              </div>
            )}

            {activeTab === "logbook" && (
              <div className="animate-fade-in">
                <ToolboxLogbook />
              </div>
            )}

            {activeTab === "employees" && (
              <div className="animate-fade-in space-y-6">
                <div className="flex flex-col gap-1 pb-3 border-b border-primary/15 relative">
                  <h2 className="text-2xl font-bold tracking-tight">Medewerkers &amp; Toegang</h2>
                  <p className="text-sm text-muted-foreground">
                    Beheer medewerkerprofielen, vestigingstoewijzingen, verlofsaldi en nieuwe registraties.
                  </p>
                  <div
                    className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]"
                    aria-hidden="true"
                  />
                </div>
                <UserApprovalManagement onChanged={handleEmployeesOrApprovalsChanged} />
                <EmployeeList
                  refreshKey={employeeRefreshKey}
                  onEmployeesChanged={() => setBadgeRefreshKey((k) => k + 1)}
                />
              </div>
            )}

            {activeTab === "settings" && (
              <div className="animate-fade-in">
                <AdminSettings />
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
