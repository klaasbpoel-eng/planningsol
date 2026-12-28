import { describe, expect, it } from "vitest";
import type { FillPlanProductInput } from "@/lib/fillPlanning";
import {
  buildSurplusOptionCatalog,
  computeProductionFillsMap,
  computeSurplusRackAdvice,
  detectGasFamily,
  normalizeProductMatchKey,
} from "./fillPlanSurplusRack";

function makeWeldmixInput(
  product: string,
  stock: number,
  demand12w: number,
  activeDays: number,
  overrides: Partial<FillPlanProductInput> = {},
): FillPlanProductInput {
  const buckets = Array.from({ length: 5 }, () => new Array<number>(12).fill(0));
  let remaining = Math.min(60, activeDays);
  for (let w = 0; w < 12 && remaining > 0; w++) {
    for (let d = 0; d < 5 && remaining > 0; d++) {
      buckets[d][w] = demand12w / Math.max(1, activeDays);
      remaining--;
    }
  }
  const perWeekday = demand12w / 5;
  return {
    key: `emmen-${product}-50`,
    product,
    packageType: "Cylinders",
    location: "Emmen",
    capacityPerUnit: 50,
    displayCapacityLiters: 50,
    isBundle: false,
    packSize: 1,
    startStock: stock,
    weekdayTotals12w: [perWeekday, perWeekday, perWeekday, perWeekday, perWeekday],
    weekdayBuckets12w: buckets,
    customerSchedules: [],
    ...overrides,
  };
}

const emmenWeldmix = [
  makeWeldmixInput("Weldmix 15 in Cylinders", 130, 610, 47),
  makeWeldmixInput("Weldmix 20 in Cylinders", 84, 254, 36),
  makeWeldmixInput("Weldmix 91/8/1 in Cylinders", 34, 118, 19),
  makeWeldmixInput("Weldmix 98C2 in Cylinders", 76, 96, 22),
  makeWeldmixInput("Weldmix 8 in Cylinders", 55, 41, 17),
  makeWeldmixInput("Weldmix 5 in Cylinders", 2, 5, 2),
  makeWeldmixInput("Weldmix 90/5/5 in Cylinders", 48, 3, 2),
  makeWeldmixInput("Weldmix RVS H5 in Cylinders", 4, 1, 1),
  makeWeldmixInput("Weldmix RVS-H2 in Cylinders", 3, 0, 0),
];

describe("fillPlanSurplusRack", () => {
  it("normaliseert productnamen en detecteert gasfamilies", () => {
    expect(normalizeProductMatchKey("Weldmix 15 in Cylinders")).toBe("weldmix 15");
    expect(normalizeProductMatchKey("Weldmix 15")).toBe("weldmix 15");
    expect(detectGasFamily("Weldmix 91/8/1 in Cylinders")).toBe("Weldmix");
    expect(detectGasFamily("Zuurstof Medicinaal Gasv. SOL")).toBe("Zuurstof Medicinaal");
    expect(detectGasFamily("Stikstof 4.8")).toBe("Stikstof");
  });

  it("adviseert 32× Weldmix 15 bij Emmen 50L 200 bar zonder eerdere vulling vandaag", () => {
    const res = computeSurplusRackAdvice(emmenWeldmix, {
      location: "Emmen",
      family: "Weldmix",
      capacityLiters: 50,
      pressure: "200",
      rackCount: 2,
      rackSize: 16,
      strategy: "coverage",
    });

    expect(res.primary?.headline).toBe("32× Weldmix 15");
    expect(res.primary?.allocations[0].coverageBefore).toBeCloseTo(17.9, 1);
    expect(res.primary?.allocations[0].coverageAfter).toBeCloseTo(22.3, 1);

    // Alternatief spreiden = 16× Weldmix 15 + 16× Weldmix 91/8/1
    expect(res.alternative?.headline).toBe("16× Weldmix 15 + 16× Weldmix 91/8/1");

    // Laaglopers en RVS-waterstofmengsels worden apart uitgesloten
    const excludedNames = res.ineligible.map((i) => i.product);
    expect(excludedNames).toContain("Weldmix 5");
    expect(excludedNames).toContain("Weldmix 90/5/5");
    expect(excludedNames).toContain("Weldmix RVS H5");
    expect(excludedNames).toContain("Weldmix RVS-H2");
  });

  it("verschuift naar Weldmix 91/8/1 wanneer Weldmix 15 vandaag al 48 stuks is gevuld", () => {
    const res = computeSurplusRackAdvice(emmenWeldmix, {
      location: "Emmen",
      family: "Weldmix",
      capacityLiters: 50,
      pressure: "200",
      rackCount: 2,
      rackSize: 16,
      strategy: "spread",
      extraFilledByKey: { "weldmix 15": 48 },
    });

    expect(res.primary?.allocations.map((a) => `${a.cylinders}× ${a.product}`)).toEqual([
      "16× Weldmix 91/8/1",
      "16× Weldmix 15",
    ]);
  });

  it("koppelt Productie-rijen zonder 'in Cylinders' correct aan Voorraad-sleutels", () => {
    const fills = computeProductionFillsMap(
      [
        { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 50, Aantal: 16, Druk: null },
        { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 50, Aantal: 16, Druk: 200 },
        { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 50, Aantal: 16, Druk: 300 },
        { Product: "Weldmix 15", Locatie: "SOL Nederland-Tilburg", Capaciteit: 50, Aantal: 16, Druk: 200 },
      ],
      { location: "Emmen", capacityLiters: 50, pressure: "200" },
    );

    expect(fills).toEqual({ "weldmix 15": 32 });
  });

  it("bouwt optiecatalogus zonder bundels en zet Weldmix bovenaan", () => {
    const catalog = buildSurplusOptionCatalog([
      makeWeldmixInput("Argon 4.8", 10, 50, 15),
      makeWeldmixInput("Weldmix 15", 130, 610, 47),
      makeWeldmixInput("Weldmix 15 bundel", 5, 20, 5, { isBundle: true, displayCapacityLiters: 800 }),
    ]);

    expect(catalog.families).toEqual(["Weldmix", "Argon"]);
    expect(catalog.capacitiesByFamily.Weldmix).toEqual([50]);
  });
});
