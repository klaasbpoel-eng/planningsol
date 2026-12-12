import { describe, expect, it } from "vitest";
import { REPORT_TABS, reportUsesSharedPeriod, resolveReportTab } from "./reportPresentation";

describe("rapporten in het tabblad Rapportage", () => {
  it("biedt de zeven rapporten in de afgesproken volgorde", () => {
    expect(REPORT_TABS.map((tab) => tab.label)).toEqual([
      "Overzicht", "Maandrapport", "Jaarrapport", "Jaarvergelijking", "Locaties", "Producten", "Klanten",
    ]);
  });
  it("gebruikt de gedeelde periode alleen voor Overzicht en Klanten", () => {
    expect(REPORT_TABS.filter((tab) => reportUsesSharedPeriod(tab.value)).map((tab) => tab.label)).toEqual(["Overzicht", "Klanten"]);
  });
  it("opent het Overzicht bij een onbekend of ontbrekend rapport in het webadres", () => {
    expect(resolveReportTab(null)).toBe("overzicht");
    expect(resolveReportTab("bestaat-niet")).toBe("overzicht");
    expect(resolveReportTab("jaarvergelijking")).toBe("jaarvergelijking");
  });
});
