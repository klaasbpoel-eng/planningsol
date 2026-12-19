import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Edit2, Trash2, Repeat, Calendar, Package, CheckCircle2 } from "lucide-react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";

interface BaseOrderCardProps {
  id: string;
  customerName: string;
  scheduledDate: string;
  status: string;
  onStatusChange?: (id: string, status: string) => void;
  onEdit?: () => void;
  onDelete?: () => void;
  canEdit?: boolean;
  canDelete?: boolean;
  children: React.ReactNode;
  statusLabels?: Record<string, string>;
  isRecurring?: boolean;
  onQuickComplete?: () => void;
  quickActions?: React.ReactNode;
}

const defaultStatusLabels: Record<string, string> = {
  pending: "Gepland",
  in_progress: "Bezig",
  completed: "Voltooid",
  cancelled: "Geannuleerd",
};

const STATUS_STYLES: Record<string, { trigger: string; dot: string }> = {
  pending: {
    trigger: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800/60",
    dot: "bg-sky-500",
  },
  in_progress: {
    trigger: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800/60",
    dot: "bg-amber-500",
  },
  completed: {
    trigger: "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800/60",
    dot: "bg-emerald-500",
  },
  cancelled: {
    trigger: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800/60",
    dot: "bg-rose-500",
  },
};

export function MobileOrderCard({
  id,
  customerName,
  scheduledDate,
  status,
  onStatusChange,
  onEdit,
  onDelete,
  canEdit = false,
  canDelete = false,
  children,
  statusLabels = defaultStatusLabels,
  isRecurring = false,
  onQuickComplete,
  quickActions,
}: BaseOrderCardProps) {
  const getStatusVariant = (status: string): "default" | "secondary" | "destructive" | "outline" => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      pending: "secondary",
      in_progress: "default",
      completed: "outline",
      cancelled: "destructive",
    };
    return variants[status] || "secondary";
  };

  return (
    <Card className="glass-card">
      <CardContent className="p-4 space-y-3">
        {/* Header: Customer & Status */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <h4 className="font-medium truncate">{customerName}</h4>
              {isRecurring && (
                <Repeat className="h-3.5 w-3.5 text-cyan-500 flex-shrink-0" />
              )}
            </div>
            <div className="flex items-center gap-1 text-sm text-muted-foreground mt-1">
              <Calendar className="h-3.5 w-3.5" />
              {format(new Date(scheduledDate), "d MMM yyyy", { locale: nl })}
            </div>
          </div>
          
          {/* Status Badge or Select */}
          {canEdit && onStatusChange ? (
            <Select 
              value={status} 
              onValueChange={(v) => onStatusChange(id, v)}
            >
              <SelectTrigger
                aria-label={`Status voor ${customerName}`}
                className={cn(
                  "h-11 md:h-8 w-[124px] text-xs font-medium",
                  STATUS_STYLES[status]?.trigger
                )}
              >
                <span className="inline-flex items-center gap-1.5 truncate">
                  <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", STATUS_STYLES[status]?.dot || "bg-muted-foreground")} />
                  <SelectValue />
                </span>
              </SelectTrigger>
              <SelectContent className="bg-background border shadow-lg z-50">
                {Object.entries(statusLabels).map(([value, label]) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Badge
              variant={getStatusVariant(status)}
              className={cn("font-medium gap-1.5", STATUS_STYLES[status]?.trigger)}
            >
              <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", STATUS_STYLES[status]?.dot || "bg-muted-foreground")} />
              {statusLabels[status] || status}
            </Badge>
          )}
        </div>

        {/* Order Details (passed as children) */}
        <div className="grid grid-cols-2 gap-2 text-sm">
          {children}
        </div>

        {quickActions && (
          <div className="pt-1">
            {quickActions}
          </div>
        )}

        {/* Actions */}
        {(canEdit || canDelete || onQuickComplete) && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border/50">
            {canEdit && onQuickComplete && status !== "completed" && status !== "cancelled" && (
              <Button
                variant="outline"
                size="sm"
                className="h-11 md:h-9 mr-auto border-emerald-500/40 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
                onClick={onQuickComplete}
              >
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                Voltooid
              </Button>
            )}
            {canEdit && onEdit && (
              <Button 
                variant="ghost" 
                size="sm"
                className="h-11 md:h-9"
                onClick={onEdit}
              >
                <Edit2 className="h-4 w-4 mr-1" />
                Bewerken
              </Button>
            )}
            {canDelete && onDelete && (
              <Button 
                variant="ghost" 
                size="sm"
                className="h-11 md:h-9 text-destructive hover:text-destructive"
                onClick={onDelete}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Verwijderen
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Helper component for order detail items
interface OrderDetailProps {
  label: string;
  value: React.ReactNode;
  className?: string;
}

export function OrderDetail({ label, value, className }: OrderDetailProps) {
  return (
    <div className={cn("space-y-0.5", className)}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
