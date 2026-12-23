import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  buildDocCode,
  createDefaultTopics,
  extractOpenActionsFromPrevious,
  isoWeekAndYear,
  kickoffSummaryStats,
  validateKickoffForFinalize,
  type WeeklyKickoff,
} from "./weeklyKickoff";

function makeKickoff(overrides: Partial<WeeklyKickoff> = {}): WeeklyKickoff {
  return {
    id: "k1",
    doc_code: "SOL-WA-EMM-2026-W51",
    iso_year: 2026,
    iso_week: 51,
    meeting_date: "2026-12-14",
    start_time: "07:30",
    end_time: "08:00",
    location: "sol_emmen",
    meeting_place: "Kantine",
    chair_profile_id: null,
    chair_name: "K. Poel",
    status: "finalized",
    document_revision: "Rev. 1.0",
    topics: [{ id: "t1", category: "safety", title: "Veiligheid", notes: "Alles veilig." }],
    actions: [],
    toolboxes: [],
    attendees: [{ full_name: "Jan Jansen", present: true }],
    remarks: null,
    next_week_date: "2026-12-21",
    created_by: "u1",
    finalized_at: "2026-12-14T08:15:00Z",
    finalized_by: "u1",
    finalized_by_name: "K. Poel",
    created_at: "2026-12-14T07:30:00Z",
    updated_at: "2026-12-14T08:15:00Z",
    ...overrides,
  };
}

describe("weeklyKickoff domeinlogica", () => {
  it("berekent het ISO-8601 weeknummer en jaar correct (inclusief jaarwisseling)", () => {
    expect(isoWeekAndYear("2026-12-21")).toEqual({ isoYear: 2026, isoWeek: 52 });
    expect(isoWeekAndYear("2026-12-28")).toEqual({ isoYear: 2026, isoWeek: 53 });
    expect(isoWeekAndYear("2025-12-29")).toEqual({ isoYear: 2026, isoWeek: 1 });
  });

  it("genereert een unieke documentcode met volgnummer bij dubbele week", () => {
    expect(buildDocCode("sol_emmen", 2026, 52, [])).toBe("SOL-WA-EMM-2026-W52");
    expect(buildDocCode("sol_tilburg", 2026, 5, [])).toBe("SOL-WA-TIL-2026-W05");
    expect(
      buildDocCode("sol_emmen", 2026, 52, ["SOL-WA-EMM-2026-W52", "sol-wa-emm-2026-w52-2"]),
    ).toBe("SOL-WA-EMM-2026-W52-3");
  });

  it("maakt 4 vaste ISO/GMP-agendapunten aan en telt +7 dagen juist op", () => {
    const topics = createDefaultTopics();
    expect(topics.map((t) => t.category)).toEqual(["safety", "quality_gmp", "production", "personnel"]);
    expect(addDaysIso("2026-12-28", 7)).toBe("2027-01-04");
  });

  it("neemt alleen open en in-behandeling acties over van de laatste weekaftrap per vestiging", () => {
    const older = makeKickoff({
      id: "old",
      location: "sol_emmen",
      meeting_date: "2026-12-07",
      doc_code: "SOL-WA-EMM-2026-W50",
      actions: [{ id: "a0", description: "Oude actie", category: "safety", owner_name: "Piet", status: "open" }],
    });
    const latest = makeKickoff({
      id: "new",
      location: "sol_emmen",
      meeting_date: "2026-12-14",
      doc_code: "SOL-WA-EMM-2026-W51",
      actions: [
        { id: "a1", description: "Klaar", category: "safety", owner_name: "Piet", status: "done" },
        { id: "a2", description: "Lektest tape bestellen", category: "quality_gmp", owner_name: "Anna", status: "open" },
        { id: "a3", description: "TD-keuring inplannen", category: "production", owner_name: "Henk", status: "in_progress" },
      ],
    });
    const tilburg = makeKickoff({
      id: "til",
      location: "sol_tilburg",
      meeting_date: "2026-12-18",
      doc_code: "SOL-WA-TIL-2026-W51",
      actions: [{ id: "a4", description: "Andere vestiging", category: "safety", owner_name: "Bas", status: "open" }],
    });

    const carried = extractOpenActionsFromPrevious([older, latest, tilburg], "sol_emmen");
    expect(carried.sourceDocCode).toBe("SOL-WA-EMM-2026-W51");
    expect(carried.actions).toHaveLength(2);
    expect(carried.actions.map((a) => a.description)).toEqual(["Lektest tape bestellen", "TD-keuring inplannen"]);
    expect(carried.actions.every((a) => a.carried_from_doc_code === "SOL-WA-EMM-2026-W51")).toBe(true);
  });

  it("valideert verplichte ISO/GMP-velden bij definitief vaststellen", () => {
    const errors = validateKickoffForFinalize({
      ...makeKickoff(),
      chair_name: " ",
      topics: [{ id: "t1", category: "safety", title: "Veiligheid", notes: "" }],
      attendees: [{ full_name: "Jan", present: false }],
      actions: [{ id: "a1", description: "Actie zonder eigenaar", category: "safety", owner_name: "", status: "open" }],
    });
    expect(errors).toHaveLength(4);
    expect(validateKickoffForFinalize(makeKickoff())).toEqual([]);
  });

  it("telt open acties per vestiging zonder dubbeltelling door overgenomen acties", () => {
    const emmenW51 = makeKickoff({
      id: "e51",
      meeting_date: "2026-12-14",
      actions: [{ id: "a1", description: "Open", category: "safety", owner_name: "A", status: "open" }],
      toolboxes: [{ toolbox_id: "tb1", title: "Zuurstof", sync_to_logbook: true }],
    });
    const emmenW52 = makeKickoff({
      id: "e52",
      meeting_date: "2026-12-21",
      status: "draft",
      actions: [{ id: "a2", description: "Open", category: "safety", owner_name: "A", status: "open", carried_from_doc_code: "SOL-WA-EMM-2026-W51" }],
      toolboxes: [],
    });
    const tilW52 = makeKickoff({
      id: "t52",
      location: "sol_tilburg",
      meeting_date: "2026-12-21",
      actions: [{ id: "a3", description: "Tilburg actie", category: "production", owner_name: "B", status: "in_progress" }],
      toolboxes: [{ toolbox_id: "tb2", title: "Fakkelbrand", sync_to_logbook: true }],
    });

    const stats = kickoffSummaryStats([emmenW51, emmenW52, tilW52], new Date("2026-12-23T10:00:00"));
    expect(stats).toEqual({
      total: 3,
      finalized: 2,
      drafts: 1,
      thisMonthCount: 3,
      openActions: 2,
      toolboxesCount: 2,
    });
  });
});
