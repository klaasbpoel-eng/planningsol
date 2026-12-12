/** Shared leave rules for Beheer: day counts, overlap, balances and daily staffing. */

export interface LeaveRequestLike {
  id: string;
  profile_id?: string | null;
  user_id?: string | null;
  start_date: string;
  end_date: string;
  status: string;
  day_part?: string | null;
}

export interface LeaveBalanceLike {
  annual_allowance: number;
  carried_over: number;
  used_days: number;
}

export type RequestStatusTab = "pending" | "approved" | "rejected" | "all";

const DAY_MS = 24 * 60 * 60 * 1000;
const toUtc = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);

/** Calendar days of a request; a single-day morning or afternoon counts as half a day. */
export function requestDays(request: Pick<LeaveRequestLike, "start_date" | "end_date" | "day_part">): number {
  const days = Math.round((toUtc(request.end_date) - toUtc(request.start_date)) / DAY_MS) + 1;
  if (days === 1 && request.day_part && request.day_part !== "full_day") return 0.5;
  return Math.max(days, 0);
}

export function formatDays(days: number): string {
  const text = days.toLocaleString("nl-NL", { maximumFractionDigits: 1 });
  return `${text} ${days === 1 ? "dag" : "dagen"}`;
}

/** Days left this year: allowance plus carried over minus used. */
export function remainingBalance(balance: LeaveBalanceLike): number {
  return balance.annual_allowance + balance.carried_over - balance.used_days;
}

const personKey = (request: LeaveRequestLike) => request.profile_id ?? request.user_id ?? request.id;

/** Requests of other people (not rejected) whose period overlaps the given request. */
export function overlappingAbsences<T extends LeaveRequestLike>(request: LeaveRequestLike, all: T[]): T[] {
  const me = personKey(request);
  return all.filter(
    (other) =>
      other.id !== request.id &&
      other.status !== "rejected" &&
      personKey(other) !== me &&
      other.start_date.slice(0, 10) <= request.end_date.slice(0, 10) &&
      other.end_date.slice(0, 10) >= request.start_date.slice(0, 10)
  );
}

export function statusCounts(requests: Pick<LeaveRequestLike, "status">[]): Record<RequestStatusTab, number> {
  const counts: Record<RequestStatusTab, number> = { pending: 0, approved: 0, rejected: 0, all: requests.length };
  for (const request of requests) {
    if (request.status === "pending" || request.status === "approved" || request.status === "rejected") counts[request.status] += 1;
  }
  return counts;
}

/** Requests (not rejected) that cover the given day (yyyy-MM-dd). */
export function absentOn<T extends LeaveRequestLike>(day: string, requests: T[]): T[] {
  return requests.filter(
    (request) => request.status !== "rejected" && request.start_date.slice(0, 10) <= day && request.end_date.slice(0, 10) >= day
  );
}

export interface DayStaffing {
  absent: number;
  total: number;
  /** True when at least half of the team is absent. */
  low: boolean;
}

/** How many of the given employees are absent on a day; each person counts once. */
export function dayStaffing(day: string, requests: LeaveRequestLike[], employeeIds: string[]): DayStaffing {
  const team = new Set(employeeIds);
  const absentPeople = new Set(
    absentOn(day, requests)
      .map((request) => request.profile_id)
      .filter((id): id is string => Boolean(id) && team.has(id as string))
  );
  const total = team.size;
  const absent = absentPeople.size;
  return { absent, total, low: total > 0 && absent * 2 >= total };
}
