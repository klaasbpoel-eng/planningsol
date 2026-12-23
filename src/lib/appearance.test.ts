import { describe, expect, it, beforeEach } from "vitest";
import {
  DEFAULT_APPEARANCE,
  applyAppearance,
  parseAppearance,
} from "./appearance";

describe("appearance voorkeuren", () => {
  beforeEach(() => {
    delete document.documentElement.dataset.solPreset;
    delete document.documentElement.dataset.solBackdrop;
  });

  it("valt veilig terug op standaard bij lege of ongeldige data", () => {
    expect(parseAppearance(null)).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance("{kapot")).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance(JSON.stringify({ preset: "onbekend", backdrop: "weird" }))).toEqual(DEFAULT_APPEARANCE);
  });

  it("behoudt geldige preset- en achtergrondwaarden", () => {
    expect(parseAppearance(JSON.stringify({ preset: "sol-pure", backdrop: "motif" }))).toEqual({
      preset: "sol-pure",
      backdrop: "motif",
    });
  });

  it("zet data-attributen op het root-element", () => {
    applyAppearance({ preset: "sol-contrast", backdrop: "plain" });
    expect(document.documentElement.dataset.solPreset).toBe("sol-contrast");
    expect(document.documentElement.dataset.solBackdrop).toBe("plain");
  });
});
