import { describe, expect, it } from "vitest";
import { buildAnyColumnValueFilter, buildColumnFilters, buildCustomDateRangeFilter, buildSearchFilter, buildValueFilter, canPickValues, cleanDisplayText, collectDistinctValues, deriveColumns, findCodeColumn, findPairedCodeColumn, findTimestampColumn, formatCellValue, formatColumnValue, formatDateOnlyValue, groupRowsByTimestamp, humanizeColumnName, labelWithCode, listItemsWithCodes, quoteColumnName, rowsToCsv, timestampGroupParity } from "./dataTable";
import { buildPeriodFilter, periodRange } from "./dataTable";
import type { DataColumn } from "./dataTable";
import { applyColumnOrder, moveColumnKey } from "./dataTable";

describe("klantnummer vóór de klantnaam", () => {
  const rows = [
    { Klant: ["UMCG", "AZG Post Groningen 1"], Debiteurnummer: ["206091", "215184"] },
    { Klant: ["Heliomare locatie De Alk"], Debiteurnummer: [] },
  ];
  const cols = deriveColumns(rows);
  const klant = cols.find((c) => c.key === "Klant")!;
  const nummer = cols.find((c) => c.key === "Debiteurnummer")!;

  it("vindt de nummerkolom bij de klantkolom, en andersom niet", () => {
    expect(findCodeColumn(cols, klant)?.key).toBe("Debiteurnummer");
    expect(findCodeColumn(cols, nummer)).toBeNull();
  });

  it("zet het nummer van dezelfde positie vóór de naam", () => {
    expect(listItemsWithCodes(rows[0], klant, nummer)).toEqual(["206091 UMCG", "215184 AZG Post Groningen 1"]);
    // No number known: the name stays on its own.
    expect(listItemsWithCodes(rows[1], klant, nummer)).toEqual(["Heliomare locatie De Alk"]);
    expect(labelWithCode("UMCG", null)).toBe("UMCG");
    expect(labelWithCode("UMCG", "  ")).toBe("UMCG");
  });

  it("toont het nummer in de waardelijst, terwijl de waarde de naam blijft", () => {
    const labels = Object.fromEntries(collectDistinctValues(rows, klant, nummer).map((v) => [v.value, v.label]));
    expect(labels).toEqual({
      UMCG: "206091 UMCG",
      "AZG Post Groningen 1": "215184 AZG Post Groningen 1",
      "Heliomare locatie De Alk": "Heliomare locatie De Alk",
    });
    // Without the number column the list reads as before.
    const plain = Object.fromEntries(collectDistinctValues(rows, klant).map((v) => [v.value, v.label]));
    expect(plain.UMCG).toBe("UMCG");
  });
});

describe("humanizeColumnName", () => {
  it("maakt leesbare kolomnamen", () => {
    expect(humanizeColumnName("ArtikelCode")).toBe("Artikel code");
    expect(humanizeColumnName("correctie_datum")).toBe("Correctie datum");
  });
});

describe("deriveColumns", () => {
  it("herkent soorten kolommen en verbergt id", () => {
    const cols = deriveColumns([{ id: 1, Aantal: 5, Datum: "2026-11-13", Actief: true, Omschrijving: "Fles" }]);
    expect(cols.map((c) => [c.key, c.kind])).toEqual([
      ["Aantal", "number"],
      ["Datum", "date"],
      ["Actief", "boolean"],
      ["Omschrijving", "text"],
    ]);
  });

  it("verbergt created_at, terwijl de datumkolom de groepering blijft", () => {
    const rows = [
      { id: 1, Datum: "2026-01-02T00:00:00+00:00", Capaciteit: 2, created_at: "2026-11-27T13:26:08.691118+00:00" },
      { id: 2, Datum: "2026-01-05T00:00:00+00:00", Capaciteit: 3, created_at: "2026-11-27T13:26:08.691118+00:00" },
    ];
    const cols = deriveColumns(rows);
    expect(cols.map((c) => c.key)).toEqual(["Datum", "Capaciteit"]);
    // The grouping column is still the real date, not the load moment.
    expect(findTimestampColumn(cols)).toBe("Datum");
    expect(rowsToCsv(cols, rows)).not.toContain("Created at");
  });

  it("kiest een gevulde Datum-kolom boven een lege oude dt_dn-kolom voor groepering en periodefilter", () => {
    const rows = [
      { id: 1, Datum: "2026-12-07T00:00:00+00:00", dt_dn: null, Klant: "UMCG" },
      { id: 2, Datum: "2026-12-03T00:00:00+00:00", dt_dn: null, Klant: "AZG" },
    ];
    const cols = deriveColumns(rows);
    expect(findTimestampColumn(cols)).toBe("Datum");
    expect(deriveColumns(rows, { hideEmpty: true }).map((c) => c.key)).toEqual(["Datum", "Klant"]);
  });

  it("houdt Nr dn num tekst, ook als alle waarden getallen zijn", () => {
    const cols = deriveColumns([{ "Nr dn num": 1234567, Aantal: 5 }]);
    const nr = cols.find((c) => c.key === "Nr dn num");
    expect(nr?.kind).toBe("text");
    expect(formatCellValue(1234567, nr!.kind)).toBe("1234567");
    expect(cols.find((c) => c.key === "Aantal")?.kind).toBe("number");
  });

  it("houdt OTHER_NR_DN_NUM tekst, ook als alle waarden getallen zijn", () => {
    const cols = deriveColumns([{ OTHER_NR_DN_NUM: 1234567, Capaciteit: 5 }]);
    const other = cols.find((c) => c.key === "OTHER_NR_DN_NUM");
    expect(other?.kind).toBe("text");
    expect(formatCellValue(1234567, other!.kind)).toBe("1234567");
    expect(cols.find((c) => c.key === "Capaciteit")?.kind).toBe("number");
  });
});

describe("capaciteit in liters", () => {
  const rows = [
    { Capaciteit: 2, Aantal: 5 },
    { Capaciteit: 800, Aantal: 1 },
    { Capaciteit: null, Aantal: 2 },
  ];
  const cols = deriveColumns(rows);
  const cap = cols.find((c) => c.key === "Capaciteit")!;
  const aantal = cols.find((c) => c.key === "Aantal")!;

  it("zet L achter een capaciteit, maar achter een aantal niet", () => {
    expect(cap.unit).toBe(" L");
    expect(formatColumnValue(cap, 2)).toBe("2 L");
    expect(formatColumnValue(cap, 800)).toBe("800 L");
    expect(formatColumnValue(cap, null)).toBe("—");
    expect(aantal.unit).toBeUndefined();
    expect(formatColumnValue(aantal, 5)).toBe("5");
  });

  it("toont de liter in de waardelijst, terwijl de waarde het getal blijft", () => {
    const values = collectDistinctValues(rows, cap);
    expect(values.map((v) => v.label)).toEqual(["2 L", "800 L"]);
    expect(values.map((v) => v.value)).toEqual(["2", "800"]);
  });

  it("zet de liter niet in de export", () => {
    expect(rowsToCsv(cols, rows)).toContain("2;5");
  });
});

describe("formatCellValue", () => {
  it("gebruikt punt voor duizendtallen en komma voor decimalen", () => {
    expect(formatCellValue(1234.5, "number")).toBe("1.234,5");
  });
  it("toont datums als dd-mm-jjjj", () => {
    expect(formatCellValue("2026-11-13", "date")).toBe("13-11-2026");
  });
  it("toont lege waarden als streepje", () => {
    expect(formatCellValue(null, "text")).toBe("—");
  });
});

describe("formatDateOnlyValue", () => {
  it("laat de tijd weg, zodat een groepskop alleen de dag toont", () => {
    expect(formatDateOnlyValue("2026-11-03T10:45:02", "date")).toBe("03-11-2026");
    expect(formatDateOnlyValue("2026-11-03", "date")).toBe("03-11-2026");
    expect(formatDateOnlyValue("2026-11-03T10:45:02", "text")).toBe("03-11-2026");
    expect(formatDateOnlyValue("geen datum", "text")).toBe("geen datum");
    expect(formatDateOnlyValue(null, "date")).toBe("—");
  });
});

describe("buildSearchFilter", () => {
  it("zoekt alleen in tekstkolommen", () => {
    const cols = deriveColumns([{ Aantal: 1, Code: "A1" }]);
    expect(buildSearchFilter(cols, "fles")).toBe("Code.ilike.*fles*");
    expect(buildSearchFilter(cols, "  ")).toBeNull();
  });
});

describe("quoteColumnName", () => {
  it("haalt gewone kolomnamen ongemoeid en omringt namen met spaties", () => {
    expect(quoteColumnName("dt_dn")).toBe("dt_dn");
    expect(quoteColumnName("Tx dn series Nr")).toBe('"Tx dn series Nr"');
  });
});

describe("buildColumnFilters", () => {
  const cols = deriveColumns([{ Code: "A1", Aantal: 5, Datum: "2026-11-13", Actief: true }]);
  const col = (key: string) => cols.find((c) => c.key === key);

  it("zoekt in een tekstkolom op 'bevat'", () => {
    expect(buildColumnFilters(col("Code"), "a1")).toEqual([{ key: "Code", op: "ilike", value: "*a1*" }]);
  });

  it("kent getalvergelijkingen toe", () => {
    expect(buildColumnFilters(col("Aantal"), "5")).toEqual([{ key: "Aantal", op: "eq", value: 5 }]);
    expect(buildColumnFilters(col("Aantal"), ">10")).toEqual([{ key: "Aantal", op: "gt", value: 10 }]);
    expect(buildColumnFilters(col("Aantal"), "<=2,5")).toEqual([{ key: "Aantal", op: "lte", value: 2.5 }]);
    expect(buildColumnFilters(col("Aantal"), "1.234,5")).toEqual([{ key: "Aantal", op: "eq", value: 1234.5 }]);
    expect(buildColumnFilters(col("Aantal"), "veel")).toEqual([]);
  });

  it("maakt van een dag het bereik van die dag", () => {
    const dag = [
      { key: "Datum", op: "gte", value: "2026-11-03" },
      { key: "Datum", op: "lt", value: "2026-11-04" },
    ];
    expect(buildColumnFilters(col("Datum"), "03-11-2026")).toEqual(dag);
    expect(buildColumnFilters(col("Datum"), "2026-11-03 10:45")).toEqual(dag);
  });

  it("kent een maand en een jaar toe", () => {
    expect(buildColumnFilters(col("Datum"), "11-2026")).toEqual([
      { key: "Datum", op: "gte", value: "2026-11-01" },
      { key: "Datum", op: "lt", value: "2026-12-01" },
    ]);
    expect(buildColumnFilters(col("Datum"), "2026")).toEqual([
      { key: "Datum", op: "gte", value: "2026-01-01" },
      { key: "Datum", op: "lt", value: "2027-01-01" },
    ]);
  });

  it("wijst onbestaande datums af", () => {
    expect(buildColumnFilters(col("Datum"), "31-02-2026")).toEqual([]);
    expect(buildColumnFilters(col("Datum"), "13-13-2026")).toEqual([]);
    expect(buildColumnFilters(col("Datum"), "vorige week")).toEqual([]);
  });

  it("begrijpt ja en nee", () => {
    expect(buildColumnFilters(col("Actief"), "ja")).toEqual([{ key: "Actief", op: "eq", value: true }]);
    expect(buildColumnFilters(col("Actief"), "Nee")).toEqual([{ key: "Actief", op: "eq", value: false }]);
    expect(buildColumnFilters(col("Actief"), "misschien")).toEqual([]);
  });

  it("geeft niets terug zonder kolom of zonder waarde", () => {
    expect(buildColumnFilters(undefined, "x")).toEqual([]);
    expect(buildColumnFilters(col("Code"), "   ")).toEqual([]);
  });
});

describe("rowsToCsv", () => {
  it("gebruikt puntkomma en decimale komma", () => {
    const cols = deriveColumns([{ Code: "A;1", Aantal: 2.5 }]);
    expect(rowsToCsv(cols, [{ Code: "A;1", Aantal: 2.5 }])).toBe('Code;Aantal\r\n"A;1";2,5');
  });
});

describe("findTimestampColumn", () => {
  it("kiest dt_dn boven andere kolommen", () => {
    const cols = deriveColumns([{ Datum: "2026-11-13", dt_dn: "2026-11-13T08:00:00", Timestamp: "2026-11-13T08:00:00" }]);
    expect(findTimestampColumn(cols)).toBe("dt_dn");
  });
  it("kiest een kolom met timestamp in de naam", () => {
    const cols = deriveColumns([{ Datum: "2026-11-13", Timestamp: "2026-11-13T08:00:00" }]);
    expect(findTimestampColumn(cols)).toBe("Timestamp");
  });
  it("valt terug op de eerste datumkolom", () => {
    const cols = deriveColumns([{ Code: "A1", CorrectieDatum: "2026-11-13 08:00:00" }]);
    expect(findTimestampColumn(cols)).toBe("CorrectieDatum");
  });
  it("geeft null zonder datumkolom", () => {
    expect(findTimestampColumn(deriveColumns([{ Code: "A1" }]))).toBeNull();
  });
  it("RamsesCorrecties: groepeert op Datum en verbergt de technische SyncID", () => {
    const cols = deriveColumns([
      {
        id: "u1",
        SyncID: "2026-12-09|101078|Cylinders Alu|2|514228",
        Datum: "2026-12-09T00:00:00+00:00",
        "Type cilinder": "Cylinders Alu",
        Capaciteit: 2,
        NR_DN_NUM: 101078,
        Klant: "IJsselheem Hazelaar",
        created_at: "2026-12-10T11:06:50.96769+00:00",
      },
    ]);
    expect(cols.map((c) => c.key)).not.toContain("SyncID");
    expect(findTimestampColumn(cols)).toBe("Datum");
  });
});

describe("timestampGroupParity", () => {
  it("geeft dezelfde timestamp dezelfde kleur en wisselt per groep", () => {
    const rows = [
      { ts: "2026-11-13T08:00:00" },
      { ts: "2026-11-13T08:00:00" },
      { ts: "2026-11-13T09:15:00" },
      { ts: "2026-11-13T10:30:00" },
      { ts: "2026-11-13T10:30:00" },
    ];
    expect(timestampGroupParity(rows, "ts")).toEqual([0, 0, 1, 0, 0]);
  });
  it("behoudt de kleur als gelijke timestamps door sortering verspreid staan", () => {
    const rows = [{ ts: "a" }, { ts: "b" }, { ts: "a" }];
    expect(timestampGroupParity(rows, "ts")).toEqual([0, 1, 0]);
  });
  it("geeft lege waarden geen groepskleur", () => {
    expect(timestampGroupParity([{ ts: null }, { ts: "" }, { ts: "a" }], "ts")).toEqual([null, null, 0]);
  });

  it("groups rows that show the same minute even when seconds differ", () => {
    const rows = [
      { ts: "2026-11-03T10:45:02" },
      { ts: "2026-11-03T10:45:41" },
      { ts: "2026-11-03T11:51:00" },
    ];
    expect(timestampGroupParity(rows, "ts", (v) => formatCellValue(v, "date"))).toEqual([0, 0, 1]);
  });
});

describe("groupRowsByTimestamp", () => {
  it("maakt van opeenvolgende gelijke tijden één groep", () => {
    const rows = [
      { ts: "2026-11-02T11:05:00" },
      { ts: "2026-11-02T11:05:00" },
      { ts: "2026-11-02T14:38:00" },
      { ts: "2026-11-03T10:45:00" },
      { ts: "2026-11-03T10:45:00" },
    ];
    expect(groupRowsByTimestamp(rows, "ts").map((g) => [g.label, g.indexes])).toEqual([
      ["2026-11-02T11:05:00", [0, 1]],
      ["2026-11-02T14:38:00", [2]],
      ["2026-11-03T10:45:00", [3, 4]],
    ]);
  });
  it("wisselt de kleur per groep en houdt die bij herhiling", () => {
    const rows = [{ ts: "a" }, { ts: "b" }, { ts: "a" }];
    expect(groupRowsByTimestamp(rows, "ts").map((g) => [g.label, g.parity, g.indexes])).toEqual([
      ["a", 0, [0]],
      ["b", 1, [1]],
      ["a", 0, [2]],
    ]);
  });
  it("groepeert op de weergave tot op de minuut", () => {
    const rows = [
      { ts: "2026-11-03T10:45:02" },
      { ts: "2026-11-03T10:45:41" },
      { ts: "2026-11-03T11:51:00" },
    ];
    const groups = groupRowsByTimestamp(rows, "ts", (v) => formatCellValue(v, "date"));
    expect(groups.map((g) => [g.label, g.indexes])).toEqual([
      ["03-11-2026, 10:45", [0, 1]],
      ["03-11-2026, 11:51", [2]],
    ]);
  });
  it("geeft regels zonder tijdstip één groep zonder kleur", () => {
    const groups = groupRowsByTimestamp([{ ts: null }, { ts: "" }, { ts: "a" }], "ts");
    expect(groups.map((g) => [g.empty, g.label, g.parity, g.indexes])).toEqual([
      [true, "", null, [0, 1]],
      [false, "a", 0, [2]],
    ]);
  });
});

describe("waarden aanvinken", () => {
  const code = { key: "code", label: "Code", kind: "text" as const };
  const aantal = { key: "aantal", label: "Aantal", kind: "number" as const };

  it("telt elke gevulde waarde één keer, lege waarden vallen weg, alfabetisch", () => {
    const rows = [{ code: "B" }, { code: "a" }, { code: "B" }, { code: null }, { code: "" }, { code: "C10" }, { code: "C9" }];
    expect(collectDistinctValues(rows, code)).toEqual([
      { value: "a", label: "a", count: 1 },
      { value: "B", label: "B", count: 2 },
      { value: "C9", label: "C9", count: 1 },
      { value: "C10", label: "C10", count: 1 },
    ]);
  });

  it("zet getallen op volgorde van grootte met Nederlandse notatie", () => {
    const rows = [{ aantal: 1234.5 }, { aantal: 20 }, { aantal: 3 }];
    expect(collectDistinctValues(rows, aantal).map((v) => v.label)).toEqual(["3", "20", "1.234,5"]);
  });

  it("vraagt de aangevinkte waarden op, ook met komma's en aanhalingstekens", () => {
    expect(buildValueFilter(code, ["A1", 'Zending "x", 2'])).toEqual([
      { key: "code", op: "in", value: '("A1","Zending \\"x\\", 2")' },
    ]);
    expect(buildValueFilter(aantal, ["3", "20"])).toEqual([{ key: "aantal", op: "in", value: "(3,20)" }]);
  });

  it("filtert niet zonder vinkjes en biedt geen lijst voor datum- en ja/nee-kolommen", () => {
    expect(buildValueFilter(code, [])).toEqual([]);
    expect(canPickValues(code)).toBe(true);
    expect(canPickValues(aantal)).toBe(true);
    expect(canPickValues({ key: "d", label: "D", kind: "date" })).toBe(false);
    expect(canPickValues({ key: "b", label: "B", kind: "boolean" })).toBe(false);
  });
});

import { parseListValue as _plv, deriveColumns as _dc, formatCellValue as _fcv, buildValueFilter as _bvf, collectDistinctValues as _cdv, rowsToCsv as _csv } from "./dataTable";
import { describe as _d, it as _it, expect as _e } from "vitest";

_d("lijstkolommen (Klant, Debiteurnummer)", () => {
  const rows = [
    { Klant: '["UMCG","AZG Post Groningen 1"]', Debiteurnummer: ["206091", "215184"] },
    { Klant: '["UMCG"]', Debiteurnummer: ["206091"] },
  ];
  _it("herkent lijsten als tekst of echte array", () => {
    const cols = _dc(rows);
    _e(cols.map((c) => c.list)).toEqual(["text", "array"]);
    _e(_plv('["a","b"]')).toEqual(["a", "b"]);
    _e(_plv("gewoon")).toBeNull();
  });
  _it("toont lijst zonder haakjes en exporteert met puntkomma", () => {
    _e(_fcv(rows[0].Klant, "text")).toBe("UMCG, AZG Post Groningen 1");
    _e(_csv(_dc(rows), rows).split("\r\n")[1]).toBe('"UMCG; AZG Post Groningen 1";"206091; 215184"');
  });
  _it("aanvinklijst toont losse klanten en filtert met of", () => {
    const [klant, deb] = _dc(rows);
    _e(_cdv(rows, klant).map((v) => [v.value, v.count])).toEqual([["AZG Post Groningen 1", 1], ["UMCG", 2]]);
    _e(_bvf(deb, ["206091"])).toEqual([{ key: "Debiteurnummer", op: "or", value: 'Debiteurnummer.cs.["206091"]' }]);
    _e(_bvf(klant, ["UMCG"])[0].value).toBe('Klant.ilike.*"UMCG"*');
  });
});

describe("periodRange", () => {
  const now = new Date(2026, 10, 27); // vrijdag 27-11-2026
  it("deze week loopt van maandag tot en met zondag", () => {
    expect(periodRange("week", now)).toEqual({ from: "2026-11-23", to: "2026-11-30" });
    expect(periodRange("week", new Date(2026, 10, 29))).toEqual({ from: "2026-11-23", to: "2026-11-30" });
  });
  it("maand, vorige maand en jaar", () => {
    expect(periodRange("maand", now)).toEqual({ from: "2026-11-01", to: "2026-12-01" });
    expect(periodRange("vorige-maand", new Date(2026, 0, 5))).toEqual({ from: "2025-12-01", to: "2026-01-01" });
    expect(periodRange("jaar", now)).toEqual({ from: "2026-01-01", to: "2027-01-01" });
  });
  it("maakt een van-tot filter op de datumkolom", () => {
    expect(buildPeriodFilter("Datum", "maand", now)).toEqual([
      { key: "Datum", op: "gte", value: "2026-11-01" },
      { key: "Datum", op: "lt", value: "2026-12-01" },
    ]);
    expect(buildPeriodFilter("Datum", null, now)).toEqual([]);
  });
});

describe("debiteurnummer bij losse klantkolommen", () => {
  it("laat losse tekstkolommen Klant en Klant 2 zonder nummer ervoor", () => {
    const cols = [
      { key: "Klant", label: "Klant", kind: "text" },
      { key: "Debiteurnummer", label: "Debiteurnummer", kind: "text" },
      { key: "Klant 2", label: "Klant 2", kind: "text" },
      { key: "Debiteurnummer 2", label: "Debiteurnummer 2", kind: "text" },
    ] as DataColumn[];
    const row = { Klant: "UMCG", Debiteurnummer: "206091", "Klant 2": "AZG Post Groningen 1", "Debiteurnummer 2": "215184" };
    expect(findCodeColumn(cols, cols[0])).toBeNull();
    expect(findCodeColumn(cols, cols[2])).toBeNull();
    expect(row.Klant).toBe("UMCG");
  });
});

describe("kolommen verschuiven", () => {
  it("schuift een kolom naar de plek van een andere", () => {
    expect(moveColumnKey(["a", "b", "c"], "c", "a")).toEqual(["c", "a", "b"]);
    expect(moveColumnKey(["a", "b", "c"], "a", "c")).toEqual(["b", "c", "a"]);
  });
  it("zet onbekende nieuwe kolommen achteraan", () => {
    const cols = [{ key: "a" }, { key: "b" }, { key: "nieuw" }];
    expect(applyColumnOrder(cols, ["b", "a"]).map((c) => c.key)).toEqual(["b", "a", "nieuw"]);
  });
});

describe("numerieke codekolommen, RPC-aantallen en eigen datumbereik", () => {
  const rows = [
    { NR_DN_NUM: 101096, OTHER_NR_DN_NUM: 36134615, Klant: "UMCG", Debiteurnummer: "206091", "Klant 2": "AZG", "Debiteurnummer 2": "215184", Capaciteit: 2 },
  ];
  const cols = deriveColumns(rows);

  it("stuurt geen ilike naar Postgres numeric codekolommen maar ondersteunt wel exact nummer zoeken", () => {
    expect(cols.find((c) => c.key === "NR_DN_NUM")?.numericCode).toBe(true);
    expect(buildSearchFilter(cols, "UMCG")).not.toContain("NR_DN_NUM");
    expect(buildSearchFilter(cols, "UMCG")).toContain("Klant.ilike.*UMCG*");
    expect(buildSearchFilter(cols, "101096")).toContain("NR_DN_NUM.eq.101096");
    expect(buildSearchFilter(cols, "101096")).toContain("OTHER_NR_DN_NUM.eq.101096");
    expect(buildColumnFilters(cols.find((c) => c.key === "NR_DN_NUM"), "101096")).toEqual([
      { key: "NR_DN_NUM", op: "eq", value: 101096 },
    ]);
    expect(buildColumnFilters(cols.find((c) => c.key === "NR_DN_NUM"), "abc")).toEqual([]);
    expect(buildValueFilter(cols.find((c) => c.key === "NR_DN_NUM"), ["101096"])).toEqual([
      { key: "NR_DN_NUM", op: "in", value: "(101096)" },
    ]);
  });

  it("gebruikt echte __count uit RPC en behoudt L-eenheid en debiteurnummer in waardelijst", () => {
    const capCol = cols.find((c) => c.key === "Capaciteit")!;
    const rpcCaps = [
      { Capaciteit: "2", __count: 102 },
      { Capaciteit: "50", __count: 38 },
    ];
    expect(collectDistinctValues(rpcCaps, capCol)).toEqual([
      { value: "2", label: "2 L", count: 102 },
      { value: "50", label: "50 L", count: 38 },
    ]);

    const klantCol = cols.find((c) => c.key === "Klant")!;
    const debCol = findPairedCodeColumn(cols, klantCol);
    expect(debCol?.key).toBe("Debiteurnummer");
    const rpcKlanten = [{ Klant: "UMCG", Debiteurnummer: "206091", __count: 19 }];
    expect(collectDistinctValues(rpcKlanten, klantCol, debCol)).toEqual([
      { value: "UMCG", label: "206091 UMCG", count: 19 },
    ]);
  });

  it("ondersteunt Vorig jaar, eigen Van-Tot bereik en betrokken klant over twee kolommen", () => {
    expect(periodRange("vorig-jaar", new Date(2026, 11, 31))).toEqual({ from: "2025-01-01", to: "2026-01-01" });
    expect(buildCustomDateRangeFilter("Datum", "2026-12-01", "2026-12-31")).toEqual([
      { key: "Datum", op: "gte", value: "2026-12-01" },
      { key: "Datum", op: "lt", value: "2027-01-01" },
    ]);
    const klantCols = cols.filter((c) => c.key === "Klant" || c.key === "Klant 2");
    expect(buildAnyColumnValueFilter(klantCols, ["UMCG"])).toEqual([
      { key: "Klant|Klant 2", op: "or", value: 'Klant.in.("UMCG"),"Klant 2".in.("UMCG")' },
    ]);
  });
});
