import type { ReactNode } from "react";
import { Filter, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface FilterToolbarProps {
  children: ReactNode;
  hasActiveFilters?: boolean;
  onClear?: () => void;
  summary?: ReactNode;
  className?: string;
}

/**
 * Shared SOL filter bar for operational tables and planning views.
 */
export function FilterToolbar({
  children,
  hasActiveFilters = false,
  onClear,
  summary,
  className,
}: FilterToolbarProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/90 bg-card/85 px-3 py-2 shadow-[0_1px_2px_rgba(15,35,66,0.03)]",
        className
      )}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
        {children}
        {hasActiveFilters && onClear && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
            onClick={onClear}
          >
            <X className="h-3.5 w-3.5 mr-1" />
            Wis filters
          </Button>
        )}
      </div>
      {summary && (
        <div className="text-xs text-muted-foreground sol-telemetry">
          {summary}
        </div>
      )}
    </div>
  );
}
