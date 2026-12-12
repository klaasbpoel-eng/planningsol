import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Factory, KeyRound, Loader2, RefreshCw, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AppRole } from "@/hooks/useUserPermissions";
import { STANDARD_ROLES, STANDARD_ROLE_LABELS, type CustomRole } from "@/lib/customRoles";
import { loadCustomRoleConfig } from "@/lib/customRoleStore";
import { generateStartPassword, validateNewAccount } from "@/lib/employeeAccounts";
import { createAccountForEmployee, resetUserPasswordAsAdmin } from "@/lib/employeeAccountClient";

export interface AccountTarget {
  id: string;
  full_name: string | null;
  email: string | null;
  production_location?: "sol_emmen" | "sol_tilburg" | null;
  department?: string | null;
  job_title?: string | null;
}

interface CreateAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Employee to give an account; leave empty to add a new person with an account (or choose an unlinked profile). */
  employee: AccountTarget | null;
  /** Optional list of existing profiles without an account so the admin can quickly pick one. */
  unlinkedEmployees?: AccountTarget[];
  onCreated: () => void;
}

interface Done {
  name: string;
  email: string;
  password: string;
  roleLabel: string;
  needsConfirmation: boolean;
}

export function CreateAccountDialog({
  open,
  onOpenChange,
  employee,
  unlinkedEmployees = [],
  onCreated,
}: CreateAccountDialogProps) {
  const [selectedProfileId, setSelectedProfileId] = useState<string>("__new__");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleChoice, setRoleChoice] = useState<string>("std:user");
  const [customRoles, setCustomRoles] = useState<CustomRole[]>([]);
  const [productionLocation, setProductionLocation] = useState<string>("none");
  const [department, setDepartment] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedProfileId(employee?.id ?? "__new__");
    setFullName(employee?.full_name ?? "");
    setEmail(employee?.email ?? "");
    setPassword(generateStartPassword());
    setRoleChoice("std:user");
    setProductionLocation(employee?.production_location ?? "none");
    setDepartment(employee?.department ?? "");
    setJobTitle(employee?.job_title ?? "");
    setError(null);
    setDone(null);

    loadCustomRoleConfig()
      .then((cfg) => setCustomRoles(cfg.roles || []))
      .catch(() => setCustomRoles([]));
  }, [open, employee]);

  const handleSelectExistingProfile = (value: string) => {
    setSelectedProfileId(value);
    if (value === "__new__") {
      setFullName("");
      setEmail("");
      setProductionLocation("none");
      setDepartment("");
      setJobTitle("");
      return;
    }
    const match = unlinkedEmployees.find((emp) => emp.id === value);
    if (match) {
      setFullName(match.full_name ?? "");
      setEmail(match.email ?? "");
      setProductionLocation(match.production_location ?? "none");
      setDepartment(match.department ?? "");
      setJobTitle(match.job_title ?? "");
    }
  };

  const resolvedRole = useMemo((): {
    baseRole: AppRole;
    customRoleId: string | null;
    label: string;
  } => {
    if (roleChoice.startsWith("custom:")) {
      const id = roleChoice.slice(7);
      const found = customRoles.find((r) => r.id === id);
      if (found) {
        return {
          baseRole: found.baseRole,
          customRoleId: found.id,
          label: `${found.name} (${STANDARD_ROLE_LABELS[found.baseRole]})`,
        };
      }
    }
    const std = (roleChoice.startsWith("std:") ? roleChoice.slice(4) : roleChoice) as AppRole;
    const validStd = STANDARD_ROLES.includes(std) ? std : "user";
    return {
      baseRole: validStd,
      customRoleId: null,
      label: STANDARD_ROLE_LABELS[validStd],
    };
  }, [roleChoice, customRoles]);

  const effectiveProfileId =
    employee?.id ?? (selectedProfileId !== "__new__" ? selectedProfileId : null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const prodLoc: "sol_emmen" | "sol_tilburg" | null =
      productionLocation === "sol_emmen" || productionLocation === "sol_tilburg"
        ? productionLocation
        : null;

    const input = {
      profileId: effectiveProfileId,
      fullName,
      email,
      password,
      role: resolvedRole.baseRole,
      customRoleId: resolvedRole.customRoleId,
      productionLocation: prodLoc,
      department: department.trim() || null,
      jobTitle: jobTitle.trim() || null,
    };

    const problem = validateNewAccount(input);
    if (problem) {
      setError(problem);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const result = await createAccountForEmployee(input);
      setDone({
        name: fullName.trim(),
        email: email.trim().toLowerCase(),
        password,
        roleLabel: resolvedRole.label,
        needsConfirmation: result.needsConfirmation,
      });
      toast.success(`Gebruikersaccount voor ${fullName.trim()} is direct geactiveerd`);
      onCreated();
    } catch (err: any) {
      setError(err?.message ?? "Het account kon niet worden aangemaakt.");
    } finally {
      setSaving(false);
    }
  };

  const copyLogin = async () => {
    if (!done) return;
    try {
      await navigator.clipboard.writeText(
        `SOL Planner inloggegevens\nNaam: ${done.name}\nE-mail: ${done.email}\nWachtwoord: ${done.password}\nRol: ${done.roleLabel}`
      );
      toast.success("Inloggegevens gekopieerd naar klembord");
    } catch {
      toast.error("Kopiëren lukte niet. Selecteer de gegevens en kopieer ze handmatig.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <Check className="h-5 w-5" />
                Gebruikersaccount aangemaakt
              </DialogTitle>
              <DialogDescription>
                {done.needsConfirmation
                  ? `${done.name} ontvangt een bevestigingsmail op ${done.email} en kan daarna inloggen met onderstaande gegevens.`
                  : `${done.name} is direct geactiveerd en kan meteen inloggen zonder bevestigingsmail.`}
              </DialogDescription>
            </DialogHeader>

            <div
              className="rounded-lg border border-primary/20 bg-muted/40 p-3.5 font-mono text-sm space-y-1.5 select-text"
              aria-label="Inloggegevens"
            >
              <div>
                <span className="text-muted-foreground">E-mail: </span>
                <span className="font-semibold">{done.email}</span>
              </div>
              <div>
                <span className="text-muted-foreground">Wachtwoord: </span>
                <span className="font-semibold">{done.password}</span>
              </div>
              <div className="pt-1 text-xs font-sans text-muted-foreground">
                Toegewezen rol: <strong className="text-foreground">{done.roleLabel}</strong>
              </div>
            </div>

            <p className="text-xs text-muted-foreground">
              Bewaar of deel dit wachtwoord veilig — na het sluiten is het wachtwoord niet meer zichtbaar (als beheerder kun je altijd een nieuw wachtwoord instellen).
            </p>

            <DialogFooter className="gap-2 sm:justify-between">
              <Button variant="outline" onClick={copyLogin} className="gap-2">
                <Copy className="h-4 w-4" />
                Inloggegevens kopiëren
              </Button>
              <Button onClick={() => onOpenChange(false)}>Sluiten</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <UserPlus className="h-5 w-5 text-primary" />
                {employee ? "Inlogaccount koppelen" : "Gebruiker met account toevoegen"}
              </DialogTitle>
              <DialogDescription>
                {employee
                  ? `Maak een direct actief gebruikersaccount aan voor ${employee.full_name || employee.email || "deze medewerker"}.`
                  : "Voeg een nieuwe gebruiker toe (of kies een bestaande medewerker zonder account) die direct kan inloggen."}
              </DialogDescription>
            </DialogHeader>

            {!employee && unlinkedEmployees.length > 0 && (
              <div className="space-y-1.5 rounded-lg border border-primary/15 bg-primary/[0.03] p-3">
                <Label htmlFor="account-existing-profile" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Persoon selecteren
                </Label>
                <Select value={selectedProfileId} onValueChange={handleSelectExistingProfile}>
                  <SelectTrigger id="account-existing-profile" className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__new__">+ Nieuwe persoon toevoegen</SelectItem>
                    <SelectGroup>
                      <SelectLabel>Bestaande medewerkers zonder account ({unlinkedEmployees.length})</SelectLabel>
                      {unlinkedEmployees.map((emp) => (
                        <SelectItem key={emp.id} value={emp.id}>
                          {emp.full_name || emp.email || "Onbekend"}
                          {emp.email ? ` (${emp.email})` : ""}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="account-naam">
                  Naam <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="account-naam"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="bijv. Jan Jansen"
                  autoComplete="off"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-email">
                  E-mail (gebruikersnaam) <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="account-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="naam@solnederland.nl"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="account-rol" className="flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Rol &amp; Rechten
                </Label>
                <Select value={roleChoice} onValueChange={setRoleChoice}>
                  <SelectTrigger id="account-rol">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      <SelectLabel>Standaardrollen</SelectLabel>
                      {STANDARD_ROLES.map((r) => (
                        <SelectItem key={r} value={`std:${r}`}>
                          {STANDARD_ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                    {customRoles.length > 0 && (
                      <SelectGroup>
                        <SelectLabel>Eigen rollen</SelectLabel>
                        {customRoles.map((cr) => (
                          <SelectItem key={cr.id} value={`custom:${cr.id}`}>
                            {cr.name} ({STANDARD_ROLE_LABELS[cr.baseRole]})
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    )}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="account-locatie" className="flex items-center gap-1.5">
                  <Factory className="h-3.5 w-3.5 text-primary" />
                  Productielocatie
                </Label>
                <Select value={productionLocation} onValueChange={setProductionLocation}>
                  <SelectTrigger id="account-locatie">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Alle locaties</SelectItem>
                    <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
                    <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {!employee && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="account-afdeling">Afdeling (optioneel)</Label>
                  <Input
                    id="account-afdeling"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    placeholder="bijv. Productie of Logistiek"
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="account-functie">Functie (optioneel)</Label>
                  <Input
                    id="account-functie"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    placeholder="bijv. Vuloperator"
                    autoComplete="off"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="account-wachtwoord">
                Startwachtwoord <span className="text-destructive">*</span>
              </Label>
              <div className="flex gap-2">
                <Input
                  id="account-wachtwoord"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="font-mono"
                  autoComplete="new-password"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Nieuw wachtwoord maken"
                  title="Genereer nieuw startwachtwoord"
                  onClick={() => setPassword(generateStartPassword())}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Minimaal 8 tekens. Je kunt het gegenereerde wachtwoord gebruiken of zelf een wachtwoord invullen.
              </p>
            </div>

            {error && (
              <p role="alert" className="text-sm text-destructive font-medium">
                {error}
              </p>
            )}

            <DialogFooter className="pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Annuleren
              </Button>
              <Button type="submit" disabled={saving} className="gap-2">
                {saving ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <KeyRound className="h-4 w-4" />
                )}
                Account aanmaken
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ResetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: { userId: string; name: string; email: string } | null;
}

export function ResetPasswordDialog({ open, onOpenChange, target }: ResetPasswordDialogProps) {
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedPassword, setSavedPassword] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setPassword(generateStartPassword());
    setError(null);
    setSavedPassword(null);
  }, [open, target]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setSaving(true);
    setError(null);
    try {
      await resetUserPasswordAsAdmin(target.userId, password);
      setSavedPassword(password);
      toast.success(`Nieuw wachtwoord ingesteld voor ${target.name}`);
    } catch (err: any) {
      setError(err?.message ?? "Wachtwoord kon niet worden gewijzigd.");
    } finally {
      setSaving(false);
    }
  };

  const copyNewCredentials = async () => {
    if (!target || !savedPassword) return;
    try {
      await navigator.clipboard.writeText(
        `SOL Planner inloggegevens\nE-mail: ${target.email}\nNieuw wachtwoord: ${savedPassword}`
      );
      toast.success("Nieuwe inloggegevens gekopieerd");
    } catch {
      toast.error("Kopiëren lukte niet.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !saving && onOpenChange(next)}>
      <DialogContent className="sm:max-w-md">
        {savedPassword && target ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
                <Check className="h-5 w-5" />
                Wachtwoord bijgewerkt
              </DialogTitle>
              <DialogDescription>
                {target.name} kan direct inloggen met dit nieuwe wachtwoord.
              </DialogDescription>
            </DialogHeader>
            <div className="rounded-lg border bg-muted/40 p-3 font-mono text-sm space-y-1 select-text">
              <div>E-mail: {target.email}</div>
              <div>Wachtwoord: {savedPassword}</div>
            </div>
            <DialogFooter className="gap-2">
              <Button variant="outline" onClick={copyNewCredentials} className="gap-2">
                <Copy className="h-4 w-4" />
                Kopiëren
              </Button>
              <Button onClick={() => onOpenChange(false)}>Sluiten</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-primary" />
                Wachtwoord opnieuw instellen
              </DialogTitle>
              <DialogDescription>
                Stel een nieuw wachtwoord in voor{" "}
                <strong>{target?.name || target?.email}</strong>.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="reset-wachtwoord">Nieuw wachtwoord</Label>
              <div className="flex gap-2">
                <Input
                  id="reset-wachtwoord"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="font-mono"
                  autoComplete="new-password"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Genereer wachtwoord"
                  onClick={() => setPassword(generateStartPassword())}
                >
                  <RefreshCw className="h-4 w-4" />
                </Button>
              </div>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
                Annuleren
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Wachtwoord opslaan
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
