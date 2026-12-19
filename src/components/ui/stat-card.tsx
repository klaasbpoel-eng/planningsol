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

const ACCENT_TOP_BAR: Record<"blue" | "sky" | "coral", string> = {
  blue: "border-t-[3px] border-t-sol-blue dark:border-t-sol-sky",
  sky: "border-t-[3px] border-t-sol-sky",
  coral: "border-t-[3px] border-t-sol-coral",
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
    if (!isMeaningful) return <Minus className="h-3 w-3" />;
    if (trendValue > 0) return <TrendingUp className="h-3 w-3" />;
    return <TrendingDown className="h-3 w-3" />;
  };

  const getTrendColor = () => {
    if (!trend || !hasBaseline) return "text-muted-foreground";
    if (!isMeaningful) return "text-muted-foreground";
    if (trendValue > 0) return "text-success";
    return "text-destructive";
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
    <Card className={cn("bg-card border border-border/90 shadow-sm transition-colors hover:border-primary/35 overflow-hidden", ACCENT_TOP_BAR[accentColor], cardBgColor, className)}>
      <CardContent className="pt-4 pb-3.5 px-4 sm:px-5 flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
          <div className="flex items-baseline gap-2 flex-wrap mt-1.5">
            <p className="text-2xl sm:text-[1.75rem] font-bold font-display tabular-nums text-foreground leading-none tracking-tight">{value}</p>
            {trend && hasBaseline && (
              <div
                className={cn(
                  "flex items-center gap-0.5 text-xs font-semibold whitespace-nowrap tabular-nums",
                  getTrendColor()
                )}
              >
                {getTrendIcon()}
                <span>{formatTrendValue()}</span>
              </div>
            )}
          </div>
          {trend && (
            <p className="text-xs text-muted-foreground/85 mt-1.5">
              {hasBaseline ? trend.label : "Geen vergelijkingsbasis"}
            </p>
          )}
        </div>
        <div className={cn("p-2 rounded-lg shrink-0", iconBgColor)}>
          {icon}
        </div>
      </CardContent>
    </Card>
  );
}
