import { describe, expect, it } from "vitest";
import { completionState, toolboxGaps, validUntil } from "./toolbox";

const now = new Date("2026-12-12T09:00:00Z");

describe("toolbox-geldigheid", () => {
  it("is 12 maanden geldig als de toolbox niets instelt", () => {
    expect(validUntil("2026-01-15T10:00:00Z")).toBe("2027-01-15");
    expect(validUntil("2026-01-15T10:00:00Z", 6)).toBe("2026-07-15");
  });

  it("is verlopen na de termijn en waarschuwt in de laatste maand", () => {
    expect(completionState("2025-12-01T10:00:00Z", 12, now)).toBe("expired");
    expect(completionState("2025-12-20T10:00:00Z", 12, now)).toBe("warning");
    expect(completionState("2026-06-01T10:00:00Z", 12, now)).toBe("valid");
  });

  it("toont per medewerker wat ontbreekt of verloopt, alleen voor verplichte gepubliceerde toolboxen", () => {
    const toolboxes = [
      { id: "t1", title: "Heftruck", validity_months: 12, is_mandatory: true, status: "published" },
      { id: "t2", title: "Droogijs", validity_months: 12, is_mandatory: true, status: "published" },
      { id: "t3", title: "Optioneel", validity_months: 12, is_mandatory: false, status: "published" },
      { id: "t4", title: "Concept", validity_months: 12, is_mandatory: true, status: "draft" },
    ];
    const completions = [
      { user_id: "u1", toolbox_id: "t1", completed_at: "2024-01-01T10:00:00Z" },
      { user_id: "u1", toolbox_id: "t1", completed_at: "2026-06-01T10:00:00Z" },
      { user_id: "u1", toolbox_id: "t2", completed_at: "2025-11-01T10:00:00Z" },
      { user_id: "u2", toolbox_id: "t1", completed_at: "2025-12-20T10:00:00Z" },
    ];
    expect(toolboxGaps(["u1", "u2"], toolboxes, completions, now)).toEqual([
      { userId: "u1", toolboxId: "t2", toolboxTitle: "Droogijs", state: "expired", validUntil: "2026-11-01" },
      { userId: "u2", toolboxId: "t1", toolboxTitle: "Heftruck", state: "warning", validUntil: "2026-12-20" },
      { userId: "u2", toolboxId: "t2", toolboxTitle: "Droogijs", state: "missing", validUntil: null },
    ]);
  });
});
