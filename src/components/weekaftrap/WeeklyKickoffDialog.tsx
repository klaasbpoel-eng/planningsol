import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  CheckCircle2,
  Circle,
  ClipboardCopy,
  ClipboardList,
  Download,
  ListChecks,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { createToolboxSession, useToolboxes } from "@/hooks/useToolbox";
import { exportWeeklyKickoffPdf } from "@/lib/pdf/weeklyKickoffPdf";
import {
  ACTION_STATUS_LABELS,
  DOCUMENT_REVISION,
  TOPIC_CATEGORIES,
  TOPIC_CATEGORY_MAP,
  addDaysIso,
  buildDocCode,
  createDefaultTopics,
  extractOpenActionsFromPrevious,
  isoWeekAndYear,
  locationLabel,
  makeId,
  validateKickoffForFinalize,
  type KickoffActionStatus,
  type KickoffAttendee,
  type KickoffTopicCategory,
  type ProductionLocationCode,
  type WeeklyKickoff,
  type WeeklyKickoffDraft,
} from "@/lib/weeklyKickoff";

interface ProfileRow {
  id: string;
  user_id: string | null;
  full_name: string | null;
  email: string | null;
  production_location: string | null;
  department: string | null;
  is_approved: boolean | null;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existing: WeeklyKickoff | null;
  allKickoffs: WeeklyKickoff[];
  defaultLocation: ProductionLocationCode;
  currentUserId: string;
  currentUserEmail?: string;
  canManage: boolean;
  onSaved: () => void;
}

type StepKey = "gegevens" | "onderwerpen" | "toolboxen" | "acties" | "aanwezigen";

const STEP_ORDER: { key: StepKey; label: string; shortLabel: string; hint: string; icon: typeof CalendarDays }[] = [
  { key: "gegevens", label: "Gegevens", shortLabel: "Gegevens", hint: "Datum, locatie & voorzitter", icon: CalendarDays },
  { key: "onderwerpen", label: "Onderwerpen", shortLabel: "Onderwerpen", hint: "ISO/GMP-agenda", icon: ClipboardList },
  { key: "toolboxen", label: "Toolboxen", shortLabel: "Toolboxen", hint: "Koppelen aan logboek", icon: BookOpen },
  { key: "acties", label: "Actiepunten", shortLabel: "Acties", hint: "Eigenaar & deadline", icon: ListChecks },
  { key: "aanwezigen", label: "Aanwezigen", shortLabel: "Aanwezigen", hint: "Presentie & gasten", icon: Users },
];

function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function profileMatchesLocation(profile: ProfileRow, loc: ProductionLocationCode): boolean {
  const raw = (profile.production_location || "").toLowerCase();
  if (!raw) return true;
  if (loc === "sol_tilburg") return raw.includes("tilburg");
  return raw.includes("emmen");
}

export function WeeklyKickoffDialog({
  open,
  onOpenChange,
  existing,
  allKickoffs,
  defaultLocation,
  currentUserId,
  currentUserEmail,
  canManage,
  onSaved,
}: Props) {
  const isReadOnly = existing?.status === "finalized" || !canManage;
  const { toolboxes } = useToolboxes(false);
  const publishedToolboxes = useMemo(
    () => toolboxes.filter((t) => t.status === "published"),
    [toolboxes],
  );

  const [profiles, setProfiles] = useState<ProfileRow[]>([]);
  const [showAllLocations, setShowAllLocations] = useState(false);
  const [activeStep, setActiveStep] = useState<StepKey>("gegevens");
  const [isMaximized, setIsMaximized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmFinalizeOpen, setConfirmFinalizeOpen] = useState(false);
  const [selectedToolboxToAdd, setSelectedToolboxToAdd] = useState("");
  const [manualAttendeeName, setManualAttendeeName] = useState("");
  const [attendeeSearch, setAttendeeSearch] = useState("");

  const [draft, setDraft] = useState<WeeklyKickoffDraft>(() =>
    createEmptyDraft(defaultLocation, allKickoffs, currentUserEmail),
  );

  function createEmptyDraft(
    loc: ProductionLocationCode,
    kickoffs: WeeklyKickoff[],
    fallbackChair?: string,
  ): WeeklyKickoffDraft {
    const meetingDate = todayIso();
    const { isoYear, isoWeek } = isoWeekAndYear(meetingDate);
    return {
      doc_code: buildDocCode(loc, isoYear, isoWeek, kickoffs.map((k) => k.doc_code)),
      iso_year: isoYear,
      iso_week: isoWeek,
      meeting_date: meetingDate,
      start_time: "07:30",
      end_time: "08:00",
      location: loc,
      meeting_place: loc === "sol_tilburg" ? "Kantine Tilburg" : "Kantine Emmen",
      chair_profile_id: null,
      chair_name: fallbackChair?.split("@")[0] || "",
      status: "draft",
      document_revision: DOCUMENT_REVISION,
      topics: createDefaultTopics(),
      actions: [],
      toolboxes: [],
      attendees: [],
      remarks: "",
      next_week_date: addDaysIso(meetingDate, 7),
    };
  }

  useEffect(() => {
    if (!open) return;
    setActiveStep("gegevens");
    setSelectedToolboxToAdd("");
    setManualAttendeeName("");
    setAttendeeSearch("");
    setShowAllLocations(false);

    if (existing) {
      setDraft({
        id: existing.id,
        doc_code: existing.doc_code,
        iso_year: existing.iso_year,
        iso_week: existing.iso_week,
        meeting_date: existing.meeting_date,
        start_time: existing.start_time ? existing.start_time.slice(0, 5) : "07:30",
        end_time: existing.end_time ? existing.end_time.slice(0, 5) : "08:00",
        location: existing.location,
        meeting_place: existing.meeting_place ?? "",
        chair_profile_id: existing.chair_profile_id,
        chair_name: existing.chair_name,
        status: existing.status,
        document_revision: existing.document_revision || DOCUMENT_REVISION,
        topics: existing.topics ?? [],
        actions: existing.actions ?? [],
        toolboxes: existing.toolboxes ?? [],
        attendees: existing.attendees ?? [],
        remarks: existing.remarks ?? "",
        next_week_date: existing.next_week_date ?? addDaysIso(existing.meeting_date, 7),
      });
    } else {
      setDraft(createEmptyDraft(defaultLocation, allKickoffs, currentUserEmail));
    }
  }, [open, existing, defaultLocation]);

  // Laad alle medewerkers (ook medewerkers zonder goedgekeurd inlogaccount, gelijk aan Beheer -> Medewerkers)
  useEffect(() => {
    if (!open) return;
    supabase
      .from("profiles" as any)
      .select("id, user_id, full_name, email, production_location, department, is_approved")
      .order("full_name", { ascending: true })
      .then(({ data, error }) => {
        if (error) {
          console.error("Error loading profiles:", error);
          toast.error("Kon de personeelslijst niet laden.");
          return;
        }
        if (!data) return;
        const rows = data as unknown as ProfileRow[];
        setProfiles(rows);

        if (!existing) {
          const me = rows.find((p) => p.user_id === currentUserId);
          setDraft((prev) => {
            const chairName = prev.chair_name || me?.full_name || currentUserEmail || "";
            const chairProfileId = prev.chair_profile_id || me?.id || null;
            if (prev.attendees.length > 0) {
              return { ...prev, chair_name: chairName, chair_profile_id: chairProfileId };
            }
            const locAttendees: KickoffAttendee[] = rows
              .filter((p) => profileMatchesLocation(p, prev.location))
              .map((p) => ({
                profile_id: p.id,
                user_id: p.user_id,
                full_name: p.full_name || p.email || "Onbekend",
                department: p.department || null,
                present: true,
                absence_reason: "",
              }));
            return {
              ...prev,
              chair_name: chairName,
              chair_profile_id: chairProfileId,
              attendees: locAttendees,
            };
          });
        }
      });
  }, [open, existing, currentUserId, currentUserEmail]);

  const handleDateChange = (meetingDate: string) => {
    const { isoYear, isoWeek } = isoWeekAndYear(meetingDate);
    setDraft((prev) => ({
      ...prev,
      meeting_date: meetingDate,
      iso_year: isoYear,
      iso_week: isoWeek,
      next_week_date: addDaysIso(meetingDate, 7),
      doc_code: existing
        ? prev.doc_code
        : buildDocCode(prev.location, isoYear, isoWeek, allKickoffs.map((k) => k.doc_code)),
    }));
  };

  const handleLocationChange = (loc: ProductionLocationCode) => {
    setDraft((prev) => {
      const nextCode = existing
        ? prev.doc_code
        : buildDocCode(loc, prev.iso_year, prev.iso_week, allKickoffs.map((k) => k.doc_code));
      const nextAttendees = existing
        ? prev.attendees
        : profiles
            .filter((p) => showAllLocations || profileMatchesLocation(p, loc))
            .map((p) => ({
              profile_id: p.id,
              user_id: p.user_id,
              full_name: p.full_name || p.email || "Onbekend",
              department: p.department || null,
              present: true,
              absence_reason: "",
            }));
      return {
        ...prev,
        location: loc,
        doc_code: nextCode,
        meeting_place: loc === "sol_tilburg" ? "Kantine Tilburg" : "Kantine Emmen",
        attendees: nextAttendees,
      };
    });
  };

  const handleCarryOverActions = () => {
    const carried = extractOpenActionsFromPrevious(allKickoffs, draft.location, existing?.id);
    if (!carried.sourceDocCode) {
      toast.info(`Nog geen eerdere weekaftrap gevonden voor ${locationLabel(draft.location)}.`);
      return;
    }
    if (carried.actions.length === 0) {
      toast.info(`Geen openstaande acties gevonden in ${carried.sourceDocCode}.`);
      return;
    }
    const existingDesc = new Set(draft.actions.map((a) => a.description.trim().toLowerCase()));
    const fresh = carried.actions.filter((a) => !existingDesc.has(a.description.trim().toLowerCase()));
    if (fresh.length === 0) {
      toast.info("Alle openstaande acties van vorige week staan al in deze lijst.");
      return;
    }
    setDraft((prev) => ({ ...prev, actions: [...fresh, ...prev.actions] }));
    toast.success(`${fresh.length} openstaande actie(s) overgenomen uit ${carried.sourceDocCode}.`);
  };

  const handleAddToolbox = () => {
    const tb = publishedToolboxes.find((t) => t.id === selectedToolboxToAdd);
    if (!tb) return;
    if (draft.toolboxes.some((t) => t.toolbox_id === tb.id)) {
      toast.info("Deze toolbox staat al bij deze weekaftrap.");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      toolboxes: [
        ...prev.toolboxes,
        {
          toolbox_id: tb.id,
          title: tb.title,
          duration_minutes: tb.estimated_duration_minutes,
          notes: "",
          sync_to_logbook: true,
          session_id: null,
        },
      ],
    }));
    setSelectedToolboxToAdd("");
  };

  const handleLoadMissingProfiles = (allLocs: boolean) => {
    setShowAllLocations(allLocs);
    if (!allLocs) {
      const allowedIds = new Set(
        profiles.filter((p) => profileMatchesLocation(p, draft.location)).map((p) => p.id),
      );
      setDraft((prev) => ({
        ...prev,
        attendees: prev.attendees.filter((a) => !a.profile_id || allowedIds.has(a.profile_id)),
      }));
      return;
    }
    const existingIds = new Set(draft.attendees.map((a) => a.profile_id).filter(Boolean));
    const additions: KickoffAttendee[] = profiles
      .filter((p) => !existingIds.has(p.id))
      .map((p) => ({
        profile_id: p.id,
        user_id: p.user_id,
        full_name: p.full_name || p.email || "Onbekend",
        department: p.department || null,
        present: false,
        absence_reason: "",
      }));
    if (additions.length > 0) {
      setDraft((prev) => ({ ...prev, attendees: [...prev.attendees, ...additions] }));
      toast.success(`${additions.length} medewerker(s) van andere vestigingen toegevoegd.`);
    } else {
      toast.info("Alle medewerkers staan al in de lijst.");
    }
  };

  const handleAddManualAttendee = () => {
    const name = manualAttendeeName.trim();
    if (!name) return;
    setDraft((prev) => ({
      ...prev,
      attendees: [
        ...prev.attendees,
        { profile_id: null, user_id: null, full_name: name, department: "Extern / Uitzend", present: true, absence_reason: "" },
      ],
    }));
    setManualAttendeeName("");
  };

  const saveKickoff = async (finalize: boolean) => {
    if (finalize) {
      const errors = validateKickoffForFinalize(draft);
      if (errors.length > 0) {
        toast.error(errors[0], { description: errors.length > 1 ? errors.slice(1).join(" ") : undefined });
        return;
      }
    } else if (!draft.chair_name.trim()) {
      toast.error("Vul minimaal de naam van de voorzitter / plantmanager in.");
      return;
    }

    try {
      setSaving(true);
      let updatedToolboxes = [...draft.toolboxes];

      if (finalize) {
        const presentParticipants = draft.attendees
          .filter((a) => a.present && a.profile_id)
          .map((a) => ({ profileId: a.profile_id as string, userId: a.user_id || "" }));

        for (let i = 0; i < updatedToolboxes.length; i++) {
          const tb = updatedToolboxes[i];
          if (!tb.sync_to_logbook || tb.session_id) continue;
          const sessionId = await createToolboxSession(
            {
              toolbox_id: tb.toolbox_id,
              session_date: draft.meeting_date,
              session_time: draft.start_time || null,
              location: `${locationLabel(draft.location)} — ${draft.meeting_place || "Weekaftrap"}`,
              instructor_id: draft.chair_profile_id || null,
              notes: `Gegeven tijdens weekaftrap ${draft.doc_code}.${tb.notes ? ` ${tb.notes}` : ""}`,
            },
            presentParticipants,
          );
          updatedToolboxes[i] = { ...tb, session_id: sessionId };
        }
      }

      const finalizerProfile = profiles.find((p) => p.user_id === currentUserId);
      const finalizerName = finalizerProfile?.full_name || draft.chair_name || currentUserEmail || "Onbekend";

      const payload: Record<string, unknown> = {
        doc_code: draft.doc_code.trim(),
        iso_year: draft.iso_year,
        iso_week: draft.iso_week,
        meeting_date: draft.meeting_date,
        start_time: draft.start_time || null,
        end_time: draft.end_time || null,
        location: draft.location,
        meeting_place: draft.meeting_place?.trim() || null,
        chair_profile_id: draft.chair_profile_id || null,
        chair_name: draft.chair_name.trim(),
        status: finalize ? "finalized" : "draft",
        document_revision: draft.document_revision || DOCUMENT_REVISION,
        topics: draft.topics.filter((t) => t.title.trim() || t.notes.trim()),
        actions: draft.actions.filter((a) => a.description.trim()),
        toolboxes: updatedToolboxes,
        attendees: draft.attendees,
        remarks: draft.remarks?.trim() || null,
        next_week_date: draft.next_week_date || null,
      };

      if (finalize) {
        payload.finalized_at = new Date().toISOString();
        payload.finalized_by = currentUserId;
        payload.finalized_by_name = finalizerName;
      }

      if (existing?.id) {
        const { error } = await supabase
          .from("weekly_kickoffs" as any)
          .update(payload)
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        payload.created_by = currentUserId;
        const { error } = await supabase
          .from("weekly_kickoffs" as any)
          .insert([payload]);
        if (error) throw error;
      }

      setDraft((prev) => ({ ...prev, toolboxes: updatedToolboxes }));
      toast.success(
        finalize
          ? `Weekaftrap ${draft.doc_code} definitief vastgesteld (ISO/GMP).`
          : `Concept ${draft.doc_code} opgeslagen.`,
      );
      setConfirmFinalizeOpen(false);
      onSaved();
      onOpenChange(false);
    } catch (err: any) {
      console.error("Error saving weekly kickoff:", err);
      toast.error(err?.message || "Opslaan mislukt. Controleer of de database-migratie is uitgevoerd.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      setExporting(true);
      const record: WeeklyKickoff = {
        id: existing?.id || "preview",
        ...draft,
        created_by: existing?.created_by || currentUserId,
        finalized_at: existing?.finalized_at || null,
        finalized_by: existing?.finalized_by || null,
        finalized_by_name: existing?.finalized_by_name || null,
        created_at: existing?.created_at || new Date().toISOString(),
        updated_at: existing?.updated_at || new Date().toISOString(),
      };
      await exportWeeklyKickoffPdf(record);
    } catch (err) {
      console.error("Error generating PDF:", err);
      toast.error("PDF kon niet worden aangemaakt.");
    } finally {
      setExporting(false);
    }
  };

  const filledTopicsCount = draft.topics.filter((t) => t.title.trim() && t.notes.trim()).length;
  const presentCount = draft.attendees.filter((a) => a.present).length;
  const actionsMissingOwner = draft.actions.some((a) => a.description.trim() && !a.owner_name.trim());
  const hasChair = Boolean(draft.chair_name.trim() && draft.meeting_date);
  const canFinalizeNow = hasChair && filledTopicsCount > 0 && presentCount > 0 && !actionsMissingOwner;

  const stepIndex = STEP_ORDER.findIndex((s) => s.key === activeStep);
  const goPrev = () => { if (stepIndex > 0) setActiveStep(STEP_ORDER[stepIndex - 1].key); };
  const goNext = () => { if (stepIndex < STEP_ORDER.length - 1) setActiveStep(STEP_ORDER[stepIndex + 1].key); };

  const stepMeta: Record<StepKey, { badge: string; done: boolean }> = {
    gegevens: { badge: hasChair ? "Compleet" : "Invullen", done: hasChair },
    onderwerpen: { badge: `${filledTopicsCount}/${draft.topics.length}`, done: filledTopicsCount > 0 },
    toolboxen: { badge: `${draft.toolboxes.length}`, done: draft.toolboxes.length > 0 },
    acties: { badge: `${draft.actions.length}`, done: draft.actions.length > 0 && !actionsMissingOwner },
    aanwezigen: { badge: `${presentCount}/${draft.attendees.length}`, done: presentCount > 0 },
  };

  const visibleAttendees = useMemo(() => {
    const q = attendeeSearch.trim().toLowerCase();
    return draft.attendees
      .map((att, idx) => ({ att, idx }))
      .filter(({ att }) => !q || `${att.full_name} ${att.department || ""}`.toLowerCase().includes(q));
  }, [draft.attendees, attendeeSearch]);

  const ownerSuggestions = useMemo(
    () => Array.from(new Set(draft.attendees.map((a) => a.full_name).filter(Boolean))).sort(),
    [draft.attendees],
  );

  const readinessItems = [
    { label: "Voorzitter & datum", ok: hasChair, step: "gegevens" as StepKey },
    { label: "Min. 1 onderwerp toegelicht", ok: filledTopicsCount > 0, step: "onderwerpen" as StepKey },
    { label: "Min. 1 medewerker aanwezig", ok: presentCount > 0, step: "aanwezigen" as StepKey },
    { label: "Alle actiepunten hebben eigenaar", ok: !actionsMissingOwner, step: "acties" as StepKey },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            "flex flex-col p-0 gap-0 overflow-hidden transition-[width,height,max-width,border-radius] duration-200",
            isMaximized
              ? "w-screen h-screen max-w-none max-h-none rounded-none sm:rounded-none border-0"
              : "w-[96vw] max-w-[1440px] h-[92vh] max-h-[960px] rounded-xl",
          )}
        >
          {/* Subtiele SOL-huisstijl toprand */}
          <div className="h-1 w-full shrink-0 flex">
            <div className="flex-1 bg-sol-blue" />
            <div className="w-[22%] bg-sol-sky" />
            <div className="w-[14%] bg-sol-coral" />
          </div>

          {/* Header */}
          <DialogHeader className="px-5 sm:px-6 py-3.5 border-b bg-card shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-3 pr-8">
              <div className="min-w-0">
                <DialogTitle className="flex flex-wrap items-center gap-2.5 text-lg sm:text-xl font-semibold tracking-tight">
                  <span>{existing ? draft.doc_code : "Nieuwe weekaftrap"}</span>
                  <Badge
                    variant="outline"
                    className={
                      draft.status === "finalized"
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 gap-1"
                        : "border-sol-coral/40 bg-sol-coral/10 text-orange-900 dark:text-orange-200"
                    }
                  >
                    {draft.status === "finalized" ? <><Lock className="h-3 w-3" /> Vastgesteld</> : "Concept"}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs sm:text-sm text-muted-foreground">
                  Week {String(draft.iso_week).padStart(2, "0")} · {draft.iso_year} · {locationLabel(draft.location)} · ISO 9001 / ISO 45001 / EU GMP ({draft.document_revision})
                </DialogDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" className="gap-1.5 h-8" onClick={handleDownloadPdf} disabled={exporting}>
                  {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Audit-PDF
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 h-8 hidden sm:inline-flex"
                  onClick={() => setIsMaximized((m) => !m)}
                  title={isMaximized ? "Venster verkleinen" : "Volledig scherm"}
                >
                  {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {isMaximized ? "Verkleinen" : "Maximaliseren"}
                </Button>
              </div>
            </div>
          </DialogHeader>

          {/* Mobiele stappenbalk */}
          <nav className="lg:hidden flex items-center gap-1.5 overflow-x-auto px-4 py-2.5 border-b bg-muted/25 shrink-0" aria-label="Stappen">
            {STEP_ORDER.map((step) => {
              const Icon = step.icon;
              const active = activeStep === step.key;
              const meta = stepMeta[step.key];
              return (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => setActiveStep(step.key)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors",
                    active
                      ? "border-sol-blue bg-sol-blue text-white"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{step.shortLabel}</span>
                  <span className={cn("tabular-nums text-[11px]", active ? "text-white/85" : "text-muted-foreground")}>
                    {meta.badge}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Hoofdworkspace: zijbalk + ruime invulruimte */}
          <div className="flex-1 min-h-0 flex lg:grid lg:grid-cols-[268px_1fr] bg-muted/20">
            {/* Desktop zijbalk */}
            <aside className="hidden lg:flex flex-col justify-between border-r bg-card p-4 overflow-y-auto">
              <div className="space-y-1.5">
                {STEP_ORDER.map((step) => {
                  const Icon = step.icon;
                  const active = activeStep === step.key;
                  const meta = stepMeta[step.key];
                  return (
                    <button
                      key={step.key}
                      type="button"
                      onClick={() => setActiveStep(step.key)}
                      className={cn(
                        "w-full flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors",
                        active
                          ? "border-sol-blue/30 bg-sol-blue/[0.08] text-sol-blue dark:border-sol-sky/30 dark:bg-sol-sky/15 dark:text-sol-sky"
                          : "border-transparent hover:bg-muted/70 text-foreground",
                      )}
                    >
                      <span
                        className={cn(
                          "h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors",
                          active
                            ? "bg-sol-blue text-white dark:bg-sol-sky dark:text-sol-navy"
                            : meta.done
                              ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                              : "bg-muted text-muted-foreground",
                        )}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold truncate">{step.label}</span>
                          <span className={cn("text-xs tabular-nums shrink-0", active ? "font-semibold" : "text-muted-foreground")}>
                            {meta.badge}
                          </span>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{step.hint}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* ISO/GMP gereedheidscheck */}
              {!isReadOnly && (
                <div className="mt-6 rounded-lg border bg-muted/30 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">ISO/GMP gereedheid</span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        canFinalizeNow
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                          : "text-muted-foreground",
                      )}
                    >
                      {readinessItems.filter((r) => r.ok).length}/{readinessItems.length}
                    </Badge>
                  </div>
                  <ul className="space-y-1.5">
                    {readinessItems.map((item) => (
                      <li key={item.label}>
                        <button
                          type="button"
                          onClick={() => setActiveStep(item.step)}
                          className="w-full flex items-center gap-2 text-left text-xs hover:underline"
                        >
                          {item.ok ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : (
                            <Circle className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                          )}
                          <span className={item.ok ? "text-foreground" : "text-muted-foreground"}>
                            {item.label}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </aside>

            {/* Rechter hoofdpanelen */}
            <div className="flex-1 min-w-0 overflow-y-auto p-5 sm:p-6 lg:p-8">
              {/* STAP 1: GEGEVENS */}
              {activeStep === "gegevens" && (
                <div className="max-w-4xl space-y-6">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Basisgegevens van de weekaftrap</h3>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Controleer de documentcode, datum en voorzitter. Deze gegevens komen direct op de ISO/GMP audit-PDF.
                    </p>
                  </div>

                  <div className="rounded-xl border bg-card p-5 space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-doccode">Documentcode</Label>
                        <Input
                          id="wa-doccode"
                          value={draft.doc_code}
                          disabled={isReadOnly || Boolean(existing)}
                          onChange={(e) => setDraft((prev) => ({ ...prev, doc_code: e.target.value }))}
                          className="font-mono text-sm"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-location">Vestiging</Label>
                        <Select
                          value={draft.location}
                          disabled={isReadOnly || Boolean(existing)}
                          onValueChange={(v) => handleLocationChange(v as ProductionLocationCode)}
                        >
                          <SelectTrigger id="wa-location">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
                            <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-date">Datum weekaftrap</Label>
                        <Input
                          id="wa-date"
                          type="date"
                          value={draft.meeting_date}
                          disabled={isReadOnly}
                          onChange={(e) => handleDateChange(e.target.value)}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-start">Starttijd</Label>
                        <Input
                          id="wa-start"
                          type="time"
                          value={draft.start_time || ""}
                          disabled={isReadOnly}
                          onChange={(e) => setDraft((prev) => ({ ...prev, start_time: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-end">Eindtijd</Label>
                        <Input
                          id="wa-end"
                          type="time"
                          value={draft.end_time || ""}
                          disabled={isReadOnly}
                          onChange={(e) => setDraft((prev) => ({ ...prev, end_time: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-place">Ruimte / plek</Label>
                        <Input
                          id="wa-place"
                          value={draft.meeting_place || ""}
                          disabled={isReadOnly}
                          placeholder="Bijv. Kantine / Vulhal"
                          onChange={(e) => setDraft((prev) => ({ ...prev, meeting_place: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="wa-chair">Voorzitter / Plantmanager</Label>
                        <Input
                          id="wa-chair"
                          list="wa-owner-suggestions"
                          value={draft.chair_name}
                          disabled={isReadOnly}
                          placeholder="Naam voorzitter"
                          onChange={(e) => setDraft((prev) => ({ ...prev, chair_name: e.target.value }))}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wa-next">Volgende weekaftrap</Label>
                        <Input
                          id="wa-next"
                          type="date"
                          value={draft.next_week_date || ""}
                          disabled={isReadOnly}
                          onChange={(e) => setDraft((prev) => ({ ...prev, next_week_date: e.target.value }))}
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t">
                      <Label htmlFor="wa-remarks">Algemene opmerkingen / signalen uit het team</Label>
                      <Textarea
                        id="wa-remarks"
                        rows={3}
                        disabled={isReadOnly}
                        value={draft.remarks || ""}
                        placeholder="Eventuele aanvullende opmerkingen of vragen vanuit de vloer..."
                        onChange={(e) => setDraft((prev) => ({ ...prev, remarks: e.target.value }))}
                      />
                    </div>
                  </div>

                  {isReadOnly && existing?.finalized_at && (
                    <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3.5 text-sm text-emerald-900 dark:text-emerald-200">
                      <strong>Definitief vastgesteld (ALCOA+):</strong> dit verslag is op{" "}
                      {new Date(existing.finalized_at).toLocaleString("nl-NL")} vergrendeld door{" "}
                      <strong>{existing.finalized_by_name || existing.chair_name}</strong> en kan niet meer worden aangepast.
                      Openstaande acties neem je automatisch mee in de volgende weekaftrap.
                    </div>
                  )}
                </div>
              )}

              {/* STAP 2: ONDERWERPEN (2-koloms grid op breed scherm!) */}
              {activeStep === "onderwerpen" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">Besproken onderwerpen</h3>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        Standaard ISO/GMP-agenda. Gebruik “Geen bijzonderheden” om rustige weken snel vast te leggen.
                      </p>
                    </div>
                    {!isReadOnly && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5 bg-card"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            topics: [...prev.topics, { id: makeId("top"), category: "other", title: "", notes: "" }],
                          }))
                        }
                      >
                        <Plus className="h-4 w-4" />
                        Extra onderwerp
                      </Button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                    {draft.topics.map((topic, idx) => {
                      const meta = TOPIC_CATEGORY_MAP[topic.category] ?? TOPIC_CATEGORY_MAP.other;
                      const isEmpty = !topic.notes.trim();
                      return (
                        <div
                          key={topic.id}
                          className={cn(
                            "rounded-xl border bg-card p-4 flex flex-col gap-3 transition-colors",
                            topic.notes.trim() ? "border-emerald-500/35" : "border-border",
                          )}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Select
                                value={topic.category}
                                disabled={isReadOnly}
                                onValueChange={(v) =>
                                  setDraft((prev) => {
                                    const next = [...prev.topics];
                                    next[idx] = { ...next[idx], category: v as KickoffTopicCategory };
                                    return { ...prev, topics: next };
                                  })
                                }
                              >
                                <SelectTrigger className="w-[150px] h-8 text-xs font-medium">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {TOPIC_CATEGORIES.map((c) => (
                                    <SelectItem key={c.key} value={c.key} className="text-xs">
                                      {c.shortLabel}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Badge variant="outline" className={cn("text-[11px] whitespace-nowrap", meta.badgeClass)}>
                                {meta.normRef}
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1.5">
                              {!isReadOnly && isEmpty && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground gap-1"
                                  onClick={() =>
                                    setDraft((prev) => {
                                      const next = [...prev.topics];
                                      next[idx] = { ...next[idx], notes: "Geen bijzonderheden gemeld." };
                                      return { ...prev, topics: next };
                                    })
                                  }
                                >
                                  <Check className="h-3 w-3" />
                                  Geen bijz.
                                </Button>
                              )}
                              {!isReadOnly && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  title="Verwijder onderwerp"
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      topics: prev.topics.filter((_, i) => i !== idx),
                                    }))
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <Input
                            value={topic.title}
                            disabled={isReadOnly}
                            placeholder="Titel van het onderwerp..."
                            className="h-9 text-sm font-semibold"
                            onChange={(e) =>
                              setDraft((prev) => {
                                const next = [...prev.topics];
                                next[idx] = { ...next[idx], title: e.target.value };
                                return { ...prev, topics: next };
                              })
                            }
                          />

                          <Textarea
                            rows={4}
                            disabled={isReadOnly}
                            value={topic.notes}
                            placeholder={meta.promptHint}
                            className="text-sm leading-relaxed flex-1 resize-y min-h-[108px]"
                            onChange={(e) =>
                              setDraft((prev) => {
                                const next = [...prev.topics];
                                next[idx] = { ...next[idx], notes: e.target.value };
                                return { ...prev, topics: next };
                              })
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* STAP 3: TOOLBOXEN */}
              {activeStep === "toolboxen" && (
                <div className="max-w-4xl space-y-5">
                  <div>
                    <h3 className="text-base font-semibold text-foreground">Gegeven toolboxen</h3>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      Koppel eventuele toolboxen die tijdens deze weekaftrap zijn behandeld. Ze worden bij vaststellen automatisch meegenomen in het Toolbox-logboek.
                    </p>
                  </div>

                  {!isReadOnly && (
                    <div className="flex flex-col sm:flex-row gap-2.5 rounded-xl border bg-card p-4">
                      <Select value={selectedToolboxToAdd} onValueChange={setSelectedToolboxToAdd}>
                        <SelectTrigger className="flex-1">
                          <SelectValue placeholder="Kies een gegeven toolbox..." />
                        </SelectTrigger>
                        <SelectContent>
                          {publishedToolboxes.map((tb) => (
                            <SelectItem key={tb.id} value={tb.id}>
                              {tb.title} {tb.estimated_duration_minutes ? `(${tb.estimated_duration_minutes} min)` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Button onClick={handleAddToolbox} disabled={!selectedToolboxToAdd} className="gap-1.5 shrink-0">
                        <Plus className="h-4 w-4" />
                        Toolbox koppelen
                      </Button>
                    </div>
                  )}

                  {draft.toolboxes.length === 0 ? (
                    <div className="rounded-xl border border-dashed bg-card py-14 text-center text-sm text-muted-foreground">
                      <BookOpen className="h-9 w-9 mx-auto mb-2.5 opacity-40" />
                      <p className="font-medium text-foreground">Geen toolbox gekoppeld</p>
                      <p className="text-xs mt-1">Optioneel — ga gerust verder naar de volgende stap als er geen toolbox is gegeven.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {draft.toolboxes.map((tb, idx) => (
                        <div key={tb.toolbox_id} className="rounded-xl border bg-card p-4 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2 min-w-0">
                              <BookOpen className="h-4 w-4 text-sol-blue shrink-0" />
                              <span className="font-semibold text-sm">{tb.title}</span>
                              {tb.duration_minutes && (
                                <Badge variant="outline" className="text-xs">{tb.duration_minutes} min</Badge>
                              )}
                              {tb.session_id && (
                                <Badge variant="outline" className="text-xs border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> In Toolbox-logboek
                                </Badge>
                              )}
                            </div>
                            {!isReadOnly && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    toolboxes: prev.toolboxes.filter((_, i) => i !== idx),
                                  }))
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                          <Textarea
                            rows={2}
                            disabled={isReadOnly}
                            value={tb.notes || ""}
                            placeholder="Besproken aandachtspunten, vragen of praktijkvoorbeelden..."
                            className="text-sm"
                            onChange={(e) =>
                              setDraft((prev) => {
                                const next = [...prev.toolboxes];
                                next[idx] = { ...next[idx], notes: e.target.value };
                                return { ...prev, toolboxes: next };
                              })
                            }
                          />
                          {!isReadOnly && !tb.session_id && (
                            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                              <Checkbox
                                checked={tb.sync_to_logbook}
                                onCheckedChange={(checked) =>
                                  setDraft((prev) => {
                                    const next = [...prev.toolboxes];
                                    next[idx] = { ...next[idx], sync_to_logbook: checked === true };
                                    return { ...prev, toolboxes: next };
                                  })
                                }
                              />
                              <span>
                                Bij definitief vaststellen automatisch vastleggen in het <strong>Toolbox-logboek</strong> met alle aanwezigen ({presentCount})
                              </span>
                            </label>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* STAP 4: ACTIEPUNTEN (breed rijformaat op desktop!) */}
              {activeStep === "acties" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">Actiepunten & opvolging</h3>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        Elke actie krijgt een duidelijke eigenaar, deadline en status. Open acties neem je volgende week weer over.
                      </p>
                    </div>
                    {!isReadOnly && (
                      <div className="flex flex-wrap gap-2">
                        <Button variant="outline" size="sm" className="gap-1.5 bg-card" onClick={handleCarryOverActions}>
                          <ClipboardCopy className="h-4 w-4" />
                          Open acties vorige week
                        </Button>
                        <Button
                          size="sm"
                          className="gap-1.5"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              actions: [
                                ...prev.actions,
                                {
                                  id: makeId("act"),
                                  description: "",
                                  category: "safety",
                                  owner_name: "",
                                  due_date: addDaysIso(prev.meeting_date, 7),
                                  status: "open",
                                },
                              ],
                            }))
                          }
                        >
                          <Plus className="h-4 w-4" />
                          Actiepunt toevoegen
                        </Button>
                      </div>
                    )}
                  </div>

                  {draft.actions.length === 0 ? (
                    <div className="rounded-xl border border-dashed bg-card py-14 text-center text-sm text-muted-foreground">
                      <ListChecks className="h-9 w-9 mx-auto mb-2.5 opacity-40" />
                      <p className="font-medium text-foreground">Nog geen actiepunten</p>
                      <p className="text-xs mt-1">Klik op “Open acties vorige week” of voeg een nieuw actiepunt toe.</p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {draft.actions.map((action, idx) => (
                        <div key={action.id} className="rounded-xl border bg-card p-3.5 space-y-2">
                          <div className="grid grid-cols-1 xl:grid-cols-[1fr_140px_170px_145px_140px_auto] gap-2.5 items-center">
                            <Input
                              value={action.description}
                              disabled={isReadOnly}
                              placeholder="Omschrijf het concrete actiepunt..."
                              className="text-sm h-9"
                              onChange={(e) =>
                                setDraft((prev) => {
                                  const next = [...prev.actions];
                                  next[idx] = { ...next[idx], description: e.target.value };
                                  return { ...prev, actions: next };
                                })
                              }
                            />
                            <Select
                              value={action.category}
                              disabled={isReadOnly}
                              onValueChange={(v) =>
                                setDraft((prev) => {
                                  const next = [...prev.actions];
                                  next[idx] = { ...next[idx], category: v as KickoffTopicCategory };
                                  return { ...prev, actions: next };
                                })
                              }
                            >
                              <SelectTrigger className="h-9 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {TOPIC_CATEGORIES.map((c) => (
                                  <SelectItem key={c.key} value={c.key} className="text-xs">{c.shortLabel}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <Input
                              list="wa-owner-suggestions"
                              value={action.owner_name}
                              disabled={isReadOnly}
                              placeholder="Eigenaar"
                              className={cn(
                                "h-9 text-xs",
                                action.description.trim() && !action.owner_name.trim() && "border-sol-coral/70",
                              )}
                              onChange={(e) =>
                                setDraft((prev) => {
                                  const next = [...prev.actions];
                                  next[idx] = { ...next[idx], owner_name: e.target.value };
                                  return { ...prev, actions: next };
                                })
                              }
                            />
                            <Input
                              type="date"
                              value={action.due_date || ""}
                              disabled={isReadOnly}
                              className="h-9 text-xs"
                              onChange={(e) =>
                                setDraft((prev) => {
                                  const next = [...prev.actions];
                                  next[idx] = { ...next[idx], due_date: e.target.value };
                                  return { ...prev, actions: next };
                                })
                              }
                            />
                            <Select
                              value={action.status}
                              disabled={isReadOnly}
                              onValueChange={(v) =>
                                setDraft((prev) => {
                                  const next = [...prev.actions];
                                  next[idx] = { ...next[idx], status: v as KickoffActionStatus };
                                  return { ...prev, actions: next };
                                })
                              }
                            >
                              <SelectTrigger className="h-9 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {Object.entries(ACTION_STATUS_LABELS).map(([k, label]) => (
                                  <SelectItem key={k} value={k} className="text-xs">{label}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {!isReadOnly && (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9 text-muted-foreground hover:text-destructive justify-self-end"
                                onClick={() =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    actions: prev.actions.filter((_, i) => i !== idx),
                                  }))
                                }
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                          {action.carried_from_doc_code && (
                            <p className="text-xs text-muted-foreground">
                              Overgenomen uit <span className="font-mono">{action.carried_from_doc_code}</span>
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* STAP 5: AANWEZIGEN (compact 3-koloms raster op breed scherm!) */}
              {activeStep === "aanwezigen" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-foreground">
                        Aanwezige medewerkers ({presentCount} van {draft.attendees.length})
                      </h3>
                      <p className="text-sm text-muted-foreground mt-0.5">
                        Vink aan wie aanwezig was. Bij afwezigen kun je optioneel een reden noteren voor de GMP-registratie.
                      </p>
                    </div>
                  </div>

                  {!isReadOnly && (
                    <div className="flex flex-col md:flex-row flex-wrap gap-2.5 items-stretch md:items-center justify-between rounded-xl border bg-card p-3.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="relative w-full sm:w-56">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input
                            value={attendeeSearch}
                            onChange={(e) => setAttendeeSearch(e.target.value)}
                            placeholder="Zoek medewerker..."
                            className="pl-8 h-8 text-xs"
                          />
                        </div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              attendees: prev.attendees.map((a) => ({ ...a, present: true })),
                            }))
                          }
                        >
                          Iedereen aanwezig
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              attendees: prev.attendees.map((a) => ({ ...a, present: false })),
                            }))
                          }
                        >
                          Iedereen afwezig
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 text-xs"
                          onClick={() => handleLoadMissingProfiles(!showAllLocations)}
                        >
                          <Users className="h-3.5 w-3.5 mr-1.5" />
                          {showAllLocations
                            ? "Alleen deze vestiging"
                            : `Alle vestigingen (${profiles.length})`}
                        </Button>
                      </div>
                      <div className="flex gap-2">
                        <Input
                          placeholder="Naam uitzend / gast..."
                          value={manualAttendeeName}
                          onChange={(e) => setManualAttendeeName(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAddManualAttendee(); } }}
                          className="h-8 w-full sm:w-48 text-xs"
                        />
                        <Button size="sm" variant="outline" className="h-8" onClick={handleAddManualAttendee} disabled={!manualAttendeeName.trim()}>
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  )}

                  {visibleAttendees.length === 0 ? (
                    <div className="rounded-xl border border-dashed bg-card py-12 text-center text-sm text-muted-foreground">
                      Geen medewerkers gevonden. Pas de zoekterm aan of voeg handmatig een naam toe.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                      {visibleAttendees.map(({ att, idx }) => (
                        <div
                          key={att.profile_id || `${att.full_name}-${idx}`}
                          className={cn(
                            "rounded-xl border bg-card p-3 space-y-2 transition-colors",
                            att.present ? "border-emerald-500/35 bg-emerald-500/[0.03]" : "border-border",
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                              <Checkbox
                                className="mt-0.5"
                                checked={att.present}
                                disabled={isReadOnly}
                                onCheckedChange={(checked) =>
                                  setDraft((prev) => {
                                    const next = [...prev.attendees];
                                    next[idx] = { ...next[idx], present: checked === true };
                                    return { ...prev, attendees: next };
                                  })
                                }
                              />
                              <div className="min-w-0">
                                <div className="text-sm font-medium leading-tight truncate">{att.full_name}</div>
                                {att.department && (
                                  <div className="text-xs text-muted-foreground truncate mt-0.5">{att.department}</div>
                                )}
                              </div>
                            </label>
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] shrink-0",
                                att.present
                                  ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                  : "text-muted-foreground",
                              )}
                            >
                              {att.present ? "Aanwezig" : "Afwezig"}
                            </Badge>
                          </div>
                          {!att.present && (
                            <Input
                              value={att.absence_reason || ""}
                              disabled={isReadOnly}
                              placeholder="Reden afwezig (bijv. verlof, ziek)"
                              className="h-8 text-xs"
                              onChange={(e) =>
                                setDraft((prev) => {
                                  const next = [...prev.attendees];
                                  next[idx] = { ...next[idx], absence_reason: e.target.value };
                                  return { ...prev, attendees: next };
                                })
                              }
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <datalist id="wa-owner-suggestions">
                {ownerSuggestions.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Footer met Vorige/Volgende + Opslaan/Vaststellen */}
          <div className="px-5 sm:px-6 py-3 border-t bg-card shrink-0 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={goPrev} disabled={stepIndex === 0} className="gap-1.5">
                <ArrowLeft className="h-3.5 w-3.5" />
                Vorige
              </Button>
              <Button variant="outline" size="sm" onClick={goNext} disabled={stepIndex === STEP_ORDER.length - 1} className="gap-1.5">
                Volgende
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
                Sluiten
              </Button>
              {!isReadOnly && (
                <>
                  <Button variant="outline" size="sm" onClick={() => saveKickoff(false)} disabled={saving} className="gap-1.5">
                    {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Concept opslaan
                  </Button>
                  <Button size="sm" onClick={() => setConfirmFinalizeOpen(true)} disabled={saving} className="gap-1.5">
                    <Lock className="h-3.5 w-3.5" />
                    Definitief vaststellen
                  </Button>
                </>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmFinalizeOpen} onOpenChange={setConfirmFinalizeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Weekaftrap definitief vaststellen?</AlertDialogTitle>
            <AlertDialogDescription>
              Na vaststellen wordt <strong>{draft.doc_code}</strong> vergrendeld conform ALCOA+ (ISO/GMP) en kan deze niet meer worden gewijzigd of verwijderd.
              {draft.toolboxes.some((t) => t.sync_to_logbook && !t.session_id) && (
                <>
                  {" "}De aangevinkte toolbox(en) worden automatisch vastgelegd in het <strong>Toolbox-logboek</strong> met {presentCount} aanwezige(n).
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction onClick={() => saveKickoff(true)} disabled={saving}>
              {saving ? "Bezig..." : "Ja, definitief vaststellen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
