import { differenceInCalendarDays, endOfYear, startOfYear } from "date-fns";
import { calculatePercentageChange } from "./productionMetrics";

export function reportChange(current: number, previous: number): string {
  const change = calculatePercentageChange(current, previous);
  if (change === null) return "Geen basis";
  return `${change > 0 ? "+" : ""}${change.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`;
}

export function shareOfTotal(value: number, total: number): number | null {
  return total > 0 ? value / total * 100 : null;
}

export function targetProgress(value: number, target: number) {
  if (target <= 0) return null;
  const percentage = value / target * 100;
  return { percentage, barPercentage: Math.max(0, Math.min(100, percentage)) };
}

export function calendarYearProgress(date: Date) {
  const start = startOfYear(date);
  const elapsedDays = differenceInCalendarDays(date, start) + 1;
  const totalDays = differenceInCalendarDays(endOfYear(date), start) + 1;
  return { elapsedDays, totalDays, fraction: elapsedDays / totalDays };
}

export function splitSeriesName(name: string): [string, string] {
  const separator = name.lastIndexOf("_");
  return separator < 0 ? [name, ""] : [name.slice(0, separator), name.slice(separator + 1)];
}

/** De rapporten in het tabblad Rapportage. `sharedPeriod`: het rapport gebruikt de periode uit de rapportkop; anders heeft het een eigen jaar- of maandkeuze. */
export const REPORT_TABS = [
  { value: "overzicht", label: "Overzicht", sharedPeriod: true },
  { value: "maandrapport", label: "Maandrapport", sharedPeriod: false },
  { value: "jaarrapport", label: "Jaarrapport", sharedPeriod: false },
  { value: "jaarvergelijking", label: "Jaarvergelijking", sharedPeriod: false },
  { value: "locaties", label: "Locaties", sharedPeriod: false },
  { value: "producten", label: "Producten", sharedPeriod: false },
  { value: "klanten", label: "Klanten", sharedPeriod: true },
] as const;

export type ReportTabValue = (typeof REPORT_TABS)[number]["value"];

/** Rapport uit het webadres; een onbekende of ontbrekende naam opent het Overzicht. */
export function resolveReportTab(value: string | null | undefined): ReportTabValue {
  return REPORT_TABS.find((tab) => tab.value === value)?.value ?? "overzicht";
}

export function reportUsesSharedPeriod(value: ReportTabValue): boolean {
  return REPORT_TABS.find((tab) => tab.value === value)?.sharedPeriod ?? false;
}

/** Vaste grafiekkleuren voor alle rapporten, zodat een jaar of locatie overal dezelfde kleur heeft. */
export const REPORT_COLORS = {
  current: "hsl(var(--report-current))",
  previous: "hsl(var(--report-previous))",
  emmen: "hsl(var(--report-emmen))",
  tilburg: "hsl(var(--report-tilburg))",
  dryIce: "hsl(var(--dryice))",
  target: "hsl(var(--sol-coral))",
  up: "hsl(var(--success))",
  down: "hsl(var(--destructive))",
} as const;
