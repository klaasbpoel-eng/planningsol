import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const db = vi.hoisted(() => ({
  picks: new Set<string>(), failRead: false, failWrite: false,
  writes: [] as Array<{ planning_id: string; picked_by: string }>,
  reads: [] as number[],
  planningReads: [] as number[],
  planningRows: [
    { id: "a", Datum: "2026-12-13", Klant: "Klant A", Chauffeur: "Chauffeur A", Aantal: "1", Omschrijving: "Zuurstof", Artikelnummer: "100" },
    { id: "b", Datum: "2026-12-13", Klant: "Klant B", Chauffeur: "Chauffeur B", Aantal: "2", Omschrijving: "Argon", Artikelnummer: "200" },
  ] as Array<Record<string, unknown>>,
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  const query: any = {
    select: () => query,
    order: () => query,
    range: async (from: number, to: number) => {
      if (table === "PlanningRamses") {
        db.planningReads.push(from);
        return { data: db.planningRows.slice(from, to + 1), error: null };
      }
      db.reads.push(from);
      return { data: [...db.picks].slice(from, to + 1).map(planning_id => ({ planning_id })), error: db.failRead ? new Error("read failed") : null };
    },
    upsert: async (row: { planning_id: string; picked_by: string }) => {
      db.writes.push(row);
      if (db.failWrite) return { error: new Error("write failed") };
      db.picks.add(row.planning_id);
      return { error: null };
    },
    delete: () => ({ eq: async (_key: string, id: string) => {
      if (db.failWrite) return { error: new Error("write failed") };
      db.picks.delete(id);
      return { error: null };
    } }),
  };
  if (table !== "PlanningRamses" && table !== "PlanningRamsesPicks") throw new Error("Unexpected table");
  return query;
} } }));
vi.mock("@/components/auth/ProtectedRoute", () => ({ ProtectedRoute: ({ children }: any) => children({ user: { id: "picker", email: "picker@example.test" }, role: "operator", isAdmin: false }) }));
vi.mock("@/components/layout/PageLayout", () => ({ PageLayout: ({ children }: any) => <main>{children}</main> }));
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

import OrderPickingPage from "./OrderPickingPage";

function openPage(driver = "Chauffeur A", dag = "2026-12-13") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const result = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/orderpicken?dag=${dag}&weergave=chauffeur&chauffeur=${encodeURIComponent(driver)}`]}><OrderPickingPage /></MemoryRouter></QueryClientProvider>);
  return { ...result, client };
}

beforeEach(() => {
  window.localStorage.clear();
  db.picks.clear();
  db.failRead = false;
  db.failWrite = false;
  db.writes = [];
  db.reads = [];
  db.planningReads = [];
  db.planningRows = [
    { id: "a", Datum: "2026-12-13", Klant: "Klant A", Chauffeur: "Chauffeur A", Aantal: "1", Omschrijving: "Zuurstof", Artikelnummer: "100" },
    { id: "b", Datum: "2026-12-13", Klant: "Klant B", Chauffeur: "Chauffeur B", Aantal: "2", Omschrijving: "Argon", Artikelnummer: "200" },
  ];
});
afterEach(cleanup);

describe("opgeslagen orders per chauffeur", () => {
  it("bewaart een pick, leest hem na opnieuw openen en houdt de andere chauffeur ongepickt", async () => {
    const first = openPage();
    const order = await screen.findByRole("button", { name: "1× Zuurstof" });
    fireEvent.click(order);
    await waitFor(() => expect(db.picks.has("a")).toBe(true));
    expect(db.writes).toEqual([{ planning_id: "a", picked_by: "picker" }]);
    await screen.findByText("Pickstatus opgeslagen.");
    first.unmount(); first.client.clear();

    const second = openPage();
    expect(await screen.findByRole("button", { name: "1× Zuurstof (gepickt)" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: /^Chauffeur B$/ }));
    expect(await screen.findByRole("button", { name: "2× Argon" })).toHaveAttribute("aria-pressed", "false");
    second.unmount(); second.client.clear();
  });

  it("bewaart ook het ongedaan maken van een pick", async () => {
    db.picks.add("a");
    const first = openPage();
    fireEvent.click(await screen.findByRole("button", { name: "1× Zuurstof (gepickt)" }));
    await waitFor(() => expect(db.picks.has("a")).toBe(false));
    await screen.findByText("Pickstatus opgeslagen.");
    first.unmount(); first.client.clear();
    openPage();
    expect(await screen.findByRole("button", { name: "1× Zuurstof" })).toHaveAttribute("aria-pressed", "false");
  });

  it("toont een mislukte opslag niet als gepickt", async () => {
    db.failWrite = true;
    openPage();
    fireEvent.click(await screen.findByRole("button", { name: "1× Zuurstof" }));
    await screen.findByText("Niet opgeslagen. Probeer de order opnieuw af te vinken.");
    expect(db.picks.has("a")).toBe(false);
    expect(screen.getByRole("button", { name: "1× Zuurstof" })).toHaveAttribute("aria-pressed", "false");
  });

  it("blokkeert afvinken als opgeslagen picks niet geladen kunnen worden", async () => {
    db.failRead = true;
    openPage();
    expect(await screen.findByRole("button", { name: "1× Zuurstof" })).toBeDisabled();
    expect(db.writes).toEqual([]);
  });

  it("leest ook picks voorbij de eerste 500 opgeslagen orders", async () => {
    for (let i = 0; i < 500; i++) db.picks.add(`old-${i}`);
    db.picks.add("a");
    openPage();
    expect(await screen.findByRole("button", { name: "1× Zuurstof (gepickt)" })).toHaveAttribute("aria-pressed", "true");
    expect(db.reads).toEqual([0, 500]);
  });

  it("laadt ook PlanningRamses voorbij 1000 regels en navigeert via de pijl van vr 18 dec naar ma 21 dec", async () => {
    db.planningRows = [
      { id: "dec21", Datum: "2026-12-21", Klant: "Broshuis B.V.", Chauffeur: "Chauffeur 1", Aantal: "2", Omschrijving: "Pakket Acetyleen", Artikelnummer: "260700" },
      ...Array.from({ length: 1005 }, (_, i) => ({
        id: `old-${i}`,
        Datum: "2026-12-18",
        Klant: "Klant Oud",
        Chauffeur: "Chauffeur 1",
        Aantal: "1",
        Omschrijving: "Zuurstof",
        Artikelnummer: "100",
      })),
    ];
    openPage("Chauffeur 1", "2026-12-18");
    const nextBtn = await screen.findByRole("button", { name: "Volgende dag" });
    expect(nextBtn).not.toBeDisabled();
    fireEvent.click(nextBtn);
    expect(await screen.findByLabelText("Kies uitleverdatum")).toHaveValue("2026-12-21");
    expect(await screen.findByRole("button", { name: "2× Pakket Acetyleen" })).toBeInTheDocument();
    expect(db.planningReads).toEqual([0, 1000]);
  });

  it("behoudt gepickte orders nadat PlanningRamses opnieuw is gesynchroniseerd met nieuwe id's", async () => {
    // 1. Eerste sync: regel oud-1 wordt gepickt
    db.planningRows = [
      { id: "oud-1", Datum: "2026-12-21", Klant: "Broshuis B.V.", Chauffeur: "Chauffeur 1", Aantal: "2", Omschrijving: "Pakket Acetyleen", Artikelnummer: "260700", created_at: "2026-12-18T08:00:00Z" },
    ];
    const first = openPage("Chauffeur 1", "2026-12-21");
    fireEvent.click(await screen.findByRole("button", { name: "2× Pakket Acetyleen" }));
    await waitFor(() => expect(db.picks.has("oud-1")).toBe(true));
    first.unmount(); first.client.clear();

    // 2. Her-sync (append): nieuwe rij nieuw-1 met nieuwere created_at toegevoegd
    db.planningRows = [
      { id: "nieuw-1", Datum: "2026-12-21", Klant: "Broshuis B.V.", Chauffeur: "Chauffeur 1", Aantal: "2", Omschrijving: "Pakket Acetyleen", Artikelnummer: "260700", created_at: "2026-12-18T10:00:00Z" },
      { id: "oud-1", Datum: "2026-12-21", Klant: "Broshuis B.V.", Chauffeur: "Chauffeur 1", Aantal: "2", Omschrijving: "Pakket Acetyleen", Artikelnummer: "260700", created_at: "2026-12-18T08:00:00Z" },
    ];
    const second = openPage("Chauffeur 1", "2026-12-21");
    expect(await screen.findByRole("button", { name: "2× Pakket Acetyleen (gepickt)" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(db.picks.has("nieuw-1")).toBe(true));
    second.unmount(); second.client.clear();

    // 3. Volledige her-sync (truncate + herimport): oude rijen én picks zijn gewist, toch hersteld via backup
    db.picks.clear();
    db.planningRows = [
      { id: "vers-1", Datum: "2026-12-21", Klant: "Broshuis B.V.", Chauffeur: "Chauffeur 1", Aantal: "2", Omschrijving: "Pakket Acetyleen", Artikelnummer: "260700", created_at: "2026-12-18T11:00:00Z" },
    ];
    const third = openPage("Chauffeur 1", "2026-12-21");
    expect(await screen.findByRole("button", { name: "2× Pakket Acetyleen (gepickt)" })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(db.picks.has("vers-1")).toBe(true));
    third.unmount(); third.client.clear();
  });
});