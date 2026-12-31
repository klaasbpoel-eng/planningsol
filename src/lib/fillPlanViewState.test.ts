import { describe, it, expect } from "vitest";
import {
  exportDays,
  fillProductSelection,
  readFillView,
  sortFillItems,
  validFillDay,
} from "./fillPlanViewState";
import type { FillPlanDay, FillPlanItem } from "./fillPlanning";

describe("vulplanning selectie", () => {
  it("herstelt selectie na herladen vanuit het adres", () => {
    const state = readFillView(
      new URLSearchParams(
        "tab=vulplanning&vul_locatie=Tilburg&vul_periode=15&vul_dag=2026-12-15&vul_weergave=perProduct&vul_zoek=argon&vul_buffer=10&vul_buffermodus=percent&vul_methode=weekday_avg",
      ),
    );
    expect(state).toMatchObject({
      loc: "Tilburg",
      horizonDays: 15,
      selectedDay: "2026-12-15",
      view: "perProduct",
      q: "argon",
      safetyBuffer: 10,
      safetyBufferMode: "percent",
      method: "weekday_avg",
    });
  });
  it("herstelt bestellijst-weergave vanuit het adres", () => {
    const state = readFillView(
      new URLSearchParams("tab=vulplanning&vul_weergave=bestellijst&vul_locatie=Emmen"),
    );
    expect(state.view).toBe("bestellijst");
    expect(state.loc).toBe("Emmen");
  });
  it("gebruikt veilige standaardkeuzes bij ongeldige waarden", () => {
    expect(
      readFillView(
        new URLSearchParams(
          "vul_periode=0&vul_buffer=-10&vul_locatie=Amsterdam&vul_methode=onbekend",
        ),
      ),
    ).toMatchObject({
      loc: "Alle",
      horizonDays: 5,
      safetyBuffer: 0,
      method: "ewma_seasonal",
    });
  });
  it("herstelt servicegraad naar een beschikbare keuze", () => {
    expect(
      readFillView(
        new URLSearchParams("vul_buffermodus=service_level&vul_buffer=0"),
      ).safetyBuffer,
    ).toBe(95);
    expect(
      readFillView(
        new URLSearchParams("vul_buffermodus=service_level&vul_buffer=99"),
      ).safetyBuffer,
    ).toBe(99);
  });
  it("behoudt een geldige dag en kiest anders de eerste beschikbare werkdag", () => {
    const days = [{ date: "2026-12-14" }, { date: "2026-12-15" }];
    expect(validFillDay(days, "2026-12-15")).toBe("2026-12-15");
    expect(validFillDay(days, "2026-12-20")).toBe("2026-12-14");
    expect(validFillDay([], "2026-12-14")).toBe("");
  });
  it("exporteert alleen de geselecteerde dag of de volledige periode", () => {
    const days = [
      { date: "2026-12-14" },
      { date: "2026-12-15" },
    ] as FillPlanDay[];
    expect(exportDays(days, "2026-12-15", "day")).toEqual([days[1]]);
    expect(exportDays(days, "2026-12-15", "period")).toEqual(days);
  });
  it("filtert vulacties zonder de bestaande productvolgorde te veranderen", () => {
    const items = [
      { totalSuggestedFill: 0, product: "A" },
      { totalSuggestedFill: 2, product: "B" },
    ] as FillPlanItem[];
    expect(fillProductSelection(items, true)).toEqual([items[1]]);
    expect(fillProductSelection(items, false)).toEqual(items);
  });
  it("sorteert dagregels op vuladvies, product of verpakking zonder bronmutatie", () => {
    const items = [
      { product: "Zuurstof", packageType: "Cilinder", suggestedFill: 8 },
      { product: "Argon", packageType: "Bundel", suggestedFill: 2 },
    ];
    expect(sortFillItems(items, "fill")[0].product).toBe("Zuurstof");
    expect(sortFillItems(items, "product")[0].product).toBe("Argon");
    expect(sortFillItems(items, "package")[0].packageType).toBe("Bundel");
    expect(items[0].product).toBe("Zuurstof");
  });
});
