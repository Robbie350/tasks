// Registry filters: shared by the server (queries) and the browser (the filter form).
import type { TaskPriority } from "@/lib/types";

export const ARCHIVE_PAGE_SIZE = 50;
export const SORTS = ["finished_desc", "finished_asc", "due_asc", "number_desc", "number_asc", "title"] as const;
export type ArchiveSort = (typeof SORTS)[number];

/**
 * open = not finished (default), done = finished, all = everything; the rest
 * are execution statuses (see lib/execution.ts).
 */
export const SCOPES = ["open", "done", "all", "on_time", "late", "in_progress", "due_soon", "overdue"] as const;
export type ArchiveScope = (typeof SCOPES)[number];
/** Scopes that only contain finished tasks (their dates filter the finish date). */
export const FINISHED_SCOPES: ArchiveScope[] = ["done", "on_time", "late"];

export type ArchiveQuery = {
  /** Title, description, #number, or the name of someone on the task. */
  q: string;
  scope: ArchiveScope;
  person: string;
  department: string;
  basis: string;
  /** Who created the task: everyone, managers or specialists. */
  creator: "" | "managers" | "specialists";
  priority: TaskPriority | "";
  label: string;
  from: string; // YYYY-MM-DD
  to: string;
  sort: ArchiveSort;
  page: number;
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** Read and clean the archive filters from the URL. */
export function parseArchiveQuery(sp: Record<string, string | string[] | undefined>): ArchiveQuery {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) ?? "";
  const sort = one("sort") as ArchiveSort;
  const scope = one("scope") as ArchiveScope;
  const priority = one("priority");
  return {
    q: one("q").trim().slice(0, 100),
    // "overdue=1" is the old "Overdue only" link.
    scope: SCOPES.includes(scope) ? scope : one("overdue") === "1" ? "overdue" : "open",
    person: UUID.test(one("person")) ? one("person") : "",
    department: UUID.test(one("department")) ? one("department") : "",
    basis: UUID.test(one("basis")) ? one("basis") : "",
    creator: one("creator") === "managers" || one("creator") === "specialists" ? (one("creator") as "managers" | "specialists") : "",
    priority: priority === "low" || priority === "medium" || priority === "high" ? priority : "",
    label: UUID.test(one("label")) ? one("label") : "",
    from: DATE.test(one("from")) ? one("from") : "",
    to: DATE.test(one("to")) ? one("to") : "",
    sort: SORTS.includes(sort) ? sort : "finished_desc",
    page: Math.max(1, Math.min(10000, Number.parseInt(one("page"), 10) || 1)),
  };
}
