import "@/test/access/browserStubs";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { ReactNode } from "react";
import { getPermissionsForRole } from "@/hooks/useUserPermissions";
import type { ProtectedRouteChildProps } from "@/components/auth/ProtectedRoute";

const mockDb = vi.hoisted(() => ({
  updates: [] as { table: string; payload: any; eqCol?: string; eqVal?: any }[],
  syncRows: [
    {
      query_id: "q-voorraad",
      name: "Voorraad",
      target_table: "Voorraad",
      updated_at: "2026-12-06T08:00:00Z",
      query_data: {
        id: "q-voorraad",
        name: "Voorraad",
        query: "SELECT * FROM dbo.Voorraad",
        targetTable: "Voorraad",
        primaryKey: "SyncID",
        autoSyncInterval: 15,
        syncStrategy: "hardSync",
        isPaused: false,
      },
    },
  ],
  tasks: [
    {
      id: "t-1",
      title: "Cilinders keuren hal B",
      due_date: "2026-12-10",
      status: "pending",
      priority: "high",
      assigned_to: "prof-jan",
      created_by: "u-admin",
      created_at: "2026-12-01T10:00:00Z",
      updated_at: "2026-12-01T10:00:00Z",
      type_id: "tt-1",
      series_id: null,
      start_time: "08:30:00",
      end_time: "11:00:00",
      notes: null,
    },
  ],
  profiles: [
    {
      id: "prof-jan",
      user_id: null,
      full_name: "Jan de Vries",
      email: "jan@solgroup.com",
      is_approved: true,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ],
  taskTypes: [
    {
      id: "tt-1",
      name: "Onderhoud",
      color: "#004B86",
      is_active: true,
      sort_order: 1,
      description: null,
      parent_id: null,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
  ],
  leaveBalanceQueries: [] as any[],
}));

vi.mock("@/components/auth/ProtectedRoute", () => ({
  ProtectedRoute: ({ children }: { children: (props: ProtectedRouteChildProps) => ReactNode }) =>
    children({
      user: { id: "u-admin", email: "admin@sol.nl" } as ProtectedRouteChildProps["user"],
      role: "admin",
      isAdmin: true,
      permissions: getPermissionsForRole("admin"),
      productionLocation: null,
      canViewAllLocations: true,
    }),
}));

vi.mock("@/components/layout/PageLayout", () => ({
  PageLayout: ({ title, children }: { title?: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock("@/integrations/supabase/client", () => {
  const from = (table: string) => {
    const resolveData = () => {
      if (table === "sql_sync_saved_queries") return { data: mockDb.syncRows, error: null };
      if (table === "tasks") return { data: mockDb.tasks, error: null };
      if (table === "profiles") return { data: mockDb.profiles, error: null };
      if (table === "task_types") return { data: mockDb.taskTypes, error: null };
      if (table === "employee_leave_balances") {
        mockDb.leaveBalanceQueries.push(table);
        return { data: [], error: null };
      }
      return { data: [], error: null };
    };

    const chain: Record<string, any> = {};
    chain.select = () => chain;
    chain.order = () => chain;
    chain.eq = () => chain;
    chain.update = (payload: any) => ({
      eq: (col: string, val: any) => {
        mockDb.updates.push({ table, payload, eqCol: col, eqVal: val });
        return Promise.resolve({ error: null });
      },
    });
    chain.then = (onFulfilled: any, onRejected: any) =>
      Promise.resolve(resolveData()).then(onFulfilled, onRejected);
    return chain;
  };

  return {
    supabase: {
      from,
      auth: { signOut: vi.fn(), getUser: vi.fn() },
    },
  };
});

import SqlSyncTasksPage from "@/pages/SqlSyncTasksPage";
import { EmployeeLeaveBalances } from "./EmployeeLeaveBalances";
import { TaskList } from "./TaskList";

describe("Beheer bugfixes", () => {
  beforeEach(() => {
    mockDb.updates = [];
    mockDb.leaveBalanceQueries = [];
  });

  it("leest autoSyncInterval, syncStrategy en isPaused uit de SQL Sync desktop-structuur en pauzeert correct", async () => {
    render(
      <MemoryRouter initialEntries={["/sync-instellingen"]}>
        <SqlSyncTasksPage />
      </MemoryRouter>
    );

    expect(await screen.findByText("Elke 15 min")).toBeInTheDocument();
    expect(screen.getByText("Hard Sync")).toBeInTheDocument();
    expect(screen.getByText("SyncID")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Actief"));

    await waitFor(() => expect(mockDb.updates.length).toBe(1));
    expect(mockDb.updates[0].payload.query_data).toMatchObject({
      autoSyncInterval: 15,
      isPaused: true,
      enabled: false,
    });
  });

  it("toont een duidelijke melding en doet geen ongeldige UUID-query als een medewerker geen inlogaccount heeft", () => {
    render(
      <EmployeeLeaveBalances
        employee={mockDb.profiles[0] as any}
        open={true}
        onOpenChange={() => {}}
      />
    );

    expect(screen.getByText("Nog geen inlogaccount gekoppeld")).toBeInTheDocument();
    expect(mockDb.leaveBalanceQueries).toHaveLength(0);
  });

  it("koppelt taken op profile.id en toont de taakomschrijving en tijdsduur", async () => {
    render(<TaskList />);

    expect(await screen.findByText("Cilinders keuren hal B")).toBeInTheDocument();
    expect(screen.getByText("Jan de Vries")).toBeInTheDocument();
    expect(screen.getByText(/08:30/)).toBeInTheDocument();
  });
});
