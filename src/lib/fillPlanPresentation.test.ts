import { describe, it, expect } from "vitest";
import { computeFillPlan, type FillPlanProductInput } from "./fillPlanning";
import { groupByLocation, summarizeLocations, summarizeByUnit, coveredByStock, shortageAfterDemand, dayRangeLabel, unitWord, formatLiters } from "./fillPlanPresentation";

describe("fillPlanPresentation", () => {
  it("telt cilinders en bundels apart", () => {
    const t = summarizeByUnit(
      [
        { isBundle: false, packSize: 1, n: 10 },
        { isBundle: true, packSize: 12, n: 2 },
      ],
      (i) => i.n
    );
    expect(t).toEqual({ cylinders: 10, bundles: 2, bundleCylinders: 24 });
  });
  it("gedekt door voorraad is vraag min vullen, nooit negatief", () => {
    expect(coveredByStock(1261, 991)).toBe(270);
    expect(coveredByStock(5, 8)).toBe(0);
  });
  it("tekort na vraag ten opzichte van bufferdoel", () => {
    expect(shortageAfterDemand({ projectedStockBefore: 19, expectedDemand: 60, safetyTarget: 0 })).toBe(41);
    expect(shortageAfterDemand({ projectedStockBefore: 10, expectedDemand: 3, safetyTarget: 2 })).toBe(0);
  });
  it("periodelabel", () => {
    expect(dayRangeLabel([{ date: "2026-11-30" }, { date: "2026-12-04" }])).toBe("ma 30 nov t/m vr 4 dec");
    expect(dayRangeLabel([])).toBe("");
  });
  it("eenheden en liters", () => {
    expect(unitWord(true, 1)).toBe("bundel");
    expect(unitWord(false, 3)).toBe("cilinders");
    expect(formatLiters(1200)).toBe("1.200 L");
  });

  describe("per vestiging", () => {
    const input = (
      location: string,
      product: string,
      startStock: number,
      perWeekday: number,
      isBundle = false,
    ): FillPlanProductInput => ({
      key: `${location}-${product}`,
      product,
      packageType: isBundle ? "Bundels" : "Cilinders",
      location,
      capacityPerUnit: 50,
      displayCapacityLiters: isBundle ? 800 : 50,
      isBundle,
      packSize: 1,
      startStock,
      weekdayTotals12w: Array(5).fill(perWeekday * 12),
      customerSchedules: [],
    });
    const { fillPlan, fillPlanByDay } = computeFillPlan(
      [
        input("Tilburg", "Argon", 100, 10),
        input("Emmen", "Argon", 5, 10),
        input("Emmen", "Stikstof bundel", 0, 2, true),
      ],
      {
        today: new Date("2026-12-14T12:00:00"),
        horizonDays: 5,
        method: "weekday_avg",
        safetyBuffer: 0,
        safetyBufferMode: "units",
      },
    );
    it("zet Emmen vóór Tilburg en houdt elke regel bij de eigen vestiging", () => {
      const groups = groupByLocation(fillPlan);
      expect(groups.map((g) => g.location)).toEqual(["Emmen", "Tilburg"]);
      expect(groups[1].items.map((i) => i.product)).toEqual(["Argon"]);
      expect(groupByLocation([{ location: "Overig" }, { location: "Tilburg" }]).map((g) => g.location)).toEqual(["Tilburg", "Overig"]);
    });
    it("geeft elke vestiging haar eigen voorraad, vraag en vuladvies over de periode", () => {
      const [emmen, tilburg] = summarizeLocations(fillPlan);
      expect(emmen.stock).toMatchObject({ cylinders: 5, bundles: 0 });
      expect(emmen.demand).toMatchObject({ cylinders: 50, bundles: 10 });
      expect(emmen.fill).toMatchObject({ cylinders: 45, bundles: 10 });
      expect(emmen.productsToFill).toBe(2);
      // De ruime voorraad in Tilburg dekt het tekort in Emmen niet af.
      expect(tilburg.stock.cylinders).toBe(100);
      expect(tilburg.demand.cylinders).toBe(50);
      expect(tilburg.fill.cylinders).toBe(0);
      expect(tilburg.productsToFill).toBe(0);
    });
    it("geeft per dag de beginvoorraad vóór de vraag van die dag", () => {
      const second = fillPlanByDay[1].date;
      const [emmen, tilburg] = summarizeLocations(fillPlan, second);
      expect(emmen.stock.cylinders).toBe(0);
      expect(emmen.demand.cylinders).toBe(10);
      expect(emmen.fill).toMatchObject({ cylinders: 10, bundles: 2 });
      expect(tilburg.stock.cylinders).toBe(90);
      expect(tilburg.fill.cylinders).toBe(0);
    });
  });
});
