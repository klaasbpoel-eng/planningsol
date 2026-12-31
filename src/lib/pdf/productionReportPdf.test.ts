import { describe, expect, it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";

vi.mock("@/assets/site_logo.png", () => ({ default: "" }));
vi.mock("@/assets/sol_group_white.png", () => ({ default: "" }));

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

import {
  computeDailyLocationStats,
  computeMonthlyRunRateForecast,
  computeQuarterlySeries,
  generateMonthlyReportPDF,
  generateOverviewReportPDF,
  generateYearlyReportPDF,
  type ProdLocationKPI,
} from "./productionReportPdf";
import { exportToPDF } from "@/lib/export-utils";
import { protectTypography, safe, SolReport } from "./solPdfTheme";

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
      { size: "2L", count: Math.round(total * 0.269) },
      { size: "800L", count: Math.round(total * 0.244) },
      { size: "50L", count: Math.round(total * 0.159) },
      { size: "10L", count: Math.round(total * 0.125) },
      { size: "5L", count: Math.round(total * 0.078) },
      { size: "20L", count: Math.round(total * 0.041) },
      { size: "30L", count: Math.round(total * 0.026) },
      { size: "40L", count: Math.round(total * 0.016) },
      { size: "600L", count: Math.round(total * 0.013) },
      { size: "4L", count: Math.round(total * 0.010) },
      { size: "3L", count: Math.round(total * 0.007) },
      { size: "480L", count: Math.round(total * 0.005) },
      { size: "240L", count: Math.round(total * 0.004) },
      { size: "13L", count: Math.round(total * 0.003) },
      { size: "1L", count: Math.max(1, Math.round(total * 0.001)) },
      { size: "68L", count: Math.max(1, Math.round(total * 0.0005)) },
      { size: "27L", count: Math.max(1, Math.round(total * 0.0004)) },
      { size: "0L", count: Math.max(1, Math.round(total * 0.0003)) },
      { size: "6L", count: 12 },
      { size: "60L", count: 10 },
      { size: "16L", count: 8 },
      { size: "15L", count: 6 },
      { size: "14L", count: 5 },
      { size: "8L", count: 2 },
      { size: "7L", count: 1 },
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
      pressureFilter: "all",
      pressureSplit: {
        p200: 18500,
        p300: 1620,
        prevP200: 17900,
        prevP300: 1180,
        top300Products: [
          { name: "Zuurstof Medicinaal Gasv. SOL 300bar", count: 1150, prevCount: 840 },
          { name: "Argon 5.0", count: 320, prevCount: 240 },
        ],
      },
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
      pressureFilter: "all",
      pressureSplit: {
        p200: 290597,
        p300: 21984,
        prevP200: 290422,
        prevP300: 15184,
        top300Products: [
          { name: "Zuurstof Medicinaal Gasv. SOL 300bar", count: 16200, prevCount: 11200 },
          { name: "Argon 5.0", count: 3100, prevCount: 2100 },
        ],
      },
      generatedAt: new Date(2026, 11, 10, 17, 30),
    });
    expect(saved.at(-1)!.name).toBe("SOL_Jaarrapportage_2026_YTD.pdf");
    dump();
  });

  it("directierapportage overzicht", async () => {
    await generateOverviewReportPDF({
      location: "all",
      locationLabel: "Alle locaties",
      fromDate: "2026-01-01",
      toDate: "2026-12-17",
      prevFromDate: "2025-01-01",
      prevToDate: "2025-12-17",
      comparisonLabel: "dezelfde periode vorig jaar",
      isYtd: true,
      hideDigital: false,
      hideExternal: true,
      cylinders: 300256,
      prevCylinders: 285143,
      cylinderOrders: 16703,
      prevCylinderOrders: 15980,
      emmenCylinders: 104776,
      tilburgCylinders: 195480,
      prevEmmenCylinders: 98500,
      prevTilburgCylinders: 186643,
      dryIceKg: 75364,
      prevDryIceKg: 0,
      dryIceOrders: 317,
      dryIceCompleted: 45,
      dryIcePlanned: 272,
      activeCustomers: 95,
      avgPerWorkday: 1236,
      prevAvgPerWorkday: 1185,
      workdaysCount: 243,
      monthlySeries: Array.from({ length: 12 }, (_, i) => ({
        month: i + 1,
        label: ["Jan", "Feb", "Mrt", "Apr", "Mei", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"][i],
        emmen: i === 11 ? 5600 : 8600 + ((i * 317) % 1400),
        tilburg: i === 11 ? 9800 : 16200 + ((i * 541) % 2100),
        total: i === 11 ? 15400 : 24800 + ((i * 858) % 3200),
        prevTotal: i === 11 ? 14200 : 23500 + ((i * 719) % 2900),
      })),
      dailyLocationSeries: [
        { date: "2026-12-14", emmen: 520, tilburg: 980, emmenOrders: 28, tilburgOrders: 44 },
        { date: "2026-12-15", emmen: 480, tilburg: 910, emmenOrders: 25, tilburgOrders: 41 },
        { date: "2026-12-16", emmen: 610, tilburg: 1120, emmenOrders: 31, tilburgOrders: 52 },
        { date: "2026-12-17", emmen: 430, tilburg: 840, emmenOrders: 21, tilburgOrders: 39 },
        { date: "2026-12-18", emmen: 390, tilburg: 760, emmenOrders: 19, tilburgOrders: 35 },
      ],
      gasTypes: GAS.map((name, i) => ({
        name,
        emmenCount: Math.round(35000 / (i + 1.4)),
        tilburgCount: Math.round(65000 / (i + 1.4)),
        count: Math.round(100000 / (i + 1.4)),
        prevCount: Math.round(95000 / (i + 1.4)),
      })),
      sizes: [
        { size: "50L", count: 142000 },
        { size: "10L", count: 78000 },
        { size: "2L", count: 46000 },
        { size: "800L", count: 18500 },
        { size: "20L", count: 15756 },
      ],
      topCustomers: CUST.map((name, i) => ({
        name,
        cylinders: Math.round(45000 / (i + 1.3)),
      })),
      digitalCount: 12000,
      physicalCount: 288256,
      pressureFilter: "all",
      pressureSplit: {
        p200: 278272,
        p300: 21984,
        prevP200: 269959,
        prevP300: 15184,
        top300Products: [
          { name: "Zuurstof Medicinaal Gasv. SOL 300bar", count: 16200, prevCount: 11200 },
          { name: "Argon 5.0", count: 3100, prevCount: 2100 },
          { name: "Weldmix 15", count: 1850, prevCount: 1200 },
        ],
      },
      generatedAt: new Date(2026, 11, 17, 17, 5),
    });
    expect(saved.at(-1)!.name).toBe("SOL_Directierapportage_Productie_2026-01-01_tm_2026-12-17.pdf");
    expect(Buffer.from(saved.at(-1)!.buf).toString("latin1", 0, 8)).toContain("%PDF-");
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

  it("berekent dagdrukte per vestiging en kwartaalcijfers correct", () => {
    const stats = computeDailyLocationStats([
      { date: "2026-12-14", emmen: 400, tilburg: 800, emmenOrders: 20, tilburgOrders: 30 }, // ma
      { date: "2026-12-16", emmen: 600, tilburg: 1100, emmenOrders: 30, tilburgOrders: 45 }, // wo (piek)
      { date: "2026-12-18", emmen: 300, tilburg: 700, emmenOrders: 15, tilburgOrders: 25 }, // vr
    ]);

    expect(stats.emmen.activeDays).toBe(3);
    expect(stats.emmen.avgPerActiveDay).toBe(433);
    expect(stats.tilburg.peakDate).toBe("2026-12-16");
    expect(stats.tilburg.peakCount).toBe(1100);
    expect(stats.busiestWeekday?.fullLabel).toBe("Woensdag");
    expect(stats.topPeakDays[0]).toMatchObject({ date: "2026-12-16", total: 1700, totalOrders: 75 });

    const quarters = computeQuarterlySeries([
      { month: 1, emmen: 100, tilburg: 200, total: 300, prevTotal: 250 },
      { month: 2, emmen: 150, tilburg: 250, total: 400, prevTotal: 350 },
      { month: 4, emmen: 200, tilburg: 300, total: 500, prevTotal: 450 },
    ]);
    expect(quarters).toHaveLength(2);
    expect(quarters[0]).toMatchObject({ label: "Q1", total: 700, prevTotal: 600 });
    expect(quarters[1]).toMatchObject({ label: "Q2", total: 500, prevTotal: 450 });
  });

  it("berekent maandprognose op werkdagtempo alleen voor een lopende maand", async () => {
    // Donderdag 10 dec 2026: 8 verstreken werkdagen (1,2,3,4,7,8,9,10 dec) van 23 werkdagen in dec 2026
    const runningForecast = computeMonthlyRunRateForecast({
      selectedMonth: "2026-12",
      totalCylinders: 8000,
      prevTotalCylinders: 20000,
      generatedAt: new Date(2026, 11, 10, 14, 0),
    });
    expect(runningForecast).toEqual({
      elapsedWorkdays: 8,
      totalWorkdays: 23,
      avgPerWorkday: 1000,
      projectedTotal: 23000,
      vsPrevPct: 15,
    });

    // Afgesloten maand -> geen run-rate nodig
    expect(
      computeMonthlyRunRateForecast({
        selectedMonth: "2026-11",
        totalCylinders: 18000,
        generatedAt: new Date(2026, 11, 10, 14, 0),
      }),
    ).toBeNull();

    // Lopende maand PDF genereert foutloos met run-rate bullet
    await generateMonthlyReportPDF({
      selectedMonth: "2026-12",
      trendMode: "prev_year",
      fromDate: "2026-12-01",
      toDate: "2026-12-31",
      prevFromDate: "2025-12-01",
      prevToDate: "2025-12-31",
      toggles: { cylinders: true, efficiency: true, avgPerOrder: true, gasTypes: true, sizeDistribution: true, dryIce: true, topCustomers: true },
      emmen: loc("SOL Emmen", 0.08, false),
      tilburg: loc("SOL Tilburg", 0.16, false),
      total: loc("Totaal", 0.24, false),
      prevEmmen: loc("SOL Emmen", 0.11, false),
      prevTilburg: loc("SOL Tilburg", 0.22, false),
      prevTotal: null,
      generatedAt: new Date(2026, 11, 10, 14, 0),
    });
    expect(saved.at(-1)!.name).toBe("SOL_Maandrapportage_2026-12.pdf");
  });

  it("houdt getallen met eenheden samen, bewaart spaties na vette koppen en behoudt middelpunten", async () => {
    expect(safe("Top 3: 22,6% · Top 10: 38,2%")).toBe("Top 3: 22,6% · Top 10: 38,2%");
    const protectedStr = protectTypography("Verschil -185.162 cil. bij SOL Emmen t.o.v. 2025 op 300 bar");
    expect(protectedStr).toContain("-185.162\u00A0cil.");
    expect(protectedStr).toContain("SOL\u00A0Emmen");
    expect(protectedStr).toContain("t.o.v.\u00A02025");
    expect(protectedStr).toContain("300\u00A0bar");

    const r = await new SolReport({
      orientation: "portrait",
      runningTitle: "Typografietest",
      logoOverride: null,
      whiteLogoOverride: null,
    }).init();

    const lines = r.wrapRichRuns(
      [
        { text: "Doelstelling 2026: ", style: "bold" },
        { text: "34,5% van jaardoel (310.000) gerealiseerd; t.o.v. tijdspro-rata onder schema (-185.162 cil.).", style: "normal" },
      ],
      95,
      7.6,
    );
    expect(lines.length).toBeGreaterThanOrEqual(2);
    // Spatie tussen vetgedrukt label en eerste normale woord moet behouden blijven
    const firstNormalIdx = lines[0].findIndex((w) => w.style === "normal");
    if (firstNormalIdx > 0) {
      expect(lines[0][firstNormalIdx].spaceBefore).toBe(true);
    }
    // Slotregel mag nooit bestaan uit een losse eenheid "cil.)."
    const lastLineText = lines[lines.length - 1].map((w) => w.text).join(" ");
    expect(lastLineText).not.toBe("cil.).");
    expect(lastLineText).toContain("-185.162 cil.");
  });
});
