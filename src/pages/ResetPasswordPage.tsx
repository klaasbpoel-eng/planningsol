import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KeyRound, Loader2, ArrowLeft, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/components/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { PageTransition } from "@/components/ui/page-transition";
import solGroupWhiteLogo from "@/assets/sol_group_white.png";

const MIN_PASSWORD_LENGTH = 8;

const ResetPasswordPage = () => {
  const { user, loading, clearPasswordRecovery, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (loading) {
    return <BrandedLoader />;
  }

  const handleCancel = async () => {
    clearPasswordRecovery();
    await signOut();
    navigate("/login", { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD_LENGTH) {
      toast.error(`Het nieuwe wachtwoord moet minstens ${MIN_PASSWORD_LENGTH} tekens bevatten.`);
      return;
    }
    if (password !== confirmPassword) {
      toast.error("De wachtwoorden komen niet overeen.");
      return;
    }

    setSubmitting(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      clearPasswordRecovery();
      toast.success("Wachtwoord succesvol bijgewerkt!");
      navigate("/", { replace: true });
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : "Wachtwoord bijwerken is niet gelukt";
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageTransition>
      <div className="min-h-screen flex items-center justify-center gradient-mesh p-4">
        <Card className="w-full max-w-md overflow-hidden border-border/85 shadow-lg">
          <div className="sol-header-surface px-6 py-5 flex items-center justify-between text-white">
            <img
              src={solGroupWhiteLogo}
              alt="SOL Group — a breath of life"
              className="h-7 w-auto"
            />
            <span className="text-xs font-semibold text-white/85">SOL Planner</span>
          </div>
          <div className="h-[3px] w-full sol-accent-bar" aria-hidden="true" />

          {!user ? (
            <>
              <CardContent className="pt-7 pb-4 px-6 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-destructive/30 bg-destructive/10 text-destructive">
                  <AlertCircle className="h-6 w-6" aria-hidden="true" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-bold font-display tracking-tight text-foreground">
                    Herstellink ongeldig of verlopen
                  </h1>
                  <p className="text-sm text-muted-foreground leading-relaxed">
                    Open de link uit uw e-mail opnieuw of vraag een nieuwe herstellink aan op het inlogscherm.
                  </p>
                </div>
              </CardContent>
              <CardFooter className="px-6 pb-6">
                <Button asChild variant="outline" className="w-full h-11">
                  <Link to="/login">
                    <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                    Terug naar inloggen
                  </Link>
                </Button>
              </CardFooter>
            </>
          ) : (
            <form onSubmit={handleSubmit}>
              <CardContent className="pt-7 pb-4 px-6 space-y-4">
                <div className="text-center space-y-1.5 mb-2">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-sol-blue/25 bg-sol-blue/10 text-sol-blue dark:text-sol-sky">
                    <KeyRound className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h1 className="text-xl font-bold font-display tracking-tight text-foreground">
                    Nieuw wachtwoord instellen
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Kies een nieuw wachtwoord voor <span className="font-medium text-foreground">{user.email}</span>.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="new-password" className="text-xs font-semibold text-foreground">
                    Nieuw wachtwoord
                  </Label>
                  <Input
                    id="new-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimaal 8 tekens"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    className="h-11 bg-background border-input focus-visible:ring-sol-blue"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="confirm-password" className="text-xs font-semibold text-foreground">
                    Bevestig wachtwoord
                  </Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Herhaal het wachtwoord"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={MIN_PASSWORD_LENGTH}
                    className="h-11 bg-background border-input focus-visible:ring-sol-blue"
                  />
                </div>
              </CardContent>
              <CardFooter className="px-6 pb-6 flex flex-col gap-2">
                <Button
                  type="submit"
                  aria-busy={submitting}
                  disabled={submitting}
                  className="w-full h-11 bg-sol-blue hover:bg-sol-blue/90 text-white font-semibold text-sm dark:bg-sol-sky dark:text-slate-950 dark:hover:bg-sol-sky/90"
                >
                  {submitting && (
                    <Loader2
                      className="mr-2 h-4 w-4 animate-spin motion-reduce:animate-none"
                      aria-hidden="true"
                    />
                  )}
                  Wachtwoord opslaan
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full text-sm text-muted-foreground"
                  onClick={handleCancel}
                  disabled={submitting}
                >
                  Annuleren en uitloggen
                </Button>
              </CardFooter>
            </form>
          )}
        </Card>
      </div>
    </PageTransition>
  );
};

export default ResetPasswordPage;
