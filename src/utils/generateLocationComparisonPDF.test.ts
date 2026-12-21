import { describe, expect, it, vi } from "vitest";
import { writeFileSync, mkdirSync } from "node:fs";

vi.mock("@/assets/site_logo.png", () => ({ default: "" }));

const saved: { name?: string; buf?: ArrayBuffer } = {};
vi.mock("jspdf", async () => {
  const actual: any = await vi.importActual("jspdf");
  const Base = actual.default ?? actual.jsPDF;
  class TestPDF extends Base {
    constructor(...args: any[]) {
      super(...args);
      (this as any).save = (name: string) => {
        saved.name = name;
        saved.buf = (this as any).output("arraybuffer");
        return this;
      };
    }
  }
  return { ...actual, default: TestPDF, jsPDF: TestPDF };
});

import { generateLocationComparisonPDF } from "./generateLocationComparisonPDF";

const M = ["Jan", "Feb", "Mrt", "Apr", "Mei", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dec"];
const emmen = [8577, 8959, 9880, 8649, 8102, 9703, 9402, 8108, 8141, 8857, 10271, 3925];
const tilburg = [17800, 18900, 19000, 17600, 16800, 19700, 19600, 16500, 18100, 18500, 17100, 4978];
const emmenP = [8089, 6654, 8051, 8646, 8351, 8479, 8343, 4216, 6995, 7534, 7809, 3489];
const tilburgP = [18000, 17500, 18500, 18100, 17300, 16200, 20300, 16900, 18800, 21000, 18900, 5207];

describe("generateLocationComparisonPDF", () => {
  it("bouwt een zakelijke meerpagina-rapportage op", async () => {
    const gasTypes = Array.from({ length: 40 }, (_, i) => ({
      gas_type_name: i === 0 ? "Zuurstof Medicinaal Gasv. SOL" : `Gastype ${i + 1}`,
      emmen: Math.round(20000 / (i + 1)),
      tilburg: Math.round(40000 / (i + 1)),
      total: Math.round(20000 / (i + 1)) + Math.round(40000 / (i + 1)),
      total_prev: Math.round(58000 / (i + 1.1)),
    }));
    await generateLocationComparisonPDF({
      year: 2026,
      ytdMode: true,
      showComparison: true,
      months: M.map((n, i) => ({ month: i + 1, monthName: n, emmen: emmen[i], tilburg: tilburg[i] })),
      prevMonths: M.map((n, i) => ({ month: i + 1, monthName: n, emmen: emmenP[i], tilburg: tilburgP[i] })),
      gasTypes,
      emmenTotal: emmen.reduce((a, b) => a + b, 0),
      tilburgTotal: tilburg.reduce((a, b) => a + b, 0),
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
      generatedAt: new Date(2026, 11, 10),
    });
    expect(saved.name).toBe("SOL_Locatievergelijking_2026_YTD_vs_2025.pdf");
    expect(saved.buf!.byteLength).toBeGreaterThan(5000);
    if (process.env.PDF_OUT) {
      mkdirSync(process.env.PDF_OUT, { recursive: true });
      writeFileSync(`${process.env.PDF_OUT}/sample.pdf`, Buffer.from(saved.buf!));
    }
  });
});
