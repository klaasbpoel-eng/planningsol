import { describe, expect, it } from "vitest";
import { absentOn, dayStaffing, formatDays, overlappingAbsences, remainingBalance, requestDays, statusCounts } from "./leave";

const req = (id: string, profile: string, start: string, end: string, status = "approved", day_part: string | null = null) => ({
  id, profile_id: profile, start_date: start, end_date: end, status, day_part,
});

describe("verlofregels in Beheer", () => {
  it("telt kalenderdagen en een halve dag voor ochtend of middag", () => {
    expect(requestDays(req("a", "p1", "2026-12-14", "2026-12-18"))).toBe(5);
    expect(requestDays(req("a", "p1", "2026-12-14", "2026-12-14"))).toBe(1);
    expect(requestDays(req("a", "p1", "2026-12-14", "2026-12-14", "approved", "morning"))).toBe(0.5);
    expect(requestDays(req("a", "p1", "2026-12-31", "2027-01-02"))).toBe(3);
    expect(formatDays(0.5)).toBe("0,5 dagen");
    expect(formatDays(1)).toBe("1 dag");
  });

  it("rekent het resterende saldo als recht plus meegenomen min opgenomen", () => {
    expect(remainingBalance({ annual_allowance: 25, carried_over: 3, used_days: 10.5 })).toBe(17.5);
  });

  it("vindt collega's die dezelfde dagen vrij zijn, zonder afgewezen aanvragen of de persoon zelf", () => {
    const target = req("a", "p1", "2026-12-14", "2026-12-18", "pending");
    const all = [
      target,
      req("b", "p2", "2026-12-18", "2026-12-20"),
      req("c", "p3", "2026-12-19", "2026-12-20"),
      req("d", "p4", "2026-12-15", "2026-12-15", "rejected"),
      req("e", "p1", "2026-12-16", "2026-12-16"),
      req("f", "p5", "2026-12-10", "2026-12-14", "pending"),
    ];
    expect(overlappingAbsences(target, all).map((r) => r.id)).toEqual(["b", "f"]);
  });

  it("telt aanvragen per status", () => {
    expect(statusCounts([{ status: "pending" }, { status: "approved" }, { status: "approved" }, { status: "rejected" }])).toEqual({
      pending: 1, approved: 2, rejected: 1, all: 4,
    });
  });

  it("berekent de bezetting per dag, elke medewerker één keer en alleen binnen het team", () => {
    const requests = [
      req("a", "p1", "2026-12-14", "2026-12-15"),
      req("b", "p1", "2026-12-15", "2026-12-15", "pending"),
      req("c", "p2", "2026-12-15", "2026-12-15", "rejected"),
      req("d", "p9", "2026-12-15", "2026-12-15"),
    ];
    expect(absentOn("2026-12-15", requests).map((r) => r.id)).toEqual(["a", "b", "d"]);
    expect(dayStaffing("2026-12-15", requests, ["p1", "p2", "p3", "p4"])).toEqual({ absent: 1, total: 4, low: false });
    expect(dayStaffing("2026-12-15", requests, ["p1", "p2"])).toEqual({ absent: 1, total: 2, low: true });
    expect(dayStaffing("2026-12-16", requests, ["p1", "p2"])).toEqual({ absent: 0, total: 2, low: false });
    expect(dayStaffing("2026-12-15", requests, [])).toEqual({ absent: 0, total: 0, low: false });
  });
});
