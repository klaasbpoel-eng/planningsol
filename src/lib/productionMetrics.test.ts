import { describe, expect, it } from "vitest";
import {
  calculatePercentageChange,
  calculatePercentageTrend,
  getComparisonRange,
  isYearToDateRange,
  mapProductionLocation,
  matchesPressureFilter,
  resolveRowPressure,
} from "./productionMetrics";

describe("productionMetrics", () => {
  it("berekent groei ten opzichte van dezelfde vorige periode", () => {
    expect(calculatePercentageChange(80160, 76629)).toBeCloseTo(4.6079, 4);
  });

  it("berekent daling en volledige uitval zonder de verandering te begrenzen", () => {
    expect(calculatePercentageChange(24429, 34735)).toBeCloseTo(-29.6704, 4);
    expect(calculatePercentageChange(0, 100)).toBe(-100);
    expect(calculatePercentageChange(800, 100)).toBe(700);
  });

  it("onderscheidt ongewijzigde aantallen van een ontbrekende vergelijkingsbasis", () => {
    expect(calculatePercentageChange(100, 100)).toBe(0);
    expect(calculatePercentageChange(25, 0)).toBeNull();
    expect(calculatePercentageChange(0, 0)).toBeNull();
  });

  it("classificeert alleen bekende locaties en maakt onbekende waarden expliciet", () => {
    expect(mapProductionLocation("SOL Nederland-Depot Emmen")).toBe("sol_emmen");
    expect(mapProductionLocation("SOL Nederland-Tilburg")).toBe("sol_tilburg");
    expect(mapProductionLocation("Andere locatie")).toBe("unknown");
    expect(mapProductionLocation(null)).toBe("unknown");
  });

  it("herkent YTD tot en met vandaag", () => {
    const today = new Date(2026, 9, 7);
    expect(isYearToDateRange(new Date(2026, 0, 1), new Date(2026, 9, 7), today)).toBe(true);
    expect(isYearToDateRange(new Date(2026, 0, 1), new Date(2026, 9, 8), today)).toBe(false);
  });

  it("vergelijkt YTD met exact hetzelfde kalenderdeel vorig jaar", () => {
    const range = getComparisonRange(new Date(2026, 0, 1), new Date(2026, 9, 7), new Date(2026, 9, 7));
    expect(range.from).toEqual(new Date(2025, 0, 1));
    expect(range.to).toEqual(new Date(2025, 9, 7));
    expect(range.label).toBe("dezelfde periode vorig jaar");
  });

  it("vergelijkt overige bereiken met de direct voorafgaande periode van gelijke lengte", () => {
    const range = getComparisonRange(new Date(2026, 5, 8), new Date(2026, 5, 14), new Date(2026, 9, 7));
    expect(range.from).toEqual(new Date(2026, 5, 1));
    expect(range.to).toEqual(new Date(2026, 5, 7));
    expect(range.label).toBe("vorige periode");
  });

  it("toont geen misleidende procentuele groei zonder vergelijkingsbasis", () => {
    expect(calculatePercentageTrend(25, 0)).toBeNull();
    expect(calculatePercentageTrend(150, 100)).toBe(50);
  });

  it("bepaalt en filtert vuldruk (200 vs 300 bar) uit kolom Druk of productnaam", () => {
    expect(resolveRowPressure({ Product: "Argon 5.0", Druk: 300 })).toBe(300);
    expect(resolveRowPressure({ Product: "Argon 5.0", Druk: 200 })).toBe(200);
    expect(resolveRowPressure({ Product: "Zuurstof Medicinaal Gasv. SOL 300bar", Druk: null })).toBe(300);
    expect(resolveRowPressure({ Product: "Weldmix 15", Druk: null })).toBe(200);
    expect(resolveRowPressure({ Product: "Zuurstof Medicinaal Vloeib. SOL", Druk: null })).toBeNull();
    expect(resolveRowPressure({ Product: "Stikstof Vloeibaar", Druk: null })).toBeNull();
    expect(resolveRowPressure({ Product: "Droogijs pellets voeding", Druk: null })).toBeNull();

    expect(matchesPressureFilter({ Product: "Argon 5.0", Druk: 300 }, "all")).toBe(true);
    expect(matchesPressureFilter({ Product: "Argon 5.0", Druk: 300 }, "300")).toBe(true);
    expect(matchesPressureFilter({ Product: "Argon 5.0", Druk: 300 }, "200")).toBe(false);
    expect(matchesPressureFilter({ Product: "Weldmix 15", Druk: 200 }, "200")).toBe(true);
    expect(matchesPressureFilter({ product: "Argon 5.0", druk: 300 }, "300")).toBe(true);
    expect(matchesPressureFilter({ product: "Weldmix 15", druk: 200 }, "300")).toBe(false);
    expect(matchesPressureFilter({ Product: "Zuurstof Medicinaal Vloeib. SOL", Druk: null }, "all")).toBe(true);
    expect(matchesPressureFilter({ Product: "Zuurstof Medicinaal Vloeib. SOL", Druk: null }, "200")).toBe(false);
    expect(matchesPressureFilter({ Product: "Zuurstof Medicinaal Vloeib. SOL", Druk: null }, "300")).toBe(false);
  });
});