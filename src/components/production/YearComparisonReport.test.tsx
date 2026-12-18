import "@/test/access/browserStubs";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { YearComparisonReport } from "./YearComparisonReport";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: async (_fn: string, args?: { p_from?: string }) => {
      const is2026 = Boolean(args?.p_from?.startsWith("2026"));
      return {
        error: null,
        data: is2026
          ? [
              { Datum: "2026-02-10", Locatie: "SOL Emmen", Product: "Zuurstof Medicinaal", Capaciteit: 2, Aantal: 40, Klant: "UMCG" },
              { Datum: "2026-02-12", Locatie: "SOL Emmen", Product: "Argon 5.0", Capaciteit: 50, Aantal: 100, Klant: "Metaal BV" },
            ]
          : [
              { Datum: "2025-02-10", Locatie: "SOL Emmen", Product: "Zuurstof Medicinaal", Capaciteit: 2, Aantal: 30, Klant: "UMCG" },
              { Datum: "2025-02-12", Locatie: "SOL Emmen", Product: "Argon 5.0", Capaciteit: 50, Aantal: 80, Klant: "Metaal BV" },
            ],
      };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
    }),
  },
}));

vi.mock("@/lib/api", () => ({
  api: {
    gasTypes: {
      getAllIncludingInactive: async () => [
        { id: "uuid-1", name: "Zuurstof Medicinaal", color: "#004B86", is_digital: false, is_external: false },
        { id: "uuid-2", name: "Argon 5.0", color: "#289AAB", is_digital: false, is_external: false },
      ],
    },
    reports: {
      getMonthlyOrderTotals: async () => [],
    },
  },
}));

vi.mock("./CumulativeYearChart", () => ({ CumulativeYearChart: () => null }));
vi.mock("./CumulativeGasTypeChart", () => ({ CumulativeGasTypeChart: () => null }));
vi.mock("recharts", () => {
  const passthrough = ({ children }: { children?: React.ReactNode }) => children;
  return {
    ResponsiveContainer: passthrough,
    BarChart: passthrough,
    Bar: () => null,
    LineChart: passthrough,
    Line: () => null,
    AreaChart: passthrough,
    Area: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Legend: () => null,
    ReferenceLine: () => null,
    Cell: () => null,
  };
});

describe("YearComparisonReport filters", () => {
  it("toont T/m vandaag naast Heel jaar en filtert Totaal daadwerkelijk op gekozen cilindergrootte (zoals 2L) met actieve chip en wis-knop", async () => {
    render(<YearComparisonReport periodYear={2026} periodYtd={true} />);

    // Beide bereik-keuzes zijn direct zichtbaar
    const scopeGroup = await screen.findByRole("group", { name: "Vergelijkingsbereik" });
    expect(within(scopeGroup).getByRole("button", { name: "T/m vandaag" })).toHaveAttribute("aria-pressed", "true");
    expect(within(scopeGroup).getByRole("button", { name: "Heel jaar" })).toHaveAttribute("aria-pressed", "false");

    // Ongefilterd totaal in 2026 = 40 + 100 = 140
    expect(screen.getByText("140")).toBeInTheDocument();

    // Kies cilindergrootte 2L -> Totaal werkt direct bij naar 40 (t.o.v. 30 in 2025) en toont actieve chip + wis-knop
    fireEvent.click(screen.getByRole("combobox", { name: "Filter op cilindergrootte" }));
    fireEvent.click(await screen.findByText("2L"));

    expect(await screen.findByText("Inhoud: 2L")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Alle filters wissen \(1\)/ })).toBeInTheDocument();
    expect(screen.queryByText("140")).not.toBeInTheDocument();
    expect(screen.getAllByText("40").length).toBeGreaterThan(0);

    // Alle filters wissen herstelt direct 140
    fireEvent.click(screen.getByRole("button", { name: /Alle filters wissen \(1\)/ }));
    expect(await screen.findByText("140")).toBeInTheDocument();
  });
});
