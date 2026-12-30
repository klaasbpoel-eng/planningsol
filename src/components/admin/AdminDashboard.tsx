import { lazy, Suspense, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { PageLayout } from "@/components/layout/PageLayout";
import { TableSkeleton } from "@/components/ui/skeletons";
import { ADMIN_BADGES_KEY } from "@/components/admin/layout/AdminSidebar";
import { ADMIN_DEFAULT_TAB } from "@/config/navigation";
import type { RolePermissions, AppRole } from "@/hooks/useUserPermissions";

const AdminOverview = lazy(() => import("@/components/admin/pages/AdminOverview").then(m => ({ default: m.AdminOverview })));
const AdminRequestsPage = lazy(() => import("@/components/admin/pages/AdminRequestsPage").then(m => ({ default: m.AdminRequestsPage })));
const TeamCalendar = lazy(() => import("@/components/admin/TeamCalendar").then(m => ({ default: m.TeamCalendar })));
const UserApprovalManagement = lazy(() => import("@/components/admin/UserApprovalManagement").then(m => ({ default: m.UserApprovalManagement })));
const EmployeeList = lazy(() => import("@/components/admin/EmployeeList").then(m => ({ default: m.EmployeeList })));
const TaskList = lazy(() => import("@/components/admin/TaskList").then(m => ({ default: m.TaskList })));
const AdminSettings = lazy(() => import("@/components/admin/AdminSettings").then(m => ({ default: m.AdminSettings })));
const ToolboxLogbook = lazy(() => import("@/components/admin/ToolboxLogbook").then(m => ({ default: m.ToolboxLogbook })));

interface AdminDashboardProps {
  userEmail?: string;
  onSwitchView: () => void;
  permissions?: RolePermissions;
  role?: AppRole;
}

/** Title and one-line explanation per Beheer section; every section loads its own data. */
const SECTIONS: Record<string, { title: string; description: string }> = {
  overzicht: { title: "Beheeroverzicht", description: "Wat vandaag aandacht vraagt. Klik op een regel om het af te handelen." },
  requests: { title: "Verlofaanvragen", description: "Beoordeel aanvragen; je ziet direct het saldo en wie er al afwezig is." },
  calendar: { title: "Teamkalender", description: "Verlof en bezetting per dag, per vestiging of medewerker." },
  employees: { title: "Medewerkers", description: "Medewerkers, inlogaccounts, rollen en nieuwe aanmeldingen." },
  tasks: { title: "Taken", description: "Eenmalige en terugkerende taken plannen, toewijzen en afronden." },
  logbook: { title: "Toolbox-logboek", description: "Wie welke toolbox heeft gevolgd en wat nog ontbreekt of verloopt." },
  settings: { title: "Instellingen", description: "Stamgegevens voor productie, verlof en klanten." },
};

export function AdminDashboard({ userEmail, onSwitchView, role }: AdminDashboardProps) {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const tabParam = searchParams.get("tab") ?? "";
  const activeTab = tabParam in SECTIONS ? tabParam : ADMIN_DEFAULT_TAB;
  const section = SECTIONS[activeTab];
  const [employeeRefreshKey, setEmployeeRefreshKey] = useState(0);
  const refreshBadges = () => void queryClient.invalidateQueries({ queryKey: ADMIN_BADGES_KEY });

  return (
    <PageLayout userEmail={userEmail} role={role} isAdmin onSwitchView={onSwitchView} title={section.title} description={section.description}>
      <Suspense fallback={<TableSkeleton rows={6} columns={5} />}>
        {activeTab === "overzicht" && <AdminOverview />}
        {activeTab === "requests" && <AdminRequestsPage />}
        {activeTab === "calendar" && <TeamCalendar />}
        {activeTab === "employees" && (
          <div className="space-y-4">
            <UserApprovalManagement
              onChanged={() => {
                refreshBadges();
                setEmployeeRefreshKey((key) => key + 1);
              }}
            />
            <EmployeeList refreshKey={employeeRefreshKey} onEmployeesChanged={refreshBadges} />
          </div>
        )}
        {activeTab === "tasks" && <TaskList />}
        {activeTab === "logbook" && <ToolboxLogbook />}
        {activeTab === "settings" && <AdminSettings />}
      </Suspense>
    </PageLayout>
  );
}
