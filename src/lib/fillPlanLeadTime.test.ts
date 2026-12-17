import { describe, expect, it } from "vitest";
import {
  buildLeadTimeKey,
  DEFAULT_LEAD_TIME_CONFIG,
  getLeadTimeForItem,
  hasCustomLeadTime,
  maxConfiguredLeadTime,
  parseLeadTimeConfig,
  serializeLeadTimeConfig,
} from "./fillPlanLeadTime";

describe("fillPlanLeadTime", () => {
  it("gebruikt standaard 1 werkdag doorlooptijd voor zowel cilinders als bundels", () => {
    expect(DEFAULT_LEAD_TIME_CONFIG.defaultDays).toBe(1);
    expect(
      getLeadTimeForItem(
        {
          location: "Emmen",
          product: "Argon 5.0 in Bundles 300bar",
          packageType: "Bundel 300 Bar",
          displayCapacityLiters: 800,
          isBundle: true,
        },
        DEFAULT_LEAD_TIME_CONFIG,
      ),
    ).toBe(1);
    expect(
      getLeadTimeForItem(
        {
          location: "Tilburg",
          product: "Weldmix 15 in Cylinders",
          packageType: "Cylinders",
          capacityPerUnit: 50,
          isBundle: false,
        },
        DEFAULT_LEAD_TIME_CONFIG,
      ),
    ).toBe(1);
  });

  it("onderscheidt 200 bar en 300 bar en cilinders vs bundels, en normaliseert 300 bar naar Emmen", () => {
    const cyl200 = buildLeadTimeKey({
      location: "Emmen",
      product: "Argon 4.8 in Cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      isBundle: false,
    });
    const cyl300Emmen = buildLeadTimeKey({
      location: "Emmen",
      product: "Argon 4.8 in Cylinders 300bar",
      packageType: "Cylinders 300 Bar",
      capacityPerUnit: 50,
      isBundle: false,
    });
    const cyl300Tilburg = buildLeadTimeKey({
      location: "Tilburg",
      product: "Argon 4.8 in Cylinders 300bar",
      packageType: "Cylinders 300 Bar",
      capacityPerUnit: 50,
      isBundle: false,
    });
    const bundle300 = buildLeadTimeKey({
      location: "Emmen",
      product: "Argon 4.8 in Bundles 300bar",
      packageType: "Bundel 300 Bar",
      displayCapacityLiters: 800,
      isBundle: true,
    });

    expect(cyl200).not.toBe(cyl300Emmen);
    expect(cyl300Emmen).toBe(cyl300Tilburg);
    expect(cyl300Emmen).not.toBe(bundle300);
  });

  it("ondersteunt doorlooptijden langer dan 2 werkdagen (bv. 3 of 5 werkdagen) en bewaart alleen echte afwijkingen", () => {
    const menggas = {
      location: "Tilburg",
      product: "5%H2 + 10%CO2 in N2 in Cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      isBundle: false,
    };
    const stdArgon = {
      location: "Emmen",
      product: "Argon 4.8 in Cylinders",
      packageType: "Cylinders",
      capacityPerUnit: 50,
      isBundle: false,
    };

    const raw = serializeLeadTimeConfig({
      defaultDays: 1,
      overrides: {
        [buildLeadTimeKey(menggas)]: 4,
        [buildLeadTimeKey(stdArgon)]: 1, // gelijk aan standaard -> weglaten
      },
    });
    const parsed = parseLeadTimeConfig(raw);

    expect(parsed.defaultDays).toBe(1);
    expect(Object.keys(parsed.overrides)).toHaveLength(1);
    expect(getLeadTimeForItem(menggas, parsed)).toBe(4);
    expect(hasCustomLeadTime(menggas, parsed)).toBe(true);
    expect(getLeadTimeForItem(stdArgon, parsed)).toBe(1);
    expect(hasCustomLeadTime(stdArgon, parsed)).toBe(false);
    expect(maxConfiguredLeadTime(parsed)).toBe(4);
  });
});
