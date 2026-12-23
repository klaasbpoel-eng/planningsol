import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  dryIce: vi.fn(),
  gasTypes: vi.fn(),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: mocks.rpc,
    from: mocks.from,
  },
}));

vi.mock("@/lib/api", () => ({
  api: {
    reports: {
      getDryIceEfficiency: mocks.dryIce,
    },
    gasTypes: {
      getAllIncludingInactive: mocks.gasTypes,
    },
  },
}));

import {
  clearProductieReportCache,
  fetchCachedDryIceEfficiency,
  fetchCachedGasTypes,
  fetchCachedProductieDailyAgg,
  fetchCachedProductiePeriodAgg,
  isTransientDbError,
  setProductieReportCacheTtlEnabledForTests,
} from "./productieReportCache";

describe("productieReportCache", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearProductieReportCache();
    setProductieReportCacheTtlEnabledForTests(true);
  });

  afterEach(() => {
    clearProductieReportCache();
    setProductieReportCacheTtlEnabledForTests(false);
  });

  it("bundelt gelijktijdige identieke RPC-aanvragen tot precies 1 databasecall (in-flight deduplicatie)", async () => {
    let resolveRpc!: (val: unknown) => void;
    mocks.rpc.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRpc = resolve;
        }),
    );

    const p1 = fetchCachedProductiePeriodAgg("2026-01-01", "2026-12-22");
    const p2 = fetchCachedProductiePeriodAgg("2026-01-01", "2026-12-22");
    const p3 = fetchCachedProductiePeriodAgg("2026-01-01", "2026-12-22");

    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    const sample = [{ Datum: "2026-01-01", Locatie: "SOL Tilburg", Product: "Argon 4.8", Aantal: 48 }];
    resolveRpc({ data: sample, error: null });

    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1).toEqual(sample);
    expect(r2).toEqual(sample);
    expect(r3).toEqual(sample);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("hergebruikt gecachete resultaten bij filterwissels en ververst zodra refreshKey verhoogd wordt", async () => {
    mocks.rpc
      .mockResolvedValueOnce({ data: [{ Aantal: 100 }], error: null })
      .mockResolvedValueOnce({ data: [{ Aantal: 150 }], error: null });

    const first = await fetchCachedProductieDailyAgg("2026-01-01", "2026-12-22", { refreshKey: 0 });
    const second = await fetchCachedProductieDailyAgg("2026-01-01", "2026-12-22", { refreshKey: 0 });
    expect(first).toEqual([{ Aantal: 100 }]);
    expect(second).toEqual([{ Aantal: 100 }]);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);

    const refreshed = await fetchCachedProductieDailyAgg("2026-01-01", "2026-12-22", { refreshKey: 1 });
    expect(refreshed).toEqual([{ Aantal: 150 }]);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("probeert tijdelijke database-timeouts (57014 / statement timeout) automatisch opnieuw, maar faalt direct op permanente fouten", async () => {
    mocks.rpc
      .mockResolvedValueOnce({
        data: null,
        error: { code: "57014", message: "canceling statement due to statement timeout" },
      })
      .mockResolvedValueOnce({
        data: [{ Datum: "2026-01-01", Aantal: 32 }],
        error: null,
      });

    const recovered = await fetchCachedProductiePeriodAgg("2026-01-01", "2026-01-31", {
      retryDelayMs: 5,
    });
    expect(recovered).toEqual([{ Datum: "2026-01-01", Aantal: 32 }]);
    expect(mocks.rpc).toHaveBeenCalledTimes(2);

    // Permanente fout: niet herhalen
    mocks.dryIce.mockRejectedValueOnce(new Error("Geen gegevens beschikbaar"));
    await expect(
      fetchCachedDryIceEfficiency("2026-01-01", "2026-01-31", "sol_emmen", { retryDelayMs: 5 }),
    ).rejects.toThrow("Geen gegevens beschikbaar");
    expect(mocks.dryIce).toHaveBeenCalledTimes(1);
  });

  it("cachet ook gassoorten zodat meerdere widgets niet dezelfde metadata-tabel blijven opvragen", async () => {
    mocks.gasTypes.mockResolvedValue([{ id: "1", name: "Zuurstof" }]);
    const a = await fetchCachedGasTypes();
    const b = await fetchCachedGasTypes();
    expect(a).toEqual([{ id: "1", name: "Zuurstof" }]);
    expect(b).toEqual([{ id: "1", name: "Zuurstof" }]);
    expect(mocks.gasTypes).toHaveBeenCalledTimes(1);
  });

  it("herkent tijdelijke netwerk- en Postgres-timeoutfouten betrouwbaar", () => {
    expect(isTransientDbError({ code: "57014", message: "canceling statement due to statement timeout" })).toBe(true);
    expect(isTransientDbError(new Error("TypeError: Failed to fetch"))).toBe(true);
    expect(isTransientDbError(new Error("Geen gegevens beschikbaar"))).toBe(false);
    expect(isTransientDbError(new Error("Unauthorized"))).toBe(false);
  });
});
