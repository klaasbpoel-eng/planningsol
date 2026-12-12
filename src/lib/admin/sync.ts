/** Reads the state of a synchronisation task from the row the desktop sync app stores. */
export interface SyncTaskState {
  name: string;
  active: boolean;
  intervalMinutes: number;
  lastSync: string | null;
  /** Scheduled, active and silent for more than twice its interval (at least an hour). */
  overdue: boolean;
}

export function syncTaskState(row: { name?: string | null; updated_at?: string | null; query_data?: Record<string, unknown> | null }, now: Date): SyncTaskState {
  const q = (row.query_data ?? {}) as Record<string, unknown>;
  const interval = Number(q.autoSyncInterval ?? q.intervalMinutes ?? 0);
  const intervalMinutes = Number.isFinite(interval) ? interval : 0;
  const active = q.isPaused !== undefined ? !q.isPaused : q.enabled !== false;
  const lastSync = (q.lastSyncTime as string | undefined) || row.updated_at || null;
  const limitMs = Math.max(intervalMinutes * 2, 60) * 60_000;
  const overdue = active && intervalMinutes > 0 && (!lastSync || now.getTime() - Date.parse(lastSync) > limitMs);
  return { name: row.name || (q.name as string) || "Naamloos", active, intervalMinutes, lastSync, overdue };
}
