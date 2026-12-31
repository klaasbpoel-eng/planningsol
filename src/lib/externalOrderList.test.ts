import { describe, it, expect } from "vitest";
import {
  buildExternalItemKey,
  computeExternalOrderList,
  DEFAULT_EXTERNAL_ORDER_SETTINGS,
  type ExternalPurchaseOrderRecord,
} from "./externalOrderList";
import { buildExternalOrderListPdf } from "./pdf/externalOrderListPdf";
import type { FillPlanProductInput } from "./fillPlanning";
import type { ItalyProductsConfig } from "./fillPlanItaly";

const italyConfig: ItalyProductsConfig = {
  initialized: true,
  products: ["helium 5.0", "stikstof protoxide", "argon 6.0"],
};

function makeInput(overrides: Partial<FillPlanProductInput> = {}): FillPlanProductInput {
  return {
    key: overrides.key ?? "k1",
    product: overrides.product ?? "Helium 5.0",
    packageType: overrides.packageType ?? "Cilinders 200 bar",
    location: overrides.location ?? "Emmen",
    capacityPerUnit: overrides.capacityPerUnit ?? 50,
    displayCapacityLiters: overrides.displayCapacityLiters ?? 50,
    isBundle: overrides.isBundle ?? false,
    packSize: overrides.packSize ?? 1,
    startStock: overrides.startStock ?? 10,
    // 24 stuks in 12 weken = 2/wk
    weekdayTotals12w: overrides.weekdayTotals12w ?? [6, 6, 4, 4, 4],
    customerSchedules: [],
  };
}

describe("computeExternalOrderList", () => {
  it("filtert strikt op externe producten en classificeert urgentie o.b.v. 10 weken levertijd", () => {
    const inputs: FillPlanProductInput[] = [
      // Eigen vulling -> mag niet op bestellijst komen
      makeInput({ key: "own", product: "Zuurstof 3.5", startStock: 0, weekdayTotals12w: [24, 0, 0, 0, 0] }),
      // Direct bestellen: vraag 2/wk, levertijd 10 wk -> bestelpunt 20, doel 28 (10+4 wk), voorraad 6 -> direct, advies 22
      makeInput({ key: "he-direct", product: "Helium 5.0", startStock: 6, weekdayTotals12w: [6, 6, 4, 4, 4] }),
      // Binnenkort: vraag 2/wk, levertijd 10 wk -> bestelpunt 20, soonThreshold 24 (12 wk), voorraad 22 -> binnenkort, advies 6
      makeInput({ key: "n2o-soon", product: "Stikstof Protoxide", startStock: 22, weekdayTotals12w: [6, 6, 4, 4, 4] }),
      // Op orde: vraag 1/wk, voorraad 30 -> 30 wk dekking -> ok, advies 0
      makeInput({ key: "ar-ok", product: "Argon 6.0", startStock: 30, weekdayTotals12w: [4, 4, 4, 0, 0] }),
    ];

    const result = computeExternalOrderList(inputs, {
      italyConfig,
      openOrders: [],
      settings: DEFAULT_EXTERNAL_ORDER_SETTINGS,
    });

    expect(result.items.map((i) => i.product)).toEqual([
      "Helium 5.0",
      "Stikstof Protoxide",
      "Argon 6.0",
    ]);
    expect(result.counts).toEqual({ direct: 1, binnenkort: 1, onderweg: 0, ok: 1 });
    expect(result.items[0]).toMatchObject({
      urgency: "direct",
      suggestedOrderQty: 22,
      reorderPoint: 20,
      targetStock: 28,
    });
    expect(result.items[1]).toMatchObject({
      urgency: "binnenkort",
      suggestedOrderQty: 6,
    });
    expect(result.items[2]).toMatchObject({
      urgency: "ok",
      suggestedOrderQty: 0,
    });
  });

  it("telt openstaande bestellingen (onderweg) mee zodat er niet dubbel besteld wordt", () => {
    const heInput = makeInput({
      key: "he-1",
      product: "Helium 5.0",
      location: "Emmen",
      startStock: 6,
      weekdayTotals12w: [6, 6, 4, 4, 4], // 2/wk -> doel 28
    });
    const itemKey = buildExternalItemKey({
      location: "Emmen",
      product: "Helium 5.0",
      capacityLiters: 50,
      isBundle: false,
      pressure: "200",
    });
    const openOrder: ExternalPurchaseOrderRecord = {
      id: "ord-1",
      item_key: itemKey,
      product: "Helium 5.0",
      package_type: "Cilinders 200 bar",
      location: "Emmen",
      capacity_liters: 50,
      is_bundle: false,
      quantity: 24,
      supplier: "SOL Italië",
      order_reference: "PO-2026-99",
      ordered_at: "2026-12-30T10:00:00Z",
      expected_delivery_date: "2027-03-10",
      status: "ordered",
      received_at: null,
      notes: null,
      created_at: "2026-12-30T10:00:00Z",
    };

    const result = computeExternalOrderList([heInput], {
      italyConfig,
      openOrders: [openOrder],
      settings: DEFAULT_EXTERNAL_ORDER_SETTINGS,
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      currentStock: 6,
      inTransit: 24,
      effectiveStock: 30,
      urgency: "onderweg",
      suggestedOrderQty: 0,
      earliestExpectedDate: "2027-03-10",
    });
    expect(result.counts.onderweg).toBe(1);
    expect(result.totalInTransitUnits).toBe(24);
  });

  it("voegt Emmen + Tilburg samen tot één NL-bestellijst met vestigingsuitsplitsing", () => {
    const inputs: FillPlanProductInput[] = [
      makeInput({
        key: "he-em",
        product: "Helium 5.0",
        location: "Emmen",
        startStock: 4,
        weekdayTotals12w: [6, 6, 0, 0, 0], // 1/wk
      }),
      makeInput({
        key: "he-tb",
        product: "Helium 5.0",
        location: "Tilburg",
        startStock: 2,
        weekdayTotals12w: [6, 6, 0, 0, 0], // 1/wk
      }),
    ];

    const result = computeExternalOrderList(inputs, {
      italyConfig,
      openOrders: [],
      settings: { ...DEFAULT_EXTERNAL_ORDER_SETTINGS, combineLocations: true },
      location: "Alle",
    });

    expect(result.items).toHaveLength(1);
    expect(result.items[0].location).toBe("Emmen + Tilburg");
    expect(result.items[0].currentStock).toBe(6);
    expect(result.items[0].weeklyDemand).toBeCloseTo(2, 5);
    expect(result.items[0].suggestedOrderQty).toBe(22);
    expect(result.items[0].sourceKeys).toHaveLength(2);
    expect(result.items[0].sourceKeys.map((s) => s.location).sort()).toEqual(["Emmen", "Tilburg"]);
  });

  it("genereert een geldige PDF voor de bestellijst", async () => {
    const inputs = [makeInput({ product: "Helium 5.0", startStock: 2 })];
    const summary = computeExternalOrderList(inputs, {
      italyConfig,
      openOrders: [],
      settings: DEFAULT_EXTERNAL_ORDER_SETTINGS,
    });
    const { report, filename } = await buildExternalOrderListPdf({
      lines: summary.items.map((item) => ({ item, orderQty: item.suggestedOrderQty })),
      settings: DEFAULT_EXTERNAL_ORDER_SETTINGS,
      locationLabel: "Emmen",
      supplier: "SOL Italië",
      orderReference: "PO-TEST-1",
      notes: "Graag op eerstvolgende zending",
      generatedAt: new Date("2026-12-31T08:00:00Z"),
    });

    expect(filename).toBe("Bestellijst_SOL_Italie_2026-12-31.pdf");
    const pdfBytes = report.doc.output("arraybuffer");
    const header = new TextDecoder().decode(new Uint8Array(pdfBytes).slice(0, 8));
    expect(header).toMatch(/^%PDF-1\./);
    expect(report.doc.getNumberOfPages()).toBe(1);
  });
});
