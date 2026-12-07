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

describe("omgevingsvergunning toetsingsmodel", () => {
  it("telt Vergunde_Max_Kg nooit dubbel als meerdere ERP-regels naar dezelfde Handelsnaam mappen", () => {
    const model = buildPermitComplianceModel({
      hoofdRows: [
        {
          Handelsnaam: "Zuurstof",
          UN_Nummer: "UN 1072",
          ADR_Klasse: "2.2 (Oxiderend)",
          Liters: 5000,
          Totaal_Kg: 1430,
          Vergunde_Max_Kg: 6500,
        },
        {
          Handelsnaam: "Zuurstof",
          UN_Nummer: "UN 1072",
          ADR_Klasse: "2.2 (Oxiderend)",
          Liters: 10000,
          Totaal_Kg: 2860,
          Vergunde_Max_Kg: 6500,
        },
      ],
      cilinderRows: [
        { CdContentType: "O2", Capacity: 50, Aantal: 200, Liters: 10000, Kg: 2860 },
        { CdContentType: "Zuurstof Medicinaal", Capacity: 10, Aantal: 500, Liters: 5000, Kg: 1430 },
      ],
      medischRows: [
        {
          CdContentType: "Zuurstof Medicinaal",
          Capacity: 10,
          Aantal: 500,
          Liters: 5000,
          Kg: 1430,
          CdUseDestination: "M",
        },
      ],
    });

    expect(model.substances).toHaveLength(1);
    const zuurstof = model.substances[0];
    expect(zuurstof.actueelKg).toBe(4290);
    expect(zuurstof.vergundMaxKg).toBe(6500);
    expect(zuurstof.remainingKg).toBe(2210);
    expect(zuurstof.totalCylinders).toBe(700);
    expect(zuurstof.medicalCylinders).toBe(500);
    expect(zuurstof.industrialCylinders).toBe(200);
    expect(zuurstof.status).toBe("ok");
  });

  it("signaleert overschrijding (>100%) en sorteert hoogste benutting bovenaan", () => {
    const model = buildPermitComplianceModel({
      hoofdRows: [
        {
          Handelsnaam: "Argon",
          UN_Nummer: "UN 1006",
          ADR_Klasse: "2.2 (Inert)",
          Liters: 4000,
          Totaal_Kg: 1456,
          Vergunde_Max_Kg: 6000,
        },
        {
          Handelsnaam: "Acetyleen",
          UN_Nummer: "UN 1001",
          ADR_Klasse: "2.1 (Brandbaar)",
          Liters: 12000,
          Totaal_Kg: 2220,
          Vergunde_Max_Kg: 2000,
        },
      ],
      cilinderRows: [],
      medischRows: [],
    });

    expect(model.overallStatus).toBe("exceeded");
    expect(model.substances[0].handelsnaam).toBe("Acetyleen");
    expect(model.substances[0].status).toBe("exceeded");
    expect(model.substances[0].remainingKg).toBe(-220);
    expect(model.totals.exceededCount).toBe(1);
  });

  it("classificeert Synthetische Lucht niet per ongeluk als Helium door 'he' in de naam", () => {
    expect(classifyCdContentType("Synthetische Lucht").handelsnaam).toBe("Synthetische Lucht");
    expect(classifyCdContentType("HE").handelsnaam).toBe("Helium");
  });
});

describe("OmgevingsvergunningView component", () => {
  beforeEach(() => {
    mockSupabaseData.hoofd = [
      {
        Locatie: "SOL Nederland-Tilburg",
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
        Locatie: "SOL Nederland-Tilburg",
        Handelsnaam: "Zuurstof",
        CdContentType: "O2 MED",
        Capacity: 10,
        Aantal: 300,
        Liters: 3000,
        Kg: 858,
      },
      {
        Locatie: "SOL Nederland-Tilburg",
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
        Locatie: "SOL Nederland-Tilburg",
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

  it("toont de vergunningstoets en klapt de cilinder- en medische onderbouwing open", async () => {
    render(
      <MemoryRouter>
        <OmgevingsvergunningView location="all" isAdmin={true} />
      </MemoryRouter>
    );

    expect(await screen.findByText("Toetsing Omgevingsvergunning")).toBeInTheDocument();
    expect(screen.getByText("Volledig conform vergunning")).toBeInTheDocument();
    expect(screen.getByText("Zuurstof")).toBeInTheDocument();
    expect(screen.getByText("waarvan 300 med.")).toBeInTheDocument();

    // Klik op de Zuurstof-rij om de cilindermatrix (Tabel 2 + Tabel 3) open te klappen
    fireEvent.click(screen.getByText("Zuurstof"));

    expect(await screen.findByText("O2 MED")).toBeInTheDocument();
    expect(screen.getByText("O2 TECH")).toBeInTheDocument();
    expect(screen.getByText("300 med.")).toBeInTheDocument();
  });
});
