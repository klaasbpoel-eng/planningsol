import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  isItalyOrderedProduct,
  type ItalyProductsConfig,
} from "@/lib/fillPlanItaly";
import { buildSpecificMinStockKey } from "@/lib/fillPlanMinStock";
import {
  CYLINDERS_PER_2L_300BAR_RACK,
  CYLINDERS_PER_FILL_RACK,
  fillRackSize,
  is300BarProduct,
  isExcludedFillPlanProduct,
  isLiquidContainer,
  type FillPlanProductInput,
} from "@/lib/fillPlanning";
import {
  cleanFillProductName,
  formatPackageBadge,
} from "@/lib/fillPlanPresentation";

export type SurplusRackStrategy = "coverage" | "spread";
export type SurplusPressure = "200" | "300";

export interface SurplusRackCandidate {
  key: string;
  product: string;
  family: string;
  packageType: string;
  location: string;
  capacityLiters: number;
  pressure: SurplusPressure;
  stockNow: number;
  extraFilledToday: number;
  effectiveStock: number;
  demand12w: number;
  weeklyDemand: number;
  dailyDemand: number;
  workdayDailyDemand: number;
  activeDays12w: number | null;
  coverageDays: number;
  coverageWorkdays: number;
  coverageAfterOneRack: number;
  eligible: boolean;
  ineligibleReason?: string;
}

export interface SurplusRackAllocation {
  key: string;
  product: string;
  racks: number;
  cylinders: number;
  stockBefore: number;
  stockAfter: number;
  coverageBefore: number;
  coverageAfter: number;
  weeklyDemand: number;
}

export interface SurplusRackPlan {
  strategy: SurplusRackStrategy;
  allocations: SurplusRackAllocation[];
  totalRacks: number;
  totalCylinders: number;
  headline: string;
  summary: string;
}

export interface SurplusRackAdviceResult {
  candidates: SurplusRackCandidate[];
  eligible: SurplusRackCandidate[];
  ineligible: SurplusRackCandidate[];
  primary: SurplusRackPlan | null;
  alternative: SurplusRackPlan | null;
  effectiveRackSize: number;
}

export interface ProductionFillRow {
  Product?: string | null;
  Locatie?: string | null;
  Capaciteit?: number | string | null;
  Aantal?: number | string | null;
  Druk?: number | string | null;
  Datum?: string | null;
}

const KNOWN_FAMILY_PREFIXES: { pattern: RegExp; label: string }[] = [
  { pattern: /^weldmix\b/i, label: "Weldmix" },
  { pattern: /^zuurstof\s+medicinaal\b/i, label: "Zuurstof Medicinaal" },
  { pattern: /^(?:alisol\s+)?zuurstof\b/i, label: "Zuurstof" },
  { pattern: /^stikstof\b/i, label: "Stikstof" },
  { pattern: /^argon\b/i, label: "Argon" },
  { pattern: /^kooldioxide\b/i, label: "Kooldioxide" },
  { pattern: /^acetyleen\b/i, label: "Acetyleen" },
  { pattern: /^helium\b/i, label: "Helium" },
  { pattern: /^waterstof\b/i, label: "Waterstof" },
  { pattern: /^adem\s*lucht\b/i, label: "Ademlucht" },
];

/** Normaliseert een productnaam voor stabiele matching tussen Voorraad, Afname en Productie. */
export function normalizeProductMatchKey(raw: string): string {
  return cleanFillProductName(raw || "")
    .replace(/\b(?:in\s+)?(?:cylinders?|cilinders?|cyilinders?)\b/gi, "")
    .replace(/\b(?:200|300)\s*bar\b/gi, "")
    .replace(/\boff[-\s]?sh(?:ore)?\.?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function detectGasFamily(product: string): string {
  const cleaned = cleanFillProductName(product || "").trim();
  for (const entry of KNOWN_FAMILY_PREFIXES) {
    if (entry.pattern.test(cleaned)) return entry.label;
  }
  const firstWord = cleaned.split(/\s+/)[0] || "Overig";
  return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
}

/** Herkent RVS-/waterstofmengsels waar andere afsluiters/keuringsregels voor gelden. */
export function isHydrogenSpecialtyMix(
  product: string,
  packageType = "",
): boolean {
  const combined = `${product || ""} ${packageType || ""}`;
  return /\brvs\b|\bformeer\b|\b96\s*h\s*1\b|\bh\s*(?:2|5|15|35)\b|\b96\/3\/1\b/i.test(
    combined,
  );
}

export function getPressureTag(input: {
  product?: string;
  packageType?: string;
}): SurplusPressure {
  return is300BarProduct(input) ? "300" : "200";
}

export function defaultRackSizeForSelection(
  family: string,
  capacityLiters: number,
  pressure: SurplusPressure,
): number {
  if (capacityLiters === 2 && pressure === "300") {
    return CYLINDERS_PER_2L_300BAR_RACK;
  }
  const probe = fillRackSize({
    product: family,
    packageType: pressure === "300" ? "300 bar" : "200 bar",
    capacityPerUnit: capacityLiters,
    displayCapacityLiters: capacityLiters,
    isBundle: false,
  });
  return probe ?? CYLINDERS_PER_FILL_RACK;
}

export interface SurplusFilterOptionCatalog {
  locations: ("Emmen" | "Tilburg")[];
  families: string[];
  capacitiesByFamily: Record<string, number[]>;
  pressuresByFamilyCap: Record<string, SurplusPressure[]>;
}

/** Bouwt de keuzelijsten (vestiging, gasfamilie, inhoud, druk) uit losse cilinders in fillPlanInputs. */
export function buildSurplusOptionCatalog(
  inputs: FillPlanProductInput[],
): SurplusFilterOptionCatalog {
  const locSet = new Set<"Emmen" | "Tilburg">();
  const famSet = new Set<string>();
  const capsMap = new Map<string, Set<number>>();
  const pressMap = new Map<string, Set<SurplusPressure>>();

  for (const item of inputs) {
    if (item.isBundle || isLiquidContainer(item)) continue;
    if (!item.product || item.product === "Onbekend") continue;
    if (isExcludedFillPlanProduct(item.product, item.packageType)) continue;

    if (item.location === "Emmen" || item.location === "Tilburg") {
      locSet.add(item.location);
    }
    const family = detectGasFamily(item.product);
    const cap = Math.round(item.capacityPerUnit || item.displayCapacityLiters || 0);
    if (cap <= 0) continue;

    famSet.add(family);
    if (!capsMap.has(family)) capsMap.set(family, new Set());
    capsMap.get(family)!.add(cap);

    const pKey = `${family}__${cap}`;
    if (!pressMap.has(pKey)) pressMap.set(pKey, new Set());
    pressMap.get(pKey)!.add(getPressureTag(item));
  }

  const locations = (["Emmen", "Tilburg"] as const).filter((l) => locSet.has(l));
  const families = Array.from(famSet).sort((a, b) => {
    if (a === "Weldmix") return -1;
    if (b === "Weldmix") return 1;
    return a.localeCompare(b, "nl");
  });

  const capacitiesByFamily: Record<string, number[]> = {};
  for (const [fam, set] of capsMap.entries()) {
    capacitiesByFamily[fam] = Array.from(set).sort((a, b) => b - a);
  }

  const pressuresByFamilyCap: Record<string, SurplusPressure[]> = {};
  for (const [k, set] of pressMap.entries()) {
    pressuresByFamilyCap[k] = Array.from(set).sort();
  }

  return {
    locations: locations.length ? locations : ["Emmen", "Tilburg"],
    families,
    capacitiesByFamily,
    pressuresByFamilyCap,
  };
}

/**
 * Aggregeert gevulde aantallen uit `Productie` per genormaliseerde productsleutel,
 * zodat naamverschillen zoals "Weldmix 15" vs. "Weldmix 15 in Cylinders" altijd matchen.
 */
export function computeProductionFillsMap(
  rows: ProductionFillRow[],
  options: {
    location: string;
    capacityLiters: number;
    pressure: SurplusPressure;
  },
): Record<string, number> {
  const locNeedle = options.location.trim().toLowerCase();
  const out: Record<string, number> = {};

  for (const row of rows) {
    const prod = String(row.Product ?? "").trim();
    if (!prod) continue;
    const loc = String(row.Locatie ?? "").trim().toLowerCase();
    if (locNeedle && !loc.includes(locNeedle)) continue;
    if (Math.round(Number(row.Capaciteit) || 0) !== Math.round(options.capacityLiters)) {
      continue;
    }
    const rowDrukNum = row.Druk == null || row.Druk === "" ? null : Number(row.Druk);
    const rowPressure: SurplusPressure =
      rowDrukNum === 300 || is300BarProduct({ product: prod }) ? "300" : "200";
    if (rowPressure !== options.pressure) continue;

    const qty = Number(row.Aantal) || 0;
    if (qty <= 0) continue;

    const key = normalizeProductMatchKey(prod);
    if (!key) continue;
    out[key] = (out[key] || 0) + Math.round(qty);
  }

  return out;
}

function buildPlan(
  eligible: SurplusRackCandidate[],
  rackCount: number,
  rackSize: number,
  strategy: SurplusRackStrategy,
): SurplusRackPlan | null {
  if (!eligible.length || rackCount <= 0 || rackSize <= 0) return null;

  const assigned = new Map<string, number>();
  const simStock = new Map<string, number>();
  for (const c of eligible) {
    assigned.set(c.key, 0);
    simStock.set(c.key, c.effectiveStock);
  }

  for (let r = 0; r < rackCount; r++) {
    let pool = eligible;
    if (strategy === "spread" && rackCount >= 2 && eligible.length >= 2) {
      // Geef bij spreiden voorrang aan een nog niet gekozen mix zolang 1 extra bak daar niet buitensporig hoog (> 60 d) uitkomt
      const unpickedReasonable = eligible.filter(
        (c) =>
          (assigned.get(c.key) || 0) === 0 &&
          ((simStock.get(c.key) || 0) + rackSize) / c.dailyDemand <= 60,
      );
      if (unpickedReasonable.length > 0) {
        pool = unpickedReasonable;
      }
    }

    const best = [...pool].sort((a, b) => {
      const covA = (simStock.get(a.key) || 0) / a.dailyDemand;
      const covB = (simStock.get(b.key) || 0) / b.dailyDemand;
      if (Math.abs(covA - covB) > 0.05) return covA - covB;
      return b.weeklyDemand - a.weeklyDemand;
    })[0];

    if (!best) break;
    assigned.set(best.key, (assigned.get(best.key) || 0) + 1);
    simStock.set(best.key, (simStock.get(best.key) || 0) + rackSize);
  }

  const allocations: SurplusRackAllocation[] = [];
  for (const c of eligible) {
    const racks = assigned.get(c.key) || 0;
    if (racks <= 0) continue;
    const cylinders = racks * rackSize;
    const stockBefore = c.effectiveStock;
    const stockAfter = stockBefore + cylinders;
    allocations.push({
      key: c.key,
      product: cleanFillProductName(c.product),
      racks,
      cylinders,
      stockBefore,
      stockAfter,
      coverageBefore: stockBefore / c.dailyDemand,
      coverageAfter: stockAfter / c.dailyDemand,
      weeklyDemand: c.weeklyDemand,
    });
  }

  allocations.sort((a, b) => b.cylinders - a.cylinders || a.coverageBefore - b.coverageBefore);

  const totalRacks = allocations.reduce((s, a) => s + a.racks, 0);
  const totalCylinders = allocations.reduce((s, a) => s + a.cylinders, 0);

  const headline = allocations
    .map((a) => `${a.cylinders}× ${a.product}`)
    .join(" + ");

  const summary =
    allocations.length === 1
      ? `${allocations[0].product} heeft de laagste dekking (${formatDays(allocations[0].coverageBefore)} → ${formatDays(allocations[0].coverageAfter)}).`
      : allocations
          .map(
            (a) =>
              `${a.product}: ${formatDays(a.coverageBefore)} → ${formatDays(a.coverageAfter)}`,
          )
          .join(" · ");

  return {
    strategy,
    allocations,
    totalRacks,
    totalCylinders,
    headline,
    summary,
  };
}

function plansEqual(a: SurplusRackPlan | null, b: SurplusRackPlan | null): boolean {
  if (!a || !b) return a === b;
  if (a.allocations.length !== b.allocations.length) return false;
  return a.allocations.every((item, i) => {
    const other = b.allocations[i];
    return item.key === other.key && item.racks === other.racks;
  });
}

function formatDays(days: number): string {
  if (!Number.isFinite(days)) return "∞";
  if (days >= 365) return `${(days / 365).toFixed(1).replace(".", ",")} jr`;
  return `${days.toFixed(1).replace(".", ",")} d`;
}

export interface SurplusRackAdviceOptions {
  location: string;
  family: string;
  capacityLiters: number;
  pressure: SurplusPressure;
  rackCount: number;
  rackSize?: number;
  strategy?: SurplusRackStrategy;
  extraFilledByKey?: Record<string, number>;
  italyConfig?: ItalyProductsConfig;
}

/**
 * Berekent een praktisch vuladvies voor vrijgekomen cilinderbakken (bijv. retour van keur)
 * op basis van actuele voorraad, 12-wekenafname en optioneel vandaag al gevulde aantallen.
 */
export function computeSurplusRackAdvice(
  inputs: FillPlanProductInput[],
  options: SurplusRackAdviceOptions,
): SurplusRackAdviceResult {
  const locNeedle = options.location.trim().toLowerCase();
  const familyNeedle = options.family.trim().toLowerCase();
  const italyConfig = options.italyConfig ?? DEFAULT_ITALY_PRODUCTS_CONFIG;
  const effectiveRackSize =
    options.rackSize && options.rackSize > 0
      ? Math.round(options.rackSize)
      : defaultRackSizeForSelection(
          options.family,
          options.capacityLiters,
          options.pressure,
        );
  const strategy: SurplusRackStrategy = options.strategy ?? "coverage";

  const grouped = new Map<
    string,
    {
      product: string;
      packageType: string;
      location: string;
      stockNow: number;
      demand12w: number;
      activeDaysMap: boolean[] | null;
    }
  >();

  for (const item of inputs) {
    if (item.isBundle || isLiquidContainer(item)) continue;
    if (!item.product || item.product === "Onbekend") continue;
    if (isExcludedFillPlanProduct(item.product, item.packageType)) continue;
    if (item.location.trim().toLowerCase() !== locNeedle) continue;

    const fam = detectGasFamily(item.product);
    if (fam.toLowerCase() !== familyNeedle) continue;

    const cap = Math.round(item.capacityPerUnit || item.displayCapacityLiters || 0);
    if (cap !== Math.round(options.capacityLiters)) continue;

    if (getPressureTag(item) !== options.pressure) continue;

    const matchKey = normalizeProductMatchKey(item.product);
    let rec = grouped.get(matchKey);
    if (!rec) {
      rec = {
        product: cleanFillProductName(item.product),
        packageType: item.packageType || "",
        location: item.location,
        stockNow: 0,
        demand12w: 0,
        activeDaysMap: item.weekdayBuckets12w ? new Array(60).fill(false) : null,
      };
      grouped.set(matchKey, rec);
    }
    rec.stockNow += Math.max(0, Math.round(item.startStock || 0));
    rec.demand12w += (item.weekdayTotals12w || []).reduce((s, v) => s + (v || 0), 0);

    if (item.weekdayBuckets12w) {
      if (!rec.activeDaysMap) rec.activeDaysMap = new Array(60).fill(false);
      for (let d = 0; d < 5; d++) {
        for (let w = 0; w < 12; w++) {
          if ((item.weekdayBuckets12w[d]?.[w] || 0) >= 0.25) {
            rec.activeDaysMap[d * 12 + w] = true;
          }
        }
      }
    }
  }

  const candidates: SurplusRackCandidate[] = [];

  for (const [key, rec] of grouped.entries()) {
    const extraFilledToday = Math.max(
      0,
      Math.round(options.extraFilledByKey?.[key] || 0),
    );
    const effectiveStock = rec.stockNow + extraFilledToday;
    const weeklyDemand = rec.demand12w / 12;
    const dailyDemand = rec.demand12w / 84;
    const workdayDailyDemand = rec.demand12w / 60;
    const activeDays12w = rec.activeDaysMap
      ? rec.activeDaysMap.filter(Boolean).length
      : null;

    const coverageDays = dailyDemand > 0 ? effectiveStock / dailyDemand : Infinity;
    const coverageWorkdays =
      workdayDailyDemand > 0 ? effectiveStock / workdayDailyDemand : Infinity;
    const coverageAfterOneRack =
      dailyDemand > 0 ? (effectiveStock + effectiveRackSize) / dailyDemand : Infinity;

    let eligible = true;
    let ineligibleReason: string | undefined;

    if (isItalyOrderedProduct(rec.product, italyConfig)) {
      eligible = false;
      ineligibleReason = "Extern besteld product (geen eigen vulling)";
    } else if (isHydrogenSpecialtyMix(rec.product, rec.packageType)) {
      eligible = false;
      ineligibleReason = "RVS-/waterstofmengsel (andere afsluiter/keuring)";
    } else if (rec.demand12w <= 0) {
      eligible = false;
      ineligibleReason = "Geen afname in de afgelopen 12 weken";
    } else if (activeDays12w !== null && activeDays12w < 3) {
      eligible = false;
      ineligibleReason = `Incidenteel (${activeDays12w}× in 12w · 1 bak = ~${Math.round(coverageAfterOneRack)} d voorraad)`;
    } else if (coverageAfterOneRack > 120 && weeklyDemand < 5) {
      eligible = false;
      ineligibleReason = `Lage omloop (${weeklyDemand.toFixed(1).replace(".", ",")}/wk · 1 bak = ~${Math.round(coverageAfterOneRack)} d voorraad)`;
    }

    candidates.push({
      key,
      product: rec.product,
      family: options.family,
      packageType: rec.packageType,
      location: rec.location,
      capacityLiters: options.capacityLiters,
      pressure: options.pressure,
      stockNow: rec.stockNow,
      extraFilledToday,
      effectiveStock,
      demand12w: Math.round(rec.demand12w),
      weeklyDemand,
      dailyDemand,
      workdayDailyDemand,
      activeDays12w,
      coverageDays,
      coverageWorkdays,
      coverageAfterOneRack,
      eligible,
      ineligibleReason,
    });
  }

  candidates.sort((a, b) => {
    if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
    if (a.eligible && b.eligible) {
      if (Math.abs(a.coverageDays - b.coverageDays) > 0.05) {
        return a.coverageDays - b.coverageDays;
      }
      return b.weeklyDemand - a.weeklyDemand;
    }
    return b.demand12w - a.demand12w;
  });

  const eligible = candidates.filter((c) => c.eligible);
  const ineligible = candidates.filter((c) => !c.eligible);

  const primary = buildPlan(eligible, options.rackCount, effectiveRackSize, strategy);
  const altStrategy: SurplusRackStrategy =
    strategy === "coverage" ? "spread" : "coverage";
  const rawAlt = buildPlan(eligible, options.rackCount, effectiveRackSize, altStrategy);
  const alternative = plansEqual(primary, rawAlt) ? null : rawAlt;

  return {
    candidates,
    eligible,
    ineligible,
    primary,
    alternative,
    effectiveRackSize,
  };
}

export type UrgencyLevel = "kritiek" | "krap" | "let_op" | "ok";

export interface UrgencyFillItem {
  key: string;
  /** Sleutel om Productie-rijen exact op vestiging + product + inhoud + druk te koppelen. */
  fillMatchKey: string;
  /** Aantal varianten (bv. standaard + actief geïnt.) dat dezelfde Productie-sleutel deelt. */
  sharedFillVariantCount: number;
  /** Totaal vandaag in Productie geboekt als meerdere varianten dezelfde sleutel delen (niet dubbelgeteld). */
  sharedProductionFills: number;
  product: string;
  /** Oorspronkelijke productnaam uit Voorraad/Afname (incl. eventuele variant-aanduiding). */
  rawProduct: string;
  /** Korte Nederlandse verpakkings-/ventielomschrijving, bv. "5 L · actief geïnt.". */
  packageBadge: string;
  /** Extra bronomgeving-omschrijving als TypeVerpakking meer detail bevat dan alleen "Cylinders"/"Bundles". */
  packageDetail: string | null;
  family: string;
  packageType: string;
  location: string;
  capacityLiters: number;
  pressure: SurplusPressure;
  isBundle: boolean;
  rackSize: number | null;
  stepSize: number;
  stockNow: number;
  extraFilledToday: number;
  effectiveStock: number;
  demand12w: number;
  weeklyDemand: number;
  dailyDemand: number;
  workdayDailyDemand: number;
  activeDays12w: number | null;
  coverageDays: number;
  coverageWorkdays: number;
  coverageAfterOneStep: number;
  urgencyLevel: UrgencyLevel;
  eligible: boolean;
  ineligibleReason?: string;
}

export interface UrgencyFillListResult {
  urgent: UrgencyFillItem[];
  ineligible: UrgencyFillItem[];
  counts: Record<UrgencyLevel, number>;
}

/** Maakt een eenduidige koppelsleutel op vestiging, genormaliseerde naam, inhoud en druk. */
export function buildProductionDetailKey(input: {
  location: string;
  product: string;
  capacityLiters: number;
  pressure: SurplusPressure;
}): string {
  const loc = input.location.toLowerCase().includes("tilburg")
    ? "tilburg"
    : input.location.toLowerCase().includes("emmen")
      ? "emmen"
      : input.location.trim().toLowerCase();
  const prod = normalizeProductMatchKey(input.product);
  const cap = Math.round(input.capacityLiters || 0);
  return `${loc}__${prod}__${cap}__${input.pressure}`;
}

/**
 * Aggregeert gevulde aantallen uit `Productie` per vestiging + product + inhoud + druk,
 * zodat de volledige lijst 50L/20L/10L en 200/300 bar strikt gescheiden houdt.
 */
export function computeProductionFillsByDetailKey(
  rows: ProductionFillRow[],
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const row of rows) {
    const prod = String(row.Product ?? "").trim();
    const loc = String(row.Locatie ?? "").trim();
    if (!prod || !loc) continue;
    const cap = Math.round(Number(row.Capaciteit) || 0);
    if (cap <= 0) continue;
    const rowDrukNum =
      row.Druk == null || row.Druk === "" ? null : Number(row.Druk);
    const pressure: SurplusPressure =
      rowDrukNum === 300 || is300BarProduct({ product: prod }) ? "300" : "200";
    const qty = Number(row.Aantal) || 0;
    if (qty <= 0) continue;

    const key = buildProductionDetailKey({
      location: loc,
      product: prod,
      capacityLiters: cap,
      pressure,
    });
    if (!key) continue;
    out[key] = (out[key] || 0) + Math.round(qty);
  }
  return out;
}

function classifyUrgency(coverageDays: number): UrgencyLevel {
  if (coverageDays < 14) return "kritiek";
  if (coverageDays < 21) return "krap";
  if (coverageDays < 35) return "let_op";
  return "ok";
}

export interface UrgencyFillListOptions {
  location?: "Alle" | "Emmen" | "Tilburg";
  packageFilter?: "Cilinders" | "Bundels" | "Alle";
  extraFilledByKey?: Record<string, number>;
  italyConfig?: ItalyProductsConfig;
}

/**
 * Bouwt één complete, van meest urgent naar minst urgent gesorteerde lijst
 * over alle producten, inhouden en drukken heen — zonder eerst handmatig te filteren.
 */
export function computeUrgencyFillList(
  inputs: FillPlanProductInput[],
  options: UrgencyFillListOptions = {},
): UrgencyFillListResult {
  const locFilter = options.location ?? "Alle";
  const packageFilter = options.packageFilter ?? "Cilinders";
  const italyConfig = options.italyConfig ?? DEFAULT_ITALY_PRODUCTS_CONFIG;

  const grouped = new Map<
    string,
    {
      product: string;
      rawProduct: string;
      family: string;
      packageType: string;
      location: string;
      capacityLiters: number;
      pressure: SurplusPressure;
      isBundle: boolean;
      packSize: number;
      stockRaw: number;
      demand12wRaw: number;
      activeDaysMap: boolean[] | null;
    }
  >();

  for (const item of inputs) {
    if (isLiquidContainer(item)) continue;
    if (!item.product || item.product === "Onbekend") continue;
    if (isExcludedFillPlanProduct(item.product, item.packageType)) continue;
    if (locFilter !== "Alle" && item.location !== locFilter) continue;
    if (packageFilter === "Cilinders" && item.isBundle) continue;
    if (packageFilter === "Bundels" && !item.isBundle) continue;

    const pressure = getPressureTag(item);
    // 300 bar wordt alleen in Emmen gevuld; voorkom ruis bij Tilburg-overzicht
    if (pressure === "300" && item.location === "Tilburg") continue;

    const cap = Math.round(
      item.isBundle
        ? item.displayCapacityLiters || item.capacityPerUnit || 0
        : item.capacityPerUnit || item.displayCapacityLiters || 0,
    );
    if (cap <= 0) continue;

    // Gebruik dezelfde variant-/ventielsleutel als Minimumvoorraad & Vulplanning
    // zodat bv. standaard vs. Actief geïntegreerd / Pin-index / Stijgbuis losse rijen blijven.
    const key = buildSpecificMinStockKey({
      location: item.location,
      product: item.product,
      packageType: item.packageType || "",
      capacityPerUnit: item.capacityPerUnit,
      displayCapacityLiters: item.displayCapacityLiters,
      isBundle: item.isBundle,
    });

    let rec = grouped.get(key);
    if (!rec) {
      rec = {
        product: cleanFillProductName(item.product),
        rawProduct: item.product,
        family: detectGasFamily(item.product),
        packageType: item.packageType || "",
        location: item.location,
        capacityLiters: cap,
        pressure,
        isBundle: item.isBundle,
        packSize: item.isBundle ? Math.max(1, item.packSize || 1) : 1,
        stockRaw: 0,
        demand12wRaw: 0,
        activeDaysMap: item.weekdayBuckets12w ? new Array(60).fill(false) : null,
      };
      grouped.set(key, rec);
    } else if (
      (item.packageType || "").length > rec.packageType.length &&
      rec.packageType.toLowerCase() === "cylinders"
    ) {
      rec.packageType = item.packageType || rec.packageType;
    }

    rec.stockRaw += Math.max(0, item.startStock || 0);
    rec.demand12wRaw += (item.weekdayTotals12w || []).reduce(
      (s, v) => s + (v || 0),
      0,
    );

    if (item.weekdayBuckets12w) {
      if (!rec.activeDaysMap) rec.activeDaysMap = new Array(60).fill(false);
      for (let d = 0; d < 5; d++) {
        for (let w = 0; w < 12; w++) {
          if ((item.weekdayBuckets12w[d]?.[w] || 0) >= 0.25) {
            rec.activeDaysMap[d * 12 + w] = true;
          }
        }
      }
    }
  }

  // Tel hoeveel varianten dezelfde Productie-sleutel delen (Productie heeft geen TypeVerpakking),
  // zodat een vulling vandaag nooit dubbel wordt geteld over bv. standaard + actief geïnt.
  const variantCountByFillKey = new Map<string, number>();
  for (const rec of grouped.values()) {
    const fk = buildProductionDetailKey({
      location: rec.location,
      product: rec.product,
      capacityLiters: rec.capacityLiters,
      pressure: rec.pressure,
    });
    variantCountByFillKey.set(fk, (variantCountByFillKey.get(fk) || 0) + 1);
  }

  const all: UrgencyFillItem[] = [];

  for (const [key, rec] of grouped.entries()) {
    const unitDiv = rec.isBundle && rec.packSize > 1 ? rec.packSize : 1;
    const stockNow = Math.max(0, Math.round(rec.stockRaw / unitDiv));
    const demand12wExact = rec.demand12wRaw / unitDiv;
    const demand12w = Math.round(demand12wExact);
    const weeklyDemand = demand12wExact / 12;
    const dailyDemand = demand12wExact / 84;
    const workdayDailyDemand = demand12wExact / 60;

    const rackSize = rec.isBundle
      ? null
      : fillRackSize({
          product: rec.product,
          packageType:
            rec.pressure === "300" ? `${rec.packageType} 300 bar` : rec.packageType,
          capacityPerUnit: rec.capacityLiters,
          displayCapacityLiters: rec.capacityLiters,
          isBundle: false,
        });
    const stepSize = rackSize ?? 1;

    const fillMatchKey = buildProductionDetailKey({
      location: rec.location,
      product: rec.product,
      capacityLiters: rec.capacityLiters,
      pressure: rec.pressure,
    });
    const sharedFillVariantCount = variantCountByFillKey.get(fillMatchKey) || 1;
    const hasUniqueOverride =
      options.extraFilledByKey &&
      Object.prototype.hasOwnProperty.call(options.extraFilledByKey, key);
    const rawSharedFill = Math.max(
      0,
      Math.round(options.extraFilledByKey?.[fillMatchKey] || 0),
    );
    const extraFilledToday = hasUniqueOverride
      ? Math.max(0, Math.round(options.extraFilledByKey?.[key] || 0))
      : sharedFillVariantCount === 1
        ? rawSharedFill
        : 0;
    const sharedProductionFills =
      sharedFillVariantCount > 1 ? rawSharedFill : 0;

    const effectiveStock = stockNow + extraFilledToday;
    const activeDays12w = rec.activeDaysMap
      ? rec.activeDaysMap.filter(Boolean).length
      : null;

    const coverageDays =
      dailyDemand > 0 ? effectiveStock / dailyDemand : Infinity;
    const coverageWorkdays =
      workdayDailyDemand > 0 ? effectiveStock / workdayDailyDemand : Infinity;
    const coverageAfterOneStep =
      dailyDemand > 0 ? (effectiveStock + stepSize) / dailyDemand : Infinity;

    const packageBadge = formatPackageBadge(
      {
        product: rec.rawProduct,
        packageType: rec.packageType,
        displayCapacityLiters: rec.capacityLiters,
        isBundle: rec.isBundle,
      },
      { omitPressure: true },
    );
    const trimmedPkg = rec.packageType.replace(/\s+/g, " ").trim();
    const isGenericPkg =
      !trimmedPkg ||
      /^(?:cylinders?|cilinders?|bundles?|bundels?)$/i.test(trimmedPkg);
    const packageDetail = isGenericPkg ? null : trimmedPkg;

    let eligible = true;
    let ineligibleReason: string | undefined;

    if (isItalyOrderedProduct(rec.product, italyConfig)) {
      eligible = false;
      ineligibleReason = "Extern besteld (geen eigen vulling)";
    } else if (!rec.isBundle && isHydrogenSpecialtyMix(rec.product, rec.packageType)) {
      eligible = false;
      ineligibleReason = "RVS-/waterstofmengsel (andere afsluiter)";
    } else if (demand12wExact <= 0.4) {
      eligible = false;
      ineligibleReason = "Geen afname in 12 weken";
    } else if (activeDays12w !== null && activeDays12w < 3) {
      eligible = false;
      ineligibleReason = `Incidenteel (${activeDays12w}× in 12w · +${stepSize} = ~${Math.round(coverageAfterOneStep)} d)`;
    } else if (coverageAfterOneStep > 120 && weeklyDemand < 5) {
      eligible = false;
      ineligibleReason = `Lage omloop (${weeklyDemand.toFixed(1).replace(".", ",")}/wk · +${stepSize} = ~${Math.round(coverageAfterOneStep)} d)`;
    }

    all.push({
      key,
      fillMatchKey,
      sharedFillVariantCount,
      sharedProductionFills,
      product: rec.product,
      rawProduct: rec.rawProduct,
      packageBadge,
      packageDetail,
      family: rec.family,
      packageType: rec.packageType,
      location: rec.location,
      capacityLiters: rec.capacityLiters,
      pressure: rec.pressure,
      isBundle: rec.isBundle,
      rackSize,
      stepSize,
      stockNow,
      extraFilledToday,
      effectiveStock,
      demand12w,
      weeklyDemand,
      dailyDemand,
      workdayDailyDemand,
      activeDays12w,
      coverageDays,
      coverageWorkdays,
      coverageAfterOneStep,
      urgencyLevel: classifyUrgency(coverageDays),
      eligible,
      ineligibleReason,
    });
  }

  const urgent = all
    .filter((i) => i.eligible)
    .sort((a, b) => {
      if (Math.abs(a.coverageDays - b.coverageDays) > 0.05) {
        return a.coverageDays - b.coverageDays;
      }
      return b.weeklyDemand - a.weeklyDemand;
    });

  const ineligible = all
    .filter((i) => !i.eligible)
    .sort((a, b) => b.demand12w - a.demand12w || a.product.localeCompare(b.product, "nl"));

  const counts: Record<UrgencyLevel, number> = {
    kritiek: 0,
    krap: 0,
    let_op: 0,
    ok: 0,
  };
  for (const item of urgent) counts[item.urgencyLevel]++;

  return { urgent, ineligible, counts };
}
