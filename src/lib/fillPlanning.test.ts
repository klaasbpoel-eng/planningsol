import { describe, it, expect } from "vitest";
import {
  computeFillPlan,
  computeMedian,
  computeWinsorizedEwma,
  filterFillPlan,
  is300BarProduct,
  type FillPlanProductInput,
} from "./fillPlanning";
import { buildMinStockKey, buildSpecificMinStockKey } from "./fillPlanMinStock";
import { detectFillPlanPressure, formatPackageBadge } from "./fillPlanPresentation";
import { buildLeadTimeKey, DEFAULT_LEAD_TIME_CONFIG } from "./fillPlanLeadTime";

const BASE_TODAY = new Date(2026, 10, 20); // Friday 20 Nov 2026

function makeInput(overrides: Partial<FillPlanProductInput> = {}): FillPlanProductInput {
  return {
    key: "Zuurstof 3.5__Cylinders__Emmen__50",
    product: "Zuurstof 3.5 in Cilinders",
    packageType: "Cylinders",
    location: "Emmen",
    capacityPerUnit: 50,
    displayCapacityLiters: 50,
    isBundle: false,
    packSize: 1,
    startStock: 10,
    weekdayTotals12w: [120, 0, 120, 0, 120], // 10/day on Mon, Wed, Fri
    customerSchedules: [
      {
        customerName: "Klant A",
        lastDeliveryDate: new Date(2026, 10, 13), // 7 days ago -> due today (Fri 20 Nov)
        medianInterval: 7,
        avgAmount: 20,
        deliveryCount: 5,
      },
    ],
    ...overrides,
  };
}

describe("fillPlanning calculation engine", () => {
  it("computes median robustly against outlier intervals", () => {
    expect(computeMedian([7, 7, 7, 180])).toBe(7);
    expect(computeMedian([7, 14, 21])).toBe(14);
  });

  it("dampens one-off extreme spikes and weights recent weeks higher in EWMA", () => {
    // 11 normal weeks of 10, plus 1 extreme spike of 200 six weeks ago
    const withSpike = [10, 10, 10, 10, 10, 10, 200, 10, 10, 10, 10, 10];
    const ewma = computeWinsorizedEwma(withSpike);
    // Plain average would be 25.8, winsorized EWMA caps the spike at 25 -> ~11.1
    expect(ewma).toBeGreaterThan(9.5);
    expect(ewma).toBeLessThan(13);

    // Recent growth: last 4 weeks = 20, older 8 weeks = 5 -> EWMA > plain avg (10)
    const growing = [20, 20, 20, 20, 5, 5, 5, 5, 5, 5, 5, 5];
    expect(computeWinsorizedEwma(growing)).toBeGreaterThan(12);
  });

  it("applies YoY seasonalFactor in ewma_seasonal method", () => {
    const input = makeInput({
      startStock: 0,
      weekdayBuckets12w: [
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10],
      ],
      seasonalFactor: 1.2,
    });

    const plan = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today: BASE_TODAY,
    });
    // Friday demand = 10 * 1.2 = 12
    expect(plan.fillPlanByDay[0].items[0].expectedDemand).toBe(12);
    expect(plan.fillPlanByDay[0].items[0].suggestedFill).toBe(16);
  });

  it("supports configurable safetyBuffer in units, percent, and service_level", () => {
    const input = makeInput({
      startStock: 10,
      weekdayBuckets12w: [
        [20, 10, 30, 10, 20, 10, 30, 10, 20, 10, 30, 10],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [20, 10, 30, 10, 20, 10, 30, 10, 20, 10, 30, 10],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [20, 10, 30, 10, 20, 10, 30, 10, 20, 10, 30, 10],
      ],
    });

    const noBuffer = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "customer_interval",
      today: BASE_TODAY,
    });
    expect(noBuffer.fillPlanByDay[0].items[0].suggestedFill).toBe(16);

    const unitBuffer = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 5,
      safetyBufferMode: "units",
      method: "customer_interval",
      today: BASE_TODAY,
    });
    expect(unitBuffer.fillPlanByDay[0].items[0].suggestedFill).toBe(16);

    const pctBuffer = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 25,
      safetyBufferMode: "percent",
      method: "customer_interval",
      today: BASE_TODAY,
    });
    expect(pctBuffer.fillPlanByDay[0].items[0].suggestedFill).toBe(16);

    const slBuffer = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 95,
      safetyBufferMode: "service_level",
      method: "customer_interval",
      today: BASE_TODAY,
    });
    // 95% service level adds z=1.65 * sigma > 0
    expect(slBuffer.fillPlanByDay[0].items[0].safetyTarget).toBeGreaterThan(0);
    expect(slBuffer.fillPlanByDay[0].items[0].suggestedFill).toBeGreaterThan(10);
  });

  it("displays bundle capacity as 800 L and converts stock & demand back to bundles", () => {
    const bundle = makeInput({
      product: "Stikstof 4.8 in Bundles",
      packageType: "Bundles",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 32, // 32 expanded cylinders = 2 bundles
      customerSchedules: [
        {
          customerName: "Klant A",
          lastDeliveryDate: new Date(2026, 10, 13),
          medianInterval: 7,
          avgAmount: 48, // 48 expanded cylinders = 3 bundles
          deliveryCount: 5,
        },
      ],
    });
    const plan = computeFillPlan([bundle], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "customer_interval",
      today: BASE_TODAY,
    });
    expect(plan.fillPlan[0].displayCapacityLiters).toBe(800);
    expect(plan.fillPlan[0].startStock).toBe(2);
    expect(plan.fillPlanByDay[0].items[0].displayCapacityLiters).toBe(800);
    expect(plan.fillPlanByDay[0].items[0].currentStock).toBe(2);
    expect(plan.fillPlanByDay[0].items[0].expectedDemand).toBe(3);
    expect(plan.fillPlanByDay[0].items[0].suggestedFill).toBe(1);
  });

  it("accumulates fractional daily bundle demand instead of rounding to zero (e.g. Argon 300bar bundles)", () => {
    // 17 bundles in 12 weeks (~0.28 bundles/day across 5 weekdays) -> ~1.4 bundles in 5 days, ~4.2 bundles in 15 days
    const argon300 = makeInput({
      product: "Argon 5.0 in Bundles 300bar",
      packageType: "Bundel 300 Bar",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 16, // 1 bundle in stock
      weekdayTotals12w: [3 * 16, 4 * 16, 3 * 16, 3 * 16, 4 * 16], // 17 bundles * 16 cylinders
      customerSchedules: [],
    });

    const plan15 = computeFillPlan([argon300], {
      horizonDays: 15,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: BASE_TODAY,
    });

    expect(plan15.fillPlan).toHaveLength(1);
    expect(plan15.fillPlan[0].startStock).toBe(1);
    expect(plan15.fillPlan[0].totalExpectedDemand).toBeGreaterThanOrEqual(4);
    expect(plan15.fillPlan[0].totalSuggestedFill).toBeGreaterThanOrEqual(3);
  });

  it("always preserves actual currentStock on every day tab", () => {
    const input = makeInput({
      startStock: 12,
      weekdayTotals12w: [240, 240, 240, 240, 240],
      customerSchedules: [],
    });
    const plan = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: BASE_TODAY,
    });
    expect(plan.fillPlanByDay[0].items[0].currentStock).toBe(12);
    expect(plan.fillPlanByDay[1].items[0].currentStock).toBe(12);
    expect(plan.fillPlanByDay[1].items[0].suggestedFill).toBe(16);
  });

  it("recalculates per-day totals when filtering and excludes discontinued product", () => {
    const oldProduct = makeInput({
      product: "Zuurstof Medicinaal Gasv. SOL in Cylinders aluminium integrated",
      packageType: "Cylinders aluminium integrated 200 Bar",
      startStock: 0,
    });
    const emmenBundle = makeInput({
      key: "O2__Bundles__Emmen__50",
      product: "Zuurstof 3.5 in Bundles",
      packageType: "Bundles",
      location: "Emmen",
      isBundle: true,
      displayCapacityLiters: 800,
      packSize: 16,
      startStock: 0,
      customerSchedules: [
        {
          customerName: "Klant A",
          lastDeliveryDate: new Date(2026, 10, 13),
          medianInterval: 7,
          avgAmount: 320, // 320 expanded cylinders = 20 bundles
          deliveryCount: 5,
        },
      ],
    });
    const tilburgCyl = makeInput({
      key: "N2__Cylinders__Tilburg__50",
      product: "Stikstof 4.8 in Cilinders",
      packageType: "Cylinders",
      location: "Tilburg",
      isBundle: false,
      packSize: 1,
      startStock: 0,
      customerSchedules: [
        {
          customerName: "Klant B",
          lastDeliveryDate: new Date(2026, 10, 13),
          medianInterval: 7,
          avgAmount: 10,
          deliveryCount: 4,
        },
      ],
    });

    const base = computeFillPlan([oldProduct, emmenBundle, tilburgCyl], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "customer_interval",
      today: BASE_TODAY,
    });

    expect(base.fillPlan).toHaveLength(2);
    expect(base.fillPlanByDay[0].totalSuggestedFill).toBe(36);

    const emmenOnly = filterFillPlan(base.fillPlan, base.fillPlanByDay, {
      location: "Emmen",
      search: "",
      packageFilter: "Alle",
    });
    expect(emmenOnly.fillPlanByDay[0].totalSuggestedFill).toBe(20);
  });
});

describe("vulrekken van 16 cilinders", () => {
  const options = { horizonDays: 2, safetyBuffer: 0, safetyBufferMode: "units" as const, method: "weekday_avg" as const, today: new Date(2026, 11, 14) };

  it.each([[1, 16], [16, 16], [17, 32], [32, 32]])("rondt een tekort van %i per product af naar %i cilinders", (demand, fill) => {
    const plan = computeFillPlan([makeInput({ startStock: 0, weekdayTotals12w: [demand * 12, 0, 0, 0, 0], customerSchedules: [] })], options);
    expect(plan.fillPlan[0].perDay[0].expectedDemand).toBe(demand);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(fill);
    expect(plan.fillPlan[0].perDay[0].endStock).toBe(fill - demand);
    expect(plan.fillPlanByDay[0].items[0].suggestedFill).toBe(fill);
  });

  it("neemt de extra gevulde voorraad mee zodat de volgende dag niet opnieuw gevuld wordt", () => {
    const plan = computeFillPlan([makeInput({ startStock: 0, weekdayTotals12w: [17 * 12, 10 * 12, 0, 0, 0], customerSchedules: [] })], options);
    expect(plan.fillPlan[0].perDay.map((d) => [d.projectedStockBefore, d.suggestedFill, d.endStock])).toEqual([[0, 32, 15], [15, 0, 5]]);
    expect(plan.fillPlan[0].totalSuggestedFill).toBe(32);
    expect(plan.fillPlanByDay[1].items).toEqual([]);
  });

  it("rondt producten en vestigingen afzonderlijk af, zonder hun voorraad te delen", () => {
    const inputs = [makeInput({ startStock: 0, weekdayTotals12w: [12, 0, 0, 0, 0], customerSchedules: [] }), makeInput({ product: "Argon", startStock: 0, weekdayTotals12w: [12, 0, 0, 0, 0], customerSchedules: [] }), makeInput({ location: "Tilburg", startStock: 1, weekdayTotals12w: [12, 0, 0, 0, 0], customerSchedules: [] })];
    const plan = computeFillPlan(inputs, options);
    expect(plan.fillPlan.filter((p) => p.location === "Emmen").map((p) => p.totalSuggestedFill)).toEqual([16, 16]);
    expect(plan.fillPlan.find((p) => p.location === "Tilburg")?.totalSuggestedFill).toBe(0);
    expect(plan.fillPlanByDay[0].totalSuggestedFill).toBe(32);
  });

  it("rondt bundels niet af op vulrekken", () => {
    const plan = computeFillPlan([makeInput({ isBundle: true, packSize: 16, startStock: 0, weekdayTotals12w: [17 * 16 * 12, 0, 0, 0, 0], customerSchedules: [] })], options);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(17);
    expect(plan.fillPlan[0].perDay[0].endStock).toBe(0);
  });

  it.each(["Dewar/Minibulk", "Pallet", "Tank"])("past cilinderrekken niet toe op %s", (packageType) => {
    const plan = computeFillPlan([makeInput({ packageType, startStock: 0, weekdayTotals12w: [12, 0, 0, 0, 0], customerSchedules: [] })], options);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(1);
  });

  it.each([
    ["Zuurstof in Cylinders", "Cylinders", 50],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders", "Cylinders", 50],
    ["Weldmix 15 in Cylinders", "Cylinders", 50],
    ["Weldmix RVS-96H1 in Cylinders", "Cylinders", 50],
    ["Stikstof 4.8 300bar in cilinders", "Cylinders 300 Bar", 50],
    ["Argon 4.8 in Cylinders", "Cylinders 300 Bar", 50],
    ["Argon 5.0 in Cylinders 300bar", "Cylinders 300 Bar", 50],
    ["AliSOL Stikstof in Cylinders", "Cylinders", 50],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders", "Cylinders", 10],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders integrated", "Cylinders integrated 200 Bar", 10],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders Active Integrated Alu.", "Cylinders Active Integrated Alu 200 Bar.", 10],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders pin index connection", "Cylinders pin index connection", 10],
    ["Zuurstof in Cylinders", "Cylinders", 5],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders Active Integrated Alu.", "Cylinders Active Integrated Alu 200 Bar.", 5],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders pin index connection", "Cylinders pin index connection", 5],
  ])("rondt vulrekgas %s (%s, %i L) wel af op 16 cilinders", (product, packageType, capacityPerUnit) => {
    const plan = computeFillPlan(
      [makeInput({ product, packageType, capacityPerUnit, displayCapacityLiters: capacityPerUnit, startStock: 0, weekdayTotals12w: [5 * 12, 0, 0, 0, 0], customerSchedules: [] })],
      options,
    );
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(16);
  });

  it.each([
    [1, 60],
    [45, 60],
    [60, 60],
    [61, 120],
  ])("rondt 2 L 300 bar bij vraag %i af naar volle rekken van 60 (%i stuks) en neemt restvoorraad mee", (demand, fill) => {
    const plan = computeFillPlan(
      [
        makeInput({
          product: "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated",
          packageType: "Cylinders 300 Bar Act. Gëint. Alu.",
          capacityPerUnit: 2,
          displayCapacityLiters: 2,
          startStock: 0,
          weekdayTotals12w: [demand * 12, 10 * 12, 0, 0, 0],
          customerSchedules: [],
        }),
      ],
      options,
    );
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(fill);
    expect(plan.fillPlan[0].perDay[0].endStock).toBe(fill - demand);
  });

  it.each([
    ["Zuurstof in Cylinders", "Cylinders", 10, 9],
    ["Zuurstof 3.5 in Cylinders", "Cylinders", 10, 6],
    ["Zuurstof Medicinaal Gasv. SOL in Cylinders", "Cylinders", 2, 14],
    ["Air Medical in Cylinder Aluminium active integrated", "Cylinders Active Integrated Alu 200 Bar.", 5, 7],
    ["Stikstof 4.8 in Cylinders", "Cylinders", 5, 4],
    ["Weldmix 20 in Cylinders", "Cylinders", 5, 3],
    ["9%He + 20%O2 in N2 in Cylinders", "Cylinders", 10, 4],
    ["4% Etheen in N2 in Cyl", "Cylinders", 50, 2],
    ["10% Methaan in Argon IN Cylinders", "Cylinders", 50, 3],
    ["CO2 / Helium / Argon in Cylinders", "Cylinders", 50, 2],
    ["Distikstoffmonoxide medizinische in Cyl.", "Cylinders", 50, 3],
    ["Kooldioxide Industrieel in Cylinders", "Cylinders", 50, 5],
    ["Helium 5.0 300bar in cilinders", "Cylinders 300 Bar", 50, 4],
    ["Argon 4.8 in Cylinders", "Cylinders", 20, 6],
  ])("rondt niet-vulrekproduct %s (%s, %i L) NIET af maar houdt exact aantal %i", (product, packageType, liters, demand) => {
    const plan = computeFillPlan(
      [makeInput({ product, packageType, capacityPerUnit: liters, displayCapacityLiters: liters, startStock: 0, weekdayTotals12w: [demand * 12, 0, 0, 0, 0], customerSchedules: [] })],
      options,
    );
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(demand);
  });

  it("plant 2 L 300 bar medische zuurstof, 300 bar cilinders en 300 bar pakketten uitsluitend in Emmen en berekent op woensdag en vrijdag de rit naar Tilburg", () => {
    const weekOptions = {
      horizonDays: 5, // Ma 14 dec t/m Vr 18 dec 2026
      safetyBuffer: 0,
      safetyBufferMode: "units" as const,
      method: "weekday_avg" as const,
      today: new Date(2026, 11, 14), // Maandag 14 dec 2026
    };

    const inputs = [
      // 2 L 300 bar medische zuurstof: Emmen startvoorraad 40, vraag 20/dag; Tilburg startvoorraad 80, vraag 30/dag
      makeInput({
        key: "o2-2l-300-emmen",
        location: "Emmen",
        product: "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated",
        packageType: "Cylinders 300 Bar Act. Gëint. Alu.",
        capacityPerUnit: 2,
        displayCapacityLiters: 2,
        startStock: 40,
        weekdayTotals12w: [20 * 12, 20 * 12, 20 * 12, 20 * 12, 20 * 12],
        customerSchedules: [],
      }),
      makeInput({
        key: "o2-2l-300-tilburg",
        location: "Tilburg",
        product: "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated",
        packageType: "Cylinders 300 Bar Act. Gëint. Alu.",
        capacityPerUnit: 2,
        displayCapacityLiters: 2,
        startStock: 80,
        weekdayTotals12w: [30 * 12, 30 * 12, 30 * 12, 30 * 12, 30 * 12],
        customerSchedules: [],
      }),
      // 300 bar bundel die alleen klantafname in Tilburg heeft (0 in Emmen): moet alsnog op wo/vr bij Emmen verschijnen!
      makeInput({
        key: "o2-bundel-300-tilburg",
        location: "Tilburg",
        product: "Argon 5.0 in Bundles 300bar",
        packageType: "Bundel 300 Bar",
        capacityPerUnit: 50,
        displayCapacityLiters: 800,
        isBundle: true,
        packSize: 16,
        startStock: 0,
        weekdayTotals12w: [0, 0, 1 * 16 * 12, 0, 1 * 16 * 12], // 1 bundel op wo en 1 bundel op vr in Tilburg
        customerSchedules: [],
      }),
      // 50 L 300 bar cilinder met eigen voorraad in Tilburg (200 stuks vs 5/dag): Tilburg-voorraad telt NIET mee in Emmen, maar blijft wel inzichtelijk
      makeInput({
        key: "ar-300-tilburg-ample",
        location: "Tilburg",
        product: "Argon 4.8 in cilinders 300bar",
        packageType: "Cylinders 300 Bar",
        capacityPerUnit: 50,
        displayCapacityLiters: 50,
        startStock: 200,
        weekdayTotals12w: [5 * 12, 5 * 12, 5 * 12, 5 * 12, 5 * 12],
        customerSchedules: [],
      }),
      // 200 bar kalibratiemengsel met '300CO2' (300 ppm) in Tilburg mag WEL gewoon in Tilburg blijven!
      makeInput({
        key: "cal-300ppm-tilburg",
        location: "Tilburg",
        product: "C;ppm;5CO;300CO2;850Ar;b.N2O in cylinders",
        packageType: "Cylinders",
        capacityPerUnit: 50,
        displayCapacityLiters: 50,
        startStock: 0,
        weekdayTotals12w: [3 * 12, 0, 0, 0, 0],
        customerSchedules: [],
      }),
    ];

    const plan = computeFillPlan(inputs, weekOptions);
    const tilburgItems = plan.fillPlan.filter((p) => p.location === "Tilburg");
    expect(tilburgItems.map((p) => p.product)).toEqual([
      "C;ppm;5CO;300CO2;850Ar;b.N2O in cylinders",
    ]);

    const o2Emmen = plan.fillPlan.find(
      (p) => p.product === "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated",
    )!;
    expect(o2Emmen.location).toBe("Emmen");
    expect(o2Emmen.tilburgStartStock).toBe(80);
    // Tilburgse voorraad (80) wordt buiten de Emmen-berekening gelaten:
    // Woensdagrit dekt ma+di+wo+do Tilburg-vraag (30*4 = 120); Vrijdagrit dekt vr+ma+di (30*3 = 90).
    expect(o2Emmen.perDay.map((d) => d.tilburgTransport)).toEqual([0, 0, 120, 0, 90]);
    expect(o2Emmen.totalTilburgTransport).toBe(210);
    expect(o2Emmen.perDay.map((d) => d.expectedDemand)).toEqual([20, 20, 140, 20, 110]);
    // Woensdag (idx 2): Emmen-voorraad 0, vraag 140 -> 3 rekken (180); do na vraag=20, vr (idx 4): vraag 110 -> tekort 90 -> 2 rekken (120)
    expect(o2Emmen.perDay[2].suggestedFill).toBe(180);
    expect(o2Emmen.perDay[4].suggestedFill).toBe(120);
    expect(plan.fillPlanByDay[2].items.find((i) => i.product === o2Emmen.product)?.tilburgTransport).toBe(120);
    expect(plan.fillPlanByDay[4].items.find((i) => i.product === o2Emmen.product)?.tilburgTransport).toBe(90);

    const bundleEmmen = plan.fillPlan.find(
      (p) => p.product === "Argon 5.0 in Bundles 300bar",
    )!;
    expect(bundleEmmen.location).toBe("Emmen");
    expect(bundleEmmen.perDay.map((d) => d.tilburgTransport)).toEqual([0, 0, 1, 0, 1]);
    expect(bundleEmmen.perDay.map((d) => d.suggestedFill)).toEqual([0, 0, 1, 0, 1]);

    // Argon 4.8 300bar heeft 200 voorraad in Tilburg (inzichtelijk via tilburgStartStock), maar telt niet mee voor Emmen -> wél gevuld in Emmen
    const argonEmmen = plan.fillPlan.find((p) => p.product === "Argon 4.8 in cilinders 300bar")!;
    expect(argonEmmen.location).toBe("Emmen");
    expect(argonEmmen.tilburgStartStock).toBe(200);
    expect(argonEmmen.totalTilburgTransport).toBe(35);
    expect(argonEmmen.totalSuggestedFill).toBe(48);
  });

  it("toont bij alle niet-300 bar Emmen-producten ook de actuele voorraad in Tilburg zonder voorraden te delen", () => {
    const o2Emmen5L = makeInput({
      key: "o2-5l-emmen",
      product: "Zuurstof Medicinaal Gasv. SOL",
      packageType: "Cylinders Active Integrated 200 Bar",
      location: "Emmen",
      capacityPerUnit: 5,
      displayCapacityLiters: 5,
      startStock: 0,
      weekdayTotals12w: [120, 0, 0, 0, 0], // 10 cilinders op ma
    });
    const o2Tilburg5L = makeInput({
      key: "o2-5l-tilburg",
      product: "Zuurstof Medicinaal Gasv. SOL",
      packageType: "Cylinders Active Integrated 200 Bar",
      location: "Tilburg",
      capacityPerUnit: 5,
      displayCapacityLiters: 5,
      startStock: 42,
      weekdayTotals12w: [0, 0, 0, 0, 0],
    });
    const argonEmmenOnly = makeInput({
      key: "ar-emmen-only",
      product: "Argon 5.0",
      packageType: "Cilinders",
      location: "Emmen",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      startStock: 5,
      weekdayTotals12w: [120, 0, 0, 0, 0],
    });

    const plan = computeFillPlan([o2Emmen5L, o2Tilburg5L, argonEmmenOnly], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: new Date("2026-12-14T12:00:00"),
    });

    const o2Row = plan.fillPlan.find((p) => p.product === "Zuurstof Medicinaal Gasv. SOL")!;
    expect(o2Row.location).toBe("Emmen");
    expect(o2Row.tilburgStartStock).toBe(42);
    // Voorraad Tilburg (42) telt NIET mee in het vuladvies van Emmen (Emmen heeft 0 -> 1 rek van 16)
    expect(o2Row.totalSuggestedFill).toBe(16);
    expect(o2Row.totalTilburgTransport).toBeUndefined();

    // Product zonder Tilburg-voorraad toont expliciet 0
    const argonRow = plan.fillPlan.find((p) => p.product === "Argon 5.0")!;
    expect(argonRow.tilburgStartStock).toBe(0);
    expect(
      plan.fillPlanByDay[0].items.find(
        (i) => i.product === "Zuurstof Medicinaal Gasv. SOL",
      )?.tilburgStartStock,
    ).toBe(42);
  });

  it("voegt Afname en Voorraad met kleine spellingverschillen (bv. Act. Geïnt. vs Active Integrated) samen zodat er geen spookregel met 0 voorraad ontstaat", () => {
    const afnameVariant = makeInput({
      key: "o2-2l-afname",
      product: "Zuurstof Medicinaal Gasv. SOL in Cylinders Active Integrated",
      packageType: "Cylinders Act. Geïnt. Alu. 200 Bar",
      location: "Emmen",
      capacityPerUnit: 2,
      displayCapacityLiters: 2,
      startStock: 0,
      weekdayTotals12w: [24, 24, 24, 24, 24], // 2 cil/dag
    });
    const voorraadVariant = makeInput({
      key: "o2-2l-voorraad",
      product: "Zuurstof Medicinaal Gasv. SOL",
      packageType: "Cylinders Active Integrated Alu 200 Bar.",
      location: "Emmen",
      capacityPerUnit: 2,
      displayCapacityLiters: 2,
      startStock: 185,
      weekdayTotals12w: [0, 0, 0, 0, 0],
    });

    const plan = computeFillPlan([afnameVariant, voorraadVariant], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: new Date("2026-12-14T12:00:00"),
      minStockMap: {
        [buildMinStockKey(afnameVariant)]: 50,
      },
    });

    expect(plan.fillPlan).toHaveLength(1);
    expect(plan.fillPlan[0].startStock).toBe(185);
    expect(plan.fillPlan[0].totalSuggestedFill).toBe(0);
  });

  it("houdt offshore bundels stikstof strikt gescheiden van reguliere stikstofbundels", () => {
    const onshoreBundle = makeInput({
      key: "n2-onshore",
      product: "Stikstof 4.8 in Bundles",
      packageType: "Bundles 200 Bar",
      location: "Emmen",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 5 * 16,
      weekdayTotals12w: [192, 0, 0, 0, 0], // 1 bundel/wk op ma
    });
    const offshoreBundle = makeInput({
      key: "n2-offshore",
      product: "Stikstof 4.8 in Bundles",
      packageType: "Bundles Offshore 200 Bar",
      location: "Emmen",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 0,
      weekdayTotals12w: [192, 0, 0, 0, 0], // 1 offshore bundel/wk op ma
    });

    const plan = computeFillPlan([onshoreBundle, offshoreBundle], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: new Date("2026-12-14T12:00:00"),
    });

    expect(plan.fillPlan).toHaveLength(2);
    const offshore = plan.fillPlan.find((p) => /offshore/i.test(p.packageType))!;
    const onshore = plan.fillPlan.find((p) => !/offshore/i.test(p.packageType))!;
    expect(offshore.startStock).toBe(0);
    expect(offshore.totalSuggestedFill).toBe(1);
    expect(onshore.startStock).toBe(5);
    expect(onshore.totalSuggestedFill).toBe(0);

    // Ook wanneer de offshore bundel voldoende voorraad heeft en 0 vraag in de 5-daagse horizon,
    // blijft hij met een ingesteld minimum zichtbaar in Per product (zonder vuladvies op de daglijst).
    const offshoreStocked = makeInput({
      ...offshoreBundle,
      packageType: "Bundles Offsh. 200 Bar",
      startStock: 6 * 16,
      weekdayTotals12w: [16, 0, 0, 0, 0], // 1 bundel in 12w -> 0 afgeronde vraag over 5 dgn
    });
    const planWithMin = computeFillPlan([onshoreBundle, offshoreStocked], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: new Date("2026-12-14T12:00:00"),
      minStockMap: {
        [buildMinStockKey(offshoreStocked)]: 2,
      },
    });
    expect(planWithMin.fillPlan).toHaveLength(2);
    const offshRow = planWithMin.fillPlan.find((p) => /offsh/i.test(p.packageType))!;
    expect(offshRow.startStock).toBe(6);
    expect(offshRow.totalSuggestedFill).toBe(0);
    expect(offshRow.minStock).toBe(2);
  });

  it("negeert interne D00 - NTG Tilburg schema's bij 300 bar om dubbeltelling met de wo/vr-rit te voorkomen", () => {
    const plan = computeFillPlan(
      [
        makeInput({
          key: "o2-300-emmen",
          location: "Emmen",
          product: "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated",
          packageType: "Cylinders 300 Bar Act. Gëint. Alu.",
          capacityPerUnit: 2,
          displayCapacityLiters: 2,
          startStock: 0,
          weekdayTotals12w: [0, 0, 0, 0, 0],
          customerSchedules: [
            {
              customerName: "D00 - NTG Tilburg",
              lastDeliveryDate: new Date(2026, 11, 11),
              medianInterval: 3,
              avgAmount: 120,
              deliveryCount: 10,
            },
            {
              customerName: "UMCG",
              lastDeliveryDate: new Date(2026, 11, 7),
              medianInterval: 7,
              avgAmount: 25,
              deliveryCount: 8,
            },
          ],
        }),
      ],
      {
        horizonDays: 5,
        safetyBuffer: 0,
        safetyBufferMode: "units",
        method: "customer_interval",
        today: new Date(2026, 11, 14),
      },
    );

    // Alleen UMCG (25 op maandag -> 1 rek van 60) telt mee; D00 - NTG Tilburg wordt niet dubbel geteld.
    expect(plan.fillPlan[0].totalExpectedDemand).toBe(25);
    expect(plan.fillPlan[0].totalSuggestedFill).toBe(60);
  });

  it("houdt producten met een ingestelde minimumvoorraad altijd op peil, ook zonder directe weekvraag", () => {
    const menggas10 = makeInput({
      key: "menggas-10-tilburg",
      location: "Tilburg",
      product: "Menggas 30% CO2 / 70% O2  in cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 10,
      displayCapacityLiters: 10,
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 0, 0],
      customerSchedules: [],
    });

    const minStockMap = {
      [buildMinStockKey(menggas10)]: 20,
    };

    const plan = computeFillPlan([menggas10], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today: new Date(2026, 11, 15),
      minStockMap,
    });

    expect(plan.fillPlan).toHaveLength(1);
    expect(plan.fillPlan[0].minStock).toBe(20);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(20);
    expect(plan.fillPlan[0].perDay[0].endStock).toBe(20);
    expect(plan.fillPlanByDay[0].items[0].minStock).toBe(20);
  });

  it("vangt piekafname met lang klantinterval (bv. 70 dagen) op in ewma_seasonal", () => {
    // 1 oude levering (12 stuks, 10 weken geleden) zakt in EWMA onder 0.5, maar klant bestelt elke 70 dagen -> vervalt 17 dec!
    const menggas50 = makeInput({
      key: "menggas-50-tilburg",
      location: "Tilburg",
      product: "Menggas 30% CO2 / 70% O2  in cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 12, 0],
      weekdayBuckets12w: [
        new Array(12).fill(0),
        new Array(12).fill(0),
        new Array(12).fill(0),
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 12, 0, 0],
        new Array(12).fill(0),
      ],
      customerSchedules: [
        {
          customerName: "Adrienne Dieleman",
          lastDeliveryDate: new Date(2026, 9, 8), // 8 okt + 70 dagen = 17 dec 2026
          medianInterval: 70,
          avgAmount: 12,
          deliveryCount: 2,
        },
      ],
    });

    const plan = computeFillPlan([menggas50], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today: new Date(2026, 11, 15), // di 15 dec -> do 17 dec is idx 2
    });

    expect(plan.fillPlan).toHaveLength(1);
    expect(plan.fillPlan[0].perDay[2].expectedDemand).toBeGreaterThanOrEqual(12);
    expect(plan.fillPlan[0].totalSuggestedFill).toBeGreaterThanOrEqual(12);
  });

  it("geeft een 0-voorraadwaarschuwing voor producten met recente afname zonder actief vuladvies", () => {
    const menggas50Later = makeInput({
      key: "menggas-50-emmen",
      location: "Emmen",
      product: "Menggas 30% CO2 / 70% O2  in cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      startStock: 0,
      weekdayTotals12w: [4, 0, 0, 0, 0],
      weekdayBuckets12w: [
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0], // verwatert in EWMA onder 0.5
        new Array(12).fill(0),
        new Array(12).fill(0),
        new Array(12).fill(0),
        new Array(12).fill(0),
      ],
      customerSchedules: [
        {
          customerName: "Willemijn van den Berg",
          lastDeliveryDate: new Date(2026, 10, 16), // +56 dagen -> pas in jan
          medianInterval: 56,
          avgAmount: 4,
          deliveryCount: 2,
        },
      ],
    });

    const plan = computeFillPlan([menggas50Later], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today: new Date(2026, 11, 15),
    });

    expect(plan.fillPlan).toHaveLength(0);
    expect(plan.zeroStockWarnings).toHaveLength(1);
    expect(plan.zeroStockWarnings![0].product).toBe("Menggas 30% CO2 / 70% O2  in cylinders");
    expect(plan.zeroStockWarnings![0].demand12w).toBe(4);
    expect(plan.zeroStockWarnings![0].lastDeliveryDate).toBe("2026-11-16");
  });

  it("plant 300 bar Argon- en Weldmix-pakketten voor levering morgen vandaag al in om vanmiddag te kunnen laden (1 werkdag doorlooptijd, incl. vrijdagrit Tilburg)", () => {
    const donderdag = new Date(2026, 11, 17); // Donderdag 17 dec 2026 -> morgen is Vrijdag 18 dec 2026
    const argonBundelEmmen = makeInput({
      key: "argon-300-bundel-emmen",
      location: "Emmen",
      product: "Argon 5.0 in Bundles 300bar",
      packageType: "Bundel 300 Bar",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 0, 2 * 16 * 12], // 0 op do, 2 bundels op vr in Emmen
      customerSchedules: [],
    });
    const weldmixBundelTilburg = makeInput({
      key: "weldmix-300-bundel-tilburg",
      location: "Tilburg",
      product: "Weldmix 15 in Bundles 300bar",
      packageType: "Bundel 300 Bar",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 0, 1 * 16 * 12], // 1 bundel op vr in Tilburg -> moet mee op vrijdagrit vanuit Emmen
      customerSchedules: [],
    });

    const plan = computeFillPlan([argonBundelEmmen, weldmixBundelTilburg], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: donderdag,
      leadTimeConfig: DEFAULT_LEAD_TIME_CONFIG, // standaard 1 werkdag
    });

    const argon = plan.fillPlan.find((p) => p.product.includes("Argon 5.0"))!;
    const weldmix = plan.fillPlan.find((p) => p.product.includes("Weldmix 15"))!;

    // Donderdag 17 dec (idx 0): allebei vandaag al vullen zodat vanmiddag geladen kan worden voor vrijdag 18 dec
    expect(argon.perDay[0].date).toBe("2026-12-17");
    expect(argon.perDay[0].expectedDemand).toBe(0);
    expect(argon.perDay[0].leadTimeDemand).toBe(2);
    expect(argon.perDay[0].leadTimeTargetDate).toBe("2026-12-18");
    expect(argon.perDay[0].suggestedFill).toBe(2);
    // Vrijdag 18 dec (idx 1): staan gevuld klaar in beginvoorraad (2), niet nog eens op vrijdag vullen
    expect(argon.perDay[1].projectedStockBefore).toBe(2);
    expect(argon.perDay[1].expectedDemand).toBe(2);
    expect(argon.perDay[1].suggestedFill).toBe(0);

    // Weldmix 300 bar voor de vrijdagrit naar Tilburg wordt óók op donderdag in Emmen gevuld
    expect(weldmix.location).toBe("Emmen");
    expect(weldmix.perDay[0].suggestedFill).toBe(1);
    expect(weldmix.perDay[1].tilburgTransport).toBe(1);
    expect(weldmix.perDay[1].projectedStockBefore).toBe(1);
    expect(weldmix.perDay[1].suggestedFill).toBe(0);
  });

  it("ondersteunt doorlooptijden langer dan 2 werkdagen voor zowel cilinders als bundels zonder lopende productie dubbel te tellen", () => {
    const donderdag = new Date(2026, 11, 17); // idx 0=do 17, 1=vr 18, 2=ma 21, 3=di 22, 4=wo 23
    const menggasCilinder = makeInput({
      key: "menggas-cil",
      location: "Tilburg",
      product: "5%H2 + 10%CO2 in N2 in Cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      isBundle: false,
      packSize: 1,
      startStock: 0,
      weekdayTotals12w: [0, 6 * 12, 2 * 12, 0, 0], // 6 cil. op dinsdag (idx 3), 2 cil. op woensdag (idx 4)
      customerSchedules: [],
    });
    const rackCilinder = makeInput({
      key: "argon-rek-3wd",
      location: "Emmen",
      product: "Argon 5.0 in Cylinders 300bar",
      packageType: "Cylinders 300 Bar",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      isBundle: false,
      packSize: 1,
      startStock: 0,
      weekdayTotals12w: [0, 5 * 12, 4 * 12, 0, 0], // 5 cil. op di (idx 3) + 4 cil. op wo (idx 4) -> 1 rek van 16 dekt beide!
      customerSchedules: [],
    });

    const leadTimeConfig = {
      defaultDays: 1,
      overrides: {
        [buildLeadTimeKey(menggasCilinder)]: 3,
        [buildLeadTimeKey(rackCilinder)]: 3,
      },
    };

    const plan = computeFillPlan([menggasCilinder, rackCilinder], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: donderdag,
      leadTimeConfig,
    });

    const menggas = plan.fillPlan.find((p) => p.product.includes("5%H2"))!;
    expect(menggas.leadTimeDays).toBe(3);
    // Donderdag (idx 0) kijkt 3 werkdagen vooruit t/m dinsdag (idx 3: vraag 6) -> start vandaag 6 cil.
    expect(menggas.perDay[0].suggestedFill).toBe(6);
    expect(menggas.perDay[0].leadTimeTargetDate).toBe("2026-12-22");
    // Vrijdag (idx 1): 6 zijn in productie; woensdag (idx 4: vraag 2) komt erbij -> alleen 2 extra opstarten, niet opnieuw 6!
    expect(menggas.perDay[1].inProductionBefore).toBe(6);
    expect(menggas.perDay[1].suggestedFill).toBe(2);
    // Maandag (idx 2): 8 in productie, aan eind van maandag zijn de 6 van donderdag klaar voor dinsdagochtend
    expect(menggas.perDay[2].inProductionBefore).toBe(8);
    expect(menggas.perDay[2].suggestedFill).toBe(0);
    expect(menggas.perDay[3].projectedStockBefore).toBe(6);

    // Vulrekcilinder met 3 werkdagen doorlooptijd: 1 rek van 16 op donderdag dekt zowel dinsdag (5) als woensdag (4)
    const argonRek = plan.fillPlan.find((p) => p.product.includes("Argon 5.0"))!;
    expect(argonRek.perDay[0].suggestedFill).toBe(16);
    expect(argonRek.perDay[1].suggestedFill).toBe(0);
  });

  it("neemt reeds in Afname (afzet) aanwezige toekomstige leverdagen mee en vervroegt ze met de doorlooptijd", () => {
    const donderdag = new Date(2026, 11, 17);
    const pakketMetAfzetOrder = makeInput({
      key: "weldmix-order",
      location: "Emmen",
      product: "Weldmix 15 in Bundles",
      packageType: "Bundles",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 1 * 16, // 1 bundel op voorraad
      weekdayTotals12w: [0, 0, 0, 0, 1 * 16 * 12], // historisch gem. maar 1 bundel op vrijdag
      customerSchedules: [],
      scheduledDemandByDate: {
        "2026-12-18": 4 * 16, // 4 bundels voor morgen in Afname -> netto 3 tekort om vandaag te vullen!
      },
    });

    const plan = computeFillPlan([pakketMetAfzetOrder], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "weekday_avg",
      today: donderdag,
      leadTimeConfig: DEFAULT_LEAD_TIME_CONFIG,
    });

    expect(plan.fillPlan[0].perDay[0].leadTimeDemand).toBe(4);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(3);
    expect(plan.fillPlan[0].perDay[1].expectedDemand).toBe(4);
    expect(plan.fillPlan[0].perDay[1].suggestedFill).toBe(0);
  });

  it("stapelt achterstallige klantintervallen niet op op de eerste werkdag (maandag)", () => {
    const zondag = new Date(2026, 11, 20); // zo 20 dec 2026 -> dag 0 is ma 21 dec
    const ademLuchtBundel = makeInput({
      key: "ademlucht-emmen-800",
      location: "Emmen",
      product: "Adem Lucht in Bundles",
      packageType: "Bundles",
      capacityPerUnit: 50,
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 7 * 16, // 7 bundels op voorraad
      weekdayTotals12w: [12 * 16, 12 * 16, 0, 0, 0], // normaal ~1 bundel op ma en di
      weekdayBuckets12w: [
        new Array(12).fill(16),
        new Array(12).fill(16),
        new Array(12).fill(0),
        new Array(12).fill(0),
        new Array(12).fill(0),
      ],
      customerSchedules: [
        {
          customerName: "Klant A (over tijd)",
          lastDeliveryDate: new Date(2026, 10, 1), // +28 dagen = 29 nov (verlopen)
          medianInterval: 28,
          avgAmount: 32, // 2 bundels
          deliveryCount: 3,
        },
        {
          customerName: "Klant B (over tijd)",
          lastDeliveryDate: new Date(2026, 9, 25), // +35 dagen = 29 nov (verlopen)
          medianInterval: 35,
          avgAmount: 48, // 3 bundels
          deliveryCount: 3,
        },
      ],
    });

    const plan = computeFillPlan([ademLuchtBundel], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today: zondag,
      leadTimeConfig: DEFAULT_LEAD_TIME_CONFIG,
    });

    expect(plan.fillPlan[0].perDay[0].expectedDemand).toBe(1);
    expect(plan.fillPlan[0].perDay[0].leadTimeDemand).toBe(1);
    expect(plan.fillPlan[0].perDay[0].suggestedFill).toBe(0);
  });

  it("telt dezelfde klant met kort interval over een weekend nooit dubbel op maandag", () => {
    const zaterdag = new Date(2026, 11, 19); // za 19 dec -> dag 0 is ma 21 dec
    const input = makeInput({
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 0, 0],
      customerSchedules: [
        {
          customerName: "Dagelijkse Klant",
          lastDeliveryDate: new Date(2026, 11, 18), // vr 18 dec; za/zo/ma vallen alle drie <= ma 21 dec
          medianInterval: 1,
          avgAmount: 5,
          deliveryCount: 10,
        },
      ],
    });

    const plan = computeFillPlan([input], {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "customer_interval",
      today: zaterdag,
    });

    expect(plan.fillPlan[0].perDay[0].expectedDemand).toBe(5);
    expect(plan.fillPlan[0].perDay[1].expectedDemand).toBe(5);
  });

  it("behandelt Zuurstof 3.5 bundels altijd als 200 bar en koppelt een 300bar-label uit Afname aan dezelfde 200 bar bundelvoorraad", () => {
    const o2Bundle300 = {
      location: "Tilburg",
      product: "Zuurstof 3.5 in bundles 300bar",
      packageType: "Bundel 300 Bar ",
      capacityPerUnit: 800,
      displayCapacityLiters: 800,
      isBundle: true,
    };
    const o2Bundle200 = {
      location: "Tilburg",
      product: "Zuurstof 3.5 in Bundles",
      packageType: "Bundles",
      capacityPerUnit: 800,
      displayCapacityLiters: 800,
      isBundle: true,
    };

    expect(is300BarProduct(o2Bundle300)).toBe(false);
    expect(detectFillPlanPressure(o2Bundle300)).toBe(200);
    expect(formatPackageBadge(o2Bundle300)).toBe("800 L bundel");
    expect(buildSpecificMinStockKey(o2Bundle300)).toBe(buildSpecificMinStockKey(o2Bundle200));

    // Andere echte 300 bar bundels (zoals Argon 5.0) blijven ongewijzigd 300 bar
    expect(
      is300BarProduct({
        product: "Argon 5.0 in Bundles 300bar",
        packageType: "Bundel 300 Bar",
        isBundle: true,
      }),
    ).toBe(true);
  });
});
