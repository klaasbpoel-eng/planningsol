import "@/test/access/browserStubs";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { getPermissionsForRole } from "@/hooks/useUserPermissions";
import type { ProtectedRouteChildProps } from "@/components/auth/ProtectedRoute";

// Two rows on one day and one row on the next day: the day is the group, the time of day is not shown.
// The `type` column holds Ramses cylinder texts: the (Leeg) marker and the UN-number line must not reach the screen.
// Klant and Debiteurnummer hold one item per customer in the same order: the number is shown in front of the name.
// Capaciteit is the water volume in liters: cylinders and bundles show it with " L", pallets have none.
const ROWS = vi.hoisted(() => [
  { id: 1, dt_dn: "2026-11-03T10:45:02", code: "A1", type: "Bundles Stikstof industrieel(Leeg)\nUN 1066 Stikstof, samengeperst, 2.2 (E)", Capaciteit: 800, Klant: ["UMCG", "AZG Post Groningen 1"], Debiteurnummer: ["206091", "215184"], created_at: "2026-11-27T13:26:08.691118+00:00" },
  { id: 2, dt_dn: "2026-11-03T11:51:00", code: "A2", type: "Cylinders 300bar Act integrated Zuurstof medisch(Leeg)", Capaciteit: 2, Klant: ["UMCG"], Debiteurnummer: ["206091"], created_at: "2026-11-27T13:26:08.691118+00:00" },
  { id: 3, dt_dn: "2026-11-04T09:15:00", code: "A3", type: "Cilinder pallets", Capaciteit: null, Klant: ["Heliomare locatie De Alk"], Debiteurnummer: [], created_at: "2026-11-27T13:26:08.691118+00:00" },
]);

// Column filters the page sends to the database, recorded so tests can read them back.
const FILTER_CALLS = vi.hoisted(() => [] as string[][]);

// Stored column names, as they live in the backend settings table.
const SETTINGS = vi.hoisted(() => ({
  stored: '{"dt_dn":"Tijdstip"}',
  orderValues: {} as Record<string, string>,
  toast: vi.fn(),
  getByKey: vi.fn(async (key: string) => {
    if (key.startsWith("column_order_")) {
      const value = SETTINGS.orderValues[key];
      return value === undefined ? null : { value, description: null };
    }
    return { value: SETTINGS.stored, description: null };
  }),
  upsert: vi.fn(async (key: string, value: string, _description?: string) => ({
    key,
    value,
  })),
}));

const AI = vi.hoisted(() => ({
  requestFilterPlan: vi.fn(async (_input: { question: string }) => ({
    filters: [{ column: "code", operator: "contains", value: "a1", values: [] }],
    explanation: "Regels waarvan de code a1 bevat.",
  })),
}));
vi.mock("@/lib/aiFilterClient", () => ({ requestFilterPlan: AI.requestFilterPlan }));

vi.mock("@/lib/api", () => ({ api: { appSettings: { getByKey: SETTINGS.getByKey, upsert: SETTINGS.upsert } } }));

vi.mock("@/components/auth/ProtectedRoute", () => ({
  ProtectedRoute: ({ children }: { children: (props: ProtectedRouteChildProps) => ReactNode }) =>
    children({
      user: { id: "u1", email: "test@sol.nl" } as ProtectedRouteChildProps["user"],
      role: "admin",
      isAdmin: true,
      permissions: getPermissionsForRole("admin"),
      productionLocation: null,
      canViewAllLocations: true,
    }),
}));

// Sort calls the page sends to the database, recorded so tests can read them back.
const ORDER_CALLS = vi.hoisted(() => [] as string[][]);

vi.mock("@/integrations/supabase/client", () => {
  const query: Record<string, unknown> = {};
  for (const method of ["select", "eq", "or"]) query[method] = () => query;
  query.order = (column: string, options: { ascending?: boolean }) => {
    ORDER_CALLS.push([column, String(options?.ascending)]);
    return query;
  };
  query.filter = (column: string, op: string, value: unknown) => {
    FILTER_CALLS.push([column, op, String(value)]);
    return query;
  };
  query.range = (_from: number, to: number) =>
    Promise.resolve({ data: ROWS.slice(0, to + 1), error: null, count: ROWS.length });
  // Reading all values of a column (for the AI filter) asks for a page of rows at once.
  query.limit = (n: number) => Promise.resolve({ data: ROWS.slice(0, n), error: null });
  return { supabase: { from: () => query, auth: { signOut: vi.fn() } } };
});

vi.mock("@/components/layout/PageLayout", () => ({
  PageLayout: ({ title, children }: { title?: string; children: ReactNode }) => (
    <main>
      <h1>{title}</h1>
      {children}
    </main>
  ),
}));

vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: SETTINGS.toast }) }));

import RamsesCorrectionsPage from "./RamsesCorrectionsPage";

const groupHeader = (time: string) => screen.getByRole("button", { name: new RegExp(time) });

async function openPage() {
  render(<RamsesCorrectionsPage />);
  await waitFor(() => expect(screen.getByText("A3")).toBeInTheDocument());
}

const columnNameInput = (key: string) => document.getElementById(`kolomnaam-${key}`) as HTMLInputElement;

describe("tijdgroepen op de Ramses-correctiespagina", () => {
  it("toont per tijdgroep een kop met het aantal correcties", async () => {
    await openPage();
    expect(screen.getByRole("button", { name: "Klap tijdgroep 03-11-2026" })).toBeInTheDocument();
    expect(screen.getByText("2 correcties")).toBeInTheDocument();
    expect(screen.getByText("1 correctie")).toBeInTheDocument();
    expect(screen.getByText("2 tijdgroepen op deze pagina")).toBeInTheDocument();
  });

  it("noemt het aantal boven de tabel correcties, geen regels", async () => {
    await openPage();
    expect(screen.getByText("3 correcties")).toBeInTheDocument();
    expect(screen.queryByText(/regels?/i)).not.toBeInTheDocument();
  });

  it("toont in de groepskop alleen de dag, niet de tijd", async () => {
    await openPage();
    expect(screen.getByRole("button", { name: "Klap tijdgroep 03-11-2026" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Klap tijdgroep 04-11-2026" })).toBeInTheDocument();
    expect(screen.queryByText(/10:45|11:51|09:15/)).not.toBeInTheDocument();
  });

  it("klapt een tijdgroep in en weer uit", async () => {
    await openPage();
    const header = groupHeader("03-11-2026");
    expect(header).toHaveAttribute("aria-expanded", "true");

    fireEvent.click(header);
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
    expect(screen.queryByText("A2")).not.toBeInTheDocument();
    expect(screen.getByText("A3")).toBeInTheDocument();
    expect(header).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(header);
    expect(screen.getByText("A1")).toBeInTheDocument();
    expect(screen.getByText("A2")).toBeInTheDocument();
    expect(header).toHaveAttribute("aria-expanded", "true");
  });

  it("sluit en opent alle groepen tegelijk", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Alles sluiten" }));
    expect(screen.queryByText("A1")).not.toBeInTheDocument();
    expect(screen.queryByText("A3")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Alles openen" }));
    expect(screen.getByText("A1")).toBeInTheDocument();
    expect(screen.getByText("A3")).toBeInTheDocument();
  });

  it("laat de datumkolom weg in de tabel, maar houdt de tijdgroepen", async () => {
    await openPage();
    // The grouping column is no longer a column of its own...
    expect(screen.queryByRole("button", { name: /Sorteer op (Tijdstip|Dt dn)/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sorteer op Code" })).toBeInTheDocument();
    for (const code of ["A1", "A2", "A3"]) {
      const row = screen.getByText(code).closest("tr") as HTMLTableRowElement;
      expect(row.querySelectorAll("td")).toHaveLength(5);
    }
    // ...but the date is still there, in the header of each time group.
    expect(screen.getByRole("button", { name: "Klap tijdgroep 03-11-2026" })).toBeInTheDocument();
    expect(screen.getByText("2 correcties")).toBeInTheDocument();
  });

  it("laat de kolom Created at nergens zien", async () => {
    await openPage();
    // Not a column of the table, and its value is nowhere on screen.
    expect(screen.queryByRole("button", { name: /Sorteer op Created at/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/27-11-2026|13:26/)).not.toBeInTheDocument();
    // No name field for it in the column-name dialog.
    fireEvent.click(screen.getByRole("button", { name: "Kolomnamen" }));
    expect(columnNameInput("created_at")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sluiten" }));
    // Not offered as a filter column either.
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    await screen.findByRole("option", { name: "Code" });
    expect(screen.queryByRole("option", { name: "Created at" })).not.toBeInTheDocument();
  });

  it("sorteert op datum via de knop bij de tijdgroepen", async () => {
    await openPage();
    expect(screen.getByText("Nieuwste eerst")).toBeInTheDocument();

    ORDER_CALLS.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Sorteer op datum" }));
    await waitFor(() => expect(ORDER_CALLS).toContainEqual(["dt_dn", "false"]));

    fireEvent.click(screen.getByRole("button", { name: "Sorteer op datum" }));
    await waitFor(() => expect(ORDER_CALLS).toContainEqual(["dt_dn", "true"]));
    expect(screen.getByText("Oudste eerst")).toBeInTheDocument();
  });

  it("toont geen (Leeg) en geen UN-nummer omschrijving in de tabel", async () => {
    await openPage();
    expect(screen.getByText("Bundles Stikstof industrieel")).toBeInTheDocument();
    expect(screen.getByText("Cylinders 300bar Act integrated Zuurstof medisch")).toBeInTheDocument();
    expect(screen.getByText("Cilinder pallets")).toBeInTheDocument();
    expect(screen.queryByText(/\(Leeg\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/UN 1066/)).not.toBeInTheDocument();
  });

  it("kiest ook in de waardelijst zonder (Leeg) en zonder UN-nummer", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Type" }));
    // Let the column list finish closing first; it hands focus back to its own button.
    await new Promise((resolve) => setTimeout(resolve, 50));
    fireEvent.click(screen.getByRole("button", { name: "Waarden kiezen" }));

    expect(await screen.findByRole("option", { name: /Bundles Stikstof industrieel/ })).toBeInTheDocument();
    expect(screen.queryByText(/\(Leeg\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/UN 1066/)).not.toBeInTheDocument();
  });
});

describe("debiteurnummers bij de klantnaam", () => {
  it("zet het debiteurnummer vóór de klantnaam in de tabel", async () => {
    await openPage();
    // The same customer appears in two corrections, both with its number in front of the name.
    expect(screen.getAllByText("206091 UMCG").length).toBeGreaterThan(0);
    expect(screen.getByText("215184 AZG Post Groningen 1")).toBeInTheDocument();
    // No number known for this customer: the name stands on its own.
    expect(screen.getByText("Heliomare locatie De Alk")).toBeInTheDocument();
  });

  it("houdt het nummer in het filterlabel als je een klant aanvinkt", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Klant" }));
    // Let the column list finish closing first; it hands focus back to its own button.
    await new Promise((resolve) => setTimeout(resolve, 50));
    fireEvent.click(screen.getByRole("button", { name: "Waarden kiezen" }));

    fireEvent.click(await screen.findByRole("option", { name: /206091 UMCG/ }));

    const chip = screen.getByRole("button", { name: "Filter op Klant verwijderen" }).closest("span") as HTMLElement;
    expect(chip.textContent).toContain("206091 UMCG");
  });
});

describe("kolomnamen op de Ramses-correctiespagina", () => {
  it("gebruikt de opgeslagen kolomnamen bij het filteren", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    expect(await screen.findByRole("option", { name: "Tijdstip" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Dt dn" })).not.toBeInTheDocument();
  });

  it("leest een kolomnaam uit de backend en slaat een nieuwe naam daar op", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Kolomnamen" }));

    const input = columnNameInput("dt_dn");
    expect(input.value).toBe("Tijdstip");

    fireEvent.change(input, { target: { value: "Datumcorrectie" } });
    fireEvent.click(screen.getByRole("button", { name: "Opslaan" }));

    await waitFor(() => expect(SETTINGS.upsert).toHaveBeenCalled());
    const [key, value, description] = SETTINGS.upsert.mock.calls.at(-1);
    expect(key).toBe("column_labels_RamsesCorrecties");
    expect(JSON.parse(value)).toEqual({ dt_dn: "Datumcorrectie" });
    expect(description).toContain("RamsesCorrecties");
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    expect(await screen.findByRole("option", { name: "Datumcorrectie" })).toBeInTheDocument();
  });

  it("zet alle kolomnamen terug naar de automatische namen", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("button", { name: "Kolomnamen" }));
    fireEvent.click(screen.getByRole("button", { name: "Automatische namen herstellen" }));

    await waitFor(() => expect(SETTINGS.upsert).toHaveBeenCalledWith("column_labels_RamsesCorrecties", "{}", expect.any(String)));
    fireEvent.click(screen.getByRole("button", { name: "Sluiten" }));
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    expect(await screen.findByRole("option", { name: "Dt dn" })).toBeInTheDocument();
  });
});

describe("filteren op kolom op de Ramses-correctiespagina", () => {
  const kiesKolom = async (label: string) => {
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    fireEvent.click(await screen.findByRole("option", { name: label }));
  };

  it("vraagt alleen regels op van de gekozen kolom met de ingetypte waarde", async () => {
    await openPage();
    // Nothing to filter on until a column is picked.
    expect(screen.getByLabelText("Filterwaarde")).toBeDisabled();

    FILTER_CALLS.length = 0;
    await kiesKolom("Code");
    fireEvent.change(screen.getByLabelText("Filterwaarde"), { target: { value: "a1" } });

    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "ilike", "*a1*"]), { timeout: 3000 });
  });

  it("wist de filterkeuze weer", async () => {
    await openPage();
    await kiesKolom("Code");
    fireEvent.change(screen.getByLabelText("Filterwaarde"), { target: { value: "a1" } });
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "ilike", "*a1*"]), { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Filter wissen" }));
    expect((screen.getByLabelText("Filterwaarde") as HTMLInputElement).value).toBe("");
    // Back to no column picked, so the value box is out of use again.
    expect(screen.getByLabelText("Filterwaarde")).toBeDisabled();
  });

  it("vraagt alleen de aangevinkte waarden op", async () => {
    await openPage();
    await kiesKolom("Code");
    // Let the column list finish closing first; it hands focus back to its own button.
    await new Promise((resolve) => setTimeout(resolve, 50));
    fireEvent.click(screen.getByRole("button", { name: "Waarden kiezen" }));

    FILTER_CALLS.length = 0;
    fireEvent.click(await screen.findByRole("option", { name: /A1/ }));
    fireEvent.click(screen.getByRole("option", { name: /A3/ }));

    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "in", '("A1","A3")']));

    expect(screen.getByRole("button", { name: "2 waarden gekozen" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Vinkjes wissen" }));
    expect(screen.getByRole("button", { name: "Waarden kiezen" })).toBeInTheDocument();
  });
});

describe("zoeken in gewone taal op de Ramses-correctiespagina", () => {
  it("zet de vraag om in filters die je los weer weghaalt", async () => {
    await openPage();
    FILTER_CALLS.length = 0;
    fireEvent.change(screen.getByLabelText("Zoeken in gewone taal"), { target: { value: "alles met code a1" } });
    fireEvent.click(screen.getByRole("button", { name: "Filters maken" }));

    expect(await screen.findByText('Code bevat "a1"')).toBeInTheDocument();
    expect(screen.getByText("Regels waarvan de code a1 bevat.")).toBeInTheDocument();
    expect(AI.requestFilterPlan.mock.calls[0][0]).toMatchObject({ question: "alles met code a1" });
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "ilike", "*a1*"]));

    FILTER_CALLS.length = 0;
    fireEvent.click(screen.getByRole("button", { name: 'Filter weghalen: Code bevat "a1"' }));
    expect(screen.queryByText('Code bevat "a1"')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("A3")).toBeInTheDocument());
    expect(FILTER_CALLS).not.toContainEqual(["code", "ilike", "*a1*"]);
  });

  it("toont de foutmelding als de AI niet kan helpen", async () => {
    AI.requestFilterPlan.mockRejectedValueOnce(new Error("Het AI-tegoed is op."));
    await openPage();
    fireEvent.change(screen.getByLabelText("Zoeken in gewone taal"), { target: { value: "iets" } });
    fireEvent.click(screen.getByRole("button", { name: "Filters maken" }));
    expect(await screen.findByText("Het AI-tegoed is op.")).toBeInTheDocument();
  });
});

describe("meerdere filters en periode op de Ramses-correctiespagina", () => {
  it("houdt het filter op een kolom actief als je een andere kolom kiest", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Code" }));
    fireEvent.change(screen.getByLabelText("Filterwaarde"), { target: { value: "a1" } });
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "ilike", "*a1*"]), { timeout: 3000 });

    await new Promise((r) => setTimeout(r, 50));
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    const tijdstip = await screen.findByRole("option", { name: "Tijdstip" });
    FILTER_CALLS.length = 0;
    fireEvent.click(tijdstip);
    expect(screen.getByRole("button", { name: "Filter op Code verwijderen" })).toBeInTheDocument();
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["code", "ilike", "*a1*"]), { timeout: 3000 });

    fireEvent.click(screen.getByRole("button", { name: "Filter op Code verwijderen" }));
    expect(screen.queryByRole("button", { name: "Filter op Code verwijderen" })).not.toBeInTheDocument();
  });

  it("filtert met een periodeknop op de datumkolom", async () => {
    await openPage();
    FILTER_CALLS.length = 0;
    fireEvent.click(screen.getByRole("button", { name: "Dit jaar" }));
    const year = new Date().getFullYear();
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["dt_dn", "gte", `${year}-01-01`]));
    expect(FILTER_CALLS).toContainEqual(["dt_dn", "lt", `${year + 1}-01-01`]);
  });
});

describe("capaciteit in liters", () => {
  it("zet L achter de capaciteit van cilinders en bundels", async () => {
    await openPage();
    expect(screen.getByText("800 L")).toBeInTheDocument();
    expect(screen.getByText("2 L")).toBeInTheDocument();
    // A pallet has no capacity: no number with a unit appears in its row.
    const palletRow = screen.getByText("Cilinder pallets").closest("tr") as HTMLTableRowElement;
    expect(palletRow.textContent).not.toMatch(/\d\s*L/);
  });

  it("kiest de capaciteit met liter, terwijl er op het getal gefilterd wordt", async () => {
    await openPage();
    fireEvent.click(screen.getByRole("combobox", { name: /Kolom kiezen om op te filteren/ }));
    fireEvent.click(await screen.findByRole("option", { name: "Capaciteit" }));
    // Let the column list finish closing first; it hands focus back to its own button.
    await new Promise((resolve) => setTimeout(resolve, 50));
    fireEvent.click(screen.getByRole("button", { name: "Waarden kiezen" }));

    FILTER_CALLS.length = 0;
    fireEvent.click(await screen.findByRole("option", { name: /^2 L/ }));
    await waitFor(() => expect(FILTER_CALLS).toContainEqual(["Capaciteit", "in", "(2)"]));

    const chip = screen.getByRole("button", { name: "Filter op Capaciteit verwijderen" }).closest("span") as HTMLElement;
    expect(chip.textContent).toContain("2 L");
  });
});

describe("persoonlijke kolomvolgorde in de database", () => {
  const settingsKey = "column_order_RamsesCorrecties_u1";
  const header = (label: string) => screen.getByRole("button", { name: `Sorteer op ${label}` }).closest("th") as HTMLElement;

  it("leest de volgorde van dit account uit de database", async () => {
    SETTINGS.orderValues[settingsKey] = JSON.stringify(["type", "code"]);
    try {
      await openPage();
      await waitFor(() => expect(document.querySelector("thead th")).toHaveTextContent("Type"));
      const headers = [...document.querySelectorAll("thead th")];
      expect(headers[0]).toHaveTextContent("Type");
      expect(headers[1]).toHaveTextContent("Code");
      expect(SETTINGS.getByKey).toHaveBeenCalledWith(settingsKey);
    } finally {
      delete SETTINGS.orderValues[settingsKey];
    }
  });

  it("slaat de nieuwe volgorde na het slepen op onder dit account", async () => {
    await openPage();
    const typeHeader = header("Type");
    const codeHeader = header("Code");
    await waitFor(() => expect(typeHeader).toHaveAttribute("draggable", "true"));
    SETTINGS.upsert.mockClear();

    fireEvent.dragStart(typeHeader, { dataTransfer: { effectAllowed: "" } });
    fireEvent.drop(codeHeader, { dataTransfer: {} });

    await waitFor(() =>
      expect(SETTINGS.upsert).toHaveBeenCalledWith(
        settingsKey,
        JSON.stringify(["type", "code", "Capaciteit", "Klant", "Debiteurnummer"]),
        expect.stringContaining("RamsesCorrecties"),
      ),
    );
  });

  it("slaat ook het herstellen van de standaardvolgorde in de database op", async () => {
    SETTINGS.orderValues[settingsKey] = JSON.stringify(["type", "code"]);
    try {
      await openPage();
      const restore = await screen.findByRole("button", { name: "Volgorde herstellen" });
      SETTINGS.upsert.mockClear();
      fireEvent.click(restore);
      await waitFor(() => expect(SETTINGS.upsert).toHaveBeenCalledWith(settingsKey, "[]", expect.any(String)));
    } finally {
      delete SETTINGS.orderValues[settingsKey];
    }
  });
});

describe("vaste kolomkoppen en kleurindeling", () => {
  it("houdt de kolomkoppen direct in één scrollcontainer vast", async () => {
    await openPage();
    const thead = document.querySelector("thead") as HTMLElement;
    const table = thead.closest("table") as HTMLElement;
    const scrollWrapper = table.parentElement as HTMLElement;
    expect(thead.className).toContain("sticky");
    expect(thead.className).toContain("top-0");
    expect(scrollWrapper.className).toContain("overflow-auto");
    expect(scrollWrapper.className).toContain("max-h-[68vh]");
    expect(scrollWrapper.parentElement?.className).not.toContain("overflow-auto");
  });

  it("toont de kleurencodes per kolomgroep met hoog tekstcontrast", async () => {
    await openPage();
    expect(screen.getByText("Cilinder & capaciteit")).toBeInTheDocument();
    expect(screen.getByText("Afgeboekt op")).toBeInTheDocument();
    expect(screen.getByText("Retour via")).toBeInTheDocument();

    const typeHeader = screen.getByRole("button", { name: "Sorteer op Type" }).closest("th") as HTMLElement;
    const klantHeader = screen.getByRole("button", { name: "Sorteer op Klant" }).closest("th") as HTMLElement;
    expect(typeHeader.className).toContain("border-t-sol-blue");
    expect(typeHeader.className).toContain("bg-slate-100");
    expect(typeHeader.className).toContain("text-slate-900");
    expect(klantHeader.className).toContain("border-t-sol-coral");
    expect(klantHeader.className).toContain("text-slate-900");
  });
});
