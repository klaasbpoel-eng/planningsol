import { AlertTriangle, TrendingUp, TrendingDown, Sparkles, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { AnomalyResult } from "@/hooks/useAnomalyDetection";

interface AnomalyAlertBadgeProps {
  anomaly: AnomalyResult;
  compact?: boolean;
  className?: string;
}

export function AnomalyAlertBadge({ anomaly, compact = false, className }: AnomalyAlertBadgeProps) {
  if (!anomaly.isAnomaly) return null;

  const getIcon = () => {
    if (anomaly.type === "spike") {
      return <TrendingUp className="h-3 w-3" />;
    }
    if (anomaly.type === "drop") {
      return <TrendingDown className="h-3 w-3" />;
    }
    return <AlertTriangle className="h-3 w-3" />;
  };

  const getSeverityClasses = () => {
    switch (anomaly.severity) {
      case "high":
        return "bg-destructive/15 text-destructive border-destructive/30 animate-pulse";
      case "medium":
        return "bg-warning/15 text-warning border-warning/30";
      case "low":
        return "bg-sol-blue/10 text-sol-blue border-sol-blue/30 dark:bg-sol-sky/15 dark:text-sol-sky dark:border-sol-sky/30";
      default:
        return "bg-muted text-muted-foreground";
    }
  };

  const getLabel = () => {
    if (compact) {
      return anomaly.type === "spike" ? "↑" : anomaly.type === "drop" ? "↓" : "!";
    }
    switch (anomaly.type) {
      case "spike":
        return "Piek";
      case "drop":
        return "Daling";
      default:
        return "Ongewoon";
    }
  };

  const badge = (
    <Badge
      variant="outline"
      className={cn(
        "gap-1 text-xs font-medium transition-all",
        getSeverityClasses(),
        compact ? "px-1.5 py-0" : "px-2 py-0.5",
        className
      )}
    >
      {getIcon()}
      {!compact && <span>{getLabel()}</span>}
    </Badge>
  );

  if (!anomaly.message) return badge;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger asChild>{badge}</TooltipTrigger>
        <TooltipContent side="top" className="max-w-xs">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 text-warning shrink-0" />
            <div>
              <p className="font-medium text-sm">Anomalie gedetecteerd</p>
              <p className="text-xs text-muted-foreground mt-0.5">{anomaly.message}</p>
            </div>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface AnomalyAlertsPanelProps {
  anomalies: { label: string; detail?: string; result: AnomalyResult }[];
  className?: string;
  onInvestigate?: () => void;
}

export function AnomalyAlertsPanel({ anomalies, className, onInvestigate }: AnomalyAlertsPanelProps) {
  const activeAnomalies = anomalies.filter((a) => a.result.isAnomaly);

  if (activeAnomalies.length === 0) return null;

  const highSeverity = activeAnomalies.filter((a) => a.result.severity === "high");
  const mediumSeverity = activeAnomalies.filter((a) => a.result.severity === "medium");

  return (
    <div
      className={cn(
        "rounded-lg border p-3.5",
        highSeverity.length > 0
          ? "bg-destructive/5 border-destructive/20"
          : mediumSeverity.length > 0
          ? "bg-warning/5 border-warning/20"
          : "bg-sol-blue/5 border-sol-blue/20 dark:bg-sol-sky/10 dark:border-sol-sky/25",
        className
      )}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
        <span className="text-sm font-semibold text-foreground">Productie-anomalieën</span>
        <Badge variant="secondary" className="ml-auto text-xs tabular-nums">
          {activeAnomalies.length} {activeAnomalies.length === 1 ? "alert" : "alerts"}
        </Badge>
      </div>
      <p className="text-xs text-muted-foreground mb-2.5">
        Opvallende afwijking in de laatste 7 dagen vergeleken met het gemiddelde van de 7 weken ervoor.
      </p>
      <div className="space-y-1.5">
        {activeAnomalies.map((anomaly, index) => (
          <div
            key={index}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 bg-background/70 border border-border/60 rounded-md px-3 py-2"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="text-sm font-medium text-foreground break-words">
                {anomaly.label}
              </p>
              {anomaly.detail && (
                <p className="text-xs text-muted-foreground tabular-nums break-words">
                  {anomaly.detail}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-sm font-semibold tabular-nums text-foreground">
                {anomaly.result.percentDeviation > 0 ? "+" : ""}
                {anomaly.result.percentDeviation}%
              </span>
              <AnomalyAlertBadge anomaly={anomaly.result} />
            </div>
          </div>
        ))}
      </div>
      {onInvestigate && (
        <div className="mt-3 flex justify-stretch sm:justify-end">
          <Button
            variant="outline"
            size="default"
            onClick={onInvestigate}
            className="w-full sm:w-auto h-10 sm:h-8 text-sm sm:text-xs gap-1.5 min-h-[44px] sm:min-h-0"
          >
            Onderzoek in rapportage
            <ArrowRight className="h-4 w-4 sm:h-3 sm:w-3" />
          </Button>
        </div>
      )}
    </div>
  );
}
