import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Loader2, ArrowLeft, Factory, ShieldCheck, Truck } from "lucide-react";
import siteLogo from "@/assets/site_logo.png";
import solGroupWhiteLogo from "@/assets/sol_group_white.png";

type FormMode = "login" | "signup" | "forgot-password";

const PILLARS = [
  {
    icon: Factory,
    title: "Productie & Vulplanning",
    detail: "Realtime vuladvies voor cilinders, bundels en droogijs.",
  },
  {
    icon: Truck,
    title: "Logistiek · Emmen & Tilburg",
    detail: "Ritbevoorrading, orderpicken en dagoverzicht op één plek.",
  },
  {
    icon: ShieldCheck,
    title: "Veiligheid & Compliance",
    detail: "PGS-register, omgevingsvergunning en toolbox-registratie.",
  },
] as const;

export function AuthForm() {
  const [mode, setMode] = useState<FormMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (mode === "forgot-password") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (error) throw error;
        toast.success("Controleer uw e-mail voor de resetlink");
        setMode("login");
      } else if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        toast.success("Welkom terug!");
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: window.location.origin,
          },
        });
        if (error) throw error;
        if (!data.session) {
          toast.success("Account aangemaakt! Controleer uw e-mail om uw account te bevestigen.");
          setMode("login");
          setPassword("");
        } else {
          toast.success("Account succesvol aangemaakt!");
        }
      }
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Inloggen is niet gelukt";
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const getTitle = () => {
    switch (mode) {
      case "login":
        return "Inloggen bij SOL Planner";
      case "signup":
        return "Account aanmaken";
      case "forgot-password":
        return "Wachtwoord herstellen";
    }
  };

  const getDescription = () => {
    switch (mode) {
      case "login":
        return "Gebruik uw SOL-account voor toegang tot planning, productie en veiligheid.";
      case "signup":
        return "Meld u aan voor toegang tot het SOL Planner portaal.";
      case "forgot-password":
        return "Voer uw e-mailadres in om een herstellink te ontvangen.";
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center gradient-mesh p-4 sm:p-6">
      <div className="w-full max-w-[900px] overflow-hidden rounded-2xl border border-border/85 bg-card shadow-[0_12px_40px_-12px_rgba(0,43,79,0.2)] grid md:grid-cols-[1.05fr_1fr]">
        {/* Left corporate SOL Group brand panel */}
        <div className="hidden md:flex flex-col justify-between sol-header-surface text-white p-8 lg:p-10 relative overflow-hidden">
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)",
              backgroundSize: "24px 24px",
            }}
            aria-hidden="true"
          />
          <div className="relative z-10 space-y-6">
            <img
              src={solGroupWhiteLogo}
              alt="SOL Group — a breath of life"
              className="h-9 w-auto"
            />
            <div className="space-y-2 pt-2">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sol-sky">
                SOL Nederland B.V.
              </p>
              <h1 className="text-2xl font-bold font-display tracking-tight text-white leading-snug">
                SOL Planner
              </h1>
              <p className="text-sm text-white/80 leading-relaxed max-w-sm">
                Operationeel portaal voor productieplanning, logistiek en
                veiligheidsbeheer op de vestigingen Emmen en Tilburg.
              </p>
            </div>
          </div>

          <ul className="relative z-10 space-y-3.5 my-8">
            {PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <li key={pillar.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-sol-sky">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white leading-snug">
                      {pillar.title}
                    </p>
                    <p className="text-xs text-white/85 leading-relaxed">
                      {pillar.detail}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="relative z-10 pt-4 border-t border-white/15 flex items-center justify-between text-xs text-white/80">
            <span>SOL Group · Industrial &amp; Medical Gases</span>
            <span>Emmen · Tilburg</span>
          </div>
          <div className="absolute bottom-0 inset-x-0 h-[3px] sol-accent-bar" aria-hidden="true" />
        </div>

        {/* Right form panel */}
        <div className="flex flex-col justify-between bg-card">
          <div className="md:hidden sol-header-surface px-6 py-5 text-white">
            <img
              src={solGroupWhiteLogo}
              alt="SOL Group — a breath of life"
              className="h-7 w-auto"
            />
          </div>
          <div className="md:hidden h-[3px] w-full sol-accent-bar" aria-hidden="true" />

          <div className="p-6 sm:p-8 lg:p-10 flex-1 flex flex-col justify-center">
            <div className="mb-6 space-y-2">
              <div className="hidden md:flex items-center gap-2.5 mb-4">
                <img src={siteLogo} alt="SOL" className="h-7 w-auto" />
                <span className="h-4 w-px bg-border" aria-hidden="true" />
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Medewerkersportaal
                </span>
              </div>
              <h2 className="text-xl font-bold font-display tracking-tight text-foreground">
                {getTitle()}
              </h2>
              <p className="text-sm text-muted-foreground leading-relaxed">
                {getDescription()}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs font-semibold text-foreground">
                  E-mailadres
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="naam@solgroup.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="h-11 bg-background border-input focus-visible:ring-sol-blue"
                />
              </div>

              {mode !== "forgot-password" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="password" className="text-xs font-semibold text-foreground">
                      Wachtwoord
                    </Label>
                    {mode === "login" && (
                      <button
                        type="button"
                        onClick={() => setMode("forgot-password")}
                        className="text-xs font-medium text-sol-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded dark:text-sol-sky"
                      >
                        Wachtwoord vergeten?
                      </button>
                    )}
                  </div>
                  <Input
                    id="password"
                    type="password"
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={mode === "signup" ? 8 : 6}
                    className="h-11 bg-background border-input focus-visible:ring-sol-blue"
                  />
                </div>
              )}

              <Button
                type="submit"
                aria-busy={loading}
                className="w-full h-11 bg-sol-blue hover:bg-sol-blue/90 text-white font-semibold text-sm shadow-sm transition-colors duration-150 dark:bg-sol-sky dark:text-slate-950 dark:hover:bg-sol-sky/90"
                disabled={loading}
              >
                {loading && (
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                    aria-hidden="true"
                  />
                )}
                {mode === "login" && "Inloggen"}
                {mode === "signup" && "Account aanmaken"}
                {mode === "forgot-password" && "Resetlink versturen"}
              </Button>
            </form>

            <div className="mt-6 pt-5 border-t border-border/70 text-center text-sm text-muted-foreground">
              {mode === "forgot-password" ? (
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="inline-flex items-center gap-1.5 text-sm font-medium text-sol-blue hover:underline dark:text-sol-sky"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Terug naar inloggen
                </button>
              ) : (
                <p>
                  {mode === "login" ? "Nog geen account?" : "Heeft u al een account?"}{" "}
                  <button
                    type="button"
                    onClick={() => setMode(mode === "login" ? "signup" : "login")}
                    className="font-semibold text-sol-blue hover:underline dark:text-sol-sky"
                  >
                    {mode === "login" ? "Registreren" : "Inloggen"}
                  </button>
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
