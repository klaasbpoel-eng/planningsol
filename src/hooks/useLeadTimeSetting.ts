import { useCallback, useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getBatchedAppSetting, setCachedAppSettingValue } from "@/lib/appSettingsBatch";
import {
  DEFAULT_LEAD_TIME_CONFIG,
  LEAD_TIME_LOCAL_KEY,
  LEAD_TIME_SETTING_KEY,
  parseLeadTimeConfig,
  serializeLeadTimeConfig,
  type LeadTimeConfig,
} from "@/lib/fillPlanLeadTime";

export function readLocalLeadTimeConfig(): LeadTimeConfig {
  try {
    if (typeof window === "undefined") return DEFAULT_LEAD_TIME_CONFIG;
    return parseLeadTimeConfig(window.localStorage.getItem(LEAD_TIME_LOCAL_KEY));
  } catch {
    return DEFAULT_LEAD_TIME_CONFIG;
  }
}

function writeLocalLeadTimeConfig(config: LeadTimeConfig) {
  try {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(
        LEAD_TIME_LOCAL_KEY,
        serializeLeadTimeConfig(config),
      );
    }
  } catch {
    // negeer opslagfout
  }
}

export function useLeadTimeSetting() {
  const queryClient = useContext(QueryClientContext);
  const [leadTimeConfig, setLeadTimeConfig] = useState<LeadTimeConfig>(() => {
    const cached = queryClient?.getQueryData<LeadTimeConfig>([
      "app_settings",
      LEAD_TIME_SETTING_KEY,
    ]);
    return cached ?? readLocalLeadTimeConfig();
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!queryClient) return;
    let active = true;
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", LEAD_TIME_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<LeadTimeConfig> => {
          try {
            const val = await getBatchedAppSetting(LEAD_TIME_SETTING_KEY);
            if (val) {
              return parseLeadTimeConfig(val);
            }
          } catch {
            // val terug op lokale instelling
          }
          return readLocalLeadTimeConfig();
        },
      })
      .then((loaded) => {
        if (active) setLeadTimeConfig(loaded);
      })
      .catch(() => {
        // behoud huidige lokale instelling
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const saveLeadTimeConfig = useCallback(
    async (
      nextConfig: LeadTimeConfig,
    ): Promise<{ savedRemotely: boolean; leadTimeConfig: LeadTimeConfig }> => {
      const normalized = parseLeadTimeConfig(serializeLeadTimeConfig(nextConfig));
      const serialized = serializeLeadTimeConfig(normalized);
      setIsSaving(true);
      setLeadTimeConfig(normalized);
      writeLocalLeadTimeConfig(normalized);
      setCachedAppSettingValue(LEAD_TIME_SETTING_KEY, serialized);
      queryClient?.setQueryData(
        ["app_settings", LEAD_TIME_SETTING_KEY],
        normalized,
      );

      try {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: LEAD_TIME_SETTING_KEY,
            value: serialized,
            description:
              "Productiedoorlooptijd in werkdagen (standaard en per product/verpakking) voor tijdig vullen vóór het laden in de vulplanning.",
          },
          { onConflict: "key" },
        );
        if (error) {
          return { savedRemotely: false, leadTimeConfig: normalized };
        }
        return { savedRemotely: true, leadTimeConfig: normalized };
      } catch {
        return { savedRemotely: false, leadTimeConfig: normalized };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient],
  );

  return {
    leadTimeConfig,
    isSaving,
    saveLeadTimeConfig,
  };
}
