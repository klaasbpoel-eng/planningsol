import { describe, expect, it } from "vitest";
import {
  buildInterchangeablePoolKey,
  DEFAULT_INTERCHANGEABLE_CONFIG,
  DEFAULT_STIKSTOF_BUNDLE_GROUP,
  parseInterchangeableConfig,
  serializeInterchangeableConfig,
} from "./fillPlanInterchangeable";

const ENABLED_STIKSTOF_CONFIG = {
  initialized: true,
  groups: [{ ...DEFAULT_STIKSTOF_BUNDLE_GROUP, enabled: true }],
};

describe("fillPlanInterchangeable", () => {
  it("koppelt standaard geen zuiverheden zonder expliciet inschakelen", () => {
    const n48Default = buildInterchangeablePoolKey(
      {
        product: "Stikstof 4.8 in Bundles",
        packageType: "Bundles",
        location: "Emmen",
        displayCapacityLiters: 800,
        isBundle: true,
      },
      DEFAULT_INTERCHANGEABLE_CONFIG,
    );
    expect(n48Default).toBeNull();
  });

  it("koppelt Stikstof 4.8 en Stikstof 5.0 bundels binnen dezelfde vestiging, druk en inhoud wanneer ingeschakeld", () => {
    const n48Emmen = buildInterchangeablePoolKey(
      {
        product: "Stikstof 4.8 in Bundles",
        packageType: "Bundles",
        location: "Emmen",
        displayCapacityLiters: 800,
        isBundle: true,
      },
      ENABLED_STIKSTOF_CONFIG,
    );
    const n50Emmen = buildInterchangeablePoolKey(
      {
        product: "Stikstof 5.0 in Bundles",
        packageType: "Bundles",
        location: "Emmen",
        displayCapacityLiters: 800,
        isBundle: true,
      },
      ENABLED_STIKSTOF_CONFIG,
    );
    const n50Tilburg = buildInterchangeablePoolKey(
      {
        product: "Stikstof 5.0 in Bundles",
        packageType: "Bundles",
        location: "Tilburg",
        displayCapacityLiters: 800,
        isBundle: true,
      },
      ENABLED_STIKSTOF_CONFIG,
    );
    const n50Emmen300Bar = buildInterchangeablePoolKey(
      {
        product: "Stikstof 5.0 in Bundles 300bar",
        packageType: "Bundel 300 Bar",
        location: "Emmen",
        displayCapacityLiters: 800,
        isBundle: true,
      },
      ENABLED_STIKSTOF_CONFIG,
    );
    const n50Cilinder = buildInterchangeablePoolKey(
      {
        product: "Stikstof 5.0 in Cylinders",
        packageType: "Cylinders",
        location: "Emmen",
        capacityPerUnit: 50,
        isBundle: false,
      },
      ENABLED_STIKSTOF_CONFIG,
    );

    expect(n48Emmen).toBeTruthy();
    expect(n48Emmen).toBe(n50Emmen);
    expect(n48Emmen).not.toBe(n50Tilburg); // andere vestiging deelt nooit voorraad
    expect(n48Emmen).not.toBe(n50Emmen300Bar); // 200 bar vs 300 bar deelt nooit voorraad
    expect(n50Cilinder).toBeNull(); // standaard alleen bundels
  });

  it("serialiseert en parset aangepaste uitwisselbare koppels (ook lege lijst wanneer uitgezet)", () => {
    const raw = serializeInterchangeableConfig({
      initialized: true,
      groups: [
        {
          id: "argon-both",
          label: "Argon 4.8 ↔ Argon 5.0",
          products: ["Argon 4.8 in Cylinders", "Argon 5.0 in Bundles"],
          scope: "both",
          enabled: true,
        },
      ],
    });
    const parsed = parseInterchangeableConfig(raw);
    expect(parsed.initialized).toBe(true);
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].products).toEqual(["argon 4.8", "argon 5.0"]);

    const emptyRaw = serializeInterchangeableConfig({
      initialized: true,
      groups: [],
    });
    expect(parseInterchangeableConfig(emptyRaw).groups).toEqual([]);
  });
});
