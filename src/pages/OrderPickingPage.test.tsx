import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const db = vi.hoisted(() => ({
  picks: new Set<string>(), failRead: false, failWrite: false,
  writes: [] as Array<{ planning_id: string; picked_by: string }>,
  reads: [] as number[],
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (table: string) => {
  const query: any = {
    select: () => query,
    order: () => query,
    limit: async () => ({ data: [
      { id: "a", Datum: "2026-12-13", Klant: "Klant A", Chauffeur: "Chauffeur A", Aantal: "1", Omschrijving: "Zuurstof", Artikelnummer: "100" },
      { id: "b", Datum: "2026-12-13", Klant: "Klant B", Chauffeur: "Chauffeur B", Aantal: "2", Omschrijving: "Argon", Artikelnummer: "200" },
    ], error: null }),
    range: async (from: number, to: number) => {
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

function openPage(driver = "Chauffeur A") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const result = render(<QueryClientProvider client={client}><MemoryRouter initialEntries={[`/orderpicken?dag=2026-12-13&weergave=chauffeur&chauffeur=${encodeURIComponent(driver)}`]}><OrderPickingPage /></MemoryRouter></QueryClientProvider>);
  return { ...result, client };
}

beforeEach(() => { db.picks.clear(); db.failRead = false; db.failWrite = false; db.writes = []; db.reads = []; });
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
    fireEvent.click(screen.getByRole("button", { name: "Chauffeur B", exact: true }));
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
});