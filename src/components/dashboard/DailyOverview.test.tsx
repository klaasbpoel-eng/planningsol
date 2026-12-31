import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  rows: {} as Record<string, Row[]>,
  fail: false,
  updates: [] as Array<{ table: string; id: string; patch: Row }>,
  fillInputs: [] as any[],
  canFill: true,
}));

const client = vi.hoisted(() => {
  const from = (table: string) => {
    const filters: Array<[string, string, any]> = [];
    let patch: Row | null = null;
    const run = () => {
      if (patch) {
        const id = filters.find(([op, col]) => op === "eq" && col === "id")?.[2];
        db.updates.push({ table, id, patch });
        (db.rows[table] ?? []).forEach((row) => { if (row.id === id) Object.assign(row, patch); });
        return { data: null, error: null };
      }
      if (db.fail && ["tasks", "dry_ice_orders", "ambulance_trips"].includes(table)) return { data: null, error: new Error("offline") };
      const data = (db.rows[table] ?? []).filter((row) => filters.every(([op, col, value]) =>
        op === "gte" ? row[col] >= value : op === "lte" ? row[col] <= value : op === "in" ? value.includes(row[col]) : row[col] === value));
      return { data: data.map((row) => ({ ...row })), error: null };
    };
    const query: any = {
      select: () => query, order: () => query,
      gte: (col: string, value: any) => (filters.push(["gte", col, value]), query),
      lte: (col: string, value: any) => (filters.push(["lte", col, value]), query),
      in: (col: string, value: any) => (filters.push(["in", col, value]), query),
      eq: (col: string, value: any) => (filters.push(["eq", col, value]), query),
      update: (value: Row) => ((patch = value), query),
      maybeSingle: async () => ({ data: run().data?.[0] ?? null, error: null }),
      single: async () => ({ data: run().data?.[0] ?? null, error: null }),
      then: (resolve: any, reject: any) => Promise.resolve(run()).then(resolve, reject),
    };
    return query;
  };
  const channel: any = { on: () => channel, subscribe: () => channel };
  return { from, channel: () => channel, removeChannel: () => {}, auth: { getSession: async () => ({ data: { session: { user: { id: "user-1" } } } }) } };
});

vi.mock("@/integrations/supabase/client", () => ({ supabase: client }));
vi.mock("@/lib/api", () => ({ getPrimarySupabaseClient: () => client }));
vi.mock("@/hooks/useUserPermissions", () => ({
  useUserPermissions: () => ({ isAdmin: db.canFill, productionLocation: null, permissions: { canViewKPIDashboard: db.canFill, canCreateOrders: true, canEditOrders: true, canManageOwnTimeOff: true, canApproveRequests: true } }),
}));
vi.mock("@/hooks/useLiveFillPlanData", () => ({
  useLiveFillPlanData: () => ({ data: { fillPlanInputs: db.fillInputs }, isLoading: false, isFetching: false, reload: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const Nothing = vi.hoisted(() => () => null);
vi.mock("@/components/calendar/DryIceOrderDialog", () => ({ DryIceOrderDialog: Nothing }));
vi.mock("@/components/calendar/AmbulanceTripDialog", () => ({ AmbulanceTripDialog: Nothing }));
vi.mock("@/components/calendar/CalendarItemDialog", () => ({ CalendarItemDialog: Nothing }));
vi.mock("@/components/calendar/CreateAmbulanceTripDialog", () => ({ CreateAmbulanceTripDialog: Nothing }));
vi.mock("@/components/calendar/CreateDryIceOrderCalendarDialog", () => ({ CreateDryIceOrderCalendarDialog: Nothing }));
vi.mock("@/components/calendar/CreateTaskDialog", () => ({ CreateTaskDialog: Nothing }));
vi.mock("@/components/calendar/CreateLeaveRequestDialog", () => ({ CreateLeaveRequestDialog: Nothing }));

import { DailyOverview } from "./DailyOverview";

const trip = (id: string, day: string, status = "pending") => ({
  id, scheduled_date: day, status, notes: null, series_id: null, model_5l: "any", created_at: "2026-11-01T08:00:00Z", updated_at: "2026-11-01T08:00:00Z",
  cylinders_2l_300_o2: 74, cylinders_2l_200_o2: 0, cylinders_5l_o2_integrated: 50, cylinders_1l_pindex_o2: 0,
  cylinders_10l_o2_integrated: 0, cylinders_5l_air_integrated: 0, cylinders_2l_air_integrated: 0,
  ambulance_trip_customers: Array.from({ length: 12 }, (_, i) => ({ customer_number: String(215236 + i), customer_name: `UMCG locatie ${i + 1}` })),
});
const ice = (id: string, day: string, customer: string, location: string, status = "pending") => ({
  id, scheduled_date: day, status, customer_name: customer, quantity_kg: 120, box_count: 1, notes: null, parent_order_id: null,
  location, created_at: "2026-11-01T08:00:00Z", updated_at: "2026-11-01T08:00:00Z", dry_ice_packaging: null,
});
const task = (id: string, day: string, title: string, status = "pending") => ({
  id, due_date: day, status, title, start_time: null, end_time: null, priority: "medium", assigned_to: null, notes: null,
  type_id: null, series_id: null, created_at: "2026-11-01T08:00:00Z", updated_at: "2026-11-01T08:00:00Z", task_types: null,
});

function open(path = "/") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(<QueryClientProvider client={queryClient}><MemoryRouter initialEntries={[path]}><DailyOverview /></MemoryRouter></QueryClientProvider>);
}

beforeEach(() => {
  // Zaterdag 12 december 2026, 09:00 uur: vandaag staat er niets, maandag wel.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 12, 9, 0));
  localStorage.clear();
  db.fail = false;
  db.fillInputs = [];
  db.canFill = true;
  db.updates = [];
  db.rows = {
    ambulance_trips: [trip("a1", "2026-12-14")],
    dry_ice_orders: [ice("d1", "2026-12-14", "Sanquin Groningen", "sol_emmen"), ice("d2", "2026-12-14", "Depot Tilburg", "sol_tilburg", "completed")],
    tasks: [task("t1", "2026-12-14", "Container bij de weg"), task("t0", "2026-12-10", "Vergeten keuring")],
    time_off_requests: [], time_off_types: [], profiles: [], profiles_limited: [],
  };
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("Vandaag-scherm", () => {
  it("toont vuladvies op de dag met alleen vulwerk zonder het als taak te tellen", async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 9, 0));
    db.rows.tasks = [];
    db.rows.dry_ice_orders = [];
    db.rows.ambulance_trips = [];
    db.fillInputs = [{ key: "e", product: "Argon", packageType: "Cilinders", location: "Emmen", capacityPerUnit: 50, displayCapacityLiters: 50, isBundle: false, packSize: 1, startStock: 0, weekdayTotals12w: [120, 120, 120, 120, 120], customerSchedules: [] }];
    open();
    expect(await screen.findByRole("heading", { name: "Vandaag, 14 december 2026 · Wk 51" })).toBeInTheDocument();
    expect(await screen.findByRole("region", { name: "Vulprioriteit" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Vulprioriteit Emmen" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open (0)" })).toBeInTheDocument();
    expect(screen.queryByText(/Voortgang vandaag/)).not.toBeInTheDocument();
  });
  it("toont geen vulprioriteit zonder het bestaande kijkrecht", async () => {
    db.canFill = false;
    open("/?dag=2026-12-14");
    expect(await screen.findByText("Sanquin Groningen")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Vulprioriteit" })).not.toBeInTheDocument();
  });
  it("toont in de kop de dag die in beeld staat als er vandaag niets is gepland", async () => {
    open();
    expect(await screen.findByRole("heading", { name: "Maandag 14 december 2026 · Wk 51" })).toBeInTheDocument();
    expect(screen.getByText(/Vandaag niets gepland — eerstvolgende werkdag:/)).toBeInTheDocument();
    expect(screen.getByText(/Voortgang maandag 14 december/i)).toBeInTheDocument();
    expect(screen.queryByText(/Voortgang vandaag/i)).not.toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "1 van 4 afgerond (25%)")).toBeInTheDocument();
  });

  it("meldt een laadfout in plaats van een lege dag en probeert opnieuw", async () => {
    db.fail = true;
    open();
    expect(await screen.findByText(/De gegevens konden niet worden opgehaald/)).toBeInTheDocument();
    expect(screen.queryByText(/Niets gepland/)).not.toBeInTheDocument();
    db.fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Opnieuw proberen" }));
    expect(await screen.findByText("Sanquin Groningen")).toBeInTheDocument();
  });

  it("houdt werk van eerdere dagen in beeld en laat het afronden of naar vandaag verplaatsen", async () => {
    open();
    const backlog = await screen.findByRole("region", { name: "Nog open van eerdere dagen" });
    expect(within(backlog).getByText("Vergeten keuring")).toBeInTheDocument();
    fireEvent.click(within(backlog).getByRole("button", { name: "Naar vandaag" }));
    await waitFor(() => expect(db.updates).toContainEqual({ table: "tasks", id: "t0", patch: { due_date: "2026-12-12" } }));
    cleanup();

    db.rows.tasks[1].due_date = "2026-12-10";
    db.updates = [];
    open();
    const again = await screen.findByRole("region", { name: "Nog open van eerdere dagen" });
    fireEvent.click(within(again).getByRole("button", { name: "Afronden" }));
    await waitFor(() => expect(db.updates).toContainEqual({ table: "tasks", id: "t0", patch: { status: "completed" } }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Nog open van eerdere dagen" })).not.toBeInTheDocument());
  });

  it("filtert droogijs op vestiging en laat ritten en taken staan", async () => {
    open("/?dag=2026-12-14&vestiging=Tilburg");
    expect(await screen.findByText("Depot Tilburg")).toBeInTheDocument();
    expect(screen.queryByText("Sanquin Groningen")).not.toBeInTheDocument();
    expect(screen.getByText("Container bij de weg")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Ambulance" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tilburg" })).toHaveAttribute("aria-pressed", "true");
  });

  it("toont aantallen op de statusknoppen en filtert op open werk", async () => {
    open("/?dag=2026-12-14");
    expect(await screen.findByRole("button", { name: "Alles (4)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Afgerond (1)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Open (3)" }));
    await waitFor(() => expect(screen.queryByText("Depot Tilburg")).not.toBeInTheDocument());
    expect(screen.getByText("Sanquin Groningen")).toBeInTheDocument();
  });

  it("kort een lange klantlijst in en klapt hem uit", async () => {
    open("/?dag=2026-12-14");
    const more = await screen.findByRole("button", { name: "+7 meer" });
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: "Minder tonen" })).toBeInTheDocument();
  });

  it("rondt een taak af vanaf de kaart", async () => {
    open("/?dag=2026-12-14");
    fireEvent.click(await screen.findByRole("button", { name: "Container bij de weg afronden" }));
    await waitFor(() => expect(db.updates).toContainEqual({ table: "tasks", id: "t1", patch: { status: "completed" } }));
  });

  it("toont cilinders, klantnummers en klantnamen van ambulanceritten in het weekoverzicht", async () => {
    open("/?dag=2026-12-14&weergave=week");
    expect(await screen.findByText("Rit · 12 klanten")).toBeInTheDocument();
    expect(screen.getByText("2L 300 O2")).toBeInTheDocument();
    expect(screen.getByText("74×")).toBeInTheDocument();
    expect(screen.getByText("5L O2 (Laag / Hoog)")).toBeInTheDocument();
    expect(screen.getByText("50×")).toBeInTheDocument();
    expect(screen.getByText("215236")).toBeInTheDocument();
    expect(screen.getByText("UMCG locatie 1")).toBeInTheDocument();
    expect(screen.getByText("215247")).toBeInTheDocument();
    expect(screen.getByText("UMCG locatie 12")).toBeInTheDocument();
  });

  it("laat de gebruiker flexibel kiezen wat in het weekoverzicht zichtbaar is en bewaart dit", async () => {
    open("/?dag=2026-12-14&weergave=week");
    expect(await screen.findByText("Rit · 12 klanten")).toBeInTheDocument();

    // Soorten werk los aan- en uitzetten via de knoppenbalk boven het raster
    const kindsBar = screen.getByRole("group", { name: "Zichtbare soorten in weekoverzicht" });
    fireEvent.click(within(kindsBar).getByRole("button", { name: "Droogijs" }));
    expect(screen.queryByText(/Sanquin Groningen/)).not.toBeInTheDocument();
    expect(screen.getByText("Rit · 12 klanten")).toBeInTheDocument();

    // Details per onderdeel aan/uit via "Weekweergave aanpassen"
    fireEvent.click(screen.getByRole("button", { name: "Weekweergave aanpassen" }));
    fireEvent.click(screen.getByLabelText("Klantnamen"));
    expect(screen.queryByText("UMCG locatie 1")).not.toBeInTheDocument();
    expect(screen.getByText("215236")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: "Klaar te zetten cilinders" }));
    expect(screen.queryByText("2L 300 O2")).not.toBeInTheDocument();

    // Snelle preset "Standaard" zet details weer terug (behoudt rijenfilter)
    fireEvent.click(screen.getByRole("button", { name: "Standaard" }));
    expect(screen.getByText("2L 300 O2")).toBeInTheDocument();
    expect(screen.getByText("UMCG locatie 1")).toBeInTheDocument();
    expect(localStorage.getItem("vandaag-weekoverzicht-opties")).toContain('"droogijs":false');
  });

  it("opent de afdrukdialoog met flexibele keuzes en drukt precies de geselecteerde onderdelen af", async () => {
    const printSpy = vi.spyOn(window, "print").mockImplementation(() => {});
    try {
      open("/?dag=2026-12-14&weergave=week");
      expect(await screen.findByText("Rit · 12 klanten")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Afdrukken" }));
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByText("Overzicht afdrukken")).toBeInTheDocument();

      // Zet Droogijs en Klantnamen uit voor deze afdruk
      const parts = within(dialog).getByRole("group", { name: "Onderdelen om af te drukken" });
      fireEvent.click(within(parts).getByRole("button", { name: "Droogijs" }));
      fireEvent.click(within(dialog).getByRole("switch", { name: "Klantnamen" }));

      // Start afdrukken: scherm gebruikt de print-opties tijdens het printen en herstelt daarna
      fireEvent.click(within(dialog).getByRole("button", { name: "Nu afdrukken" }));
      await waitFor(() => expect(screen.queryByText(/Sanquin Groningen/)).not.toBeInTheDocument());
      expect(screen.queryByText("UMCG locatie 1")).not.toBeInTheDocument();
      expect(screen.getByText("215236")).toBeInTheDocument();

      await waitFor(() => expect(printSpy).toHaveBeenCalledTimes(1));
      // Na het afdrukken is het normale schermoverzicht weer volledig zichtbaar
      expect(await screen.findByText("UMCG locatie 1")).toBeInTheDocument();
      expect(localStorage.getItem("vandaag-print-opties")).toContain('"ambulanceCustomerNames":false');
    } finally {
      printSpy.mockRestore();
    }
  });
});
