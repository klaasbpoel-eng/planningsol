import "@/test/access/browserStubs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { InventoryCountItem } from "@/lib/inventoryCount";

const state = vi.hoisted(() => ({
  role: "supervisor" as "admin" | "supervisor" | "operator" | "user",
  isAdmin: false,
  rows: [] as InventoryCountItem[],
  inserted: [] as Record<string, unknown>[],
  updated: [] as Array<{ id: string; patch: Record<string, unknown> }>,
  deleted: [] as string[],
  downloadExcelMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/lib/admin/exportExcel", () => ({
  downloadExcel: (...args: unknown[]) => state.downloadExcelMock(...args),
}));

vi.mock("@/components/auth/ProtectedRoute", () => ({
  ProtectedRoute: ({ children }: any) =>
    children({ user: { id: "user-1", email: "sup@sol.nl" }, role: state.role, isAdmin: state.isAdmin }),
}));

vi.mock("@/components/layout/PageLayout", () => ({
  PageLayout: ({ children, actions, headerActions, title }: any) => (
    <main>
      <h1>{title}</h1>
      <div>{actions ?? headerActions}</div>
      {children}
    </main>
  ),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      if (table === "storage_places" || table === "dry_ice_packaging") {
        const empty: any = {
          select: () => empty,
          eq: () => empty,
          order: async () => ({ data: [], error: null }),
        };
        return empty;
      }

      if (table !== "inventory_count_items") {
        throw new Error(`Unexpected table: ${table}`);
      }

      const query: any = {
        select: () => query,
        eq: () => query,
        order: () => query,
        range: async (from: number, to: number) => ({
          data: state.rows.slice(from, to + 1),
          error: null,
        }),
        insert: (payload: Record<string, unknown>) => {
          state.inserted.push(payload);
          const created = {
            id: `new-${state.inserted.length}`,
            created_at: "2026-12-31T10:00:00Z",
            updated_at: "2026-12-31T10:00:00Z",
            ...payload,
          } as InventoryCountItem;
          return {
            select: () => ({
              single: async () => {
                state.rows = [created, ...state.rows];
                return { data: created, error: null };
              },
            }),
          };
        },
        update: (patch: Record<string, unknown>) => ({
          eq: (_col: string, id: string) => {
            state.updated.push({ id, patch });
            return {
              select: () => ({
                single: async () => {
                  const existing = state.rows.find((r) => r.id === id);
                  const merged = { ...existing, ...patch } as InventoryCountItem;
                  state.rows = state.rows.map((r) => (r.id === id ? merged : r));
                  return { data: merged, error: null };
                },
              }),
            };
          },
        }),
        delete: () => ({
          eq: async (_col: string, id: string) => {
            state.deleted.push(id);
            state.rows = state.rows.filter((r) => r.id !== id);
            return { error: null };
          },
        }),
      };
      return query;
    },
  },
}));

import InventoryCountPage from "./InventoryCountPage";

function openPage(initialEntry = "/jaartelling?jaar=2026") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/jaartelling" element={<InventoryCountPage />} />
          <Route path="/" element={<p>Terug naar start</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  state.role = "supervisor";
  state.isAdmin = false;
  state.rows = [];
  state.inserted = [];
  state.updated = [];
  state.deleted = [];
  state.downloadExcelMock.mockClear();
});

afterEach(cleanup);

describe("InventoryCountPage", () => {
  it("stuurt operators en gewone gebruikers terug naar de startpagina", () => {
    state.role = "operator";
    state.isAdmin = false;
    openPage();
    expect(screen.getByText("Terug naar start")).toBeInTheDocument();
  });

  it("slaat een onbekende EPS-doos op voor SOL Emmen en onthoudt de zone", async () => {
    openPage();
    fireEvent.click(await screen.findByRole("combobox", { name: "Categorie" }));
    fireEvent.click(await screen.findByRole("option", { name: "EPS-doos" }));
    fireEvent.change(screen.getByLabelText("Tijdelijk stickerlabel"), { target: { value: "onb001" } });
    fireEvent.click(screen.getByRole("button", { name: "5×" }));
    fireEvent.change(screen.getByLabelText("Zone / opslagplek (Emmen)"), { target: { value: "Hal 2" } });
    fireEvent.change(screen.getByLabelText("Type verpakking"), { target: { value: "EPS 30L" } });
    fireEvent.click(screen.getByRole("button", { name: "Opslaan & volgende" }));

    await waitFor(() => expect(state.inserted).toHaveLength(1));
    expect(state.inserted[0]).toMatchObject({
      count_year: 2026,
      location: "sol_emmen",
      category: "eps_doos",
      quantity: 5,
      temp_label: "ONB001",
      zone: "Hal 2",
      packaging_type: "EPS 30L",
      counted_by_email: "sup@sol.nl",
    });

    // Zone blijft behouden voor het volgende item
    await waitFor(() => expect(screen.getByLabelText("Zone / opslagplek (Emmen)")).toHaveValue("Hal 2"));
    expect(screen.getByLabelText("Tijdelijk stickerlabel")).toHaveValue("");
  });

  it("waarschuwt bij een dubbele scan-code en blokkeert dubbel opslaan", async () => {
    state.rows = [
      {
        id: "existing-1",
        count_year: 2026,
        count_date: "2026-12-31",
        location: "sol_emmen",
        category: "cilinder",
        reason: "niet_in_erp",
        status: "nieuw",
        quantity: 1,
        scan_code: "SOL123",
        temp_label: null,
        zone: "Buitenrek",
        serial_number: null,
        owner_type: "onbekend",
        gas_description: null,
        capacity_label: null,
        inspection_date: null,
        packaging_type: null,
        has_wheels: null,
        condition: "onbekend",
        customer_imprint: null,
        notes: null,
        erp_reference: null,
        counted_by: "user-1",
        counted_by_email: "sup@sol.nl",
        resolved_by: null,
        resolved_at: null,
        created_at: "2026-12-31T08:00:00Z",
        updated_at: "2026-12-31T08:00:00Z",
      },
    ];

    openPage();
    fireEvent.change(await screen.findByLabelText("Scan-code / Barcode"), { target: { value: "sol123" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("Al geteld in 2026");

    fireEvent.click(screen.getByRole("button", { name: "Opslaan & volgende" }));
    expect(state.inserted).toHaveLength(0);
  });

  it("exporteert gefilterde items naar Excel via downloadExcel", async () => {
    state.rows = [
      {
        id: "item-1",
        count_year: 2026,
        count_date: "2026-12-31",
        location: "sol_emmen",
        category: "droogijscontainer",
        reason: "geen_label",
        status: "nieuw",
        quantity: 2,
        scan_code: null,
        temp_label: "ONB001",
        zone: "Laadperron",
        serial_number: null,
        owner_type: null,
        gas_description: null,
        capacity_label: null,
        inspection_date: null,
        packaging_type: "Kunststof 120L",
        has_wheels: true,
        condition: "goed",
        customer_imprint: null,
        notes: null,
        erp_reference: null,
        counted_by: "user-1",
        counted_by_email: "sup@sol.nl",
        resolved_by: null,
        resolved_at: null,
        created_at: "2026-12-31T08:00:00Z",
        updated_at: "2026-12-31T08:00:00Z",
      },
    ];

    openPage("/jaartelling?tab=overzicht&jaar=2026");
    const exportBtn = await screen.findByRole("button", { name: "Excel" });
    await waitFor(() => expect(exportBtn).not.toBeDisabled());
    fireEvent.click(exportBtn);

    await waitFor(() => expect(state.downloadExcelMock).toHaveBeenCalledTimes(1));
    expect(state.downloadExcelMock.mock.calls[0][0]).toBe("jaartelling-emmen-2026.xlsx");
    expect(state.downloadExcelMock.mock.calls[0][2]).toHaveLength(1);
    expect(state.downloadExcelMock.mock.calls[0][2][0]).toMatchObject({
      Locatie: "SOL Emmen",
      Categorie: "Droogijscontainer",
      Aantal: 2,
      Wielen: "Ja",
    });
  });
});
