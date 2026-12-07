import "@/test/access/browserStubs";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import {
  buildPermitComplianceModel,
  classifyCdContentType,
  type VoorraadGemeenteCilinderRow,
  type VoorraadGemeenteMedischRow,
  type VoorraadGemeenteRow,
} from "./omgevingsvergunning";

const mockSupabaseData = vi.hoisted(() => ({
  hoofd: [] as VoorraadGemeenteRow[],
  cilinders: [] as VoorraadGemeenteCilinderRow[],
  medisch: [] as VoorraadGemeenteMedischRow[],
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const resolveRows = () => {
      if (table === "Voorraad_Gemeente") return mockSupabaseData.hoofd;
      if (table === "Voorraad_Gemeente_Cilinders") return mockSupabaseData.cilinders;
      if (table === "Voorraad_Gemeente_Cilinders_Medisch") return mockSupabaseData.medisch;
      return [];
    };

    const chain: Record<string, any> = {};
    chain.select = () => chain;
    chain.eq = () => chain;
    chain.range = () => Promise.resolve({ data: resolveRows(), error: null });
    chain.maybeSingle = () => Promise.resolve({ data: null, error: null });
    return chain;
  };

  return {
    supabase: { from },
  };
});

import { OmgevingsvergunningView } from "@/components/safety/OmgevingsvergunningView";

describe("omgevingsvergunning Gemeente Emmen (zaaknr. 97809, 28-03-2014)", () => {
  it("past de wettelijke limieten uit besluit 97809 toe (Waterstof 175 kg, Zuurstof 6.350 kg cil. / 37.350 kg totaal, MXI vrijgesteld)", () => {
    const model = buildPermitComplianceModel({
      hoofdRows: [
        {
          Handelsnaam: "Zuurstof",
          UN_Nummer: "UN 1072",
          ADR_Klasse: "2.2 (Oxiderend)",
          Liters: 17361,
          Totaal_Kg: 4965.25,
          Vergunde_Max_Kg: 6500, // Oude SQL-waarde wordt genegeerd t.g.v. besluit 97809
        },
        {
          Handelsnaam: "Waterstof",
          UN_Nummer: "UN 1049",
          ADR_Klasse: "2.1 (Brandbaar)",
          Liters: 1120,
          Totaal_Kg: 20.16,
          Vergunde_Max_Kg: 10000, // Oude SQL-fallback wordt gecorrigeerd naar 175 kg
        },
        {
          Handelsnaam: "Lachgas",
          UN_Nummer: "UN 1070",
          ADR_Klasse: "2.2 (Oxiderend)",
          Liters: 108,
          Totaal_Kg: 81,
          Vergunde_Max_Kg: 10000, // Wordt 1.000 kg (38.350 - 37.350)
        },
        {
          Handelsnaam: "MXI",
          UN_Nummer: "UN 1956",
          ADR_Klasse: "2.2 (Inert)",
          Liters: 50195,
          Totaal_Kg: 50195,
          Vergunde_Max_Kg: 10000, // Inert ADR 2.2: vrijgesteld, geen valse overschrijding
        },
      ],
      cilinderRows: [
        { CdContentType: "O2", Capacity: 50, Aantal: 200, Liters: 10000, Kg: 2860 },
        { CdContentType: "O2", Capacity: 10, Aantal: 736, Liters: 7361, Kg: 2105.25 },
      ],
      medischRows: [
        {
          CdContentType: "O2",
          Capacity: 10,
          Aantal: 500,
          Liters: 5000,
          Kg: 1430,
          CdUseDestination: "M",
        },
      ],
      oxygenMode: "cylinders_only",
    });

    expect(model.overallStatus).toBe("ok");
    expect(model.totals.exceededCount).toBe(0);

    const zuurstof = model.substances.find((s) => s.handelsnaam === "Zuurstof")!;
    expect(zuurstof.vergundMaxKg).toBe(6350);
    expect(zuurstof.actueelKg).toBe(4965.25);
    expect(zuurstof.medicalCylinders).toBe(500);

    const waterstof = model.substances.find((s) => s.handelsnaam === "Waterstof")!;
    expect(waterstof.vergundMaxKg).toBe(175);
    expect(waterstof.remainingKg).toBeCloseTo(154.84, 2);

    const lachgas = model.substances.find((s) => s.handelsnaam === "Lachgas")!;
    expect(lachgas.vergundMaxKg).toBe(1000);

    const mxi = model.substances.find((s) => s.handelsnaam === "MXI")!;
    expect(mxi.vergundMaxKg).toBeNull();
    expect(mxi.status).toBe("exempt");

    // In bulk-modus wordt 31.000 kg (6t tank + 25t auto) opgeteld tegen 37.350 kg Zuurstof en 38.350 kg Oxiderend
    const bulkModel = buildPermitComplianceModel({
      hoofdRows: [{ Handelsnaam: "Zuurstof", Liters: 17361, Totaal_Kg: 4965.25 }],
      cilinderRows: [],
      medischRows: [],
      oxygenMode: "including_bulk",
    });
    const zuurstofCat = bulkModel.permitCategories.find((c) => c.id === "cat-zuurstof")!;
    expect(zuurstofCat.vergundMaxKg).toBe(37350);
    expect(zuurstofCat.actueelKg).toBe(35965.25);
  });

  it("signaleert overschrijding (>100%) op een vergunningsplichtig gas zoals Acetyleen (> 2.000 kg)", () => {
    const model = buildPermitComplianceModel({
      hoofdRows: [
        {
          Handelsnaam: "Acetyleen",
          UN_Nummer: "UN 1001",
          ADR_Klasse: "2.1 (Brandbaar)",
          Liters: 12000,
          Totaal_Kg: 2220,
        },
      ],
      cilinderRows: [],
      medischRows: [],
    });

    expect(model.overallStatus).toBe("exceeded");
    expect(model.substances[0].handelsnaam).toBe("Acetyleen");
    expect(model.substances[0].vergundMaxKg).toBe(2000);
    expect(model.substances[0].remainingKg).toBe(-220);
  });

  it("classificeert Synthetische Lucht niet als Helium en MXF als brandbaar menggas (4.275 kg)", () => {
    expect(classifyCdContentType("Synthetische Lucht").handelsnaam).toBe("Synthetische Lucht");
    expect(classifyCdContentType("HE").handelsnaam).toBe("Helium");
    expect(classifyCdContentType("MXF").defaultVergundMaxKg).toBe(4275);
    expect(classifyCdContentType("MXF").isRegulatedHazardous).toBe(true);
  });
});

describe("OmgevingsvergunningView component", () => {
  beforeEach(() => {
    mockSupabaseData.hoofd = [
      {
        Locatie: "warehouse distribution gas NLE NTG-Depot NTG Emmen",
        Handelsnaam: "Zuurstof",
        UN_Nummer: "UN 1072",
        ADR_Klasse: "2.2 (Oxiderend)",
        Liters: 15000,
        Totaal_Kg: 4290,
        Vergunde_Max_Kg: 6500,
      },
    ];
    mockSupabaseData.cilinders = [
      {
        Locatie: "warehouse distribution gas NLE NTG-Depot NTG Emmen",
        Handelsnaam: "Zuurstof",
        CdContentType: "O2 MED",
        Capacity: 10,
        Aantal: 300,
        Liters: 3000,
        Kg: 858,
      },
      {
        Locatie: "warehouse distribution gas NLE NTG-Depot NTG Emmen",
        Handelsnaam: "Zuurstof",
        CdContentType: "O2 TECH",
        Capacity: 50,
        Aantal: 240,
        Liters: 12000,
        Kg: 3432,
      },
    ];
    mockSupabaseData.medisch = [
      {
        Locatie: "warehouse distribution gas NLE NTG-Depot NTG Emmen",
        Handelsnaam: "Zuurstof",
        CdContentType: "O2 MED",
        Capacity: 10,
        Aantal: 300,
        Liters: 3000,
        Kg: 858,
        CdUseDestination: "M",
      },
    ];
  });

  it("toont de vergunningstoets van Gemeente Emmen (Zaaknr. 97809), schakelt bulkmodus en klapt cilinderopbouw open", async () => {
    render(
      <MemoryRouter>
        <OmgevingsvergunningView location="all" isAdmin={true} />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Toetsing Omgevingsvergunning — Gemeente Emmen/i)
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Zaaknr\. 97809/i).length).toBeGreaterThan(0);
    expect(screen.getByText("waarvan 300 med.")).toBeInTheDocument();

    // Klik op Zuurstof in de stoffentabel om de cilindermatrix open te klappen
    const zuurstofCells = screen.getAllByText("Zuurstof");
    fireEvent.click(zuurstofCells[zuurstofCells.length - 1]);

    expect(await screen.findByText("O2 MED")).toBeInTheDocument();
    expect(screen.getByText("O2 TECH")).toBeInTheDocument();

    // Schakel naar Totaal incl. tank & bulkauto (37.350 kg)
    fireEvent.click(
      screen.getByRole("button", { name: /Totaal incl\. tank & bulkauto \(37\.350 kg\)/i })
    );
    expect(screen.getAllByText(/37\.350 kg/i).length).toBeGreaterThan(0);
  });
});
