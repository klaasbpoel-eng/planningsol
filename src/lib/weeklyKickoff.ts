/**
 * Domeinlogica voor de wekelijkse weekaftrap & toolboxregistratie (ISO 9001 / ISO 45001 / EU GMP).
 * Zuivere functies zonder UI- of Supabase-afhankelijkheid zodat ze volledig testbaar zijn.
 */

export type ProductionLocationCode = "sol_emmen" | "sol_tilburg";
export type KickoffStatus = "draft" | "finalized";
export type KickoffTopicCategory = "safety" | "quality_gmp" | "production" | "personnel" | "other";
export type KickoffActionStatus = "open" | "in_progress" | "done";

export interface KickoffTopic {
  id: string;
  category: KickoffTopicCategory;
  title: string;
  notes: string;
  highlighted?: boolean;
}

export interface KickoffActionItem {
  id: string;
  description: string;
  category: KickoffTopicCategory;
  owner_name: string;
  owner_profile_id?: string | null;
  due_date?: string | null;
  status: KickoffActionStatus;
  carried_from_doc_code?: string | null;
}

export interface KickoffToolboxEntry {
  toolbox_id: string;
  title: string;
  duration_minutes?: number | null;
  notes?: string;
  sync_to_logbook: boolean;
  session_id?: string | null;
}

export interface KickoffAttendee {
  profile_id?: string | null;
  user_id?: string | null;
  full_name: string;
  department?: string | null;
  present: boolean;
  absence_reason?: string;
  signed_physically?: boolean;
}

export interface WeeklyKickoff {
  id: string;
  doc_code: string;
  iso_year: number;
  iso_week: number;
  meeting_date: string;
  start_time: string | null;
  end_time: string | null;
  location: ProductionLocationCode;
  meeting_place: string | null;
  chair_profile_id: string | null;
  chair_name: string;
  status: KickoffStatus;
  document_revision: string;
  topics: KickoffTopic[];
  actions: KickoffActionItem[];
  toolboxes: KickoffToolboxEntry[];
  attendees: KickoffAttendee[];
  remarks: string | null;
  next_week_date: string | null;
  created_by: string;
  finalized_at: string | null;
  finalized_by: string | null;
  finalized_by_name: string | null;
  created_at: string;
  updated_at: string;
}

export type WeeklyKickoffDraft = Omit<
  WeeklyKickoff,
  "id" | "created_by" | "finalized_at" | "finalized_by" | "finalized_by_name" | "created_at" | "updated_at"
> & {
  id?: string;
};

export interface TopicCategoryMeta {
  key: KickoffTopicCategory;
  label: string;
  shortLabel: string;
  normRef: string;
  promptHint: string;
  badgeClass: string;
  rgb: [number, number, number];
}

export const DOCUMENT_REVISION = "Rev. 1.0";
export const STANDARD_NORM_LABEL = "ISO 9001 · ISO 45001 · EU GMP";

export const TOPIC_CATEGORIES: TopicCategoryMeta[] = [
  {
    key: "safety",
    label: "Veiligheid & Arbo",
    shortLabel: "Veiligheid",
    normRef: "ISO 45001",
    promptHint: "Bijna-ongevallen, onveilige situaties, PBM's, noodvoorzieningen & orde/netheid.",
    badgeClass: "bg-sol-coral/12 text-orange-900 border-sol-coral/35 dark:bg-sol-coral/20 dark:text-orange-200",
    rgb: [240, 110, 60],
  },
  {
    key: "quality_gmp",
    label: "Kwaliteit & GMP",
    shortLabel: "Kwaliteit/GMP",
    normRef: "ISO 9001 · EU GMP",
    promptHint: "Afwijkingen, klachten, CAPA's, spoelen/bestickering, hygiëne & aankomende audits.",
    badgeClass: "bg-sol-blue/10 text-sol-blue border-sol-blue/25 dark:bg-sol-sky/15 dark:text-sol-sky",
    rgb: [0, 75, 134],
  },
  {
    key: "production",
    label: "Productie, Planning & Voorraad",
    shortLabel: "Productie",
    normRef: "Procesbeheersing",
    promptHint: "Weekplanning, droogijs, knelpunten, onderhoud/TD & ritten Emmen - Tilburg.",
    badgeClass: "bg-emerald-500/12 text-emerald-900 border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-200",
    rgb: [21, 128, 61],
  },
  {
    key: "personnel",
    label: "Personeel, Bezetting & Communicatie",
    shortLabel: "Personeel",
    normRef: "EU GMP hfdst. 2",
    promptHint: "Verlof, bezetting, opleidingen/toolboxen, mededelingen & vragen van de vloer.",
    badgeClass: "bg-slate-500/12 text-slate-800 border-slate-400/35 dark:bg-slate-500/20 dark:text-slate-200",
    rgb: [71, 85, 105],
  },
  {
    key: "other",
    label: "Overig",
    shortLabel: "Overig",
    normRef: "Algemeen",
    promptHint: "Aanvullende bespreekpunten of bijzonderheden.",
    badgeClass: "bg-muted text-muted-foreground border-border",
    rgb: [100, 116, 139],
  },
];

export const TOPIC_CATEGORY_MAP: Record<KickoffTopicCategory, TopicCategoryMeta> =
  Object.fromEntries(TOPIC_CATEGORIES.map((c) => [c.key, c])) as Record<KickoffTopicCategory, TopicCategoryMeta>;

export const ACTION_STATUS_LABELS: Record<KickoffActionStatus, string> = {
  open: "Open",
  in_progress: "In behandeling",
  done: "Afgerond",
};

export function locationLabel(loc: ProductionLocationCode | string | null | undefined): string {
  if (loc === "sol_tilburg") return "SOL Tilburg";
  return "SOL Emmen";
}

export function locationShortCode(loc: ProductionLocationCode): string {
  return loc === "sol_tilburg" ? "TIL" : "EMM";
}

export function makeId(prefix = "id"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

/** Berekent ISO-8601 weeknummer en ISO-jaar voor een YYYY-MM-DD datumstring. */
export function isoWeekAndYear(dateStr: string): { isoYear: number; isoWeek: number } {
  const parts = dateStr.split("-").map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = (parts[1] || 1) - 1;
  const day = parts[2] || 1;
  const d = new Date(Date.UTC(year, month, day));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const isoYear = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const isoWeek = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return { isoYear, isoWeek };
}

/** Stelt de unieke ISO/GMP documentcode samen, bijv. SOL-WA-EMM-2026-W52. */
export function buildDocCode(
  location: ProductionLocationCode,
  isoYear: number,
  isoWeek: number,
  existingCodes: string[],
): string {
  const base = `SOL-WA-${locationShortCode(location)}-${isoYear}-W${String(isoWeek).padStart(2, "0")}`;
  const taken = new Set(existingCodes.map((c) => c.trim().toUpperCase()));
  if (!taken.has(base.toUpperCase())) return base;
  let seq = 2;
  while (taken.has(`${base}-${seq}`.toUpperCase())) seq += 1;
  return `${base}-${seq}`;
}

/** Standaard 4 vaste ISO/GMP-agendapunten voor elke nieuwe weekaftrap. */
export function createDefaultTopics(): KickoffTopic[] {
  return [
    {
      id: makeId("top"),
      category: "safety",
      title: "Bijna-ongevallen, onveilige situaties & PBM's",
      notes: "",
    },
    {
      id: makeId("top"),
      category: "quality_gmp",
      title: "Afwijkingen, klachten, CAPA's & GMP-aandachtspunten",
      notes: "",
    },
    {
      id: makeId("top"),
      category: "production",
      title: "Weekplanning, onderhoud/TD & ritten Emmen - Tilburg",
      notes: "",
    },
    {
      id: makeId("top"),
      category: "personnel",
      title: "Bezetting, verlof & vragen vanuit het team",
      notes: "",
    },
  ];
}

/** Voegt 7 dagen toe aan een YYYY-MM-DD datumstring. */
export function addDaysIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

/** Haalt openstaande acties op uit de meest recente weekaftrap van dezelfde vestiging. */
export function extractOpenActionsFromPrevious(
  kickoffs: WeeklyKickoff[],
  location: ProductionLocationCode,
  excludeId?: string,
): { sourceDocCode: string | null; actions: KickoffActionItem[] } {
  const candidates = kickoffs
    .filter((k) => k.location === location && k.id !== excludeId)
    .sort((a, b) => {
      if (b.meeting_date !== a.meeting_date) return b.meeting_date.localeCompare(a.meeting_date);
      return b.created_at.localeCompare(a.created_at);
    });
  const latest = candidates[0];
  if (!latest) return { sourceDocCode: null, actions: [] };
  const open = (latest.actions || []).filter((a) => a.status !== "done" && a.description.trim() !== "");
  return {
    sourceDocCode: latest.doc_code,
    actions: open.map((a) => ({
      ...a,
      id: makeId("act"),
      carried_from_doc_code: a.carried_from_doc_code || latest.doc_code,
    })),
  };
}

/** Controleert of een conceptverslag compleet genoeg is om definitief vast te stellen (ISO/GMP). */
export function validateKickoffForFinalize(draft: WeeklyKickoffDraft): string[] {
  const errors: string[] = [];
  if (!draft.doc_code.trim()) errors.push("Documentcode ontbreekt.");
  if (!draft.meeting_date) errors.push("Datum van de weekaftrap ontbreekt.");
  if (!draft.chair_name.trim()) errors.push("Vul de naam van de voorzitter / plantmanager in.");
  const filledTopics = draft.topics.filter((t) => t.title.trim() && t.notes.trim());
  if (filledTopics.length === 0) {
    errors.push("Vul bij minimaal 1 besproken onderwerp een korte toelichting in.");
  }
  const presentCount = draft.attendees.filter((a) => a.present).length;
  if (presentCount === 0) {
    errors.push("Markeer minimaal 1 aanwezige medewerker.");
  }
  const missingActionOwner = draft.actions.some((a) => a.description.trim() && !a.owner_name.trim());
  if (missingActionOwner) {
    errors.push("Geef bij elk actiepunt een eigenaar aan.");
  }
  return errors;
}

/** Samenvattende KPI's voor het overzichtsscherm. */
export function kickoffSummaryStats(kickoffs: WeeklyKickoff[], now = new Date()) {
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const finalized = kickoffs.filter((k) => k.status === "finalized").length;
  const thisMonthCount = kickoffs.filter((k) => k.meeting_date.startsWith(thisMonth)).length;
  const toolboxesCount = kickoffs.reduce((sum, k) => sum + (k.toolboxes?.length || 0), 0);

  // Open acties worden geteld uit de meest recente weekaftrap per vestiging om dubbel tellen door overname te voorkomen.
  const latestByLocation = new Map<string, WeeklyKickoff>();
  const sorted = [...kickoffs].sort((a, b) => {
    if (b.meeting_date !== a.meeting_date) return b.meeting_date.localeCompare(a.meeting_date);
    return b.created_at.localeCompare(a.created_at);
  });
  for (const k of sorted) {
    if (!latestByLocation.has(k.location)) latestByLocation.set(k.location, k);
  }
  const openActions = Array.from(latestByLocation.values()).reduce(
    (sum, k) => sum + (k.actions || []).filter((a) => a.status !== "done" && a.description.trim()).length,
    0,
  );

  return {
    total: kickoffs.length,
    finalized,
    drafts: kickoffs.length - finalized,
    thisMonthCount,
    openActions,
    toolboxesCount,
  };
}
