import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { SignaturePad } from "./SignaturePad";
import { exportEquipmentChecklistPdf } from "@/lib/pdf/equipmentChecklistPdf";
import {
  BUNDLE_CHECKS,
  BUNDLE_FOOTNOTES,
  CHECKLIST_DOC_CODE,
  CHECKLIST_DOC_REVISION_DATE,
  CHECKLIST_DOC_TITLE,
  CHECKLIST_LOCATIONS,
  CHECKLIST_TABLE,
  CYLINDER_CHECKS,
  CYLINDER_CONDITION_OPTIONS,
  CYLINDER_FOOTNOTES,
  PRODUCT_CATEGORY_OPTIONS,
  VALVE_CAP_OPTIONS,
  VALVE_CHECKS,
  VALVE_CONDITION_OPTIONS,
  VALVE_FOOTNOTES,
  VALVE_OPERATION_OPTIONS,
  VALVE_TYPE_OPTIONS,
  checklistToPayload,
  countNonConform,
  createEmptyChecklist,
  todayIsoDate,
  toggleArrayValue,
  validateChecklist,
  type CheckDefinition,
  type ChecklistLocation,
  type EquipmentChecklist,
  type FindingValue,
  type FindingsMap,
  type QcDecision,
} from "@/lib/equipmentChecklist";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: EquipmentChecklist | null;
  defaultLocation: ChecklistLocation;
  currentUserId: string;
  currentUserEmail?: string;
  canEdit: boolean;
  canFinalize: boolean;
  onSaved: () => void;
}

function ToggleChip({
  active,
  disabled,
  label,
  onClick,
  tone = "default",
}: {
  active: boolean;
  disabled?: boolean;
  label: string;
  onClick: () => void;
  tone?: "default" | "conform" | "niet_conform" | "nvt";
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "min-h-[40px] px-3 py-1.5 rounded-md border text-sm font-medium transition-colors whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed",
        !active && "bg-background hover:bg-muted text-foreground border-input",
        active && tone === "default" && "bg-sol-blue text-white border-sol-blue",
        active && tone === "conform" && "bg-emerald-600 text-white border-emerald-600",
        active && tone === "niet_conform" && "bg-red-600 text-white border-red-600",
        active && tone === "nvt" && "bg-slate-600 text-white border-slate-600",
      )}
    >
      {label}
    </button>
  );
}

function CheckSectionCard({
  title,
  serialLabel,
  serialValue,
  onSerialChange,
  checks,
  values,
  onChangeFinding,
  remarks,
  onRemarksChange,
  footnotes,
  disabled,
  inlineHeaderOptions,
}: {
  title: string;
  serialLabel?: string;
  serialValue: string;
  onSerialChange: (v: string) => void;
  checks: CheckDefinition[];
  values: FindingsMap;
  onChangeFinding: (key: string, val: FindingValue) => void;
  remarks: string;
  onRemarksChange: (v: string) => void;
  footnotes: readonly string[];
  disabled: boolean;
  inlineHeaderOptions?: Record<
    string,
    { options: readonly { value: string; label: string }[]; selected: string[]; onToggle: (v: string) => void }
  >;
}) {
  return (
    <section className="rounded-lg border bg-card overflow-hidden">
      <div className="bg-muted/60 px-4 py-3 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <h3 className="font-semibold text-sm text-foreground">{title}</h3>
        <div className="flex items-center gap-2 sm:w-72">
          <Label className="text-xs italic text-muted-foreground whitespace-nowrap shrink-0">
            {serialLabel ?? "Serienummer:"}
          </Label>
          <Input
            value={serialValue}
            disabled={disabled}
            onChange={(e) => onSerialChange(e.target.value)}
            placeholder="Serienummer..."
            className="h-9 bg-background text-base sm:text-sm"
          />
        </div>
      </div>

      <div className="divide-y">
        {checks.map((chk, idx) => {
          const prevGroup = idx > 0 ? checks[idx - 1].group : "";
          const showGroup = chk.group !== prevGroup;
          const current = values?.[chk.key] ?? null;
          const inline = inlineHeaderOptions?.[chk.key];

          return (
            <div key={chk.key} className="px-4 py-2.5 space-y-2">
              {showGroup && (
                <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {chk.group}
                </div>
              )}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                <div className="flex flex-col gap-1.5 min-w-0">
                  <span className={cn("text-sm text-foreground", chk.italic && "italic")}>
                    {chk.label}
                  </span>
                  {inline && (
                    <div className="flex flex-wrap gap-1.5">
                      {inline.options.map((opt) => (
                        <ToggleChip
                          key={opt.value}
                          label={opt.label}
                          active={inline.selected.includes(opt.value)}
                          disabled={disabled}
                          onClick={() => inline.onToggle(opt.value)}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5 shrink-0">
                  <ToggleChip
                    label="Conform"
                    tone="conform"
                    active={current === "conform"}
                    disabled={disabled}
                    onClick={() => onChangeFinding(chk.key, current === "conform" ? null : "conform")}
                  />
                  <ToggleChip
                    label="Niet conform"
                    tone="niet_conform"
                    active={current === "niet_conform"}
                    disabled={disabled}
                    onClick={() =>
                      onChangeFinding(chk.key, current === "niet_conform" ? null : "niet_conform")
                    }
                  />
                  {chk.allowNvt && (
                    <ToggleChip
                      label={chk.nvtLabel ?? "N.v.t."}
                      tone="nvt"
                      active={current === "nvt"}
                      disabled={disabled}
                      onClick={() => onChangeFinding(chk.key, current === "nvt" ? null : "nvt")}
                    />
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="border-t bg-muted/20 px-4 py-3 space-y-2">
        <Label className="text-xs font-medium text-muted-foreground">Opmerkingen</Label>
        <Textarea
          value={remarks}
          disabled={disabled}
          onChange={(e) => onRemarksChange(e.target.value)}
          placeholder="Eventuele opmerkingen of afwijkingen..."
          rows={2}
          className="bg-background text-base sm:text-sm"
        />
        <div className="space-y-0.5 text-[11px] text-muted-foreground">
          {footnotes.map((fn) => (
            <p key={fn}>{fn}</p>
          ))}
        </div>
      </div>
    </section>
  );
}

export function EquipmentChecklistDialog({
  open,
  onOpenChange,
  existing,
  defaultLocation,
  currentUserId,
  currentUserEmail,
  canEdit,
  canFinalize,
  onSaved,
}: Props) {
  const [form, setForm] = useState<EquipmentChecklist>(() =>
    createEmptyChecklist(defaultLocation, currentUserEmail ?? ""),
  );
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (existing) {
      setForm({
        ...existing,
        product_categories: [...existing.product_categories],
        cylinder_conditions: [...existing.cylinder_conditions],
        valve_conditions: [...existing.valve_conditions],
        valve_types: [...existing.valve_types],
        valve_cap_types: [...existing.valve_cap_types],
        valve_operation_types: [...existing.valve_operation_types],
        cylinder_checks: { ...existing.cylinder_checks },
        bundle_checks: { ...existing.bundle_checks },
        valve_checks: { ...existing.valve_checks },
      });
    } else {
      setForm(createEmptyChecklist(defaultLocation, currentUserEmail ?? ""));
    }
  }, [open, existing, defaultLocation, currentUserEmail]);

  const isFinalized = form.status === "afgerond";
  const readOnly = isFinalized || !canEdit;
  const nonConformCount = countNonConform(form);

  const update = <K extends keyof EquipmentChecklist>(key: K, value: EquipmentChecklist[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const setCheck = (
    section: "cylinder_checks" | "bundle_checks" | "valve_checks",
    key: string,
    val: FindingValue,
  ) => {
    setForm((prev) => ({
      ...prev,
      [section]: {
        ...prev[section],
        [key]: val,
      },
    }));
  };

  const setQcDecision = (decision: QcDecision) => {
    setForm((prev) => ({
      ...prev,
      qc_decision: decision,
      qc_name: prev.qc_name || (currentUserEmail ?? ""),
      qc_date: prev.qc_date || todayIsoDate(),
    }));
  };

  const saveRecord = async (finalize: boolean) => {
    const errMsg = validateChecklist(form, finalize);
    if (errMsg) {
      toast.error(errMsg);
      return;
    }

    try {
      setSaving(true);
      const payload = checklistToPayload(form, { userId: currentUserId, finalize });

      if (form.id) {
        const { error } = await supabase
          .from(CHECKLIST_TABLE as any)
          .update(payload)
          .eq("id", form.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from(CHECKLIST_TABLE as any)
          .insert({
            ...payload,
            created_by: currentUserId,
          });
        if (error) throw error;
      }

      toast.success(
        finalize
          ? `Controle definitief afgerond (${form.qc_decision === "vrijgegeven" ? "Vrijgegeven" : "Afgekeurd"}).`
          : "Controle opgeslagen als concept.",
      );
      setConfirmFinalizeOpen(false);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Error saving equipment checklist:", err);
      toast.error(err?.message || "Opslaan mislukt.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportPdf = async () => {
    try {
      setExporting(true);
      await exportEquipmentChecklistPdf(form);
    } catch (err) {
      console.error("PDF export error:", err);
      toast.error("PDF kon niet worden aangemaakt.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {CHECKLIST_DOC_CODE} · 1/1
              </Badge>
              <span className="text-xs text-muted-foreground">{CHECKLIST_DOC_REVISION_DATE}</span>
              {isFinalized ? (
                <Badge
                  variant="outline"
                  className={cn(
                    "gap-1",
                    form.qc_decision === "vrijgegeven"
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                      : "border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200",
                  )}
                >
                  <Lock className="h-3 w-3" />
                  {form.qc_decision === "vrijgegeven" ? "Vrijgegeven (definitief)" : "Afgekeurd (definitief)"}
                </Badge>
              ) : (
                <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200">
                  Concept
                </Badge>
              )}
              {nonConformCount > 0 && (
                <Badge variant="outline" className="border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200 gap-1">
                  <AlertTriangle className="h-3 w-3" />
                  {nonConformCount} niet conform
                </Badge>
              )}
            </div>
            <DialogTitle className="text-lg">{CHECKLIST_DOC_TITLE}</DialogTitle>
            <DialogDescription>
              {isFinalized
                ? "Dit formulier is definitief afgerond (ALCOA+) en kan alleen nog worden bekeken of als PDF worden gedownload."
                : "Vul de controlepunten digitaal in. Sla tussentijds op als concept of rond definitief af na QC-beoordeling."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-5 py-2">
            {/* Algemene kopgegevens */}
            <section className="rounded-lg border bg-card p-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Vestiging</Label>
                  <Select
                    value={form.location}
                    disabled={readOnly}
                    onValueChange={(v) => update("location", v as ChecklistLocation)}
                  >
                    <SelectTrigger className="h-11 sm:h-10 bg-background text-base sm:text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CHECKLIST_LOCATIONS.map((loc) => (
                        <SelectItem key={loc.value} value={loc.value}>
                          {loc.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Ordernr. SOL NL</Label>
                  <Input
                    value={form.order_number}
                    disabled={readOnly}
                    onChange={(e) => update("order_number", e.target.value)}
                    placeholder="bv. 4500123456"
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Leverancier</Label>
                  <Input
                    value={form.supplier}
                    disabled={readOnly}
                    onChange={(e) => update("supplier", e.target.value)}
                    placeholder="Naam leverancier"
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Datum ontvangst</Label>
                  <Input
                    type="date"
                    value={form.received_date}
                    disabled={readOnly}
                    onChange={(e) => update("received_date", e.target.value)}
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Eigenaar</Label>
                  <Input
                    value={form.owner}
                    disabled={readOnly}
                    onChange={(e) => update("owner", e.target.value)}
                    placeholder="bv. SOL"
                    className="h-11 sm:h-10 text-base sm:text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Aantal (stuks)</Label>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={form.quantity ?? ""}
                      disabled={readOnly}
                      onChange={(e) => {
                        const raw = e.target.value;
                        update("quantity", raw === "" ? null : Number(raw));
                      }}
                      placeholder="0"
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Volume (liter)</Label>
                    <Input
                      value={form.volume_liters}
                      disabled={readOnly}
                      onChange={(e) => update("volume_liters", e.target.value)}
                      placeholder="bv. 50L"
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Cilinders
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {CYLINDER_CONDITION_OPTIONS.map((opt) => (
                      <ToggleChip
                        key={opt.value}
                        label={opt.label}
                        active={form.cylinder_conditions.includes(opt.value)}
                        disabled={readOnly}
                        onClick={() =>
                          update("cylinder_conditions", toggleArrayValue(form.cylinder_conditions, opt.value))
                        }
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Product / gas
                  </Label>
                  <div className="flex flex-wrap gap-1.5">
                    {PRODUCT_CATEGORY_OPTIONS.map((opt) => (
                      <ToggleChip
                        key={opt.value}
                        label={opt.label}
                        active={form.product_categories.includes(opt.value)}
                        disabled={readOnly}
                        onClick={() =>
                          update("product_categories", toggleArrayValue(form.product_categories, opt.value))
                        }
                      />
                    ))}
                  </div>
                </div>

                <div className="space-y-2 md:col-span-2">
                  <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Afsluiters
                  </Label>
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex flex-wrap gap-1.5">
                      {VALVE_CONDITION_OPTIONS.map((opt) => (
                        <ToggleChip
                          key={opt.value}
                          label={opt.label}
                          active={form.valve_conditions.includes(opt.value)}
                          disabled={readOnly}
                          onClick={() =>
                            update("valve_conditions", toggleArrayValue(form.valve_conditions, opt.value))
                          }
                        />
                      ))}
                    </div>
                    <div className="hidden sm:block h-6 w-px bg-border" />
                    <div className="flex flex-wrap gap-1.5">
                      {VALVE_TYPE_OPTIONS.map((opt) => (
                        <ToggleChip
                          key={opt.value}
                          label={opt.label}
                          active={form.valve_types.includes(opt.value)}
                          disabled={readOnly}
                          onClick={() =>
                            update("valve_types", toggleArrayValue(form.valve_types, opt.value))
                          }
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Sectie 1: Cilinders */}
            <CheckSectionCard
              title="Cilinders"
              serialValue={form.cylinder_serial_number}
              onSerialChange={(v) => update("cylinder_serial_number", v)}
              checks={CYLINDER_CHECKS}
              values={form.cylinder_checks}
              onChangeFinding={(k, v) => setCheck("cylinder_checks", k, v)}
              remarks={form.cylinder_remarks}
              onRemarksChange={(v) => update("cylinder_remarks", v)}
              footnotes={CYLINDER_FOOTNOTES}
              disabled={readOnly}
            />

            {/* Sectie 2: Bundel */}
            <CheckSectionCard
              title="Bundel"
              serialValue={form.bundle_serial_number}
              onSerialChange={(v) => update("bundle_serial_number", v)}
              checks={BUNDLE_CHECKS}
              values={form.bundle_checks}
              onChangeFinding={(k, v) => setCheck("bundle_checks", k, v)}
              remarks={form.bundle_remarks}
              onRemarksChange={(v) => update("bundle_remarks", v)}
              footnotes={BUNDLE_FOOTNOTES}
              disabled={readOnly}
            />

            {/* Sectie 3: Afsluiters */}
            <CheckSectionCard
              title="Afsluiters"
              serialValue={form.valve_serial_number}
              onSerialChange={(v) => update("valve_serial_number", v)}
              checks={VALVE_CHECKS}
              values={form.valve_checks}
              onChangeFinding={(k, v) => setCheck("valve_checks", k, v)}
              remarks={form.valve_remarks}
              onRemarksChange={(v) => update("valve_remarks", v)}
              footnotes={VALVE_FOOTNOTES}
              disabled={readOnly}
              inlineHeaderOptions={{
                kap: {
                  options: VALVE_CAP_OPTIONS,
                  selected: form.valve_cap_types,
                  onToggle: (v) => update("valve_cap_types", toggleArrayValue(form.valve_cap_types, v)),
                },
                bediening: {
                  options: VALVE_OPERATION_OPTIONS,
                  selected: form.valve_operation_types,
                  onToggle: (v) =>
                    update("valve_operation_types", toggleArrayValue(form.valve_operation_types, v)),
                },
              }}
            />

            {/* Ondertekening controleur & QC */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/60 px-4 py-2.5 border-b">
                  <h3 className="font-semibold text-sm">In te vullen door controleur</h3>
                  <p className="text-xs text-muted-foreground">Uitgevoerd door</p>
                </div>
                <div className="p-4 space-y-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Naam</Label>
                    <Input
                      value={form.inspector_name}
                      disabled={readOnly}
                      onChange={(e) => update("inspector_name", e.target.value)}
                      placeholder="Naam controleur"
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Datum</Label>
                    <Input
                      type="date"
                      value={form.inspector_date}
                      disabled={readOnly}
                      onChange={(e) => update("inspector_date", e.target.value)}
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                  <SignaturePad
                    label="Handtekening controleur"
                    value={form.inspector_signature}
                    disabled={readOnly}
                    onChange={(v) => update("inspector_signature", v)}
                  />
                </div>
              </section>

              <section className="rounded-lg border bg-card overflow-hidden">
                <div className="bg-muted/60 px-4 py-2.5 border-b flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-semibold text-sm">In te vullen door QC</h3>
                    <p className="text-xs text-muted-foreground">Vrijgave / afkeur</p>
                  </div>
                  <ShieldCheck className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={readOnly || !canFinalize}
                      onClick={() => setQcDecision("vrijgegeven")}
                      className={cn(
                        "min-h-[42px] px-3 py-2 rounded-md border text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed",
                        form.qc_decision === "vrijgegeven"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-background hover:bg-muted text-foreground border-input",
                      )}
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      Vrijgegeven
                    </button>
                    <button
                      type="button"
                      disabled={readOnly || !canFinalize}
                      onClick={() => setQcDecision("afgekeurd")}
                      className={cn(
                        "min-h-[42px] px-3 py-2 rounded-md border text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60 disabled:cursor-not-allowed",
                        form.qc_decision === "afgekeurd"
                          ? "bg-red-600 text-white border-red-600"
                          : "bg-background hover:bg-muted text-foreground border-input",
                      )}
                    >
                      <XCircle className="h-4 w-4" />
                      Afgekeurd
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Naam QC</Label>
                    <Input
                      value={form.qc_name}
                      disabled={readOnly || !canFinalize}
                      onChange={(e) => update("qc_name", e.target.value)}
                      placeholder="Naam QC-controleur"
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Datum QC</Label>
                    <Input
                      type="date"
                      value={form.qc_date}
                      disabled={readOnly || !canFinalize}
                      onChange={(e) => update("qc_date", e.target.value)}
                      className="h-11 sm:h-10 text-base sm:text-sm"
                    />
                  </div>
                  <SignaturePad
                    label="Handtekening QC"
                    value={form.qc_signature}
                    disabled={readOnly || !canFinalize}
                    onChange={(v) => update("qc_signature", v)}
                  />
                  {!isFinalized && !canFinalize && (
                    <p className="text-[11px] text-muted-foreground">
                      Alleen een supervisor of admin kan de QC-vrijgave definitief afronden.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-3 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={handleExportPdf}
              disabled={exporting}
              className="gap-1.5 sm:mr-auto"
            >
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              Download PDF
            </Button>

            {!readOnly && (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => saveRecord(false)}
                  className="gap-1.5"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Opslaan als concept
                </Button>
                {canFinalize && (
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={() => {
                      const err = validateChecklist(form, true);
                      if (err) {
                        toast.error(err);
                        return;
                      }
                      setConfirmFinalizeOpen(true);
                    }}
                    className="gap-1.5"
                  >
                    <Lock className="h-4 w-4" />
                    Definitief afronden (QC)
                  </Button>
                )}
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmFinalizeOpen} onOpenChange={setConfirmFinalizeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Formulier definitief afronden?</AlertDialogTitle>
            <AlertDialogDescription>
              Na afronden met QC-oordeel{" "}
              <strong>{form.qc_decision === "vrijgegeven" ? "Vrijgegeven" : "Afgekeurd"}</strong>{" "}
              wordt deze checklist vergrendeld (ALCOA+) en kan deze niet meer worden gewijzigd of verwijderd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={saving}>Annuleren</AlertDialogCancel>
            <AlertDialogAction disabled={saving} onClick={() => saveRecord(true)}>
              {saving ? "Afronden..." : "Bevestigen & vergrendelen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
