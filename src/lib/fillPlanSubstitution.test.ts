import { describe, expect, it } from "vitest";
import { computeFillPlan, type FillPlanProductInput } from "./fillPlanning";
import {
  DEFAULT_INTERCHANGEABLE_CONFIG,
  DEFAULT_STIKSTOF_BUNDLE_GROUP,
  type InterchangeableConfig,
} from "./fillPlanInterchangeable";
import { canSubstituteProduct, parseSubstitutableGas } from "./fillPlanSubstitution";

const ENABLED_STIKSTOF_CONFIG: InterchangeableConfig = {
  initialized: true,
  groups: [{ ...DEFAULT_STIKSTOF_BUNDLE_GROUP, enabled: true }],
};

const today = new Date("2026-12-14T12:00:00");

function makeBundleInput(overrides: Partial<FillPlanProductInput> = {}): FillPlanProductInput {
  return {
    key: "k",
    product: "Stikstof 4.8 in Bundles",
    packageType: "Bundles",
    location: "Emmen",
    capacityPerUnit: 50,
    displayCapacityLiters: 800,
    isBundle: true,
    packSize: 16,
    startStock: 0,
    weekdayTotals12w: [0, 0, 0, 0, 0],
    customerSchedules: [],
    ...overrides,
  };
}

describe("parseSubstitutableGas & compatibiliteit", () => {
  it("herkent technische zuiverheidsgraden en wijst mengsels of medicinaal af", () => {
    expect(parseSubstitutableGas("Stikstof 4.8 in Bundles")).toEqual({ family: "stikstof", grade: 4.8 });
    expect(parseSubstitutableGas("Stikstof 5.0 in Bundles")).toEqual({ family: "stikstof", grade: 5.0 });
    expect(parseSubstitutableGas("Argon in Cylinders 300bar")).toEqual({ family: "argon", grade: 0 });
    expect(parseSubstitutableGas("Zuurstof Medicinaal Gasv. SOL in Cylinders")).toBeNull();
    expect(parseSubstitutableGas("10% O2 in Helium 5.0 in Cylinders")).toBeNull();
    expect(parseSubstitutableGas("Waterstofsulfide in Cylinders")).toBeNull();
  });

  it("staat uitwisseling uitsluitend toe voor expliciet ingestelde koppels op dezelfde vestiging en verpakking", () => {
    const n2_50 = makeBundleInput({ product: "Stikstof 5.0 in Bundles" });
    const n2_48 = makeBundleInput({ product: "Stikstof 4.8 in Bundles" });
    // Standaard (zonder expliciet ingeschakelde koppels) worden zuiverheden NIET uitgewisseld
    expect(canSubstituteProduct(n2_50, n2_48)).toBe(false);
    expect(canSubstituteProduct(n2_48, n2_50)).toBe(false);
    expect(canSubstituteProduct(n2_50, n2_48, DEFAULT_INTERCHANGEABLE_CONFIG)).toBe(false);
    expect(canSubstituteProduct(n2_48, n2_50, DEFAULT_INTERCHANGEABLE_CONFIG)).toBe(false);

    // Met expliciet ingeschakeld koppel Stikstof 4.8 <-> 5.0 bundels: wederzijds op identieke vestiging/verpakking
    expect(canSubstituteProduct(n2_50, n2_48, ENABLED_STIKSTOF_CONFIG)).toBe(true);
    expect(canSubstituteProduct(n2_48, n2_50, ENABLED_STIKSTOF_CONFIG)).toBe(true);
    expect(canSubstituteProduct({ ...n2_50, location: "Tilburg" }, n2_48, ENABLED_STIKSTOF_CONFIG)).toBe(false);
    expect(canSubstituteProduct({ ...n2_50, displayCapacityLiters: 600 }, n2_48, ENABLED_STIKSTOF_CONFIG)).toBe(false);
    expect(canSubstituteProduct({ ...n2_50, isBundle: false, displayCapacityLiters: 50 }, n2_48, ENABLED_STIKSTOF_CONFIG)).toBe(false);
  });
});

describe("uitwisselbare vrije voorraad in computeFillPlan", () => {
  it("dekt tekort van Stikstof 4.8 bundels volledig uit vrije voorraad Stikstof 5.0 bundels via ingesteld koppel", () => {
    const n2_48 = makeBundleInput({
      key: "48",
      product: "Stikstof 4.8 in Bundles",
      startStock: 0,
      weekdayTotals12w: [192, 192, 192, 192, 192], // 5 bundels over 5 dagen
    });
    const n2_50 = makeBundleInput({
      key: "50",
      product: "Stikstof 5.0 in Bundles",
      startStock: 5 * 16, // 5 bundels vrije voorraad, 0 eigen vraag
      weekdayTotals12w: [0, 0, 0, 0, 0],
    });

    const plan = computeFillPlan([n2_48, n2_50], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today,
      interchangeableConfig: ENABLED_STIKSTOF_CONFIG,
    });

    const target = plan.fillPlan.find((p) => p.product === "Stikstof 4.8 in Bundles")!;
    expect(target.totalSuggestedFill).toBe(0);
    expect(target.startStock).toBe(0);
    expect(target.substitutedUnits).toBe(5);
    expect(plan.substitutions).toEqual([
      {
        targetProduct: "Stikstof 4.8 in Bundles",
        targetPackageType: "Bundles",
        location: "Emmen",
        capacityPerUnit: 50,
        displayCapacityLiters: 800,
        isBundle: true,
        packSize: 16,
        targetCurrentStock: 0,
        targetTotalDemand: 5,
        targetShortfallBefore: 5,
        originalFillBefore: 5,
        usedQuantity: 5,
        remainingFill: 0,
        sources: [
          {
            product: "Stikstof 5.0 in Bundles",
            packageType: "Bundles",
            usedQuantity: 5,
            currentStock: 5,
            freeStock: 5,
          },
        ],
      },
    ]);
  });

  it("reserveert eerst de eigen vraag en buffer van het gekoppelde product", () => {
    const n2_48 = makeBundleInput({
      key: "48",
      product: "Stikstof 4.8 in Bundles",
      startStock: 1 * 16, // 1 bundel actuele voorraad
      weekdayTotals12w: [192, 192, 192, 192, 192], // 5 bundels vraag -> 4 te vullen
    });
    const n2_50 = makeBundleInput({
      key: "50",
      product: "Stikstof 5.0 in Bundles",
      startStock: 5 * 16, // 5 bundels actuele voorraad
      weekdayTotals12w: [192, 192, 0, 0, 0], // 2 bundels eigen vraag -> 3 vrije voorraad
    });

    const plan = computeFillPlan([n2_48, n2_50], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today,
      interchangeableConfig: ENABLED_STIKSTOF_CONFIG,
    });

    const target = plan.fillPlan.find((p) => p.product === "Stikstof 4.8 in Bundles")!;
    expect(target.startStock).toBe(1);
    expect(target.substitutedUnits).toBe(3);
    expect(target.totalSuggestedFill).toBe(1);
    expect(plan.substitutions?.[0]).toMatchObject({
      targetCurrentStock: 1,
      usedQuantity: 3,
      remainingFill: 1,
      sources: [
        {
          product: "Stikstof 5.0 in Bundles",
          usedQuantity: 3,
          currentStock: 5,
          freeStock: 3,
        },
      ],
    });
  });

  it("wisselt Argon 4.8/5.0 en Zuurstof/Zuurstof 3.5 cilinders NIET automatisch uit", () => {
    const ar48: FillPlanProductInput = {
      key: "ar48",
      product: "Argon 4.8",
      packageType: "Cilinders",
      location: "Emmen",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      isBundle: false,
      packSize: 1,
      startStock: 0,
      weekdayTotals12w: [12, 12, 12, 0, 0], // 3 cilinders vraag -> 1 rek (16)
      customerSchedules: [],
    };
    const ar50: FillPlanProductInput = {
      ...ar48,
      key: "ar50",
      product: "Argon 5.0",
      startStock: 32,
      weekdayTotals12w: [0, 0, 0, 0, 0],
    };
    const o2: FillPlanProductInput = {
      ...ar48,
      key: "o2",
      product: "Zuurstof",
      startStock: 0,
      weekdayTotals12w: [12, 12, 12, 12, 0], // 4 cilinders vraag -> 1 rek (16)
    };
    const o2_35: FillPlanProductInput = {
      ...o2,
      key: "o2_35",
      product: "Zuurstof 3.5",
      startStock: 25,
      weekdayTotals12w: [0, 0, 0, 0, 0],
    };

    const plan = computeFillPlan([ar48, ar50, o2, o2_35], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today,
      interchangeableConfig: DEFAULT_INTERCHANGEABLE_CONFIG,
    });

    const targetAr = plan.fillPlan.find((p) => p.product === "Argon 4.8")!;
    const targetO2 = plan.fillPlan.find((p) => p.product === "Zuurstof")!;
    expect(targetAr.totalSuggestedFill).toBe(16);
    expect(targetAr.substitutedUnits).toBeUndefined();
    expect(targetO2.totalSuggestedFill).toBe(16);
    expect(targetO2.substitutedUnits).toBeUndefined();
    expect(plan.substitutions).toBeUndefined();
  });

  it("ondersteunt wederzijdse uitwisseling (Stikstof 4.8 <-> 5.0 bundels) via interchangeableConfig", () => {
    const n2_48 = makeBundleInput({
      key: "48",
      product: "Stikstof 4.8 in Bundles",
      startStock: 4 * 16, // 4 bundels vrije overloopvoorraad
      weekdayTotals12w: [192, 0, 0, 0, 0], // 1 bundel eigen vraag -> 3 bundels vrij
    });
    const n2_50 = makeBundleInput({
      key: "50",
      product: "Stikstof 5.0 in Bundles",
      startStock: 0,
      weekdayTotals12w: [192, 192, 192, 192, 192], // 5 bundels vraag
    });

    const plan = computeFillPlan([n2_48, n2_50], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today,
      interchangeableConfig: ENABLED_STIKSTOF_CONFIG,
    });

    const target50 = plan.fillPlan.find((p) => p.product === "Stikstof 5.0 in Bundles")!;
    expect(target50.substitutedUnits).toBe(3);
    expect(target50.totalSuggestedFill).toBe(2);
    expect(plan.substitutions?.[0]).toMatchObject({
      targetProduct: "Stikstof 5.0 in Bundles",
      usedQuantity: 3,
      remainingFill: 2,
      sources: [
        {
          product: "Stikstof 4.8 in Bundles",
          usedQuantity: 3,
          currentStock: 4,
          freeStock: 3,
        },
      ],
    });
  });
});
