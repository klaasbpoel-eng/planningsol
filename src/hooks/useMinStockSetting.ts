import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getBatchedAppSetting, setCachedAppSettingValue } from "@/lib/appSettingsBatch";
import {
  DEFAULT_MIN_STOCK_CONFIG,
  MIN_STOCK_LOCAL_KEY,
  MIN_STOCK_SETTING_KEY,
  parseMinStockConfig,
  parseMinStockMap,
  serializeMinStockConfig,
  type MinStockConfig,
  type MinStockMap,
} from "@/lib/fillPlanMinStock";

export function readLocalMinStockConfig(): MinStockConfig {
  try {
    if (typeof window === "undefined") {
      return { ...DEFAULT_MIN_STOCK_CONFIG, overrides: {} };
    }
    return parseMinStockConfig(window.localStorage.getItem(MIN_STOCK_LOCAL_KEY));
  } catch {
    return { ...DEFAULT_MIN_STOCK_CONFIG, overrides: {} };
  }
}

export function readLocalMinStockMap(): MinStockMap {
  try {
    if (typeof window === "undefined") return {};
    return parseMinStockMap(window.localStorage.getItem(MIN_STOCK_LOCAL_KEY));
  } catch {
    return {};
  }
}

function writeLocalMinStockSerialized(serialized: string) {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(MIN_STOCK_LOCAL_KEY, serialized);
    }
  } catch {
    // negeer opslagfout
  }
}

export function useMinStockSetting() {
  const queryClient = useContext(QueryClientContext);
  const [minStockConfig, setMinStockConfig] = useState<MinStockConfig>(() => {
    const cached = queryClient?.getQueryData<MinStockConfig>([
      "app_settings",
      MIN_STOCK_SETTING_KEY,
    ]);
    return cached ?? readLocalMinStockConfig();
  });
  const [isLoaded, setIsLoaded] = useState<boolean>(() => !queryClient);
  const [isSaving, setIsSaving] = useState(false);
  const autoSyncAttemptedRef = useRef(false);

  useEffect(() => {
    if (!queryClient) {
      setIsLoaded(true);
      return;
    }
    let active = true;
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", MIN_STOCK_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<MinStockConfig> => {
          try {
            const val = await getBatchedAppSetting(MIN_STOCK_SETTING_KEY);
            if (val) {
              return parseMinStockConfig(val);
            }
          } catch {
            // val terug op lokale instelling
          }
          return readLocalMinStockConfig();
        },
      })
      .then((loaded) => {
        if (active) {
          setMinStockConfig(loaded);
          setIsLoaded(true);
        }
      })
      .catch(() => {
        if (active) setIsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const saveMinStockConfig = useCallback(
    async (
      nextConfig: MinStockConfig,
      resolvedValues?: MinStockMap,
    ): Promise<{ savedRemotely: boolean; minStockConfig: MinStockConfig }> => {
      const withSynced: MinStockConfig = {
        ...nextConfig,
        autoSynced: true,
      };
      const serialized = serializeMinStockConfig(withSynced, resolvedValues);
      const normalized = parseMinStockConfig(serialized);

      setIsSaving(true);
      setMinStockConfig(normalized);
      writeLocalMinStockSerialized(serialized);
      setCachedAppSettingValue(MIN_STOCK_SETTING_KEY, serialized);
      queryClient?.setQueryData(
        ["app_settings", MIN_STOCK_SETTING_KEY],
        normalized,
      );

      try {
        const table = supabase.from("app_settings") as unknown as {
          upsert?: (
            values: Record<string, unknown>,
            opts?: Record<string, unknown>,
          ) => Promise<{ error: unknown }>;
        };
        if (typeof table?.upsert !== "function") {
          return { savedRemotely: false, minStockConfig: normalized };
        }
        const { error } = await table.upsert(
          {
            key: MIN_STOCK_SETTING_KEY,
            value: serialized,
            description:
              "Optimale minimumvoorraad (bestelpunt) op basis van Afname + eventuele handmatige aanpassingen per product, vestiging en inhoud.",
          },
          { onConflict: "key" },
        );
        if (error) {
          return { savedRemotely: false, minStockConfig: normalized };
        }
        return { savedRemotely: true, minStockConfig: normalized };
      } catch {
        return { savedRemotely: false, minStockConfig: normalized };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient],
  );

  const syncAutoOptimalIfNeeded = useCallback(
    async (resolvedValues: MinStockMap) => {
      if (
        !isLoaded ||
        minStockConfig.autoSynced ||
        autoSyncAttemptedRef.current ||
        Object.keys(resolvedValues).length === 0
      ) {
        return;
      }
      autoSyncAttemptedRef.current = true;
      await saveMinStockConfig(
        {
          ...minStockConfig,
          autoSynced: true,
        },
        resolvedValues,
      );
    },
    [isLoaded, minStockConfig, saveMinStockConfig],
  );

  // Plat mapje van positieve overrides voor directe backwards-compatibiliteit
  const minStockMap: MinStockMap = {};
  for (const [k, v] of Object.entries(minStockConfig.overrides)) {
    if (v > 0) minStockMap[k] = v;
  }

  return {
    minStockConfig,
    minStockMap,
    isLoaded,
    isSaving,
    saveMinStockConfig,
    syncAutoOptimalIfNeeded,
  };
}
