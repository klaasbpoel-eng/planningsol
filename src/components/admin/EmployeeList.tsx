import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Search,
  Users,
  Edit,
  Mail,
  Briefcase,
  Building,
  UserPlus,
  Trash2,
  MoreHorizontal,
  MapPin,
  KeyRound,
  Factory,
  Loader2,
  Download,
  ChevronDown,
} from "lucide-react";
import { EmployeeDossier, type DossierTab } from "./EmployeeDossier";
import { useIsMobile } from "@/hooks/use-mobile";
import { AdminLoadState } from "@/components/admin/layout/AdminLoadState";
import { downloadExcel } from "@/lib/admin/exportExcel";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { EmployeeDetailDialog } from "./EmployeeDetailDialog";
import { EmployeeLeaveBalances } from "./EmployeeLeaveBalances";
import { CreateAccountDialog, ResetPasswordDialog, type AccountTarget } from "./CreateAccountDialog";
import { STANDARD_ROLE_LABELS } from "@/lib/customRoles";
import type { AppRole } from "@/hooks/useUserPermissions";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Profile = Database["public"]["Tables"]["profiles"]["Row"] & {
  department?: string | null;
  job_title?: string | null;
  phone?: string | null;
  hire_date?: string | null;
  manager_id?: string | null;
  location?: string | null;
  employment_type?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  production_location?: Database["public"]["Enums"]["production_location"] | null;
};

interface EmployeeListProps {
  refreshKey?: number;
  onEmployeesChanged?: () => void;
}

export function EmployeeList({ refreshKey = 0, onEmployeesChanged }: EmployeeListProps) {
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [accountFilter, setAccountFilter] = useState<string>("all");
  const [siteFilter, setSiteFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [loadError, setLoadError] = useState(false);
  const isMobile = useIsMobile();
  const [dossier, setDossier] = useState<{ id: string; tab: DossierTab } | null>(null);
  const [selectedEmployee, setSelectedEmployee] = useState<Profile | null>(null);
  const [detailDialogOpen, setDetailDialogOpen] = useState(false);
  const [balanceDialogOpen, setBalanceDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"edit" | "create">("edit");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [employeeToDelete, setEmployeeToDelete] = useState<Profile | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [accountDialogOpen, setAccountDialogOpen] = useState(false);
  const [accountTarget, setAccountTarget] = useState<AccountTarget | null>(null);
  const [resetTarget, setResetTarget] = useState<{ userId: string; name: string; email: string } | null>(null);
  const [rolesByUserId, setRolesByUserId] = useState<Record<string, AppRole>>({});

  const openAccountDialog = (employee: Profile | null) => {
    setAccountTarget(
      employee
        ? {
            id: employee.id,
            full_name: employee.full_name,
            email: employee.email,
            production_location: employee.production_location ?? null,
            department: employee.department ?? null,
            job_title: employee.job_title ?? null,
          }
        : null
    );
    window.setTimeout(() => setAccountDialogOpen(true), 0);
  };

  // Voorkom dat Radix DropdownMenu + Dialog een resterende pointer-events: none op <body> achterlaat na sluiten.
  useEffect(() => {
    const anyModalOpen =
      detailDialogOpen ||
      accountDialogOpen ||
      balanceDialogOpen ||
      deleteDialogOpen ||
      Boolean(resetTarget) ||
      Boolean(dossier);
    if (!anyModalOpen && typeof document !== "undefined") {
      const timer = window.setTimeout(() => {
        if (document.body.style.pointerEvents === "none") {
          document.body.style.pointerEvents = "";
        }
      }, 50);
      return () => window.clearTimeout(timer);
    }
  }, [detailDialogOpen, accountDialogOpen, balanceDialogOpen, deleteDialogOpen, resetTarget, dossier]);

  const fetchEmployees = async () => {
    setLoadError(false);
    try {
      const [profilesRes, rolesRes] = await Promise.all([
        supabase.from("profiles").select("*").order("full_name", { ascending: true }),
        supabase.from("user_roles").select("user_id, role"),
      ]);

      if (profilesRes.error) throw profilesRes.error;
      setEmployees(profilesRes.data || []);

      if (!rolesRes.error && rolesRes.data) {
        const map: Record<string, AppRole> = {};
        for (const r of rolesRes.data as { user_id: string; role: AppRole }[]) {
          if (r.user_id) map[r.user_id] = r.role;
        }
        setRolesByUserId(map);
      }
    } catch (error) {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchEmployees();
  }, [refreshKey]);

  const handleChanged = () => {
    void fetchEmployees();
    onEmployeesChanged?.();
  };

  const filteredEmployees = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    return employees.filter((emp) => {
      if (accountFilter === "with_account" && !emp.user_id) return false;
      if (accountFilter === "without_account" && emp.user_id) return false;
      if (siteFilter !== "all" && emp.production_location !== siteFilter) return false;
      if (roleFilter !== "all" && (!emp.user_id || (rolesByUserId[emp.user_id] ?? "user") !== roleFilter)) return false;
      if (!search) return true;
      return (
        emp.full_name?.toLowerCase().includes(search) ||
        emp.email?.toLowerCase().includes(search) ||
        emp.department?.toLowerCase().includes(search) ||
        emp.job_title?.toLowerCase().includes(search) ||
        emp.location?.toLowerCase().includes(search)
      );
    });
  }, [employees, searchTerm, accountFilter, siteFilter, roleFilter, rolesByUserId]);

  const dossierEmployee = dossier ? employees.find((e) => e.id === dossier.id) ?? null : null;
  const roleLabel = (emp: Profile) => (emp.user_id ? STANDARD_ROLE_LABELS[rolesByUserId[emp.user_id] ?? "user"] ?? "Gebruiker" : "");

  const exportExcel = async () => {
    await downloadExcel(
      `medewerkers-${format(new Date(), "yyyy-MM-dd")}`,
      "Medewerkers",
      filteredEmployees.map((emp) => ({
        Naam: emp.full_name ?? "",
        "E-mail": emp.email ?? "",
        Rol: roleLabel(emp),
        Inlogaccount: emp.user_id ? "Ja" : "Nee",
        Vestiging: emp.production_location === "sol_emmen" ? "SOL Emmen" : emp.production_location === "sol_tilburg" ? "SOL Tilburg" : "",
        Standplaats: emp.location ?? "",
        Afdeling: emp.department ?? "",
        Functie: emp.job_title ?? "",
        Dienstverband: emp.employment_type === "full-time" ? "Voltijd" : emp.employment_type === "part-time" ? "Deeltijd" : emp.employment_type === "contract" ? "Contract" : emp.employment_type === "intern" ? "Stagiair" : "",
        "In dienst sinds": emp.hire_date ?? "",
      }))
    );
  };

  const unlinkedEmployees = useMemo<AccountTarget[]>(
    () =>
      employees
        .filter((e) => !e.user_id)
        .map((e) => ({
          id: e.id,
          full_name: e.full_name,
          email: e.email,
          production_location: e.production_location ?? null,
          department: e.department ?? null,
          job_title: e.job_title ?? null,
        })),
    [employees]
  );

  const stats = useMemo(() => {
    return {
      total: employees.length,
      withAccount: employees.filter((e) => Boolean(e.user_id)).length,
      emmen: employees.filter((e) => e.production_location === "sol_emmen").length,
      tilburg: employees.filter((e) => e.production_location === "sol_tilburg").length,
    };
  }, [employees]);

  const getInitials = (name: string | null) => {
    if (!name) return "?";
    return name
      .split(" ")
      .map((n) => n[0])
      .join("")
      .toUpperCase()
      .slice(0, 2);
  };

  const getProductionSiteBadge = (loc: string | null | undefined) => {
    if (loc === "sol_emmen") {
      return (
        <Badge variant="outline" className="text-xs gap-1 ">
          <Factory className="h-3 w-3" />
          SOL Emmen
        </Badge>
      );
    }
    if (loc === "sol_tilburg") {
      return (
        <Badge variant="outline" className="text-xs gap-1 ">
          <Factory className="h-3 w-3" />
          SOL Tilburg
        </Badge>
      );
    }
    return null;
  };

  const handleEditEmployee = (employee: Profile) => {
    setSelectedEmployee(employee);
    setDialogMode("edit");
    window.setTimeout(() => setDetailDialogOpen(true), 0);
  };

  const handleAddEmployee = () => {
    setSelectedEmployee(null);
    setDialogMode("create");
    window.setTimeout(() => setDetailDialogOpen(true), 0);
  };

  const handleManageLeaveBalances = (employee: Profile) => {
    setSelectedEmployee(employee);
    window.setTimeout(() => setBalanceDialogOpen(true), 0);
  };

  const handleDeleteClick = (employee: Profile) => {
    setEmployeeToDelete(employee);
    window.setTimeout(() => setDeleteDialogOpen(true), 0);
  };

  const handleDeleteConfirm = async () => {
    if (!employeeToDelete) return;

    setDeleting(true);
    try {
      const { error } = await (supabase as any).rpc("delete_employee_and_auth_user", {
        p_profile_id: employeeToDelete.id,
      });

      if (error) throw error;
      toast.success("Medewerker en gekoppeld inlogaccount verwijderd");
      handleChanged();
    } catch (error: any) {
      toast.error(error.message);
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
      setEmployeeToDelete(null);
    }
  };

  if (loading || loadError) {
    return (
      <AdminLoadState loading={loading} error={loadError} onRetry={() => { setLoading(true); void fetchEmployees(); }} what="de medewerkers">
        {null}
      </AdminLoadState>
    );
  }

  return (
    <div className="space-y-4">
      {/* Main Directory Card */}
      <Card>
        <CardHeader className="pb-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg">Medewerkers ({filteredEmployees.length})</CardTitle>
              <p className="mt-1 text-sm text-muted-foreground">
                {stats.total} in totaal · {stats.withAccount} met inlogaccount · Emmen {stats.emmen} · Tilburg {stats.tilburg}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => void exportExcel()} disabled={filteredEmployees.length === 0} className="gap-2">
                <Download className="h-4 w-4" />
                Excel
              </Button>
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button className="gap-2">
                    <UserPlus className="h-4 w-4" />
                    Medewerker toevoegen
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72">
                  <DropdownMenuItem onClick={() => openAccountDialog(null)} className="flex-col items-start gap-0.5">
                    <span className="font-medium">Met inlogaccount</span>
                    <span className="text-xs text-muted-foreground">Kan inloggen, verlof aanvragen en toolboxen volgen</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleAddEmployee} className="flex-col items-start gap-0.5">
                    <span className="font-medium">Zonder inlogaccount</span>
                    <span className="text-xs text-muted-foreground">Alleen in de planning; een account kan later</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Zoek op naam, e-mail, afdeling, functie of plaats..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>

            <Select value={accountFilter} onValueChange={setAccountFilter}>
              <SelectTrigger className="w-full sm:w-[175px]" aria-label="Accountstatus">
                <SelectValue placeholder="Accountstatus" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle accounts</SelectItem>
                <SelectItem value="with_account">Met inlogaccount</SelectItem>
                <SelectItem value="without_account">Zonder account</SelectItem>
              </SelectContent>
            </Select>

            <Select value={siteFilter} onValueChange={setSiteFilter}>
              <SelectTrigger className="w-full sm:w-[170px]" aria-label="Vestiging">
                <SelectValue placeholder="Vestiging" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle vestigingen</SelectItem>
                <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
                <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
              </SelectContent>
            </Select>

            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="w-full sm:w-[160px]" aria-label="Rol">
                <SelectValue placeholder="Rol" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle rollen</SelectItem>
                {(["user", "operator", "supervisor", "admin"] as AppRole[]).map((r) => (
                  <SelectItem key={r} value={r}>{STANDARD_ROLE_LABELS[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {filteredEmployees.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              Geen medewerkers gevonden voor de geselecteerde zoekcriteria.
            </div>
          ) : isMobile ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {filteredEmployees.map((employee) => (
                <li key={employee.id}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 px-3 py-3 text-left focus-visible:bg-muted focus-visible:outline-none"
                    onClick={() => setDossier({ id: employee.id, tab: "gegevens" })}
                  >
                    <Avatar className="h-10 w-10 shrink-0">
                      <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">{getInitials(employee.full_name)}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{employee.full_name || "Onbekend"}</span>
                      <span className="block truncate text-sm text-muted-foreground">
                        {[
                          employee.user_id ? roleLabel(employee) : "Geen account",
                          employee.production_location === "sol_emmen" ? "Emmen" : employee.production_location === "sol_tilburg" ? "Tilburg" : null,
                          employee.job_title,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <ChevronDown className="h-4 w-4 shrink-0 -rotate-90 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medewerker</TableHead>
                    <TableHead>Rol</TableHead>
                    <TableHead>Afdeling en functie</TableHead>
                    <TableHead>Vestiging</TableHead>
                    <TableHead className="text-right">Acties</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEmployees.map((employee) => (
                    <TableRow key={employee.id} className="cursor-pointer" onClick={() => setDossier({ id: employee.id, tab: "gegevens" })}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9 shrink-0">
                            <AvatarFallback className="bg-primary/10 text-primary text-xs font-semibold">
                              {getInitials(employee.full_name)}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="font-semibold text-sm truncate">
                              {employee.full_name || "Onbekend"}
                            </div>
                            <div className="text-xs text-muted-foreground flex items-center gap-1 truncate">
                              <Mail className="h-3 w-3 shrink-0" />
                              <span className="truncate">{employee.email || "Geen e-mail"}</span>
                            </div>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-nowrap text-sm">
                        {employee.user_id ? (
                          roleLabel(employee)
                        ) : (
                          <span className="text-muted-foreground">Geen account</span>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="space-y-0.5 text-sm">
                          {employee.department ? (
                            <div className="flex items-center gap-1.5 font-medium">
                              <Building className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              {employee.department}
                            </div>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                          {employee.job_title && (
                            <div className="text-xs text-muted-foreground flex items-center gap-1">
                              <Briefcase className="h-3 w-3 shrink-0" />
                              {employee.job_title}
                            </div>
                          )}
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="space-y-1">
                          {getProductionSiteBadge(employee.production_location)}
                          {employee.location && (
                            <div className="flex items-center gap-1 text-xs text-muted-foreground">
                              <MapPin className="h-3 w-3 shrink-0" />
                              {employee.location}
                            </div>
                          )}
                          {!employee.production_location && !employee.location && (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1.5">
                          {!employee.user_id && (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="h-8 text-xs gap-1"
                              onClick={() => openAccountDialog(employee)}
                            >
                              <KeyRound className="h-3.5 w-3.5" />
                              Account maken
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() => setDossier({ id: employee.id, tab: "gegevens" })}
                          >
                            Dossier
                          </Button>
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Meer acties voor ${employee.full_name || employee.email || "medewerker"}`}>
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="bg-popover z-50">
                              <DropdownMenuItem onClick={() => handleEditEmployee(employee)}>
                                <Edit className="h-4 w-4 mr-2" />
                                Gegevens bewerken
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setDossier({ id: employee.id, tab: "saldo" })}>Verlofsaldo</DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setDossier({ id: employee.id, tab: "toolboxen" })}>Toolboxen</DropdownMenuItem>
                              {!employee.user_id ? (
                                <DropdownMenuItem onClick={() => openAccountDialog(employee)}>
                                  <KeyRound className="h-4 w-4 mr-2" />
                                  Inlogaccount aanmaken
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  onClick={() =>
                                    setResetTarget({
                                      userId: employee.user_id!,
                                      name: employee.full_name || employee.email || "Gebruiker",
                                      email: employee.email || "",
                                    })
                                  }
                                >
                                  <KeyRound className="h-4 w-4 mr-2" />
                                  Wachtwoord opnieuw instellen
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => handleDeleteClick(employee)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Medewerker verwijderen
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <EmployeeDetailDialog
        employee={selectedEmployee}
        open={detailDialogOpen}
        onOpenChange={setDetailDialogOpen}
        onUpdate={handleChanged}
        allEmployees={employees}
        mode={dialogMode}
      />

      <CreateAccountDialog
        open={accountDialogOpen}
        onOpenChange={setAccountDialogOpen}
        employee={accountTarget}
        unlinkedEmployees={unlinkedEmployees}
        onCreated={handleChanged}
      />

      <ResetPasswordDialog
        open={Boolean(resetTarget)}
        onOpenChange={(open) => !open && setResetTarget(null)}
        target={resetTarget}
      />

      <EmployeeDossier
        employee={dossierEmployee}
        role={dossierEmployee?.user_id ? rolesByUserId[dossierEmployee.user_id] ?? "user" : "user"}
        tab={dossier?.tab ?? "gegevens"}
        onTabChange={(tab) => setDossier((current) => (current ? { ...current, tab } : current))}
        onClose={() => setDossier(null)}
        onEdit={() => {
          if (!dossierEmployee) return;
          setDossier(null);
          handleEditEmployee(dossierEmployee);
        }}
        onCreateAccount={() => {
          if (!dossierEmployee) return;
          setDossier(null);
          openAccountDialog(dossierEmployee);
        }}
        onResetPassword={() => {
          if (!dossierEmployee?.user_id) return;
          setResetTarget({ userId: dossierEmployee.user_id, name: dossierEmployee.full_name || dossierEmployee.email || "Gebruiker", email: dossierEmployee.email || "" });
        }}
        onRoleChanged={handleChanged}
        onDelete={() => {
          if (!dossierEmployee) return;
          setDossier(null);
          handleDeleteClick(dossierEmployee);
        }}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Medewerker verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je{" "}
              <strong>{employeeToDelete?.full_name || employeeToDelete?.email}</strong> wilt
              verwijderen? Dit verwijdert ook het gekoppelde inlogaccount en alle bijbehorende
              verlofaanvragen en saldi. Deze actie kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={deleting}
            >
              {deleting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
