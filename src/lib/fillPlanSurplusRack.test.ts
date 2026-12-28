import { describe, expect, it } from "vitest";
import type { FillPlanProductInput } from "@/lib/fillPlanning";
import {
  buildSurplusOptionCatalog,
  computeProductionFillsByDetailKey,
  computeProductionFillsMap,
  computeSurplusRackAdvice,
  computeUrgencyFillList,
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

  it("sorteert de volledige lijst van meest urgent naar minst urgent over meerdere inhouden en drukken", () => {
    const mixedInputs: FillPlanProductInput[] = [
      ...emmenWeldmix,
      makeWeldmixInput("Zuurstof", 20, 420, 50, {
        key: "emmen-o2-50",
        capacityPerUnit: 50,
        displayCapacityLiters: 50,
      }),
      makeWeldmixInput("Argon 4.8 300 bar", 12, 168, 25, {
        key: "emmen-ar-50-300",
        packageType: "Cylinders 300 bar",
        capacityPerUnit: 50,
        displayCapacityLiters: 50,
      }),
      makeWeldmixInput("Argon 4.8", 40, 28, 12, {
        key: "emmen-ar-20",
        capacityPerUnit: 20,
        displayCapacityLiters: 20,
      }),
      // 300 bar in Tilburg hoort niet in de vullijst (alleen Emmen vult 300 bar)
      makeWeldmixInput("Zuurstof 300 bar", 0, 100, 20, {
        key: "tilburg-o2-50-300",
        location: "Tilburg",
        packageType: "Cylinders 300 bar",
      }),
    ];

    const list = computeUrgencyFillList(mixedInputs, {
      location: "Alle",
      packageFilter: "Cilinders",
    });

    // Zuurstof Emmen 50L: 20 / 5 = 4.0 d -> meest urgent
    expect(list.urgent[0].product).toBe("Zuurstof");
    expect(list.urgent[0].urgencyLevel).toBe("kritiek");
    expect(list.urgent[0].coverageDays).toBeCloseTo(4.0, 1);

    // Argon 4.8 300 bar: 12 / 2 = 6.0 d -> #2
    expect(list.urgent[1].product).toBe("Argon 4.8 300 bar");
    expect(list.urgent[1].pressure).toBe("300");
    expect(list.urgent[1].coverageDays).toBeCloseTo(6.0, 1);

    // 300 bar Tilburg mag niet opduiken
    expect(list.urgent.some((i) => i.location === "Tilburg" && i.pressure === "300")).toBe(false);

    // Laaglopers & RVS zitten apart
    expect(list.ineligible.map((i) => i.product)).toContain("Weldmix 5");
    expect(list.ineligible.map((i) => i.product)).toContain("Weldmix RVS H5");

    // Strikte sortering op oplopende dekkingsdagen
    for (let i = 1; i < list.urgent.length; i++) {
      expect(list.urgent[i].coverageDays).toBeGreaterThanOrEqual(
        list.urgent[i - 1].coverageDays - 0.06,
      );
    }
  });

  it("koppelt Productie-vullingen per vestiging, inhoud en druk in de volledige lijst", () => {
    const fills = computeProductionFillsByDetailKey([
      { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 50, Aantal: 32, Druk: null },
      { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 20, Aantal: 10, Druk: 200 },
      { Product: "Weldmix 15", Locatie: "SOL Nederland-Depot Emmen", Capaciteit: 50, Aantal: 16, Druk: 300 },
    ]);

    expect(fills).toEqual({
      "emmen__weldmix 15__50__200": 32,
      "emmen__weldmix 15__20__200": 10,
      "emmen__weldmix 15__50__300": 16,
    });

    const list = computeUrgencyFillList(emmenWeldmix, {
      location: "Emmen",
      extraFilledByKey: fills,
    });
    const wm15 = list.urgent.find((i) => i.product === "Weldmix 15");
    expect(wm15?.extraFilledToday).toBe(32);
    expect(wm15?.effectiveStock).toBe(162);
    expect(wm15?.coverageDays).toBeCloseTo(22.3, 1);
  });

  it("houdt standaard en actief geïntegreerd als losse rijen gescheiden en telt Productie-vullingen niet dubbel", () => {
    const o2Variants: FillPlanProductInput[] = [
      makeWeldmixInput("Zuurstof Medicinaal Gasv. SOL", 50, 560, 40, {
        key: "o2-5-std",
        packageType: "Cylinders",
        capacityPerUnit: 5,
        displayCapacityLiters: 5,
      }),
      makeWeldmixInput("Zuurstof Medicinaal Gasv. SOL", 24, 465, 35, {
        key: "o2-5-act",
        packageType: "Cylinders Active Integrated Alu.",
        capacityPerUnit: 5,
        displayCapacityLiters: 5,
      }),
    ];

    const list = computeUrgencyFillList(o2Variants, {
      location: "Emmen",
      extraFilledByKey: { "emmen__zuurstof medicinaal gasv. sol__5__200": 48 },
    });

    expect(list.urgent).toHaveLength(2);
    const std = list.urgent.find((i) => i.packageBadge === "5 L");
    const act = list.urgent.find((i) => i.packageBadge === "5 L · actief geïnt.");
    expect(std?.stockNow).toBe(50);
    expect(act?.stockNow).toBe(24);
    expect(act?.packageDetail).toBe("Cylinders Active Integrated Alu.");
    // Niet dubbelgeteld over beide varianten, wel gemarkeerd als te verdelen
    expect(std?.extraFilledToday).toBe(0);
    expect(act?.extraFilledToday).toBe(0);
    expect(std?.sharedProductionFills).toBe(48);
    expect(act?.sharedProductionFills).toBe(48);

    // Handmatige toewijzing op één variant raakt alleen die variant
    const split = computeUrgencyFillList(o2Variants, {
      location: "Emmen",
      extraFilledByKey: {
        "emmen__zuurstof medicinaal gasv. sol__5__200": 48,
        [act!.key]: 16,
      },
    });
    expect(split.urgent.find((i) => i.key === act!.key)?.extraFilledToday).toBe(16);
    expect(split.urgent.find((i) => i.key === std!.key)?.extraFilledToday).toBe(0);
  });
});
