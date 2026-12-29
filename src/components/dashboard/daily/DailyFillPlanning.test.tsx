import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { DailyFillPlanning } from "./DailyFillPlanning";
import { computeDailyFillPlan } from "@/lib/dailyFillPlan";
import { DEFAULT_STIKSTOF_BUNDLE_GROUP } from "@/lib/fillPlanInterchangeable";
import type { FillPlanProductInput } from "@/lib/fillPlanning";

const now = new Date("2026-12-14T12:00:00");

const cylInput = (
  location: string,
  product = "Argon 4.8",
  stock = 0,
  weeklyTotal = 120,
  extra: Partial<FillPlanProductInput> = {},
): FillPlanProductInput => ({
  key: `${location}-${product}`,
  location,
  product,
  packageType: "Cilinders",
  capacityPerUnit: 50,
  displayCapacityLiters: 50,
  isBundle: false,
  packSize: 1,
  startStock: stock,
  weekdayTotals12w: Array(5).fill(weeklyTotal),
  customerSchedules: [],
  ...extra,
});

const bundleInput = (
  location: string,
  product = "Stikstof 4.8 in Bundles",
  bundlesOnStock = 1,
  bundles12wPerWeekday = 12,
): FillPlanProductInput => ({
  key: `${location}-bdl-${product}`,
  location,
  product,
  packageType: "Bundles",
  capacityPerUnit: 50,
  displayCapacityLiters: 800,
  isBundle: true,
  packSize: 16,
  startStock: bundlesOnStock * 16,
  weekdayTotals12w: Array(5).fill(bundles12wPerWeekday * 16),
  customerSchedules: [],
});

const defaultInputs: FillPlanProductInput[] = [
  cylInput("Emmen", "Argon 4.8", 0),
  bundleInput("Emmen", "Stikstof 4.8 in Bundles", 2, 12),
  cylInput("Tilburg", "Weldmix 15", 2000),
];

const defaultPlan = computeDailyFillPlan(defaultInputs, now);
const reload = vi.fn();

const makeQuery = (inputs: FillPlanProductInput[] = defaultInputs, overrides: Record<string, unknown> = {}): any => ({
  data: {
    fillPlanInputs: inputs,
    stock: { loadedAt: "2026-12-14T08:00:00Z" },
    intake: {
      locations: [
        { location: "Emmen", lastDeliveryDate: "2026-12-08", lastReceivedAt: "2026-12-08T08:00:00Z" },
        { location: "Tilburg", lastDeliveryDate: "2026-12-14", lastReceivedAt: "2026-12-14T08:00:00Z" },
      ],
    },
  },
  isLoading: false,
  isFetching: false,
  error: null,
  monitoringError: false,
  reload,
  ...overrides,
});

function open(overrides: {
  days?: string[];
  location?: "Alle" | "Emmen" | "Tilburg";
  inputs?: FillPlanProductInput[];
  plan?: ReturnType<typeof computeDailyFillPlan>;
  query?: any;
} = {}) {
  const inputs = overrides.inputs ?? defaultInputs;
  const plan = overrides.plan ?? computeDailyFillPlan(inputs, now);
  const query = overrides.query ?? makeQuery(inputs);
  return render(
    <MemoryRouter>
      <DailyFillPlanning
        days={overrides.days ?? ["2026-12-14"]}
        location={overrides.location ?? "Alle"}
        plan={plan}
        query={query}
        now={now}
      />
    </MemoryRouter>,
  );
}

afterEach(() => {
  cleanup();
  reload.mockClear();
});

describe("Compacte vulprioriteit op Vandaag", () => {
  it("toont standaard zowel urgente cilinders als bundels, kan filteren op type en opent de volledige lijst", () => {
    open();
    const emmen = screen.getByRole("article", { name: "Vulprioriteit Emmen" });
    expect(within(emmen).getByText("Argon 4.8")).toBeVisible();
    expect(within(emmen).getByText("Stikstof 4.8")).toBeVisible();
    expect(within(emmen).getByText("800 L bundel")).toBeVisible();

    const typeFilter = screen.getByRole("group", { name: "Verpakkingstype vulprioriteit" });
    fireEvent.click(within(typeFilter).getByRole("button", { name: "Bundels" }));
    expect(within(emmen).queryByText("Argon 4.8")).not.toBeInTheDocument();
    expect(within(emmen).getByText("Stikstof 4.8")).toBeVisible();

    fireEvent.click(within(typeFilter).getByRole("button", { name: "Cilinders" }));
    expect(within(emmen).getByText("Argon 4.8")).toBeVisible();
    expect(within(emmen).queryByText("Stikstof 4.8")).not.toBeInTheDocument();

    fireEvent.click(within(typeFilter).getByRole("button", { name: "Alles" }));
    fireEvent.click(screen.getByRole("button", { name: /Volledige lijst/i }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Vulprioriteit — meest urgent bovenaan");

    fireEvent.click(screen.getByRole("button", { name: "Sluiten" }));
    fireEvent.click(screen.getByRole("button", { name: "Vulprioriteit vernieuwen" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("beperkt het kaartje standaard tot de top 5 urgente producten en laat de rest uitklappen", () => {
    const sevenUrgent = Array.from({ length: 7 }, (_, i) =>
      cylInput("Emmen", `Weldmix ${i + 1}`, i * 2, 120),
    );
    open({ inputs: sevenUrgent, location: "Emmen" });
    const emmen = screen.getByRole("article", { name: "Vulprioriteit Emmen" });
    expect(within(emmen).getAllByRole("listitem")).toHaveLength(5);

    fireEvent.click(within(emmen).getByRole("button", { name: "+2 urgente tonen" }));
    expect(within(emmen).getAllByRole("listitem")).toHaveLength(7);

    fireEvent.click(within(emmen).getByRole("button", { name: "Top 5 tonen" }));
    expect(within(emmen).getAllByRole("listitem")).toHaveLength(5);
  });

  it("toont een rustige status wanneer een vestiging ruim op voorraad ligt", () => {
    open({ location: "Tilburg" });
    const tilburg = screen.getByRole("article", { name: "Vulprioriteit Tilburg" });
    expect(within(tilburg).getByText("Op orde")).toBeVisible();
    expect(within(tilburg).getByText("Geen urgente producten onder 35 dagen voorraaddekking.")).toBeVisible();
  });

  it("maakt een ophaalfout zichtbaar en houdt bestaande cijfers staan bij een vernieuwfout", () => {
    open({ query: makeQuery(defaultInputs, { data: undefined, error: new Error("offline") }) });
    expect(screen.getByRole("alert")).toHaveTextContent("Vulprioriteit kon niet worden geladen");
    cleanup();

    open({ query: makeQuery(defaultInputs, { error: new Error("offline") }) });
    expect(screen.getByRole("alert")).toHaveTextContent("mogelijk niet actueel");
    expect(screen.getByRole("article", { name: "Vulprioriteit Emmen" })).toBeInTheDocument();
  });

  it("waarschuwt voor afnameachterstand per vestiging en behoudt de melding voor uitwisselbare voorraad", () => {
    const subInputs: FillPlanProductInput[] = [
      cylInput("Emmen", "Argon 4.8", 2),
      bundleInput("Emmen", "Stikstof 4.8 in Bundles", 0, 12),
      bundleInput("Emmen", "Stikstof 5.0 in Bundles", 15, 0),
    ];
    const subPlan = computeDailyFillPlan(
      subInputs,
      now,
      undefined,
      undefined,
      {
        initialized: true,
        groups: [{ ...DEFAULT_STIKSTOF_BUNDLE_GROUP, enabled: true }],
      },
    );
    open({ inputs: subInputs, plan: subPlan });
    const emmen = screen.getByRole("article", { name: "Vulprioriteit Emmen" });
    expect(within(emmen).getByText(/werkdagen achter/)).toBeVisible();

    const banner = screen.getByRole("region", { name: "Uitwisselbare voorraad" });
    expect(banner.textContent).toContain("Voorraad nu: 0 bundels");
    expect(banner.textContent).toContain("voorraad nu: 15");
  });
});
