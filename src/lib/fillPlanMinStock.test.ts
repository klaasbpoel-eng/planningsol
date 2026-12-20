import { describe, expect, it } from "vitest";
import type { FillPlanProductInput } from "@/lib/fillPlanning";
import {
  buildMinStockKey,
  buildSpecificMinStockKey,
  computeOptimalMinStockCatalog,
  DEFAULT_MIN_STOCK_CONFIG,
  getMinStockForItem,
  parseMinStockConfig,
  resolveEffectiveMinStockMap,
  serializeMinStockConfig,
} from "./fillPlanMinStock";

function makeInput(
  overrides: Partial<FillPlanProductInput> = {},
): FillPlanProductInput {
  return {
    key: "k1",
    product: "Argon 4.8",
    packageType: "Cilinders",
    location: "Emmen",
    capacityPerUnit: 50,
    displayCapacityLiters: 50,
    isBundle: false,
    packSize: 1,
    startStock: 20,
    weekdayTotals12w: [0, 0, 0, 0, 0],
    customerSchedules: [],
    ...overrides,
  };
}

describe("optimale minimumvoorraad op basis van Afname", () => {
  it("berekent voor snellopende vulrek-cilinders een realistische (s, nQ)-buffer en voor trage rek-gassen een lage drempel", () => {
    const fastArgon = makeInput({
      key: "fast",
      product: "Argon 4.8",
      weekdayTotals12w: [120, 120, 120, 120, 120], // 600 cil / 12 wkn = 10 cil/dag
      weekdayBuckets12w: [
        [14, 8, 11, 9, 12, 10, 7, 13, 10, 9, 8, 9],
        [10, 12, 9, 11, 8, 10, 14, 9, 11, 8, 10, 8],
        [9, 10, 13, 8, 11, 9, 10, 12, 9, 10, 11, 8],
        [11, 9, 10, 12, 9, 11, 8, 10, 13, 9, 10, 8],
        [10, 11, 8, 10, 12, 9, 11, 8, 10, 12, 9, 10],
      ],
    });
    const slowNitrogen50 = makeInput({
      key: "slow",
      product: "Stikstof 5.0",
      weekdayTotals12w: [6, 0, 6, 0, 4], // 16 cil / 12 wkn
      weekdayBuckets12w: [
        [3, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 3, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 2, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      ],
    });

    const catalog = computeOptimalMinStockCatalog([fastArgon, slowNitrogen50]);
    const fastRow = catalog.find((r) => r.product === "Argon 4.8")!;
    const slowRow = catalog.find((r) => r.product === "Stikstof 5.0")!;

    expect(fastRow.regime).toBe("snelloper");
    expect(fastRow.optimalMinStock).toBeGreaterThanOrEqual(8);
    expect(fastRow.optimalMinStock).toBeLessThanOrEqual(16);

    expect(slowRow.regime).toBe("periodiek");
    expect(slowRow.optimalMinStock).toBeGreaterThanOrEqual(2);
    expect(slowRow.optimalMinStock).toBeLessThanOrEqual(4);
  });

  it("geeft periodieke gassen een slank minimum op basis van eigen afname en houdt incidentele/inactieve producten op 0", () => {
    const lumpyMix = makeInput({
      key: "mix",
      product: "Menggas 18% CO2 in Argon",
      location: "Tilburg",
      startStock: 0,
      weekdayTotals12w: [4, 0, 4, 0, 4], // 12 cilinders in 3 leveringen van 4
      weekdayBuckets12w: [
        [4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 0, 0],
      ],
    });
    const rareMix = makeInput({
      key: "rare",
      product: "Zeldzaam Kalibratiegas",
      location: "Emmen",
      startStock: 0,
      weekdayTotals12w: [2, 0, 0, 0, 0], // Slechts 1× in 12 weken -> incidenteel (0 min.)
      weekdayBuckets12w: [
        [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ],
    });
    const deadGas = makeInput({
      key: "dead",
      product: "Oud Kalibratiegas",
      startStock: 0,
      weekdayTotals12w: [0, 0, 0, 0, 0],
      customerSchedules: [],
    });

    const map = resolveEffectiveMinStockMap(
      [lumpyMix, rareMix, deadGas],
      DEFAULT_MIN_STOCK_CONFIG,
    );

    expect(getMinStockForItem(lumpyMix, map)).toBe(3);
    expect(getMinStockForItem(rareMix, map)).toBe(0);
    expect(getMinStockForItem(deadGas, map)).toBe(0);
  });

  it("berekent optimale voorraad per product en vestiging volledig los van voorraden of afname op de andere vestiging", () => {
    const emmen200 = makeInput({
      key: "e200",
      product: "Argon in Bundles",
      packageType: "Bundles",
      location: "Emmen",
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 0,
      weekdayTotals12w: [64, 0, 0, 0, 0], // 4 bundels / 12 wkn
    });
    const emmen300 = makeInput({
      key: "e300",
      product: "Argon 300bar in Bundles",
      packageType: "Bundles 300 bar",
      location: "Emmen",
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 0,
      weekdayTotals12w: [192, 192, 192, 192, 192], // 60 bundels / 12 wkn
    });
    const tilburg300 = makeInput({
      key: "t300",
      product: "Argon 300bar in Bundles",
      packageType: "Bundles 300 bar",
      location: "Tilburg",
      displayCapacityLiters: 800,
      isBundle: true,
      packSize: 16,
      startStock: 500, // Hoge voorraad in Tilburg mag de optimale minimumvoorraad niet beïnvloeden
      weekdayTotals12w: [192, 0, 192, 0, 192], // 36 bundels / 12 wkn
    });

    expect(buildSpecificMinStockKey(emmen200)).not.toBe(
      buildSpecificMinStockKey(emmen300),
    );

    // Emmen-minimum blijft identiek met of zonder Tilburg-input erbij
    const mapOnlyEmmen = resolveEffectiveMinStockMap(
      [emmen200, emmen300],
      DEFAULT_MIN_STOCK_CONFIG,
    );
    const mapBoth = resolveEffectiveMinStockMap(
      [emmen200, emmen300, tilburg300],
      DEFAULT_MIN_STOCK_CONFIG,
    );

    expect(getMinStockForItem(emmen300, mapBoth)).toBe(
      getMinStockForItem(emmen300, mapOnlyEmmen),
    );
    expect(getMinStockForItem(tilburg300, mapBoth)).toBeGreaterThan(0);
  });

  it("migreert bestaande handmatige waarden uit app_settings als overrides en staat 0-override toe", () => {
    const itemA = makeInput({
      key: "a",
      product: "Kooldioxide 4.0",
      location: "Tilburg",
      capacityPerUnit: 40,
      displayCapacityLiters: 40,
      weekdayTotals12w: [12, 12, 12, 12, 12],
    });
    const itemB = makeInput({
      key: "b",
      product: "Helium 5.0",
      location: "Emmen",
      capacityPerUnit: 50,
      displayCapacityLiters: 50,
      weekdayTotals12w: [12, 12, 12, 12, 12],
    });

    // Bestaande platte JSON uit app_settings met 1 handmatige minimumvoorraad
    const legacyRaw = JSON.stringify({ [buildMinStockKey(itemA)]: 9 });
    const migrated = parseMinStockConfig(legacyRaw);
    expect(migrated.autoOptimal).toBe(true);

    const resolved = resolveEffectiveMinStockMap([itemA, itemB], migrated);
    expect(getMinStockForItem(itemA, resolved)).toBe(9);
    expect(getMinStockForItem(itemB, resolved)).toBeGreaterThan(0);

    // Expliciet uitschakelen van itemB met override = 0
    const withZero = parseMinStockConfig(
      serializeMinStockConfig(
        {
          ...migrated,
          autoSynced: true,
          overrides: {
            ...migrated.overrides,
            [buildSpecificMinStockKey(itemB)]: 0,
          },
        },
        resolved,
      ),
    );
    const resolvedAfterZero = resolveEffectiveMinStockMap(
      [itemA, itemB],
      withZero,
    );
    expect(getMinStockForItem(itemA, resolvedAfterZero)).toBe(9);
    expect(getMinStockForItem(itemB, resolvedAfterZero)).toBe(0);
  });
});
