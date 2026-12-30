import { describe, expect, it } from "vitest";
import { buildFillPriorityPrintHtml } from "./fillPriorityPdf";
import type { UrgencyFillItem } from "@/lib/fillPlanSurplusRack";

function makeItem(overrides: Partial<UrgencyFillItem> = {}): UrgencyFillItem {
  return {
    key: "emmen__zuurstof__50__cyl__std",
    fillMatchKey: "emmen__zuurstof__50__200",
    sharedFillVariantCount: 1,
    sharedProductionFills: 0,
    product: "Zuurstof Medicinaal Gasv. SOL",
    rawProduct: "Zuurstof Medicinaal Gasv. SOL in Cylinders",
    packageBadge: "10 L · geïntegreerd",
    packageDetail: "Cylinders integrated 200 Bar",
    family: "Zuurstof Medicinaal",
    packageType: "Cylinders integrated 200 Bar",
    location: "Emmen",
    capacityLiters: 10,
    pressure: "200",
    isBundle: false,
    rackSize: 16,
    stepSize: 16,
    stockNow: 0,
    extraFilledToday: 0,
    effectiveStock: 0,
    demand12w: 241.2,
    weeklyDemand: 20.1,
    dailyDemand: 2.87,
    workdayDailyDemand: 4.02,
    activeDays12w: 40,
    coverageDays: 0,
    coverageWorkdays: 0,
    coverageAfterOneStep: 5.6,
    urgencyLevel: "kritiek",
    eligible: true,
    ...overrides,
  };
}

describe("buildFillPriorityPrintHtml", () => {
  it("bouwt printklare HTML met alle zichtbare regels, filters en veilige HTML-escaping", () => {
    const html = buildFillPriorityPrintHtml({
      items: [
        makeItem(),
        makeItem({
          key: "emmen__arg__50__cyl__300",
          product: "Argon <5.0>",
          packageBadge: "50 L",
          packageDetail: null,
          pressure: "300",
          stockNow: 12,
          weeklyDemand: 8.5,
          coverageDays: 14.2,
          coverageAfterOneStep: 27.1,
          urgencyLevel: "krap",
        }),
      ],
      location: "Emmen",
      packageFilter: "Cilinders",
      urgencyFilter: "alle",
      search: "",
      counts: { kritiek: 1, krap: 1, let_op: 0, ok: 0 },
      generatedAt: new Date(2026, 11, 30, 6, 18),
    });

    expect(html).toContain("Vulprioriteit");
    expect(html).toContain("Emmen · Cilinders");
    expect(html).toContain("Zuurstof Medicinaal Gasv. SOL");
    expect(html).toContain("Cylinders integrated 200 Bar");
    expect(html).toContain("Argon &lt;5.0&gt;");
    expect(html).not.toContain("Argon <5.0>");
    expect(html).toContain("300 bar");
    expect(html).toContain("+16");
    expect(html).toContain("5,6 d");
  });
});
