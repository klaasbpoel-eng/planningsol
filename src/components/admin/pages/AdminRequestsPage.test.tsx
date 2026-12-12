import "@/test/access/browserStubs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const db = vi.hoisted(() => ({
  updates: [] as { id: string; status: string }[],
  failIds: new Set<string>(),
  requests: [] as Record<string, unknown>[],
}));

const request = (id: string, profile: string, start: string, end: string, status: string) => ({
  id, profile_id: profile, user_id: `u-${profile}`, start_date: start, end_date: end, status, type: "vacation", type_id: "vak", day_part: "full_day", reason: null, series_id: null,
  created_at: "2026-12-01T08:00:00Z", updated_at: "2026-12-01T08:00:00Z",
});

vi.mock("@/hooks/useUserPermissions", async (original) => ({
  ...(await original<typeof import("@/hooks/useUserPermissions")>()),
  useCurrentPermissions: () => ({ permissions: { canApproveRequests: true }, loading: false }),
}));
vi.mock("@/components/admin/RequestFormDialog", () => ({ RequestFormDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => {
  const tables: Record<string, () => unknown[]> = {
    time_off_requests: () => db.requests,
    profiles: () => [
      { id: "jan", user_id: "u-jan", full_name: "Jan de Vries", email: "jan@sol.nl", production_location: "sol_emmen" },
      { id: "piet", user_id: "u-piet", full_name: "Piet Bakker", email: "piet@sol.nl", production_location: "sol_emmen" },
      { id: "els", user_id: "u-els", full_name: "Els Smit", email: "els@sol.nl", production_location: "sol_tilburg" },
    ],
    time_off_types: () => [{ id: "vak", name: "Vakantie", color: "#336699", is_active: true }],
    employee_leave_balances: () => [{ id: "b1", user_id: "u-jan", type_id: "vak", year: 2026, annual_allowance: 25, carried_over: 2, used_days: 24 }],
  };
  const from = (table: string) => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "order", "eq", "not"]) chain[method] = () => chain;
    chain.update = (payload: { status: string }) => ({
      eq: (_col: string, id: string) => {
        if (db.failIds.has(id)) return Promise.resolve({ error: { message: "geweigerd" } });
        db.updates.push({ id, status: payload.status });
        const row = db.requests.find((r) => r.id === id);
        if (row) row.status = payload.status;
        return Promise.resolve({ error: null });
      },
    });
    chain.then = (ok: (v: unknown) => unknown, fail: (e: unknown) => unknown) =>
      Promise.resolve({ data: (tables[table]?.() ?? []).map((row) => ({ ...(row as object) })), error: null, count: 0 }).then(ok, fail);
    return chain;
  };
  return { supabase: { from } };
});

import { AdminRequestsPage } from "./AdminRequestsPage";

function renderPage(path = "/admin?tab=requests") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <AdminRequestsPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("Verlofaanvragen in Beheer", () => {
  beforeEach(() => {
    db.updates = [];
    db.failIds = new Set();
    db.requests = [
      request("r1", "jan", "2026-12-21", "2026-12-24", "pending"),
      request("r2", "piet", "2026-12-23", "2026-12-23", "pending"),
      request("r3", "els", "2026-12-22", "2026-12-23", "approved"),
    ];
  });

  it("opent op 'Te beoordelen' met aantallen per tabblad", async () => {
    renderPage();
    expect(await screen.findByText("Jan de Vries")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Te beoordelen/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /Goedgekeurd/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /Alles/ })).toHaveTextContent("3");
    expect(screen.queryByText("Els Smit", { selector: "span.font-semibold" })).not.toBeInTheDocument();
  });

  it("toont bij een aanvraag het saldo en wie dezelfde dagen al afwezig is", async () => {
    renderPage();
    const row = (await screen.findByText("Jan de Vries")).closest("li") as HTMLElement;
    // Recht 25 + meegenomen 2 − opgenomen 24 = 3 dagen, minder dan de 4 aangevraagde dagen.
    expect(within(row).getByText(/Saldo nu: 3 dagen — onvoldoende voor deze aanvraag/)).toBeInTheDocument();
    expect(within(row).getByText("Ook afwezig: Piet Bakker, Els Smit")).toBeInTheDocument();
  });

  it("keurt meerdere geselecteerde aanvragen in één keer goed", async () => {
    renderPage();
    await screen.findByText("Jan de Vries");
    fireEvent.click(screen.getByLabelText("Alles selecteren"));
    fireEvent.click(screen.getByRole("button", { name: "Goedkeuren (2)" }));
    await waitFor(() => expect(db.updates).toEqual([{ id: "r1", status: "approved" }, { id: "r2", status: "approved" }]));
    expect(await screen.findByText("Er staan geen verlofaanvragen open. Alles is beoordeeld.")).toBeInTheDocument();
  });

  it("laat een aanvraag staan als het opslaan mislukt", async () => {
    db.failIds.add("r2");
    renderPage();
    await screen.findByText("Jan de Vries");
    fireEvent.click(screen.getByLabelText("Alles selecteren"));
    fireEvent.click(screen.getByRole("button", { name: "Goedkeuren (2)" }));
    await waitFor(() => expect(db.updates).toEqual([{ id: "r1", status: "approved" }]));
    expect(await screen.findByText("Piet Bakker")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Jan de Vries")).not.toBeInTheDocument());
  });

  it("vraagt om bevestiging voordat meerdere aanvragen worden afgewezen", async () => {
    renderPage();
    await screen.findByText("Jan de Vries");
    fireEvent.click(screen.getByLabelText("Alles selecteren"));
    fireEvent.click(screen.getByRole("button", { name: "Afwijzen (2)" }));
    expect(db.updates).toEqual([]);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Afwijzen" }));
    await waitFor(() => expect(db.updates.map((u) => u.status)).toEqual(["rejected", "rejected"]));
  });
});
