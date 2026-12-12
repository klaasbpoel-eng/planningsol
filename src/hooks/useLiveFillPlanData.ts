import { useEffect, useRef } from "react";
import { useFillDataReload, useGasFlowPredictor, useLatestIntakeMoment, useLatestStockSignature } from "./useGasFlowPredictor";
import { hasNewIntake, hasStockChanged } from "@/lib/fillPlanFreshness";

/** Eén bron en dezelfde lichte wijzigingscontrole voor Vandaag en Vulplanning. */
export function useLiveFillPlanData(enabled = true) {
  const query = useGasFlowPredictor(enabled);
  const reload = useFillDataReload();
  const latestIntake = useLatestIntakeMoment(enabled);
  const latestStock = useLatestStockSignature(enabled);
  const requestedIntake = useRef<string | null>(null);
  const requestedStock = useRef<string | null>(null);
  const loadedIntake = query.data?.intake?.lastReceivedAt;
  const loadedStock = query.data?.stock?.signature;
  useEffect(() => {
    const latest = latestIntake.data;
    if (enabled && query.data && !query.isFetching && hasNewIntake(latest, loadedIntake) && requestedIntake.current !== latest) {
      requestedIntake.current = latest;
      reload("intake");
    }
  }, [enabled, latestIntake.data, loadedIntake, query.data, query.isFetching, reload]);
  useEffect(() => {
    const latest = latestStock.data;
    if (enabled && query.data && !query.isFetching && hasStockChanged(latest, loadedStock) && requestedStock.current !== latest) {
      requestedStock.current = latest;
      reload("stock");
    }
  }, [enabled, latestStock.data, loadedStock, query.data, query.isFetching, reload]);
  return { ...query, reload, monitoringError: latestIntake.isError || latestStock.isError };
}