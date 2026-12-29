import {
  fillRackSize,
  is300BarProduct,
  isFillRackCylinder,
  isLiquidContainer,
  type FillPlanDay,
  type FillPlanDayProductItem,
  type FillPlanItem,
} from "@/lib/fillPlanning";

export interface UnitTotals {
  cylinders: number;
  bundles: number;
  /** Bundels omgerekend naar losse cilinders (aantal × cilinders per bundel). */
  bundleCylinders: number;
}

type Countable = { isBundle: boolean; packSize: number };

/** Telt cilinders en bundels apart op, zodat ze niet als één "stuks" samengevoegd worden. */
export function summarizeByUnit<T extends Countable>(items: T[], value: (item: T) => number): UnitTotals {
  return items.reduce<UnitTotals>(
    (acc, it) => {
      const v = value(it);
      if (it.isBundle) {
        acc.bundles += v;
        acc.bundleCylinders += v * Math.max(1, it.packSize || 1);
      } else {
        acc.cylinders += v;
      }
      return acc;
    },
    { cylinders: 0, bundles: 0, bundleCylinders: 0 }
  );
}

/** Deel van de verwachte vraag dat uit bestaande voorraad komt (nooit negatief). */
export function coveredByStock(demand: number, fill: number): number {
  return Math.max(0, demand - fill);
}

/** Tekort na de vraag (incl. vooruitvraag tijdens de doorlooptijd) t.o.v. het bufferdoel: verklaart het bijvul-advies. */
export function shortageAfterDemand(
  it: Pick<
    FillPlanDayProductItem,
    "projectedStockBefore" | "expectedDemand" | "safetyTarget"
  > & {
    leadTimeDemand?: number;
    inProductionBefore?: number;
    shortage?: number;
  },
): number {
  if (typeof it.shortage === "number") return it.shortage;
  const available = it.projectedStockBefore + (it.inProductionBefore ?? 0);
  const needed = it.expectedDemand + (it.leadTimeDemand ?? 0);
  return Math.max(0, it.safetyTarget - (available - needed));
}

const fmtDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });

const fmtWeekday = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString("nl-NL", { weekday: "short" });

/** Bijv. "ma 30 nov t/m vr 4 dec". */
export function dayRangeLabel(days: Pick<FillPlanDay, "date">[]): string {
  if (days.length === 0) return "";
  const first = fmtDay(days[0].date);
  if (days.length === 1) return first;
  return `${first} t/m ${fmtDay(days[days.length - 1].date)}`;
}

export function unitWord(isBundle: boolean, n: number): string {
  if (isBundle) return n === 1 ? "bundel" : "bundels";
  return n === 1 ? "cilinder" : "cilinders";
}

export function formatLiters(l: number): string {
  return `${l.toLocaleString("nl-NL", { maximumFractionDigits: 1 })} L`;
}

export function rackWord(n: number): string {
  return n === 1 ? "rek" : "rekken";
}

export function containerUnitWord(
  item: { isBundle: boolean; product?: string; packageType?: string },
  n: number,
): string {
  if (item.isBundle) return unitWord(true, n);
  const combined = `${item.product ?? ""} ${item.packageType ?? ""}`;
  if (/dewar|minibulk/i.test(combined)) return n === 1 ? "dewar" : "dewars";
  return unitWord(false, n);
}

/** Aantal volle vulrekken (bv. ×16 of ×60) voor een vulrek-cilinder (0 voor overige producten). */
export function fillRackCount(
  item: {
    product: string;
    packageType?: string;
    capacityPerUnit?: number;
    displayCapacityLiters?: number;
    isBundle: boolean;
  },
  amount: number,
): number {
  const size = fillRackSize(item);
  if (amount <= 0 || size === null) return 0;
  return Math.ceil(amount / size);
}

/** Verwijdert dubbele achtervoegsels zoals "in Cylinders" of "in Bundles" voor een rustige schermnaam. */
export function cleanFillProductName(product: string): string {
  const lines = (product || "")
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const base = lines.length > 1 ? lines[lines.length - 1] : (lines[0] ?? "");
  const cleaned = base
    .replace(
      /\s+(?:300\s*bar\s+)?in\s+(?:300\s*bar\s+)?(?:alu(?:minium)?\.?\s+)?(?:(?:active\s+)?(?:integrated|ge[iï]nt\.?|g[eë]int\.?)\s+)?(?:cylinders?|cilinders?|cyl\.?|cyilinders?|bundles?|bundels?|dewar\/minibulk|alu(?:minium)?\.?)(?:\s+(?:active|act\.?|alu(?:minium)?\.?|integrated|ge[iï]nt\.?|g[eë]int\.?|pin\s+index(?:\s+connection)?|300\s*bar))*\.?$/i,
      "",
    )
    .replace(/\s+CYL\.?$/i, "")
    .trim();
  return cleaned || base;
}

/** Uitsplitsing van de vraag wanneer een 300 bar-regel in Emmen ook aanvoer voor de rit naar Tilburg bevat. */
export function formatTilburgDemandNote(item: {
  expectedDemand: number;
  localExpectedDemand?: number;
  tilburgTransport?: number;
}): string | null {
  const tilburg = item.tilburgTransport ?? 0;
  if (tilburg <= 0) return null;
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const local =
    item.localExpectedDemand ?? Math.max(0, item.expectedDemand - tilburg);
  return local > 0
    ? `${nl(local)} Emmen + ${nl(tilburg)} rit Tilburg`
    : "rit Tilburg";
}

/**
 * Toelichting bij vooruitvullen voor productiedoorlooptijd / laden vrachtauto:
 * bv. "+ 3 voor vr 18 dec" (bij 1 werkdag) of "+ 4 t/m di 22 dec (3 wd)" (bij >1 werkdag).
 */
export function formatLeadTimeDemandNote(item: {
  leadTimeDays?: number;
  leadTimeDemand?: number;
  leadTimeTargetDate?: string;
}): string | null {
  const days = item.leadTimeDays ?? 0;
  const demand = item.leadTimeDemand ?? 0;
  if (days <= 0 || demand <= 0) return null;
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const target = item.leadTimeTargetDate ? fmtDay(item.leadTimeTargetDate) : null;
  if (days === 1) {
    return target
      ? `+ ${nl(demand)} voor ${target} (laden)`
      : `+ ${nl(demand)} volgende werkdag`;
  }
  return target
    ? `+ ${nl(demand)} t/m ${target} (${nl(days)} wd)`
    : `+ ${nl(demand)} komende ${nl(days)} werkdagen`;
}

export function formatWorkdayLeadLabel(days: number): string {
  if (days <= 0) return "Zelfde dag (0 wd)";
  return days === 1 ? "1 werkdag" : `${days.toLocaleString("nl-NL")} werkdagen`;
}

/**
 * Totale verwachte uitgifte waarvoor op deze dag voorraad nodig is:
 * uitgifte van de dag zelf + vooruitvraag tijdens de doorlooptijd (bv. laden volgende werkdag).
 */
export function totalExpectedOutflow(item: {
  expectedDemand: number;
  leadTimeDemand?: number;
}): number {
  return item.expectedDemand + (item.leadTimeDemand ?? 0);
}

/**
 * Korte vloertaal-uitsplitsing onder het totaalgetal van verwachte uitgifte.
 * Voorbeelden:
 * - "10 ma · 2 laden di 22 dec"
 * - "Laden di 22 dec" (wanneer vandaag 0 en alleen voor morgen geladen wordt)
 * - "20 Emmen + 40 rit Tilburg"
 * - null wanneer alleen eigen uitgifte vandaag (geen opsplitsing nodig)
 */
export function formatOutflowBreakdown(
  item: {
    expectedDemand: number;
    localExpectedDemand?: number;
    tilburgTransport?: number;
    leadTimeDays?: number;
    leadTimeDemand?: number;
    leadTimeTargetDate?: string;
  },
  dayDate?: string,
): string | null {
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const today = item.expectedDemand;
  const lead = item.leadTimeDemand ?? 0;
  const days = item.leadTimeDays ?? 0;
  const tilburg = item.tilburgTransport ?? 0;
  const dayLabel = dayDate ? fmtWeekday(dayDate) : "dag";
  const target = item.leadTimeTargetDate ? fmtDay(item.leadTimeTargetDate) : null;

  if (days > 0 && lead > 0) {
    if (today <= 0) {
      if (days === 1) {
        return target ? `Laden ${target}` : "Laden volgende werkdag";
      }
      return target
        ? `Vooruit t/m ${target} (${nl(days)} wd)`
        : `Komende ${nl(days)} werkdagen`;
    }
    const todayPart =
      tilburg > 0
        ? `${nl(today)} ${dayLabel} (incl. ${nl(tilburg)} Tilburg)`
        : `${nl(today)} ${dayLabel}`;
    const leadPart =
      days === 1
        ? target
          ? `${nl(lead)} laden ${target}`
          : `${nl(lead)} volgende werkdag`
        : target
          ? `${nl(lead)} t/m ${target} (${nl(days)} wd)`
          : `${nl(lead)} komende ${nl(days)} wd`;
    return `${todayPart} · ${leadPart}`;
  }

  return formatTilburgDemandNote(item);
}

export interface FillReasonBadge {
  label: string;
  tone: "neutral" | "amber" | "blue";
}

/**
 * Korte, direct begrijpelijke reden voor de werkvloer waarom dit product op de vullijst staat,
 * inclusief het geschatte uitgifteaantal (~N) zodat de rekensom t.o.v. voorraad en Min direct klopt.
 */
export function formatFillReason(
  item: {
    currentStock: number;
    projectedStockBefore: number;
    expectedDemand: number;
    tilburgTransport?: number;
    leadTimeDays?: number;
    leadTimeDemand?: number;
    leadTimeTargetDate?: string;
    safetyTarget: number;
  },
  dayDate?: string,
): FillReasonBadge {
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const total = totalExpectedOutflow(item);
  const lead = item.leadTimeDemand ?? 0;
  const days = item.leadTimeDays ?? 0;
  const tilburg = item.tilburgTransport ?? 0;
  const dayLabel = dayDate ? fmtWeekday(dayDate) : "dag";
  const targetShort = item.leadTimeTargetDate
    ? fmtWeekday(item.leadTimeTargetDate)
    : null;

  if (tilburg > 0) {
    return {
      label:
        total > tilburg
          ? `~${nl(total)} uit (incl. Tilburg)`
          : `~${nl(total)} (rit Tilburg)`,
      tone: "blue",
    };
  }
  if (item.expectedDemand <= 0 && lead > 0) {
    if (days === 1) {
      return {
        label: targetShort ? `~${nl(lead)} laden ${targetShort}` : `~${nl(lead)} laden morgen`,
        tone: "blue",
      };
    }
    return {
      label: `~${nl(lead)} vooruit (${nl(days)} wd)`,
      tone: "blue",
    };
  }
  if (item.expectedDemand <= 0 && lead <= 0 && item.safetyTarget > 0) {
    return { label: `Min. ${nl(item.safetyTarget)} aanvullen`, tone: "amber" };
  }
  if (item.expectedDemand > 0 && lead > 0) {
    if (days === 1) {
      return {
        label: targetShort
          ? `~${nl(total)} uit (${dayLabel} + ${targetShort})`
          : `~${nl(total)} uit (${dayLabel} + morgen)`,
        tone: "neutral",
      };
    }
    return {
      label: `~${nl(total)} uit (${dayLabel} + ${nl(days)} wd)`,
      tone: "neutral",
    };
  }
  if (
    item.safetyTarget > 0 &&
    item.projectedStockBefore >= item.expectedDemand &&
    item.projectedStockBefore - item.expectedDemand < item.safetyTarget
  ) {
    return {
      label: `Onder min. ${nl(item.safetyTarget)}`,
      tone: "amber",
    };
  }
  if (item.currentStock <= 0) {
    return {
      label: "Geen voorraad",
      tone: "amber",
    };
  }
  return { label: `~${nl(total)} uit`, tone: "neutral" };
}

/**
 * Korte tooltip-uitleg voor de berekening achter "Te vullen".
 */
export function formatFillCalculationTooltip(
  item: Pick<
    FillPlanDayProductItem,
    | "projectedStockBefore"
    | "expectedDemand"
    | "leadTimeDays"
    | "leadTimeDemand"
    | "leadTimeTargetDate"
    | "inProductionBefore"
    | "safetyTarget"
    | "shortage"
  >,
  dayDate?: string,
): string {
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const dayLabel = dayDate ? fmtWeekday(dayDate) : "dag";
  const parts: string[] = [];
  if (item.expectedDemand > 0) {
    parts.push(`${nl(item.expectedDemand)} ${dayLabel}`);
  }
  const lead = item.leadTimeDemand ?? 0;
  if (lead > 0) {
    const target = item.leadTimeTargetDate ? fmtDay(item.leadTimeTargetDate) : null;
    parts.push(
      (item.leadTimeDays ?? 0) === 1
        ? target
          ? `${nl(lead)} laden ${target}`
          : `${nl(lead)} volgende werkdag`
        : target
          ? `${nl(lead)} t/m ${target}`
          : `${nl(lead)} vooruit`,
    );
  }
  if (item.safetyTarget > 0) {
    parts.push(`min. ${nl(item.safetyTarget)}`);
  }
  const available = item.projectedStockBefore + (item.inProductionBefore ?? 0);
  const shortage = shortageAfterDemand(item);
  const demandExpr = parts.length ? parts.join(" + ") : "0";
  return `Prognose (geen vaste orders): ${demandExpr} − voorraad ${nl(available)} = ${nl(shortage)} tekort`;
}

/** Bepaalt de vuldruk (200 of 300 bar) voor gascilinders en bundels (null voor vloeibaar/dewar/droogijs). */
export function detectFillPlanPressure(item: {
  product: string;
  packageType?: string;
  isBundle?: boolean;
}): 200 | 300 | null {
  const combined = `${item.product ?? ""} ${item.packageType ?? ""}`;
  if (isLiquidContainer(item) || /vloeib|liquid|droogijs/i.test(combined)) {
    return null;
  }
  if (is300BarProduct(item)) return 300;
  return 200;
}

/** Compacte maat- en verpakkingsbadge, bv. "50 L", "2 L · 300 bar · geïntegreerd", "5 L · pin-index", "800 L bundel". */
export function formatPackageBadge(
  item: {
    product: string;
    packageType: string;
    displayCapacityLiters: number;
    isBundle: boolean;
  },
  options?: { omitPressure?: boolean },
): string {
  const cap = formatLiters(item.displayCapacityLiters);
  const combined = `${item.product} ${item.packageType}`;
  const is300 = is300BarProduct(item);
  const show300Tag = is300 && !options?.omitPressure;
  const isOffshore = /\boff[-\s]?sh(?:ore)?\.?\b|\bdnv\b/i.test(combined);
  const isQuad = /\bquad\b/i.test(combined);
  if (item.isBundle) {
    const bTags: string[] = [];
    if (show300Tag) bTags.push("300 bar");
    if (isOffshore) bTags.push("Offshore");
    if (isQuad) bTags.push("Quad");
    return bTags.length ? `${cap} bundel · ${bTags.join(" · ")}` : `${cap} bundel`;
  }
  if (/dewar|minibulk/i.test(combined)) return `${cap} dewar`;
  if (/pallet/i.test(combined)) return `${cap} pallet`;
  if (/tank/i.test(combined)) return `${cap} tank`;

  const tags: string[] = [];
  if (show300Tag) tags.push("300 bar");
  if (isOffshore) tags.push("Offshore");
  if (/active\s+integrated|act(?:ief|\.)\s*g[eë][iï]nt/i.test(combined)) {
    tags.push(is300 ? "geïntegreerd" : "actief geïnt.");
  } else if (/integrated|g[eë][iï]nt/i.test(combined)) {
    tags.push("geïntegreerd");
  }
  if (/pin\s*index/i.test(combined)) tags.push("pin-index");
  if (/stijgbuis|dip\s*tube|siphon/i.test(combined)) tags.push("stijgbuis");
  return tags.length ? `${cap} · ${tags.join(" · ")}` : cap;
}

export type FillWorkGroupKey = "racks" | "loose" | "bundles";

export interface FillWorkGroup<T> {
  key: FillWorkGroupKey;
  title: string;
  subtotalLabel: string;
  items: T[];
}

export interface FillWorkSummary {
  racks: number;
  rackCylinders: number;
  looseCylinders: number;
  bundles: number;
  dewars: number;
}

type CategorizableItem = {
  product: string;
  packageType: string;
  capacityPerUnit?: number;
  displayCapacityLiters: number;
  isBundle: boolean;
};

export function fillWorkGroupOf(item: CategorizableItem): FillWorkGroupKey {
  if (item.isBundle || isLiquidContainer(item)) return "bundles";
  if (isFillRackCylinder(item)) return "racks";
  return "loose";
}

export function summarizeFillWork<T extends CategorizableItem>(
  items: T[],
  value: (item: T) => number,
): FillWorkSummary {
  return items.reduce<FillWorkSummary>(
    (acc, item) => {
      const v = value(item);
      if (v <= 0) return acc;
      if (item.isBundle) {
        acc.bundles += v;
      } else if (isLiquidContainer(item)) {
        acc.dewars += v;
      } else if (isFillRackCylinder(item)) {
        acc.racks += fillRackCount(item, v);
        acc.rackCylinders += v;
      } else {
        acc.looseCylinders += v;
      }
      return acc;
    },
    { racks: 0, rackCylinders: 0, looseCylinders: 0, bundles: 0, dewars: 0 },
  );
}

export function formatFillWorkParts(work: FillWorkSummary, compact = false): string[] {
  const nl = (n: number) => n.toLocaleString("nl-NL");
  const parts: string[] = [];
  if (work.racks > 0) {
    parts.push(
      compact
        ? `${nl(work.racks)} ${rackWord(work.racks)} (${nl(work.rackCylinders)})`
        : `${nl(work.racks)} ${rackWord(work.racks)} (${nl(work.rackCylinders)} cil.)`,
    );
  }
  if (work.looseCylinders > 0) {
    parts.push(
      compact
        ? `${nl(work.looseCylinders)} losse cil.`
        : `${nl(work.looseCylinders)} losse ${unitWord(false, work.looseCylinders)}`,
    );
  }
  if (work.bundles > 0) {
    parts.push(`${nl(work.bundles)} ${unitWord(true, work.bundles)}`);
  }
  if (work.dewars > 0) {
    parts.push(`${nl(work.dewars)} ${work.dewars === 1 ? "dewar" : "dewars"}`);
  }
  return parts;
}

/** Groepeert vulregels in de 3 werkstromen op de vulvloer (alleen niet-lege groepen). */
export function groupFillItemsByWork<T extends CategorizableItem>(
  items: T[],
  value: (item: T) => number,
): FillWorkGroup<T>[] {
  const buckets: Record<FillWorkGroupKey, T[]> = { racks: [], loose: [], bundles: [] };
  for (const item of items) buckets[fillWorkGroupOf(item)].push(item);

  const nl = (n: number) => n.toLocaleString("nl-NL");
  const rackSizes = [...new Set(buckets.racks.map((i) => fillRackSize(i)).filter((n): n is number => n !== null))].sort(
    (a, b) => a - b,
  );
  const rackTitle =
    rackSizes.length > 0 ? `Vulrekken (per ${rackSizes.join(" / ")})` : "Vulrekken";

  const defs: { key: FillWorkGroupKey; title: string; subtotal: (list: T[]) => string }[] = [
    {
      key: "racks",
      title: rackTitle,
      subtotal: (list) => {
        const w = summarizeFillWork(list, value);
        return `${nl(w.racks)} ${rackWord(w.racks)} · ${nl(w.rackCylinders)} cil.`;
      },
    },
    {
      key: "loose",
      title: "Losse cilinders & speciaalgas",
      subtotal: (list) => {
        const sum = list.reduce((s, i) => s + value(i), 0);
        return `${nl(sum)} ${unitWord(false, sum)}`;
      },
    },
    {
      key: "bundles",
      title: "Bundels & vloeibaar",
      subtotal: (list) => {
        const w = summarizeFillWork(list, value);
        return [
          w.bundles > 0 ? `${nl(w.bundles)} ${unitWord(true, w.bundles)}` : "",
          w.dewars > 0 ? `${nl(w.dewars)} ${w.dewars === 1 ? "dewar" : "dewars"}` : "",
        ]
          .filter(Boolean)
          .join(" · ");
      },
    },
  ];

  return defs
    .filter((d) => buckets[d.key].length > 0)
    .map((d) => ({
      key: d.key,
      title: d.title,
      subtotalLabel: d.subtotal(buckets[d.key]),
      items: buckets[d.key],
    }));
}

/** Vaste volgorde van vestigingen; onbekende namen volgen alfabetisch. */
const LOCATION_ORDER = ["Emmen", "Tilburg"];
const locationRank = (name: string) => {
  const index = LOCATION_ORDER.indexOf(name);
  return index === -1 ? LOCATION_ORDER.length : index;
};

/** Verdeelt regels per vestiging, in vaste volgorde, zonder de volgorde binnen een vestiging te wijzigen. */
export function groupByLocation<T extends { location: string }>(
  items: T[],
): { location: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  items.forEach((item) => {
    const list = groups.get(item.location);
    if (list) list.push(item);
    else groups.set(item.location, [item]);
  });
  return [...groups.entries()]
    .sort(
      ([a], [b]) => locationRank(a) - locationRank(b) || a.localeCompare(b, "nl"),
    )
    .map(([location, list]) => ({ location, items: list }));
}

export interface LocationSummary {
  location: string;
  /** Aantal producten van deze vestiging in de planning. */
  products: number;
  productsToFill: number;
  /** Verwachte beginvoorraad: bij een periode de actuele voorraad, bij een dag de voorraad vóór de vraag van die dag. */
  stock: UnitTotals;
  demand: UnitTotals;
  /** Deel van de vraag bij Emmen dat op woensdag/vrijdag mee op de rit naar Tilburg gaat (alleen 300 bar). */
  tilburgTransport: UnitTotals;
  fill: UnitTotals;
}

/**
 * Voorraad, verwachte vraag en vuladvies per vestiging. Zonder datum over de
 * volledige periode, met datum alleen voor die dag. Elke vestiging rekent
 * uitsluitend met haar eigen producten.
 */
export function summarizeLocations(
  items: FillPlanItem[],
  date?: string,
): LocationSummary[] {
  return groupByLocation(items).map(({ location, items: own }) => {
    const dayOf = (item: FillPlanItem) =>
      item.perDay.find((d) => d.date === date);
    const stock = (item: FillPlanItem) =>
      date ? (dayOf(item)?.projectedStockBefore ?? 0) : item.startStock;
    const demand = (item: FillPlanItem) =>
      date ? (dayOf(item)?.expectedDemand ?? 0) : item.totalExpectedDemand;
    const tilburg = (item: FillPlanItem) =>
      date
        ? (dayOf(item)?.tilburgTransport ?? 0)
        : (item.totalTilburgTransport ?? 0);
    const fill = (item: FillPlanItem) =>
      date ? (dayOf(item)?.suggestedFill ?? 0) : item.totalSuggestedFill;
    return {
      location,
      products: own.length,
      productsToFill: own.filter((item) => fill(item) > 0).length,
      stock: summarizeByUnit(own, stock),
      demand: summarizeByUnit(own, demand),
      tilburgTransport: summarizeByUnit(own, tilburg),
      fill: summarizeByUnit(own, fill),
    };
  });
}
