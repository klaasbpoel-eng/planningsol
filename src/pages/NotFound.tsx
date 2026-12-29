import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { PageTransition } from "@/components/ui/page-transition";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Home } from "lucide-react";
import { SolGroupBrand } from "@/components/layout/SolGroupBrand";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <PageTransition>
      <div className="flex min-h-screen items-center justify-center gradient-mesh px-4">
        <Card className="w-full max-w-md overflow-hidden border-border/85 shadow-lg text-center">
          <div className="sol-navy-surface px-6 py-4 flex items-center justify-between text-white">
            <SolGroupBrand variant="white" compact />
            <span className="text-xs font-semibold uppercase tracking-[0.06em] text-white/85">SOL Planner</span>
          </div>
          <div className="h-[3px] w-full sol-accent-bar" aria-hidden="true" />
          <CardContent className="pt-8 pb-8 px-6 space-y-5">
            <div>
              <h1 className="text-5xl font-bold font-display text-sol-blue dark:text-sol-sky mb-2">
                404
              </h1>
              <p className="text-base text-muted-foreground">
                Deze pagina kon niet worden gevonden.
              </p>
              <p className="text-xs font-mono text-muted-foreground/80 mt-1 break-all">
                {location.pathname}
              </p>
            </div>
            <Button asChild className="bg-sol-blue hover:bg-sol-blue/90 text-white dark:bg-sol-sky dark:text-slate-950">
              <Link to="/">
                <Home className="h-4 w-4 mr-2" aria-hidden="true" />
                Terug naar Vandaag
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PageTransition>
  );
};

export default NotFound;
