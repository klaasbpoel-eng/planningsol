/**
 * Domeinregels voor de jaarlijkse telling van onbekende emballage (alleen SOL Emmen).
 * Houdt categorieën, statussen, dubbele-codecontrole, validatie en Excel-export
 * op één plek zodat scherm, tests en export altijd dezelfde cijfers en labels gebruiken.
 */

export const INVENTORY_LOCATION = "sol_emmen" as const;
export const INVENTORY_LOCATION_LABEL = "SOL Emmen";
export const INVENTORY_TABLE = "inventory_count_items";
export const LAST_ZONE_STORAGE_KEY = "sol_inventory_count_last_zone_v1";

export type InventoryCategory = "cilinder" | "bundel" | "eps_doos" | "droogijscontainer" | "overig";
export type InventoryReason = "niet_in_erp" | "onleesbare_barcode" | "geen_label" | "vreemd_eigendom" | "overig";
export type InventoryStatus = "nieuw" | "in_onderzoek" | "verwerkt_in_erp" | "vreemd_retour" | "afvoeren";
export type InventoryOwnerType = "sol" | "vreemd" | "onbekend";
export type InventoryCondition = "goed" | "beschadigd" | "afkeur" | "onbekend";

export interface InventoryCountItem {
  id: string;
  count_year: number;
  count_date: string;
  location: typeof INVENTORY_LOCATION;
  category: InventoryCategory;
  reason: InventoryReason;
  status: InventoryStatus;
  quantity: number;
  scan_code: string | null;
  temp_label: string | null;
  zone: string | null;
  serial_number: string | null;
  owner_type: InventoryOwnerType | null;
  gas_description: string | null;
  capacity_label: string | null;
  inspection_date: string | null;
  packaging_type: string | null;
  has_wheels: boolean | null;
  condition: InventoryCondition | null;
  customer_imprint: string | null;
  notes: string | null;
  erp_reference: string | null;
  counted_by: string | null;
  counted_by_email: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface InventoryFormValues {
  count_year: number;
  count_date: string;
  category: InventoryCategory;
  reason: InventoryReason;
  status: InventoryStatus;
  quantity: number;
  scan_code: string;
  temp_label: string;
  zone: string;
  serial_number: string;
  owner_type: InventoryOwnerType | "";
  gas_description: string;
  capacity_label: string;
  inspection_date: string;
  packaging_type: string;
  has_wheels: "onbekend" | "ja" | "nee";
  condition: InventoryCondition | "";
  customer_imprint: string;
  notes: string;
  erp_reference: string;
}

export interface InventoryFilters {
  year?: number | null;
  category?: InventoryCategory | "alle";
  status?: InventoryStatus | "alle";
  reason?: InventoryReason | "alle";
  search?: string;
}

export const INVENTORY_CATEGORIES: { value: InventoryCategory; label: string; shortLabel: string }[] = [
  { value: "cilinder", label: "Cilinder", shortLabel: "Cilinder" },
  { value: "bundel", label: "Bundel", shortLabel: "Bundel" },
  { value: "eps_doos", label: "EPS-doos", shortLabel: "EPS-doos" },
  { value: "droogijscontainer", label: "Droogijscontainer", shortLabel: "Container" },
  { value: "overig", label: "Overig", shortLabel: "Overig" },
];

export const INVENTORY_REASONS: { value: InventoryReason; label: string }[] = [
  { value: "niet_in_erp", label: "Niet in ERP" },
  { value: "onleesbare_barcode", label: "Onleesbare barcode" },
  { value: "geen_label", label: "Geen barcode/label" },
  { value: "vreemd_eigendom", label: "Vreemd eigendom" },
  { value: "overig", label: "Overig" },
];

export const INVENTORY_STATUSES: { value: InventoryStatus; label: string; isOpen: boolean }[] = [
  { value: "nieuw", label: "Nieuw", isOpen: true },
  { value: "in_onderzoek", label: "In onderzoek", isOpen: true },
  { value: "verwerkt_in_erp", label: "Verwerkt in ERP", isOpen: false },
  { value: "vreemd_retour", label: "Vreemd retour", isOpen: false },
  { value: "afvoeren", label: "Afvoeren", isOpen: false },
];

export const INVENTORY_OWNERS: { value: InventoryOwnerType; label: string }[] = [
  { value: "onbekend", label: "Onbekend" },
  { value: "sol", label: "SOL" },
  { value: "vreemd", label: "Vreemd / derde" },
];

export const INVENTORY_CONDITIONS: { value: InventoryCondition; label: string }[] = [
  { value: "goed", label: "Goed" },
  { value: "beschadigd", label: "Beschadigd" },
  { value: "afkeur", label: "Afkeur" },
  { value: "onbekend", label: "Onbekend" },
];

export const CATEGORY_LABELS: Record<InventoryCategory, string> = Object.fromEntries(
  INVENTORY_CATEGORIES.map((c) => [c.value, c.label]),
) as Record<InventoryCategory, string>;

export const REASON_LABELS: Record<InventoryReason, string> = Object.fromEntries(
  INVENTORY_REASONS.map((r) => [r.value, r.label]),
) as Record<InventoryReason, string>;

export const STATUS_LABELS: Record<InventoryStatus, string> = Object.fromEntries(
  INVENTORY_STATUSES.map((s) => [s.value, s.label]),
) as Record<InventoryStatus, string>;

export const OWNER_LABELS: Record<InventoryOwnerType, string> = Object.fromEntries(
  INVENTORY_OWNERS.map((o) => [o.value, o.label]),
) as Record<InventoryOwnerType, string>;

export const CONDITION_LABELS: Record<InventoryCondition, string> = Object.fromEntries(
  INVENTORY_CONDITIONS.map((c) => [c.value, c.label]),
) as Record<InventoryCondition, string>;

const OPEN_STATUSES = new Set<InventoryStatus>(INVENTORY_STATUSES.filter((s) => s.isOpen).map((s) => s.value));

export function isOpenInventoryStatus(status: InventoryStatus): boolean {
  return OPEN_STATUSES.has(status);
}

export function isCylinderCategory(category: InventoryCategory): boolean {
  return category === "cilinder" || category === "bundel";
}

export function isDryIcePackagingCategory(category: InventoryCategory): boolean {
  return category === "eps_doos" || category === "droogijscontainer";
}

export function defaultCountYear(now: Date = new Date()): number {
  return now.getFullYear();
}

export function defaultCountDate(year: number): string {
  return `${year}-12-31`;
}

export function createEmptyInventoryForm(
  year: number = defaultCountYear(),
  overrides?: Partial<InventoryFormValues>,
): InventoryFormValues {
  return {
    count_year: year,
    count_date: defaultCountDate(year),
    category: "cilinder",
    reason: "niet_in_erp",
    status: "nieuw",
    quantity: 1,
    scan_code: "",
    temp_label: "",
    zone: "",
    serial_number: "",
    owner_type: "onbekend",
    gas_description: "",
    capacity_label: "",
    inspection_date: "",
    packaging_type: "",
    has_wheels: "onbekend",
    condition: "onbekend",
    customer_imprint: "",
    notes: "",
    erp_reference: "",
    ...overrides,
  };
}

export function itemToFormValues(item: InventoryCountItem): InventoryFormValues {
  return {
    count_year: item.count_year,
    count_date: item.count_date,
    category: item.category,
    reason: item.reason,
    status: item.status,
    quantity: item.quantity,
    scan_code: item.scan_code ?? "",
    temp_label: item.temp_label ?? "",
    zone: item.zone ?? "",
    serial_number: item.serial_number ?? "",
    owner_type: item.owner_type ?? "",
    gas_description: item.gas_description ?? "",
    capacity_label: item.capacity_label ?? "",
    inspection_date: item.inspection_date ?? "",
    packaging_type: item.packaging_type ?? "",
    has_wheels: item.has_wheels === true ? "ja" : item.has_wheels === false ? "nee" : "onbekend",
    condition: item.condition ?? "",
    customer_imprint: item.customer_imprint ?? "",
    notes: item.notes ?? "",
    erp_reference: item.erp_reference ?? "",
  };
}

/**
 * Normaliseer een barcode of tijdelijk stickerlabel (hoofdletters, zonder omliggende spaties).
 */
export function normalizeCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, " ");
  return cleaned.length > 0 ? cleaned.slice(0, 64) : null;
}

function cleanText(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizePrefix(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
  return cleaned || "ONB";
}

export function formatTempLabel(prefix: string, number: number, pad = 3): string {
  const safePrefix = normalizePrefix(prefix);
  const safeNumber = Math.max(1, Math.floor(number));
  return `${safePrefix}${String(safeNumber).padStart(pad, "0")}`;
}

export function generateTempLabelRange(prefix: string, start: number, count: number, pad = 3): string[] {
  const safeStart = Math.max(1, Math.floor(start));
  const safeCount = Math.min(200, Math.max(1, Math.floor(count)));
  return Array.from({ length: safeCount }, (_, index) => formatTempLabel(prefix, safeStart + index, pad));
}

export function nextSuggestedTempLabelNumber(
  items: Pick<InventoryCountItem, "temp_label" | "count_year">[],
  year: number,
  prefix = "ONB",
): number {
  const safePrefix = normalizePrefix(prefix);
  const pattern = new RegExp(`^${safePrefix}(\\d+)$`, "i");
  let maxNum = 0;
  for (const item of items) {
    if (item.count_year !== year || !item.temp_label) continue;
    const match = item.temp_label.trim().match(pattern);
    if (!match) continue;
    const value = Number.parseInt(match[1], 10);
    if (Number.isFinite(value) && value > maxNum) maxNum = value;
  }
  return maxNum + 1;
}

export function nextSuggestedTempLabel(
  items: Pick<InventoryCountItem, "temp_label" | "count_year">[],
  year: number,
  prefix = "ONB",
): string {
  return formatTempLabel(prefix, nextSuggestedTempLabelNumber(items, year, prefix));
}

export interface DuplicateMatch {
  field: "scan_code" | "temp_label";
  value: string;
  item: InventoryCountItem;
}

/**
 * Controleer of dezelfde scan-code of hetzelfde tijdelijke label al in hetzelfde teljaar staat.
 */
export function findDuplicateMatch(
  items: InventoryCountItem[],
  check: { scanCode?: string | null; tempLabel?: string | null; year: number; excludeId?: string },
): DuplicateMatch | null {
  const scanNorm = normalizeCode(check.scanCode);
  const labelNorm = normalizeCode(check.tempLabel);

  for (const item of items) {
    if (item.count_year !== check.year) continue;
    if (check.excludeId && item.id === check.excludeId) continue;

    if (scanNorm && normalizeCode(item.scan_code) === scanNorm) {
      return { field: "scan_code", value: scanNorm, item };
    }
    if (labelNorm && normalizeCode(item.temp_label) === labelNorm) {
      return { field: "temp_label", value: labelNorm, item };
    }
  }
  return null;
}

export function validateInventoryForm(form: InventoryFormValues): string | null {
  if (!Number.isInteger(form.count_year) || form.count_year < 2020 || form.count_year > 2100) {
    return "Kies een geldig teljaar.";
  }
  if (!Number.isFinite(form.quantity) || form.quantity < 1 || form.quantity > 100000) {
    return "Aantal moet tussen 1 en 100.000 liggen.";
  }
  const hasAnyIdentifier = Boolean(
    normalizeCode(form.scan_code) ||
      normalizeCode(form.temp_label) ||
      cleanText(form.serial_number) ||
      cleanText(form.notes) ||
      cleanText(form.gas_description) ||
      cleanText(form.packaging_type) ||
      cleanText(form.customer_imprint),
  );
  if (!hasAnyIdentifier) {
    return "Vul minstens een scan-code, tijdelijk label, serienummer, type of opmerking in.";
  }
  return null;
}

export function buildInventoryPayload(
  form: InventoryFormValues,
  meta: { countedBy?: string | null; countedByEmail?: string | null; resolvedBy?: string | null; isUpdate?: boolean },
) {
  const isCyl = isCylinderCategory(form.category);
  const isPkg = isDryIcePackagingCategory(form.category);
  const isResolved = !isOpenInventoryStatus(form.status);

  const base = {
    count_year: Math.round(form.count_year),
    count_date: form.count_date || defaultCountDate(form.count_year),
    location: INVENTORY_LOCATION,
    category: form.category,
    reason: form.reason,
    status: form.status,
    quantity: Math.min(100000, Math.max(1, Math.round(form.quantity))),
    scan_code: normalizeCode(form.scan_code),
    temp_label: normalizeCode(form.temp_label),
    zone: cleanText(form.zone),
    serial_number: isCyl ? cleanText(form.serial_number) : null,
    owner_type: isCyl ? (form.owner_type || "onbekend") : null,
    gas_description: isCyl ? cleanText(form.gas_description) : null,
    capacity_label: isCyl ? cleanText(form.capacity_label) : null,
    inspection_date: isCyl ? cleanText(form.inspection_date) : null,
    packaging_type: isPkg ? cleanText(form.packaging_type) : null,
    has_wheels:
      form.category === "droogijscontainer"
        ? form.has_wheels === "ja"
          ? true
          : form.has_wheels === "nee"
            ? false
            : null
        : null,
    condition: form.condition || null,
    customer_imprint: isPkg || form.category === "overig" ? cleanText(form.customer_imprint) : null,
    notes: cleanText(form.notes),
    erp_reference: cleanText(form.erp_reference),
    resolved_by: isResolved ? (meta.resolvedBy ?? meta.countedBy ?? null) : null,
    resolved_at: isResolved ? new Date().toISOString() : null,
  };

  if (meta.isUpdate) {
    return base;
  }

  return {
    ...base,
    counted_by: meta.countedBy ?? null,
    counted_by_email: meta.countedByEmail ?? null,
  };
}

export function filterInventoryItems(items: InventoryCountItem[], filters: InventoryFilters): InventoryCountItem[] {
  const search = (filters.search ?? "").trim().toLowerCase();

  return items.filter((item) => {
    if (filters.year != null && item.count_year !== filters.year) return false;
    if (filters.category && filters.category !== "alle" && item.category !== filters.category) return false;
    if (filters.status && filters.status !== "alle" && item.status !== filters.status) return false;
    if (filters.reason && filters.reason !== "alle" && item.reason !== filters.reason) return false;

    if (search) {
      const haystack = [
        item.scan_code,
        item.temp_label,
        item.zone,
        item.serial_number,
        item.gas_description,
        item.capacity_label,
        item.inspection_date,
        item.packaging_type,
        item.customer_imprint,
        item.notes,
        item.erp_reference,
        item.counted_by_email,
        CATEGORY_LABELS[item.category],
        REASON_LABELS[item.reason],
        STATUS_LABELS[item.status],
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}

export interface InventorySummary {
  rows: number;
  totalUnits: number;
  openRows: number;
  openUnits: number;
  resolvedRows: number;
  resolvedUnits: number;
  byCategory: Record<InventoryCategory, number>;
  byStatus: Record<InventoryStatus, number>;
  byReason: Record<InventoryReason, number>;
}

export function summarizeInventoryItems(items: InventoryCountItem[]): InventorySummary {
  const byCategory: Record<InventoryCategory, number> = {
    cilinder: 0,
    bundel: 0,
    eps_doos: 0,
    droogijscontainer: 0,
    overig: 0,
  };
  const byStatus: Record<InventoryStatus, number> = {
    nieuw: 0,
    in_onderzoek: 0,
    verwerkt_in_erp: 0,
    vreemd_retour: 0,
    afvoeren: 0,
  };
  const byReason: Record<InventoryReason, number> = {
    niet_in_erp: 0,
    onleesbare_barcode: 0,
    geen_label: 0,
    vreemd_eigendom: 0,
    overig: 0,
  };

  let totalUnits = 0;
  let openRows = 0;
  let openUnits = 0;
  let resolvedRows = 0;
  let resolvedUnits = 0;

  for (const item of items) {
    const qty = Number.isFinite(item.quantity) ? item.quantity : 0;
    totalUnits += qty;
    byCategory[item.category] = (byCategory[item.category] ?? 0) + qty;
    byStatus[item.status] = (byStatus[item.status] ?? 0) + qty;
    byReason[item.reason] = (byReason[item.reason] ?? 0) + qty;
    if (isOpenInventoryStatus(item.status)) {
      openRows += 1;
      openUnits += qty;
    } else {
      resolvedRows += 1;
      resolvedUnits += qty;
    }
  }

  return {
    rows: items.length,
    totalUnits,
    openRows,
    openUnits,
    resolvedRows,
    resolvedUnits,
    byCategory,
    byStatus,
    byReason,
  };
}

export function buildInventoryExcelRows(items: InventoryCountItem[]): Record<string, string | number | null>[] {
  return items.map((item) => ({
    Teljaar: item.count_year,
    Teldatum: item.count_date,
    Locatie: INVENTORY_LOCATION_LABEL,
    Status: STATUS_LABELS[item.status] ?? item.status,
    Categorie: CATEGORY_LABELS[item.category] ?? item.category,
    Oorzaak: REASON_LABELS[item.reason] ?? item.reason,
    Aantal: item.quantity,
    "Scan-code": item.scan_code ?? "",
    "Tijdelijk label": item.temp_label ?? "",
    "Zone / plek": item.zone ?? "",
    Serienummer: item.serial_number ?? "",
    Eigenaar: item.owner_type ? OWNER_LABELS[item.owner_type] : "",
    "Gassoort / inhoud": item.gas_description ?? "",
    "Inhoud / druk": item.capacity_label ?? "",
    Keurdatum: item.inspection_date ?? "",
    "Type verpakking": item.packaging_type ?? "",
    Wielen: item.has_wheels === true ? "Ja" : item.has_wheels === false ? "Nee" : "",
    Staat: item.condition ? CONDITION_LABELS[item.condition] : "",
    "Klantopdruk / kenmerk": item.customer_imprint ?? "",
    Opmerking: item.notes ?? "",
    "ERP-referentie": item.erp_reference ?? "",
    "Geteld door": item.counted_by_email ?? "",
    "Geregistreerd op": item.created_at ? item.created_at.slice(0, 16).replace("T", " ") : "",
  }));
}

export function availableYears(items: Pick<InventoryCountItem, "count_year">[], currentYear = defaultCountYear()): number[] {
  const years = new Set<number>([currentYear, currentYear - 1]);
  for (const item of items) years.add(item.count_year);
  return [...years].sort((a, b) => b - a);
}

export function loadLastZone(): string {
  try {
    if (typeof window === "undefined" || !window.localStorage) return "";
    return window.localStorage.getItem(LAST_ZONE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveLastZone(zone: string): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(LAST_ZONE_STORAGE_KEY, zone.trim());
  } catch {
    // negeer opslagfout
  }
}

export function isMissingInventoryTableError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  if (err.code === "42P01" || err.code === "PGRST205") return true;
  const msg = (err.message ?? "").toLowerCase();
  return msg.includes("inventory_count_items") && (msg.includes("does not exist") || msg.includes("schema cache"));
}

export function isDuplicateInventoryError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as { code?: string; message?: string };
  return err.code === "23505" || (err.message ?? "").toLowerCase().includes("duplicate key");
}
