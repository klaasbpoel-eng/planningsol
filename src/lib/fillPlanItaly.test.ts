import { describe, it, expect } from "vitest";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  getEffectiveItalyKeys,
  isItalyOrderedProduct,
  isLikelySpecialMixture,
  normalizeItalyProductKey,
  parseItalyProductsConfig,
  serializeItalyProductsConfig,
} from "./fillPlanItaly";
import {
  computeFillPlan,
  filterFillPlan,
  type FillPlanProductInput,
} from "./fillPlanning";

const TODAY = new Date(2026, 11, 14);

function makeInput(
  product: string,
  location = "Emmen",
): FillPlanProductInput {
  return {
    key: `${product}__${location}`,
    product,
    packageType: "Cylinders",
    location,
    capacityPerUnit: 50,
    displayCapacityLiters: 50,
    isBundle: false,
    packSize: 1,
    startStock: 0,
    weekdayTotals12w: [24, 0, 0, 0, 0],
    customerSchedules: [],
  };
}

describe("fillPlanItaly", () => {
  it("markeert acetyleen standaard als besteld in Italië zolang geen lijst is opgeslagen", () => {
    expect(
      isItalyOrderedProduct("Acetyleen in Cylinders", DEFAULT_ITALY_PRODUCTS_CONFIG),
    ).toBe(true);
    expect(
      isItalyOrderedProduct("Argon 4.8 in Cylinders", DEFAULT_ITALY_PRODUCTS_CONFIG),
    ).toBe(false);
    expect(
      getEffectiveItalyKeys(
        ["Acetyleen in Cylinders", "Argon 4.8 in Cylinders"],
        DEFAULT_ITALY_PRODUCTS_CONFIG,
      ),
    ).toEqual(["acetyleen"]);
  });

  it("serialiseert en parset opgeslagen selecties inclusief speciale mengsels", () => {
    const raw = serializeItalyProductsConfig({
      initialized: true,
      products: [
        normalizeItalyProductKey("Acetyleen in Cylinders"),
        normalizeItalyProductKey("5%H2 + 10%CO2 in N2 in Cylinders"),
      ],
    });
    const parsed = parseItalyProductsConfig(raw);
    expect(parsed.initialized).toBe(true);
    expect(isItalyOrderedProduct("5%H2 + 10%CO2 in N2 in Cylinders", parsed)).toBe(true);
    expect(isItalyOrderedProduct("Acetyleen in Cylinders", parsed)).toBe(true);
    expect(isItalyOrderedProduct("Zuurstof in Cylinders", parsed)).toBe(false);

    expect(parseItalyProductsConfig("kapot{json")).toEqual(
      DEFAULT_ITALY_PRODUCTS_CONFIG,
    );
  });

  it("herkent speciale mengsels voor snelle filtering in het selectiescherm", () => {
    expect(isLikelySpecialMixture("5%H2 + 10%CO2 in N2 in Cylinders")).toBe(true);
    expect(isLikelySpecialMixture("C;ppm;5CO;300CO2;850Ar;b.N2O in cylinders")).toBe(true);
    expect(isLikelySpecialMixture("Acetyleen in Cylinders")).toBe(true);
    expect(isLikelySpecialMixture("Argon 4.8 in Cylinders")).toBe(false);
  });

  it("filtert eigen vulling, alles en alleen Italië-bestellingen in filterFillPlan", () => {
    const plan = computeFillPlan(
      [
        makeInput("Argon 4.8 in Cylinders"),
        makeInput("Acetyleen in Cylinders"),
        makeInput("5%H2 + 10%CO2 in N2 in Cylinders"),
      ],
      {
        horizonDays: 5,
        safetyBuffer: 0,
        safetyBufferMode: "units",
        method: "weekday_avg",
        today: TODAY,
      },
    );

    const config = parseItalyProductsConfig(
      serializeItalyProductsConfig({
        initialized: true,
        products: ["acetyleen", "5%h2 + 10%co2 in n2"],
      }),
    );

    const ownOnly = filterFillPlan(plan.fillPlan, plan.fillPlanByDay, {
      location: "Alle",
      search: "",
      packageFilter: "Alle",
      italyFilter: "exclude",
      italyConfig: config,
    });
    expect(ownOnly.fillPlan.map((p) => p.product)).toEqual(["Argon 4.8 in Cylinders"]);

    const italyOnly = filterFillPlan(plan.fillPlan, plan.fillPlanByDay, {
      location: "Alle",
      search: "",
      packageFilter: "Alle",
      italyFilter: "only",
      italyConfig: config,
    });
    expect(italyOnly.fillPlan.map((p) => p.product).sort()).toEqual([
      "5%H2 + 10%CO2 in N2 in Cylinders",
      "Acetyleen in Cylinders",
    ]);

    const all = filterFillPlan(plan.fillPlan, plan.fillPlanByDay, {
      location: "Alle",
      search: "",
      packageFilter: "Alle",
      italyFilter: "include",
      italyConfig: config,
    });
    expect(all.fillPlan).toHaveLength(3);
  });
});
