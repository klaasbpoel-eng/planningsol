import { useCallback, useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  MIN_STOCK_LOCAL_KEY,
  MIN_STOCK_SETTING_KEY,
  parseMinStockMap,
  serializeMinStockMap,
  type MinStockMap,
} from "@/lib/fillPlanMinStock";

export function readLocalMinStockMap(): MinStockMap {
  try {
    if (typeof window === "undefined") return {};
    return parseMinStockMap(window.localStorage.getItem(MIN_STOCK_LOCAL_KEY));
  } catch {
    return {};
  }
}

function writeLocalMinStockMap(map: MinStockMap) {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MIN_STOCK_LOCAL_KEY, serializeMinStockMap(map));
    }
  } catch {
    // negeer opslagfout
  }
}

export function useMinStockSetting() {
  const queryClient = useContext(QueryClientContext);
  const [minStockMap, setMinStockMap] = useState<MinStockMap>(() => {
    const cached = queryClient?.getQueryData<MinStockMap>([
      "app_settings",
      MIN_STOCK_SETTING_KEY,
    ]);
    return cached ?? readLocalMinStockMap();
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!queryClient) return;
    let active = true;
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", MIN_STOCK_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<MinStockMap> => {
          try {
            const { data, error } = await supabase
              .from("app_settings")
              .select("value")
              .eq("key", MIN_STOCK_SETTING_KEY)
              .maybeSingle();

            if (!error && data?.value) {
              return parseMinStockMap(data.value);
            }
          } catch {
            // val terug op lokale instelling
          }
          return readLocalMinStockMap();
        },
      })
      .then((loaded) => {
        if (active) setMinStockMap(loaded);
      })
      .catch(() => {
        // behoud huidige lokale instelling
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const saveMinStockMap = useCallback(
    async (
      nextMap: MinStockMap,
    ): Promise<{ savedRemotely: boolean; minStockMap: MinStockMap }> => {
      const normalized = parseMinStockMap(serializeMinStockMap(nextMap));
      const serialized = serializeMinStockMap(normalized);
      setIsSaving(true);
      setMinStockMap(normalized);
      writeLocalMinStockMap(normalized);
      queryClient?.setQueryData(
        ["app_settings", MIN_STOCK_SETTING_KEY],
        normalized,
      );

      try {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: MIN_STOCK_SETTING_KEY,
            value: serialized,
            description:
              "Minimumvoorraad (bestelpunt) per product, vestiging en inhoud in de vulplanning.",
          },
          { onConflict: "key" },
        );
        if (error) {
          return { savedRemotely: false, minStockMap: normalized };
        }
        return { savedRemotely: true, minStockMap: normalized };
      } catch {
        return { savedRemotely: false, minStockMap: normalized };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient],
  );

  return {
    minStockMap,
    isSaving,
    saveMinStockMap,
  };
}
