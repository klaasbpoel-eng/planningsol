import { describe, it, expect } from "vitest";
import { computeFillPlan, type FillPlanProductInput } from "./fillPlanning";
import {
  cleanFillProductName,
  coveredByStock,
  dayRangeLabel,
  detectFillPlanPressure,
  formatFillCalculationTooltip,
  formatFillReason,
  formatFillWorkParts,
  formatLiters,
  formatOutflowBreakdown,
  formatPackageBadge,
  formatTilburgDemandNote,
  groupByLocation,
  groupFillItemsByWork,
  shortageAfterDemand,
  summarizeByUnit,
  summarizeFillWork,
  summarizeLocations,
  totalExpectedOutflow,
  unitWord,
} from "./fillPlanPresentation";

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

  it("schoont productnamen op en maakt duidelijke maat-/verpakkingsbadges", () => {
    expect(cleanFillProductName("4% Etheen in N2 in Cyl")).toBe("4% Etheen in N2");
    expect(cleanFillProductName("Zuurstof Medicinaal Gasv. SOL in Cylinders integrated")).toBe("Zuurstof Medicinaal Gasv. SOL");
    expect(cleanFillProductName("Argon 5.0 in Cylinders 300bar")).toBe("Argon 5.0");
    expect(cleanFillProductName("Helium 5.0 300bar in cilinders")).toBe("Helium 5.0");
    expect(cleanFillProductName("Weldmix 8 in Bundles")).toBe("Weldmix 8");

    expect(formatPackageBadge({ product: "Argon 4.8 in Cylinders", packageType: "Cylinders 300 Bar", displayCapacityLiters: 50, isBundle: false })).toBe("50 L · 300 bar");
    expect(formatPackageBadge({ product: "Argon 4.8 in Cylinders", packageType: "Cylinders 300 Bar", displayCapacityLiters: 50, isBundle: false }, { omitPressure: true })).toBe("50 L");
    expect(formatPackageBadge({ product: "Zuurstof Medicinaal Gasv. SOL in Cylinders integrated", packageType: "Cylinders integrated 200 Bar", displayCapacityLiters: 10, isBundle: false })).toBe("10 L · geïntegreerd");
    expect(formatPackageBadge({ product: "Weldmix 8 in Bundles", packageType: "Bundles", displayCapacityLiters: 800, isBundle: true })).toBe("800 L bundel");

    expect(detectFillPlanPressure({ product: "Argon 5.0 in Bundles 300bar", packageType: "Bundel 300 Bar" })).toBe(300);
    expect(detectFillPlanPressure({ product: "Weldmix 15 in Bundles", packageType: "Bundles" })).toBe(200);
    expect(detectFillPlanPressure({ product: "Zuurstof", packageType: "Cylinders" })).toBe(200);
    expect(detectFillPlanPressure({ product: "Zuurstof Medicinaal Vloeib. SOL", packageType: "Dewar/Minibulk" })).toBeNull();

    expect(formatTilburgDemandNote({ expectedDemand: 60, localExpectedDemand: 20, tilburgTransport: 40 })).toBe(
      "20 Emmen + 40 rit Tilburg",
    );
    expect(formatTilburgDemandNote({ expectedDemand: 2, localExpectedDemand: 0, tilburgTransport: 2 })).toBe(
      "rit Tilburg",
    );
    expect(formatTilburgDemandNote({ expectedDemand: 15 })).toBeNull();
  });

  it("combineert verwachte uitgifte met vooruitvraag en geeft een duidelijke vloertaal-uitsplitsing en reden", () => {
    // 10 op maandag + 2 voor laden dinsdag => totaal 12 met korte uitsplitsing
    const oxygen10 = {
      currentStock: 0,
      projectedStockBefore: 0,
      expectedDemand: 10,
      leadTimeDays: 1,
      leadTimeDemand: 2,
      leadTimeTargetDate: "2026-12-22",
      safetyTarget: 9,
      shortage: 21,
    };
    expect(totalExpectedOutflow(oxygen10)).toBe(12);
    expect(formatOutflowBreakdown(oxygen10, "2026-12-21")).toBe("10 ma · 2 laden di 22 dec");
    expect(formatFillReason(oxygen10, "2026-12-21")).toEqual({
      label: "~12 uit (ma + di)",
      tone: "neutral",
    });
    expect(formatFillCalculationTooltip(oxygen10, "2026-12-21")).toBe(
      "Prognose (geen vaste orders): 10 ma + 2 laden di 22 dec + min. 9 − voorraad 0 = 21 tekort",
    );

    // 0 op maandag + 1 voor laden dinsdag => totaal 1, reden "~1 laden di"
    const airMed = {
      currentStock: 0,
      projectedStockBefore: 0,
      expectedDemand: 0,
      leadTimeDays: 1,
      leadTimeDemand: 1,
      leadTimeTargetDate: "2026-12-22",
      safetyTarget: 1,
      shortage: 2,
    };
    expect(totalExpectedOutflow(airMed)).toBe(1);
    expect(formatOutflowBreakdown(airMed, "2026-12-21")).toBe("Laden di 22 dec");
    expect(formatFillReason(airMed, "2026-12-21")).toEqual({
      label: "~1 laden di",
      tone: "blue",
    });

    // Voorraad 19, uitgifte 1, min 20 => Onder min. 20
    expect(
      formatFillReason(
        {
          currentStock: 19,
          projectedStockBefore: 19,
          expectedDemand: 1,
          safetyTarget: 20,
        },
        "2026-12-21",
      ),
    ).toEqual({ label: "Onder min. 20", tone: "amber" });

    // Rit Tilburg heeft prioriteit als duidelijke reden met aantal
    expect(
      formatFillReason(
        {
          currentStock: 10,
          projectedStockBefore: 10,
          expectedDemand: 26,
          tilburgTransport: 26,
          safetyTarget: 0,
        },
        "2026-12-21",
      ),
    ).toEqual({ label: "~26 (rit Tilburg)", tone: "blue" });
  });

  it("verdeelt vulwerk in vulrekken (×16 / ×60), losse cilinders en bundels/vloeibaar", () => {
    const sample = [
      { product: "Argon 4.8 in Cylinders", packageType: "Cylinders 300 Bar", capacityPerUnit: 50, displayCapacityLiters: 50, isBundle: false, fill: 32 },
      { product: "Zuurstof Medicinaal Gasv. SOL in Cylinders integrated", packageType: "Cylinders integrated 200 Bar", capacityPerUnit: 10, displayCapacityLiters: 10, isBundle: false, fill: 16 },
      { product: "Zuurstof Medicinaal Gasv. SOL 300bar in Cylinders integrated", packageType: "Cylinders 300 Bar Act. Gëint. Alu.", capacityPerUnit: 2, displayCapacityLiters: 2, isBundle: false, fill: 60 },
      { product: "4% Etheen in N2 in Cyl", packageType: "Cylinders", capacityPerUnit: 50, displayCapacityLiters: 50, isBundle: false, fill: 2 },
      { product: "Zuurstof in Cylinders", packageType: "Cylinders", capacityPerUnit: 10, displayCapacityLiters: 10, isBundle: false, fill: 9 },
      { product: "Weldmix 8 in Bundles", packageType: "Bundles", capacityPerUnit: 50, displayCapacityLiters: 800, isBundle: true, fill: 1 },
      { product: "Zuurstof Medicinaal Vloeib. SOL IN Dewar/Minibulk", packageType: "Dewar/Minibulk", capacityPerUnit: 240, displayCapacityLiters: 240, isBundle: false, fill: 1 },
    ];
    const groups = groupFillItemsByWork(sample, (i) => i.fill);
    expect(groups.map((g) => [g.key, g.title, g.subtotalLabel])).toEqual([
      ["racks", "Vulrekken (per 16 / 60)", "4 rekken · 108 cil."],
      ["loose", "Losse cilinders & speciaalgas", "11 cilinders"],
      ["bundles", "Bundels & vloeibaar", "1 bundel · 1 dewar"],
    ]);
    expect(formatFillWorkParts(summarizeFillWork(sample, (i) => i.fill), true)).toEqual([
      "4 rekken (108)",
      "11 losse cil.",
      "1 bundel",
      "1 dewar",
    ]);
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
      expect(emmen.fill).toMatchObject({ cylinders: 48, bundles: 10 });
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
      expect(emmen.stock.cylinders).toBe(11);
      expect(emmen.demand.cylinders).toBe(10);
      expect(emmen.fill).toMatchObject({ cylinders: 0, bundles: 2 });
      expect(tilburg.stock.cylinders).toBe(90);
      expect(tilburg.fill.cylinders).toBe(0);
    });
  });
});
