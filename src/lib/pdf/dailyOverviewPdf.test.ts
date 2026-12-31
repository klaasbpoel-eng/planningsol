import { describe, expect, it } from "vitest";
import { buildDailyOverviewPdf } from "./dailyOverviewPdf";
import { DEFAULT_WEEK_GRID_OPTIONS } from "@/components/dashboard/daily/DailyWeekGrid";
import type { DailyData } from "@/lib/dailyOverview";

const sampleData: DailyData = {
  ambulance: [
    {
      id: "a1",
      scheduled_date: "2026-12-14",
      status: "pending",
      notes: "Extra sleutel bij receptie",
      series_id: null,
      model_5l: "any",
      cylinders_2l_300_o2: 74,
      cylinders_2l_200_o2: 0,
      cylinders_5l_o2_integrated: 50,
      cylinders_1l_pindex_o2: 0,
      cylinders_10l_o2_integrated: 0,
      cylinders_5l_air_integrated: 0,
      cylinders_2l_air_integrated: 0,
      ambulance_trip_customers: [
        { customer_number: "215236", customer_name: "UMCG Post Groningen" },
        { customer_number: "215237", customer_name: "AV-Post Enschede" },
      ],
    },
  ],
  dryIce: [
    {
      id: "d1",
      customer_name: "Sanquin Groningen",
      quantity_kg: 120,
      box_count: 2,
      status: "pending",
      scheduled_date: "2026-12-14",
      notes: "Vroeg leveren",
      parent_order_id: null,
      location: "sol_emmen",
      dry_ice_packaging: { name: "EPS-doos", capacity_kg: 60 },
    },
  ],
  tasks: [
    {
      id: "t1",
      title: "Container bij de weg",
      due_date: "2026-12-15",
      start_time: null,
      end_time: null,
      status: "pending",
      priority: "medium",
      assigned_to: "p1",
      assignee_name: "Jan Jansen",
      notes: "Voor 08:00 uur",
      type_id: null,
      series_id: null,
      task_types: null,
    },
  ],
  timeOff: [],
};

describe("buildDailyOverviewPdf", () => {
  it("bouwt een geldige liggende SOL-PDF voor het weekoverzicht met alle gekozen details", async () => {
    const { report, filename } = await buildDailyOverviewPdf({
      config: {
        scope: "week",
        options: { ...DEFAULT_WEEK_GRID_OPTIONS, ambulanceNotes: true },
        showFillPlanning: false,
        showBacklog: false,
      },
      days: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"],
      today: "2026-12-14",
      selectedDay: "2026-12-14",
      location: "Alle",
      data: sampleData,
      backlog: [],
      canViewFill: false,
      generatedAt: new Date(2026, 11, 14, 8, 30),
    });

    expect(filename).toBe("Weekoverzicht_Wk51_2026-12-14.pdf");
    const buf = report.toArrayBuffer();
    const header = new TextDecoder("latin1").decode(buf.slice(0, 8));
    expect(header).toMatch(/^%PDF-1\./);
    expect(buf.byteLength).toBeGreaterThan(2000);
  });

  it("bouwt een geldige PDF voor het dagoverzicht met vestigingsnaam in bestandsnaam", async () => {
    const { report, filename } = await buildDailyOverviewPdf({
      config: {
        scope: "dag",
        options: {
          ...DEFAULT_WEEK_GRID_OPTIONS,
          kinds: { ambulance: true, droogijs: false, taken: true, afwezig: false },
          ambulanceCustomerNames: false,
        },
        showFillPlanning: false,
        showBacklog: false,
      },
      days: ["2026-12-14"],
      today: "2026-12-14",
      selectedDay: "2026-12-14",
      location: "Emmen",
      data: sampleData,
      backlog: [],
      canViewFill: false,
      generatedAt: new Date(2026, 11, 14, 8, 30),
    });

    expect(filename).toBe("Dagoverzicht_2026-12-14_Emmen.pdf");
    const buf = report.toArrayBuffer();
    expect(new TextDecoder("latin1").decode(buf.slice(0, 8))).toMatch(/^%PDF-1\./);
  });
});
