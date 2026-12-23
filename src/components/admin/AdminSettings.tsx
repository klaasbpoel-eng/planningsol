import { useEffect, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CategoryManagement } from "./CategoryManagement";
import { LeaveTypeManagement } from "./LeaveTypeManagement";
import { GasCylinderSettings } from "./GasCylinderSettings";
import { DryIceSettings } from "./DryIceSettings";
import { DefaultCustomerSetting } from "./DefaultCustomerSetting";
import { CustomerManagement } from "../customers/CustomerManagement";
import { AppearanceSettings } from "./AppearanceSettings";
import { useCurrentPermissions } from "@/hooks/useUserPermissions";
import { SETTINGS_INDEX, resolveSettingsTab, searchSettings, technicalTabFor, type SettingsTab } from "@/lib/admin/settingsIndex";

/** Daily settings only; server, recovery and data exchange live on Technisch beheer. */
export function AdminSettings() {
  // Own roles can switch customer management off; the list itself stays readable.
  const { permissions } = useCurrentPermissions();
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState("");
  const subtab = searchParams.get("subtab");
  const anchor = searchParams.get("instelling");
  const active = resolveSettingsTab(subtab);
  const results = useMemo(() => searchSettings(query), [query]);

  useEffect(() => {
    if (!anchor) return;
    // Wait for the tab content to render before scrolling to the chosen setting.
    const frame = requestAnimationFrame(() => document.getElementById(`instelling-${anchor}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [anchor, active]);

  const technical = technicalTabFor(subtab);
  if (technical) return <Navigate to={`/technisch-beheer?tab=${technical}`} replace />;

  const open = (tab: SettingsTab, id?: string) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("subtab", tab);
        if (id) next.set("instelling", id);
        else next.delete("instelling");
        return next;
      },
      { replace: true }
    );

  return (
    <div className="space-y-4">
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Zoek een instelling, bijv. verloftype of cilinder" aria-label="Zoek een instelling" className="pl-9" />
        {query.trim() && (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-border bg-popover shadow-md" aria-label="Gevonden instellingen">
            {results.length === 0 ? (
              <li className="px-3 py-2.5 text-sm text-muted-foreground">Geen instelling gevonden. Technische instellingen staan onder Technisch beheer.</li>
            ) : (
              results.map((entry) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className="flex w-full flex-col items-start px-3 py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    onClick={() => {
                      open(entry.tab, entry.id);
                      setQuery("");
                    }}
                  >
                    <span className="text-sm font-medium">{entry.label}</span>
                    <span className="text-xs text-muted-foreground">{entry.description}</span>
                  </button>
                </li>
              ))
            )}
          </ul>
        )}
      </div>

      <Tabs value={active} onValueChange={(value) => open(value as SettingsTab)} className="space-y-4">
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="production">Productie</TabsTrigger>
          <TabsTrigger value="planning">Verlof en planning</TabsTrigger>
          <TabsTrigger value="customers">Klanten</TabsTrigger>
          <TabsTrigger value="appearance">Weergave</TabsTrigger>
        </TabsList>

        <TabsContent value="production" className="space-y-4">
          <section id="instelling-cilinders" className="scroll-mt-24"><GasCylinderSettings /></section>
          <section id="instelling-droogijs" className="scroll-mt-24"><DryIceSettings /></section>
          <section id="instelling-standaardklant" className="scroll-mt-24"><DefaultCustomerSetting /></section>
        </TabsContent>

        <TabsContent value="planning" className="space-y-4">
          <section id="instelling-verloftypes" className="scroll-mt-24"><LeaveTypeManagement /></section>
          <section id="instelling-categorieen" className="scroll-mt-24"><CategoryManagement /></section>
        </TabsContent>

        <TabsContent value="customers" className="space-y-4">
          <section id="instelling-klanten" className="scroll-mt-24"><CustomerManagement isAdmin={permissions.canManageCustomers} /></section>
        </TabsContent>

        <TabsContent value="appearance" className="space-y-4">
          <section id="instelling-weergave" className="scroll-mt-24"><AppearanceSettings /></section>
        </TabsContent>
      </Tabs>
      <p className="text-sm text-muted-foreground">{SETTINGS_INDEX.length} instellingen · server, herstel en gegevensuitwisseling staan onder Technisch beheer.</p>
    </div>
  );
}
