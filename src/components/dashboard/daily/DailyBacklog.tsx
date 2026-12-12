import { AlertTriangle, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BacklogItem, BacklogTable } from "@/lib/dailyOverview";
import { KIND_META, dayLabel } from "./DailyCards";

/** Werk dat is blijven liggen: blijft bovenaan staan tot het is afgerond of verplaatst. */
export function DailyBacklog({ items, today, open, onToggle, canMove, busyId, onComplete, onMove, onOpen }: {
  items: BacklogItem[]; today: string; open: boolean; onToggle: () => void; canMove: boolean; busyId: string | null;
  onComplete: (item: BacklogItem) => void; onMove: (item: BacklogItem) => void; onOpen: (table: BacklogTable, id: string) => void;
}) {
  if (items.length === 0) return null;
  const fromToday = items.filter((i) => i.day === today).length;
  const earlier = items.length - fromToday;
  const title = earlier > 0 ? "Nog open van eerdere dagen" : "Nog open na werktijd";
  return (
    <section id="achterstand" className="rounded-md border border-destructive/40 bg-destructive/5 print:hidden" aria-label={title}>
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left">
        <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
        <span className="text-sm font-semibold text-destructive">{title}: {items.length}</span>
        {earlier > 0 && fromToday > 0 && <span className="text-xs text-muted-foreground">waarvan {fromToday} van vandaag</span>}
        <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
      </button>
      {open && (
        <ul className="divide-y border-t bg-card">
          {items.map((item) => {
            const meta = KIND_META[item.kind];
            const Icon = meta.icon;
            return (
              <li key={`${item.table}-${item.id}`} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center">
                <button type="button" onClick={() => onOpen(item.table, item.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-primary">
                  <Icon className={cn("h-4 w-4 shrink-0", meta.text)} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{item.title}{item.detail && <span className="font-normal text-muted-foreground"> · {item.detail}</span>}</span>
                    <span className="block text-xs text-muted-foreground first-letter:uppercase">{item.day === today ? "Vandaag" : dayLabel(item.day, "EEEE d MMMM")}</span>
                  </span>
                </button>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="outline" className="h-9" disabled={busyId === item.id} onClick={() => onComplete(item)}>Afronden</Button>
                  {canMove && item.day !== today && (
                    <Button size="sm" variant="outline" className="h-9" disabled={busyId === item.id} onClick={() => onMove(item)}>Naar vandaag</Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
