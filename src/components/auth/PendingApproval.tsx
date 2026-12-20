import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Clock, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import solGroupWhiteLogo from "@/assets/sol_group_white.png";

export function PendingApproval() {
  const handleLogout = async () => {
    await supabase.auth.signOut();
    toast.success("Uitgelogd");
  };

  return (
    <div className="min-h-screen flex items-center justify-center gradient-mesh p-4">
      <Card className="w-full max-w-md overflow-hidden border-border/85 shadow-lg">
        <div className="sol-header-surface px-6 py-5 flex items-center justify-between text-white">
          <img src={solGroupWhiteLogo} alt="SOL Group — a breath of life" className="h-7 w-auto" />
          <span className="text-xs font-semibold text-white/85">SOL Planner</span>
        </div>
        <div className="h-[3px] w-full sol-accent-bar" aria-hidden="true" />
        <CardContent className="pt-7 pb-4 px-6 text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300">
            <Clock className="h-6 w-6" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-xl font-bold font-display tracking-tight text-foreground">
              Wachten op goedkeuring
            </h1>
            <p className="text-sm text-muted-foreground">
              Uw account wacht op activatie door een beheerder.
            </p>
          </div>
          <div className="rounded-lg border border-border/75 bg-muted/40 p-3.5 text-sm text-muted-foreground leading-relaxed">
            U ontvangt bericht zodra uw account is goedgekeurd. Neem contact op
            met uw beheerder als dit te lang duurt.
          </div>
        </CardContent>
        <CardFooter className="px-6 pb-6">
          <Button
            variant="outline"
            className="w-full h-11"
            onClick={handleLogout}
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
            Uitloggen
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
