import { Check, Monitor, Moon, Palette, RotateCcw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { useCallback } from "react";
import {
  BACKDROP_OPTIONS,
  DEFAULT_APPEARANCE,
  PRESET_OPTIONS,
  useAppearance,
} from "@/lib/appearance";

interface ThemeToggleProps {
  className?: string;
  variant?: "default" | "header";
}

const MODE_OPTIONS = [
  { id: "light", label: "Licht", icon: Sun },
  { id: "dark", label: "Donker", icon: Moon },
  { id: "system", label: "Systeem", icon: Monitor },
] as const;

export function ThemeToggle({ className, variant = "default" }: ThemeToggleProps) {
  const { theme = "system", setTheme } = useTheme();
  const { prefs, update, reset } = useAppearance();

  const handleMode = useCallback(
    (next: "light" | "dark" | "system") => {
      document.documentElement.classList.add("transitioning");
      setTheme(next);
      window.setTimeout(() => {
        document.documentElement.classList.remove("transitioning");
      }, 400);
    },
    [setTheme],
  );

  const isCustom =
    prefs.preset !== DEFAULT_APPEARANCE.preset ||
    prefs.backdrop !== DEFAULT_APPEARANCE.backdrop;

  const trigger =
    variant === "header" ? (
      <Button
        variant="ghost"
        size="sm"
        aria-label="Weergave en thema instellen"
        className={cn(
          "h-8 px-2.5 text-[#565656] hover:bg-muted hover:text-[#1c4a81] dark:text-white/85 dark:hover:bg-white/12 dark:hover:text-white relative overflow-hidden transition-colors duration-150",
          className,
        )}
      >
        <div className="relative h-4 w-4">
          <Sun
            className="h-4 w-4 absolute inset-0 rotate-0 scale-100 transition-all duration-300 ease-out dark:-rotate-90 dark:scale-0"
            aria-hidden="true"
          />
          <Moon
            className="h-4 w-4 absolute inset-0 rotate-90 scale-0 transition-all duration-300 ease-out dark:rotate-0 dark:scale-100"
            aria-hidden="true"
          />
        </div>
        <span className="hidden lg:inline ml-1.5 text-xs font-medium">Weergave</span>
      </Button>
    ) : (
      <Button
        variant="outline"
        size="icon"
        aria-label="Weergave en thema instellen"
        className={cn(
          "relative h-9 w-9 rounded-lg border-border/50 bg-background/50 backdrop-blur-sm hover:bg-accent/50 transition-colors",
          className,
        )}
      >
        <Palette className="h-4 w-4" aria-hidden="true" />
      </Button>
    );

  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground leading-none">Weergave & thema</p>
            <p className="text-xs text-muted-foreground mt-1">Persoonlijke instelling voor deze browser</p>
          </div>
          {isCustom && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground"
              onClick={() => {
                reset();
                handleMode("system");
              }}
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </Button>
          )}
        </div>

        {/* Modus */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Modus</p>
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleMode(opt.id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Kleurpalet */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Kleurpalet</p>
          <div className="space-y-1.5">
            {PRESET_OPTIONS.map((preset) => {
              const active = prefs.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ preset: preset.id })}
                  className={cn(
                    "w-full flex items-center justify-between gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/[0.06]"
                      : "border-border bg-card hover:bg-muted/70",
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                      {preset.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-3 w-3 rounded-full border border-black/10"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                    <span className="text-xs font-semibold text-foreground truncate">{preset.label}</span>
                  </div>
                  {active && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Achtergrond */}
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Achtergrond</p>
          <div className="grid grid-cols-3 gap-1.5">
            {BACKDROP_OPTIONS.map((bg) => {
              const active = prefs.backdrop === bg.id;
              return (
                <button
                  key={bg.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update({ backdrop: bg.id })}
                  className={cn(
                    "rounded-lg border px-2 py-1.5 text-xs font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-muted",
                  )}
                >
                  {bg.label}
                </button>
              );
            })}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
