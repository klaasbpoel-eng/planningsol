import { cleanFillProductName } from "@/lib/fillPlanPresentation";

export const LEAD_TIME_SETTING_KEY = "fill_plan_lead_time";
export const LEAD_TIME_LOCAL_KEY = "sol_fill_plan_lead_time";

/** Maximale instelbare productiedoorlooptijd in werkdagen. */
export const MAX_LEAD_TIME_WORKDAYS = 20;

export interface LeadTimeConfig {
  /**
   * Standaard doorlooptijd in werkdagen voor alle producten (cilinders én bundels).
   * Standaard 1 werkdag: wat morgen geleverd moet worden, moet vandaag gevuld zijn
   * zodat het vanmiddag op de vrachtauto geladen kan worden.
   */
  defaultDays: number;
  /**
   * Afwijkende doorlooptijd (0 t/m MAX_LEAD_TIME_WORKDAYS werkdagen) per product,
   * vestiging, inhoud, verpakkingsvorm (cilinder/bundel) en drukgroep (200/300 bar).
   */
  overrides: Record<string, number>;
}

export const DEFAULT_LEAD_TIME_CONFIG: LeadTimeConfig = {
  defaultDays: 1,
  overrides: {},
};

export function clampLeadTimeDays(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(MAX_LEAD_TIME_WORKDAYS, Math.round(num)));
}

export function buildLeadTimeKey(item: {
  location: string;
  product: string;
  packageType?: string;
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle?: boolean;
}): string {
  const is300 = /300\s*bar/i.test(
    `${item.product || ""} ${item.packageType || ""}`,
  );
  // 300 bar wordt altijd in Emmen gevuld; normaliseer naar emmen zodat Tilburg-aanvoer dezelfde sleutel deelt.
  const loc = is300 ? "emmen" : (item.location || "").trim().toLowerCase();
  const prod = cleanFillProductName(item.product || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const liters = Math.round(
    item.isBundle
      ? item.displayCapacityLiters || item.capacityPerUnit || 0
      : item.capacityPerUnit || item.displayCapacityLiters || 0,
  );
  const pkgKind = item.isBundle ? "bundle" : "cyl";
  const barTag = is300 ? "300bar" : "std";
  return `${loc}__${prod}__${liters}__${pkgKind}__${barTag}`;
}

export function getLeadTimeForItem(
  item: Parameters<typeof buildLeadTimeKey>[0],
  config?: LeadTimeConfig,
): number {
  if (!config) return 0;
  const key = buildLeadTimeKey(item);
  if (Object.prototype.hasOwnProperty.call(config.overrides, key)) {
    return clampLeadTimeDays(config.overrides[key], config.defaultDays);
  }
  return clampLeadTimeDays(config.defaultDays, 0);
}

export function hasCustomLeadTime(
  item: Parameters<typeof buildLeadTimeKey>[0],
  config?: LeadTimeConfig,
): boolean {
  if (!config) return false;
  const key = buildLeadTimeKey(item);
  return (
    Object.prototype.hasOwnProperty.call(config.overrides, key) &&
    clampLeadTimeDays(config.overrides[key], config.defaultDays) !==
      clampLeadTimeDays(config.defaultDays, 0)
  );
}

export function maxConfiguredLeadTime(config?: LeadTimeConfig): number {
  if (!config) return 0;
  let max = clampLeadTimeDays(config.defaultDays, 0);
  for (const val of Object.values(config.overrides)) {
    const clamped = clampLeadTimeDays(val, 0);
    if (clamped > max) max = clamped;
  }
  return max;
}

export function parseLeadTimeConfig(raw: unknown): LeadTimeConfig {
  if (typeof raw !== "string" || raw.trim() === "") {
    return DEFAULT_LEAD_TIME_CONFIG;
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return DEFAULT_LEAD_TIME_CONFIG;
    }
    const obj = parsed as {
      defaultDays?: unknown;
      overrides?: unknown;
    };
    const defaultDays = clampLeadTimeDays(
      obj.defaultDays,
      DEFAULT_LEAD_TIME_CONFIG.defaultDays,
    );
    const overrides: Record<string, number> = {};
    if (
      obj.overrides &&
      typeof obj.overrides === "object" &&
      !Array.isArray(obj.overrides)
    ) {
      for (const [k, v] of Object.entries(
        obj.overrides as Record<string, unknown>,
      )) {
        const cleanKey = k.trim().toLowerCase();
        const num = Number(v);
        if (cleanKey !== "" && Number.isFinite(num) && num >= 0) {
          const days = clampLeadTimeDays(num, defaultDays);
          if (days !== defaultDays) {
            overrides[cleanKey] = days;
          }
        }
      }
    }
    return { defaultDays, overrides };
  } catch {
    return DEFAULT_LEAD_TIME_CONFIG;
  }
}

export function serializeLeadTimeConfig(config: LeadTimeConfig): string {
  const defaultDays = clampLeadTimeDays(
    config.defaultDays,
    DEFAULT_LEAD_TIME_CONFIG.defaultDays,
  );
  const overrides: Record<string, number> = {};
  for (const [k, v] of Object.entries(config.overrides || {}).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const cleanKey = k.trim().toLowerCase();
    const num = Number(v);
    if (cleanKey !== "" && Number.isFinite(num) && num >= 0) {
      const days = clampLeadTimeDays(num, defaultDays);
      if (days !== defaultDays) {
        overrides[cleanKey] = days;
      }
    }
  }
  return JSON.stringify({ defaultDays, overrides });
}
