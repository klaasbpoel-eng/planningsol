import { describe, expect, it } from "vitest";
import { computeFillPlan, type FillPlanProductInput } from "./fillPlanning";
import { DEFAULT_LEAD_TIME_CONFIG } from "./fillPlanLeadTime";
import { computeDailyFillPlan, dailyFillLocations, dailyFillLink, dailyFillWorkDates } from "./dailyFillPlan";

export const fillInput = (location: string, stock: number, bundle = false): FillPlanProductInput => ({
  key: `${location}-${bundle}`, product: bundle ? "Stikstof bundel" : "Argon", packageType: bundle ? "Bundels" : "Cilinders",
  location, capacityPerUnit: 50, displayCapacityLiters: bundle ? 600 : 50, isBundle: bundle, packSize: bundle ? 12 : 1,
  startStock: stock, weekdayTotals12w: Array(5).fill(120), customerSchedules: [],
});
const today = new Date("2026-12-14T12:00:00");
const inputs = [fillInput("Emmen", 0), fillInput("Emmen", 0, true), fillInput("Tilburg", 1000)];

describe("Vuladvies in de dagplanning", () => {
  it("gebruikt dezelfde dagcijfers als de standaard vulplanning", () => {
    const plan = computeDailyFillPlan(inputs, today);
    const original = computeFillPlan(inputs, { horizonDays: 5, safetyBuffer: 0, safetyBufferMode: "units", method: "ewma_seasonal", today });
    expect(plan.fillPlanByDay.slice(0, 5)).toEqual(original.fillPlanByDay);

    const planWithLeadTime = computeDailyFillPlan(inputs, today, undefined, DEFAULT_LEAD_TIME_CONFIG);
    const originalWithLeadTime = computeFillPlan(inputs, {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
      today,
      leadTimeConfig: DEFAULT_LEAD_TIME_CONFIG,
    });
    expect(planWithLeadTime.fillPlanByDay.slice(0, 5)).toEqual(originalWithLeadTime.fillPlanByDay);
  });
  it("gebruikt uitsluitend eigen voorraad en houdt cilinders en bundels apart", () => {
    const summaries = dailyFillLocations(computeDailyFillPlan(inputs, today), "2026-12-14", "Alle");
    expect(summaries.map((entry) => entry.location)).toEqual(["Emmen", "Tilburg"]);
    expect(summaries[0].stock.cylinders).toBe(0);
    expect(summaries[0].fill.cylinders).toBeGreaterThan(0);
    expect(summaries[0].fill.bundles).toBeGreaterThan(0);
    expect(summaries[1].stock.cylinders).toBe(1000);
    expect(summaries[1].fill.cylinders).toBe(0);
  });
  it("filtert op vestiging en kiest alleen dagen waarop vulling nodig is", () => {
    const plan = computeDailyFillPlan(inputs, today);
    expect(dailyFillLocations(plan, "2026-12-14", "Tilburg").map((entry) => entry.location)).toEqual(["Tilburg"]);
    expect(dailyFillWorkDates(plan, "Emmen")).toContain("2026-12-14");
    expect(dailyFillWorkDates(plan, "Tilburg")).not.toContain("2026-12-14");
  });
  it("vervangt een dag zonder advies niet door een andere datum", () => {
    const plan = computeDailyFillPlan(inputs, today);
    expect(dailyFillLocations(plan, "2026-12-12", "Alle")).toEqual([]);
    expect(dailyFillLocations(plan, "2027-03-01", "Alle")).toEqual([]);
  });
  it("opent dezelfde dag en vestiging met de gebruikte horizon", () => {
    const link = new URL(dailyFillLink("2026-12-15", "Tilburg"), "https://example.test");
    expect(link.pathname).toBe("/productie");
    expect(Object.fromEntries(link.searchParams)).toMatchObject({ tab: "vulplanning", vul_dag: "2026-12-15", vul_locatie: "Tilburg", vul_periode: "15" });
  });
});