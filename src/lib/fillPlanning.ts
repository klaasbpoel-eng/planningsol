import { addDays, startOfDay } from "date-fns";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  isItalyOrderedProduct,
  type ItalyFilterMode,
  type ItalyProductsConfig,
} from "./fillPlanItaly";
import { getMinStockForItem, type MinStockMap } from "./fillPlanMinStock";

export type FillPlanMethod = "ewma_seasonal" | "hybrid" | "customer_interval" | "weekday_avg";
export type SafetyBufferMode = "units" | "percent" | "service_level";
export type LocFilter = "Alle" | "Emmen" | "Tilburg";
export type PackageFilter = "Alle" | "Cilinders" | "Bundels";

export const CYLINDERS_PER_FILL_RACK = 16;
export const CYLINDERS_PER_2L_300BAR_RACK = 60;

const RACK_50L_GAS_PREFIX =
  /^(?:alisol\s+)?(?:zuurstof(?!\s+medicinaal\s+vloeib)|weldmix|stikstof|argon)\b/i;
const OXYGEN_GAS_PREFIX =
  /^(?:alisol\s+)?zuurstof(?!\s+medicinaal\s+vloeib)\b/i;
const MEDICAL_OXYGEN_GAS_PREFIX = /^zuurstof\s+medicinaal\s+gasv/i;

export function is300BarProduct(input: {
  product?: string;
  packageType?: string;
}): boolean {
  return /300\s*bar/i.test(`${input.product || ""} ${input.packageType || ""}`);
}

/** Vaste ritdagen vanuit Emmen naar Tilburg: woensdag (2) en vrijdag (4). */
export const TILBURG_SHUTTLE_WEEKDAYS = [2, 4] as const;

export function isTilburgShuttleWeekday(weekdayIdx: number): boolean {
  return weekdayIdx === 2 || weekdayIdx === 4;
}

/**
 * Herkent interne depotleveringen tussen Emmen en Tilburg (bv. "D00 - NTG Tilburg", "D14 - NTG Emmen").
 * Bij 300 bar producten rekenen we de bevoorrading van Tilburg rechtstreeks uit de actuele voorraad en
 * klantafname van Tilburg op de woensdag-/vrijdagrit, zodat deze interne boekingen niet dubbel tellen.
 */
export function isInterBranchTransferCustomer(customerName?: string): boolean {
  const c = (customerName || "").trim();
  if (!c) return false;
  return /\b(?:D00|D14)\b|NTG\s*(?:Tilburg|Emmen)|SOL\s+Nederland[-\s]*(?:Depot\s+)?(?:Tilburg|Emmen)/i.test(
    c,
  );
}

/**
 * 300 bar cilinders (incl. 2 L 300 bar medische zuurstof) en 300 bar pakketten/bundels
 * worden uitsluitend in Emmen gevuld, nooit in Tilburg.
 */
export function isFilledAtLocation(input: {
  product?: string;
  packageType?: string;
  location?: string;
}): boolean {
  if (is300BarProduct(input)) {
    return (input.location || "").trim().toLowerCase() === "emmen";
  }
  return true;
}

export function isLiquidContainer(input: {
  product?: string;
  packageType?: string;
}): boolean {
  return (
    /dewar|minibulk|pallet|tank/i.test(input.packageType || "") ||
    /dewar|minibulk|pallet|tank/i.test(input.product || "")
  );
}

/**
 * Geeft het aantal cilinders per vol vulrek terug wanneer het product per vast rek
 * gevuld wordt, of `null` wanneer het op exact stuksaantal gaat:
 * - 50 L Zuurstof, Weldmix, Stikstof en Argon (200 en 300 bar): 16 stuks
 * - 10 L Zuurstof Medicinaal Gasv. SOL: 16 stuks
 * - 5 L Zuurstof: 16 stuks
 * - 2 L 300 bar: 60 stuks
 */
export function fillRackSize(input: {
  product: string;
  packageType?: string;
  capacityPerUnit?: number;
  displayCapacityLiters?: number;
  isBundle: boolean;
}): number | null {
  if (input.isBundle || isLiquidContainer(input)) return null;
  const liters = Math.round(
    input.capacityPerUnit || input.displayCapacityLiters || 0,
  );
  const prod = (input.product || "").trim();

  if (liters === 2 && is300BarProduct(input)) {
    return CYLINDERS_PER_2L_300BAR_RACK;
  }
  if (liters === 5 && OXYGEN_GAS_PREFIX.test(prod)) {
    return CYLINDERS_PER_FILL_RACK;
  }
  if (liters === 10 && MEDICAL_OXYGEN_GAS_PREFIX.test(prod)) {
    return CYLINDERS_PER_FILL_RACK;
  }
  if (liters === 50 && RACK_50L_GAS_PREFIX.test(prod)) {
    return CYLINDERS_PER_FILL_RACK;
  }
  return null;
}

export function isFillRackCylinder(
  input: Parameters<typeof fillRackSize>[0],
): boolean {
  return fillRackSize(input) !== null;
}

export interface CustomerScheduleInput {
  customerName: string;
  lastDeliveryDate: Date;
  medianInterval: number; // median days between deliveries (robust against outlier gaps)
  avgAmount: number;      // recent-weighted avg stuks per delivery
  deliveryCount: number;
}

export interface FillPlanProductInput {
  key: string;
  product: string;
  packageType: string;           // TypeVerpakking uit Voorraad/Afname (bv. "Cylinders Active Integrated Alu 200 Bar.")
  location: string;
  capacityPerUnit: number;       // effectieve cilinderinhoud in L (bv. 50)
  displayCapacityLiters: number; // weergave-inhoud in L (voor bundels bv. 800 L / 640 L, voor cilinders = capacityPerUnit)
  isBundle: boolean;
  packSize: number;              // cilinders per bundel (1 voor losse cilinders)
  startStock: number;            // huidige volle voorraad in stuks
  weekdayTotals12w: number[];    // [Ma, Di, Wo, Do, Vr] totaal geleverd afgelopen 12 weken
  weekdayBuckets12w?: number[][]; // [5][12]: per weekdag (0=Ma..4=Vr), 12 weekbuckets (index 0 = meest recent .. 11 = 12 wkn terug)
  seasonalFactor?: number;       // YoY seizoensfactor (begrensd op [0.75, 1.35], standaard 1.0)
  customerSchedules: CustomerScheduleInput[];
}

export interface FillPlanOptions {
  horizonDays: number;             // bv. 5, 10, 15 werkdagen
  safetyBuffer: number;            // stuks, %, of servicegraad (90, 95, 99)
  safetyBufferMode: SafetyBufferMode;
  method: FillPlanMethod;
  today?: Date;
  minStockMap?: MinStockMap;
}

export interface FillPlanDayEntry {
  date: string;                 // YYYY-MM-DD
  expectedDemand: number;       // totaal stuks verwacht deze dag (eigen vraag + evt. rit Tilburg op wo/vr)
  localExpectedDemand?: number; // eigen vraag op deze vestiging (excl. rit Tilburg)
  tilburgTransport?: number;    // stuks mee op de woensdag-/vrijdagrit naar Tilburg (alleen bij 300 bar in Emmen)
  projectedStockBefore: number; // voorraad voor vraag van die dag
  projectedStockAfter: number;  // voorraad na vraag, voor vullen
  safetyTarget: number;         // benodigde minimumvoorraad op deze dag
  suggestedFill: number;        // stuks bij te vullen om voorraad >= safetyTarget te houden
  endStock: number;             // voorraad einde dag (na vulling)
}

export interface FillPlanItem {
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  startStock: number;
  minStock?: number;
  tilburgStartStock?: number;
  seasonalFactor: number;
  dailyStdDev: number;
  totalExpectedDemand: number;
  totalTilburgTransport?: number;
  totalSuggestedFill: number;
  perDay: FillPlanDayEntry[];
}

export interface FillPlanDayProductItem {
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  currentStock: number;
  minStock?: number;
  expectedDemand: number;
  localExpectedDemand?: number;
  tilburgTransport?: number;
  projectedStockBefore: number;
  safetyTarget: number;
  suggestedFill: number;
}

export interface ZeroStockWarningItem {
  product: string;
  packageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  demand12w: number;
  lastDeliveryDate?: string;
}

export interface FillPlanDay {
  date: string;
  dayLabel: string;
  totalExpectedDemand: number;
  totalSuggestedFill: number;
  items: FillPlanDayProductItem[];
}

export interface FillPlanResult {
  fillPlan: FillPlanItem[];
  fillPlanByDay: FillPlanDay[];
  zeroStockWarnings?: ZeroStockWarningItem[];
}

// Verouderde/uitgefaseerde producten of verpakkingstypes die niet in de vulplanning getoond hoeven te worden
export const EXCLUDED_FILL_PLAN_PRODUCTS: { product?: string; packageType?: string }[] = [
  {
    product: "zuurstof medicinaal gasv. sol in cylinders aluminium integrated",
  },
  {
    packageType: "cylinders aluminium integrated 200 bar",
  },
];

export function isExcludedFillPlanProduct(product: string, packageType?: string): boolean {
  const prodLower = (product || "").trim().toLowerCase();
  const pkgLower = (packageType || "").trim().toLowerCase();
  return EXCLUDED_FILL_PLAN_PRODUCTS.some((rule) => {
    if (rule.product && rule.packageType) {
      return prodLower === rule.product && pkgLower === rule.packageType;
    }
    if (rule.product) return prodLower === rule.product;
    if (rule.packageType) return pkgLower === rule.packageType;
    return false;
  });
}

export function computeMedian(values: number[]): number {
  if (values.length === 0) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

export function computePercentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
  return sorted[idx];
}

/**
 * Winsorized EWMA over 12 weekly buckets (index 0 = most recent week, 11 = 12 weeks ago).
 * Dampens single-week extreme spikes and weights recent weeks higher (decay = 0.84^weekAge).
 */
export function computeWinsorizedEwma(weeklyBuckets: number[], decay = 0.84): number {
  if (!weeklyBuckets || weeklyBuckets.length === 0) return 0;
  const nonZero = weeklyBuckets.filter((v) => v > 0);
  if (nonZero.length === 0) return 0;

  // Cap extreme one-off spikes when we have at least 3 active weeks on this weekday
  let cap = Infinity;
  if (nonZero.length >= 3) {
    const med = computeMedian(nonZero);
    const p75 = computePercentile(nonZero, 0.75);
    cap = Math.max(p75 * 2.2, med * 2.5, 1);
  }

  let weightedSum = 0;
  let weightTotal = 0;
  for (let age = 0; age < weeklyBuckets.length; age++) {
    const w = Math.pow(decay, age);
    const val = Math.min(weeklyBuckets[age] || 0, cap);
    weightedSum += val * w;
    weightTotal += w;
  }
  return weightTotal > 0 ? weightedSum / weightTotal : 0;
}

/**
 * Standard deviation of daily demand across the 12-week weekday buckets (used for service-level safety buffer).
 */
export function computeDailyStdDev(weekdayBuckets12w?: number[][], weekdayTotals12w?: number[]): number {
  if (weekdayBuckets12w && weekdayBuckets12w.length === 5) {
    const allDays: number[] = [];
    for (let d = 0; d < 5; d++) {
      const buckets = weekdayBuckets12w[d] || [];
      for (let w = 0; w < buckets.length; w++) {
        allDays.push(buckets[w] || 0);
      }
    }
    if (allDays.length > 1) {
      const mean = allDays.reduce((s, v) => s + v, 0) / allDays.length;
      const variance = allDays.reduce((s, v) => s + (v - mean) ** 2, 0) / allDays.length;
      return Math.sqrt(variance);
    }
  }
  if (weekdayTotals12w && weekdayTotals12w.length === 5) {
    const avgs = weekdayTotals12w.map((t) => t / 12);
    const mean = avgs.reduce((s, v) => s + v, 0) / 5;
    const variance = avgs.reduce((s, v) => s + (v - mean) ** 2, 0) / 5;
    return Math.sqrt(variance);
  }
  return 0;
}

export function serviceLevelToZ(serviceLevelPct: number): number {
  if (serviceLevelPct >= 99) return 2.33;
  if (serviceLevelPct >= 95) return 1.65;
  if (serviceLevelPct >= 90) return 1.28;
  if (serviceLevelPct >= 80) return 0.84;
  return 0;
}

export function buildWorkdays(
  todayInput: Date,
  count: number
): { date: Date; key: string; weekdayIdx: number; dayLabel: string }[] {
  const today = startOfDay(todayInput);
  const days: { date: Date; key: string; weekdayIdx: number; dayLabel: string }[] = [];
  const cursor = new Date(today);

  while (days.length < count) {
    const dow = cursor.getDay(); // 0=Sun, 6=Sat
    if (dow !== 0 && dow !== 6) {
      const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(cursor.getDate()).padStart(2, "0")}`;
      const dayLabel = cursor.toLocaleDateString("nl-NL", {
        weekday: "short",
        day: "numeric",
        month: "short",
      });
      days.push({
        date: new Date(cursor),
        key,
        weekdayIdx: dow - 1, // 0=Ma .. 4=Vr
        dayLabel,
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

type WorkdaySlot = { date: Date; key: string; weekdayIdx: number; dayLabel: string };

function mergeProductInputs(a: FillPlanProductInput, b: FillPlanProductInput): FillPlanProductInput {
  const weekdayTotals12w = [0, 1, 2, 3, 4].map(
    (d) => (a.weekdayTotals12w[d] || 0) + (b.weekdayTotals12w[d] || 0),
  );
  let weekdayBuckets12w: number[][] | undefined;
  if (a.weekdayBuckets12w || b.weekdayBuckets12w) {
    weekdayBuckets12w = [0, 1, 2, 3, 4].map((d) =>
      Array.from({ length: 12 }, (_, w) => (a.weekdayBuckets12w?.[d]?.[w] || 0) + (b.weekdayBuckets12w?.[d]?.[w] || 0)),
    );
  }
  return {
    ...a,
    isBundle: a.isBundle || b.isBundle,
    packSize: Math.max(a.packSize || 1, b.packSize || 1),
    displayCapacityLiters: Math.max(a.displayCapacityLiters || 0, b.displayCapacityLiters || 0),
    startStock: (a.startStock || 0) + (b.startStock || 0),
    weekdayTotals12w,
    weekdayBuckets12w,
    customerSchedules: [...a.customerSchedules, ...b.customerSchedules],
  };
}

function computeCombinedDailyDemand(
  input: FillPlanProductInput,
  days: WorkdaySlot[],
  today: Date,
  method: FillPlanMethod,
  stripInterBranch: boolean,
): {
  combinedDemand: number[];
  unitDivisor: number;
  seasonalFactor: number;
  dailyStdDev: number;
} {
  const unitDivisor = input.isBundle && input.packSize > 1 ? input.packSize : 1;
  const lastDate = days[days.length - 1].date;
  const dayIndexFor = (d: Date): number => {
    if (d < today) return 0;
    for (let i = 0; i < days.length; i++) {
      if (d <= days[i].date) return i;
    }
    return -1;
  };

  const customerDemand = new Array<number>(days.length).fill(0);
  const lumpyCustomerDemand = new Array<number>(days.length).fill(0);
  const schedules = stripInterBranch
    ? input.customerSchedules.filter((s) => !isInterBranchTransferCustomer(s.customerName))
    : input.customerSchedules;

  for (const sched of schedules) {
    const interval = Math.max(1, Math.round(sched.medianInterval));
    let cursorDate = addDays(startOfDay(sched.lastDeliveryDate), interval);
    let safety = 0;
    while (cursorDate <= lastDate && safety < 35) {
      const idx = dayIndexFor(cursorDate);
      if (idx >= 0) {
        const qty = sched.avgAmount / unitDivisor;
        customerDemand[idx] += qty;
        // Onregelmatige/grote bestellingen (>3 weken interval) worden door EWMA uitgesmeerd; houd ze apart zichtbaar.
        if (interval > 21) {
          lumpyCustomerDemand[idx] += qty;
        }
      }
      cursorDate = addDays(cursorDate, interval);
      safety++;
    }
  }

  const weekdayDemand = days.map((pd) => {
    const total12w = (input.weekdayTotals12w[pd.weekdayIdx] || 0) / unitDivisor;
    return total12w / 12;
  });

  const seasonalFactor = Math.min(1.35, Math.max(0.75, input.seasonalFactor ?? 1.0));
  const ewmaSeasonalDemand = days.map((pd) => {
    const buckets = input.weekdayBuckets12w?.[pd.weekdayIdx];
    const base = buckets
      ? computeWinsorizedEwma(buckets) / unitDivisor
      : (input.weekdayTotals12w[pd.weekdayIdx] || 0) / unitDivisor / 12;
    return base * seasonalFactor;
  });

  const combinedDemand = days.map((_, i) => {
    const cDem = customerDemand[i];
    const wDem = weekdayDemand[i];
    const eDem = ewmaSeasonalDemand[i];

    if (method === "customer_interval") return cDem;
    if (method === "weekday_avg") return wDem;
    if (method === "ewma_seasonal") {
      return eDem > 0 ? Math.max(eDem, lumpyCustomerDemand[i]) : cDem;
    }
    if (cDem > 0 && wDem > 0) {
      return Math.max(cDem * 0.65 + wDem * 0.35, wDem * 0.75);
    }
    return cDem > 0 ? cDem : wDem;
  });

  const dailyStdDev =
    computeDailyStdDev(input.weekdayBuckets12w, input.weekdayTotals12w) / unitDivisor;

  return { combinedDemand, unitDivisor, seasonalFactor, dailyStdDev };
}

function roundDailyDemandWithCarry(rawDaily: number[]): number[] {
  let carry = 0;
  return rawDaily.map((raw) => {
    const withCarry = raw + carry;
    const rounded = Math.max(0, Math.round(withCarry));
    carry = withCarry - rounded;
    return rounded;
  });
}

export function computeFillPlan(
  inputs: FillPlanProductInput[],
  options: FillPlanOptions
): FillPlanResult {
  const today = startOfDay(options.today ?? new Date());
  const horizonDays = Math.max(1, Math.min(30, Math.round(options.horizonDays || 5)));
  const safetyBuffer = Math.max(0, Number(options.safetyBuffer) || 0);
  const safetyBufferMode = options.safetyBufferMode || "units";
  const method = options.method || "ewma_seasonal";

  // Extra 3 werkdagen vooruit voor de vrijdagrit naar Tilburg (dekt vr + ma + di tot de woensdagrit)
  const extendedDays = buildWorkdays(today, horizonDays + 3);
  const planDays = extendedDays.slice(0, horizonDays);
  const serviceLevelZ = safetyBufferMode === "service_level" ? serviceLevelToZ(safetyBuffer) : 0;

  // Splits reguliere producten (per eigen vestiging) en 300 bar producten (altijd vullen in Emmen, met wo/vr-rit voor Tilburg)
  const regularInputs: FillPlanProductInput[] = [];
  const grouped300Bar = new Map<
    string,
    { emmen?: FillPlanProductInput; tilburg?: FillPlanProductInput }
  >();

  for (const input of inputs) {
    if (!input.product || !input.location || input.product === "Onbekend") continue;
    if (isExcludedFillPlanProduct(input.product, input.packageType)) continue;

    if (!is300BarProduct(input)) {
      regularInputs.push(input);
      continue;
    }

    const locLower = input.location.trim().toLowerCase();
    const isEmmen = locLower === "emmen";
    const isTilburg = locLower === "tilburg";
    if (!isEmmen && !isTilburg) continue;

    const prodNorm = input.product.trim().toLowerCase();
    const pkgNorm = (input.packageType || "").trim().toLowerCase();
    const capNorm = Math.round(input.capacityPerUnit || 0);
    const bCapNorm = input.isBundle ? Math.round(input.displayCapacityLiters || 0) : 0;
    const gKey = `${prodNorm}__${pkgNorm}__${capNorm}__${bCapNorm}`;

    let group = grouped300Bar.get(gKey);
    if (!group) {
      group = {};
      grouped300Bar.set(gKey, group);
    }
    if (isEmmen) {
      group.emmen = group.emmen ? mergeProductInputs(group.emmen, input) : input;
    } else {
      group.tilburg = group.tilburg ? mergeProductInputs(group.tilburg, input) : input;
    }
  }

  const fillPlan: FillPlanItem[] = [];
  const zeroStockWarnings: ZeroStockWarningItem[] = [];

  const recordZeroStockWarningIfApplicable = (
    input: FillPlanProductInput,
    unitDivisor: number,
    suggestedFillTotal: number,
  ) => {
    const startUnits = Math.round((input.startStock || 0) / unitDivisor);
    if (startUnits > 0 || suggestedFillTotal > 0) return;
    const demand12w = Math.round(
      input.weekdayTotals12w.reduce((s, v) => s + (v || 0), 0) / unitDivisor,
    );
    const hasHistory = demand12w > 0 || input.customerSchedules.length > 0;
    if (!hasHistory) return;

    let latestMs = 0;
    for (const s of input.customerSchedules) {
      const t = startOfDay(s.lastDeliveryDate).getTime();
      if (t > latestMs) latestMs = t;
    }
    const lastDeliveryDate = latestMs
      ? (() => {
          const d = new Date(latestMs);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        })()
      : undefined;
    const displayCapacityLiters = input.isBundle
      ? input.displayCapacityLiters >= 200
        ? input.displayCapacityLiters
        : 800
      : input.displayCapacityLiters || input.capacityPerUnit;

    zeroStockWarnings.push({
      product: input.product,
      packageType: input.packageType,
      location: input.location,
      capacityPerUnit: input.capacityPerUnit,
      displayCapacityLiters,
      isBundle: input.isBundle,
      packSize: input.packSize,
      demand12w,
      ...(lastDeliveryDate ? { lastDeliveryDate } : {}),
    });
  };

  const simulateEmmenOrRegularItem = (
    baseInput: FillPlanProductInput,
    localRawDemand: number[],
    tilburgTransportPerDay: number[],
    tilburgRawHorizonDemand: number,
    tilburgStartStockUnits: number | undefined,
    unitDivisor: number,
    seasonalFactor: number,
    dailyStdDev: number,
  ): number => {
    const itemMinStock = getMinStockForItem(baseInput, options.minStockMap);
    const localTotalRaw = localRawDemand.reduce((s, d) => s + d, 0);
    const totalTilburgTransport = tilburgTransportPerDay.reduce((s, d) => s + d, 0);
    if (
      localTotalRaw + tilburgRawHorizonDemand < 0.5 &&
      totalTilburgTransport <= 0 &&
      itemMinStock <= 0
    ) {
      return 0;
    }

    const localRounded = roundDailyDemandWithCarry(localRawDemand);
    const startStockUnits = baseInput.startStock / unitDivisor;
    let running = startStockUnits;
    let totalFill = 0;
    let totalRoundedDemand = 0;

    const perDay: FillPlanDayEntry[] = planDays.map((pd, i) => {
      const localExpectedDemand = localRounded[i] || 0;
      const tilburgTransport = tilburgTransportPerDay[i] || 0;
      const expectedDemand = localExpectedDemand + tilburgTransport;
      totalRoundedDemand += expectedDemand;

      const projectedStockBefore = Math.round(running);
      const projectedStockAfter = Math.round(running - expectedDemand);

      let safetyTarget = 0;
      if (safetyBufferMode === "percent") {
        safetyTarget = Math.ceil(expectedDemand * (safetyBuffer / 100));
      } else if (safetyBufferMode === "service_level") {
        safetyTarget = expectedDemand > 0 || i === 0 ? Math.ceil(serviceLevelZ * dailyStdDev) : 0;
      } else {
        safetyTarget = Math.round(safetyBuffer);
      }
      if (itemMinStock > 0) {
        safetyTarget = Math.max(safetyTarget, itemMinStock);
      }

      let suggestedFill = 0;
      if (
        projectedStockAfter < safetyTarget &&
        (expectedDemand > 0 || itemMinStock > 0 || (i === 0 && localTotalRaw > 0))
      ) {
        suggestedFill = Math.ceil(safetyTarget - projectedStockAfter);
        const rackSize = fillRackSize(baseInput);
        if (rackSize !== null) {
          suggestedFill = Math.ceil(suggestedFill / rackSize) * rackSize;
        }
      }

      totalFill += suggestedFill;
      const endStock = projectedStockAfter + suggestedFill;
      running = endStock;

      return {
        date: pd.key,
        expectedDemand,
        ...(tilburgTransport > 0 || tilburgStartStockUnits !== undefined
          ? { localExpectedDemand, tilburgTransport }
          : {}),
        projectedStockBefore,
        projectedStockAfter,
        safetyTarget,
        suggestedFill,
        endStock: Math.round(endStock),
      };
    });

    if (totalRoundedDemand <= 0 && totalFill <= 0) return 0;

    const displayCapacityLiters = baseInput.isBundle
      ? baseInput.displayCapacityLiters >= 200
        ? baseInput.displayCapacityLiters
        : 800
      : baseInput.displayCapacityLiters || baseInput.capacityPerUnit;

    fillPlan.push({
      product: baseInput.product,
      packageType: baseInput.packageType,
      location: baseInput.location,
      capacityPerUnit: baseInput.capacityPerUnit,
      displayCapacityLiters,
      isBundle: baseInput.isBundle,
      packSize: baseInput.packSize,
      startStock: Math.round(startStockUnits),
      ...(itemMinStock > 0 ? { minStock: itemMinStock } : {}),
      ...(tilburgStartStockUnits !== undefined
        ? { tilburgStartStock: Math.round(tilburgStartStockUnits) }
        : {}),
      seasonalFactor,
      dailyStdDev: Math.round(dailyStdDev * 10) / 10,
      totalExpectedDemand: totalRoundedDemand,
      ...(totalTilburgTransport > 0 || tilburgStartStockUnits !== undefined
        ? { totalTilburgTransport }
        : {}),
      totalSuggestedFill: totalFill,
      perDay,
    });
    return totalFill;
  };

  // 1. Reguliere (niet-300 bar) producten per eigen vestiging
  for (const input of regularInputs) {
    const { combinedDemand, unitDivisor, seasonalFactor, dailyStdDev } =
      computeCombinedDailyDemand(input, planDays, today, method, false);
    const fillTotal = simulateEmmenOrRegularItem(
      input,
      combinedDemand,
      new Array<number>(horizonDays).fill(0),
      0,
      undefined,
      unitDivisor,
      seasonalFactor,
      dailyStdDev,
    );
    recordZeroStockWarningIfApplicable(input, unitDivisor, fillTotal);
  }

  // 2. 300 bar producten: uitsluitend vullen in Emmen, incl. woensdag-/vrijdagrit naar Tilburg
  for (const { emmen, tilburg } of grouped300Bar.values()) {
    const metaSource = emmen ?? tilburg!;
    const emmenBase: FillPlanProductInput = emmen
      ? { ...emmen, location: "Emmen" }
      : {
          ...metaSource,
          key: `${metaSource.product}__${metaSource.packageType}__Emmen__${metaSource.capacityPerUnit}`,
          location: "Emmen",
          startStock: 0,
          weekdayTotals12w: [0, 0, 0, 0, 0],
          weekdayBuckets12w: undefined,
          customerSchedules: [],
        };

    const emmenForecast = computeCombinedDailyDemand(
      emmenBase,
      planDays,
      today,
      method,
      true,
    );

    const tilburgTransportPerDay = new Array<number>(horizonDays).fill(0);
    let tilburgRawHorizonDemand = 0;
    let tilburgStartStockUnits: number | undefined;

    if (tilburg) {
      const tilburgForecast = computeCombinedDailyDemand(
        tilburg,
        extendedDays,
        today,
        method,
        true,
      );
      tilburgRawHorizonDemand = tilburgForecast.combinedDemand
        .slice(0, horizonDays)
        .reduce((s, d) => s + d, 0);
      const tilburgDailyRounded = roundDailyDemandWithCarry(
        tilburgForecast.combinedDemand,
      );
      tilburgStartStockUnits = tilburg.startStock / tilburgForecast.unitDivisor;
      let tilburgRunning = tilburgStartStockUnits;
      let seenFirstShuttle = false;

      const tilburgMinStock = getMinStockForItem(tilburg, options.minStockMap);
      for (let i = 0; i < horizonDays; i++) {
        const dowIdx = planDays[i].weekdayIdx;
        if (isTilburgShuttleWeekday(dowIdx)) {
          // Woensdagrit (dowIdx=2) dekt wo+do (2 werkdagen); vrijdagrit (dowIdx=4) dekt vr+ma+di (3 werkdagen)
          const windowLen = dowIdx === 2 ? 2 : 3;
          let windowDemand = 0;
          for (let k = i; k < i + windowLen; k++) {
            windowDemand += tilburgDailyRounded[k] || 0;
          }

          let tilburgSafetyTarget = 0;
          if (safetyBufferMode === "percent") {
            tilburgSafetyTarget = Math.ceil(windowDemand * (safetyBuffer / 100));
          } else if (safetyBufferMode === "service_level") {
            tilburgSafetyTarget =
              windowDemand > 0 || !seenFirstShuttle
                ? Math.ceil(
                    serviceLevelZ *
                      tilburgForecast.dailyStdDev *
                      Math.sqrt(windowLen),
                  )
                : 0;
          } else {
            tilburgSafetyTarget = Math.round(safetyBuffer);
          }
          if (tilburgMinStock > 0) {
            tilburgSafetyTarget = Math.max(tilburgSafetyTarget, tilburgMinStock);
          }

          const projectedEnd = Math.round(tilburgRunning - windowDemand);
          let shuttle = 0;
          if (
            projectedEnd < tilburgSafetyTarget &&
            (windowDemand > 0 ||
              tilburgMinStock > 0 ||
              tilburgRunning < 0 ||
              (!seenFirstShuttle && tilburgRawHorizonDemand >= 0.5))
          ) {
            shuttle = Math.ceil(tilburgSafetyTarget - projectedEnd);
          }

          tilburgTransportPerDay[i] = shuttle;
          tilburgRunning = tilburgRunning + shuttle - (tilburgDailyRounded[i] || 0);
          seenFirstShuttle = true;
        } else {
          tilburgTransportPerDay[i] = 0;
          tilburgRunning = tilburgRunning - (tilburgDailyRounded[i] || 0);
        }
      }
    }

    simulateEmmenOrRegularItem(
      emmenBase,
      emmenForecast.combinedDemand,
      tilburgTransportPerDay,
      tilburgRawHorizonDemand,
      tilburgStartStockUnits,
      emmenForecast.unitDivisor,
      emmenForecast.seasonalFactor,
      emmenForecast.dailyStdDev,
    );
  }

  // Sort: earliest required fill first, then highest total fill, then highest demand
  fillPlan.sort((a, b) => {
    const aFirstFillDay = a.perDay.findIndex((p) => p.suggestedFill > 0);
    const bFirstFillDay = b.perDay.findIndex((p) => p.suggestedFill > 0);
    const aDay = aFirstFillDay === -1 ? 999 : aFirstFillDay;
    const bDay = bFirstFillDay === -1 ? 999 : bFirstFillDay;
    if (aDay !== bDay) return aDay - bDay;
    if (b.totalSuggestedFill !== a.totalSuggestedFill) return b.totalSuggestedFill - a.totalSuggestedFill;
    return b.totalExpectedDemand - a.totalExpectedDemand;
  });

  const fillPlanByDay: FillPlanDay[] = planDays.map((pd, i) => {
    const items: FillPlanDayProductItem[] = fillPlan
      .filter((fp) => fp.perDay[i].suggestedFill > 0)
      .map((fp) => ({
        product: fp.product,
        packageType: fp.packageType,
        location: fp.location,
        capacityPerUnit: fp.capacityPerUnit,
        displayCapacityLiters: fp.displayCapacityLiters,
        isBundle: fp.isBundle,
        packSize: fp.packSize,
        currentStock: fp.startStock,
        ...(fp.minStock !== undefined ? { minStock: fp.minStock } : {}),
        expectedDemand: fp.perDay[i].expectedDemand,
        ...(fp.perDay[i].localExpectedDemand !== undefined
          ? { localExpectedDemand: fp.perDay[i].localExpectedDemand }
          : {}),
        ...(fp.perDay[i].tilburgTransport !== undefined
          ? { tilburgTransport: fp.perDay[i].tilburgTransport }
          : {}),
        projectedStockBefore: fp.perDay[i].projectedStockBefore,
        safetyTarget: fp.perDay[i].safetyTarget,
        suggestedFill: fp.perDay[i].suggestedFill,
      }))
      .sort((a, b) => b.suggestedFill - a.suggestedFill);

    return {
      date: pd.key,
      dayLabel: pd.dayLabel,
      totalExpectedDemand: items.reduce((s, it) => s + it.expectedDemand, 0),
      totalSuggestedFill: items.reduce((s, it) => s + it.suggestedFill, 0),
      items,
    };
  });

  return {
    fillPlan,
    fillPlanByDay,
    ...(zeroStockWarnings.length ? { zeroStockWarnings } : {}),
  };
}

export function filterFillPlan(
  fillPlan: FillPlanItem[],
  fillPlanByDay: FillPlanDay[],
  filters: {
    location: LocFilter;
    search: string;
    packageFilter: PackageFilter;
    italyFilter?: ItalyFilterMode;
    italyConfig?: ItalyProductsConfig;
  },
  zeroStockWarnings: ZeroStockWarningItem[] = [],
): FillPlanResult {
  const qLower = filters.search.trim().toLowerCase();
  const italyFilter = filters.italyFilter ?? "include";
  const italyConfig = filters.italyConfig ?? DEFAULT_ITALY_PRODUCTS_CONFIG;

  const matches = (item: { product: string; packageType: string; location: string; isBundle: boolean }) => {
    const matchLoc = filters.location === "Alle" || item.location === filters.location;
    const matchQ =
      qLower === "" ||
      item.product.toLowerCase().includes(qLower) ||
      (item.packageType || "").toLowerCase().includes(qLower);
    const matchPkg =
      filters.packageFilter === "Alle" ||
      (filters.packageFilter === "Bundels" ? item.isBundle : !item.isBundle);
    if (!matchLoc || !matchQ || !matchPkg) return false;
    if (italyFilter === "exclude") return !isItalyOrderedProduct(item.product, italyConfig);
    if (italyFilter === "only") return isItalyOrderedProduct(item.product, italyConfig);
    return true;
  };

  const filteredFillPlan = fillPlan.filter(matches);

  const filteredByDay: FillPlanDay[] = fillPlanByDay.map((d) => {
    const items = d.items.filter(matches);
    return {
      ...d,
      items,
      totalExpectedDemand: items.reduce((s, it) => s + it.expectedDemand, 0),
      totalSuggestedFill: items.reduce((s, it) => s + it.suggestedFill, 0),
    };
  });

  const filteredWarnings = zeroStockWarnings.filter(matches);

  return {
    fillPlan: filteredFillPlan,
    fillPlanByDay: filteredByDay,
    ...(filteredWarnings.length ? { zeroStockWarnings: filteredWarnings } : {}),
  };
}
