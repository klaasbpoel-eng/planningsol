import { describe, expect, it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";

vi.mock("@/assets/site_logo.png", () => ({ default: "" }));

const saved: { name: string; buf: ArrayBuffer }[] = [];
vi.mock("jspdf", async () => {
  const actual: any = await vi.importActual("jspdf");
  const Base = actual.default ?? actual.jsPDF;
  class TestPDF extends Base {
    constructor(...args: any[]) {
      super(...args);
      (this as any).save = (name: string) => {
        saved.push({ name, buf: (this as any).output("arraybuffer") });
        return this;
      };
    }
  }
  return { ...actual, default: TestPDF, jsPDF: TestPDF };
});

import { generateMonthlyReportPDF, generateYearlyReportPDF, type ProdLocationKPI } from "./productionReportPdf";
import { exportToPDF } from "@/lib/export-utils";

const GAS = ["Zuurstof Medicinaal Gasv. SOL", "Argon 4.8", "Zuurstof", "Weldmix 15", "Stikstof 4.8", "Stikstof 5.0", "Air Medical", "Kooldioxide Industrieel", "Weldmix 18", "Alisol 028", "Helium 5.0", "Acetyleen", "Propaan", "Weldmix 98C2", "Stikstof 6.0", "Waterstof 5.0", "Lachgas Medicinaal"];
const CUST = ["SOL Nederland B.V.", "VIVISOL NL", "Overige Klanten", "Gasco", "BTG", "Boiten Techniek VOF", "Beijer Ref", "Linde Gas Benelux", "Hospital Groep", "Air Products", "Technische Unie"];

function loc(label: string, scale: number, withMonths: boolean): ProdLocationKPI {
  const gas = GAS.map((name, i) => ({ name, count: Math.round((9000 * scale) / (i + 1.3)) }));
  const total = gas.reduce((a, g) => a + g.count, 0);
  const orders = Math.round(total / 7.4);
  return {
    label,
    totalCylinders: total,
    cylinderOrders: orders,
    avgCylindersPerOrder: Math.round((total / orders) * 10) / 10,
    totalDryIceKg: Math.round(12000 * scale),
    dryIceOrders: Math.round(140 * scale),
    topCustomers: CUST.map((name, i) => ({ name, cylinders: Math.round((total * 0.35) / (i + 1.2)), dryIceKg: i < 3 ? Math.round(2000 * scale / (i + 1)) : 0 })),
    gasTypeDistribution: gas,
    sizeDistribution: [
      { size: "small", count: Math.round(total * 0.42) },
      { size: "medium", count: Math.round(total * 0.33) },
      { size: "large", count: Math.round(total * 0.2) },
      { size: "bundle", count: Math.round(total * 0.05) },
    ],
    monthlyBreakdown: withMonths
      ? Array.from({ length: 12 }, (_, i) => ({ month: i + 1, label: "", cylinders: i === 11 ? Math.round(total / 30) : Math.round((total / 11.3) * (0.85 + ((i * 37) % 30) / 100)), orders: 0 }))
      : undefined,
  };
}

const out = process.env.PDF_OUT;
const dump = () => {
  if (!out) return;
  mkdirSync(out, { recursive: true });
  saved.forEach((s) => writeFileSync(`${out}/${s.name}`, Buffer.from(s.buf)));
};

describe("productierapportages PDF", () => {
  it("maandrapportage", async () => {
    await generateMonthlyReportPDF({
      selectedMonth: "2026-11",
      trendMode: "prev_year",
      fromDate: "2026-11-01",
      toDate: "2026-11-30",
      prevFromDate: "2025-11-01",
      prevToDate: "2025-11-30",
      toggles: { cylinders: true, efficiency: true, avgPerOrder: true, gasTypes: true, sizeDistribution: true, dryIce: true, topCustomers: true },
      emmen: loc("SOL Emmen", 0.12, false),
      tilburg: loc("SOL Tilburg", 0.24, false),
      total: loc("Totaal", 0.36, false),
      prevEmmen: loc("SOL Emmen", 0.1, false),
      prevTilburg: loc("SOL Tilburg", 0.25, false),
      prevTotal: null,
      generatedAt: new Date(2026, 11, 10, 17, 30),
    });
    expect(saved.at(-1)!.name).toBe("SOL_Maandrapportage_2026-11.pdf");
    dump();
  });

  it("jaarrapportage", async () => {
    await generateYearlyReportPDF({
      year: 2026,
      ytdMode: true,
      fromDate: "2026-01-01",
      toDate: "2026-12-10",
      prevFromDate: "2025-01-01",
      prevToDate: "2025-12-10",
      toggles: { cylinders: true, monthly: true, avgPerOrder: true, gasTypes: true, sizeDistribution: true, dryIce: true, topCustomers: true, multiYearTrend: true, targets: true },
      targets: { emmen: 100000, tilburg: 210000 },
      multiYear: [
        { year: 2022, emmen: 81000, tilburg: 190000, total: 271000 },
        { year: 2023, emmen: 84000, tilburg: 199000, total: 283000 },
        { year: 2024, emmen: 85500, tilburg: 205000, total: 290500 },
        { year: 2025, emmen: 92000, tilburg: 219000, total: 311000 },
        { year: 2026, emmen: 102572, tilburg: 200578, total: 303150 },
      ],
      emmen: loc("SOL Emmen", 1.3, true),
      tilburg: loc("SOL Tilburg", 2.6, true),
      total: loc("Totaal", 3.9, true),
      prevEmmen: loc("SOL Emmen", 1.1, true),
      prevTilburg: loc("SOL Tilburg", 2.65, true),
      prevTotal: null,
      generatedAt: new Date(2026, 11, 10, 17, 30),
    });
    expect(saved.at(-1)!.name).toBe("SOL_Jaarrapportage_2026_YTD.pdf");
    dump();
  });

  it("algemene tabelexport", async () => {
    await exportToPDF({
      title: "Productie per klant",
      subtitle: "Cilinders per klant en gastype",
      location: "SOL Emmen",
      dateRange: { from: new Date(2026, 10, 1), to: new Date(2026, 10, 30) },
      columns: [
        { header: "Klant", key: "k" }, { header: "Gastype", key: "g" }, { header: "Cilinders", key: "c" }, { header: "Trend", key: "t" },
      ],
      rows: CUST.map((k, i) => ({ k, g: GAS[i], c: 1200 - i * 77, t: i % 3 ? `+${i}.2%` : `-${i}.4%` })),
    }, "SOL_tabel_voorbeeld.pdf");
    expect(saved.at(-1)!.name).toBe("SOL_tabel_voorbeeld.pdf");
    dump();
  });
});
