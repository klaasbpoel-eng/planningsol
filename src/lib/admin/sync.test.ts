import { describe, expect, it } from "vitest";
import { syncTaskState } from "./sync";

const now = new Date("2026-12-12T12:00:00Z");

describe("status van synchronisatietaken", () => {
  it("noemt een actieve geplande taak achterstallig na twee keer het interval, minimaal een uur", () => {
    const row = (minutesAgo: number, data: Record<string, unknown>) => ({
      name: "Orders",
      query_data: { lastSyncTime: new Date(now.getTime() - minutesAgo * 60_000).toISOString(), ...data },
    });
    expect(syncTaskState(row(50, { autoSyncInterval: 15 }), now).overdue).toBe(false);
    expect(syncTaskState(row(61, { autoSyncInterval: 15 }), now).overdue).toBe(true);
    expect(syncTaskState(row(200, { autoSyncInterval: 120 }), now).overdue).toBe(false);
    expect(syncTaskState(row(241, { autoSyncInterval: 120 }), now).overdue).toBe(true);
  });

  it("noemt gepauzeerde of handmatige taken nooit achterstallig", () => {
    expect(syncTaskState({ query_data: { autoSyncInterval: 15, isPaused: true, lastSyncTime: "2026-01-01T00:00:00Z" } }, now).overdue).toBe(false);
    expect(syncTaskState({ query_data: { autoSyncInterval: 0, lastSyncTime: "2026-01-01T00:00:00Z" } }, now).overdue).toBe(false);
    expect(syncTaskState({ query_data: { autoSyncInterval: 15 } }, now).overdue).toBe(true);
  });
});
