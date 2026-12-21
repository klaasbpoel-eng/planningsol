import "@/test/access/browserStubs";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  buildVulwachtrijExportPayload,
  detectFillingPressure,
  filterAndSortFillings,
  GasCylinderPlanning,
  hasPressureBadge,
  isBundleFilling,
  normalizePackageCylinderCount,
  type CylinderFilling,
} from "./GasCylinderPlanning";

const xlsxMocks = vi.hoisted(() => ({
  writeFile: vi.fn(),
  book_new: vi.fn(() => ({ Sheets: {}, SheetNames: [] })),
  json_to_sheet: vi.fn((rows: unknown[]) => ({ rows })),
  book_append_sheet: vi.fn(),
}));

vi.mock("xlsx", () => ({
  utils: {
    book_new: xlsxMocks.book_new,
    json_to_sheet: xlsxMocks.json_to_sheet,
    book_append_sheet: xlsxMocks.book_append_sheet,
  },
  writeFile: xlsxMocks.writeFile,
}));

const currentYear = new Date().getFullYear();
const currentMonth = new Date().getMonth() + 1;
const padMonth = String(currentMonth).padStart(2, "0");

const mockRows = vi.hoisted(() => [
  {
    id: "r1",
    Jaar: new Date().getFullYear(),
    Datum: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-09T00:00:00.000Z`,
    Locatie: "SOL Nederland-Depot Emmen",
    Product: "Weldmix 15",
    Capaciteit: 600,
    Aantal: 12,
    Klant: "Gasco",
    Druk: 200,
  },
  {
    id: "r1b",
    Jaar: new Date().getFullYear(),
    Datum: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-09T00:00:00.000Z`,
    Locatie: "SOL Nederland-Depot Emmen",
    Product: "Argon 5.0",
    Capaciteit: 800,
    Aantal: 16,
    Klant: "SOL Nederland B.V.",
    Druk: 300,
  },
  {
    id: "r2",
    Jaar: new Date().getFullYear(),
    Datum: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-09T00:00:00.000Z`,
    Locatie: "SOL Nederland-Depot Emmen",
    Product: "Zuurstof Medicinaal Gasv. SOL",
    Capaciteit: 2,
    Aantal: 28,
    Klant: "VIVISOL NL",
    Druk: 200,
  },
  {
    id: "r2b",
    Jaar: new Date().getFullYear(),
    Datum: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-09T00:00:00.000Z`,
    Locatie: "SOL Nederland-Depot Emmen",
    Product: "Zuurstof Medicinaal Vloeib. SOL",
    Capaciteit: 240,
    Aantal: 1,
    Klant: "VIVISOL NL",
    Druk: 200,
  },
  {
    id: "r3",
    Jaar: new Date().getFullYear(),
    Datum: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-08T00:00:00.000Z`,
    Locatie: "SOL Nederland-Tilburg",
    Product: "Argon 4.8",
    Capaciteit: 50,
    Aantal: 10,
    Klant: "Gasco",
    Druk: 200,
  },
]);

vi.mock("@/integrations/supabase/client", () => {
  const from = () => {
    let isHead = false;
    const chain: Record<string, any> = {};
    chain.select = (_cols: string, opts?: { head?: boolean }) => {
      isHead = Boolean(opts?.head);
      return chain;
    };
    chain.gte = () => chain;
    chain.lt = () => chain;
    chain.eq = () => chain;
    chain.order = () => chain;
    chain.range = () => Promise.resolve({ data: mockRows, error: null });
    chain.then = (onFulfilled: any, onRejected: any) =>
      Promise.resolve(
        isHead ? { count: mockRows.length, error: null } : { data: mockRows, error: null }
      ).then(onFulfilled, onRejected);
    return chain;
  };
  return { supabase: { from } };
});

describe("Vulwachtrij filter- en Excel-exportlogica", () => {
  const sampleFillings: CylinderFilling[] = [
    {
      id: "1",
      customer_name: "Gasco",
      gas_type: "Weldmix 15",
      cylinder_count: 12,
      cylinder_size: 600,
      scheduled_date: `${currentYear}-${padMonth}-09`,
      location: "sol_emmen",
    },
    {
      id: "2",
      customer_name: "Gasco",
      gas_type: "Weldmix 15",
      cylinder_count: 36,
      cylinder_size: 10,
      scheduled_date: `${currentYear}-${padMonth}-09`,
      location: "sol_emmen",
    },
    {
      id: "3",
      customer_name: "VIVISOL NL",
      gas_type: "Zuurstof Medicinaal",
      cylinder_count: 28,
      cylinder_size: 2,
      scheduled_date: `${currentYear}-${padMonth}-08`,
      location: "sol_emmen",
    },
    {
      id: "4",
      customer_name: "Gasco",
      gas_type: "Weldmix 15",
      cylinder_count: 15,
      cylinder_size: 600,
      scheduled_date: `${currentYear}-${padMonth}-09`,
      location: "sol_tilburg",
    },
  ];

  it("filtert op locatie, klant, product en capaciteit en behoudt de gekozen sortering", () => {
    const result = filterAndSortFillings(sampleFillings, {
      locationTab: "sol_emmen",
      monthFilter: currentMonth,
      customerFilter: "Gasco",
      productFilter: "weldmix",
      capacityFilter: "all",
      sortColumn: "cylinder_count",
      sortDirection: "desc",
    });

    expect(result).toHaveLength(2);
    expect(result[0].cylinder_count).toBe(36);
    expect(result[1].cylinder_count).toBe(12);

    const only600L = filterAndSortFillings(sampleFillings, {
      locationTab: "sol_emmen",
      monthFilter: currentMonth,
      customerFilter: "Gasco",
      productFilter: "weldmix",
      capacityFilter: "600",
      sortColumn: "cylinder_count",
      sortDirection: "desc",
    });
    expect(only600L).toHaveLength(1);
    expect(only600L[0].cylinder_size).toBe(600);
  });

  it("bouwt een Excel-payload met alle gefilterde rijen (ook boven 100 zichtbare rijen) en filterbestandsnaam", () => {
    const manyRows: CylinderFilling[] = Array.from({ length: 145 }, (_, idx) => ({
      id: `b-${idx}`,
      customer_name: "Gasco",
      gas_type: "Weldmix 15",
      cylinder_count: 2,
      cylinder_size: 50,
      scheduled_date: "2026-12-09",
      location: "sol_emmen",
    }));

    const payload = buildVulwachtrijExportPayload(manyRows, {
      locationTab: "sol_emmen",
      periodLabel: "December 2026",
      yearFilter: 2026,
      monthFilter: 12,
      customerFilter: "Gasco",
      productFilter: "Weldmix",
      capacityFilter: "50",
      sortColumn: "scheduled_date",
      sortDirection: "desc",
      exportedAt: new Date("2026-12-09T15:15:00Z"),
    });

    expect(payload.fileName).toBe("Vulwachtrij_SOL_Emmen_2026-12_Gasco_Weldmix_50L.xlsx");
    expect(payload.dataRows).toHaveLength(145);
    expect(payload.dataRows[0]).toEqual({
      Datum: "09-12-2026",
      Locatie: "SOL Emmen",
      Klant: "Gasco",
      Product: "Weldmix 15",
      Aantal: 2,
      "Capaciteit (L)": 50,
      "Totaal Volume (L)": 100,
    });
    expect(payload.productBreakdownRows[0]).toEqual({
      Product: "Weldmix 15",
      Regels: 145,
      Cilinders: 290,
      "Totaal Volume (L)": 14500,
    });
  });

  it("rekent pakketaantallen (zoals 4 of 7 pakketten van 600L = 12x50L, of 800L = 16x50L) om naar losse cilinders zonder cryogene tanks aan te passen", () => {
    expect(normalizePackageCylinderCount("Weldmix 98C2", 600, 4)).toBe(48);
    expect(normalizePackageCylinderCount("Weldmix 15", 600, 4)).toBe(48);
    expect(normalizePackageCylinderCount("Weldmix 18", 600, 7)).toBe(84);
    expect(normalizePackageCylinderCount("Kooldioxide Industrieel", 600, 12)).toBe(12);
    expect(normalizePackageCylinderCount("Kooldioxide Koeltechnisch", 480, 2)).toBe(24);
    expect(normalizePackageCylinderCount("4% Etheen in N2", 800, 1)).toBe(16);
    expect(normalizePackageCylinderCount("Weldmix 18", 800, 2)).toBe(32);
    expect(normalizePackageCylinderCount("Kooldioxide Koeltechnisch", 800, 12)).toBe(12);
    expect(normalizePackageCylinderCount("Stikstof 5.0", 800, 16)).toBe(16);
    // Cryogene 600 L tanks en droogijs blijven ongewijzigd
    expect(normalizePackageCylinderCount("Zuurstof Medicinaal Vloeib. SOL", 600, 2)).toBe(2);
    expect(normalizePackageCylinderCount("Droogijs pellets voeding", 360, 2)).toBe(2);
  });

  beforeEach(() => {
    xlsxMocks.writeFile.mockClear();
    xlsxMocks.json_to_sheet.mockClear();
  });

  it("exporteert vanuit de Vulwachtrij-UI alleen de gefilterde selectie naar Excel", async () => {
    render(<GasCylinderPlanning location="sol_emmen" />);

    expect(await screen.findByText("Weldmix 15")).toBeInTheDocument();
    expect(screen.getByText("Zuurstof Medicinaal Gasv. SOL")).toBeInTheDocument();

    // Filter op product 'Weldmix' -> aantal zakt van 2 (Emmen) naar 1
    fireEvent.change(screen.getByPlaceholderText("Filter..."), {
      target: { value: "Weldmix" },
    });

    expect(screen.queryByText("Zuurstof Medicinaal Gasv. SOL")).not.toBeInTheDocument();

    const excelBtn = screen.getByTitle(
      "Download de huidige gefilterde selectie als Excel-bestand (.xlsx)"
    );
    fireEvent.click(excelBtn);

    await waitFor(() => expect(xlsxMocks.writeFile).toHaveBeenCalledTimes(1));
    const exportedMainSheetRows = xlsxMocks.json_to_sheet.mock.calls[0][0] as any[];
    expect(exportedMainSheetRows).toHaveLength(1);
    expect(exportedMainSheetRows[0].Product).toBe("Weldmix 15");
    expect(exportedMainSheetRows[0].Klant).toBe("Gasco");
  });

  it("herkent druk (200/300 bar) en toont badges bij bundels en losse cilinders, maar niet bij vloeibaar/droogijs", async () => {
    expect(isBundleFilling("Argon 5.0", 800)).toBe(true);
    expect(isBundleFilling("Weldmix 15", 600)).toBe(true);
    expect(isBundleFilling("Zuurstof", 50)).toBe(false);
    expect(isBundleFilling("Zuurstof Medicinaal Vloeib. SOL", 600)).toBe(false);

    expect(hasPressureBadge("Zuurstof")).toBe(true);
    expect(hasPressureBadge("Zuurstof Medicinaal Vloeib. SOL")).toBe(false);
    expect(hasPressureBadge("Droogijs pellets")).toBe(false);

    expect(detectFillingPressure("Argon 5.0", 300)).toBe(300);
    expect(detectFillingPressure("Weldmix 15", 200)).toBe(200);
    expect(detectFillingPressure("Zuurstof Medicinaal Gasv. SOL 300bar", null)).toBe(300);
    expect(detectFillingPressure("Argon 4.8", null)).toBeNull();

    render(<GasCylinderPlanning location="sol_emmen" />);

    expect(await screen.findByText("Argon 5.0")).toBeInTheDocument();
    // 200 bar op de 600 L Weldmix-bundel én de 2 L cilinder (niet op de 240 L vloeibare dewar), 300 bar op de 800 L Argon-bundel
    expect(screen.getAllByText("200 bar")).toHaveLength(2);
    expect(screen.getAllByText("300 bar")).toHaveLength(1);

    // Filter op "300 bar" toont alleen de 300 bar bundel
    fireEvent.change(screen.getByPlaceholderText("Filter..."), {
      target: { value: "300 bar" },
    });
    expect(screen.getByText("Argon 5.0")).toBeInTheDocument();
    expect(screen.queryByText("Weldmix 15")).not.toBeInTheDocument();
  });
});
