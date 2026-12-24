import { describe, expect, it } from "vitest";
import {
  buildDryIceOrderPayload,
  extractQuickCustomers,
  formatDryIceKgInput,
  getPackagingCapacityKg,
  parseDryIceKgInput,
  resolveDefaultProductTypeId,
  resolvePackagingForQuantity,
  shouldKeepPackagingForQuantity,
} from "./dryIceQuickEntry";

describe("dryIceQuickEntry", () => {
  it("parses valid Dutch and standard decimal kg inputs and rejects invalid values", () => {
    expect(parseDryIceKgInput("360")).toBe(360);
    expect(parseDryIceKgInput(" 12,5 ")).toBe(12.5);
    expect(parseDryIceKgInput("25.75")).toBe(25.75);
    expect(parseDryIceKgInput("")).toBeNull();
    expect(parseDryIceKgInput("0")).toBeNull();
    expect(parseDryIceKgInput("-10")).toBeNull();
    expect(parseDryIceKgInput("abc")).toBeNull();
  });

  it("formats numeric weights cleanly", () => {
    expect(formatDryIceKgInput(120)).toBe("120");
    expect(formatDryIceKgInput(12.5)).toBe("12.5");
    expect(formatDryIceKgInput(0)).toBe("");
  });

  it("extracts most frequent customers with latest volume and product metadata", () => {
    const result = extractQuickCustomers([
      {
        customer_id: "c-sol",
        customer_name: "SOL",
        quantity_kg: 120,
        product_type_id: "pt-9",
        packaging_id: "pkg-1",
        scheduled_date: "2026-12-10",
      },
      {
        customer_id: "c-sol",
        customer_name: "SOL",
        quantity_kg: 360,
        product_type_id: "pt-9",
        packaging_id: "pkg-2",
        scheduled_date: "2026-12-17",
      },
      {
        customer_id: "c-sanq",
        customer_name: "Sanquin Deventer",
        quantity_kg: 200,
        product_type_id: "pt-9",
        packaging_id: null,
        scheduled_date: "2026-12-18",
      },
      {
        customer_id: null,
        customer_name: "Legacy zonder id",
        quantity_kg: 50,
        product_type_id: "pt-9",
        packaging_id: null,
        scheduled_date: "2026-12-18",
      },
    ]);

    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      customerId: "c-sol",
      customerName: "SOL",
      orderCount: 2,
      lastQuantityKg: 360,
      lastPackagingId: "pkg-2",
    });
    expect(result[1].customerId).toBe("c-sanq");
  });

  it("resolves default product type preferring configured ID then 9mm pellets", () => {
    const types = [
      { id: "pt-1", name: "Blokken" },
      { id: "pt-2", name: "Pellets 9mm" },
    ];
    expect(resolveDefaultProductTypeId(types, "pt-1")).toBe("pt-1");
    expect(resolveDefaultProductTypeId(types, "missing")).toBe("pt-2");
    expect(resolveDefaultProductTypeId(types)).toBe("pt-2");
  });

  it("builds order payload respecting EPS box counts and Kunststof wheels", () => {
    const payload = buildDryIceOrderPayload({
      orderNumber: "DI-20261217-001",
      customerId: "c-1",
      customerName: "SOL",
      quantityKg: 120,
      productTypeId: "pt-9",
      packagingId: "pkg-eps",
      packagingName: "EPS doos",
      boxCount: 4,
      containerHasWheels: true,
      scheduledDate: new Date("2026-12-17T00:00:00"),
      createdBy: "prof-1",
      alreadyCompleted: true,
      location: "sol_emmen",
    });

    expect(payload.box_count).toBe(4);
    expect(payload.container_has_wheels).toBeNull();
    expect(payload.status).toBe("completed");
    expect(payload.scheduled_date).toBe("2026-12-17");
  });

  it("matches exact packaging options by capacity_kg or name fallback and wheel defaults", () => {
    const options = [
      { id: "eps-5", name: "EPS Verpakking 5KG", capacity_kg: "5" },
      { id: "eps-15", name: "EPS Verpakking 15KG", capacity_kg: 15 },
      { id: "eps-22", name: "EPS Verpakking 22KG", capacity_kg: "22" },
      { id: "con-120", name: "Kunststof container 120KG", capacity_kg: "120" },
      { id: "con-200", name: "Kunststof container 200KG", capacity_kg: null },
      { id: "con-360", name: "Kunststof container 360KG", capacity_kg: "360" },
      { id: "bulk", name: "Bulk (onverpakt)", capacity_kg: null },
    ];

    expect(getPackagingCapacityKg(options[0])).toBe(5);
    expect(getPackagingCapacityKg(options[4])).toBe(200);
    expect(getPackagingCapacityKg(options[6])).toBeNull();

    expect(resolvePackagingForQuantity(200, options)).toEqual({
      packagingId: "con-200",
      boxCount: null,
      defaultHasWheels: true,
    });
    expect(resolvePackagingForQuantity(120, options)).toEqual({
      packagingId: "con-120",
      boxCount: null,
      defaultHasWheels: true,
    });
    expect(resolvePackagingForQuantity(360, options)).toEqual({
      packagingId: "con-360",
      boxCount: null,
      defaultHasWheels: false,
    });
    expect(resolvePackagingForQuantity(5, options)).toEqual({
      packagingId: "eps-5",
      boxCount: 1,
      defaultHasWheels: null,
    });
    expect(resolvePackagingForQuantity(20, options)).toBeNull();

    // Keep exact multiples and generic packaging, clear mismatched fixed-capacity containers
    expect(shouldKeepPackagingForQuantity(240, options[3])).toBe(true);
    expect(shouldKeepPackagingForQuantity(20, options[4])).toBe(false);
    expect(shouldKeepPackagingForQuantity(20, options[6])).toBe(true);
  });
});
