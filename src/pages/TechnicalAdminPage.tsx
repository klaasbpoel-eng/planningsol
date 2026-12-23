import { Navigate, useSearchParams } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DeploymentControl } from "@/components/admin/DeploymentControl";
import { DatabaseBackupRestore } from "@/components/admin/DatabaseBackupRestore";
import { DeploymentManual } from "@/components/admin/DeploymentManual";
import { DataSourceSettings } from "@/components/admin/DataSourceSettings";
import { MigrationSettings } from "@/components/admin/MigrationSettings";
import { DirectAdminExport } from "@/components/admin/DirectAdminExport";

/** Server, recovery and data exchange: kept apart from the daily settings. */
const TechnicalAdminPage = () => {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "gegevens" ? "gegevens" : "server";

  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      {({ user, role, isAdmin }) =>
        !isAdmin ? (
          <Navigate to="/" replace />
        ) : (
          <PageLayout
            userEmail={user.email}
            role={role}
            isAdmin
            title="Technisch beheer"
            description="Publiceren, back-up en herstel, databron en gegevensuitwisseling. Niet nodig voor het dagelijkse werk."
          >
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-warning/40 bg-warning/10 p-4">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div>
                  <p className="font-semibold text-foreground">Wijzigingen hier raken de hele app</p>
                  <p className="text-sm text-muted-foreground">Ze kunnen de beschikbaarheid en de gegevens van alle gebruikers beïnvloeden. Risicovolle acties vragen eerst om bevestiging.</p>
                </div>
              </div>
              <Tabs value={tab} onValueChange={(value) => setParams({ tab: value }, { replace: true })} className="space-y-4">
                <TabsList className="h-auto flex-wrap justify-start">
                  <TabsTrigger value="server">Publiceren en herstel</TabsTrigger>
                  <TabsTrigger value="gegevens">Databron en uitwisseling</TabsTrigger>
                </TabsList>
                <TabsContent value="server" className="space-y-4">
                  <DeploymentControl />
                  <DatabaseBackupRestore />
                  <DeploymentManual />
                </TabsContent>
                <TabsContent value="gegevens" className="space-y-4">
                  <DataSourceSettings />
                  <MigrationSettings />
                  <DirectAdminExport />
                </TabsContent>
              </Tabs>
            </div>
          </PageLayout>
        )
      }
    </ProtectedRoute>
  );
};

export default TechnicalAdminPage;
