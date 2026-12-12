import { describe, expect, it } from "vitest";
import { buildReportWorkbook, collectReportKpis, collectReportTables, niceAxisMax, parseDutchCell, sheetName, splitCombinedColumns } from "./reportWorkbook";

describe("parseDutchCell", () => {
  it("leest Nederlandse getallen als getal", () => {
    expect(parseDutchCell("1.234")).toEqual({ value: 1234, numFmt: "#,##0" });
    expect(parseDutchCell("12.345,6")).toEqual({ value: 12345.6, numFmt: "#,##0.0" });
    expect(parseDutchCell("−250").value).toBe(-250);
  });

  it("leest percentages als fractie met procentopmaak", () => {
    const up = parseDutchCell("+4,2%");
    expect(up.value).toBeCloseTo(0.042);
    expect(up.numFmt).toBe("+0.0%;-0.0%;0.0%");
    expect(parseDutchCell("-12%").value).toBeCloseTo(-0.12);
  });

  it("houdt eenheden in de opmaak en het getal rekenbaar", () => {
    expect(parseDutchCell("800 kg")).toEqual({ value: 800, numFmt: '#,##0 "kg"' });
  });

  it("laat tekst, codes met voorloopnul en datums ongemoeid", () => {
    expect(parseDutchCell("SOL Emmen").value).toBe("SOL Emmen");
    expect(parseDutchCell("00123").value).toBe("00123");
    expect(parseDutchCell("03-11-2026").value).toBe("03-11-2026");
    expect(parseDutchCell("Geen basis").value).toBe("Geen basis");
  });
});

describe("sheetName", () => {
  it("kort in tot 31 tekens, verwijdert verboden tekens en voorkomt dubbele namen", () => {
    const used = new Set<string>();
    const first = sheetName("Cilinders per maand: Emmen/Tilburg t.o.v. vorig jaar", used, "Tabel 1");
    expect(first.length).toBeLessThanOrEqual(31);
    expect(first).not.toMatch(/[[\]:*?/\\]/);
    const second = sheetName("Cilinders per maand: Emmen/Tilburg t.o.v. vorig jaar", used, "Tabel 2");
    expect(second).not.toBe(first);
    expect(second.length).toBeLessThanOrEqual(31);
    expect(sheetName("", used, "Tabel 3")).toBe("Tabel 3");
  });
});

function reportDom() {
  const container = document.createElement("div");
  container.innerHTML = `
    <div data-report-kpi><p data-kpi="label">Cilinders</p><span data-kpi="change">+4,2%</span><p data-kpi="value">12.345</p><p data-kpi="note">vorig jaar 11.847</p></div>
    <section><h3>Cilinders per maand</h3>
      <table>
        <thead><tr><th>Maand</th><th>2026</th><th>Verschil</th></tr></thead>
        <tbody>
          <tr><td>Januari</td><td>1.250</td><td><span>+</span><span>5,0%</span></td></tr>
          <tr><td colspan="2">Geen basis</td><td>-</td></tr>
        </tbody>
        <tfoot><tr><td>Totaal</td><td>1.250</td><td></td></tr></tfoot>
      </table>
    </section>`;
  return container;
}

describe("rapport uitlezen", () => {
  it("leest tabellen met kop, getallen en totaalrij", () => {
    const [table] = collectReportTables(reportDom());
    expect(table.title).toBe("Cilinders per maand");
    expect(table.rows[0].map((cell) => cell.value)).toEqual(["Maand", "2026", "Verschil"]);
    expect(table.rows[1][1].value).toBe(1250);
    expect(table.rows[2].map((cell) => cell.value)).toEqual(["Geen basis", "", "-"]);
    expect(table.boldRows).toEqual([0, 3]);
  });

  it("leest de kerncijfers", () => {
    expect(collectReportKpis(reportDom())).toEqual([{ label: "Cilinders", value: "12.345", change: "+4,2%", note: "vorig jaar 11.847" }]);
  });
});

describe("buildReportWorkbook", () => {
  it("zet cijfers, schermtabellen en grafieken elk op een eigen tabblad", async () => {
    const dom = reportDom();
    const pixel = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const buffer = await buildReportWorkbook({
      title: "Jaarrapport 2026",
      period: "1 januari t/m 12 december 2026",
      sheets: [{ title: "Jaarrapport 2026", columns: [{ header: "Locatie", key: "locatie" }, { header: "Cilinders", key: "cilinders" }], rows: [{ locatie: "Emmen", cilinders: 900 }] }],
      kpis: collectReportKpis(dom),
      tables: collectReportTables(dom),
      charts: [{ title: "Productie per dag", dataUrl: pixel, width: 800, height: 300 }],
    });
    const ExcelJS = (await import("exceljs")).default;
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(["Samenvatting", "Jaarrapport 2026", "Cilinders per maand", "Grafieken"]);
    expect(workbook.getWorksheet("Jaarrapport 2026")!.getCell("B4").value).toBe(900);
    expect(workbook.getWorksheet("Cilinders per maand")!.getCell("B2").value).toBe(1250);
    expect(workbook.getWorksheet("Samenvatting")!.getCell("B6").value).toBe(12345);
    const charts = workbook.getWorksheet("Grafieken")!;
    expect(charts.getImages()).toHaveLength(1);
    expect(charts.getCell("A1").value).toBe("Productie per dag");
  });
});

describe("splitCombinedColumns", () => {
  it("splitst een aantal met verschil in twee rekenbare kolommen", () => {
    const rows = splitCombinedColumns([
      [{ value: "Gastype" }, { value: "Emmen" }, { value: "Totaal" }],
      [{ value: "Argon" }, { value: "5.992 +7%" }, { value: 12000 }],
      [{ value: "Stikstof" }, { value: "310" }, { value: 310 }],
    ]);
    expect(rows[0].map((cell) => cell.value)).toEqual(["Gastype", "Emmen", "Emmen verschil", "Totaal"]);
    expect(rows[1][1].value).toBe(5992);
    expect(rows[1][2].value).toBeCloseTo(0.07);
    expect(rows[2].map((cell) => cell.value)).toEqual(["Stikstof", "310", "", 310]);
  });

  it("laat tabellen zonder gecombineerde cellen ongemoeid", () => {
    const rows = [[{ value: "Klant" }, { value: "Aantal" }], [{ value: "Voorbeeld BV" }, { value: 12 }]];
    expect(splitCombinedColumns(rows)).toBe(rows);
  });
});

describe("niceAxisMax", () => {
  it("rondt de as af naar een net getal boven de hoogste waarde", () => {
    expect(niceAxisMax(1430)).toBe(2000);
    expect(niceAxisMax(60162)).toBe(80000);
    expect(niceAxisMax(0)).toBe(1);
  });
});

describe("samengevoegde cellen", () => {
  it("houdt kolommen op hun plek wanneer een cel over twee rijen loopt", () => {
    const container = document.createElement("div");
    container.innerHTML = `<table><tbody>
      <tr><td rowspan="2">Zuurstof</td><td>2026</td><td>1.187</td></tr>
      <tr><td>2025</td><td>1.035</td></tr>
    </tbody></table>`;
    const [table] = collectReportTables(container);
    expect(table.rows[1].map((cell) => cell.value)).toEqual(["", 2025, 1035]);
  });
});
