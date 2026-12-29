import { ReactNode } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  value: number | string;
  label: ReactNode;
  icon: ReactNode;
  iconBgColor?: string;
  cardBgColor?: string;
  accentColor?: "blue" | "sky" | "coral";
  trend?: {
    /** Pass `null` to indicate "no comparable baseline" (avoids fake +999% / -999%). */
    value: number | null;
    label?: string;
  };
  className?: string;
}

const ACCENT_SURFACE: Record<"blue" | "sky" | "coral", string> = {
  blue: "border-border border-l-2 border-l-[#f2ca48]",
  sky: "border-border border-l-2 border-l-[#8bb8e8]",
  coral: "border-border border-l-2 border-l-sol-coral",
};

const ACCENT_BAR: Record<"blue" | "sky" | "coral", string> = {
  blue: "bg-[#1c4a81] dark:bg-sol-sky",
  sky: "bg-[#8bb8e8]",
  coral: "bg-sol-coral",
};

export function StatCard({
  value,
  label,
  icon,
  iconBgColor = "bg-sol-blue/10 dark:bg-sol-sky/15",
  cardBgColor = "",
  accentColor = "blue",
  trend,
  className,
}: StatCardProps) {
  const trendValue = trend?.value;
  const hasBaseline = trendValue !== null && trendValue !== undefined;
  // A change is only visually emphasised when it's >=5% — smaller deltas are noise.
  const isMeaningful = hasBaseline && Math.abs(trendValue) >= 5;

  const getTrendIcon = () => {
    if (!trend || !hasBaseline) return null;
    if (!isMeaningful) return <Minus className="h-3 w-3" aria-hidden="true" />;
    if (trendValue > 0) return <TrendingUp className="h-3 w-3" aria-hidden="true" />;
    return <TrendingDown className="h-3 w-3" aria-hidden="true" />;
  };

  const getTrendPillClass = () => {
    if (!trend || !hasBaseline || !isMeaningful) {
      return "bg-muted text-muted-foreground";
    }
    if (trendValue > 0) return "bg-success/10 text-success";
    return "bg-destructive/10 text-destructive";
  };

  const formatTrendValue = () => {
    if (!hasBaseline) return "";
    const capped = Math.max(-500, Math.min(500, trendValue));
    const prefix = capped > 0 ? "+" : "";
    if (capped >= 500) return "+500%+";
    if (capped <= -500) return "−500%+";
    return `${prefix}${capped}%`;
  };

  return (
    <Card className={cn("relative bg-card transition-colors duration-150 hover:border-primary/40 overflow-hidden", ACCENT_SURFACE[accentColor], cardBgColor, className)}>
      <div className={cn("h-0.5 w-full", ACCENT_BAR[accentColor])} aria-hidden="true" />
      <CardContent className="pt-4 pb-4 px-4 sm:px-5 flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.03em] text-[#1c4a81] dark:text-sol-sky">{label}</p>
          <div className="flex items-center gap-2 flex-wrap mt-1.5">
            <p className="text-2xl sm:text-[1.75rem] font-bold font-display tabular-nums text-foreground leading-none tracking-tight">{value}</p>
            {trend && hasBaseline && (
              <span
                className={cn(
                  "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
                  getTrendPillClass()
                )}
              >
                {getTrendIcon()}
                <span>{formatTrendValue()}</span>
              </span>
            )}
          </div>
          {trend && (
            <p className="text-xs text-muted-foreground mt-1.5">
              {hasBaseline ? trend.label : "Geen vergelijkingsbasis"}
            </p>
          )}
        </div>
        <div className={cn("p-2.5 rounded-lg shrink-0", iconBgColor)}>
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}
