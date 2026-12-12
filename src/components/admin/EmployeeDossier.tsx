import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { Edit, KeyRound, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/hooks/useUserPermissions";
import { useToolboxes } from "@/hooks/useToolbox";
import { STANDARD_ROLES, STANDARD_ROLE_LABELS, currentChoice, type CustomRole, type RoleAssignments } from "@/lib/customRoles";
import { loadCustomRoleConfig } from "@/lib/customRoleStore";
import { applyRoleChoice } from "@/lib/roleAssignment";
import { GAP_LABEL, completionState, toolboxGaps, validUntil } from "@/lib/admin/toolbox";
import { EmployeeLeaveBalances } from "./EmployeeLeaveBalances";

export type DossierTab = "gegevens" | "account" | "saldo" | "toolboxen";

const SITE_LABEL: Record<string, string> = { sol_emmen: "SOL Emmen", sol_tilburg: "SOL Tilburg" };
const EMPLOYMENT_LABEL: Record<string, string> = { "full-time": "Voltijd", "part-time": "Deeltijd", contract: "Contract", intern: "Stagiair" };

interface EmployeeDossierProps {
  // The profile row as the employee list holds it.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  employee: any | null;
  role: AppRole;
  tab: DossierTab;
  onTabChange: (tab: DossierTab) => void;
  onClose: () => void;
  onEdit: () => void;
  onCreateAccount: () => void;
  onResetPassword: () => void;
  onRoleChanged: () => void;
  onDelete: () => void;
}

/** Everything about one employee in one window: details, account and role, leave balance and toolboxes. */
export function EmployeeDossier({ employee, role, tab, onTabChange, onClose, onEdit, onCreateAccount, onResetPassword, onRoleChanged, onDelete }: EmployeeDossierProps) {
  const [roles, setRoles] = useState<CustomRole[]>([]);
  const [assignments, setAssignments] = useState<RoleAssignments>({});
  const [currentRole, setCurrentRole] = useState<AppRole>(role);
  const [saving, setSaving] = useState(false);
  const userId: string | null = employee?.user_id ?? null;

  useEffect(() => {
    setCurrentRole(role);
  }, [role, employee?.id]);

  useEffect(() => {
    if (!employee) return;
    let cancelled = false;
    void loadCustomRoleConfig().then((config) => {
      if (cancelled) return;
      setRoles(config.roles);
      setAssignments(config.assignments);
    });
    return () => {
      cancelled = true;
    };
  }, [employee]);

  const { toolboxes } = useToolboxes(true);
  const completions = useQuery({
    queryKey: ["employee-toolbox-completions", userId],
    enabled: Boolean(userId) && tab === "toolboxen",
    queryFn: async () => {
      const { data, error } = await supabase.from("toolbox_completions").select("*").eq("user_id", userId as string).order("completed_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const now = useMemo(() => new Date(), []);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const gaps = useMemo(() => (userId ? toolboxGaps([userId], toolboxes as any[], completions.data ?? [], now) : []), [userId, toolboxes, completions.data, now]);
  const titleById = useMemo(() => new Map(toolboxes.map((t) => [t.id, t])), [toolboxes]);

  const changeRole = async (choice: string) => {
    if (!userId) return;
    setSaving(true);
    try {
      const plan = await applyRoleChoice({ userId, currentRole, choice, roles, assignments });
      if (!plan) return;
      setAssignments(plan.assignments);
      setCurrentRole(plan.baseRole);
      toast.success("Rol opgeslagen");
      onRoleChanged();
    } catch {
      toast.error("De rol kon niet worden opgeslagen. Probeer het opnieuw.");
    } finally {
      setSaving(false);
    }
  };

  const name = employee?.full_name || employee?.email || "Medewerker";
  const facts: [string, string | null | undefined][] = employee
    ? [
        ["E-mail", employee.email],
        ["Telefoon", employee.phone],
        ["Vestiging", SITE_LABEL[employee.production_location] ?? null],
        ["Standplaats", employee.location],
        ["Afdeling", employee.department],
        ["Functie", employee.job_title],
        ["Dienstverband", EMPLOYMENT_LABEL[employee.employment_type] ?? employee.employment_type],
        ["In dienst sinds", employee.hire_date ? format(new Date(employee.hire_date), "d MMMM yyyy", { locale: nl }) : null],
      ]
    : [];

  return (
    <Dialog open={employee !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{name}</DialogTitle>
          <DialogDescription>
            {[employee?.job_title, SITE_LABEL[employee?.production_location]].filter(Boolean).join(" · ") || "Medewerkerdossier"}
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(value) => onTabChange(value as DossierTab)}>
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="gegevens">Gegevens</TabsTrigger>
            <TabsTrigger value="account">Account &amp; rol</TabsTrigger>
            <TabsTrigger value="saldo">Verlofsaldo</TabsTrigger>
            <TabsTrigger value="toolboxen">Toolboxen</TabsTrigger>
          </TabsList>

          <TabsContent value="gegevens" className="space-y-4 pt-2">
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</dt>
                  <dd className="text-sm text-foreground">{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap justify-between gap-2">
              <Button variant="outline" onClick={onEdit} className="gap-2">
                <Edit className="h-4 w-4" />
                Gegevens bewerken
              </Button>
              <Button variant="ghost" onClick={onDelete} className="gap-2 text-destructive hover:text-destructive">
                <Trash2 className="h-4 w-4" />
                Medewerker verwijderen
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="account" className="space-y-4 pt-2">
            {!userId ? (
              <div className="space-y-3 rounded-lg border border-dashed border-border p-4">
                <p className="font-medium">Nog geen inlogaccount</p>
                <p className="text-sm text-muted-foreground">Zonder account kan deze medewerker niet inloggen en geen rol, verlofsaldo of toolboxen krijgen.</p>
                <Button onClick={onCreateAccount} className="gap-2">
                  <KeyRound className="h-4 w-4" />
                  Inlogaccount aanmaken
                </Button>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="secondary">Kan inloggen</Badge>
                  {employee?.is_approved === false && <Badge variant="outline" className="border-warning/40 bg-warning/10 text-foreground">Wacht op goedkeuring</Badge>}
                  <span className="text-muted-foreground">{employee?.email}</span>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="dossier-rol">Rol</Label>
                  <div className="flex items-center gap-2">
                    <Select value={currentChoice(userId, currentRole, roles, assignments)} onValueChange={(value) => void changeRole(value)} disabled={saving || currentRole === ("customer" as AppRole)}>
                      <SelectTrigger id="dossier-rol" className="sm:w-72">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectLabel>Standaardrollen</SelectLabel>
                          {STANDARD_ROLES.map((r) => (
                            <SelectItem key={r} value={`std:${r}`}>{STANDARD_ROLE_LABELS[r]}</SelectItem>
                          ))}
                        </SelectGroup>
                        {roles.length > 0 && (
                          <SelectGroup>
                            <SelectLabel>Eigen rollen</SelectLabel>
                            {roles.map((r) => (
                              <SelectItem key={r.id} value={`custom:${r.id}`}>{r.name}</SelectItem>
                            ))}
                          </SelectGroup>
                        )}
                      </SelectContent>
                    </Select>
                    {saving && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                  </div>
                  <p className="text-sm text-muted-foreground">De rol bepaalt wat deze medewerker mag zien en doen. Eigen rollen maak je op de pagina Rollen.</p>
                </div>
                <Button variant="outline" onClick={onResetPassword} className="gap-2">
                  <KeyRound className="h-4 w-4" />
                  Wachtwoord opnieuw instellen
                </Button>
              </>
            )}
          </TabsContent>

          <TabsContent value="saldo" className="pt-2">
            {tab === "saldo" && employee && (
              <EmployeeLeaveBalances inline employee={employee} open onOpenChange={() => {}} onRequestCreateAccount={onCreateAccount} />
            )}
          </TabsContent>

          <TabsContent value="toolboxen" className="space-y-4 pt-2">
            {!userId ? (
              <p className="text-sm text-muted-foreground">Toolboxen worden bijgehouden per inlogaccount. Maak eerst een account aan onder Account &amp; rol.</p>
            ) : completions.isLoading ? (
              <p className="text-sm text-muted-foreground" role="status">Toolboxen laden…</p>
            ) : completions.isError ? (
              <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <span>De toolboxen konden niet worden geladen.</span>
                <Button size="sm" variant="outline" onClick={() => void completions.refetch()}>Opnieuw proberen</Button>
              </div>
            ) : (
              <>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Nog te doen ({gaps.length})</h3>
                  {gaps.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Alle verplichte toolboxen zijn gevolgd en geldig.</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {gaps.map((gap) => (
                        <li key={gap.toolboxId} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                          <span>{gap.toolboxTitle}</span>
                          <Badge variant="outline" className={gap.state === "warning" ? "border-warning/40 bg-warning/10 font-normal text-foreground" : "border-destructive/40 bg-destructive/10 font-normal text-foreground"}>
                            {GAP_LABEL[gap.state]}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div>
                  <h3 className="mb-2 text-sm font-semibold">Gevolgd ({completions.data?.length ?? 0})</h3>
                  {(completions.data?.length ?? 0) === 0 ? (
                    <p className="text-sm text-muted-foreground">Nog geen toolboxen gevolgd.</p>
                  ) : (
                    <ul className="divide-y divide-border rounded-lg border border-border">
                      {(completions.data ?? []).map((c) => {
                        const toolbox = titleById.get(c.toolbox_id);
                        const state = completionState(c.completed_at, toolbox?.validity_months, now);
                        return (
                          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                            <span>{toolbox?.title ?? "Verwijderde toolbox"}</span>
                            <span className={state === "expired" ? "text-destructive" : "text-muted-foreground"}>
                              {format(new Date(c.completed_at), "d MMM yyyy", { locale: nl })} · geldig t/m {format(new Date(validUntil(c.completed_at, toolbox?.validity_months)), "d MMM yyyy", { locale: nl })}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
