import { useCallback, useContext, useEffect, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const YEARLY_TARGETS_SETTING_KEY = "production_yearly_targets";
export const YEARLY_TARGETS_LOCAL_KEY = "sol_production_yearly_targets";

export interface YearlyTargetEntry {
  emmen: number;
  tilburg: number;
}

export type YearlyTargetsMap = Record<string, YearlyTargetEntry>;

const listeners = new Set<(next: YearlyTargetsMap) => void>();

function notifyListeners(next: YearlyTargetsMap) {
  listeners.forEach((fn) => fn(next));
}

function sanitizeEntry(raw: unknown): YearlyTargetEntry {
  if (!raw || typeof raw !== "object") return { emmen: 0, tilburg: 0 };
  const obj = raw as Record<string, unknown>;
  const emmen = Math.max(0, Math.round(Number(obj.emmen) || 0));
  const tilburg = Math.max(0, Math.round(Number(obj.tilburg) || 0));
  return { emmen, tilburg };
}

export function parseYearlyTargetsMap(raw: unknown): YearlyTargetsMap {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: YearlyTargetsMap = {};
    for (const [year, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!/^\d{4}$/.test(year)) continue;
      const entry = sanitizeEntry(val);
      if (entry.emmen > 0 || entry.tilburg > 0) {
        out[year] = entry;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function readLocalYearlyTargets(): YearlyTargetsMap {
  if (typeof window === "undefined") return {};
  const merged: YearlyTargetsMap = {};
  try {
    // 1. Lees oudere losse jaar-sleutels (`yearly-targets-2026`, enz.) als fallback/migratie
    const nowYear = new Date().getFullYear();
    for (let y = nowYear - 5; y <= nowYear + 2; y++) {
      const legacyRaw = window.localStorage.getItem(`yearly-targets-${y}`);
      if (legacyRaw) {
        const entry = sanitizeEntry(JSON.parse(legacyRaw));
        if (entry.emmen > 0 || entry.tilburg > 0) {
          merged[String(y)] = entry;
        }
      }
    }
  } catch {
    // negeer leesfout
  }
  try {
    const current = parseYearlyTargetsMap(
      window.localStorage.getItem(YEARLY_TARGETS_LOCAL_KEY),
    );
    Object.assign(merged, current);
  } catch {
    // negeer leesfout
  }
  return merged;
}

function writeLocalYearlyTargets(map: YearlyTargetsMap) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(YEARLY_TARGETS_LOCAL_KEY, JSON.stringify(map));
    for (const [year, entry] of Object.entries(map)) {
      window.localStorage.setItem(`yearly-targets-${year}`, JSON.stringify(entry));
    }
  } catch {
    // negeer opslagfout
  }
}

export function useYearlyTargetsSetting() {
  const queryClient = useContext(QueryClientContext);
  const [targetsByYear, setTargetsByYear] = useState<YearlyTargetsMap>(() => {
    const cached = queryClient?.getQueryData<YearlyTargetsMap>([
      "app_settings",
      YEARLY_TARGETS_SETTING_KEY,
    ]);
    return cached ?? readLocalYearlyTargets();
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    listeners.add(setTargetsByYear);
    return () => {
      listeners.delete(setTargetsByYear);
    };
  }, []);

  useEffect(() => {
    if (!queryClient) return;
    let active = true;
    queryClient
      .fetchQuery({
        queryKey: ["app_settings", YEARLY_TARGETS_SETTING_KEY],
        staleTime: 1000 * 60 * 5,
        queryFn: async (): Promise<YearlyTargetsMap> => {
          const local = readLocalYearlyTargets();
          try {
            const { data, error } = await supabase
              .from("app_settings")
              .select("value")
              .eq("key", YEARLY_TARGETS_SETTING_KEY)
              .maybeSingle();
            if (!error && data?.value) {
              const remote = parseYearlyTargetsMap(data.value);
              const combined = { ...local, ...remote };
              writeLocalYearlyTargets(combined);
              return combined;
            }
          } catch {
            // val terug op lokale instelling
          }
          return local;
        },
      })
      .then((loaded) => {
        if (active) setTargetsByYear(loaded);
      })
      .catch(() => {
        // behoud huidige waarde
      });
    return () => {
      active = false;
    };
  }, [queryClient]);

  const getTargetsForYear = useCallback(
    (year: number | string): YearlyTargetEntry => {
      return targetsByYear[String(year)] ?? { emmen: 0, tilburg: 0 };
    },
    [targetsByYear],
  );

  const saveTargetsForYear = useCallback(
    async (
      year: number | string,
      entry: YearlyTargetEntry,
    ): Promise<{ savedRemotely: boolean; entry: YearlyTargetEntry }> => {
      const clean = sanitizeEntry(entry);
      const next: YearlyTargetsMap = { ...targetsByYear };
      if (clean.emmen > 0 || clean.tilburg > 0) {
        next[String(year)] = clean;
      } else {
        delete next[String(year)];
      }
      setIsSaving(true);
      setTargetsByYear(next);
      writeLocalYearlyTargets(next);
      queryClient?.setQueryData(["app_settings", YEARLY_TARGETS_SETTING_KEY], next);
      notifyListeners(next);

      try {
        const { error } = await supabase.from("app_settings").upsert(
          {
            key: YEARLY_TARGETS_SETTING_KEY,
            value: JSON.stringify(next),
            description:
              "Jaardoelstellingen gevulde cilinders per vestiging (SOL Emmen en SOL Tilburg) voor rapportages en PDF's.",
          },
          { onConflict: "key" },
        );
        return { savedRemotely: !error, entry: clean };
      } catch {
        return { savedRemotely: false, entry: clean };
      } finally {
        setIsSaving(false);
      }
    },
    [queryClient, targetsByYear],
  );

  return {
    targetsByYear,
    getTargetsForYear,
    saveTargetsForYear,
    isSaving,
  };
}
