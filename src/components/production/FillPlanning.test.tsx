import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { computeFillPlan, type FillPlanProductInput } from "@/lib/fillPlanning";
const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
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
vi.mock("@/hooks/useGasFlowPredictor", () => ({
  useGasFlowPredictor: () => ({
    isLoading: false,
    isFetching: false,
    dataUpdatedAt: 1797246000000,
    refetch: mocks.refetch,
    error: mocks.error,
    data: mocks.noData ? undefined : { fillPlanInputs: inputs },
  }),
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
  mocks.error = null;
  mocks.noData = false;
  mocks.refetch.mockClear();
});
describe("FillPlanning plannerweergave", () => {
  it("houdt voorraad, vraag en vuladvies naast elkaar en splitst eenheden", () => {
    open();
    const table = screen.getAllByRole("table")[0];
    expect(
      within(table).getByRole("columnheader", {
        name: "Verwachte beginvoorraad",
      }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", { name: "Verwachte vraag" }),
    ).toBeTruthy();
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
  it("kan de onderbouwing zichtbaar maken", () => {
    open();
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Toon onderbouwing" }),
    );
    expect(
      within(screen.getAllByRole("table")[0]).getByRole("columnheader", {
        name: "Tekort",
      }),
    ).toBeTruthy();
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
});
