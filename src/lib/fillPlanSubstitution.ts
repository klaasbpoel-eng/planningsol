import {
  buildInterchangeablePoolKey,
  normalizeInterchangeableProductKey,
  type InterchangeableConfig,
} from "@/lib/fillPlanInterchangeable";
import { cleanFillProductName } from "@/lib/fillPlanPresentation";

export interface StockSubstitutionSource {
  product: string;
  packageType: string;
  /** Hoeveel eenheden vanuit dit hogere product zijn ingezet. */
  usedQuantity: number;
  /** Actuele voorraad van het vervangende product op dit moment. */
  currentStock: number;
  /** Vrije voorraad van het vervangende product na aftrek van eigen vraag/buffer. */
  freeStock: number;
}

export interface StockSubstitutionUsage {
  targetProduct: string;
  targetPackageType: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
  packSize: number;
  /** Actuele voorraad van het doelproduct op dit moment (vóór inzet uitwisselbare voorraad). */
  targetCurrentStock: number;
  /** Verwachte totale vraag over de planningshorizon. */
  targetTotalDemand: number;
  /** Netto tekort vóór inzet van uitwisselbare voorraad (incl. doorlooptijd/buffer). */
  targetShortfallBefore: number;
  /** Oorspronkelijk vuladvies zonder uitwisselbare voorraad (incl. evt. vulrekafronding). */
  originalFillBefore: number;
  /** Totaal gedekt door uitwisselbare hogere voorraad. */
  usedQuantity: number;
  /** Resterend te vullen aantal (0 = volledig gedekt, geen vulling nodig). */
  remainingFill: number;
  sources: StockSubstitutionSource[];
}

export interface ParsedSubstitutableGas {
  family: string;
  grade: number;
}

const PURE_GAS_PATTERN =
  /^(stikstof|argon|zuurstof|helium|waterstof|kooldioxide|koolzuur)(?:\s+(3\.5|4\.0|4\.5|4\.6|4\.8|5\.0|5\.5|6\.0))?$/i;

const EXCLUDED_VARIANT_WORDS =
  /\b(?:medicinaal|medical|food|e\.?p\.?|p\.?i\.?|md|apc|lasersol|weldmix|biosol|alisol|formeer|carbogeen|solcas|enermix|vloeib|liquid)\b/i;

/**
 * Herkent zuivere technische gassen met een eenduidige zuiverheidsgraad
 * (bijv. "Stikstof" < "Stikstof 4.8" < "Stikstof 5.0" < "Stikstof 6.0").
 * Menggassen, medicinale gassen en speciale varianten worden bewust uitgesloten.
 */
export function parseSubstitutableGas(
  product: string,
  packageType = "",
): ParsedSubstitutableGas | null {
  const combined = `${product || ""} ${packageType || ""}`;
  if (!product || /[%+/]/.test(product) || EXCLUDED_VARIANT_WORDS.test(combined)) {
    return null;
  }

  let cleaned = cleanFillProductName(product)
    .replace(/\b[23]00\s*bar\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  const match = PURE_GAS_PATTERN.exec(cleaned);
  if (!match) return null;

  const rawFamily = match[1].toLowerCase();
  const family = rawFamily === "koolzuur" ? "kooldioxide" : rawFamily;
  const grade = match[2] ? Number(match[2]) : 0;
  return { family, grade };
}

export interface SubstitutionPackageComparable {
  product: string;
  packageType?: string;
  location: string;
  capacityPerUnit: number;
  displayCapacityLiters: number;
  isBundle: boolean;
}

function valveTagsOf(combined: string): string {
  const tags: string[] = [];
  if (/active\s+integrated|act\.\s*g[eë]int/i.test(combined)) {
    tags.push("act_int");
  } else if (/integrated|ge[iï]nt|g[eë]int/i.test(combined)) {
    tags.push("int");
  }
  if (/pin\s*index/i.test(combined)) tags.push("pin");
  if (/stijgbuis/i.test(combined)) tags.push("stijgbuis");
  return tags.join(",");
}

function isLiquidSpec(combined: string): boolean {
  return /dewar|minibulk|pallet|tank/i.test(combined);
}

/**
 * Vergelijkingssleutel zodat alleen identieke verpakkingen op dezelfde vestiging
 * (bijv. 800 L bundel <-> 800 L bundel, Emmen <-> Emmen, 300 bar <-> 300 bar) uitwisselbaar zijn.
 */
export function substitutionPackageKey(item: SubstitutionPackageComparable): string {
  const combined = `${item.product || ""} ${item.packageType || ""}`;
  const is300 = /300\s*bar/i.test(combined);
  // 300 bar producten worden uitsluitend vanuit Emmen gevuld en bevoorraad.
  const loc = is300 ? "emmen" : (item.location || "").trim().toLowerCase();
  const liters = Math.round(
    item.isBundle
      ? item.displayCapacityLiters || item.capacityPerUnit || 0
      : item.capacityPerUnit || item.displayCapacityLiters || 0,
  );
  const pkgKind = isLiquidSpec(combined)
    ? "liquid"
    : item.isBundle
      ? "bundle"
      : "cyl";
  return `${loc}__${pkgKind}__${liters}__${is300 ? "300" : "std"}__${valveTagsOf(combined)}`;
}

export function canSubstituteProduct(
  donor: SubstitutionPackageComparable,
  target: SubstitutionPackageComparable,
  interchangeableConfig?: InterchangeableConfig,
): boolean {
  if (substitutionPackageKey(donor) !== substitutionPackageKey(target)) {
    return false;
  }
  const donorPool = buildInterchangeablePoolKey(donor, interchangeableConfig);
  if (
    donorPool &&
    donorPool === buildInterchangeablePoolKey(target, interchangeableConfig)
  ) {
    return (
      normalizeInterchangeableProductKey(donor.product) !==
      normalizeInterchangeableProductKey(target.product)
    );
  }
  const donorGas = parseSubstitutableGas(donor.product, donor.packageType);
  const targetGas = parseSubstitutableGas(target.product, target.packageType);
  if (!donorGas || !targetGas) return false;
  if (donorGas.family !== targetGas.family) return false;
  return donorGas.grade > targetGas.grade;
}
