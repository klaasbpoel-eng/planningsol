import { beforeEach, describe, expect, it } from "vitest";
import {
  classifyReportCustomer,
  groupByCustomer,
  isExternalCommercialCustomer,
  normalizeKlant,
} from "./customerNormalize";
import {
  parseYearlyTargetsMap,
  readLocalYearlyTargets,
  YEARLY_TARGETS_LOCAL_KEY,
} from "@/hooks/useYearlyTargetsSetting";

describe("customerNormalize & classifyReportCustomer", () => {
  it("voegt spelvarianten en rechtsvormen samen", () => {
    expect(normalizeKlant("Gashandel H. de Vries & Zn. B.V.")).toBe(
      normalizeKlant("Gashandel H de Vries en Zn"),
    );
    const grouped = groupByCustomer(
      [
        { klant: "VIVISOL NL B.V.", qty: 120 },
        { klant: "Vivisol NL", qty: 40 },
      ],
      (r) => r.klant,
      (r) => r.qty,
    );
    expect(grouped.totals.get("vivisol nl")).toBe(160);
    expect(grouped.labels.get("vivisol nl")).toBe("VIVISOL NL B.V.");
  });

  it("classificeert intern, verzamel en externe klanten betrouwbaar", () => {
    expect(classifyReportCustomer("SOL Nederland B.V.")).toBe("intern");
    expect(classifyReportCustomer("SOL")).toBe("intern");
    expect(classifyReportCustomer("D01 Depot Emmen")).toBe("intern");

    expect(classifyReportCustomer("Overige Klanten")).toBe("verzamel");
    expect(classifyReportCustomer("")).toBe("verzamel");
    expect(classifyReportCustomer(null)).toBe("verzamel");

    expect(classifyReportCustomer("VIVISOL NL")).toBe("extern");
    expect(isExternalCommercialCustomer("Boiten Techniek VOF")).toBe(true);
    expect(isExternalCommercialCustomer("SOL Nederland B.V.")).toBe(false);
  });
});

describe("useYearlyTargetsSetting helpers", () => {
  beforeEach(() => {
    if (typeof window !== "undefined") {
      window.localStorage.clear();
    }
  });

  it("parset geldige jaardoelstellingen en negeert lege of ongeldige waarden", () => {
    const parsed = parseYearlyTargetsMap(
      JSON.stringify({
        "2026": { emmen: 105000.4, tilburg: "210000" },
        "2025": { emmen: 0, tilburg: 0 },
        invalid: { emmen: 500, tilburg: 500 },
      }),
    );
    expect(parsed).toEqual({
      "2026": { emmen: 105000, tilburg: 210000 },
    });
  });

  it("migreert oudere losse localStorage-sleutels automatisch", () => {
    const year = new Date().getFullYear();
    window.localStorage.setItem(
      `yearly-targets-${year}`,
      JSON.stringify({ emmen: 95000, tilburg: 195000 }),
    );
    expect(readLocalYearlyTargets()[String(year)]).toEqual({
      emmen: 95000,
      tilburg: 195000,
    });

    window.localStorage.setItem(
      YEARLY_TARGETS_LOCAL_KEY,
      JSON.stringify({ [String(year)]: { emmen: 110000, tilburg: 205000 } }),
    );
    expect(readLocalYearlyTargets()[String(year)]).toEqual({
      emmen: 110000,
      tilburg: 205000,
    });
  });
});
