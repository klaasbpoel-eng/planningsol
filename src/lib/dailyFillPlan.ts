import { computeFillPlan, type FillPlanProductInput, type FillPlanResult } from "./fillPlanning";
import {
  DEFAULT_INTERCHANGEABLE_CONFIG,
  type InterchangeableConfig,
} from "./fillPlanInterchangeable";
import type { LeadTimeConfig } from "./fillPlanLeadTime";
import type { MinStockMap } from "./fillPlanMinStock";
import { summarizeLocations } from "./fillPlanPresentation";
import type { DailyLocation } from "./dailyOverview";

// Dezelfde standaardmethode en buffer als Vulplanning; 15 werkdagen voor navigatie in Vandaag.
export function computeDailyFillPlan(
  inputs: FillPlanProductInput[],
  today: Date,
  minStockMap?: MinStockMap,
  leadTimeConfig?: LeadTimeConfig,
  interchangeableConfig: InterchangeableConfig = DEFAULT_INTERCHANGEABLE_CONFIG,
): FillPlanResult {
  return computeFillPlan(inputs, {
    horizonDays: 15,
    safetyBuffer: 0,
    safetyBufferMode: "units",
    method: "ewma_seasonal",
    today,
    minStockMap,
    leadTimeConfig,
    interchangeableConfig,
  });
}

export function dailyFillLocations(plan: FillPlanResult, day: string, location: DailyLocation) {
  if (!plan.fillPlanByDay.some((entry) => entry.date === day)) return [];
  return summarizeLocations(plan.fillPlan, day).filter((entry) => location === "Alle" || entry.location === location);
}

/** Alleen werkelijk te vullen dagen gelden als werkdag; vraag zonder vuladvies veroorzaakt geen sprong. */
export function dailyFillWorkDates(plan: FillPlanResult, location: DailyLocation): string[] {
  return plan.fillPlanByDay.filter((day) => dailyFillLocations(plan, day.date, location).some((entry) => entry.fill.cylinders > 0 || entry.fill.bundles > 0)).map((day) => day.date);
}

export function dailyFillLink(day: string, location: string): string {
  const params = new URLSearchParams({ tab: "vulplanning", vul_dag: day, vul_periode: "15", vul_weergave: "perDag" });
  if (location === "Emmen" || location === "Tilburg") params.set("vul_locatie", location);
  return `/productie?${params}`;
}