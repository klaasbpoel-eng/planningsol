import { describe, expect, it } from "vitest";
import {
  INVENTORY_LOCATION,
  buildInventoryExcelRows,
  buildInventoryPayload,
  createEmptyInventoryForm,
  filterInventoryItems,
  findDuplicateMatch,
  formatTempLabel,
  generateTempLabelRange,
  nextSuggestedTempLabel,
  normalizeCode,
  summarizeInventoryItems,
  validateInventoryForm,
  type InventoryCountItem,
} from "./inventoryCount";

const makeItem = (overrides: Partial<InventoryCountItem> = {}): InventoryCountItem => ({
  id: "id-1",
  count_year: 2026,
  count_date: "2026-12-31",
  location: INVENTORY_LOCATION,
  category: "cilinder",
  reason: "niet_in_erp",
  status: "nieuw",
  quantity: 1,
  scan_code: "SOL999001",
  temp_label: "ONB001",
  zone: "Hal A",
  serial_number: "SN123",
  owner_type: "onbekend",
  gas_description: "Argon",
  capacity_label: "50L 200 bar",
  inspection_date: "2028",
  packaging_type: null,
  has_wheels: null,
  condition: "goed",
  customer_imprint: null,
  notes: null,
  erp_reference: null,
  counted_by: "u1",
  counted_by_email: "admin@sol.nl",
  resolved_by: null,
  resolved_at: null,
  created_at: "2026-12-31T09:15:00Z",
  updated_at: "2026-12-31T09:15:00Z",
  ...overrides,
});

describe("jaartelling domeinregels", () => {
  it("normaliseert barcodes en tijdelijke labels zonder lege waarden op te slaan", () => {
    expect(normalizeCode("  onb001  ")).toBe("ONB001");
    expect(normalizeCode("   ")).toBeNull();
    expect(normalizeCode(null)).toBeNull();
  });

  it("genereert opeenvolgende tijdelijke stickerlabels met bovengrens", () => {
    expect(formatTempLabel("onb", 7)).toBe("ONB007");
    expect(generateTempLabelRange("onb", 12, 3)).toEqual(["ONB012", "ONB013", "ONB014"]);
    expect(generateTempLabelRange("onb", 1, 500)).toHaveLength(200);
  });

  it("stelt het eerstvolgende ONB-label voor binnen hetzelfde teljaar", () => {
    const items = [
      makeItem({ id: "1", count_year: 2026, temp_label: "ONB002" }),
      makeItem({ id: "2", count_year: 2026, temp_label: "ONB014" }),
      makeItem({ id: "3", count_year: 2025, temp_label: "ONB099" }),
      makeItem({ id: "4", count_year: 2026, temp_label: "EPS050" }),
    ];
    expect(nextSuggestedTempLabel(items, 2026, "ONB")).toBe("ONB015");
    expect(nextSuggestedTempLabel(items, 2026, "EPS")).toBe("EPS051");
  });

  it("herkent dubbele scan-codes en tijdelijke labels alleen binnen hetzelfde teljaar", () => {
    const items = [makeItem({ id: "1", count_year: 2026, scan_code: "ABC123", temp_label: "ONB005" })];
    expect(findDuplicateMatch(items, { scanCode: "abc123", year: 2026 })?.field).toBe("scan_code");
    expect(findDuplicateMatch(items, { tempLabel: " onb005 ", year: 2026 })?.field).toBe("temp_label");
    expect(findDuplicateMatch(items, { scanCode: "ABC123", year: 2025 })).toBeNull();
    expect(findDuplicateMatch(items, { scanCode: "ABC123", year: 2026, excludeId: "1" })).toBeNull();
  });

  it("vereist minstens één herkenningspunt en een geldig aantal", () => {
    const empty = createEmptyInventoryForm(2026);
    expect(validateInventoryForm(empty)).toMatch(/minstens een/i);
    expect(validateInventoryForm({ ...empty, scan_code: "123456" })).toBeNull();
    expect(validateInventoryForm({ ...empty, scan_code: "123456", quantity: 0 })).toMatch(/Aantal/);
  });

  it("zet altijd SOL Emmen vast en wist niet-relevante velden per categorie", () => {
    const cylPayload = buildInventoryPayload(
      createEmptyInventoryForm(2026, {
        category: "cilinder",
        scan_code: " abc ",
        serial_number: " SN-9 ",
        packaging_type: "EPS 30L",
        has_wheels: "ja",
        customer_imprint: "Klant X",
      }),
      { countedBy: "u1", countedByEmail: "sup@sol.nl" },
    );
    expect(cylPayload.location).toBe("sol_emmen");
    expect(cylPayload.scan_code).toBe("ABC");
    expect(cylPayload.serial_number).toBe("SN-9");
    expect(cylPayload.packaging_type).toBeNull();
    expect(cylPayload.has_wheels).toBeNull();
    expect(cylPayload.customer_imprint).toBeNull();

    const containerPayload = buildInventoryPayload(
      createEmptyInventoryForm(2026, {
        category: "droogijscontainer",
        temp_label: "onb010",
        serial_number: "moet weg",
        packaging_type: "Kunststof 120L",
        has_wheels: "nee",
        quantity: 4,
        status: "verwerkt_in_erp",
      }),
      { countedBy: "u1", countedByEmail: "sup@sol.nl" },
    );
    expect(containerPayload.serial_number).toBeNull();
    expect(containerPayload.owner_type).toBeNull();
    expect(containerPayload.packaging_type).toBe("Kunststof 120L");
    expect(containerPayload.has_wheels).toBe(false);
    expect(containerPayload.resolved_by).toBe("u1");
    expect(containerPayload.resolved_at).toBeTruthy();
  });

  it("filtert, telt totalen op en bouwt Excel-rijen met Nederlandse koppen", () => {
    const items = [
      makeItem({ id: "1", category: "cilinder", status: "nieuw", quantity: 2, scan_code: "CYL01" }),
      makeItem({ id: "2", category: "eps_doos", status: "in_onderzoek", quantity: 10, scan_code: null, temp_label: "ONB002", packaging_type: "EPS 30L" }),
      makeItem({ id: "3", category: "droogijscontainer", status: "verwerkt_in_erp", quantity: 3, scan_code: "DRI01", has_wheels: true }),
    ];

    const summary = summarizeInventoryItems(items);
    expect(summary.rows).toBe(3);
    expect(summary.totalUnits).toBe(15);
    expect(summary.openRows).toBe(2);
    expect(summary.openUnits).toBe(12);
    expect(summary.resolvedUnits).toBe(3);
    expect(summary.byCategory.eps_doos).toBe(10);

    expect(filterInventoryItems(items, { category: "eps_doos" })).toHaveLength(1);
    expect(filterInventoryItems(items, { search: "eps 30l" })).toHaveLength(1);
    expect(filterInventoryItems(items, { status: "verwerkt_in_erp" })).toHaveLength(1);

    const rows = buildInventoryExcelRows([items[2]]);
    expect(rows[0].Locatie).toBe("SOL Emmen");
    expect(rows[0].Aantal).toBe(3);
    expect(rows[0].Wielen).toBe("Ja");
    expect(rows[0].Status).toBe("Verwerkt in ERP");
  });
});
