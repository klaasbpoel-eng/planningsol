import { describe, it, expect } from "vitest";
import {
  hasNewIntake,
  missedWorkdays,
  summarizeIntake,
} from "./fillPlanFreshness";

describe("actualiteit van de afname", () => {
  it("bepaalt per vestiging de laatste afnamedag en het laatste binnenkomstmoment", () => {
    const summary = summarizeIntake([
      { Datum: "2026-12-07T00:00:00+00:00", Locatie: "SOL Nederland-Tilburg", created_at: "2026-12-07T15:00:00+00:00" },
      { Datum: "2026-12-08T00:00:00+00:00", SyncID: "2026-12-08_SOL Nederland-Depot Emmen_x", Locatie: "", created_at: "2026-12-08T12:35:50+00:00" },
      { Datum: "20261204", Locatie: "SOL Nederland-Depot Emmen", created_at: "2026-12-04T10:00:00+00:00" },
      { Datum: null, Locatie: " vol SOL Nederland-Tilburg", created_at: "2026-12-12T09:00:00+00:00" },
    ]);
    expect(summary.lastReceivedAt).toBe("2026-12-08T12:35:50+00:00");
    expect(summary.locations).toEqual([
      { location: "Tilburg", lastDeliveryDate: "2026-12-07", lastReceivedAt: "2026-12-07T15:00:00+00:00" },
      { location: "Emmen", lastDeliveryDate: "2026-12-08", lastReceivedAt: "2026-12-08T12:35:50+00:00" },
    ]);
  });
  it("telt alleen werkdagen zonder afname tussen de laatste afnamedag en vandaag", () => {
    // di 8 dec → za 12 dec: woensdag, donderdag en vrijdag ontbreken.
    expect(missedWorkdays("2026-12-08", new Date("2026-12-12T15:00:00"))).toBe(3);
    // vrijdag → maandagochtend: het weekend telt niet.
    expect(missedWorkdays("2026-12-11", new Date("2026-12-14T08:00:00"))).toBe(0);
    expect(missedWorkdays("2026-12-11", new Date("2026-12-15T08:00:00"))).toBe(1);
    expect(missedWorkdays("2026-12-14", new Date("2026-12-14T08:00:00"))).toBe(0);
  });
  it("herkent nieuwe afname alleen als die later binnenkwam dan wat geladen is", () => {
    expect(hasNewIntake("2026-12-14T08:00:00+00:00", "2026-12-08T12:35:50+00:00")).toBe(true);
    expect(hasNewIntake("2026-12-08T12:35:50.870846+00:00", "2026-12-08T12:35:50.870846+00:00")).toBe(false);
    expect(hasNewIntake("2026-12-14T08:00:00+00:00", null)).toBe(true);
    expect(hasNewIntake(null, "2026-12-08T12:35:50+00:00")).toBe(false);
  });
});
