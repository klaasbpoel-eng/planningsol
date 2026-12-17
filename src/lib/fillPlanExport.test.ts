import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import { computeFillPlan, type FillPlanProductInput } from "./fillPlanning";
import { DEFAULT_LEAD_TIME_CONFIG } from "./fillPlanLeadTime";
import { buildFillWorkbook } from "./fillPlanExport";
import { exportDays } from "./fillPlanViewState";
const input = (isBundle: boolean): FillPlanProductInput => ({
  key: String(isBundle),
  product: isBundle ? "Stikstof bundel" : "Argon",
  packageType: isBundle ? "Bundels" : "Cilinders",
  location: "Emmen",
  capacityPerUnit: 50,
  displayCapacityLiters: isBundle ? 600 : 50,
  isBundle,
  packSize: isBundle ? 12 : 1,
  startStock: 0,
  weekdayTotals12w: [120, 120, 120, 120, 120],
  customerSchedules: [],
});
const result = computeFillPlan([input(false), input(true)], {
  today: new Date("2026-12-14T12:00:00"),
  horizonDays: 5,
  method: "weekday_avg",
  safetyBuffer: 0,
  safetyBufferMode: "units",
});
describe("vulplanning Excel", () => {
  it("houdt cilinders en bundels apart en bewaart rekenbare getallen", () => {
    const workbook = buildFillWorkbook(result.fillPlanByDay, result.fillPlan, {
      Locatie: "Emmen",
    });
    const grid = XLSX.utils.sheet_to_json<string[]>(
      workbook.Sheets.Samenvatting,
      { header: 1 },
    );
    const header = grid.findIndex((row) => row.includes("Te vullen cilinders"));
    const summary = XLSX.utils.sheet_to_json<any>(
      workbook.Sheets.Samenvatting,
      { range: header },
    );
    expect(summary[0]["Te vullen cilinders"]).toBe(16);
    expect(summary[0]["Te vullen bundels"]).toBe(1);
    const rows = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Dagplanning);
    expect(rows.find((r) => r.Product === "Argon")["Te vullen"]).toBe(16);
    expect(rows.find((r) => r.Product === "Stikstof bundel").Eenheid).toBe(
      "bundels",
    );
    expect(rows.find((r) => r.Product === "Argon")["Capaciteit (L)"]).toBe(50);
  });
  it("beperkt beide cijferbladen tot de geselecteerde dag", () => {
    const selected = result.fillPlanByDay[1].date;
    const workbook = buildFillWorkbook(
      exportDays(result.fillPlanByDay, selected, "day"),
      result.fillPlan,
      {},
    );
    const rows = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Dagplanning);
    expect(rows.every((r) => r.Datum === selected)).toBe(true);
    const matrix = XLSX.utils.sheet_to_json<any>(
      workbook.Sheets["Per product"],
    );
    expect(matrix[0]["Totaal vullen"]).toBe(16);
    expect(matrix[0][`${selected} vullen`]).toBe(16);
    expect(matrix[0][`${result.fillPlanByDay[0].date} vullen`]).toBeUndefined();
  });
  it("geeft voor de volledige periode de som van alle dagen", () => {
    const workbook = buildFillWorkbook(
      result.fillPlanByDay,
      result.fillPlan,
      {},
    );
    const matrix = XLSX.utils.sheet_to_json<any>(
      workbook.Sheets["Per product"],
    );
    // 50 expected cylinders require four racks; the surplus is carried forward.
    expect(matrix.find((r) => r.Product === "Argon")["Totaal vullen"]).toBe(64);
  });
  it("zet voorraad, vraag en vuladvies per vestiging per dag op een eigen tabblad", () => {
    const tilburg = computeFillPlan(
      [input(false), { ...input(false), key: "t", location: "Tilburg", startStock: 500 }],
      {
        today: new Date("2026-12-14T12:00:00"),
        horizonDays: 5,
        method: "weekday_avg",
        safetyBuffer: 0,
        safetyBufferMode: "units",
      },
    );
    const workbook = buildFillWorkbook(tilburg.fillPlanByDay, tilburg.fillPlan, {});
    const rows = XLSX.utils.sheet_to_json<any>(workbook.Sheets["Per vestiging"]);
    expect(rows).toHaveLength(10);
    expect(rows[0]).toMatchObject({ Vestiging: "Emmen", "Beginvoorraad cilinders": 0, "Verwachte vraag cilinders": 10, "Te vullen cilinders": 16 });
    expect(rows[1]).toMatchObject({ Vestiging: "Tilburg", "Beginvoorraad cilinders": 500, "Verwachte vraag cilinders": 10, "Te vullen cilinders": 0 });
  });
  it("neemt doorlooptijd en vooruitvraag op in het Excel-werkboek", () => {
    const withLead = computeFillPlan([input(true)], {
      today: new Date("2026-12-14T12:00:00"),
      horizonDays: 5,
      method: "weekday_avg",
      safetyBuffer: 0,
      safetyBufferMode: "units",
      leadTimeConfig: DEFAULT_LEAD_TIME_CONFIG,
    });
    const workbook = buildFillWorkbook(withLead.fillPlanByDay, withLead.fillPlan, {});
    const rows = XLSX.utils.sheet_to_json<any>(workbook.Sheets.Dagplanning);
    expect(rows[0]["Doorlooptijd (werkdagen)"]).toBe(1);
    expect(rows[0]["Vooruitvraag (doorlooptijd)"]).toBeGreaterThan(0);
  });
});
