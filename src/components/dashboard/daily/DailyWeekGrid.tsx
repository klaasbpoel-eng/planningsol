import { cn } from "@/lib/utils";
import {
  dryIceKg, isOpenStatus, sliceDay, splitLongList, taskTitle,
  type BacklogTable, type DailyData, type DailyKind,
} from "@/lib/dailyOverview";
import { KIND_META, dayLabel } from "./DailyCards";

interface CellItem { id: string; table?: BacklogTable; text: string; status?: string }

function cellItems(kind: DailyKind, data: DailyData): CellItem[] {
  if (kind === "ambulance") return data.ambulance.map((o) => ({ id: o.id, table: "ambulance_trips", status: o.status, text: `Rit · ${o.ambulance_trip_customers?.length ?? 0} klanten` }));
  if (kind === "droogijs") return data.dryIce.map((o) => ({ id: o.id, table: "dry_ice_orders", status: o.status, text: `${o.customer_name} · ${o.quantity_kg} kg` }));
  if (kind === "taken") return data.tasks.map((t) => ({ id: t.id, table: "tasks", status: t.status, text: taskTitle(t) }));
  return data.timeOff.map((t) => ({ id: t.id, text: t.profiles?.full_name || "Medewerker" }));
}

function cellSummary(kind: DailyKind, data: DailyData, items: CellItem[]): string {
  const open = items.filter((i) => i.status && isOpenStatus(i.status)).length;
  const openText = kind !== "afwezig" && items.length > 0 ? ` · ${open} open` : "";
  if (kind === "droogijs") return `${dryIceKg(data.dryIce)} kg${openText}`;
  return `${items.length}${openText}`;
}

const KINDS: DailyKind[] = ["ambulance", "droogijs", "taken", "afwezig"];

/** Week in één oogopslag: dagen als kolommen, soorten werk als rijen. */
export function DailyWeekGrid({ days, data, today, onOpenDay, onOpenItem, printing }: {
  days: string[]; data: DailyData; today: string; onOpenDay: (day: string) => void;
  onOpenItem: (table: BacklogTable, id: string) => void; printing?: boolean;
}) {
  const perDay = days.map((day) => sliceDay(data, day));
  const rows = KINDS.filter((kind) => perDay.some((d) => cellItems(kind, d).length > 0));
  if (rows.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-md border">
      <table className="daily-week-grid w-full min-w-[720px] table-fixed border-collapse text-sm">
        <thead>
          <tr className="bg-muted/60">
            <th scope="col" className="w-28 border-b p-2 text-left text-xs font-medium text-muted-foreground">Soort werk</th>
            {days.map((day) => (
              <th key={day} scope="col" className={cn("border-b border-l p-0 text-left", day === today && "bg-primary/10")}>
                <button type="button" onClick={() => onOpenDay(day)} className="w-full p-2 text-left hover:bg-muted" aria-label={`${dayLabel(day)} openen`}>
                  <span className="block text-sm font-semibold first-letter:uppercase">{dayLabel(day, "EEEE")}</span>
                  <span className="block text-xs font-normal text-muted-foreground">{dayLabel(day, "d MMM")}{day === today ? " · vandaag" : ""}</span>
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((kind) => {
            const meta = KIND_META[kind];
            const Icon = meta.icon;
            return (
              <tr key={kind} className="align-top">
                <th scope="row" className="border-b p-2 text-left font-semibold">
                  <span className="flex items-center gap-1.5"><Icon className={cn("h-4 w-4 shrink-0", meta.text)} />{meta.label}</span>
                </th>
                {perDay.map((dayData, index) => {
                  const items = cellItems(kind, dayData);
                  const { shown, hidden } = printing ? { shown: items, hidden: 0 } : splitLongList(items, 4);
                  return (
                    <td key={days[index]} className={cn("border-b border-l p-2", days[index] === today && "bg-primary/5")}>
                      {items.length === 0 ? <span className="text-muted-foreground">–</span> : (
                        <>
                          <p className="font-semibold tabular-nums">{cellSummary(kind, dayData, items)}</p>
                          <ul className="mt-1 space-y-0.5">
                            {shown.map((item) => (
                              <li key={item.id} className="text-xs">
                                {item.table ? (
                                  <button
                                    type="button"
                                    onClick={() => onOpenItem(item.table!, item.id)}
                                    className={cn("w-full truncate text-left hover:text-primary hover:underline print:whitespace-normal", item.status && !isOpenStatus(item.status) && "text-muted-foreground line-through")}
                                  >
                                    {item.text}
                                  </button>
                                ) : <span className="block truncate text-muted-foreground">{item.text}</span>}
                              </li>
                            ))}
                          </ul>
                          {hidden > 0 && (
                            <button type="button" onClick={() => onOpenDay(days[index])} className="mt-1 text-xs font-medium text-primary hover:underline">+{hidden} meer</button>
                          )}
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
