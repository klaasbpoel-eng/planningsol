import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  isItalyOrderedProduct,
  type ItalyProductsConfig,
} from "@/lib/fillPlanItaly";
import {
  DEFAULT_LEAD_TIME_CONFIG,
  getLeadTimeForItem,
  type LeadTimeConfig,
} from "@/lib/fillPlanLeadTime";
import {
  computeMedian,
  computePercentile,
  fillRackSize,
  is300BarProduct,
  isExcludedFillPlanProduct,
  type CustomerScheduleInput,
  type FillPlanProductInput,
} from "@/lib/fillPlanning";
import { cleanFillProductName, containerUnitWord } from "@/lib/fillPlanPresentation";

export const MIN_STOCK_SETTING_KEY = "fill_plan_min_stock";
export const MIN_STOCK_LOCAL_KEY = "sol_fill_plan_min_stock";

/**
 * Kaart van effectieve minimumvoorraad per product + verpakking + vestiging + inhoud:
 * waarde = minimum aantal cilinders / dewars / bundels.
 */
export type MinStockMap = Record<string, number>;

export type MinStockServiceLevel = 90 | 95 | 98;

export type MinStockRegime =
  | "snelloper"
  | "periodiek"
  | "incidenteel"
  | "extern"
  | "via_emmen_300bar"
  | "geen_afname";

export interface MinStockConfig {
  /** Automatisch optimale minimumvoorraad bepalen uit de Afname-historie (standaard true). */
  autoOptimal: boolean;
  /** Doelservicegraad voor de veiligheidsvoorraad: 90% (zuinig), 95% (optimaal), 98% (ruim). */
  serviceLevel: MinStockServiceLevel;
  /**
   * Handmatige aanpassingen per productsleutel:
   * - `> 0`: handmatig ingesteld minimum
   * - `0`: minimumvoorraad expliciet uitgeschakeld voor dit specifieke product
   */
  overrides: Record<string, number>;
  /** Geeft aan of het nieuwe configuratieformaat al opgeslagen/gesynchroniseerd is in app_settings. */
  autoSynced: boolean;
}

export const DEFAULT_MIN_STOCK_CONFIG: MinStockConfig = {
  autoOptimal: true,
  serviceLevel: 95,
  overrides: {},
  autoSynced: false,
};

export interface OptimalMinStockEntry {
  key: string;
  legacyKey: string;
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  rackSize: number | null;
  leadTimeDays: number;
  startStockUnits: number;
  demand12wUnits: number;
  activeDays60: number;
  meanDailyUnits: number;
  dailyStdDevUnits: number;
  typicalDropUnits: number;
  optimalMinStock: number;
  regime: MinStockRegime;
  reason: string;
}

function normalizeDisplayLiters(item: {
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle?: boolean;
}): number {
  if (item.isBundle) {
    const disp = item.displayCapacityLiters || 0;
    return Math.round(disp >= 200 ? disp : item.capacityPerUnit && item.capacityPerUnit >= 200 ? item.capacityPerUnit : 800);
  }
  return Math.round(item.capacityPerUnit || item.displayCapacityLiters || 0);
}

const GENERIC_PACKAGE_TOKENS = new Set([
  "in",
  "cyl",
  "cyls",
  "cylinder",
  "cylinders",
  "cilinder",
  "cilinders",
  "cyilinders",
  "bundle",
  "bundles",
  "bundel",
  "bundels",
  "pakket",
  "pakketten",
  "bar",
  "200",
  "300",
  "200bar",
  "300bar",
  "alu",
  "aluminium",
  "aluminum",
  "steel",
  "staal",
  "stalen",
  "active",
  "act",
  "actief",
  "integrated",
  "geint",
  "geint",
  "geïnt",
  "gëint",
  "geintegreerd",
  "geïntegreerd",
  "pin",
  "index",
  "connection",
  "stijgbuis",
  "dip",
  "tube",
  "diptube",
  "siphon",
  "offshore",
  "offsh",
  "dnv",
  "quad",
  "dewar",
  "minibulk",
  "pallet",
  "tank",
  "l",
  "ltr",
  "liter",
]);

function extractDistinctPackageTokens(packageType: string): string[] {
  if (!packageType) return [];
  const normalized = packageType
    .toLowerCase()
    .replace(/\b(?:200|300)\s*bar\b/g, " ")
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:x\s*\d+(?:[.,]\d+)?)?\s*l(?:tr)?\b/g, " ")
    .replace(/[^a-z0-9à-ÿ]+/g, " ")
    .trim();
  if (!normalized) return [];
  const extras = new Set<string>();
  for (const raw of normalized.split(/\s+/)) {
    const token = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (!token || token.length < 2 || /^\d+$/.test(token)) continue;
    if (GENERIC_PACKAGE_TOKENS.has(token) || GENERIC_PACKAGE_TOKENS.has(raw)) continue;
    extras.add(token);
  }
  return Array.from(extras).sort();
}

function valveVariantTag(product: string, packageType = ""): string {
  const combined = `${product || ""} ${packageType || ""}`;
  const tags: string[] = [];
  if (/active\s+integrated|act(?:ief|\.)\s*g[eë][iï]nt/i.test(combined)) {
    tags.push("act_int");
  } else if (/integrated|g[eë][iï]nt/i.test(combined)) {
    tags.push("int");
  }
  if (/pin\s*index/i.test(combined)) tags.push("pin");
  if (/stijgbuis|dip\s*tube|diptube|siphon/i.test(combined)) tags.push("stijgbuis");
  if (/\boff[-\s]?sh(?:ore)?\.?\b|\bdnv\b/i.test(combined)) tags.push("offshore");
  if (/\bquad\b/i.test(combined)) tags.push("quad");
  for (const extra of extractDistinctPackageTokens(packageType)) {
    if (!tags.includes(extra)) tags.push(extra);
  }
  return tags.join("_");
}

/**
 * Oorspronkelijke 3-delige sleutel (`${loc}__${cleanProd}__${liters}`) voor volledige
 * achterwaartse compatibiliteit met bestaande handmatige instellingen en tests.
 */
export function buildMinStockKey(item: {
  location: string;
  product: string;
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle?: boolean;
}): string {
  const loc = (item.location || "").trim().toLowerCase();
  const prod = cleanFillProductName(item.product || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const liters = Math.round(
    item.isBundle
      ? item.displayCapacityLiters || item.capacityPerUnit || 0
      : item.capacityPerUnit || item.displayCapacityLiters || 0,
  );
  return `${loc}__${prod}__${liters}`;
}

/**
 * Verpakking-, druk- en ventielspecifieke sleutel zodat o.a. 200 bar vs. 300 bar,
 * cilinder vs. bundel en pin-index vs. geïntegreerd elk hun eigen optimale minimum krijgen.
 */
export function buildSpecificMinStockKey(item: {
  location: string;
  product: string;
  packageType?: string;
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle?: boolean;
}): string {
  const loc = (item.location || "").trim().toLowerCase();
  const combined = `${item.product || ""} ${item.packageType || ""}`;
  const is300 = /300\s*bar/i.test(combined);
  const prod = cleanFillProductName(item.product || "")
    .replace(/\b(?:200|300)\s*bar\b/gi, "")
    .replace(/\boff[-\s]?sh(?:ore)?\.?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const liters = normalizeDisplayLiters(item);
  const pkgKind = /dewar|minibulk|pallet|tank/i.test(combined)
    ? "liquid"
    : item.isBundle
      ? "bundle"
      : "cyl";
  const barTag = is300 ? "300bar" : "std";
  const valve = valveVariantTag(item.product || "", item.packageType || "");
  return valve
    ? `${loc}__${prod}__${liters}__${pkgKind}__${barTag}__${valve}`
    : `${loc}__${prod}__${liters}__${pkgKind}__${barTag}`;
}

export function getMinStockForItem(
  item: {
    location: string;
    product: string;
    packageType?: string;
    capacityPerUnit?: number;
    displayCapacityLiters?: number;
    isBundle?: boolean;
  },
  map?: MinStockMap,
): number {
  if (!map) return 0;
  const specificKey = buildSpecificMinStockKey(item);
  if (Object.prototype.hasOwnProperty.call(map, specificKey)) {
    const val = map[specificKey];
    return typeof val === "number" && Number.isFinite(val) && val > 0
      ? Math.round(val)
      : 0;
  }
  const legacyVal = map[buildMinStockKey(item)];
  return typeof legacyVal === "number" && Number.isFinite(legacyVal) && legacyVal > 0
    ? Math.round(legacyVal)
    : 0;
}

function normalizeServiceLevel(raw: unknown): MinStockServiceLevel {
  const n = Number(raw);
  if (n <= 90) return 90;
  if (n >= 98) return 98;
  return 95;
}

function serviceLevelZScore(level: MinStockServiceLevel): number {
  if (level >= 98) return 2.05;
  if (level <= 90) return 1.28;
  return 1.65;
}

export function parseMinStockMap(raw: unknown): MinStockMap {
  if (typeof raw !== "string" || raw.trim() === "") return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const obj = parsed as Record<string, unknown>;
    const source =
      "autoOptimal" in obj &&
      obj.values &&
      typeof obj.values === "object" &&
      !Array.isArray(obj.values)
        ? (obj.values as Record<string, unknown>)
        : "autoOptimal" in obj &&
            obj.overrides &&
            typeof obj.overrides === "object" &&
            !Array.isArray(obj.overrides)
          ? (obj.overrides as Record<string, unknown>)
          : obj;

    const out: MinStockMap = {};
    for (const [key, val] of Object.entries(source)) {
      if (key === "autoOptimal" || key === "serviceLevel" || key === "autoSynced") {
        continue;
      }
      const n = Number(val);
      if (key.trim() !== "" && Number.isFinite(n) && n > 0) {
        out[key.trim().toLowerCase()] = Math.round(n);
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function serializeMinStockMap(map: MinStockMap): string {
  const clean: MinStockMap = {};
  for (const [key, val] of Object.entries(map).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const n = Math.round(Number(val) || 0);
    if (key.trim() !== "" && n > 0) {
      clean[key.trim().toLowerCase()] = n;
    }
  }
  return JSON.stringify(clean);
}

export function parseMinStockConfig(raw: unknown): MinStockConfig {
  if (typeof raw !== "string" || raw.trim() === "") {
    return { ...DEFAULT_MIN_STOCK_CONFIG, overrides: {} };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_MIN_STOCK_CONFIG, overrides: {} };
    }
    const obj = parsed as Record<string, unknown>;

    // Gestructureerd configuratieformaat
    if ("autoOptimal" in obj) {
      const autoOptimal = obj.autoOptimal !== false;
      const serviceLevel =
        obj.serviceLevel !== undefined
          ? normalizeServiceLevel(obj.serviceLevel)
          : 95;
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
          const n = Number(v);
          if (cleanKey !== "" && Number.isFinite(n) && n >= 0) {
            overrides[cleanKey] = Math.min(9999, Math.round(n));
          }
        }
      }
      return {
        autoOptimal,
        serviceLevel,
        overrides,
        autoSynced: obj.autoSynced === true,
      };
    }

    // Bestaand plat formaat (handmatig ingevoerde sleutels): behoud ze als overrides én activeer autoOptimal
    const legacyOverrides: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj)) {
      const cleanKey = k.trim().toLowerCase();
      const n = Number(v);
      if (cleanKey !== "" && Number.isFinite(n) && n > 0) {
        legacyOverrides[cleanKey] = Math.min(9999, Math.round(n));
      }
    }
    return {
      autoOptimal: true,
      serviceLevel: 95,
      overrides: legacyOverrides,
      autoSynced: false,
    };
  } catch {
    return { ...DEFAULT_MIN_STOCK_CONFIG, overrides: {} };
  }
}

export function serializeMinStockConfig(
  config: MinStockConfig,
  resolvedValues?: MinStockMap,
): string {
  const cleanOverrides: Record<string, number> = {};
  for (const [k, v] of Object.entries(config.overrides || {}).sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const cleanKey = k.trim().toLowerCase();
    const n = Number(v);
    if (cleanKey !== "" && Number.isFinite(n) && n >= 0) {
      cleanOverrides[cleanKey] = Math.min(9999, Math.round(n));
    }
  }

  const cleanValues: MinStockMap = {};
  if (resolvedValues) {
    for (const [k, v] of Object.entries(resolvedValues).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const cleanKey = k.trim().toLowerCase();
      const n = Math.round(Number(v) || 0);
      if (cleanKey !== "" && n > 0) {
        cleanValues[cleanKey] = n;
      }
    }
  }

  return JSON.stringify({
    autoOptimal: config.autoOptimal !== false,
    serviceLevel: normalizeServiceLevel(config.serviceLevel),
    autoSynced: Boolean(config.autoSynced),
    overrides: cleanOverrides,
    ...(Object.keys(cleanValues).length > 0 ? { values: cleanValues } : {}),
  });
}

interface AggregatedInput {
  key: string;
  legacyKey: string;
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  startStockRaw: number;
  weekdayTotalsRaw: number[];
  weekdayBucketsRaw: number[][] | undefined;
  hasRealBuckets: boolean;
  seasonalFactor: number;
  customerSchedules: CustomerScheduleInput[];
  includesTilburgShuttle: boolean;
}

function addBuckets(
  target: number[][] | undefined,
  source: number[][] | undefined,
  fallbackTotals: number[],
): number[][] {
  const base =
    target ??
    Array.from({ length: 5 }, () => new Array<number>(12).fill(0));
  for (let d = 0; d < 5; d++) {
    for (let w = 0; w < 12; w++) {
      const addVal =
        source && source[d]
          ? source[d][w] || 0
          : (fallbackTotals[d] || 0) / 12;
      base[d][w] = (base[d][w] || 0) + addVal;
    }
  }
  return base;
}

function clampInt(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

/**
 * Berekent per product, verpakking en vestiging de optimale minimumvoorraad op basis van
 * de daadwerkelijke 12-weken Afname-historie (60 werkdagen), dagvariatie, typische klantafname,
 * productiedoorlooptijd, vulrekgrootte (16 of 60) en 300-bar Emmen-consolidatie.
 */
export function computeOptimalMinStockCatalog(
  inputs: FillPlanProductInput[],
  options: {
    serviceLevel?: MinStockServiceLevel;
    leadTimeConfig?: LeadTimeConfig;
    italyConfig?: ItalyProductsConfig;
  } = {},
): OptimalMinStockEntry[] {
  const serviceLevel = options.serviceLevel ?? 95;
  const leadTimeConfig = options.leadTimeConfig ?? DEFAULT_LEAD_TIME_CONFIG;
  const italyConfig = options.italyConfig ?? DEFAULT_ITALY_PRODUCTS_CONFIG;
  const z = serviceLevelZScore(serviceLevel);

  const aggregated = new Map<string, AggregatedInput>();
  const tilburg300DemandToMerge: FillPlanProductInput[] = [];

  const upsertAggregated = (input: FillPlanProductInput) => {
    const displayCapacityLiters = normalizeDisplayLiters(input);
    const normalizedItem = { ...input, displayCapacityLiters };
    const key = buildSpecificMinStockKey(normalizedItem);
    const legacyKey = buildMinStockKey(normalizedItem);
    const existing = aggregated.get(key);

    if (!existing) {
      aggregated.set(key, {
        key,
        legacyKey,
        product: input.product,
        packageType: input.packageType || "",
        location: input.location,
        capacityPerUnit: input.capacityPerUnit,
        displayCapacityLiters,
        isBundle: input.isBundle,
        packSize: input.isBundle ? Math.max(1, input.packSize || 1) : 1,
        startStockRaw: input.startStock || 0,
        weekdayTotalsRaw: [0, 1, 2, 3, 4].map(
          (i) => input.weekdayTotals12w[i] || 0,
        ),
        weekdayBucketsRaw: input.weekdayBuckets12w
          ? addBuckets(undefined, input.weekdayBuckets12w, input.weekdayTotals12w)
          : undefined,
        hasRealBuckets: Boolean(input.weekdayBuckets12w),
        seasonalFactor: input.seasonalFactor ?? 1.0,
        customerSchedules: [...(input.customerSchedules || [])],
        includesTilburgShuttle: false,
      });
    } else {
      existing.startStockRaw += input.startStock || 0;
      for (let d = 0; d < 5; d++) {
        existing.weekdayTotalsRaw[d] += input.weekdayTotals12w[d] || 0;
      }
      if (existing.hasRealBuckets || input.weekdayBuckets12w) {
        existing.weekdayBucketsRaw = addBuckets(
          existing.weekdayBucketsRaw,
          input.weekdayBuckets12w,
          input.weekdayTotals12w,
        );
        existing.hasRealBuckets = true;
      }
      existing.customerSchedules.push(...(input.customerSchedules || []));
      existing.seasonalFactor = Math.max(
        existing.seasonalFactor,
        input.seasonalFactor ?? 1.0,
      );
    }
  };

  for (const input of inputs) {
    if (!input.product || !input.location || input.product === "Onbekend") {
      continue;
    }
    if (isExcludedFillPlanProduct(input.product, input.packageType)) {
      continue;
    }
    upsertAggregated(input);
    if (
      is300BarProduct(input) &&
      input.location.trim().toLowerCase() === "tilburg"
    ) {
      tilburg300DemandToMerge.push(input);
    }
  }

  // 300 bar wordt uitsluitend in Emmen gevuld: neem Tilburgse 300 bar-afname mee in de Emmen-buffer
  for (const tilburgInput of tilburg300DemandToMerge) {
    const tilburgSum = tilburgInput.weekdayTotals12w.reduce(
      (s, v) => s + (v || 0),
      0,
    );
    if (tilburgSum <= 0 && (tilburgInput.customerSchedules?.length ?? 0) === 0) {
      continue;
    }
    const emmenEquivalent: FillPlanProductInput = {
      ...tilburgInput,
      location: "Emmen",
      startStock: 0,
    };
    const displayCapacityLiters = normalizeDisplayLiters(emmenEquivalent);
    const emmenKey = buildSpecificMinStockKey({
      ...emmenEquivalent,
      displayCapacityLiters,
    });
    if (!aggregated.has(emmenKey)) {
      upsertAggregated(emmenEquivalent);
    } else {
      const emmenEntry = aggregated.get(emmenKey)!;
      for (let d = 0; d < 5; d++) {
        emmenEntry.weekdayTotalsRaw[d] += tilburgInput.weekdayTotals12w[d] || 0;
      }
      if (emmenEntry.hasRealBuckets || tilburgInput.weekdayBuckets12w) {
        emmenEntry.weekdayBucketsRaw = addBuckets(
          emmenEntry.weekdayBucketsRaw,
          tilburgInput.weekdayBuckets12w,
          tilburgInput.weekdayTotals12w,
        );
        emmenEntry.hasRealBuckets = true;
      }
      emmenEntry.customerSchedules.push(...(tilburgInput.customerSchedules || []));
    }
    aggregated.get(emmenKey)!.includesTilburgShuttle = true;
  }

  const results: OptimalMinStockEntry[] = [];

  for (const item of aggregated.values()) {
    const unitDivisor = item.isBundle && item.packSize > 1 ? item.packSize : 1;
    const startStockUnits = Math.max(0, Math.round(item.startStockRaw / unitDivisor));
    const total12wUnitsExact =
      item.weekdayTotalsRaw.reduce((s, v) => s + (v || 0), 0) / unitDivisor;
    const demand12wUnits = Math.max(0, Math.round(total12wUnitsExact));
    const rackSize = fillRackSize(item);
    const leadTimeDays = getLeadTimeForItem(item, leadTimeConfig);

    // 1. 300 bar in Tilburg wordt vanuit Emmen bevoorraad op de wo/vr-rit
    if (
      is300BarProduct(item) &&
      item.location.trim().toLowerCase() === "tilburg"
    ) {
      results.push({
        key: item.key,
        legacyKey: item.legacyKey,
        product: item.product,
        packageType: item.packageType,
        location: item.location,
        capacityPerUnit: item.capacityPerUnit,
        displayCapacityLiters: item.displayCapacityLiters,
        isBundle: item.isBundle,
        packSize: item.packSize,
        rackSize,
        leadTimeDays,
        startStockUnits,
        demand12wUnits,
        activeDays60: 0,
        meanDailyUnits: 0,
        dailyStdDevUnits: 0,
        typicalDropUnits: 0,
        optimalMinStock: 0,
        regime: "via_emmen_300bar",
        reason: "300 bar wordt centraal in Emmen gevuld en gebufferd (wo/vr-rit)",
      });
      continue;
    }

    // 2. Extern bestelde producten (bv. Italië) horen niet op de eigen vulvloer
    if (isItalyOrderedProduct(item.product, italyConfig)) {
      results.push({
        key: item.key,
        legacyKey: item.legacyKey,
        product: item.product,
        packageType: item.packageType,
        location: item.location,
        capacityPerUnit: item.capacityPerUnit,
        displayCapacityLiters: item.displayCapacityLiters,
        isBundle: item.isBundle,
        packSize: item.packSize,
        rackSize,
        leadTimeDays,
        startStockUnits,
        demand12wUnits,
        activeDays60: 0,
        meanDailyUnits: 0,
        dailyStdDevUnits: 0,
        typicalDropUnits: 0,
        optimalMinStock: 0,
        regime: "extern",
        reason: "Extern besteld product (geen eigen vulling)",
      });
      continue;
    }

    // 3. Geen enkele recente afname of actief klantpatroon -> geen minimumvoorraad aanhouden
    if (total12wUnitsExact < 0.5 && item.customerSchedules.length === 0) {
      results.push({
        key: item.key,
        legacyKey: item.legacyKey,
        product: item.product,
        packageType: item.packageType,
        location: item.location,
        capacityPerUnit: item.capacityPerUnit,
        displayCapacityLiters: item.displayCapacityLiters,
        isBundle: item.isBundle,
        packSize: item.packSize,
        rackSize,
        leadTimeDays,
        startStockUnits,
        demand12wUnits: 0,
        activeDays60: 0,
        meanDailyUnits: 0,
        dailyStdDevUnits: 0,
        typicalDropUnits: 0,
        optimalMinStock: 0,
        regime: "geen_afname",
        reason: "Geen afname in de afgelopen 12 weken",
      });
      continue;
    }

    // 4. Bouw de 60 dagobservaties (in eenheden: cilinders/dewars/bundels)
    const dailyObs: number[] = [];
    let activeDays60 = 0;
    if (item.hasRealBuckets && item.weekdayBucketsRaw) {
      for (let d = 0; d < 5; d++) {
        for (let w = 0; w < 12; w++) {
          const v = (item.weekdayBucketsRaw[d]?.[w] || 0) / unitDivisor;
          dailyObs.push(v);
          if (v >= 0.25) activeDays60++;
        }
      }
    } else {
      for (let d = 0; d < 5; d++) {
        const wdUnits = (item.weekdayTotalsRaw[d] || 0) / unitDivisor;
        const avgDay = wdUnits / 12;
        const estActiveOnWeekday =
          wdUnits <= 0 ? 0 : Math.min(12, Math.max(1, Math.round(wdUnits)));
        activeDays60 += estActiveOnWeekday;
        for (let w = 0; w < 12; w++) {
          dailyObs.push(
            w < estActiveOnWeekday
              ? wdUnits / estActiveOnWeekday
              : avgDay > 1
                ? avgDay
                : 0,
          );
        }
      }
    }

    const nonZeroDays = dailyObs.filter((v) => v > 0.05);
    const medActive = nonZeroDays.length > 0 ? computeMedian(nonZeroDays) : 1;
    const p75Active =
      nonZeroDays.length > 0 ? computePercentile(nonZeroDays, 0.75) : 1;
    const spikeCap =
      nonZeroDays.length >= 4
        ? Math.max(p75Active * 2.5, medActive * 3, 1)
        : Infinity;

    const cappedObs = dailyObs.map((v) => Math.min(v, spikeCap));
    const seasonal = Math.min(1.35, Math.max(0.75, item.seasonalFactor || 1.0));
    const meanDailyUnits = (Math.max(total12wUnitsExact, 0.5) / 60) * seasonal;

    const obsMean =
      cappedObs.reduce((s, v) => s + v, 0) / Math.max(1, cappedObs.length);
    const variance =
      cappedObs.reduce((s, v) => s + (v - obsMean) ** 2, 0) /
      Math.max(1, cappedObs.length);
    const dailyStdDevUnits = Math.sqrt(variance) * Math.sqrt(seasonal);

    const custDrops = item.customerSchedules
      .map((c) => c.avgAmount / unitDivisor)
      .filter((v) => v > 0)
      .map((v) => Math.min(v, spikeCap));
    const dayDrop =
      nonZeroDays.length > 0
        ? Math.min(serviceLevel >= 98 ? p75Active : medActive, spikeCap)
        : 1;
    const typicalDropUnits =
      custDrops.length > 0
        ? Math.max(computeMedian(custDrops), dayDrop * 0.75)
        : dayDrop;

    const protectionDays =
      Math.max(1, 1 + leadTimeDays) + (item.includesTilburgShuttle ? 0.5 : 0);
    const ssRaw = z * dailyStdDevUnits * Math.sqrt(protectionDays);

    let regime: MinStockRegime;
    let optimal = 1;
    let reason = "";

    const unitLabel = (n: number) =>
      containerUnitWord(
        {
          isBundle: item.isBundle,
          product: item.product,
          packageType: item.packageType,
        },
        n,
      );

    if (activeDays60 >= 15) {
      regime = "snelloper";
      if (rackSize !== null) {
        // (s, nQ)-correctie voor vaste vulrekken (16 of 60 stuks)
        const batchCredit = 0.35 * rackSize;
        const ssAdj = Math.max(0, ssRaw - batchCredit);
        const floor = Math.max(
          1,
          Math.round(
            meanDailyUnits *
              (serviceLevel >= 98 ? 1.25 : serviceLevel <= 90 ? 0.75 : 1.0),
          ),
        );
        const cap = Math.max(
          floor,
          Math.min(
            Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 3)),
            Math.ceil(meanDailyUnits * Math.max(4, 2 + leadTimeDays)),
          ),
        );
        optimal = clampInt(Math.ceil(Math.max(ssAdj, floor)), 1, cap);
        reason = `Snelloper (${meanDailyUnits.toFixed(1).replace(".", ",")}/dg · rek ${rackSize} · ${leadTimeDays} wd doorlooptijd)`;
      } else {
        const floor = Math.max(
          1,
          Math.round(meanDailyUnits),
          Math.round(typicalDropUnits * 0.5),
        );
        const softCap = Math.max(
          floor,
          Math.ceil(meanDailyUnits * Math.max(5, 2.5 + leadTimeDays)),
          Math.ceil(typicalDropUnits * 1.5),
        );
        const hardCap = Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 3));
        optimal = clampInt(
          Math.ceil(Math.max(ssRaw, floor)),
          1,
          Math.max(1, Math.min(softCap, hardCap)),
        );
        reason = `Snelloper (${meanDailyUnits.toFixed(1).replace(".", ",")}/dg · ${serviceLevel}% buffer bij ${leadTimeDays} wd doorlooptijd)`;
      }
    } else if (activeDays60 >= 4) {
      regime = "periodiek";
      if (rackSize !== null) {
        const ssAdj = Math.max(0, ssRaw - 0.35 * rackSize);
        const dropTarget = Math.max(
          1,
          Math.round(typicalDropUnits * (serviceLevel >= 98 ? 1.0 : 0.75)),
        );
        const cap = Math.max(
          1,
          Math.min(rackSize, Math.ceil(Math.max(demand12wUnits, 1) / 4)),
        );
        optimal = clampInt(Math.max(Math.ceil(ssAdj), dropTarget), 1, cap);
        reason = `Periodieke afname (${activeDays60} afnamedagen/12w · rek ${rackSize})`;
      } else {
        const dropTarget = Math.max(
          1,
          Math.round(typicalDropUnits * (serviceLevel <= 90 ? 0.8 : 1.0)),
        );
        const cap = Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 3));
        optimal = clampInt(Math.max(Math.ceil(ssRaw), dropTarget), 1, cap);
        const dropRounded = Math.max(1, Math.round(typicalDropUnits));
        reason = `Periodieke afname (${activeDays60} afnamedagen/12w · typische levering ${dropRounded} ${unitLabel(dropRounded)})`;
      }
    } else {
      regime = "incidenteel";
      const isSingleOneOff =
        activeDays60 <= 1 && item.customerSchedules.length === 0;
      if (rackSize !== null) {
        const cap = Math.min(
          4,
          Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 4)),
        );
        optimal = clampInt(Math.max(1, Math.round(typicalDropUnits * 0.75)), 1, cap);
      } else if (item.isBundle) {
        const cap = isSingleOneOff
          ? 1
          : Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 5));
        optimal = clampInt(Math.max(1, Math.round(typicalDropUnits)), 1, cap);
      } else {
        const cap = isSingleOneOff
          ? Math.min(4, Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 12)))
          : Math.max(1, Math.ceil(Math.max(demand12wUnits, 1) / 3));
        optimal = clampInt(Math.max(1, Math.round(typicalDropUnits)), 1, cap);
      }
      const dropRounded = Math.max(1, Math.round(typicalDropUnits));
      reason = `Incidentele afname (${Math.max(1, activeDays60)}× in 12w · typische afname ${dropRounded} ${unitLabel(dropRounded)})`;
    }

    results.push({
      key: item.key,
      legacyKey: item.legacyKey,
      product: item.product,
      packageType: item.packageType,
      location: item.location,
      capacityPerUnit: item.capacityPerUnit,
      displayCapacityLiters: item.displayCapacityLiters,
      isBundle: item.isBundle,
      packSize: item.packSize,
      rackSize,
      leadTimeDays,
      startStockUnits,
      demand12wUnits,
      activeDays60,
      meanDailyUnits: Math.round(meanDailyUnits * 100) / 100,
      dailyStdDevUnits: Math.round(dailyStdDevUnits * 100) / 100,
      typicalDropUnits: Math.round(typicalDropUnits * 10) / 10,
      optimalMinStock: optimal,
      regime,
      reason,
    });
  }

  return results.sort(
    (a, b) =>
      cleanFillProductName(a.product).localeCompare(
        cleanFillProductName(b.product),
        "nl",
      ) ||
      a.location.localeCompare(b.location, "nl") ||
      a.displayCapacityLiters - b.displayCapacityLiters,
  );
}

/**
 * Bepaalt de actieve `MinStockMap` door de automatisch berekende optimale minima uit `Afname`
 * te combineren met eventuele handmatige overrides (`0` = uit voor dat product, `> 0` = eigen waarde).
 */
export function resolveEffectiveMinStockMap(
  inputs: FillPlanProductInput[],
  config: MinStockConfig = DEFAULT_MIN_STOCK_CONFIG,
  options: {
    leadTimeConfig?: LeadTimeConfig;
    italyConfig?: ItalyProductsConfig;
  } = {},
): MinStockMap {
  const out: MinStockMap = {};

  if (!inputs || inputs.length === 0) {
    for (const [k, v] of Object.entries(config.overrides || {})) {
      if (v > 0) out[k] = Math.round(v);
    }
    return out;
  }

  const catalog = computeOptimalMinStockCatalog(inputs, {
    serviceLevel: config.serviceLevel,
    leadTimeConfig: options.leadTimeConfig,
    italyConfig: options.italyConfig,
  });

  const matchedOverrideKeys = new Set<string>();

  for (const entry of catalog) {
    const hasSpecificOverride = Object.prototype.hasOwnProperty.call(
      config.overrides,
      entry.key,
    );
    const hasLegacyOverride =
      !hasSpecificOverride &&
      Object.prototype.hasOwnProperty.call(config.overrides, entry.legacyKey);

    let effective = config.autoOptimal ? entry.optimalMinStock : 0;
    if (hasSpecificOverride) {
      effective = config.overrides[entry.key];
      matchedOverrideKeys.add(entry.key);
    } else if (hasLegacyOverride) {
      effective = config.overrides[entry.legacyKey];
      matchedOverrideKeys.add(entry.legacyKey);
    }

    if (effective > 0) {
      out[entry.key] = Math.round(effective);
    }
  }

  // Behoud ook eventuele handmatige sleutels voor producten die nu niet in inputs zitten
  for (const [k, v] of Object.entries(config.overrides || {})) {
    if (!matchedOverrideKeys.has(k) && v > 0) {
      out[k] = Math.round(v);
    }
  }

  return out;
}
