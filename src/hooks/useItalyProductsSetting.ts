import { useCallback, useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getBatchedAppSetting, setCachedAppSettingValue } from "@/lib/appSettingsBatch";
import {
  DEFAULT_ITALY_PRODUCTS_CONFIG,
  ITALY_PRODUCTS_LOCAL_KEY,
  ITALY_PRODUCTS_SETTING_KEY,
  parseItalyProductsConfig,
  serializeItalyProductsConfig,
  type ItalyProductsConfig,
} from "@/lib/fillPlanItaly";

// Gedeelde listeners zodat álle gemounte rapport-/grafiekcomponenten direct meeschakelen
// zodra de lijst "Extern besteld" wordt opgeslagen (zonder pagina-refresh).
const italyConfigListeners = new Set<(next: ItalyProductsConfig) => void>();

function notifyItalyConfigListeners(next: ItalyProductsConfig) {
  italyConfigListeners.forEach((listener) => listener(next));
}

export function readLocalItalyConfig(): ItalyProductsConfig {
  try {
    if (typeof window === "undefined") return DEFAULT_ITALY_PRODUCTS_CONFIG;
    return parseItalyProductsConfig(window.localStorage.getItem(ITALY_PRODUCTS_LOCAL_KEY));
  } catch {
    return DEFAULT_ITALY_PRODUCTS_CONFIG;
  }
}

export async function fetchItalyProductsConfig(): Promise<ItalyProductsConfig> {
  try {
    const { data, error } = await supabase
      .from("app_settings")
      .select("value")
      .eq("key", ITALY_PRODUCTS_SETTING_KEY)
      .maybeSingle();

    if (!error && data?.value) {
      return parseItalyProductsConfig(data.value);
    }
  } catch {
    // val terug op lokale instelling
  }
  return readLocalItalyConfig();
}

function writeLocalItalyConfig(config: ItalyProductsConfig) {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        ITALY_PRODUCTS_LOCAL_KEY,
        serializeItalyProductsConfig(config),
      );
    }
  } catch {
    // negeer opslagfout
  }
}

export function useItalyProductsSetting() {
  const queryClient = useContext(QueryClientContext);
  const [config, setConfig] = useState<ItalyProductsConfig>(() => {
    const cached = queryClient?.getQueryData<ItalyProductsConfig>([
      "app_settings",
      ITALY_PRODUCTS_SETTING_KEY,
    ]);
    return cached ?? readLocalItalyConfig();
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Blijf live synchroon met updates uit andere componenten/dialogen in hetzelfde tabblad
  useEffect(() => {
    italyConfigListeners.add(setConfig);
    return () => {
      italyConfigListeners.delete(setConfig);
    };
  }, []);

  useEffect(() => {
    if (!queryClient) return;
    let active = true;
    setIsLoading(true);
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", ITALY_PRODUCTS_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<ItalyProductsConfig> => {
          try {
            const val = await getBatchedAppSetting(ITALY_PRODUCTS_SETTING_KEY);
            if (val) {
              return parseItalyProductsConfig(val);
            }
          } catch {
            // val terug op lokale instelling
          }
          return readLocalItalyConfig();
        },
      })
      .then((loaded) => {
        if (active) setConfig(loaded);
      })
      .catch(() => {
        // behoud huidige lokale instelling
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const saveConfig = useCallback(
    async (
      products: string[],
    ): Promise<{ savedRemotely: boolean; config: ItalyProductsConfig }> => {
      const next: ItalyProductsConfig = {
        initialized: true,
        products: Array.from(
          new Set(products.map((p) => p.trim().toLowerCase()).filter(Boolean)),
        ).sort(),
      };
      const serialized = serializeItalyProductsConfig(next);
      setIsSaving(true);
      setConfig(next);
      writeLocalItalyConfig(next);
      setCachedAppSettingValue(ITALY_PRODUCTS_SETTING_KEY, serialized);
      queryClient?.setQueryData(["app_settings", ITALY_PRODUCTS_SETTING_KEY], next);
      notifyItalyConfigListeners(next);

      try {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: ITALY_PRODUCTS_SETTING_KEY,
            value: serialized,
            description:
              "Producten in de vulplanning die in Italië worden besteld (zoals acetyleen en speciale mengsels).",
          },
          { onConflict: "key" },
        );
        if (error) {
          return { savedRemotely: false, config: next };
        }
        return { savedRemotely: true, config: next };
      } catch {
        return { savedRemotely: false, config: next };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient],
  );

  return {
    config,
    isLoading,
    isSaving,
    saveConfig,
  };
}
