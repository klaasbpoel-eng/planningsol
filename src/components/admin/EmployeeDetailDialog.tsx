import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CalendarIcon,
  Loader2,
  User,
  Briefcase,
  Phone,
  MapPin,
  Heart,
  UserPlus,
  Factory,
} from "lucide-react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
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

interface EmployeeDetailDialogProps {
  employee: Profile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdate: () => void;
  allEmployees: Profile[];
  mode?: "edit" | "create";
}

const initialFormData = {
  full_name: "",
  email: "",
  department: "",
  job_title: "",
  phone: "",
  hire_date: undefined as Date | undefined,
  manager_id: "",
  location: "",
  employment_type: "full-time",
  date_of_birth: undefined as Date | undefined,
  address: "",
  emergency_contact_name: "",
  emergency_contact_phone: "",
  production_location: "" as string,
};

export function EmployeeDetailDialog({
  employee,
  open,
  onOpenChange,
  onUpdate,
  allEmployees,
  mode = "edit",
}: EmployeeDetailDialogProps) {
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState(initialFormData);

  const isCreateMode = mode === "create";
  const canEditEmail = isCreateMode || !employee?.user_id;

  useEffect(() => {
    if (open) {
      if (isCreateMode) {
        setFormData(initialFormData);
      } else if (employee) {
        setFormData({
          full_name: employee.full_name || "",
          email: employee.email || "",
          department: employee.department || "",
          job_title: employee.job_title || "",
          phone: employee.phone || "",
          hire_date: employee.hire_date ? new Date(employee.hire_date) : undefined,
          manager_id: employee.manager_id || "",
          location: employee.location || "",
          employment_type: employee.employment_type || "full-time",
          date_of_birth: employee.date_of_birth ? new Date(employee.date_of_birth) : undefined,
          address: employee.address || "",
          emergency_contact_name: employee.emergency_contact_name || "",
          emergency_contact_phone: employee.emergency_contact_phone || "",
          production_location: employee.production_location || "",
        });
      }
    }
  }, [employee, open, isCreateMode]);

  const handleSave = async () => {
    setSaving(true);
    try {
      if (isCreateMode) {
        if (!formData.full_name.trim()) {
          toast.error("Volledige naam is verplicht");
          setSaving(false);
          return;
        }
        if (!formData.email.trim()) {
          toast.error("E-mailadres is verplicht");
          setSaving(false);
          return;
        }

        const normalizedEmail = formData.email.trim().toLowerCase();
        const { data: existingProfile } = await supabase
          .from("profiles")
          .select("id")
          .eq("email", normalizedEmail)
          .maybeSingle();

        if (existingProfile) {
          toast.error("Er bestaat al een medewerker met dit e-mailadres");
          setSaving(false);
          return;
        }

        const productionLoc = formData.production_location as "sol_emmen" | "sol_tilburg" | null;
        const { error } = await supabase.from("profiles").insert({
          full_name: formData.full_name.trim(),
          email: normalizedEmail,
          department: formData.department || null,
          job_title: formData.job_title || null,
          phone: formData.phone || null,
          hire_date: formData.hire_date ? format(formData.hire_date, "yyyy-MM-dd") : null,
          manager_id: formData.manager_id || null,
          location: formData.location || null,
          employment_type: formData.employment_type || "full-time",
          date_of_birth: formData.date_of_birth ? format(formData.date_of_birth, "yyyy-MM-dd") : null,
          address: formData.address || null,
          emergency_contact_name: formData.emergency_contact_name || null,
          emergency_contact_phone: formData.emergency_contact_phone || null,
          production_location: productionLoc || null,
        });

        if (error) throw error;
        toast.success("Medewerker succesvol toegevoegd");
      } else {
        if (!employee) return;

        const updateProductionLoc = formData.production_location as "sol_emmen" | "sol_tilburg" | null;
        const updatePayload: Record<string, any> = {
          full_name: formData.full_name.trim() || null,
          department: formData.department || null,
          job_title: formData.job_title || null,
          phone: formData.phone || null,
          hire_date: formData.hire_date ? format(formData.hire_date, "yyyy-MM-dd") : null,
          manager_id: formData.manager_id || null,
          location: formData.location || null,
          employment_type: formData.employment_type || "full-time",
          date_of_birth: formData.date_of_birth ? format(formData.date_of_birth, "yyyy-MM-dd") : null,
          address: formData.address || null,
          emergency_contact_name: formData.emergency_contact_name || null,
          emergency_contact_phone: formData.emergency_contact_phone || null,
          production_location: updateProductionLoc || null,
        };

        if (canEditEmail && formData.email.trim()) {
          updatePayload.email = formData.email.trim().toLowerCase();
        }

        const { error } = await supabase
          .from("profiles")
          .update(updatePayload)
          .eq("id", employee.id);

        if (error) throw error;
        toast.success("Medewerkergegevens bijgewerkt");
      }

      onUpdate();
      onOpenChange(false);
    } catch (error: any) {
      toast.error(error.message || "Fout bij opslaan van medewerker");
    } finally {
      setSaving(false);
    }
  };

  // Exclude only the employee's own profile record (works for profiles with or without user_id)
  const managers = allEmployees.filter((e) => e.id !== employee?.id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isCreateMode ? (
              <>
                <UserPlus className="h-5 w-5 text-primary" />
                Nieuwe medewerker toevoegen
              </>
            ) : (
              <>
                <User className="h-5 w-5 text-primary" />
                Medewerkergegevens bewerken
              </>
            )}
          </DialogTitle>
          <DialogDescription>
            {isCreateMode
              ? "Voeg een profiel toe voor planning, verlof en taaktoewijzing."
              : `Werk profiel-, functie- en locatiegegevens bij voor ${employee?.full_name || employee?.email || "deze medewerker"}.`}
          </DialogDescription>
        </DialogHeader>

        <Tabs defaultValue="basic" className="w-full">
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="basic" className="gap-1.5">
              <User className="h-4 w-4" />
              Algemeen
            </TabsTrigger>
            <TabsTrigger value="work" className="gap-1.5">
              <Briefcase className="h-4 w-4" />
              Werk &amp; Locatie
            </TabsTrigger>
            <TabsTrigger value="personal" className="gap-1.5">
              <Heart className="h-4 w-4" />
              Persoonlijk &amp; ICE
            </TabsTrigger>
          </TabsList>

          <TabsContent value="basic" className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="full_name">
                  Volledige naam {isCreateMode && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  id="full_name"
                  value={formData.full_name}
                  onChange={(e) => setFormData((prev) => ({ ...prev, full_name: e.target.value }))}
                  placeholder="bijv. Jan Jansen"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">
                  E-mailadres {isCreateMode && <span className="text-destructive">*</span>}
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData((prev) => ({ ...prev, email: e.target.value }))}
                  disabled={!canEditEmail}
                  className={!canEditEmail ? "bg-muted" : ""}
                  placeholder="jan.jansen@solgroup.com"
                />
                {!canEditEmail && (
                  <p className="text-[11px] text-muted-foreground">
                    Gekoppeld aan een actief inlogaccount.
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Telefoonnummer</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="phone"
                    value={formData.phone}
                    onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                    placeholder="+31 6 12345678"
                    className="pl-10"
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">Standplaats</Label>
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="location"
                    value={formData.location}
                    onChange={(e) => setFormData((prev) => ({ ...prev, location: e.target.value }))}
                    placeholder="SOL Tilburg of SOL Emmen"
                    className="pl-10"
                  />
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="work" className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="department">Afdeling</Label>
                <Input
                  id="department"
                  value={formData.department}
                  onChange={(e) => setFormData((prev) => ({ ...prev, department: e.target.value }))}
                  placeholder="bijv. Productie, Logistiek of Kwaliteit"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="job_title">Functietitel</Label>
                <Input
                  id="job_title"
                  value={formData.job_title}
                  onChange={(e) => setFormData((prev) => ({ ...prev, job_title: e.target.value }))}
                  placeholder="bijv. Vuloperator of Teamleider"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Datum in dienst</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !formData.hire_date && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {formData.hire_date
                        ? format(formData.hire_date, "d MMM yyyy", { locale: nl })
                        : "Selecteer datum"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 z-50 bg-popover" align="start">
                    <Calendar
                      mode="single"
                      selected={formData.hire_date}
                      onSelect={(date) => setFormData((prev) => ({ ...prev, hire_date: date }))}
                      locale={nl}
                      initialFocus
                      className="pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
              </div>
              <div className="space-y-2">
                <Label>Dienstverband</Label>
                <Select
                  value={formData.employment_type}
                  onValueChange={(value) =>
                    setFormData((prev) => ({ ...prev, employment_type: value }))
                  }
                >
                  <SelectTrigger className="bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-popover z-50">
                    <SelectItem value="full-time">Voltijd</SelectItem>
                    <SelectItem value="part-time">Deeltijd</SelectItem>
                    <SelectItem value="contract">Contract / Inhuur</SelectItem>
                    <SelectItem value="intern">Stagiair</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label>Leidinggevende</Label>
              <Select
                value={formData.manager_id || "none"}
                onValueChange={(value) =>
                  setFormData((prev) => ({ ...prev, manager_id: value === "none" ? "" : value }))
                }
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Selecteer leidinggevende" />
                </SelectTrigger>
                <SelectContent className="bg-popover z-50">
                  <SelectItem value="none">Geen leidinggevende ingesteld</SelectItem>
                  {managers.map((mgr) => (
                    <SelectItem key={mgr.id} value={mgr.id}>
                      {mgr.full_name || mgr.email || "Onbekend"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Factory className="h-4 w-4 text-primary" />
                Productielocatie (voor operators &amp; supervisors)
              </Label>
              <Select
                value={formData.production_location || "none"}
                onValueChange={(value) =>
                  setFormData((prev) => ({
                    ...prev,
                    production_location: value === "none" ? "" : value,
                  }))
                }
              >
                <SelectTrigger className="bg-background">
                  <SelectValue placeholder="Geen beperking (alle locaties)" />
                </SelectTrigger>
                <SelectContent className="bg-popover z-50">
                  <SelectItem value="none">Geen beperking (alle locaties)</SelectItem>
                  <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
                  <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Operators en supervisors zien standaard de orders van hun toegewezen locatie. Laat op &ldquo;Geen beperking&rdquo; staan voor toegang tot beide vestigingen.
              </p>
            </div>
          </TabsContent>

          <TabsContent value="personal" className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Geboortedatum</Label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !formData.date_of_birth && "text-muted-foreground"
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {formData.date_of_birth
                        ? format(formData.date_of_birth, "d MMM yyyy", { locale: nl })
                        : "Selecteer geboortedatum"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0 z-50 bg-popover" align="start">
                    <Calendar
                      mode="single"
                      selected={formData.date_of_birth}
                      onSelect={(date) =>
                        setFormData((prev) => ({ ...prev, date_of_birth: date }))
                      }
                      locale={nl}
                      initialFocus
                      className="pointer-events-auto"
                      captionLayout="dropdown-buttons"
                      fromYear={1950}
                      toYear={new Date().getFullYear()}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="address">Woonadres</Label>
              <Input
                id="address"
                value={formData.address}
                onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                placeholder="Straat en huisnummer, Postcode Plaats"
              />
            </div>

            <div className="border-t pt-4 mt-4">
              <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
                <Heart className="h-4 w-4 text-destructive" />
                Contactpersoon bij noodgevallen (ICE)
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="emergency_contact_name">Naam contactpersoon</Label>
                  <Input
                    id="emergency_contact_name"
                    value={formData.emergency_contact_name}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, emergency_contact_name: e.target.value }))
                    }
                    placeholder="Naam partner / familielid"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergency_contact_phone">Telefoonnummer ICE</Label>
                  <Input
                    id="emergency_contact_phone"
                    value={formData.emergency_contact_phone}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, emergency_contact_phone: e.target.value }))
                    }
                    placeholder="+31 6 12345678"
                  />
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        <div className="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Annuleren
          </Button>
          <Button onClick={handleSave} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            {isCreateMode ? "Medewerker toevoegen" : "Wijzigingen opslaan"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
