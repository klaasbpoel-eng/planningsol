/**
 * Domeinmodel en validatieregels voor het officiële SOL-formulier:
 * RE.SOL.053.97.9 — Checklist voor controle cilinders, bundels en afsluiters (19 december 2022, 1/1).
 */

export const CHECKLIST_TABLE = "equipment_checklists";
export const CHECKLIST_DOC_CODE = "RE.SOL.053.97.9";
export const CHECKLIST_DOC_REVISION_DATE = "19 december 2022";
export const CHECKLIST_DOC_TITLE = "Checklist voor controle cilinders, bundels en afsluiters";

export type ChecklistLocation = "sol_emmen" | "sol_tilburg";
export type ChecklistStatus = "concept" | "afgerond";
export type QcDecision = "vrijgegeven" | "afgekeurd";
export type FindingValue = "conform" | "niet_conform" | "nvt" | null;

export interface CheckDefinition {
  key: string;
  group: string;
  label: string;
  italic?: boolean;
  allowNvt: boolean;
  nvtLabel?: string;
}

export const CHECKLIST_LOCATIONS: { value: ChecklistLocation; label: string }[] = [
  { value: "sol_emmen", label: "SOL Emmen" },
  { value: "sol_tilburg", label: "SOL Tilburg" },
];

export const CYLINDER_CONDITION_OPTIONS = [
  { value: "nieuw", label: "Nieuw" },
  { value: "herkeur", label: "Herkeur" },
  { value: "enkel_uitwendig", label: "Enkel uitwendig" },
  { value: "ongewijzigd_niet_gespoten", label: "Ongewijzigd/niet gespoten" },
] as const;

export const PRODUCT_CATEGORY_OPTIONS = [
  { value: "medisch", label: "Medisch" },
  { value: "alisol", label: "AliSOL" },
  { value: "technisch", label: "Technisch" },
] as const;

export const VALVE_CONDITION_OPTIONS = [
  { value: "nieuw", label: "Nieuw" },
  { value: "ongewijzigd", label: "Ongewijzigd" },
  { value: "nvt", label: "N.v.t." },
] as const;

export const VALVE_TYPE_OPTIONS = [
  { value: "schroef", label: "Schroef" },
  { value: "pin_index", label: "Pin Index" },
  { value: "geintegreerd", label: "Geïntegreerd" },
] as const;

export const VALVE_CAP_OPTIONS = [
  { value: "schroef", label: "Schroef" },
  { value: "vast", label: "Vast" },
  { value: "tulp", label: "Tulp" },
] as const;

export const VALVE_OPERATION_OPTIONS = [
  { value: "handwiel", label: "Handwiel" },
  { value: "spindel", label: "Spindel" },
] as const;

export const CYLINDER_CHECKS: CheckDefinition[] = [
  { key: "schouderkleur", group: "Kleurcode:", label: "Schouderkleur(en)*", allowNvt: true, nvtLabel: "N.v.t.*" },
  { key: "body_kleur", group: "Kleurcode:", label: "Body kleur", allowNvt: false },
  { key: "eigenaar", group: "Inslag/ring(en):", label: "Eigenaar", allowNvt: false },
  { key: "product", group: "Inslag/ring(en):", label: "Product", allowNvt: false },
  { key: "keurdatum", group: "Inslag/ring(en):", label: "Keurdatum", allowNvt: false },
  { key: "keur_ring", group: "Inslag/ring(en):", label: "Keur-ring (2 voor bundels)", allowNvt: true, nvtLabel: "N.v.t." },
  { key: "tarra_ring", group: "Inslag/ring(en):", label: "Tarra**/Tarra-ring (2 voor bundels)", allowNvt: true, nvtLabel: "N.v.t." },
];

export const CYLINDER_FOOTNOTES = [
  "* Bij 2 kleuren: band ~ 0,5h. Voor bundels mag de schouderkleur gelijk zijn aan de body kleur.",
  "**Alleen verplicht voor vloeibare gassen zoals CO2, N2O of acetyleen!",
] as const;

export const BUNDLE_CHECKS: CheckDefinition[] = [
  { key: "afpersen", group: "Manifold:", label: "Afpersen (testen op lekkages)", allowNvt: false },
  { key: "eigenaar", group: "Stempelplaat:", label: "Eigenaar", italic: true, allowNvt: false },
  { key: "serienummer", group: "Stempelplaat:", label: "Serienummer", italic: true, allowNvt: false },
  { key: "keurdatum", group: "Stempelplaat:", label: "Keurdatum", italic: true, allowNvt: false },
  { key: "volume", group: "Stempelplaat:", label: "Volume/waterinhoud", italic: true, allowNvt: false },
  { key: "leeggewicht", group: "Stempelplaat:", label: "Leeggewicht/Tarra", italic: true, allowNvt: false },
  { key: "vulgewicht", group: "Stempelplaat:", label: "Vulgewicht/Netto*", italic: true, allowNvt: true, nvtLabel: "N.v.t." },
  { key: "totaal_gewicht", group: "Stempelplaat:", label: "Totaal gewicht/Bruto*", italic: true, allowNvt: true, nvtLabel: "N.v.t." },
];

export const BUNDLE_FOOTNOTES = [
  "*Alleen verplicht voor vloeibare gassen zoals CO2, N2O of acetyleen!",
] as const;

export const VALVE_CHECKS: CheckDefinition[] = [
  { key: "kap", group: "Kap:", label: "Kap", allowNvt: true, nvtLabel: "N.v.t.*" },
  { key: "bediening", group: "Bediening:", label: "Bediening", allowNvt: false },
  { key: "draad_conditie", group: "Draad:", label: "Conditie", allowNvt: true, nvtLabel: "N.v.t.**" },
];

export const VALVE_FOOTNOTES = [
  "*Indien zonder kap. **Indien gemonteerd geleverd.",
] as const;

export type FindingsMap = Record<string, FindingValue>;

export interface EquipmentChecklist {
  id: string;
  doc_code: string;
  doc_revision_date: string;
  location: ChecklistLocation;
  status: ChecklistStatus;
  order_number: string;
  supplier: string;
  received_date: string;
  owner: string;
  quantity: number | null;
  volume_liters: string;
  product_categories: string[];
  cylinder_conditions: string[];
  valve_conditions: string[];
  valve_types: string[];
  cylinder_serial_number: string;
  cylinder_checks: FindingsMap;
  cylinder_remarks: string;
  bundle_serial_number: string;
  bundle_checks: FindingsMap;
  bundle_remarks: string;
  valve_serial_number: string;
  valve_cap_types: string[];
  valve_operation_types: string[];
  valve_checks: FindingsMap;
  valve_remarks: string;
  inspector_name: string;
  inspector_date: string;
  inspector_signature: string;
  qc_decision: QcDecision | null;
  qc_name: string;
  qc_date: string;
  qc_signature: string;
  created_by: string | null;
  qc_signed_by: string | null;
  finalized_at: string | null;
  created_at: string;
  updated_at: string;
}

export function todayIsoDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function createEmptyChecklist(
  location: ChecklistLocation = "sol_emmen",
  inspectorName = "",
): EquipmentChecklist {
  const today = todayIsoDate();
  return {
    id: "",
    doc_code: CHECKLIST_DOC_CODE,
    doc_revision_date: CHECKLIST_DOC_REVISION_DATE,
    location,
    status: "concept",
    order_number: "",
    supplier: "",
    received_date: today,
    owner: "SOL",
    quantity: null,
    volume_liters: "",
    product_categories: [],
    cylinder_conditions: [],
    valve_conditions: [],
    valve_types: [],
    cylinder_serial_number: "",
    cylinder_checks: {},
    cylinder_remarks: "",
    bundle_serial_number: "",
    bundle_checks: {},
    bundle_remarks: "",
    valve_serial_number: "",
    valve_cap_types: [],
    valve_operation_types: [],
    valve_checks: {},
    valve_remarks: "",
    inspector_name: inspectorName,
    inspector_date: today,
    inspector_signature: "",
    qc_decision: null,
    qc_name: "",
    qc_date: "",
    qc_signature: "",
    created_by: null,
    qc_signed_by: null,
    finalized_at: null,
    created_at: "",
    updated_at: "",
  };
}

export function locationLabel(loc: ChecklistLocation | string | null | undefined): string {
  return loc === "sol_tilburg" ? "SOL Tilburg" : "SOL Emmen";
}

export function countNonConform(item: Pick<EquipmentChecklist, "cylinder_checks" | "bundle_checks" | "valve_checks">): number {
  const maps = [item.cylinder_checks, item.bundle_checks, item.valve_checks];
  let count = 0;
  for (const map of maps) {
    if (!map) continue;
    for (const val of Object.values(map)) {
      if (val === "niet_conform") count += 1;
    }
  }
  return count;
}

export function checklistSummaryStats(items: EquipmentChecklist[]) {
  let draft = 0;
  let released = 0;
  let rejected = 0;
  let withNonConform = 0;
  for (const item of items) {
    if (item.status === "concept") draft += 1;
    else if (item.qc_decision === "vrijgegeven") released += 1;
    else if (item.qc_decision === "afgekeurd") rejected += 1;
    if (countNonConform(item) > 0) withNonConform += 1;
  }
  return {
    total: items.length,
    draft,
    released,
    rejected,
    withNonConform,
  };
}

export function toggleArrayValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export function validateChecklist(
  item: EquipmentChecklist,
  finalize: boolean,
): string | null {
  if (!item.order_number.trim() && !item.supplier.trim() && !item.cylinder_serial_number.trim() && !item.bundle_serial_number.trim()) {
    return "Vul minimaal een ordernummer, leverancier of serienummer in.";
  }
  if (item.quantity !== null && (!Number.isInteger(item.quantity) || item.quantity < 0)) {
    return "Aantal (stuks) moet een geldig geheel getal zijn.";
  }
  if (finalize) {
    if (!item.inspector_name.trim()) {
      return "Vul de naam van de controleur in voordat je definitief afrondt.";
    }
    if (!item.qc_decision) {
      return "Kies eerst bij QC: Vrijgegeven of Afgekeurd.";
    }
    if (!item.qc_name.trim()) {
      return "Vul de naam van de QC-controleur in om af te ronden.";
    }
  }
  return null;
}

export function rowToChecklist(row: Record<string, any>): EquipmentChecklist {
  return {
    id: String(row.id ?? ""),
    doc_code: String(row.doc_code ?? CHECKLIST_DOC_CODE),
    doc_revision_date: String(row.doc_revision_date ?? CHECKLIST_DOC_REVISION_DATE),
    location: row.location === "sol_tilburg" ? "sol_tilburg" : "sol_emmen",
    status: row.status === "afgerond" ? "afgerond" : "concept",
    order_number: String(row.order_number ?? ""),
    supplier: String(row.supplier ?? ""),
    received_date: String(row.received_date ?? ""),
    owner: String(row.owner ?? ""),
    quantity: row.quantity == null ? null : Number(row.quantity),
    volume_liters: String(row.volume_liters ?? ""),
    product_categories: Array.isArray(row.product_categories) ? row.product_categories : [],
    cylinder_conditions: Array.isArray(row.cylinder_conditions) ? row.cylinder_conditions : [],
    valve_conditions: Array.isArray(row.valve_conditions) ? row.valve_conditions : [],
    valve_types: Array.isArray(row.valve_types) ? row.valve_types : [],
    cylinder_serial_number: String(row.cylinder_serial_number ?? ""),
    cylinder_checks: (row.cylinder_checks && typeof row.cylinder_checks === "object") ? row.cylinder_checks : {},
    cylinder_remarks: String(row.cylinder_remarks ?? ""),
    bundle_serial_number: String(row.bundle_serial_number ?? ""),
    bundle_checks: (row.bundle_checks && typeof row.bundle_checks === "object") ? row.bundle_checks : {},
    bundle_remarks: String(row.bundle_remarks ?? ""),
    valve_serial_number: String(row.valve_serial_number ?? ""),
    valve_cap_types: Array.isArray(row.valve_cap_types) ? row.valve_cap_types : [],
    valve_operation_types: Array.isArray(row.valve_operation_types) ? row.valve_operation_types : [],
    valve_checks: (row.valve_checks && typeof row.valve_checks === "object") ? row.valve_checks : {},
    valve_remarks: String(row.valve_remarks ?? ""),
    inspector_name: String(row.inspector_name ?? ""),
    inspector_date: String(row.inspector_date ?? ""),
    inspector_signature: String(row.inspector_signature ?? ""),
    qc_decision: row.qc_decision === "vrijgegeven" || row.qc_decision === "afgekeurd" ? row.qc_decision : null,
    qc_name: String(row.qc_name ?? ""),
    qc_date: String(row.qc_date ?? ""),
    qc_signature: String(row.qc_signature ?? ""),
    created_by: row.created_by ? String(row.created_by) : null,
    qc_signed_by: row.qc_signed_by ? String(row.qc_signed_by) : null,
    finalized_at: row.finalized_at ? String(row.finalized_at) : null,
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

export function checklistToPayload(
  item: EquipmentChecklist,
  opts: { userId: string; finalize?: boolean },
): Record<string, unknown> {
  const nullify = (v: string) => (v.trim() ? v.trim() : null);
  const status: ChecklistStatus = opts.finalize ? "afgerond" : "concept";
  const payload: Record<string, unknown> = {
    doc_code: CHECKLIST_DOC_CODE,
    doc_revision_date: CHECKLIST_DOC_REVISION_DATE,
    location: item.location,
    status,
    order_number: nullify(item.order_number),
    supplier: nullify(item.supplier),
    received_date: nullify(item.received_date),
    owner: nullify(item.owner),
    quantity: item.quantity,
    volume_liters: nullify(item.volume_liters),
    product_categories: item.product_categories,
    cylinder_conditions: item.cylinder_conditions,
    valve_conditions: item.valve_conditions,
    valve_types: item.valve_types,
    cylinder_serial_number: nullify(item.cylinder_serial_number),
    cylinder_checks: item.cylinder_checks,
    cylinder_remarks: nullify(item.cylinder_remarks),
    bundle_serial_number: nullify(item.bundle_serial_number),
    bundle_checks: item.bundle_checks,
    bundle_remarks: nullify(item.bundle_remarks),
    valve_serial_number: nullify(item.valve_serial_number),
    valve_cap_types: item.valve_cap_types,
    valve_operation_types: item.valve_operation_types,
    valve_checks: item.valve_checks,
    valve_remarks: nullify(item.valve_remarks),
    inspector_name: nullify(item.inspector_name),
    inspector_date: nullify(item.inspector_date),
    inspector_signature: nullify(item.inspector_signature),
    qc_decision: item.qc_decision,
    qc_name: nullify(item.qc_name),
    qc_date: nullify(item.qc_date),
    qc_signature: nullify(item.qc_signature),
  };

  if (opts.finalize) {
    payload.qc_signed_by = opts.userId;
    payload.finalized_at = new Date().toISOString();
  }
  return payload;
}
