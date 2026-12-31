import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { computeFillPlan, type FillPlanProductInput } from "@/lib/fillPlanning";
const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
  latest: null as string | null,
  stockLatest: null as string | null,
  error: null as Error | null,
  noData: false,
}));
const input = (
  isBundle: boolean,
  location = "Emmen",
): FillPlanProductInput => ({
  key: `${isBundle}-${location}`,
  product: isBundle ? "Stikstof bundel" : "Argon",
  packageType: isBundle ? "Bundels" : "Cilinders",
  location,
  capacityPerUnit: 50,
  displayCapacityLiters: isBundle ? 600 : 50,
  isBundle,
  packSize: isBundle ? 12 : 1,
  startStock: 0,
  weekdayTotals12w: [120, 120, 120, 120, 120],
  customerSchedules: [],
});
const inputs = [input(false), input(true), input(false, "Tilburg")];
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({ data: null, error: null }),
        }),
      }),
      upsert: async () => ({ data: null, error: null }),
    }),
  },
}));
vi.mock("@/hooks/useGasFlowPredictor", () => ({
  useGasFlowPredictor: () => ({
    isLoading: false,
    isFetching: false,
    dataUpdatedAt: 1797246000000,
    error: mocks.error,
    data: mocks.noData
      ? undefined
      : {
          fillPlanInputs: inputs,
          stock: {
            signature: "2-abc",
            loadedAt: "2026-12-12T14:10:00.000Z",
            locations: [
              { location: "Emmen", rows: 186, newestRowAt: "2026-12-11T09:00:00+00:00" },
              { location: "Tilburg", rows: 258, newestRowAt: "2026-12-12T12:54:00+00:00" },
            ],
          },
          intake: {
            lastReceivedAt: "2026-12-08T12:35:00+00:00",
            locations: [
              { location: "Emmen", lastDeliveryDate: "2026-12-08", lastReceivedAt: "2026-12-08T12:35:00+00:00" },
              { location: "Tilburg", lastDeliveryDate: "2020-01-06", lastReceivedAt: "2020-01-06T10:00:00+00:00" },
            ],
          },
        },
  }),
  useLatestIntakeMoment: () => ({ data: mocks.latest }),
  useLatestStockSignature: () => ({ data: mocks.stockLatest }),
  useFillDataReload: () => mocks.refetch,
  INTAKE_CHECK_MINUTES: 2,
}));
import { FillPlanning } from "./FillPlanning";
function Address() {
  return <output data-testid="address">{useLocation().search}</output>;
}
function open(query = "") {
  return render(
    <MemoryRouter initialEntries={[`/productie?tab=vulplanning${query}`]}>
      <FillPlanning />
      <Address />
    </MemoryRouter>,
  );
}
beforeEach(() => {
  window.localStorage.clear();
  mocks.error = null;
  mocks.noData = false;
  mocks.latest = null;
  mocks.stockLatest = null;
  mocks.refetch.mockClear();
});
describe("FillPlanning plannerweergave", () => {
  it("toont standaard de rustige werkvloerweergave zonder prognosekolommen en splitst eenheden", () => {
    open();
    const table = screen.getAllByRole("table")[0];
    expect(
      within(table).getByRole("columnheader", {
        name: "Voorraad nu",
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", { name: "Reden" }),
    ).toBeTruthy();
    expect(
      within(table).queryByRole("columnheader", {
        name: "Verwachte beginvoorraad",
      }),
    ).toBeNull();
    expect(
      within(table).queryByRole("columnheader", { name: /Verwachte uitgifte/ }),
    ).toBeNull();
    expect(
      within(table).queryByRole("columnheader", { name: "Tekort" }),
    ).toBeNull();
    expect(screen.getAllByText("600 L").length).toBeGreaterThan(0);
    const firstDay = computeFillPlan(inputs, {
      horizonDays: 5,
      safetyBuffer: 0,
      safetyBufferMode: "units",
      method: "ewma_seasonal",
    }).fillPlanByDay[0].dayLabel;
    expect(
      screen.getAllByRole("button", { name: new RegExp(firstDay) })[0]
        .textContent,
    ).toContain("bundel");
  });
  it("kan wisselen tussen Werkvloer en Onderbouwing (met gecombineerde verwachte uitgifte)", () => {
    open();
    const modeGroup = screen.getByRole("group", { name: "Weergavemodus" });
    expect(
      within(modeGroup).getByRole("button", { name: "Werkvloer" }),
    ).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(
      within(modeGroup).getByRole("button", { name: "Onderbouwing" }),
    );
    const table = screen.getAllByRole("table")[0];
    expect(
      within(table).getByRole("columnheader", {
        name: "Verwachte beginvoorraad",
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", {
        name: /Verwachte uitgifte/,
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", {
        name: "Tekort",
      }),
    ).toBeTruthy();
    expect(
      within(table).queryByRole("columnheader", { name: "Reden" }),
    ).toBeNull();

    // Terug naar Werkvloer verbergt onderbouwing weer
    fireEvent.click(
      within(modeGroup).getByRole("button", { name: "Werkvloer" }),
    );
    const tableAfter = screen.getAllByRole("table")[0];
    expect(
      within(tableAfter).getByRole("columnheader", { name: "Reden" }),
    ).toBeTruthy();
    expect(
      within(tableAfter).queryByRole("columnheader", {
        name: /Verwachte uitgifte/,
      }),
    ).toBeNull();
  });
  it("bewart filters in het adres zonder tabblad of instellingen te verliezen", () => {
    open("&vul_buffer=15");
    fireEvent.change(screen.getByLabelText("Product of verpakking"), {
      target: { value: "argon" },
    });
    expect(screen.getByTestId("address").textContent).toContain(
      "vul_zoek=argon",
    );
    fireEvent.click(screen.getByRole("button", { name: "Filters wissen" }));
    expect(screen.getByTestId("address").textContent).toContain(
      "vul_buffer=15",
    );
    expect(screen.getByTestId("address").textContent).toContain(
      "tab=vulplanning",
    );
    expect(screen.getByTestId("address").textContent).not.toContain("vul_zoek");
  });
  it("herstelt locatie, periode en productweergave uit het adres", () => {
    open("&vul_locatie=Tilburg&vul_periode=15&vul_weergave=perProduct");
    expect(
      screen.getByRole("heading", { name: "Per product · 15 werkdagen" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Periode")).toHaveValue("15");
    expect(
      within(screen.getByRole("group", { name: "Locatie" })).getByRole(
        "button",
        { name: "Tilburg" },
      ),
    ).toHaveAttribute("aria-pressed", "true");
  });
  it("onderscheidt geen zoekresultaten en biedt een herstelactie", () => {
    open("&vul_zoek=onvindbaar");
    expect(
      screen.getByText("Geen producten gevonden voor deze filters."),
    ).toBeTruthy();
  });
  it("kan opnieuw proberen bij een laadfout", () => {
    mocks.error = new Error("offline");
    mocks.noData = true;
    open();
    fireEvent.click(screen.getByRole("button", { name: "Opnieuw proberen" }));
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });
  it("maakt zichtbaar dat oude gegevens nog getoond worden bij een vernieuwfout", () => {
    mocks.error = new Error("offline");
    open();
    expect(screen.getByRole("alert").textContent).toContain(
      "eerder opgehaalde gegevens",
    );
  });
  it("toont per vestiging tot wanneer de afname is bijgewerkt en waarschuwt bij achterstand", () => {
    open();
    const tilburg = screen.getByRole("group", { name: "Vestiging Tilburg" });
    expect(within(tilburg).getByText(/Afname bijgewerkt t\/m/).textContent).toContain("6 jan");
    expect(within(tilburg).getByRole("status").textContent).toMatch(/Afname loopt \d+ werkdagen achter/);
    const emmen = screen.getByRole("group", { name: "Vestiging Emmen" });
    expect(within(emmen).getByText(/Afname bijgewerkt t\/m/).textContent).toContain("8 dec");
  });
  it("werkt het vuladvies alleen bij als er nieuwere afname is binnengekomen", () => {
    mocks.latest = "2026-12-08T12:35:00+00:00";
    const first = open();
    expect(mocks.refetch).not.toHaveBeenCalled();
    first.unmount();
    mocks.latest = "2026-12-14T08:00:00+00:00";
    const second = open();
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(mocks.refetch).toHaveBeenCalledWith("intake");
    second.rerender(
      <MemoryRouter initialEntries={["/productie?tab=vulplanning"]}>
        <FillPlanning />
        <Address />
      </MemoryRouter>,
    );
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
  });
  it("haalt alleen de voorraad opnieuw op als die in de database is gewijzigd", () => {
    mocks.stockLatest = "2-abc";
    const same = open();
    expect(mocks.refetch).not.toHaveBeenCalled();
    same.unmount();
    mocks.stockLatest = "3-xyz";
    open();
    expect(mocks.refetch).toHaveBeenCalledTimes(1);
    expect(mocks.refetch).toHaveBeenCalledWith("stock");
  });
  it("toont per vestiging wanneer de voorraad is opgehaald en hoeveel regels er zijn", () => {
    open();
    const emmen = screen.getByRole("group", { name: "Vestiging Emmen" });
    const line = within(emmen).getByText(/Voorraad opgehaald/).textContent;
    expect(line).toContain("12 dec");
    expect(line).toContain("186 voorraadregels");
  });
  it("laat productiedoorlooptijd (>2 werkdagen) instellen voor cilinders en bundels", async () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Doorlooptijd \(1 wd/ }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Productiedoorlooptijd & laadmoment"),
    ).toBeTruthy();
    const argonInput = within(dialog).getByLabelText(
      /Doorlooptijd Argon 50 L Emmen/i,
    );
    fireEvent.change(argonInput, { target: { value: "4" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Opslaan" }));
    expect(
      await screen.findByRole("button", { name: /Doorlooptijd \(1 wd · \+1\)/ }),
    ).toBeTruthy();
    expect(screen.getAllByText("4 wd vooruit").length).toBeGreaterThan(0);
  });
  it("opent het dialoogvenster voor uitwisselbare productkoppels met Stikstof 4.8 <-> 5.0 standaard uit", () => {
    open();
    fireEvent.click(screen.getByRole("button", { name: /Uitwisselbaar \(0\)/ }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Uitwisselbare producten (overloopvoorraad)"),
    ).toBeTruthy();
    expect(
      within(dialog).getByText("Stikstof 4.8 ↔ Stikstof 5.0"),
    ).toBeTruthy();
  });
  it("bepaalt en stelt automatisch de optimale minimumvoorraad per product in op basis van de afname", () => {
    open();
    const minBtn = screen.getByRole("button", {
      name: /Minimumvoorraad \(Auto · 3\)/,
    });
    expect(minBtn).toBeTruthy();
    fireEvent.click(minBtn);
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Optimale minimumvoorraad per product"),
    ).toBeTruthy();
    expect(
      within(dialog).getByRole("switch", {
        name: "Automatisch optimale minimumvoorraad uit afname",
      }),
    ).toHaveAttribute("aria-checked", "true");
    expect(within(dialog).getAllByText("Snelloper").length).toBeGreaterThan(0);
  });
  it("opent een toegankelijke rekensom-popover bij klikken op een redenbadge in de werkvloerweergave", () => {
    open();
    const table = screen.getAllByRole("table")[0];
    const reasonBtn = within(table).getAllByRole("button", {
      name: /^Bekijk rekensom:/,
    })[0];
    fireEvent.click(reasonBtn);
    const popover = screen.getByRole("dialog");
    expect(within(popover).getByText(/Rekensom ·/)).toBeTruthy();
    expect(within(popover).getByText("Startvoorraad")).toBeTruthy();
    expect(within(popover).getByText("Verwachte uitgifte")).toBeTruthy();
    expect(within(popover).getByText(/geen vaste orders/)).toBeTruthy();
  });
  it("biedt de tab Bestellijst extern in Weergave en houdt extern bestelde producten uit Per dag", () => {
    open("&vul_italie=include");
    const viewGroup = screen.getByRole("group", { name: "Weergave" });
    expect(
      within(viewGroup).getByRole("button", { name: "Bestellijst extern" }),
    ).toBeTruthy();
    // Op Per dag wordt de Externe bestellingen-schakelaar niet getoond (altijd eigen vulling)
    expect(screen.queryByRole("group", { name: "Externe bestellingen" })).toBeNull();
  });
});
