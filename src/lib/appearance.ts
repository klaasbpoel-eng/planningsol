import { useCallback, useEffect, useState } from "react";

export type AppearancePreset = "sol-group" | "sol-pure" | "sol-contrast";
export type AppearanceBackdrop = "subtle" | "motif" | "plain";

export interface AppearancePrefs {
  preset: AppearancePreset;
  backdrop: AppearanceBackdrop;
}

export interface PresetOption {
  id: AppearancePreset;
  label: string;
  description: string;
  swatches: [string, string, string];
}

export interface BackdropOption {
  id: AppearanceBackdrop;
  label: string;
  description: string;
}

export const APPEARANCE_STORAGE_KEY = "sol-appearance-prefs";
const CHANGE_EVENT = "sol-appearance-change";

export const DEFAULT_APPEARANCE: AppearancePrefs = {
  preset: "sol-group",
  backdrop: "subtle",
};

export const PRESET_OPTIONS: PresetOption[] = [
  {
    id: "sol-group",
    label: "SOL Group (solgroup.com)",
    description: "Officiële solgroup.com huisstijl: Corporate Navy, Logo Cobalt en SOL Goudgeel.",
    swatches: ["#1C4A81", "#00548D", "#F2CA48"],
  },
  {
    id: "sol-pure",
    label: "Puur blauw",
    description: "Rustig monogram-palet uit het logo: diepblauw, sky-blue en koel zilvergrijs.",
    swatches: ["#1C4A81", "#00548D", "#8BB8E8"],
  },
  {
    id: "sol-contrast",
    label: "Hoog contrast",
    description: "Scherpere randen en dieper tekstcontrast voor de werkvloer of fel daglicht.",
    swatches: ["#0F2E56", "#0A1929", "#F2CA48"],
  },
];

export const BACKDROP_OPTIONS: BackdropOption[] = [
  {
    id: "subtle",
    label: "Standaard",
    description: "Rustige lichtblauwe verloopgloed bovenaan.",
  },
  {
    id: "motif",
    label: "SOL-motief",
    description: "Subtiel geometrisch ruitmotief gebaseerd op het SOL-logo.",
  },
  {
    id: "plain",
    label: "Effen",
    description: "Strakke achtergrond zonder verloop of motief.",
  },
];

const VALID_PRESETS = new Set<AppearancePreset>(["sol-group", "sol-pure", "sol-contrast"]);
const VALID_BACKDROPS = new Set<AppearanceBackdrop>(["subtle", "motif", "plain"]);

export function parseAppearance(raw: string | null | undefined): AppearancePrefs {
  if (!raw) return DEFAULT_APPEARANCE;
  try {
    const parsed = JSON.parse(raw) as Partial<AppearancePrefs>;
    return {
      preset: parsed.preset && VALID_PRESETS.has(parsed.preset) ? parsed.preset : DEFAULT_APPEARANCE.preset,
      backdrop: parsed.backdrop && VALID_BACKDROPS.has(parsed.backdrop) ? parsed.backdrop : DEFAULT_APPEARANCE.backdrop,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function loadAppearance(): AppearancePrefs {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    return parseAppearance(window.localStorage.getItem(APPEARANCE_STORAGE_KEY));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

export function applyAppearance(prefs: AppearancePrefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.solPreset = prefs.preset;
  root.dataset.solBackdrop = prefs.backdrop;
}

export function saveAppearance(prefs: AppearancePrefs): void {
  applyAppearance(prefs);
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Opslag kan uitgeschakeld zijn in privémodus; voorkeur geldt dan voor deze sessie.
  }
  window.dispatchEvent(new CustomEvent<AppearancePrefs>(CHANGE_EVENT, { detail: prefs }));
}

export function useAppearance() {
  const [prefs, setPrefs] = useState<AppearancePrefs>(() => loadAppearance());

  useEffect(() => {
    applyAppearance(prefs);
  }, [prefs]);

  useEffect(() => {
    const onChange = (e: Event) => {
      const detail = (e as CustomEvent<AppearancePrefs>).detail;
      if (detail) setPrefs(detail);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === APPEARANCE_STORAGE_KEY) setPrefs(parseAppearance(e.newValue));
    };
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CHANGE_EVENT, onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const update = useCallback((patch: Partial<AppearancePrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAppearance(next);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setPrefs(DEFAULT_APPEARANCE);
    saveAppearance(DEFAULT_APPEARANCE);
  }, []);

  return { prefs, update, reset };
}
