import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Calendar, Trash2, Edit2, Check, X, KeyRound } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { Database } from "@/integrations/supabase/types";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];
type TimeOffType = Database["public"]["Tables"]["time_off_types"]["Row"];

interface LeaveBalance {
  id: string;
  user_id: string;
  type_id: string;
  annual_allowance: number;
  used_days: number;
  carried_over: number;
  accrual_rate: number | null;
  year: number;
  time_off_type?: TimeOffType;
}

interface EmployeeLeaveBalancesProps {
  employee: Profile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequestCreateAccount?: (employee: Profile) => void;
  /** Render the content directly (inside the employee dossier) instead of in its own window. */
  inline?: boolean;
}

export function EmployeeLeaveBalances({
  employee,
  open,
  onOpenChange,
  onRequestCreateAccount,
  inline = false,
}: EmployeeLeaveBalancesProps) {
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [timeOffTypes, setTimeOffTypes] = useState<TimeOffType[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ annual_allowance: 0, carried_over: 0, accrual_rate: 0 });
  const [showAddForm, setShowAddForm] = useState(false);
  const [balanceToDelete, setBalanceToDelete] = useState<LeaveBalance | null>(null);
  const [newBalance, setNewBalance] = useState({
    type_id: "",
    annual_allowance: 25,
    carried_over: 0,
    accrual_rate: 0,
  });

  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];
  const hasLoginAccount = Boolean(employee?.user_id);

  const fetchData = async () => {
    if (!employee || !employee.user_id) {
      setBalances([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [typesRes, balancesRes] = await Promise.all([
        supabase.from("time_off_types").select("*").eq("is_active", true).order("name"),
        supabase
          .from("employee_leave_balances")
          .select("*")
          .eq("user_id", employee.user_id)
          .eq("year", selectedYear),
      ]);

      if (typesRes.error) throw typesRes.error;
      if (balancesRes.error) throw balancesRes.error;

      const typesData = typesRes.data || [];
      setTimeOffTypes(typesData);

      const balancesWithTypes = (balancesRes.data || []).map((balance) => ({
        ...balance,
        time_off_type: typesData.find((t) => t.id === balance.type_id),
      }));

      setBalances(balancesWithTypes);
    } catch (error) {
      console.error("Error fetching leave balances:", error);
      toast.error("Fout bij het ophalen van verlofsaldi");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && employee) {
      setEditingId(null);
      setShowAddForm(false);
      void fetchData();
    }
  }, [open, employee, selectedYear]);

  const handleAddBalance = async () => {
    if (!employee?.user_id) {
      toast.error("Deze medewerker heeft nog geen gekoppeld inlogaccount.");
      return;
    }
    if (!newBalance.type_id) {
      toast.error("Selecteer eerst een verloftype");
      return;
    }

    const exists = balances.some((b) => b.type_id === newBalance.type_id);
    if (exists) {
      toast.error("Er bestaat al een saldo voor dit verloftype in dit jaar");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from("employee_leave_balances").insert({
        user_id: employee.user_id,
        type_id: newBalance.type_id,
        annual_allowance: newBalance.annual_allowance,
        carried_over: newBalance.carried_over,
        accrual_rate: newBalance.accrual_rate,
        year: selectedYear,
      });

      if (error) throw error;

      toast.success("Verlofsaldo toegevoegd");
      setShowAddForm(false);
      setNewBalance({ type_id: "", annual_allowance: 25, carried_over: 0, accrual_rate: 0 });
      void fetchData();
    } catch (error: any) {
      toast.error(error.message || "Fout bij toevoegen van verlofsaldo");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateBalance = async (id: string) => {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("employee_leave_balances")
        .update({
          annual_allowance: editForm.annual_allowance,
          carried_over: editForm.carried_over,
          accrual_rate: editForm.accrual_rate,
        })
        .eq("id", id);

      if (error) throw error;

      toast.success("Verlofsaldo bijgewerkt");
      setEditingId(null);
      void fetchData();
    } catch (error: any) {
      toast.error(error.message || "Fout bij bijwerken van verlofsaldo");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBalanceConfirm = async () => {
    if (!balanceToDelete) return;
    try {
      const { error } = await supabase
        .from("employee_leave_balances")
        .delete()
        .eq("id", balanceToDelete.id);

      if (error) throw error;

      toast.success("Verlofsaldo verwijderd");
      setBalanceToDelete(null);
      void fetchData();
    } catch (error: any) {
      toast.error(error.message || "Fout bij verwijderen van verlofsaldo");
    }
  };

  const startEdit = (balance: LeaveBalance) => {
    setEditingId(balance.id);
    setEditForm({
      annual_allowance: balance.annual_allowance,
      carried_over: balance.carried_over,
      accrual_rate: balance.accrual_rate ?? 0,
    });
  };

  const availableTypes = timeOffTypes.filter(
    (type) => !balances.some((b) => b.type_id === type.id)
  );

  const body = (
    <>

          {!hasLoginAccount ? (
            <div className="rounded-xl border border-dashed p-6 text-center space-y-3 bg-muted/20">
              <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
                <KeyRound className="h-5 w-5" />
              </div>
              <div className="space-y-1 max-w-md mx-auto">
                <h4 className="font-semibold text-base">Nog geen inlogaccount gekoppeld</h4>
                <p className="text-sm text-muted-foreground">
                  Persoonlijke verlofsaldi worden in de database gekoppeld aan het inlogaccount van de medewerker. Maak eerst een inlogaccount aan om verlofsaldi in te stellen.
                </p>
              </div>
              {employee && onRequestCreateAccount && (
                <Button
                  onClick={() => {
                    onOpenChange(false);
                    onRequestCreateAccount(employee);
                  }}
                  className="gap-2 mt-1"
                >
                  <KeyRound className="h-4 w-4" />
                  Inlogaccount aanmaken
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Year selector */}
              <div className="flex items-end justify-between gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Kalenderjaar
                  </Label>
                  <Select
                    value={selectedYear.toString()}
                    onValueChange={(value) => setSelectedYear(parseInt(value, 10))}
                  >
                    <SelectTrigger className="w-36 bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-popover z-50">
                      {years.map((year) => (
                        <SelectItem key={year} value={year.toString()}>
                          {year}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {availableTypes.length > 0 && (
                  <Button
                    variant={showAddForm ? "secondary" : "outline"}
                    size="sm"
                    onClick={() => setShowAddForm(!showAddForm)}
                  >
                    <Plus className="h-4 w-4 mr-1.5" />
                    Saldo toevoegen
                  </Button>
                )}
              </div>

              {/* Add new balance form */}
              {showAddForm && (
                <Card className="border-primary/30 bg-primary/5">
                  <CardContent className="pt-4 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label>Verloftype</Label>
                        <Select
                          value={newBalance.type_id}
                          onValueChange={(value) =>
                            setNewBalance((prev) => ({ ...prev, type_id: value }))
                          }
                        >
                          <SelectTrigger className="bg-background">
                            <SelectValue placeholder="Kies verloftype..." />
                          </SelectTrigger>
                          <SelectContent className="bg-popover z-50">
                            {availableTypes.map((type) => (
                              <SelectItem key={type.id} value={type.id}>
                                <div className="flex items-center gap-2">
                                  <div
                                    className="w-3 h-3 rounded-full"
                                    style={{ backgroundColor: type.color }}
                                  />
                                  {type.name}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label>Jaarlijkse toekenning (dagen)</Label>
                        <Input
                          type="number"
                          value={newBalance.annual_allowance}
                          onChange={(e) =>
                            setNewBalance((prev) => ({
                              ...prev,
                              annual_allowance: parseFloat(e.target.value) || 0,
                            }))
                          }
                          className="bg-background"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>Meegenomen uit vorig jaar (dagen)</Label>
                        <Input
                          type="number"
                          value={newBalance.carried_over}
                          onChange={(e) =>
                            setNewBalance((prev) => ({
                              ...prev,
                              carried_over: parseFloat(e.target.value) || 0,
                            }))
                          }
                          className="bg-background"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <Label>Opbouw per maand (dagen)</Label>
                        <Input
                          type="number"
                          step="0.1"
                          value={newBalance.accrual_rate}
                          onChange={(e) =>
                            setNewBalance((prev) => ({
                              ...prev,
                              accrual_rate: parseFloat(e.target.value) || 0,
                            }))
                          }
                          className="bg-background"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <Button variant="ghost" size="sm" onClick={() => setShowAddForm(false)}>
                        Annuleren
                      </Button>
                      <Button size="sm" onClick={handleAddBalance} disabled={saving}>
                        {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                        Toevoegen
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Balances list */}
              {loading ? (
                <div className="py-10 text-center text-muted-foreground flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Verlofsaldi laden...
                </div>
              ) : balances.length === 0 ? (
                <div className="py-10 text-center text-muted-foreground rounded-lg border border-dashed">
                  Nog geen verlofsaldi ingesteld voor {selectedYear}.
                </div>
              ) : (
                <div className="space-y-3">
                  {balances.map((balance) => {
                    const totalDays = balance.annual_allowance + balance.carried_over;
                    const remainingDays = totalDays - balance.used_days;
                    const usedPct =
                      totalDays > 0
                        ? Math.min(100, Math.max(0, Math.round((balance.used_days / totalDays) * 100)))
                        : 0;

                    return (
                      <Card key={balance.id} className="border-border/80">
                        <CardContent className="py-4 space-y-3">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <div
                                className="w-3.5 h-3.5 rounded-full shrink-0"
                                style={{ backgroundColor: balance.time_off_type?.color || "#004B86" }}
                              />
                              <span className="font-semibold">
                                {balance.time_off_type?.name || "Onbekend verloftype"}
                              </span>
                            </div>

                            {editingId === balance.id ? (
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => handleUpdateBalance(balance.id)}
                                  disabled={saving}
                                  title="Opslaan"
                                  aria-label="Verlofsaldo opslaan"
                                >
                                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => setEditingId(null)}
                                  title="Annuleren"
                                  aria-label="Bewerken annuleren"
                                >
                                  <X className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8"
                                  onClick={() => startEdit(balance)}
                                  title="Saldo bewerken"
                                  aria-label="Verlofsaldo bewerken"
                                >
                                  <Edit2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:text-destructive"
                                  onClick={() => setBalanceToDelete(balance)}
                                  title="Saldo verwijderen"
                                  aria-label="Verlofsaldo verwijderen"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </Button>
                              </div>
                            )}
                          </div>

                          {editingId === balance.id ? (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                              <div className="space-y-1">
                                <Label className="text-xs">Jaartoekenning (dagen)</Label>
                                <Input
                                  type="number"
                                  value={editForm.annual_allowance}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({
                                      ...prev,
                                      annual_allowance: parseFloat(e.target.value) || 0,
                                    }))
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Meegenomen (dagen)</Label>
                                <Input
                                  type="number"
                                  value={editForm.carried_over}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({
                                      ...prev,
                                      carried_over: parseFloat(e.target.value) || 0,
                                    }))
                                  }
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-xs">Opbouw / maand</Label>
                                <Input
                                  type="number"
                                  step="0.1"
                                  value={editForm.accrual_rate}
                                  onChange={(e) =>
                                    setEditForm((prev) => ({
                                      ...prev,
                                      accrual_rate: parseFloat(e.target.value) || 0,
                                    }))
                                  }
                                />
                              </div>
                            </div>
                          ) : (
                            <>
                              <Progress value={usedPct} className="h-1.5" />
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                                <div>
                                  <span className="text-muted-foreground block">Totaal budget</span>
                                  <span className="font-semibold text-sm tabular-nums">
                                    {totalDays} dagen
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block">Opgenomen</span>
                                  <span className="font-semibold text-sm tabular-nums">
                                    {balance.used_days} dagen
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block">Resterend</span>
                                  <span
                                    className={`font-bold text-sm tabular-nums ${
                                      remainingDays < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"
                                    }`}
                                  >
                                    {remainingDays} dagen
                                  </span>
                                </div>
                                <div>
                                  <span className="text-muted-foreground block">Opbouw</span>
                                  <span className="font-semibold text-sm tabular-nums">
                                    {balance.accrual_rate ?? 0} / mnd
                                  </span>
                                </div>
                              </div>
                            </>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}
    </>
  );

  return (
    <>
      {inline ? (
        body
      ) : (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Verlofsaldi — {employee?.full_name || employee?.email || "Medewerker"}
            </DialogTitle>
            <DialogDescription>
              Beheer het jaarlijkse verlofbudget, meegenomen dagen en opbouw per maand.
            </DialogDescription>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
      )}

      <AlertDialog
        open={!!balanceToDelete}
        onOpenChange={(nextOpen) => !nextOpen && setBalanceToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Verlofsaldo verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je het saldo voor{" "}
              <strong>{balanceToDelete?.time_off_type?.name || "dit verloftype"}</strong> ({selectedYear})
              wilt verwijderen?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteBalanceConfirm}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
