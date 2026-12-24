import { format } from "date-fns";

export const DRY_ICE_QUICK_QUANTITIES = [5, 10, 20, 30, 60, 120, 200, 360] as const;

export const DRY_ICE_QUICK_STEP_AMOUNTS = [-30, -5, 5, 30] as const;

const PREFS_STORAGE_KEY = "sol_dry_ice_quick_entry_v1";

export interface QuickCustomerPreset {
  customerId: string;
  customerName: string;
  orderCount: number;
  lastQuantityKg: number;
  lastProductTypeId: string | null;
  lastPackagingId: string | null;
  lastScheduledDate: string;
}

export interface DryIceOrderSummaryLike {
  customer_id: string | null;
  customer_name: string;
  quantity_kg: number;
  product_type_id: string | null;
  packaging_id: string | null;
  scheduled_date: string;
}

export interface DryIceEntryPreferences {
  customerId?: string;
  customerName?: string;
  quantityKg?: number;
  productTypeId?: string;
  packagingId?: string;
  alreadyCompleted?: boolean;
}

export interface BuildDryIceOrderPayloadInput {
  orderNumber: string;
  customerId: string | null;
  customerName: string;
  quantityKg: number;
  productTypeId: string;
  packagingId: string | null;
  packagingName?: string | null;
  boxCount?: number | null;
  containerHasWheels?: boolean | null;
  notes?: string | null;
  scheduledDate: Date;
  createdBy: string;
  alreadyCompleted: boolean;
  location: "sol_emmen" | "sol_tilburg";
  isRecurring?: boolean;
  recurrenceEndDate?: Date | null;
  parentOrderId?: string | null;
}

export interface DryIcePackagingOptionLike {
  id: string;
  name: string;
  capacity_kg?: number | string | null;
}

export interface PackagingMatchResult {
  packagingId: string;
  boxCount: number | null;
  defaultHasWheels: boolean | null;
}

/**
 * Extract numeric capacity in kg from a dry-ice packaging option.
 */
export function getPackagingCapacityKg(pkg: DryIcePackagingOptionLike): number | null {
  if (pkg.capacity_kg !== undefined && pkg.capacity_kg !== null && pkg.capacity_kg !== "") {
    const parsed = Number(pkg.capacity_kg);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  const match = pkg.name.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
  if (!match) return null;
  const parsed = Number(match[1].replace(",", "."));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Resolve the matching packaging option for an exact dry-ice weight (e.g. 200 kg -> 200KG container).
 * Returns default wheel setting for known container sizes (120/200 -> true, 360 -> false).
 */
export function resolvePackagingForQuantity(
  quantityKg: number | null,
  packagingOptions: DryIcePackagingOptionLike[]
): PackagingMatchResult | null {
  if (!quantityKg || quantityKg <= 0 || packagingOptions.length === 0) return null;

  const exact = packagingOptions.find((pkg) => {
    const cap = getPackagingCapacityKg(pkg);
    return cap !== null && Math.abs(cap - quantityKg) < 0.001;
  });
  if (!exact) return null;

  const lowerName = exact.name.toLowerCase();
  const isEps = lowerName.includes("eps");
  const isKunststof = lowerName.includes("kunststof");

  let defaultHasWheels: boolean | null = null;
  if (isKunststof) {
    if (Math.abs(quantityKg - 120) < 0.001 || Math.abs(quantityKg - 200) < 0.001) {
      defaultHasWheels = true;
    } else if (Math.abs(quantityKg - 360) < 0.001) {
      defaultHasWheels = false;
    }
  }

  return {
    packagingId: exact.id,
    boxCount: isEps ? 1 : null,
    defaultHasWheels,
  };
}

/**
 * Decide whether an already selected fixed-capacity packaging should stay selected
 * for a quantity that has no exact single-unit match (keeps exact multiples like 240 kg = 2x 120 kg).
 */
export function shouldKeepPackagingForQuantity(
  quantityKg: number | null,
  currentPackaging: DryIcePackagingOptionLike | undefined
): boolean {
  if (!currentPackaging) return false;
  const cap = getPackagingCapacityKg(currentPackaging);
  if (cap === null) return true;
  if (!quantityKg || quantityKg <= 0) return false;
  const ratio = quantityKg / cap;
  return ratio >= 1 && Math.abs(ratio - Math.round(ratio)) < 0.001;
}

/**
 * Parse a numeric dry-ice weight input string (supporting Dutch commas).
 */
export function parseDryIceKgInput(raw: string): number | null {
  const normalized = raw.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 50000) {
    return null;
  }
  return Math.round(parsed * 100) / 100;
}

/**
 * Format a numeric weight value cleanly for text input fields.
 */
export function formatDryIceKgInput(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "";
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

/**
 * Pick the most frequent and most recent customers from loaded orders for 1-click entry.
 */
export function extractQuickCustomers(
  orders: DryIceOrderSummaryLike[],
  limit = 5
): QuickCustomerPreset[] {
  const byCustomer = new Map<string, QuickCustomerPreset>();

  for (const order of orders) {
    const trimmedName = order.customer_name?.trim();
    if (!trimmedName || !order.customer_id) continue;

    const key = order.customer_id;
    const existing = byCustomer.get(key);
    if (!existing) {
      byCustomer.set(key, {
        customerId: order.customer_id,
        customerName: trimmedName,
        orderCount: 1,
        lastQuantityKg: order.quantity_kg,
        lastProductTypeId: order.product_type_id,
        lastPackagingId: order.packaging_id,
        lastScheduledDate: order.scheduled_date,
      });
      continue;
    }

    existing.orderCount += 1;
    if (order.scheduled_date >= existing.lastScheduledDate) {
      existing.lastScheduledDate = order.scheduled_date;
      existing.lastQuantityKg = order.quantity_kg;
      existing.lastProductTypeId = order.product_type_id;
      existing.lastPackagingId = order.packaging_id;
      existing.customerName = trimmedName;
    }
  }

  return Array.from(byCustomer.values())
    .sort((a, b) => {
      if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
      return b.lastScheduledDate.localeCompare(a.lastScheduledDate);
    })
    .slice(0, limit);
}

/**
 * Resolve default product type ID, prioritizing configured default and 9mm pellets.
 */
export function resolveDefaultProductTypeId(
  productTypes: { id: string; name: string }[],
  configuredDefaultId?: string | null
): string {
  if (productTypes.length === 0) return "";
  if (configuredDefaultId && productTypes.some((pt) => pt.id === configuredDefaultId)) {
    return configuredDefaultId;
  }
  const nineMm = productTypes.find((pt) => pt.name.toLowerCase().includes("9mm"));
  return nineMm?.id || productTypes[0].id;
}

/**
 * Generate a unique dry-ice order number (`DI-YYYYMMDD-XXX`).
 */
export function generateDryIceOrderNumber(now: Date = new Date()): string {
  const datePart = format(now, "yyyyMMdd");
  const randomPart = Math.floor(Math.random() * 1000)
    .toString()
    .padStart(3, "0");
  return `DI-${datePart}-${randomPart}`;
}

/**
 * Build a validated payload for creating a dry-ice order.
 */
export function buildDryIceOrderPayload(input: BuildDryIceOrderPayloadInput) {
  const pkgName = (input.packagingName || "").toLowerCase();
  const isEpsPackaging = pkgName.includes("eps");
  const isKunststofContainer = pkgName.includes("kunststof");

  return {
    order_number: input.orderNumber,
    customer_name: input.customerName.trim(),
    customer_id: input.customerId || null,
    quantity_kg: input.quantityKg,
    product_type: "blocks" as "blocks" | "pellets" | "sticks",
    product_type_id: input.productTypeId,
    packaging_id: input.packagingId || null,
    box_count: isEpsPackaging ? Math.max(1, Math.round(input.boxCount || 1)) : null,
    container_has_wheels: isKunststofContainer ? (input.containerHasWheels ?? null) : null,
    notes: input.notes?.trim() || null,
    created_by: input.createdBy,
    is_recurring: !!input.isRecurring,
    recurrence_end_date:
      input.isRecurring && input.recurrenceEndDate
        ? format(input.recurrenceEndDate, "yyyy-MM-dd")
        : null,
    status: input.alreadyCompleted ? ("completed" as const) : ("pending" as const),
    location: input.location,
    scheduled_date: format(input.scheduledDate, "yyyy-MM-dd"),
    parent_order_id: input.parentOrderId ?? null,
  };
}

/**
 * Load remembered dry-ice quick-entry defaults from localStorage.
 */
export function loadDryIceEntryPreferences(): DryIceEntryPreferences {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

/**
 * Save remembered dry-ice quick-entry defaults to localStorage.
 */
export function saveDryIceEntryPreferences(prefs: DryIceEntryPreferences): void {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    const current = loadDryIceEntryPreferences();
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}
