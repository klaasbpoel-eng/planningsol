/** Toolbox validity rules shared by the logbook, the per-employee overview and the Beheer overview. */
export type CompletionState = "valid" | "warning" | "expired";
export type GapState = "missing" | "expired" | "warning";

export interface ToolboxLike {
  id: string;
  title: string;
  validity_months?: number | null;
  is_mandatory?: boolean | null;
  status?: string | null;
}

export interface CompletionLike {
  user_id: string;
  toolbox_id: string;
  completed_at: string;
}

export interface ToolboxGap {
  userId: string;
  toolboxId: string;
  toolboxTitle: string;
  state: GapState;
  /** Day the last completion stops or stopped being valid; null when never completed. */
  validUntil: string | null;
}

/** Day (yyyy-MM-dd) a completion stays valid until; 12 months when the toolbox sets nothing. */
export function validUntil(completedAt: string, validityMonths?: number | null): string {
  const date = new Date(completedAt);
  date.setMonth(date.getMonth() + (validityMonths || 12));
  return date.toISOString().slice(0, 10);
}

/** Expired after the validity period, "warning" during its last month. */
export function completionState(completedAt: string, validityMonths: number | null | undefined, now: Date): CompletionState {
  const end = new Date(completedAt);
  end.setMonth(end.getMonth() + (validityMonths || 12));
  if (end.getTime() < now.getTime()) return "expired";
  const warn = new Date(end);
  warn.setMonth(warn.getMonth() - 1);
  return warn.getTime() < now.getTime() ? "warning" : "valid";
}

/**
 * What each person still has to do: every mandatory, published toolbox that was never completed,
 * has expired or expires within a month. Only the most recent completion per toolbox counts.
 */
export function toolboxGaps(userIds: string[], toolboxes: ToolboxLike[], completions: CompletionLike[], now: Date): ToolboxGap[] {
  const required = toolboxes.filter((t) => t.is_mandatory && t.status === "published");
  const latest = new Map<string, string>();
  for (const c of completions) {
    const key = `${c.user_id}|${c.toolbox_id}`;
    const current = latest.get(key);
    if (!current || c.completed_at > current) latest.set(key, c.completed_at);
  }
  const gaps: ToolboxGap[] = [];
  for (const userId of userIds) {
    for (const toolbox of required) {
      const completedAt = latest.get(`${userId}|${toolbox.id}`);
      if (!completedAt) {
        gaps.push({ userId, toolboxId: toolbox.id, toolboxTitle: toolbox.title, state: "missing", validUntil: null });
        continue;
      }
      const state = completionState(completedAt, toolbox.validity_months, now);
      if (state !== "valid") {
        gaps.push({ userId, toolboxId: toolbox.id, toolboxTitle: toolbox.title, state, validUntil: validUntil(completedAt, toolbox.validity_months) });
      }
    }
  }
  return gaps;
}

export const GAP_LABEL: Record<GapState, string> = { missing: "Nog niet gevolgd", expired: "Verlopen", warning: "Verloopt binnen een maand" };
