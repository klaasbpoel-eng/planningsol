import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { PageTransition } from "@/components/ui/page-transition";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Home } from "lucide-react";
import siteLogo from "@/assets/site_logo.png";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <PageTransition>
      <div className="flex min-h-screen items-center justify-center gradient-mesh px-4">
        <Card className="w-full max-w-md border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5] text-center">
          <CardContent className="pt-8 pb-8 px-6 space-y-5">
            <img src={siteLogo} alt="SOL Group Logo" className="h-12 w-auto mx-auto" />
            <div>
              <h1 className="text-5xl font-bold font-display text-primary mb-2">404</h1>
              <p className="text-base text-muted-foreground">Deze pagina kon niet worden gevonden.</p>
              <p className="text-xs font-mono text-muted-foreground/70 mt-1">{location.pathname}</p>
            </div>
            <Button asChild>
              <Link to="/">
                <Home className="h-4 w-4 mr-2" />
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
