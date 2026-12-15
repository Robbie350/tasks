// Execution status (ижро ҳолати) of a task, as shown in the Registry and its
// export. Dates are compared in the team's time zone (Uzbekistan), so "today"
// and "finished on time" don't depend on where the server runs.
import type { Task } from "@/lib/types";

export const TEAM_TIME_ZONE = "Asia/Tashkent";
/** "Due soon" = due within this many days (today included). */
export const DUE_SOON_DAYS = 7;

export const EXECUTION_STATES = ["on_time", "late", "in_progress", "due_soon", "overdue"] as const;
export type ExecutionState = (typeof EXECUTION_STATES)[number];

/** YYYY-MM-DD of a moment, in the team's time zone. */
export function teamDay(at: Date | string = new Date()) {
  return new Date(at).toLocaleDateString("en-CA", { timeZone: TEAM_TIME_ZONE });
}

/** YYYY-MM-DD plus n days. */
export function addDays(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (both YYYY-MM-DD); negative when b is before a. */
export function daysBetween(a: string, b: string) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);
}

type StateInput = Pick<Task, "status" | "due_date" | "done_at">;

export function executionState(task: StateInput, today: string): ExecutionState {
  if (task.status === "done") {
    if (!task.due_date || !task.done_at) return "on_time";
    return teamDay(task.done_at) > task.due_date ? "late" : "on_time";
  }
  if (!task.due_date) return "in_progress";
  if (task.due_date < today) return "overdue";
  if (task.due_date <= addDays(today, DUE_SOON_DAYS)) return "due_soon";
  return "in_progress";
}

/** Days until the due date for open tasks (negative = overdue); null when done or no due date. */
export function daysLeft(task: StateInput, today: string): number | null {
  if (task.status === "done" || !task.due_date) return null;
  return daysBetween(today, task.due_date);
}

/** YYYY-MM-DD (or an ISO time) as dd.mm.yyyy. */
export function formatDMY(date: string | null | undefined) {
  if (!date) return "";
  const [y, m, d] = (date.length > 10 ? teamDay(date) : date).split("-");
  return `${d}.${m}.${y}`;
}
