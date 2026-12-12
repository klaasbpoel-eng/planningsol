/** Saved task views in Beheer: one definition for the list, its counters and the overview. */
export type TaskView = "alle" | "te-laat" | "deze-week" | "niet-toegewezen";

export interface TaskLike {
  due_date: string;
  status: string;
  assigned_to: string | null;
}

export const TASK_VIEWS: { value: TaskView; label: string }[] = [
  { value: "alle", label: "Alle taken" },
  { value: "te-laat", label: "Te laat" },
  { value: "deze-week", label: "Deze week" },
  { value: "niet-toegewezen", label: "Niet toegewezen" },
];

/** Monday and Sunday (yyyy-MM-dd) of the ISO week that holds the given day. */
export function weekRange(today: string): { start: string; end: string } {
  const date = new Date(`${today}T12:00:00Z`);
  const offset = (date.getUTCDay() + 6) % 7;
  const start = new Date(date.getTime() - offset * 86_400_000);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** Open task whose date lies before today. */
export const isOverdue = (task: TaskLike, today: string) => task.status !== "completed" && task.due_date.slice(0, 10) < today;

export function matchesTaskView(task: TaskLike, view: TaskView, today: string): boolean {
  const open = task.status !== "completed";
  switch (view) {
    case "te-laat":
      return isOverdue(task, today);
    case "deze-week": {
      const { start, end } = weekRange(today);
      const day = task.due_date.slice(0, 10);
      return open && day >= start && day <= end;
    }
    case "niet-toegewezen":
      return open && !task.assigned_to;
    default:
      return true;
  }
}

export function taskViewCounts(tasks: TaskLike[], today: string): Record<TaskView, number> {
  const counts: Record<TaskView, number> = { alle: tasks.length, "te-laat": 0, "deze-week": 0, "niet-toegewezen": 0 };
  for (const task of tasks) {
    for (const view of ["te-laat", "deze-week", "niet-toegewezen"] as const) {
      if (matchesTaskView(task, view, today)) counts[view] += 1;
    }
  }
  return counts;
}
