import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import type { DataColumn } from "@/lib/dataTable";
import {
  buildRamsesCorrectionsWorkbookBuffer,
  getRamsesColumnGroup,
  toExcelCellValue,
} from "./ramsesCorrectionsExcel";

const COLS: DataColumn[] = [
  { key: "created_at", label: "Datum", kind: "date" },
  { key: "type", label: "Type cilinder", kind: "text" },
  { key: "capaciteit", label: "Capaciteit", kind: "number" },
  { key: "nrdnnum", label: "Afgeboekt op:", kind: "number" },
  { key: "debiteurnummer", label: "Debiteurnummer", kind: "number" },
  { key: "klant", label: "Klant", kind: "text" },
  { key: "othernrdnnum", label: "Retour via:", kind: "number" },
];

describe("ramsesCorrectionsExcel", () => {
  it("houdt debiteur- en zendingnummers als tekst en gewone getallen als nummer", () => {
    expect(toExcelCellValue(COLS[2], "50")).toBe(50);
    expect(toExcelCellValue(COLS[3], 101096)).toBe("101096");
    expect(toExcelCellValue(COLS[4], "0215310")).toBe("0215310");
    expect(toExcelCellValue(COLS[0], "2026-12-29T10:15:00Z")).toBe("29-12-2026");
  });

  it("herkent de drie kleurgroepen (Cilinder, Afgeboekt op, Retour via) en past groepskleuren toe in Excel", async () => {
    expect(getRamsesColumnGroup(COLS[1])).toBe("product");
    expect(getRamsesColumnGroup(COLS[3])).toBe("afgeboekt");
    expect(getRamsesColumnGroup(COLS[6])).toBe("retour");

    const buf = await buildRamsesCorrectionsWorkbookBuffer(COLS, [
      {
        created_at: "2026-12-29T10:15:00Z",
        type: "Cylinders Active Integrated Alu. Zuurstof medisch",
        capaciteit: 2,
        nrdnnum: "101096",
        debiteurnummer: "215310",
        klant: "Dokter Drenthe",
        othernrdnnum: "36134615",
      },
    ]);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    const sheet = wb.getWorksheet("Ramses-correcties");
    expect(sheet).toBeDefined();
    expect(sheet!.rowCount).toBe(2);

    // Headerkleuren per groep: product (SOL-blauw), afgeboekt (oranje), retour (teal)
    expect((sheet!.getRow(1).getCell(2).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FF004B86");
    expect((sheet!.getRow(1).getCell(4).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFD95B26");
    expect((sheet!.getRow(1).getCell(7).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FF0F766E");

    // Accentcellen op rij 2 (Afgeboekt op = warm oranje tint, Retour via = teal tint)
    expect((sheet!.getRow(2).getCell(4).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFFFEDD5");
    expect((sheet!.getRow(2).getCell(7).fill as ExcelJS.FillPattern).fgColor?.argb).toBe("FFCCFBF1");
    expect(sheet!.getRow(2).getCell(3).value).toBe(2);
    expect(sheet!.getRow(2).getCell(4).value).toBe("101096");
    expect(sheet!.getRow(2).getCell(7).value).toBe("36134615");
  });
});
