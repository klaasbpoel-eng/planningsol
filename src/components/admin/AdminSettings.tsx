import { CategoryManagement } from "./CategoryManagement";
import { LeaveTypeManagement } from "./LeaveTypeManagement";
import { GasCylinderSettings } from "./GasCylinderSettings";
import { DryIceSettings } from "./DryIceSettings";
import { DefaultCustomerSetting } from "./DefaultCustomerSetting";
import { CustomerManagement } from "../customers/CustomerManagement";
import { useCurrentPermissions } from "@/hooks/useUserPermissions";
import { DatabaseBackupRestore } from "./DatabaseBackupRestore";
import { MigrationSettings } from "./MigrationSettings";
import { DataSourceSettings } from "./DataSourceSettings";
import { DirectAdminExport } from "./DirectAdminExport";
import { DeploymentManual } from "./DeploymentManual";
import { DeploymentControl } from "./DeploymentControl";
import { useSearchParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Settings, Factory, Calendar, Building2, Download, Server } from "lucide-react";

const VALID_SUBTABS = ["general", "production", "planning", "customers", "deployment", "migration"] as const;

export function AdminSettings() {
  // Own roles can switch customer management off; the list itself stays readable.
  const { permissions } = useCurrentPermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const subtabParam = searchParams.get("subtab");
  const activeSubtab = VALID_SUBTABS.includes(subtabParam as any) ? (subtabParam as string) : "general";

  const handleSubtabChange = (next: string) => {
    if (searchParams.get("subtab") === next) return;
    setSearchParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        updated.set("subtab", next);
        return updated;
      },
      { replace: true }
    );
  };

  return (
    <div className="space-y-6">
      <div className="pb-3 border-b border-primary/15 relative">
        <h2 className="text-2xl font-bold tracking-tight">Systeeminstellingen</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Beheer stamgegevens, productiecapaciteit, verloftypes, klanten en databaseconfiguraties.
        </p>
        <div
          className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]"
          aria-hidden="true"
        />
      </div>

      <Tabs value={activeSubtab} onValueChange={handleSubtabChange} className="space-y-5">
        <TabsList className="bg-muted/50 h-auto flex flex-wrap justify-start gap-1.5 p-1.5 rounded-xl border border-border/60">
          <TabsTrigger value="general" className="gap-2 data-[state=active]:bg-background">
            <Settings className="h-4 w-4" />
            Algemeen
          </TabsTrigger>
          <TabsTrigger value="production" className="gap-2 data-[state=active]:bg-background">
            <Factory className="h-4 w-4" />
            Productie
          </TabsTrigger>
          <TabsTrigger value="planning" className="gap-2 data-[state=active]:bg-background">
            <Calendar className="h-4 w-4" />
            Planning & Verlof
          </TabsTrigger>
          <TabsTrigger value="customers" className="gap-2 data-[state=active]:bg-background">
            <Building2 className="h-4 w-4" />
            Klanten
          </TabsTrigger>
          <span className="flex items-center px-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground border-l border-border/60 ml-1" aria-hidden="true">
            Geavanceerd
          </span>
          <TabsTrigger value="deployment" className="gap-2 data-[state=active]:bg-background">
            <Server className="h-4 w-4" />
            Server & herstel
          </TabsTrigger>
          <TabsTrigger value="migration" className="gap-2 data-[state=active]:bg-background">
            <Download className="h-4 w-4" />
            Data-uitwisseling
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-4 animate-fade-in-up">
          <div className="grid gap-4">
            <DefaultCustomerSetting />
          </div>
        </TabsContent>

        <TabsContent value="production" className="space-y-4 animate-fade-in-up">
          <GasCylinderSettings />
          <DryIceSettings />
        </TabsContent>

        <TabsContent value="planning" className="space-y-4 animate-fade-in-up">
          <CategoryManagement />
          <LeaveTypeManagement />
        </TabsContent>

        <TabsContent value="customers" className="space-y-4 animate-fade-in-up">
          <CustomerManagement isAdmin={permissions.canManageCustomers} />
        </TabsContent>

        <TabsContent value="deployment" className="space-y-4 animate-fade-in-up">
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-4">
            <h3 className="font-semibold text-foreground">Geavanceerd beheer</h3>
            <p className="mt-1 text-sm text-muted-foreground">Wijzigingen hier kunnen beschikbaarheid en gegevens beïnvloeden.</p>
          </div>
          <DeploymentControl />
          <DatabaseBackupRestore />
          <DeploymentManual />
        </TabsContent>

        <TabsContent value="migration" className="space-y-4 animate-fade-in-up">
          <DataSourceSettings />
          <MigrationSettings />
          <DirectAdminExport />
        </TabsContent>
      </Tabs>
    </div>
  );
}

