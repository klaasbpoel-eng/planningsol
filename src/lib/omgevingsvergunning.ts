import { mapProductionLocation, type ProductionLocationKey } from "./productionMetrics";

export type PermitComplianceStatus = "ok" | "warning" | "critical" | "exceeded";

export interface VoorraadGemeenteRow {
  id?: string;
  SyncID?: string | null;
  Locatie?: string | null;
  Handelsnaam?: string | null;
  UN_Nummer?: string | null;
  ADR_Klasse?: string | null;
  Aantal?: number | string | null;
  Liters?: number | string | null;
  Totaal_Kg?: number | string | null;
  Vergunde_Max_Kg?: number | string | null;
  created_at?: string | null;
}

export interface VoorraadGemeenteCilinderRow {
  id?: string;
  SyncID?: string | null;
  Locatie?: string | null;
  Handelsnaam?: string | null;
  CdContentType?: string | null;
  Capacity?: number | string | null;
  Aantal?: number | string | null;
  Liters?: number | string | null;
  Kg?: number | string | null;
  created_at?: string | null;
}

export interface VoorraadGemeenteMedischRow extends VoorraadGemeenteCilinderRow {
  CdUseDestination?: string | null;
}

export interface CylinderMatrixRow {
  key: string;
  handelsnaam: string;
  cdContentType: string;
  capacityLiters: number;
  totalCount: number;
  medicalCount: number;
  industrialCount: number;
  totalLiters: number;
  medicalLiters: number;
  industrialLiters: number;
  totalKg: number;
  medicalKg: number;
  industrialKg: number;
  shareOfSubstanceKgPct: number;
}

export interface PermitSubstanceRow {
  handelsnaam: string;
  unNummer: string;
  adrKlasse: string;
  adrIconSrc: string;
  liters: number;
  actueelKg: number;
  defaultVergundMaxKg: number;
  vergundMaxKg: number;
  hasCustomOverride: boolean;
  remainingKg: number;
  utilizationPct: number;
  status: PermitComplianceStatus;
  totalCylinders: number;
  medicalCylinders: number;
  industrialCylinders: number;
  medicalKg: number;
  industrialKg: number;
  cylinderBreakdown: CylinderMatrixRow[];
}

export interface AdrClassSummary {
  adrKlasse: string;
  adrIconSrc: string;
  substanceCount: number;
  totalCylinders: number;
  actueelKg: number;
  vergundMaxKg: number;
  utilizationPct: number;
}

export interface PermitComplianceModel {
  overallStatus: PermitComplianceStatus;
  substances: PermitSubstanceRow[];
  allCylinderRows: CylinderMatrixRow[];
  adrSummaries: AdrClassSummary[];
  detectedLocationLabels: string[];
  latestSyncedAt: string | null;
  totals: {
    substanceCount: number;
    compliantSubstanceCount: number;
    warningCount: number;
    criticalCount: number;
    exceededCount: number;
    actueelKg: number;
    vergundMaxKg: number;
    remainingKg: number;
    utilizationPct: number;
    liters: number;
    totalCylinders: number;
    medicalCylinders: number;
    industrialCylinders: number;
    medicalKg: number;
    industrialKg: number;
    medicalCylinderSharePct: number;
    medicalKgSharePct: number;
  };
}

export interface SubstanceClassification {
  handelsnaam: string;
  unNummer: string;
  adrKlasse: string;
  defaultVergundMaxKg: number;
}

/** Reference permit substances from the SQL sync definition so admins can inspect baseline limits even when stock is 0 */
export const REFERENCE_PERMIT_SUBSTANCES: SubstanceClassification[] = [
  { handelsnaam: "Zuurstof", unNummer: "UN 1072", adrKlasse: "2.2 (Oxiderend)", defaultVergundMaxKg: 6500 },
  { handelsnaam: "Argon", unNummer: "UN 1006", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 6000 },
  { handelsnaam: "Stikstof", unNummer: "UN 1066", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 4000 },
  { handelsnaam: "Kooldioxide", unNummer: "UN 1013", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 9000 },
  { handelsnaam: "Acetyleen", unNummer: "UN 1001", adrKlasse: "2.1 (Brandbaar)", defaultVergundMaxKg: 2000 },
  { handelsnaam: "Helium", unNummer: "UN 1046", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 350 },
];

function toNum(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const normalized = value.trim().replace(",", ".");
    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Map ADR_Klasse string to the existing official ADR diamond SVG in /public/adr */
export function getAdrIconSrc(adrKlasse: string | null | undefined): string {
  const normalized = String(adrKlasse || "").trim();
  if (normalized.startsWith("2.1")) return "/adr/ADR_2.1.svg";
  if (normalized.startsWith("2.3")) return "/adr/ADR_2.3.svg";
  if (normalized.startsWith("5.1")) return "/adr/ADR_5.1.svg";
  return "/adr/ADR_2.2.svg";
}

/** Mirrors the ERP T-SQL CASE expression so Table 2 & Table 3 rows always map to the exact same Handelsnaam */
export function classifyCdContentType(rawCode: string | null | undefined): SubstanceClassification {
  const raw = String(rawCode || "").trim();
  const upper = raw.toUpperCase();
  const lower = raw.toLowerCase();

  if (lower.includes("zuurstof") || upper === "O2") {
    return { handelsnaam: "Zuurstof", unNummer: "UN 1072", adrKlasse: "2.2 (Oxiderend)", defaultVergundMaxKg: 6500 };
  }
  if (lower.includes("argon") || upper === "AR") {
    return { handelsnaam: "Argon", unNummer: "UN 1006", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 6000 };
  }
  if (lower.includes("stikstof") || upper === "N2") {
    return { handelsnaam: "Stikstof", unNummer: "UN 1066", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 4000 };
  }
  if (lower.includes("kooldioxide") || upper === "CO2") {
    return { handelsnaam: "Kooldioxide", unNummer: "UN 1013", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 9000 };
  }
  if (lower.includes("alisol")) {
    return { handelsnaam: "Alisol", unNummer: "UN 1956", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 10000 };
  }
  if (lower.includes("lucht") || upper === "AIR") {
    return { handelsnaam: "Synthetische Lucht", unNummer: "UN 1956", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 10000 };
  }
  if (lower.includes("acetyleen") || upper === "AD") {
    return { handelsnaam: "Acetyleen", unNummer: "UN 1001", adrKlasse: "2.1 (Brandbaar)", defaultVergundMaxKg: 2000 };
  }
  if (lower.includes("lachgas") || lower.includes("n2o")) {
    return { handelsnaam: "Lachgas", unNummer: "UN 1070", adrKlasse: "2.2 (Oxiderend)", defaultVergundMaxKg: 10000 };
  }
  if (lower.includes("helium") || upper === "HE") {
    return { handelsnaam: "Helium", unNummer: "UN 1046", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 350 };
  }
  if (lower.includes("waterstof") || upper === "H2") {
    return { handelsnaam: "Waterstof", unNummer: "UN 1049", adrKlasse: "2.1 (Brandbaar)", defaultVergundMaxKg: 10000 };
  }
  if (lower.includes("menggas")) {
    return { handelsnaam: "Menggas", unNummer: "UN 1956", adrKlasse: "2.2 (Inert)", defaultVergundMaxKg: 10000 };
  }
  return {
    handelsnaam: raw || "Overig gas",
    unNummer: "UN 1956",
    adrKlasse: "2.2 (Inert)",
    defaultVergundMaxKg: 10000,
  };
}

export function classifyPermitStatus(utilizationPct: number): PermitComplianceStatus {
  if (utilizationPct > 100) return "exceeded";
  if (utilizationPct >= 95) return "critical";
  if (utilizationPct >= 80) return "warning";
  return "ok";
}

export function getPermitStatusLabel(status: PermitComplianceStatus): string {
  switch (status) {
    case "exceeded":
      return "Overschrijding";
    case "critical":
      return "Kritiek (≥95%)";
    case "warning":
      return "Aandacht (≥80%)";
    default:
      return "Conform";
  }
}

const STATUS_SEVERITY: Record<PermitComplianceStatus, number> = {
  ok: 0,
  warning: 1,
  critical: 2,
  exceeded: 3,
};

function matchesSelectedLocation(
  rawLocatie: string | null | undefined,
  locationFilter: "all" | ProductionLocationKey
): boolean {
  if (locationFilter === "all") return true;
  if (!rawLocatie) return true; // Legacy rows synced before Locatie column existed remain visible
  const mapped = mapProductionLocation(rawLocatie);
  if (mapped === "unknown") return true; // e.g. "Locatie 140" fallback
  return mapped === locationFilter;
}

export interface BuildPermitModelOptions {
  hoofdRows: VoorraadGemeenteRow[];
  cilinderRows: VoorraadGemeenteCilinderRow[];
  medischRows: VoorraadGemeenteMedischRow[];
  locationFilter?: "all" | ProductionLocationKey;
  limitOverrides?: Record<string, number>;
  includeZeroBaseline?: boolean;
}

export function buildPermitComplianceModel({
  hoofdRows,
  cilinderRows,
  medischRows,
  locationFilter = "all",
  limitOverrides = {},
  includeZeroBaseline = false,
}: BuildPermitModelOptions): PermitComplianceModel {
  const filteredHoofd = hoofdRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));
  const filteredCilinders = cilinderRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));
  const filteredMedisch = medischRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));

  // Collect distinct ERP location labels & latest sync timestamp
  const locationLabelsSet = new Set<string>();
  let latestSyncedAt: string | null = null;
  const trackMeta = (row: { Locatie?: string | null; created_at?: string | null }) => {
    if (row.Locatie && row.Locatie.trim()) {
      locationLabelsSet.add(row.Locatie.trim());
    }
    if (row.created_at && (!latestSyncedAt || row.created_at > latestSyncedAt)) {
      latestSyncedAt = row.created_at;
    }
  };
  filteredHoofd.forEach(trackMeta);
  filteredCilinders.forEach(trackMeta);
  filteredMedisch.forEach(trackMeta);

  // 1. Index medical cylinders by (handelsnaam, cdContentType, capacity)
  const medischByKey = new Map<
    string,
    { count: number; liters: number; kg: number }
  >();
  for (const row of filteredMedisch) {
    const code = String(row.CdContentType || "Onbekend").trim();
    const classified = classifyCdContentType(code);
    const handelsnaam = String(row.Handelsnaam || classified.handelsnaam).trim();
    const cap = toNum(row.Capacity);
    const key = `${handelsnaam.toLowerCase()}__${code.toLowerCase()}__${cap}`;
    const existing = medischByKey.get(key) || { count: 0, liters: 0, kg: 0 };
    existing.count += toNum(row.Aantal);
    existing.liters += toNum(row.Liters);
    existing.kg += toNum(row.Kg);
    medischByKey.set(key, existing);
  }

  // 2. Build combined cylinder matrix (Table 2 + Table 3)
  const cylinderMatrixMap = new Map<string, Omit<CylinderMatrixRow, "shareOfSubstanceKgPct">>();
  const consumedMedischKeys = new Set<string>();

  for (const row of filteredCilinders) {
    const code = String(row.CdContentType || "Onbekend").trim();
    const classified = classifyCdContentType(code);
    const handelsnaam = String(row.Handelsnaam || classified.handelsnaam).trim();
    const cap = toNum(row.Capacity);
    const key = `${handelsnaam.toLowerCase()}__${code.toLowerCase()}__${cap}`;

    const existing = cylinderMatrixMap.get(key) || {
      key,
      handelsnaam,
      cdContentType: code,
      capacityLiters: cap,
      totalCount: 0,
      medicalCount: 0,
      industrialCount: 0,
      totalLiters: 0,
      medicalLiters: 0,
      industrialLiters: 0,
      totalKg: 0,
      medicalKg: 0,
      industrialKg: 0,
    };

    existing.totalCount += toNum(row.Aantal);
    existing.totalLiters += toNum(row.Liters);
    existing.totalKg += toNum(row.Kg);
    cylinderMatrixMap.set(key, existing);
  }

  // Merge medical figures into each matrix entry
  for (const [key, entry] of cylinderMatrixMap.entries()) {
    const med = medischByKey.get(key);
    if (med) {
      consumedMedischKeys.add(key);
      entry.medicalCount = Math.min(entry.totalCount, med.count);
      entry.medicalLiters = Math.min(entry.totalLiters, med.liters);
      entry.medicalKg = Math.min(entry.totalKg, med.kg);
    }
    entry.industrialCount = Math.max(0, entry.totalCount - entry.medicalCount);
    entry.industrialLiters = Math.max(0, entry.totalLiters - entry.medicalLiters);
    entry.industrialKg = Math.max(0, entry.totalKg - entry.medicalKg);
  }

  // Defensive fallback: if a row exists only in Medisch and not in Cilinders
  for (const row of filteredMedisch) {
    const code = String(row.CdContentType || "Onbekend").trim();
    const classified = classifyCdContentType(code);
    const handelsnaam = String(row.Handelsnaam || classified.handelsnaam).trim();
    const cap = toNum(row.Capacity);
    const key = `${handelsnaam.toLowerCase()}__${code.toLowerCase()}__${cap}`;
    if (consumedMedischKeys.has(key) || cylinderMatrixMap.has(key)) continue;

    const count = toNum(row.Aantal);
    const liters = toNum(row.Liters);
    const kg = toNum(row.Kg);
    cylinderMatrixMap.set(key, {
      key,
      handelsnaam,
      cdContentType: code,
      capacityLiters: cap,
      totalCount: count,
      medicalCount: count,
      industrialCount: 0,
      totalLiters: liters,
      medicalLiters: liters,
      industrialLiters: 0,
      totalKg: kg,
      medicalKg: kg,
      industrialKg: 0,
    });
  }

  // Group cylinder matrix rows by normalized Handelsnaam
  const cylindersBySubstance = new Map<string, Omit<CylinderMatrixRow, "shareOfSubstanceKgPct">[]>();
  for (const entry of cylinderMatrixMap.values()) {
    const norm = entry.handelsnaam.toLowerCase();
    const list = cylindersBySubstance.get(norm) || [];
    list.push(entry);
    cylindersBySubstance.set(norm, list);
  }

  // 3. Aggregate Table 1 (Voorraad_Gemeente) per Handelsnaam without ever double-counting Vergunde_Max_Kg
  interface SubstanceAccumulator {
    handelsnaam: string;
    unNummer: string;
    adrKlasse: string;
    liters: number;
    actueelKg: number;
    defaultVergundMaxKg: number;
    explicitCount: number;
    fromHoofdTable: boolean;
  }

  const substanceMap = new Map<string, SubstanceAccumulator>();

  for (const row of filteredHoofd) {
    const rawName = String(row.Handelsnaam || "").trim();
    const classified = classifyCdContentType(rawName);
    const handelsnaam = rawName || classified.handelsnaam;
    const norm = handelsnaam.toLowerCase();

    const existing = substanceMap.get(norm);
    const rowLiters = toNum(row.Liters);
    const rowKg = toNum(row.Totaal_Kg);
    const rowMaxKg = toNum(row.Vergunde_Max_Kg) || classified.defaultVergundMaxKg;
    const rowAantal = toNum(row.Aantal);

    if (existing) {
      existing.liters += rowLiters;
      existing.actueelKg += rowKg;
      existing.explicitCount += rowAantal;
      // CRITICAL: take Math.max instead of summing so duplicate CdContentType -> Handelsnaam rows never double permit limits
      existing.defaultVergundMaxKg = Math.max(existing.defaultVergundMaxKg, rowMaxKg);
    } else {
      substanceMap.set(norm, {
        handelsnaam,
        unNummer: String(row.UN_Nummer || classified.unNummer).trim(),
        adrKlasse: String(row.ADR_Klasse || classified.adrKlasse).trim(),
        liters: rowLiters,
        actueelKg: rowKg,
        defaultVergundMaxKg: rowMaxKg,
        explicitCount: rowAantal,
        fromHoofdTable: true,
      });
    }
  }

  // Ensure any substance present in cylinder breakdown is also represented
  for (const [norm, cylList] of cylindersBySubstance.entries()) {
    if (substanceMap.has(norm)) continue;
    const sampleName = cylList[0].handelsnaam;
    const classified = classifyCdContentType(sampleName);
    substanceMap.set(norm, {
      handelsnaam: sampleName,
      unNummer: classified.unNummer,
      adrKlasse: classified.adrKlasse,
      liters: cylList.reduce((s, c) => s + c.totalLiters, 0),
      actueelKg: cylList.reduce((s, c) => s + c.totalKg, 0),
      defaultVergundMaxKg: classified.defaultVergundMaxKg,
      explicitCount: cylList.reduce((s, c) => s + c.totalCount, 0),
      fromHoofdTable: false,
    });
  }

  // Optional zero-stock reference baseline (when tables are still empty before first sync)
  if (includeZeroBaseline) {
    for (const ref of REFERENCE_PERMIT_SUBSTANCES) {
      const norm = ref.handelsnaam.toLowerCase();
      if (substanceMap.has(norm)) continue;
      substanceMap.set(norm, {
        handelsnaam: ref.handelsnaam,
        unNummer: ref.unNummer,
        adrKlasse: ref.adrKlasse,
        liters: 0,
        actueelKg: 0,
        defaultVergundMaxKg: ref.defaultVergundMaxKg,
        explicitCount: 0,
        fromHoofdTable: false,
      });
    }
  }

  // 4. Finalize PermitSubstanceRow list
  const substances: PermitSubstanceRow[] = [];
  const allCylinderRows: CylinderMatrixRow[] = [];

  for (const [norm, acc] of substanceMap.entries()) {
    const rawCyls = cylindersBySubstance.get(norm) || [];
    rawCyls.sort((a, b) => {
      if (b.totalKg !== a.totalKg) return b.totalKg - a.totalKg;
      if (a.cdContentType !== b.cdContentType) return a.cdContentType.localeCompare(b.cdContentType);
      return b.capacityLiters - a.capacityLiters;
    });

    const cylTotalCount = rawCyls.reduce((s, c) => s + c.totalCount, 0);
    const medicalCylinders = rawCyls.reduce((s, c) => s + c.medicalCount, 0);
    const totalCylinders = cylTotalCount > 0 ? cylTotalCount : acc.explicitCount;
    const industrialCylinders = Math.max(0, totalCylinders - medicalCylinders);

    const medicalKg = rawCyls.reduce((s, c) => s + c.medicalKg, 0);
    const actueelKg = acc.actueelKg;
    const industrialKg = Math.max(0, actueelKg - medicalKg);

    const overrideVal = limitOverrides[acc.handelsnaam];
    const hasCustomOverride = typeof overrideVal === "number" && Number.isFinite(overrideVal) && overrideVal > 0;
    const vergundMaxKg = hasCustomOverride ? overrideVal : acc.defaultVergundMaxKg;

    const utilizationPct = vergundMaxKg > 0 ? (actueelKg / vergundMaxKg) * 100 : 0;
    const remainingKg = vergundMaxKg - actueelKg;
    const status = classifyPermitStatus(utilizationPct);

    const cylinderBreakdown: CylinderMatrixRow[] = rawCyls.map((c) => {
      const enriched: CylinderMatrixRow = {
        ...c,
        shareOfSubstanceKgPct: actueelKg > 0 ? (c.totalKg / actueelKg) * 100 : 0,
      };
      allCylinderRows.push(enriched);
      return enriched;
    });

    substances.push({
      handelsnaam: acc.handelsnaam,
      unNummer: acc.unNummer,
      adrKlasse: acc.adrKlasse,
      adrIconSrc: getAdrIconSrc(acc.adrKlasse),
      liters: acc.liters,
      actueelKg,
      defaultVergundMaxKg: acc.defaultVergundMaxKg,
      vergundMaxKg,
      hasCustomOverride,
      remainingKg,
      utilizationPct,
      status,
      totalCylinders,
      medicalCylinders,
      industrialCylinders,
      medicalKg,
      industrialKg,
      cylinderBreakdown,
    });
  }

  // Default sort: highest utilization percentage first so bottlenecks are always on top
  substances.sort((a, b) => {
    if (b.utilizationPct !== a.utilizationPct) return b.utilizationPct - a.utilizationPct;
    return a.handelsnaam.localeCompare(b.handelsnaam);
  });

  allCylinderRows.sort((a, b) => {
    if (b.totalKg !== a.totalKg) return b.totalKg - a.totalKg;
    return a.handelsnaam.localeCompare(b.handelsnaam);
  });

  // 5. ADR Class summaries
  const adrMap = new Map<string, AdrClassSummary>();
  for (const s of substances) {
    const existing = adrMap.get(s.adrKlasse) || {
      adrKlasse: s.adrKlasse,
      adrIconSrc: s.adrIconSrc,
      substanceCount: 0,
      totalCylinders: 0,
      actueelKg: 0,
      vergundMaxKg: 0,
      utilizationPct: 0,
    };
    existing.substanceCount += 1;
    existing.totalCylinders += s.totalCylinders;
    existing.actueelKg += s.actueelKg;
    existing.vergundMaxKg += s.vergundMaxKg;
    adrMap.set(s.adrKlasse, existing);
  }
  const adrSummaries = Array.from(adrMap.values())
    .map((a) => ({
      ...a,
      utilizationPct: a.vergundMaxKg > 0 ? (a.actueelKg / a.vergundMaxKg) * 100 : 0,
    }))
    .sort((a, b) => a.adrKlasse.localeCompare(b.adrKlasse));

  // 6. Overall Totals
  let overallStatus: PermitComplianceStatus = "ok";
  let compliantSubstanceCount = 0;
  let warningCount = 0;
  let criticalCount = 0;
  let exceededCount = 0;

  for (const s of substances) {
    if (STATUS_SEVERITY[s.status] > STATUS_SEVERITY[overallStatus]) {
      overallStatus = s.status;
    }
    if (s.status === "exceeded") exceededCount++;
    else {
      compliantSubstanceCount++;
      if (s.status === "critical") criticalCount++;
      else if (s.status === "warning") warningCount++;
    }
  }

  const totalActueelKg = substances.reduce((s, r) => s + r.actueelKg, 0);
  const totalVergundMaxKg = substances.reduce((s, r) => s + r.vergundMaxKg, 0);
  const totalLiters = substances.reduce((s, r) => s + r.liters, 0);
  const totalCylinders = substances.reduce((s, r) => s + r.totalCylinders, 0);
  const medicalCylinders = substances.reduce((s, r) => s + r.medicalCylinders, 0);
  const industrialCylinders = Math.max(0, totalCylinders - medicalCylinders);
  const medicalKg = substances.reduce((s, r) => s + r.medicalKg, 0);
  const industrialKg = Math.max(0, totalActueelKg - medicalKg);

  return {
    overallStatus,
    substances,
    allCylinderRows,
    adrSummaries,
    detectedLocationLabels: Array.from(locationLabelsSet),
    latestSyncedAt,
    totals: {
      substanceCount: substances.length,
      compliantSubstanceCount,
      warningCount,
      criticalCount,
      exceededCount,
      actueelKg: totalActueelKg,
      vergundMaxKg: totalVergundMaxKg,
      remainingKg: totalVergundMaxKg - totalActueelKg,
      utilizationPct: totalVergundMaxKg > 0 ? (totalActueelKg / totalVergundMaxKg) * 100 : 0,
      liters: totalLiters,
      totalCylinders,
      medicalCylinders,
      industrialCylinders,
      medicalKg,
      industrialKg,
      medicalCylinderSharePct: totalCylinders > 0 ? (medicalCylinders / totalCylinders) * 100 : 0,
      medicalKgSharePct: totalActueelKg > 0 ? (medicalKg / totalActueelKg) * 100 : 0,
    },
  };
}
