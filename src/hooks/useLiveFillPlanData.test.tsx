import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
const state = vi.hoisted(() => ({ latestIntake: null as string | null, latestStock: null as string | null, fetching: false, reload: vi.fn(), predictor: vi.fn(), intake: vi.fn(), stock: vi.fn() }));
vi.mock("./useGasFlowPredictor", () => ({
  useGasFlowPredictor: (enabled: boolean) => { state.predictor(enabled); return { data: { intake: { lastReceivedAt: "2026-12-08T08:00:00Z" }, stock: { signature: "old" } }, isFetching: state.fetching }; },
  useLatestIntakeMoment: (enabled: boolean) => { state.intake(enabled); return { data: state.latestIntake }; },
  useLatestStockSignature: (enabled: boolean) => { state.stock(enabled); return { data: state.latestStock }; },
  useFillDataReload: () => state.reload,
}));
import { useLiveFillPlanData } from "./useLiveFillPlanData";
beforeEach(() => { state.latestIntake = null; state.latestStock = null; state.fetching = false; vi.clearAllMocks(); });
afterEach(cleanup);
describe("Gedeelde bewaking van vuladvies", () => {
  it("ververst alleen voorraad bij een voorraadwijziging, eenmaal per vingerafdruk", () => {
    state.latestStock = "new";
    const hook = renderHook(() => useLiveFillPlanData());
    expect(state.reload).toHaveBeenCalledExactlyOnceWith("stock");
    hook.rerender();
    expect(state.reload).toHaveBeenCalledTimes(1);
  });
  it("ververst alleen afname bij nieuwe afname", () => {
    state.latestIntake = "2026-12-12T08:00:00Z";
    renderHook(() => useLiveFillPlanData());
    expect(state.reload).toHaveBeenCalledExactlyOnceWith("intake");
  });
  it("start geen aanvragen of herlaadacties zonder kijkrecht", () => {
    state.latestStock = "new";
    renderHook(() => useLiveFillPlanData(false));
    expect(state.predictor).toHaveBeenCalledWith(false);
    expect(state.intake).toHaveBeenCalledWith(false);
    expect(state.stock).toHaveBeenCalledWith(false);
    expect(state.reload).not.toHaveBeenCalled();
  });
  it("wacht tot het lopende laden klaar is", () => {
    state.latestStock = "new";
    state.fetching = true;
    const hook = renderHook(() => useLiveFillPlanData());
    expect(state.reload).not.toHaveBeenCalled();
    state.fetching = false;
    hook.rerender();
    expect(state.reload).toHaveBeenCalledExactlyOnceWith("stock");
  });
});