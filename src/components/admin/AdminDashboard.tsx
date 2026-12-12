import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { PageLayout } from "@/components/layout/PageLayout";
import { AdminOverview } from "@/components/admin/pages/AdminOverview";
import { AdminRequestsPage } from "@/components/admin/pages/AdminRequestsPage";
import { TeamCalendar } from "@/components/admin/TeamCalendar";
import { UserApprovalManagement } from "@/components/admin/UserApprovalManagement";
import { EmployeeList } from "@/components/admin/EmployeeList";
import { TaskList } from "@/components/admin/TaskList";
import { AdminSettings } from "@/components/admin/AdminSettings";
import { ToolboxLogbook } from "@/components/admin/ToolboxLogbook";
import { ADMIN_BADGES_KEY } from "@/components/admin/layout/AdminSidebar";
import { ADMIN_DEFAULT_TAB } from "@/config/navigation";
import type { RolePermissions, AppRole } from "@/hooks/useUserPermissions";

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
    </PageLayout>
  );
}
