import { Check, Monitor, Moon, RotateCcw, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  BACKDROP_OPTIONS,
  DEFAULT_APPEARANCE,
  PRESET_OPTIONS,
  useAppearance,
} from "@/lib/appearance";

const MODE_OPTIONS = [
  { id: "light", label: "Licht", description: "Fris wit & ijsblauw voor overdag.", icon: Sun },
  { id: "dark", label: "Donker", description: "Diep SOL-navy voor rustig avondgebruik.", icon: Moon },
  { id: "system", label: "Systeem", description: "Volgt automatisch Windows/macOS.", icon: Monitor },
] as const;

/** Weergave-instellingen voor het SOL Planner kleurpalet, de modus en het achtergrondmotief. */
export function AppearanceSettings() {
  const { theme = "system", setTheme } = useTheme();
  const { prefs, update, reset } = useAppearance();

  const isDefault =
    theme === "system" &&
    prefs.preset === DEFAULT_APPEARANCE.preset &&
    prefs.backdrop === DEFAULT_APPEARANCE.backdrop;

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="text-lg">Weergave & SOL-huisstijl</CardTitle>
          <CardDescription className="mt-1">
            Stel modus, kleurpalet en achtergrondmotief in voor deze browser. Dezelfde opties vind je ook rechtsboven in de balk onder <strong>Weergave</strong>.
          </CardDescription>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={isDefault}
          className="gap-1.5"
          onClick={() => {
            reset();
            setTheme("system");
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Standaard herstellen
        </Button>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Modus */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-foreground">Modus</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-4 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/[0.06]"
                      : "border-border bg-card hover:bg-muted/60",
                  )}
                >
                  <span
                    className={cn(
                      "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
                      active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
                    )}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">{opt.label}</span>
                      {active && <Check className="h-4 w-4 text-primary shrink-0" />}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Kleurpalet */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-foreground">Kleurpalet</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {PRESET_OPTIONS.map((preset) => {
              const active = prefs.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => update({ preset: preset.id })}
                  className={cn(
                    "rounded-xl border p-4 text-left transition-colors space-y-3",
                    active
                      ? "border-primary bg-primary/[0.06]"
                      : "border-border bg-card hover:bg-muted/60",
                  )}
                >
                  <div className="flex h-2.5 w-full overflow-hidden rounded-full" aria-hidden="true">
                    <span className="flex-[6]" style={{ backgroundColor: preset.swatches[0] }} />
                    <span className="flex-[3]" style={{ backgroundColor: preset.swatches[1] }} />
                    <span className="flex-[1.5]" style={{ backgroundColor: preset.swatches[2] }} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{preset.label}</span>
                    {active && <Check className="h-4 w-4 text-primary shrink-0" />}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{preset.description}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Achtergrond */}
        <div className="space-y-2.5">
          <h3 className="text-sm font-semibold text-foreground">Achtergrondmotief</h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {BACKDROP_OPTIONS.map((bg) => {
              const active = prefs.backdrop === bg.id;
              return (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => update({ backdrop: bg.id })}
                  className={cn(
                    "rounded-xl border p-4 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/[0.06]"
                      : "border-border bg-card hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{bg.label}</span>
                    {active && <Check className="h-4 w-4 text-primary shrink-0" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{bg.description}</p>
                </button>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
