import { mapProductionLocation, type ProductionLocationKey } from "./productionMetrics";

export type PermitComplianceStatus = "ok" | "warning" | "critical" | "exceeded" | "exempt";
export type OxygenAssessmentMode = "cylinders_only" | "including_bulk";

/** Official permit metadata from Besluit Gemeente Emmen d.d. 28 maart 2014 (verzonden 31 maart 2014) */
export const EMMEN_PERMIT_METADATA = {
  authority: "Gemeente Emmen",
  caseNumber: "97809",
  decisionDate: "28 maart 2014",
  sentDate: "31 maart 2014",
  revisionBaseDate: "2 juni 2006",
  address: "James Cookstraat 3, Emmen",
  cadastral: "Gemeente Emmen, sectie F 14047",
  attachments: [
    "14.016950 Aanvraagformulier",
    "14.016948 Plattegrondtekening",
    "14.039828 Hoeveelheid opslag gassen",
  ],
  oxygenBulkTankKg: 6000,
  oxygenBulkTruckKg: 25000,
  oxygenBulkTotalKg: 31000,
  oxygenTotalPermittedKg: 37350,
  oxygenCylinderPermittedKg: 6350, // 37.350 - 31.000
  oxidizingTotalPermittedKg: 38350,
  oxidizingOtherPermittedKg: 1000, // 38.350 - 37.350 (bijv. Lachgas N2O)
  beviMaxPackagedPerFacilityKg: 10000, // max. 10 ton verpakte gevaarlijke stoffen per opslagvoorziening
} as const;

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

export type PermitCategoryKey =
  | "acetyleen"
  | "waterstof"
  | "brandbaar_overig"
  | "zuurstof"
  | "oxiderend_overig"
  | "inert_vrijgesteld";

export interface PermitSubstanceRow {
  handelsnaam: string;
  displayName: string;
  erpCodes: string[];
  unNummer: string;
  adrKlasse: string;
  adrIconSrc: string;
  wmsLabel: string;
  permitCategoryKey: PermitCategoryKey;
  brzoReference: string | null;
  brzoThresholdKg: number | null;
  isRegulatedHazardous: boolean;
  liters: number;
  cylinderActueelKg: number;
  bulkReservedKg: number;
  actueelKg: number;
  defaultVergundMaxKg: number | null;
  vergundMaxKg: number | null;
  hasCustomOverride: boolean;
  remainingKg: number | null;
  utilizationPct: number | null;
  status: PermitComplianceStatus;
  totalCylinders: number;
  medicalCylinders: number;
  industrialCylinders: number;
  medicalKg: number;
  industrialKg: number;
  permitNote: string | null;
  cylinderBreakdown: CylinderMatrixRow[];
}

/** Official category row matching pages 2 & 3 of Omgevingsvergunning Gemeente Emmen (28-03-2014) */
export interface OfficialPermitCategoryRow {
  id: string;
  title: string;
  brzoCode: string;
  wmsClassification: string;
  adrLabel: string;
  adrIconSrc: string;
  cylinderKg: number;
  bulkKg: number;
  actueelKg: number;
  vergundMaxKg: number;
  brzoThresholdKg: number;
  remainingKg: number;
  utilizationPct: number;
  brzoRatioPct: number;
  status: Exclude<PermitComplianceStatus, "exempt">;
  matchedSubstances: string[];
  footnote?: string;
}

export interface AdrClassSummary {
  adrKlasse: string;
  adrIconSrc: string;
  substanceCount: number;
  totalCylinders: number;
  actueelKg: number;
  vergundMaxKg: number | null;
  utilizationPct: number | null;
}

export interface PermitComplianceModel {
  overallStatus: Exclude<PermitComplianceStatus, "exempt">;
  oxygenMode: OxygenAssessmentMode;
  permitCategories: OfficialPermitCategoryRow[];
  substances: PermitSubstanceRow[];
  regulatedSubstances: PermitSubstanceRow[];
  inertSubstances: PermitSubstanceRow[];
  allCylinderRows: CylinderMatrixRow[];
  adrSummaries: AdrClassSummary[];
  detectedLocationLabels: string[];
  latestSyncedAt: string | null;
  totals: {
    substanceCount: number;
    regulatedSubstanceCount: number;
    compliantRegulatedCount: number;
    inertSubstanceCount: number;
    compliantCategoryCount: number;
    totalCategoryCount: number;
    warningCount: number;
    criticalCount: number;
    exceededCount: number;
    regulatedCylinderKg: number;
    regulatedActueelKg: number;
    regulatedVergundMaxKg: number;
    regulatedRemainingKg: number;
    regulatedUtilizationPct: number;
    beviPackagedHazardousKg: number;
    beviLimitKg: number;
    beviUtilizationPct: number;
    inertActueelKg: number;
    totalAllStockKg: number;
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
  displayName: string;
  unNummer: string;
  adrKlasse: string;
  wmsLabel: string;
  permitCategoryKey: PermitCategoryKey;
  brzoReference: string | null;
  brzoThresholdKg: number | null;
  isRegulatedHazardous: boolean;
  /** Netto vergund maximum voor cilinderopslag (null = geen limiet in omgevingsvergunning / vrijgesteld inert gas) */
  defaultVergundMaxKg: number | null;
  permitNote: string | null;
}

/** Reference substances from Omgevingsvergunning Gemeente Emmen (zaaknummer 97809, 28-03-2014) */
export const REFERENCE_PERMIT_SUBSTANCES: SubstanceClassification[] = [
  {
    handelsnaam: "Acetyleen",
    displayName: "Acetyleen",
    unNummer: "UN 1001",
    adrKlasse: "2.1 (Brandbaar)",
    wmsLabel: "F+ (zeer licht ontvlambaar)",
    permitCategoryKey: "acetyleen",
    brzoReference: "BRZO deel 1, cat. 1",
    brzoThresholdKg: 5000,
    isRegulatedHazardous: true,
    defaultVergundMaxKg: 2000,
    permitNote: "Vergund max. 2.000 kg (BRZO-drempel 5.000 kg)",
  },
  {
    handelsnaam: "Waterstof",
    displayName: "Waterstof",
    unNummer: "UN 1049",
    adrKlasse: "2.1 (Brandbaar)",
    wmsLabel: "F+ (zeer licht ontvlambaar)",
    permitCategoryKey: "waterstof",
    brzoReference: "BRZO deel 1, cat. 24",
    brzoThresholdKg: 5000,
    isRegulatedHazardous: true,
    defaultVergundMaxKg: 175,
    permitNote: "Vergund max. 175 kg (BRZO-drempel 5.000 kg)",
  },
  {
    handelsnaam: "Zuurstof",
    displayName: "Zuurstof",
    unNummer: "UN 1072",
    adrKlasse: "2.2 & 5.1 (Oxiderend)",
    wmsLabel: "O (oxiderend)",
    permitCategoryKey: "zuurstof",
    brzoReference: "BRZO deel 1, cat. 27",
    brzoThresholdKg: 200000,
    isRegulatedHazardous: true,
    defaultVergundMaxKg: 6350,
    permitNote:
      "Totaal vergund 37.350 kg: 6.000 kg bulktank + 25.000 kg bulkauto (31.000 kg bulk) + 6.350 kg cilinders",
  },
  {
    handelsnaam: "Lachgas",
    displayName: "Lachgas (Distikstofmonoxide)",
    unNummer: "UN 1070",
    adrKlasse: "2.2 & 5.1 (Oxiderend)",
    wmsLabel: "O (oxiderend)",
    permitCategoryKey: "oxiderend_overig",
    brzoReference: "BRZO deel 2, cat. 3",
    brzoThresholdKg: 50000,
    isRegulatedHazardous: true,
    defaultVergundMaxKg: 1000,
    permitNote:
      "Onderdeel van Oxiderend totaal (38.350 kg incl. 37.350 kg Zuurstof → 1.000 kg overige oxiderende gassen)",
  },
  {
    handelsnaam: "MXF",
    displayName: "Brandbare gassen & mengsels (MXF / Propaan)",
    unNummer: "UN 1954",
    adrKlasse: "2.1 (Brandbaar)",
    wmsLabel: "F+ ((zeer) licht ontvlambaar)",
    permitCategoryKey: "brandbaar_overig",
    brzoReference: "BRZO deel 1, cat. 25 / deel 2, cat. 8",
    brzoThresholdKg: 10000,
    isRegulatedHazardous: true,
    defaultVergundMaxKg: 4275,
    permitNote:
      "Onderdeel van Zeer licht ontvlambare (vloeibare) gassen en vloeistoffen: max. 4.275 kg",
  },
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
  if (normalized.includes("5.1")) return "/adr/ADR_5.1.svg";
  return "/adr/ADR_2.2.svg";
}

/** Classifies every ERP code / Handelsnaam according to Omgevingsvergunning Gemeente Emmen (zaaknr. 97809) */
export function classifyCdContentType(rawCode: string | null | undefined): SubstanceClassification {
  const raw = String(rawCode || "").trim();
  const upper = raw.toUpperCase();
  const lower = raw.toLowerCase();

  if (lower.includes("acetyleen") || upper === "AD") {
    return REFERENCE_PERMIT_SUBSTANCES[0];
  }
  if (lower.includes("waterstof") || upper === "H2") {
    return REFERENCE_PERMIT_SUBSTANCES[1];
  }
  if (lower.includes("zuurstof") || upper === "O2") {
    return REFERENCE_PERMIT_SUBSTANCES[2];
  }
  if (lower.includes("lachgas") || lower.includes("n2o")) {
    return REFERENCE_PERMIT_SUBSTANCES[3];
  }
  if (
    upper === "MXF" ||
    lower.includes("propaan") ||
    lower.includes("butaan") ||
    lower.includes("methaan") ||
    lower.includes("aardgas") ||
    lower.includes("lpg") ||
    upper === "PP" ||
    upper === "PROP"
  ) {
    return {
      ...REFERENCE_PERMIT_SUBSTANCES[4],
      handelsnaam: upper === "MXF" ? "MXF" : raw || "Brandbaar gas",
      displayName:
        upper === "MXF"
          ? "Brandbaar menggas (MXF)"
          : `${raw || "Brandbaar gas"} (licht ontvlambaar)`,
      unNummer: lower.includes("propaan") || upper === "PP" ? "UN 1978" : "UN 1954",
    };
  }

  // Inert / non-flammable, non-oxidizing ADR 2.2 gases (not restricted by BRZO table in permit 97809)
  if (lower.includes("argon") || upper === "AR") {
    return {
      handelsnaam: "Argon",
      displayName: "Argon",
      unNummer: "UN 1006",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inert gas (ADR 2.2) — geen maximale vergunningslimiet in besluit 97809",
    };
  }
  if (lower.includes("stikstof") || upper === "N2") {
    return {
      handelsnaam: "Stikstof",
      displayName: "Stikstof",
      unNummer: "UN 1066",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inert gas (ADR 2.2) — geen maximale vergunningslimiet in besluit 97809",
    };
  }
  if (lower.includes("kooldioxide") || upper === "CO2") {
    return {
      handelsnaam: "Kooldioxide",
      displayName: "Kooldioxide (CO₂)",
      unNummer: "UN 1013",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inert gas (ADR 2.2) — geen maximale vergunningslimiet in besluit 97809",
    };
  }
  if (lower.includes("helium") || upper === "HE") {
    return {
      handelsnaam: "Helium",
      displayName: "Helium",
      unNummer: "UN 1046",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inert edelgas (ADR 2.2) — geen maximale vergunningslimiet in besluit 97809",
    };
  }
  if (lower.includes("lucht") || upper === "AIR") {
    return {
      handelsnaam: "Synthetische Lucht",
      displayName: "Perslucht / Synthetische Lucht",
      unNummer: "UN 1002",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Niet-brandbaar gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Perslucht / medische lucht (ADR 2.2) — geen maximale vergunningslimiet in besluit 97809",
    };
  }
  if (lower.includes("alisol")) {
    return {
      handelsnaam: "Alisol",
      displayName: "Alisol (Voedingsmiddelengas)",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert menggas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inert voedingsmiddelengas (ADR 2.2) — vrijgesteld van BRZO-limiet",
    };
  }
  if (upper === "MXI") {
    return {
      handelsnaam: "MXI",
      displayName: "Inerte menggassen / Lasgas (MXI)",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert menggas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Inerte gasmengsels (ADR 2.2, o.a. Ar/CO₂) — geen vergunningslimiet in besluit 97809",
    };
  }
  if (upper === "MXH") {
    return {
      handelsnaam: "MXH",
      displayName: "Speciaalgas / Menggas (MXH)",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert menggas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Samengeperst menggas (ADR 2.2) — geen vergunningslimiet in besluit 97809",
    };
  }
  if (upper === "CB") {
    return {
      handelsnaam: "CB",
      displayName: "Carbogeen / Kalibratiemengsel (CB)",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Samengeperst menggas (ADR 2.2)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Samengeperst menggas (ADR 2.2) — geen vergunningslimiet in besluit 97809",
    };
  }
  if (upper === "NO") {
    return {
      handelsnaam: "NO",
      displayName: "Stikstofmonoxide medisch mengsel (NO in N₂)",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Medisch gasmengsel (ppm NO in N₂)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Medisch ppm-mengsel in stikstof (UN 1956, ADR 2.2)",
    };
  }
  if (upper === "SF6") {
    return {
      handelsnaam: "SF6",
      displayName: "Zwavelhexafluoride (SF₆)",
      unNummer: "UN 1080",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert gas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Niet-brandbaar gas (ADR 2.2) — geen vergunningslimiet in besluit 97809",
    };
  }
  if (upper === "GAS" || lower.includes("menggas")) {
    return {
      handelsnaam: raw || "Menggas",
      displayName: upper === "GAS" ? "Overige samengeperste gassen (GAS)" : "Menggas",
      unNummer: "UN 1956",
      adrKlasse: "2.2 (Inert)",
      wmsLabel: "Inert menggas (niet-BRZO)",
      permitCategoryKey: "inert_vrijgesteld",
      brzoReference: null,
      brzoThresholdKg: null,
      isRegulatedHazardous: false,
      defaultVergundMaxKg: null,
      permitNote: "Samengeperst gas n.e.g. (ADR 2.2) — geen vergunningslimiet in besluit 97809",
    };
  }

  return {
    handelsnaam: raw || "Overig gas",
    displayName: raw || "Overig gas",
    unNummer: "UN 1956",
    adrKlasse: "2.2 (Inert)",
    wmsLabel: "Niet-brandbaar gas (ADR 2.2)",
    permitCategoryKey: "inert_vrijgesteld",
    brzoReference: null,
    brzoThresholdKg: null,
    isRegulatedHazardous: false,
    defaultVergundMaxKg: null,
    permitNote: "Niet genoemd in BRZO-tabel besluit 97809 (ADR 2.2)",
  };
}

export function classifyPermitStatus(
  utilizationPct: number | null
): PermitComplianceStatus {
  if (utilizationPct === null) return "exempt";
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
    case "exempt":
      return "Vrijgesteld (Inert 2.2)";
    default:
      return "Conform";
  }
}

const STATUS_SEVERITY: Record<Exclude<PermitComplianceStatus, "exempt">, number> = {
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
  if (!rawLocatie) return true;
  const mapped = mapProductionLocation(rawLocatie);
  if (mapped === "unknown") return true;
  return mapped === locationFilter;
}

export interface BuildPermitModelOptions {
  hoofdRows: VoorraadGemeenteRow[];
  cilinderRows: VoorraadGemeenteCilinderRow[];
  medischRows: VoorraadGemeenteMedischRow[];
  locationFilter?: "all" | ProductionLocationKey;
  limitOverrides?: Record<string, number>;
  oxygenMode?: OxygenAssessmentMode;
  includeZeroBaseline?: boolean;
}

export function buildPermitComplianceModel({
  hoofdRows,
  cilinderRows,
  medischRows,
  locationFilter = "all",
  limitOverrides = {},
  oxygenMode = "cylinders_only",
  includeZeroBaseline = false,
}: BuildPermitModelOptions): PermitComplianceModel {
  const filteredHoofd = hoofdRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));
  const filteredCilinders = cilinderRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));
  const filteredMedisch = medischRows.filter((r) => matchesSelectedLocation(r.Locatie, locationFilter));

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

  // 1. Index medical cylinders
  const medischByKey = new Map<string, { count: number; liters: number; kg: number }>();
  for (const row of filteredMedisch) {
    const code = String(row.CdContentType || "Onbekend").trim();
    const classified = classifyCdContentType(row.Handelsnaam || code);
    const handelsnaam = classified.handelsnaam;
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
    const classified = classifyCdContentType(row.Handelsnaam || code);
    const handelsnaam = classified.handelsnaam;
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

  for (const row of filteredMedisch) {
    const code = String(row.CdContentType || "Onbekend").trim();
    const classified = classifyCdContentType(row.Handelsnaam || code);
    const handelsnaam = classified.handelsnaam;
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

  const cylindersBySubstance = new Map<string, Omit<CylinderMatrixRow, "shareOfSubstanceKgPct">[]>();
  for (const entry of cylinderMatrixMap.values()) {
    const norm = entry.handelsnaam.toLowerCase();
    const list = cylindersBySubstance.get(norm) || [];
    list.push(entry);
    cylindersBySubstance.set(norm, list);
  }

  // 3. Aggregate Table 1 (Voorraad_Gemeente) per official classification
  interface SubstanceAccumulator {
    classification: SubstanceClassification;
    liters: number;
    cylinderActueelKg: number;
    explicitCount: number;
  }

  const substanceMap = new Map<string, SubstanceAccumulator>();

  for (const row of filteredHoofd) {
    const rawName = String(row.Handelsnaam || "").trim();
    const classified = classifyCdContentType(rawName);
    const norm = classified.handelsnaam.toLowerCase();

    const existing = substanceMap.get(norm);
    const rowLiters = toNum(row.Liters);
    const rowKg = toNum(row.Totaal_Kg);
    const rowAantal = toNum(row.Aantal);

    if (existing) {
      existing.liters += rowLiters;
      existing.cylinderActueelKg += rowKg;
      existing.explicitCount += rowAantal;
    } else {
      substanceMap.set(norm, {
        classification: classified,
        liters: rowLiters,
        cylinderActueelKg: rowKg,
        explicitCount: rowAantal,
      });
    }
  }

  for (const [norm, cylList] of cylindersBySubstance.entries()) {
    if (substanceMap.has(norm)) continue;
    const classified = classifyCdContentType(cylList[0].handelsnaam);
    substanceMap.set(norm, {
      classification: classified,
      liters: cylList.reduce((s, c) => s + c.totalLiters, 0),
      cylinderActueelKg: cylList.reduce((s, c) => s + c.totalKg, 0),
      explicitCount: cylList.reduce((s, c) => s + c.totalCount, 0),
    });
  }

  if (includeZeroBaseline || filteredHoofd.length > 0 || filteredCilinders.length > 0) {
    // Always include the core 5 regulated categories from the permit when showing data or baseline
    // so an inspector immediately sees e.g. Waterstof (0 / 175 kg) even if 0 cylinders are in stock
    if (includeZeroBaseline) {
      for (const ref of REFERENCE_PERMIT_SUBSTANCES) {
        const norm = ref.handelsnaam.toLowerCase();
        if (substanceMap.has(norm)) continue;
        substanceMap.set(norm, {
          classification: ref,
          liters: 0,
          cylinderActueelKg: 0,
          explicitCount: 0,
        });
      }
    }
  }

  // 4. Finalize PermitSubstanceRow list applying official Gemeente Emmen permit limits
  const substances: PermitSubstanceRow[] = [];
  const allCylinderRows: CylinderMatrixRow[] = [];

  for (const [norm, acc] of substanceMap.entries()) {
    const cls = acc.classification;
    const rawCyls = cylindersBySubstance.get(norm) || [];
    rawCyls.sort((a, b) => {
      if (b.totalKg !== a.totalKg) return b.totalKg - a.totalKg;
      if (a.cdContentType !== b.cdContentType) return a.cdContentType.localeCompare(b.cdContentType);
      return b.capacityLiters - a.capacityLiters;
    });

    const erpCodes = Array.from(new Set(rawCyls.map((c) => c.cdContentType)));
    const cylTotalCount = rawCyls.reduce((s, c) => s + c.totalCount, 0);
    const medicalCylinders = rawCyls.reduce((s, c) => s + c.medicalCount, 0);
    const totalCylinders = cylTotalCount > 0 ? cylTotalCount : acc.explicitCount;
    const industrialCylinders = Math.max(0, totalCylinders - medicalCylinders);

    const cylinderActueelKg = acc.cylinderActueelKg;
    const isOxygen = cls.permitCategoryKey === "zuurstof";
    const bulkReservedKg =
      isOxygen && oxygenMode === "including_bulk"
        ? EMMEN_PERMIT_METADATA.oxygenBulkTotalKg
        : 0;
    const actueelKg = cylinderActueelKg + bulkReservedKg;

    const baseDefaultMaxKg = isOxygen
      ? oxygenMode === "including_bulk"
        ? EMMEN_PERMIT_METADATA.oxygenTotalPermittedKg
        : EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg
      : cls.defaultVergundMaxKg;

    const overrideVal = limitOverrides[cls.handelsnaam];
    const hasCustomOverride =
      typeof overrideVal === "number" && Number.isFinite(overrideVal) && overrideVal > 0;
    const vergundMaxKg = hasCustomOverride
      ? isOxygen && oxygenMode === "including_bulk"
        ? overrideVal + EMMEN_PERMIT_METADATA.oxygenBulkTotalKg
        : overrideVal
      : baseDefaultMaxKg;

    const medicalKg = rawCyls.reduce((s, c) => s + c.medicalKg, 0);
    const industrialKg = Math.max(0, cylinderActueelKg - medicalKg);

    const utilizationPct =
      vergundMaxKg !== null && vergundMaxKg > 0 ? (actueelKg / vergundMaxKg) * 100 : null;
    const remainingKg = vergundMaxKg !== null ? vergundMaxKg - actueelKg : null;
    const status = classifyPermitStatus(utilizationPct);

    const cylinderBreakdown: CylinderMatrixRow[] = rawCyls.map((c) => {
      const enriched: CylinderMatrixRow = {
        ...c,
        shareOfSubstanceKgPct:
          cylinderActueelKg > 0 ? (c.totalKg / cylinderActueelKg) * 100 : 0,
      };
      allCylinderRows.push(enriched);
      return enriched;
    });

    substances.push({
      handelsnaam: cls.handelsnaam,
      displayName: cls.displayName,
      erpCodes,
      unNummer: cls.unNummer,
      adrKlasse: cls.adrKlasse,
      adrIconSrc: getAdrIconSrc(cls.adrKlasse),
      wmsLabel: cls.wmsLabel,
      permitCategoryKey: cls.permitCategoryKey,
      brzoReference: cls.brzoReference,
      brzoThresholdKg: cls.brzoThresholdKg,
      isRegulatedHazardous: cls.isRegulatedHazardous || hasCustomOverride,
      liters: acc.liters,
      cylinderActueelKg,
      bulkReservedKg,
      actueelKg,
      defaultVergundMaxKg: cls.defaultVergundMaxKg,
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
      permitNote: cls.permitNote,
      cylinderBreakdown,
    });
  }

  // Sort: regulated substances by highest utilization % first, then exempt inert substances by kg desc
  substances.sort((a, b) => {
    const aReg = a.vergundMaxKg !== null ? 1 : 0;
    const bReg = b.vergundMaxKg !== null ? 1 : 0;
    if (aReg !== bReg) return bReg - aReg;
    if (a.utilizationPct !== null && b.utilizationPct !== null && b.utilizationPct !== a.utilizationPct) {
      return b.utilizationPct - a.utilizationPct;
    }
    if (b.actueelKg !== a.actueelKg) return b.actueelKg - a.actueelKg;
    return a.displayName.localeCompare(b.displayName);
  });

  allCylinderRows.sort((a, b) => {
    if (b.totalKg !== a.totalKg) return b.totalKg - a.totalKg;
    return a.handelsnaam.localeCompare(b.handelsnaam);
  });

  const regulatedSubstances = substances.filter((s) => s.vergundMaxKg !== null);
  const inertSubstances = substances.filter((s) => s.vergundMaxKg === null);

  // 5. Build the 5 Official Permit Categories from Pages 2 & 3 of Besluit 97809 (28 maart 2014)
  const sumCatCylinderKg = (key: PermitCategoryKey) =>
    substances
      .filter((s) => s.permitCategoryKey === key)
      .reduce((sum, s) => sum + s.cylinderActueelKg, 0);
  const namesForCat = (keys: PermitCategoryKey[]) =>
    substances
      .filter((s) => keys.includes(s.permitCategoryKey))
      .map((s) => s.displayName);

  const acetyleenKg = sumCatCylinderKg("acetyleen");
  const waterstofKg = sumCatCylinderKg("waterstof");
  const brandbaarOverigKg = sumCatCylinderKg("brandbaar_overig");
  const zuurstofCylKg = sumCatCylinderKg("zuurstof");
  const oxiderendOverigKg = sumCatCylinderKg("oxiderend_overig");

  const zuurstofBulkKg =
    oxygenMode === "including_bulk" ? EMMEN_PERMIT_METADATA.oxygenBulkTotalKg : 0;
  const zuurstofVergund =
    oxygenMode === "including_bulk"
      ? EMMEN_PERMIT_METADATA.oxygenTotalPermittedKg
      : EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg;
  const oxiderendTotaalVergund =
    oxygenMode === "including_bulk"
      ? EMMEN_PERMIT_METADATA.oxidizingTotalPermittedKg
      : EMMEN_PERMIT_METADATA.oxygenCylinderPermittedKg +
        EMMEN_PERMIT_METADATA.oxidizingOtherPermittedKg; // 7.350 kg cilinderplafond

  const makeCatRow = (
    id: string,
    title: string,
    brzoCode: string,
    wmsClassification: string,
    adrLabel: string,
    cylinderKg: number,
    bulkKg: number,
    vergundMaxKg: number,
    brzoThresholdKg: number,
    matchedSubstances: string[],
    footnote?: string
  ): OfficialPermitCategoryRow => {
    const actueelKg = cylinderKg + bulkKg;
    const utilizationPct = vergundMaxKg > 0 ? (actueelKg / vergundMaxKg) * 100 : 0;
    const rawStatus = classifyPermitStatus(utilizationPct);
    const status: Exclude<PermitComplianceStatus, "exempt"> =
      rawStatus === "exempt" ? "ok" : rawStatus;
    return {
      id,
      title,
      brzoCode,
      wmsClassification,
      adrLabel,
      adrIconSrc: getAdrIconSrc(adrLabel),
      cylinderKg,
      bulkKg,
      actueelKg,
      vergundMaxKg,
      brzoThresholdKg,
      remainingKg: vergundMaxKg - actueelKg,
      utilizationPct,
      brzoRatioPct: brzoThresholdKg > 0 ? (actueelKg / brzoThresholdKg) * 100 : 0,
      status,
      matchedSubstances,
      footnote,
    };
  };

  const permitCategories: OfficialPermitCategoryRow[] =
    substances.length === 0
      ? []
      : [
          makeCatRow(
            "cat-acetyleen",
            "Acetyleen",
            "Deel 1, cat. 1",
            "F+ (zeer licht ontvlambaar)",
            "2.1 (brandbaar gas)",
            acetyleenKg,
            0,
            2000,
            5000,
            namesForCat(["acetyleen"])
          ),
          makeCatRow(
            "cat-waterstof",
            "Waterstof",
            "Deel 1, cat. 24",
            "F+ (zeer licht ontvlambaar)",
            "2.1 (brandbaar gas)",
            waterstofKg,
            0,
            175,
            5000,
            namesForCat(["waterstof"])
          ),
          makeCatRow(
            "cat-brandbaar-overig",
            "Zeer licht ontvlambare (vloeibare) gassen & aardgas",
            "Deel 1, cat. 25 / Deel 2, cat. 8",
            "F+ ((zeer) licht ontvlambaar)",
            "2.1 (brandbare gassen)",
            brandbaarOverigKg,
            0,
            4275,
            10000,
            namesForCat(["brandbaar_overig"]),
            "BRZO-drempel: 50.000 kg (deel 1, 25 vloeibare gassen/aardgas) · 10.000 kg (deel 2, 8 zeer licht ontvlambaar)"
          ),
          makeCatRow(
            "cat-zuurstof",
            "Zuurstof",
            "Deel 1, cat. 27",
            "O (oxiderend)",
            "2.2 & 5.1 (oxiderend)",
            zuurstofCylKg,
            zuurstofBulkKg,
            zuurstofVergund,
            200000,
            namesForCat(["zuurstof"]),
            oxygenMode === "including_bulk"
              ? "Inclusief 6.000 kg bulktank + 25.000 kg bulkauto (31.000 kg bulk) op 37.350 kg totaal vergund"
              : "Netto cilinderplafond 6.350 kg (= 37.350 kg totaal vergund minus 31.000 kg tank + bulkauto)"
          ),
          makeCatRow(
            "cat-oxiderend-totaal",
            "Oxiderend totaal (Zuurstof + Lachgas / overig)",
            "Deel 2, cat. 3",
            "O (oxiderend)",
            "2.2 & 5.1 (oxiderend)",
            zuurstofCylKg + oxiderendOverigKg,
            zuurstofBulkKg,
            oxiderendTotaalVergund,
            50000,
            namesForCat(["zuurstof", "oxiderend_overig"]),
            oxygenMode === "including_bulk"
              ? "Totaal vergund 38.350 kg (waarvan max. 37.350 kg Zuurstof en 1.000 kg overig oxiderend)"
              : "Netto cilinderplafond 7.350 kg (6.350 kg Zuurstof + 1.000 kg Lachgas/overig oxiderend)"
          ),
        ];

  // 6. ADR Class summaries
  const adrMap = new Map<string, AdrClassSummary>();
  for (const s of substances) {
    const existing = adrMap.get(s.adrKlasse) || {
      adrKlasse: s.adrKlasse,
      adrIconSrc: s.adrIconSrc,
      substanceCount: 0,
      totalCylinders: 0,
      actueelKg: 0,
      vergundMaxKg: null,
      utilizationPct: null,
    };
    existing.substanceCount += 1;
    existing.totalCylinders += s.totalCylinders;
    existing.actueelKg += s.actueelKg;
    if (s.vergundMaxKg !== null) {
      existing.vergundMaxKg = (existing.vergundMaxKg ?? 0) + s.vergundMaxKg;
    }
    adrMap.set(s.adrKlasse, existing);
  }
  const adrSummaries = Array.from(adrMap.values())
    .map((a) => ({
      ...a,
      utilizationPct:
        a.vergundMaxKg !== null && a.vergundMaxKg > 0
          ? (a.actueelKg / a.vergundMaxKg) * 100
          : null,
    }))
    .sort((a, b) => a.adrKlasse.localeCompare(b.adrKlasse));

  // 7. Overall compliance evaluation across regulated substances & official categories
  let overallStatus: Exclude<PermitComplianceStatus, "exempt"> = "ok";
  let compliantRegulatedCount = 0;
  let warningCount = 0;
  let criticalCount = 0;
  let exceededCount = 0;

  for (const s of regulatedSubstances) {
    if (s.status === "exempt") continue;
    if (STATUS_SEVERITY[s.status] > STATUS_SEVERITY[overallStatus]) {
      overallStatus = s.status;
    }
    if (s.status === "exceeded") exceededCount++;
    else {
      compliantRegulatedCount++;
      if (s.status === "critical") criticalCount++;
      else if (s.status === "warning") warningCount++;
    }
  }

  for (const cat of permitCategories) {
    if (STATUS_SEVERITY[cat.status] > STATUS_SEVERITY[overallStatus]) {
      overallStatus = cat.status;
    }
  }

  const compliantCategoryCount = permitCategories.filter((c) => c.status !== "exceeded").length;

  const regulatedCylinderKg = regulatedSubstances.reduce((s, r) => s + r.cylinderActueelKg, 0);
  const regulatedActueelKg = regulatedSubstances.reduce((s, r) => s + r.actueelKg, 0);
  const regulatedVergundMaxKg = regulatedSubstances.reduce(
    (s, r) => s + (r.vergundMaxKg ?? 0),
    0
  );
  const inertActueelKg = inertSubstances.reduce((s, r) => s + r.actueelKg, 0);
  const totalAllStockKg = regulatedActueelKg + inertActueelKg;

  // BEVI / PGS 15 limit (page 3 of permit: max 10.000 kg packaged hazardous substances per storage facility)
  const beviPackagedHazardousKg =
    acetyleenKg + waterstofKg + brandbaarOverigKg + zuurstofCylKg + oxiderendOverigKg;
  const beviLimitKg = EMMEN_PERMIT_METADATA.beviMaxPackagedPerFacilityKg;

  const totalLiters = substances.reduce((s, r) => s + r.liters, 0);
  const totalCylinders = substances.reduce((s, r) => s + r.totalCylinders, 0);
  const medicalCylinders = substances.reduce((s, r) => s + r.medicalCylinders, 0);
  const industrialCylinders = Math.max(0, totalCylinders - medicalCylinders);
  const medicalKg = substances.reduce((s, r) => s + r.medicalKg, 0);
  const totalCylinderStockKg = substances.reduce((s, r) => s + r.cylinderActueelKg, 0);
  const industrialKg = Math.max(0, totalCylinderStockKg - medicalKg);

  return {
    overallStatus,
    oxygenMode,
    permitCategories,
    substances,
    regulatedSubstances,
    inertSubstances,
    allCylinderRows,
    adrSummaries,
    detectedLocationLabels: Array.from(locationLabelsSet),
    latestSyncedAt,
    totals: {
      substanceCount: substances.length,
      regulatedSubstanceCount: regulatedSubstances.length,
      compliantRegulatedCount,
      inertSubstanceCount: inertSubstances.length,
      compliantCategoryCount,
      totalCategoryCount: permitCategories.length,
      warningCount,
      criticalCount,
      exceededCount,
      regulatedCylinderKg,
      regulatedActueelKg,
      regulatedVergundMaxKg,
      regulatedRemainingKg: regulatedVergundMaxKg - regulatedActueelKg,
      regulatedUtilizationPct:
        regulatedVergundMaxKg > 0 ? (regulatedActueelKg / regulatedVergundMaxKg) * 100 : 0,
      beviPackagedHazardousKg,
      beviLimitKg,
      beviUtilizationPct: (beviPackagedHazardousKg / beviLimitKg) * 100,
      inertActueelKg,
      totalAllStockKg,
      liters: totalLiters,
      totalCylinders,
      medicalCylinders,
      industrialCylinders,
      medicalKg,
      industrialKg,
      medicalCylinderSharePct: totalCylinders > 0 ? (medicalCylinders / totalCylinders) * 100 : 0,
      medicalKgSharePct: totalCylinderStockKg > 0 ? (medicalKg / totalCylinderStockKg) * 100 : 0,
    },
  };
}
