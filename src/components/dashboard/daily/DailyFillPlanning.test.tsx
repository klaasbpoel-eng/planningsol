import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DailyFillPlanning } from "./DailyFillPlanning";
import { computeDailyFillPlan } from "@/lib/dailyFillPlan";
import { DEFAULT_STIKSTOF_BUNDLE_GROUP } from "@/lib/fillPlanInterchangeable";
import type { FillPlanProductInput } from "@/lib/fillPlanning";

const now = new Date("2026-12-14T12:00:00");
const input = (location: string, stock = 0): FillPlanProductInput => ({ key: location, location, product: "Argon", packageType: "Cilinders", capacityPerUnit: 50, displayCapacityLiters: 50, isBundle: false, packSize: 1, startStock: stock, weekdayTotals12w: Array(5).fill(120), customerSchedules: [] });
const plan = computeDailyFillPlan([input("Emmen"), input("Tilburg", 1000)], now);
const reload = vi.fn();
const query: any = { data: { stock: { loadedAt: "2026-12-14T08:00:00Z" }, intake: { locations: [{ location: "Emmen", lastDeliveryDate: "2026-12-08", lastReceivedAt: "2026-12-08T08:00:00Z" }] } }, isLoading: false, isFetching: false, error: null, monitoringError: false, reload };
function open(overrides: Record<string, unknown> = {}) {
  return render(<MemoryRouter><DailyFillPlanning days={["2026-12-14"]} location="Alle" plan={plan} query={query} now={now} {...overrides} /></MemoryRouter>);
}
afterEach(() => { cleanup(); reload.mockClear(); });

describe("Dagblok vuladvies", () => {
  it("toont direct gegroepeerde productdetails (vulrekken ×16 vs losse cilinders), kan inklappen en vernieuwt op verzoek", () => {
    const mixedPlan = computeDailyFillPlan(
      [
        input("Emmen"),
        { ...input("Emmen"), key: "spec", product: "4% Etheen in N2 in Cyl", capacityPerUnit: 50, displayCapacityLiters: 50, weekdayTotals12w: Array(5).fill(24) },
        input("Tilburg", 1000),
      ],
      now,
      undefined,
      undefined,
      {
        initialized: true,
        groups: [{ ...DEFAULT_STIKSTOF_BUNDLE_GROUP, enabled: true }],
      },
    );
    open({ plan: mixedPlan });
    const emmen = screen.getByRole("article", { name: "Vuladvies Emmen 2026-12-14" });
    expect(within(emmen).getByText("Vulrekken (per 16)")).toBeVisible();
    expect(within(emmen).getByText("Losse cilinders & speciaalgas")).toBeVisible();
    expect(within(emmen).getByText("Argon")).toBeVisible();
    expect(within(emmen).getByText("4% Etheen in N2")).toBeVisible();
    expect(within(emmen).getByText("2 cil.")).toBeVisible();
    fireEvent.click(within(emmen).getByRole("button", { name: "Producten verbergen" }));
    expect(within(emmen).getByRole("button", { name: "Toon producten" })).toHaveAttribute("aria-expanded", "false");
    expect(within(emmen).getByRole("link", { name: "Open vulplanning" })).toHaveAttribute("href", expect.stringContaining("vul_dag=2026-12-14"));
    fireEvent.click(screen.getByRole("button", { name: "Vuladvies vernieuwen" }));
    expect(reload).toHaveBeenCalledOnce();
  });
  it("onderscheidt geen vulling van ontbrekend dagadvies", () => {
    open({ location: "Tilburg" });
    expect(screen.getByText("Geen vulling geadviseerd voor deze dag.")).toBeVisible();
    cleanup();
    open({ days: ["2026-12-12"] });
    expect(screen.getByText(/Geen vuladvies voor zaterdag/)).toBeVisible();
    expect(screen.queryByText("Geen vulling geadviseerd voor deze dag.")).not.toBeInTheDocument();
  });
  it("maakt een ophaalfout zichtbaar en houdt oude cijfers bij een vernieuwfout", () => {
    open({ query: { ...query, data: undefined, error: new Error("offline") } });
    expect(screen.getByRole("alert")).toHaveTextContent("Vuladvies kon niet worden geladen");
    cleanup();
    open({ query: { ...query, error: new Error("offline") } });
    expect(screen.getByRole("alert")).toHaveTextContent("mogelijk niet actueel");
    expect(screen.getByRole("article", { name: "Vuladvies Emmen 2026-12-14" })).toBeInTheDocument();
  });
  it("toont afnameachterstand en veranderde voorraad zonder Tilburg te mengen", () => {
    const page = open();
    const emmen = screen.getByRole("article", { name: "Vuladvies Emmen 2026-12-14" });
    expect(within(emmen).getByText(/werkdagen achter/)).toBeVisible();
    const before = emmen.querySelectorAll("dd")[0].textContent;
    const beforeTilburg = screen.getByRole("article", { name: "Vuladvies Tilburg 2026-12-14" }).querySelectorAll("dd")[0].textContent;
    page.rerender(<MemoryRouter><DailyFillPlanning days={["2026-12-14"]} location="Alle" plan={computeDailyFillPlan([input("Emmen", 100), input("Tilburg", 1000)], now)} query={query} now={now} /></MemoryRouter>);
    expect(emmen.querySelectorAll("dd")[0].textContent).not.toBe(before);
    expect(screen.getByRole("article", { name: "Vuladvies Tilburg 2026-12-14" }).querySelectorAll("dd")[0].textContent).toBe(beforeTilburg);
  });
  it("toont actuele voorraad per product én in het uitwisselbare-voorraadblok", () => {
    const subPlan = computeDailyFillPlan(
      [
        input("Emmen", 2),
        {
          key: "n48",
          location: "Emmen",
          product: "Stikstof 4.8 in Bundles",
          packageType: "Bundles",
          capacityPerUnit: 50,
          displayCapacityLiters: 800,
          isBundle: true,
          packSize: 16,
          startStock: 0,
          weekdayTotals12w: Array(5).fill(192),
          customerSchedules: [],
        },
        {
          key: "n50",
          location: "Emmen",
          product: "Stikstof 5.0 in Bundles",
          packageType: "Bundles",
          capacityPerUnit: 50,
          displayCapacityLiters: 800,
          isBundle: true,
          packSize: 16,
          startStock: 16 * 15, // 15 bundels
          weekdayTotals12w: Array(5).fill(0),
          customerSchedules: [],
        },
      ],
      now,
      undefined,
      undefined,
      {
        initialized: true,
        groups: [{ ...DEFAULT_STIKSTOF_BUNDLE_GROUP, enabled: true }],
      },
    );
    open({ plan: subPlan });
    const emmen = screen.getByRole("article", { name: "Vuladvies Emmen 2026-12-14" });
    expect(within(emmen).getAllByText(/actuele vrd 2/).length).toBeGreaterThan(0);
    const banner = screen.getByRole("region", { name: "Uitwisselbare voorraad" });
    expect(banner.textContent).toContain("Volledig op te vangen (geen vulling nodig):");
    expect(banner.textContent).toContain("Voorraad nu: 0 bundels");
    expect(banner.textContent).toContain("voorraad nu: 15");
  });
});