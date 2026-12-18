import { describe, expect, it } from "vitest";
import { buildStoredPickRecord, dayOf, latestImportOnly, groupByDriver, parseAantal, pickDefaultDay, resolvePickedLines, stepOrderDay, totalsByArticle, type PlanningLine } from "./orderPicking";

const line = (id: string, o: Partial<PlanningLine>): PlanningLine => ({ id, Datum: "2026-11-30T00:00:00+00:00", Klant: "A", Artikelnummer: "1", Omschrijving: "X", Aantal: "1", Chauffeur: "Chauffeur 1", ...o });

describe("orderPicking", () => {
  it("leest Aantal als getal uit tekst", () => {
    expect(parseAantal("6")).toBe(6);
    expect(parseAantal("1,5")).toBe(1.5);
    expect(parseAantal("abc")).toBe(0);
    expect(parseAantal(null)).toBe(0);
  });

  it("neemt de dag uit Datum zonder tijdzoneverschuiving", () => {
    expect(dayOf("2026-11-30T00:00:00+00:00")).toBe("2026-11-30");
  });

  it("kiest uitsluitend morgen als uitleverdatum, ook over maand- en jaargrenzen", () => {
    expect(pickDefaultDay("2026-11-30")).toBe("2026-12-01");
    expect(pickDefaultDay("2026-12-01")).toBe("2026-12-02");
    expect(pickDefaultDay("2026-12-31")).toBe("2027-01-01");
    expect(pickDefaultDay("2028-02-28")).toBe("2028-02-29");
    expect(pickDefaultDay("2026-11-27")).toBe("2026-11-28");
  });

  it("groepeert per chauffeur en klant met pickvoortgang", () => {
    const groups = groupByDriver(
      [line("a", { Chauffeur: "Chauffeur 2", Klant: "Thalens" }), line("b", { Chauffeur: "Chauffeur 2", Klant: "Thalens" }), line("c", { Klant: "Wasse" })],
      new Set(["a"]),
    );
    expect(groups.map((g) => [g.chauffeur, g.picked, g.total])).toEqual([["Chauffeur 1", 0, 1], ["Chauffeur 2", 1, 2]]);
    expect(groups[1].customers[0]).toMatchObject({ klant: "Thalens", picked: 1, total: 2 });
  });

  it("telt aantallen per artikel op", () => {
    const totals = totalsByArticle(
      [line("a", { Artikelnummer: "250300", Aantal: "6" }), line("b", { Artikelnummer: "250300", Aantal: "8" }), line("c", { Artikelnummer: "250100", Aantal: "1" })],
      new Set(["b"]),
    );
    expect(totals[0]).toMatchObject({ artikelnummer: "250300", aantal: 14, pickedAantal: 8, lines: 2 });
    expect(totals[1].aantal).toBe(1);
  });

  it("toont per dag alleen de laatste keer inlezen", () => {
    const oud = "2026-11-27T09:42:06.880674+00:00";
    const nieuw = "2026-11-27T13:26:04.730922+00:00";
    const kept = latestImportOnly([
      line("oud", { created_at: oud }),
      line("nieuw", { created_at: nieuw }),
      line("anderedag", { Datum: "2026-12-01T00:00:00+00:00", created_at: oud }),
    ]);
    expect(kept.map((l) => l.id)).toEqual(["nieuw", "anderedag"]);
  });

  it("stapt via de pijlen van vrijdag 18 dec direct naar maandag 21 dec, ook zonder geplande orders", () => {
    expect(stepOrderDay("2026-12-18", 1, ["2026-12-18", "2026-12-21"])).toBe("2026-12-21");
    expect(stepOrderDay("2026-12-18", 1, ["2026-12-18"])).toBe("2026-12-21");
    expect(stepOrderDay("2026-12-21", -1, ["2026-12-18", "2026-12-21"])).toBe("2026-12-18");
    expect(stepOrderDay("2026-12-21", -1, [])).toBe("2026-12-18");
    expect(stepOrderDay("2026-12-18", 1, ["2026-12-18", "2026-12-19"])).toBe("2026-12-19");
  });

  it("behoudt gepickte orders na een herimport van PlanningRamses met nieuwe id's (append én truncate)", () => {
    const oud1 = line("oud-1", { Datum: "2026-12-21", Klant: "Broshuis B.V.", Artikelnummer: "260700", Omschrijving: "Pakket Acetyleen", Aantal: "2", Chauffeur: "Chauffeur 1", created_at: "2026-12-18T08:00:00Z" });
    const nieuw1 = line("nieuw-1", { Datum: "2026-12-21", Klant: "Broshuis B.V.", Artikelnummer: "260700", Omschrijving: "Pakket Acetyleen", Aantal: "2", Chauffeur: "Chauffeur 2", created_at: "2026-12-18T10:00:00Z" });
    const nieuw2 = line("nieuw-2", { Datum: "2026-12-21", Klant: "Andere Klant", Artikelnummer: "250100", Omschrijving: "Zuurstof", Aantal: "1", Chauffeur: "Chauffeur 1", created_at: "2026-12-18T10:00:00Z" });

    // 1. Append re-sync: oude rij bestaat nog in allLines en oude id staat in PlanningRamsesPicks
    const appendRes = resolvePickedLines([nieuw1, nieuw2], [oud1, nieuw1, nieuw2], new Set(["oud-1"]));
    expect(appendRes.pickedIds.has("nieuw-1")).toBe(true);
    expect(appendRes.pickedIds.has("nieuw-2")).toBe(false);
    expect(appendRes.linkedDbIds.get("nieuw-1")).toEqual(["oud-1"]);
    expect(appendRes.idsToMigrate).toEqual(["nieuw-1"]);

    // 2. Truncate/replace re-sync: oude rij is gewist uit PlanningRamses én picks, herstel via backup
    const backup = [buildStoredPickRecord(oud1)];
    const truncateRes = resolvePickedLines([nieuw1, nieuw2], [nieuw1, nieuw2], new Set(), backup);
    expect(truncateRes.pickedIds.has("nieuw-1")).toBe(true);
    expect(truncateRes.idsToMigrate).toEqual(["nieuw-1"]);

    // 3. Normaal ongedaan gemaakt door collega (zelfde id staat nog in allLines, niet in db): NIET terugzetten!
    const unpickedByColleague = resolvePickedLines([nieuw1], [nieuw1], new Set(), [buildStoredPickRecord(nieuw1)]);
    expect(unpickedByColleague.pickedIds.has("nieuw-1")).toBe(false);
  });
});
