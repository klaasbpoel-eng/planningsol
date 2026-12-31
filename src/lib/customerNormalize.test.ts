import { beforeEach, describe, expect, it } from "vitest";
import {
  buildCustomerMovement,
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
    expect(classifyReportCustomer("SOL Nederland Emmen [Eigendom]")).toBe("intern");
    expect(classifyReportCustomer("SOL Spa")).toBe("intern");
    expect(classifyReportCustomer("SOL FRANCE sucursal en España")).toBe("intern");
    expect(classifyReportCustomer("SOL")).toBe("intern");
    expect(classifyReportCustomer("D01 Depot Emmen")).toBe("intern");

    expect(classifyReportCustomer("Overige Klanten")).toBe("verzamel");
    expect(classifyReportCustomer("")).toBe("verzamel");
    expect(classifyReportCustomer(null)).toBe("verzamel");

    expect(classifyReportCustomer("VIVISOL NL")).toBe("extern");
    expect(isExternalCommercialCustomer("Boiten Techniek VOF")).toBe(true);
    expect(isExternalCommercialCustomer("SOL Nederland B.V.")).toBe(false);
  });

  it("berekent klantbeweging op genormaliseerde namen en herkent vestigingsverschuivingen", () => {
    const res = buildCustomerMovement({
      current: [
        { name: "Voets Handelsmaatschappij", cylinders: 632, topProducts: ["Argon 4.8"] },
        { name: "Gashandel H de Vries en Zn.", cylinders: 533 },
        { name: "SOL Spa", cylinders: 6 },
      ],
      previous: [
        { name: "Gashandel H. de Vries & Zn", cylinders: 2887 },
        { name: "Medidis BV", cylinders: 53, topProducts: ["Zuurstof"] },
        { name: "Las & Snijtechniek Nederland BV", cylinders: 11 },
        { name: "SOL Nederland Emmen [Eigendom]", cylinders: 2 },
      ],
      otherLocationLabel: "Tilburg",
      otherLocationCurrent: [{ name: "Medidis BV", cylinders: 145 }],
      otherLocationPrevious: [],
    });

    expect(res.newCustomers.map((c) => c.name)).toEqual(["Voets Handelsmaatschappij"]);
    expect(res.totalNewCylinders).toBe(632);

    // Spelling variant matched as returning (not lost + new)
    expect(res.returningCustomers).toHaveLength(1);
    expect(res.returningCustomers[0]).toMatchObject({
      cylindersPrev: 2887,
      cylindersCurrent: 533,
      delta: -2354,
    });

    // SOL entities excluded from lost & new
    expect(res.lostCustomers.map((c) => c.name)).toEqual(["Medidis BV", "Las & Snijtechniek Nederland BV"]);
    expect(res.shiftedLostCount).toBe(1);
    expect(res.lostCustomers[0].otherLocationNote).toContain("Actief in Tilburg");
    expect(res.lostCustomers[1].otherLocationNote).toBeUndefined();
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
