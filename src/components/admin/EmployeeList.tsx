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
} from "lucide-react";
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
    setAccountDialogOpen(true);
  };

  const fetchEmployees = async () => {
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
      console.error("Error fetching employees:", error);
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
      if (!search) return true;
      return (
        emp.full_name?.toLowerCase().includes(search) ||
        emp.email?.toLowerCase().includes(search) ||
        emp.department?.toLowerCase().includes(search) ||
        emp.job_title?.toLowerCase().includes(search) ||
        emp.location?.toLowerCase().includes(search)
      );
    });
  }, [employees, searchTerm, accountFilter, siteFilter]);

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

  const getEmploymentTypeBadge = (type: string | null | undefined) => {
    switch (type) {
      case "full-time":
        return (
          <Badge
            variant="outline"
            className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
          >
            Voltijd
          </Badge>
        );
      case "part-time":
        return <Badge variant="secondary">Deeltijd</Badge>;
      case "contract":
        return <Badge variant="outline">Contract</Badge>;
      case "intern":
        return (
          <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20">
            Stagiair
          </Badge>
        );
      default:
        return <span className="text-muted-foreground text-xs">—</span>;
    }
  };

  const getProductionSiteBadge = (loc: string | null | undefined) => {
    if (loc === "sol_emmen") {
      return (
        <Badge variant="outline" className="text-xs gap-1 border-[#004B86]/25 text-[#004B86] dark:text-[#62B5E5]">
          <Factory className="h-3 w-3" />
          SOL Emmen
        </Badge>
      );
    }
    if (loc === "sol_tilburg") {
      return (
        <Badge variant="outline" className="text-xs gap-1 border-[#62B5E5]/40 text-[#004B86] dark:text-[#62B5E5]">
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
    setDetailDialogOpen(true);
  };

  const handleAddEmployee = () => {
    setSelectedEmployee(null);
    setDialogMode("create");
    setDetailDialogOpen(true);
  };

  const handleManageLeaveBalances = (employee: Profile) => {
    setSelectedEmployee(employee);
    setBalanceDialogOpen(true);
  };

  const handleDeleteClick = (employee: Profile) => {
    setEmployeeToDelete(employee);
    setDeleteDialogOpen(true);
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

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12 gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
          Medewerkers laden...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Medewerkers
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.total}</p>
            </div>
            <Users className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-emerald-500">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Met inlogaccount
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.withAccount}</p>
            </div>
            <KeyRound className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-[#62B5E5]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                SOL Emmen
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.emmen}</p>
            </div>
            <Factory className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-[#F26B43]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                SOL Tilburg
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.tilburg}</p>
            </div>
            <Factory className="h-5 w-5 text-[#F26B43]" />
          </CardContent>
        </Card>
      </div>

      {/* Main Directory Card */}
      <Card className="border border-border/80">
        <CardHeader className="pb-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Users className="h-5 w-5 text-primary" />
              Medewerkersoverzicht ({filteredEmployees.length})
            </CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => openAccountDialog(null)} className="gap-2">
                <KeyRound className="h-4 w-4" />
                Gebruiker met account
              </Button>
              <Button variant="outline" onClick={handleAddEmployee} className="gap-2">
                <UserPlus className="h-4 w-4" />
                Profiel toevoegen
              </Button>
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
              <SelectTrigger className="w-full sm:w-[175px]">
                <SelectValue placeholder="Accountstatus" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle accounts</SelectItem>
                <SelectItem value="with_account">Met inlogaccount</SelectItem>
                <SelectItem value="without_account">Zonder account</SelectItem>
              </SelectContent>
            </Select>

            <Select value={siteFilter} onValueChange={setSiteFilter}>
              <SelectTrigger className="w-full sm:w-[170px]">
                <SelectValue placeholder="Vestiging" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Alle vestigingen</SelectItem>
                <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
                <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent>
          {filteredEmployees.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              Geen medewerkers gevonden voor de geselecteerde zoekcriteria.
            </div>
          ) : (
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Medewerker</TableHead>
                    <TableHead>Afdeling &amp; Functie</TableHead>
                    <TableHead>Locatie / Vestiging</TableHead>
                    <TableHead>Dienstverband</TableHead>
                    <TableHead>In dienst</TableHead>
                    <TableHead className="text-right">Acties</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredEmployees.map((employee) => (
                    <TableRow key={employee.id}>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <Avatar className="h-9 w-9 shrink-0">
                            <AvatarFallback className="bg-[#004B86]/10 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5] text-xs font-semibold">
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
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              <Badge
                                variant={employee.user_id ? "secondary" : "outline"}
                                className="text-[10px] font-medium px-1.5 py-0"
                              >
                                {employee.user_id ? "Kan inloggen" : "Geen account"}
                              </Badge>
                              {employee.user_id && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] font-medium px-1.5 py-0 border-primary/25 text-primary"
                                >
                                  {STANDARD_ROLE_LABELS[rolesByUserId[employee.user_id] ?? "user"] ?? "Gebruiker"}
                                </Badge>
                              )}
                            </div>
                          </div>
                        </div>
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

                      <TableCell>{getEmploymentTypeBadge(employee.employment_type)}</TableCell>

                      <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                        {employee.hire_date ? (
                          format(new Date(employee.hire_date), "d MMM yyyy", { locale: nl })
                        ) : (
                          <span>—</span>
                        )}
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap">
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
                            onClick={() => handleManageLeaveBalances(employee)}
                          >
                            Verlofsaldi
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="bg-popover z-50">
                              <DropdownMenuItem onClick={() => handleEditEmployee(employee)}>
                                <Edit className="h-4 w-4 mr-2" />
                                Gegevens bewerken
                              </DropdownMenuItem>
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

      <EmployeeLeaveBalances
        employee={selectedEmployee}
        open={balanceDialogOpen}
        onOpenChange={setBalanceDialogOpen}
        onRequestCreateAccount={(emp) => openAccountDialog(emp)}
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
