import { useCallback, useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getBatchedAppSetting, setCachedAppSettingValue } from "@/lib/appSettingsBatch";
import {
  DEFAULT_INTERCHANGEABLE_CONFIG,
  INTERCHANGEABLE_LOCAL_KEY,
  INTERCHANGEABLE_SETTING_KEY,
  parseInterchangeableConfig,
  serializeInterchangeableConfig,
  type InterchangeableConfig,
} from "@/lib/fillPlanInterchangeable";

export function readLocalInterchangeableConfig(): InterchangeableConfig {
  try {
    if (typeof window === "undefined") return DEFAULT_INTERCHANGEABLE_CONFIG;
    return parseInterchangeableConfig(
      window.localStorage.getItem(INTERCHANGEABLE_LOCAL_KEY),
    );
  } catch {
    return DEFAULT_INTERCHANGEABLE_CONFIG;
  }
}

function writeLocalInterchangeableConfig(config: InterchangeableConfig) {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        INTERCHANGEABLE_LOCAL_KEY,
        serializeInterchangeableConfig(config),
      );
    }
  } catch {
    // negeer opslagfout
  }
}

export function useInterchangeableSetting() {
  const queryClient = useContext(QueryClientContext);
  const [interchangeableConfig, setInterchangeableConfig] =
    useState<InterchangeableConfig>(() => {
      const cached = queryClient?.getQueryData<InterchangeableConfig>([
        "app_settings",
        INTERCHANGEABLE_SETTING_KEY,
      ]);
      return cached ?? readLocalInterchangeableConfig();
    });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!queryClient) return;
    let active = true;
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", INTERCHANGEABLE_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<InterchangeableConfig> => {
          try {
            const val = await getBatchedAppSetting(INTERCHANGEABLE_SETTING_KEY);
            if (val) {
              return parseInterchangeableConfig(val);
            }
          } catch {
            // val terug op lokale instelling
          }
          return readLocalInterchangeableConfig();
        },
      })
      .then((loaded) => {
        if (active) setInterchangeableConfig(loaded);
      })
      .catch(() => {
        // behoud huidige lokale instelling
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const saveInterchangeableConfig = useCallback(
    async (
      nextConfig: InterchangeableConfig,
    ): Promise<{
      savedRemotely: boolean;
      interchangeableConfig: InterchangeableConfig;
    }> => {
      const normalized = parseInterchangeableConfig(
        serializeInterchangeableConfig({
          ...nextConfig,
          initialized: true,
        }),
      );
      const serialized = serializeInterchangeableConfig(normalized);
      setIsSaving(true);
      setInterchangeableConfig(normalized);
      writeLocalInterchangeableConfig(normalized);
      setCachedAppSettingValue(INTERCHANGEABLE_SETTING_KEY, serialized);
      queryClient?.setQueryData(
        ["app_settings", INTERCHANGEABLE_SETTING_KEY],
        normalized,
      );

      try {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: INTERCHANGEABLE_SETTING_KEY,
            value: serialized,
            description:
              "Uitwisselbare productkoppels (zoals Stikstof 4.8 en 5.0 bundels) waarvan vrije voorraad onderling tekorten opvangt in de vulplanning.",
          },
          { onConflict: "key" },
        );
        if (error) {
          return { savedRemotely: false, interchangeableConfig: normalized };
        }
        return { savedRemotely: true, interchangeableConfig: normalized };
      } catch {
        return { savedRemotely: false, interchangeableConfig: normalized };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient],
  );

  return {
    interchangeableConfig,
    isSaving,
    saveInterchangeableConfig,
  };
}
