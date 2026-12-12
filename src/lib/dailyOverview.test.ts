import { describe, expect, it } from "vitest";
import {
  applyStatus, backlogItems, filterDailyData, isNewSince, isOverdue, nextWorkDay, progressOf, readDailyView,
  splitLongList, statusFilterCounts, weekDays, writeDailyView, type DailyData,
} from "./dailyOverview";

const trip = (id: string, day: string, status = "pending") => ({
  id, scheduled_date: day, status, notes: null, series_id: null, model_5l: "any",
  cylinders_2l_300_o2: 0, cylinders_2l_200_o2: 0, cylinders_5l_o2_integrated: 0, cylinders_1l_pindex_o2: 0,
  cylinders_10l_o2_integrated: 0, cylinders_5l_air_integrated: 0, cylinders_2l_air_integrated: 0,
  ambulance_trip_customers: [{ customer_number: "215257", customer_name: "UMCG Emmen" }],
});
const ice = (id: string, day: string, status = "pending", location = "sol_emmen") => ({
  id, scheduled_date: day, status, customer_name: "Sanquin", quantity_kg: 120, box_count: null, notes: null,
  parent_order_id: null, location, dry_ice_packaging: null,
});
const task = (id: string, day: string, status = "pending", assigned_to: string | null = null) => ({
  id, due_date: day, status, title: "Container", start_time: null, end_time: null, priority: "medium",
  assigned_to, notes: null, type_id: null, series_id: null, task_types: null,
});
const leave = (id: string, from: string, to: string, location: string | null) => ({
  id, start_date: from, end_date: to, status: "approved", day_part: null, profile_id: id, type_id: null,
  profiles: { full_name: "Jan", production_location: location }, time_off_types: null,
});

const data: DailyData = {
  ambulance: [trip("a1", "2026-12-11"), trip("a2", "2026-12-14", "completed")],
  dryIce: [ice("d1", "2026-12-10", "completed"), ice("d2", "2026-12-14"), ice("d3", "2026-12-14", "pending", "sol_tilburg")],
  tasks: [task("t1", "2026-12-09", "in_progress", "ik"), task("t2", "2026-12-14", "cancelled"), task("t3", "2026-12-14", "pending", "ander")],
  timeOff: [leave("l1", "2026-12-14", "2026-12-15", "sol_tilburg"), leave("l2", "2026-12-14", "2026-12-14", null)],
};

describe("weergave in het adres", () => {
  it("leest keuzes en negeert onbekende waarden", () => {
    const view = readDailyView(new URLSearchParams("dag=2026-12-14&weergave=week&status=open&soort=taken&vestiging=Emmen&mijn=1&zoek=umcg"));
    expect(view).toEqual({ day: "2026-12-14", mode: "week", q: "umcg", status: "open", kind: "taken", location: "Emmen", mine: true });
    expect(readDailyView(new URLSearchParams("dag=morgen&weergave=maand&status=x&vestiging=Assen")))
      .toEqual({ day: null, mode: "dag", q: "", status: "alles", kind: null, location: null, mine: false });
  });

  it("laat standaardwaarden uit het adres en bewaart andere parameters", () => {
    const next = writeDailyView(new URLSearchParams("dag=2026-12-14&status=open&x=1"), { day: null, status: "alles", mode: "week", mine: true });
    expect(next.toString()).toBe("x=1&weergave=week&mijn=1");
  });
});

describe("dagen", () => {
  it("toont maandag t/m vrijdag en het weekend alleen als er iets staat", () => {
    expect(weekDays("2026-12-16")).toEqual(["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]);
    expect(weekDays("2026-12-20", ["2026-12-19"])).toHaveLength(6);
  });

  it("vindt de eerstvolgende dag met werk binnen een week", () => {
    expect(nextWorkDay("2026-12-12", ["2026-12-15", "2026-12-14T00:00:00", "2026-12-12"])).toBe("2026-12-14");
    expect(nextWorkDay("2026-12-12", ["2026-12-30"])).toBeNull();
  });
});

describe("achterstand en voortgang", () => {
  it("noemt open werk van een eerdere dag achterstallig, en van vandaag pas na 17:00 uur", () => {
    expect(isOverdue("2026-12-11", "pending", new Date(2026, 11, 12, 9))).toBe(true);
    expect(isOverdue("2026-12-12", "pending", new Date(2026, 11, 12, 16, 59))).toBe(false);
    expect(isOverdue("2026-12-12", "in_progress", new Date(2026, 11, 12, 17))).toBe(true);
    expect(isOverdue("2026-12-11", "completed", new Date(2026, 11, 12, 18))).toBe(false);
    expect(isOverdue("2026-12-11", "cancelled", new Date(2026, 11, 12, 18))).toBe(false);
  });

  it("zet alleen niet-afgerond werk van eerdere dagen in de achterstand, oudste eerst", () => {
    const items = backlogItems(data, new Date(2026, 11, 12, 9));
    expect(items.map((i) => i.id)).toEqual(["t1", "a1"]);
    expect(items[1]).toMatchObject({ table: "ambulance_trips", title: "Ambulancerit", detail: "1 klant" });
  });

  it("telt voortgang en statusaantallen", () => {
    const items = [{ status: "completed" }, { status: "pending" }, { status: "in_progress" }, { status: "cancelled" }];
    expect(progressOf(items)).toEqual({ total: 4, completed: 1, open: 2, percentage: 25 });
    expect(progressOf([]).percentage).toBe(0);
    expect(statusFilterCounts(items)).toEqual({ alles: 4, open: 2, afgerond: 1 });
  });
});

describe("filters", () => {
  const base = { q: "", status: "alles" as const, kind: null, location: "Alle" as const, mine: false };

  it("filtert droogijs en afwezigheid op vestiging; ritten, taken en items zonder vestiging blijven staan", () => {
    const result = filterDailyData(data, { ...base, location: "Emmen" });
    expect(result.dryIce.map((o) => o.id)).toEqual(["d1", "d2"]);
    expect(result.timeOff.map((t) => t.id)).toEqual(["l2"]);
    expect(result.ambulance).toHaveLength(2);
    expect(result.tasks).toHaveLength(3);
  });

  it("toont met 'alleen mijn taken' alleen taken van het eigen profiel", () => {
    expect(filterDailyData(data, { ...base, mine: true, profileId: "ik" }).tasks.map((t) => t.id)).toEqual(["t1"]);
    expect(filterDailyData(data, { ...base, mine: true, profileId: null }).tasks).toEqual([]);
  });

  it("zoekt op klantnaam en klantnummer en beperkt tot één soort", () => {
    expect(filterDailyData(data, { ...base, q: "215257" }).ambulance).toHaveLength(2);
    const onlyIce = filterDailyData(data, { ...base, kind: "droogijs" });
    expect(onlyIce.ambulance).toEqual([]);
    expect(onlyIce.tasks).toEqual([]);
    expect(onlyIce.dryIce).toHaveLength(3);
  });

  it("laat bij 'open' afgerond en geannuleerd werk weg maar afwezigheid staan", () => {
    const open = applyStatus(data, "open");
    expect(open.ambulance.map((o) => o.id)).toEqual(["a1"]);
    expect(open.tasks.map((t) => t.id)).toEqual(["t1", "t3"]);
    expect(open.timeOff).toHaveLength(2);
  });
});

describe("weergavehulpen", () => {
  it("markeert alleen wat na het vorige bezoek is toegevoegd of gewijzigd", () => {
    const since = Date.parse("2026-12-12T08:00:00Z");
    expect(isNewSince({ created_at: "2026-12-01T08:00:00Z", updated_at: "2026-12-12T09:00:00Z" }, since)).toBe(true);
    expect(isNewSince({ created_at: "2026-12-12T07:00:00Z", updated_at: "2026-12-12T07:00:00Z" }, since)).toBe(false);
    expect(isNewSince({}, since)).toBe(false);
  });

  it("kort een lange klantlijst in tot vijf met de rest als aantal", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => i);
    expect(splitLongList(twelve)).toEqual({ shown: [0, 1, 2, 3, 4], hidden: 7 });
    expect(splitLongList([1, 2, 3, 4, 5, 6])).toEqual({ shown: [1, 2, 3, 4, 5, 6], hidden: 0 });
  });
});
