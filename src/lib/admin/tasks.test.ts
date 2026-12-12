import { describe, expect, it } from "vitest";
import { isOverdue, matchesTaskView, taskViewCounts, weekRange } from "./tasks";

const task = (due_date: string, status = "pending", assigned_to: string | null = "p1") => ({ due_date, status, assigned_to });

describe("opgeslagen taakweergaven", () => {
  it("rekent de week van maandag t/m zondag, ook over de jaarwissel", () => {
    expect(weekRange("2026-12-12")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(weekRange("2026-12-07")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(weekRange("2026-12-13")).toEqual({ start: "2026-12-07", end: "2026-12-13" });
    expect(weekRange("2027-01-01")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
  });

  it("noemt een taak te laat als de datum voor vandaag ligt en hij niet is afgerond", () => {
    expect(isOverdue(task("2026-12-11"), "2026-12-12")).toBe(true);
    expect(isOverdue(task("2026-12-12"), "2026-12-12")).toBe(false);
    expect(isOverdue(task("2026-12-01", "completed"), "2026-12-12")).toBe(false);
  });

  it("toont in 'Deze week' en 'Niet toegewezen' alleen openstaande taken", () => {
    expect(matchesTaskView(task("2026-12-09"), "deze-week", "2026-12-12")).toBe(true);
    expect(matchesTaskView(task("2026-12-14"), "deze-week", "2026-12-12")).toBe(false);
    expect(matchesTaskView(task("2026-12-09", "completed"), "deze-week", "2026-12-12")).toBe(false);
    expect(matchesTaskView(task("2026-12-20", "pending", null), "niet-toegewezen", "2026-12-12")).toBe(true);
    expect(matchesTaskView(task("2026-12-20", "completed", null), "niet-toegewezen", "2026-12-12")).toBe(false);
  });

  it("telt per weergave", () => {
    const tasks = [task("2026-12-01"), task("2026-12-09", "in_progress", null), task("2026-12-12"), task("2026-12-30", "completed", null)];
    expect(taskViewCounts(tasks, "2026-12-12")).toEqual({ alle: 4, "te-laat": 2, "deze-week": 2, "niet-toegewezen": 1 });
  });
});
