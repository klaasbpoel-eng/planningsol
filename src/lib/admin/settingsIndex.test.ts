import { describe, expect, it } from "vitest";
import { resolveSettingsTab, searchSettings, technicalTabFor } from "./settingsIndex";

describe("instellingen vinden", () => {
  it("vindt een instelling op naam of trefwoord", () => {
    expect(searchSettings("vakantie").map((e) => e.id)).toEqual(["verloftypes"]);
    expect(searchSettings("pellets").map((e) => e.id)).toEqual(["droogijs"]);
    expect(searchSettings("klant standaard").map((e) => e.id)).toEqual(["standaardklant"]);
    expect(searchSettings("  ")).toEqual([]);
    expect(searchSettings("server")).toEqual([]);
  });

  it("laat oude tabbladen doorverwijzen", () => {
    expect(resolveSettingsTab("general")).toBe("production");
    expect(resolveSettingsTab(null)).toBe("production");
    expect(resolveSettingsTab("planning")).toBe("planning");
    expect(technicalTabFor("deployment")).toBe("server");
    expect(technicalTabFor("migration")).toBe("gegevens");
    expect(technicalTabFor("customers")).toBeNull();
  });
});
