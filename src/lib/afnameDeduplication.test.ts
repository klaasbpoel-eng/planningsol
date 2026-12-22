import { describe, expect, it } from "vitest";
import { deduplicateAfnameRows, type AfnameDeduplicationRow } from "./afnameDeduplication";

describe("deduplicateAfnameRows", () => {
  it("collapses Cartesian-join address duplicates for a multi-address customer into 1 row", () => {
    const addresses = [
      "B Meijer De Schans 3",
      "Bremmer Plaatbewerking Lumierestraat 3-B",
      "E. Nap Metaalbewerking Lunterseweg 47",
      "E.M.G. Ohmstraat 7",
      "Insus B.V. Roelofshoeveweg 28",
      "Kemp mechanisatie Nachtdijk 6",
      "Klomperweg 88",
      "Ruttenberg Koningsbergenweg 12-05",
    ];
    const rows: AfnameDeduplicationRow[] = addresses.map((addr) => ({
      Datum: "2026-12-16T00:00:00+00:00",
      Locatie: "SOL Nederland-Depot Emmen",
      Product: "Weldmix 15 in Cylinders",
      TypeVerpakking: "Cylinders",
      Capaciteit: 50,
      Aantal: 10,
      Klant: "Adams Gassen en Lastechniek B.V.",
      Gebruiker: "Chauffeur 1",
      SyncID: `2026-12-16_Emmen_Weldmix 15_${addr}`,
      created_at: "2026-12-16T16:38:09Z",
    }));

    const deduped = deduplicateAfnameRows(rows);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].Aantal).toBe(10);
  });

  it("keeps the newest row when a customer's street address was corrected in Ramses", () => {
    const rows: AfnameDeduplicationRow[] = [
      {
        Datum: "2026-01-05T00:00:00+00:00",
        Locatie: "SOL Nederland-Tilburg",
        Product: "Zuurstof Medicinaal Gasv. SOL",
        TypeVerpakking: "Cylinders",
        Capaciteit: 2,
        Aantal: 8,
        Klant: "Ambulancepost Eindhoven Zuid",
        Gebruiker: "jdekok",
        SyncID: "old_Aalsterstraat 314",
        created_at: "2026-04-03T07:03:58Z",
      },
      {
        Datum: "2026-01-05T00:00:00+00:00",
        Locatie: "SOL Nederland-Tilburg",
        Product: "Zuurstof Medicinaal Gasv. SOL",
        TypeVerpakking: "Cylinders",
        Capaciteit: 2,
        Aantal: 8,
        Klant: "Ambulancepost Eindhoven Zuid",
        Gebruiker: "jdekok",
        SyncID: "new_Aalsterweg 314",
        created_at: "2026-12-15T06:29:48Z",
      },
    ];

    const deduped = deduplicateAfnameRows(rows);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].SyncID).toBe("new_Aalsterweg 314");
  });

  it("preserves genuinely separate branches that share a customer name (different quantities across branches)", () => {
    const rows: AfnameDeduplicationRow[] = [
      // Day 1: different quantities at 2 stations
      { Datum: "2026-09-10", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 8, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d1_hilversum" },
      { Datum: "2026-09-10", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 6, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d1_blaricum" },
      // Day 2: different quantities at 2 stations
      { Datum: "2026-09-17", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 11, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d2_hilversum" },
      { Datum: "2026-09-17", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 3, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d2_blaricum" },
      // Day 3: coincidentally same quantity at both stations — must both be kept
      { Datum: "2026-09-24", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 5, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d3_hilversum" },
      { Datum: "2026-09-24", Locatie: "Tilburg", Product: "Zuurstof", TypeVerpakking: "Cyl", Capaciteit: 2, Aantal: 5, Klant: "RAV Gooi en Vechtstreek", Gebruiker: "jdekok", SyncID: "d3_blaricum" },
    ];

    const deduped = deduplicateAfnameRows(rows);
    expect(deduped).toHaveLength(6);
  });

  it("keeps distinct drivers on the same day separate", () => {
    const rows: AfnameDeduplicationRow[] = [
      { Datum: "2026-12-21", Locatie: "Tilburg", Product: "Weldmix 15", TypeVerpakking: "Cyl", Capaciteit: 50, Aantal: 16, Klant: "Peter van Aubel GLT", Gebruiker: "johsil", SyncID: "a1_johsil" },
      { Datum: "2026-12-21", Locatie: "Tilburg", Product: "Weldmix 15", TypeVerpakking: "Cyl", Capaciteit: 50, Aantal: 16, Klant: "Peter van Aubel GLT", Gebruiker: "johsil", SyncID: "a2_johsil" },
      { Datum: "2026-12-21", Locatie: "Tilburg", Product: "Weldmix 15", TypeVerpakking: "Cyl", Capaciteit: 50, Aantal: 16, Klant: "Peter van Aubel GLT", Gebruiker: "ktoro", SyncID: "a1_ktoro" },
      { Datum: "2026-12-21", Locatie: "Tilburg", Product: "Weldmix 15", TypeVerpakking: "Cyl", Capaciteit: 50, Aantal: 16, Klant: "Peter van Aubel GLT", Gebruiker: "ktoro", SyncID: "a2_ktoro" },
    ];

    const deduped = deduplicateAfnameRows(rows);
    expect(deduped).toHaveLength(2);
    expect(deduped.map((r) => r.Gebruiker).sort()).toEqual(["johsil", "ktoro"]);
  });
});
