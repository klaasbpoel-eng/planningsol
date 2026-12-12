import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface AdminLoadStateProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** What failed to load, e.g. "de verlofaanvragen". */
  what: string;
  children: ReactNode;
}

/** One loading and error presentation for every Beheer section: never an empty screen without explanation. */
export function AdminLoadState({ loading, error, onRetry, what, children }: AdminLoadStateProps) {
  if (loading) {
    return (
      <div className="space-y-2" role="status" aria-label="Gegevens laden">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }
  if (error) {
    return (
      <div role="alert" className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" />
          <div>
            <p className="font-medium text-foreground">We konden {what} niet laden.</p>
            <p className="text-sm text-muted-foreground">Controleer je verbinding en probeer het opnieuw. Er is niets gewijzigd.</p>
          </div>
        </div>
        <Button variant="outline" onClick={onRetry} className="gap-2 shrink-0">
          <RefreshCw className="h-4 w-4" />
          Opnieuw proberen
        </Button>
      </div>
    );
  }
  return <>{children}</>;
}
