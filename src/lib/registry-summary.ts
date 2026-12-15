// Numbers for the Registry summary (cards, charts, important issues).
// Pure: the page computes it on the server and sends only the result.
import { EXECUTION_STATES, daysLeft, executionState, type ExecutionState } from "@/lib/execution";
import type { Task } from "@/lib/types";

export type StateCounts = Record<ExecutionState, number>;

export type IssueTask = Pick<Task, "id" | "number" | "title" | "due_date" | "priority" | "problem" | "assignee_ids" | "status"> & {
  state: ExecutionState;
  daysLeft: number | null;
};

export type RegistrySummary = {
  total: number;
  counts: StateCounts;
  done: number;
  open: number;
  /** Share of finished tasks finished on time, 0-100; null when nothing is finished. */
  discipline: number | null;
  /** Per person (people on tasks), most tasks first. */
  people: { id: string; counts: StateCounts; total: number }[];
  /** Overdue, due within 7 days, or with a problem; most urgent first. */
  issues: IssueTask[];
  issuesTotal: number;
};

const zero = (): StateCounts => ({ on_time: 0, late: 0, in_progress: 0, due_soon: 0, overdue: 0 });
const URGENCY: Record<ExecutionState, number> = { overdue: 0, due_soon: 1, in_progress: 2, late: 3, on_time: 4 };

export function summarize(tasks: Task[], today: string, maxIssues = 6): RegistrySummary {
  const counts = zero();
  const perPerson = new Map<string, StateCounts>();
  const issues: IssueTask[] = [];

  for (const task of tasks) {
    const state = executionState(task, today);
    counts[state]++;
    for (const id of task.assignee_ids) {
      const c = perPerson.get(id) ?? zero();
      c[state]++;
      perPerson.set(id, c);
    }
    if (task.status !== "done" && (state === "overdue" || state === "due_soon" || task.problem)) {
      issues.push({
        id: task.id,
        number: task.number,
        title: task.title,
        due_date: task.due_date,
        priority: task.priority,
        problem: task.problem,
        assignee_ids: task.assignee_ids,
        status: task.status,
        state,
        daysLeft: daysLeft(task, today),
      });
    }
  }

  issues.sort(
    (a, b) =>
      URGENCY[a.state] - URGENCY[b.state] ||
      (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") ||
      (b.number ?? 0) - (a.number ?? 0)
  );

  const done = counts.on_time + counts.late;
  const sum = (c: StateCounts) => EXECUTION_STATES.reduce((n, s) => n + c[s], 0);
  return {
    total: tasks.length,
    counts,
    done,
    open: tasks.length - done,
    discipline: done > 0 ? Math.round((counts.on_time / done) * 100) : null,
    people: [...perPerson.entries()]
      .map(([id, c]) => ({ id, counts: c, total: sum(c) }))
      .sort((a, b) => b.total - a.total),
    issues: issues.slice(0, maxIssues),
    issuesTotal: issues.length,
  };
}
