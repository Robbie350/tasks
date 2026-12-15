import "server-only";
import { createClient } from "@/lib/supabase/server";
import {
  ARCHIVE_AFTER_DAYS,
  STAGE_ORDER,
  type BoardColumn,
  type Person,
  type Task,
  type TaskPriority,
  type TaskBasis,
  type TaskStatus,
  type TeamLabel,
} from "@/lib/types";

type TaskRow = Omit<
  Task,
  | "number"
  | "assignee_ids"
  | "notes_count"
  | "label_ids"
  | "done_at"
  | "checklist"
  | "attachments_count"
  | "column_id"
  | "basis_id"
  | "problem"
  | "problem_by"
  | "problem_at"
> & {
  basis_id?: string | null;
  problem?: string | null;
  problem_by?: string | null;
  problem_at?: string | null;
  column_id?: string | null;
  number?: number | null;
  task_assignees: { user_id: string }[];
  task_notes: { count: number }[];
  task_attachments?: { count: number }[];
  checklist?: Task["checklist"] | null;
  label_ids?: string[] | null;
  done_at?: string | null;
};

// "*" takes every task column that exists, so columns from a newer script
// (basis, problem...) simply appear once it has been run.
export const TASK_COLUMNS = "*, task_assignees(user_id), task_notes(count), task_attachments(count)";

/** The original columns (steps 4-6). Used when newer database scripts haven't been run yet. */
export const BASE_TASK_COLUMNS =
  "id, title, description, status, priority, due_date, position, created_by, created_at, task_assignees(user_id), task_notes(count)";

/** True when a query failed because a column / table from a newer script is missing. */
export function isMissingSchema(error: { code?: string; message?: string } | null | undefined) {
  if (!error) return false;
  return (
    error.code === "42703" || // undefined column
    error.code === "42P01" || // undefined table
    error.code === "PGRST200" || // relationship not found
    error.code === "PGRST204" || // column not found
    /does not exist|could not find/i.test(error.message ?? "")
  );
}

export function toTask({ task_assignees, task_notes, task_attachments, ...t }: TaskRow): Task {
  return {
    ...t,
    status: t.status as TaskStatus,
    priority: t.priority as TaskPriority,
    assignee_ids: task_assignees.map((a) => a.user_id),
    notes_count: task_notes[0]?.count ?? 0,
    label_ids: t.label_ids ?? [],
    done_at: t.done_at ?? null,
    checklist: Array.isArray(t.checklist) ? t.checklist : [],
    attachments_count: task_attachments?.[0]?.count ?? 0,
    column_id: t.column_id ?? null,
    number: t.number ?? null,
    basis_id: t.basis_id ?? null,
    problem: t.problem ?? null,
    problem_by: t.problem_by ?? null,
    problem_at: t.problem_at ?? null,
  };
}

export function archiveCutoff() {
  return new Date(Date.now() - ARCHIVE_AFTER_DAYS * 86400e3).toISOString();
}

/** Everything the board screen needs, read with the user's own session (RLS applies). */
export async function getBoardData(): Promise<{
  tasks: Task[];
  people: Person[];
  labels: TeamLabel[];
  unreadTaskIds: string[];
  archivedCount: number;
  columns: BoardColumn[];
  /** null before script 0019: no basis field anywhere. */
  bases: TaskBasis[] | null;
}> {
  const supabase = await createClient();
  const cutoff = archiveCutoff();

  const [firstTasksRes, peopleRes, unreadRes, labelsRes, archivedRes, columnsRes, basesRes] = await Promise.all([
    supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      // Old Done tasks are archived: kept, just not loaded by default.
      .or(`status.neq.done,done_at.is.null,done_at.gte.${cutoff}`)
      .order("position")
      .returns<TaskRow[]>(),
    supabase
      .from("profiles")
      .select("id, full_name, role, is_active, avatar_url")
      .order("full_name")
      .returns<Person[]>(),
    // RLS returns only the signed-in user's own notifications.
    supabase.from("notifications").select("task_id").eq("is_read", false),
    supabase.from("task_labels").select("id, name, color").order("name").returns<TeamLabel[]>(),
    supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("status", "done")
      .lt("done_at", cutoff),
    supabase.from("board_columns").select("id, stage, title, position, is_builtin").returns<BoardColumn[]>(),
    supabase.from("task_bases").select("id, name").order("name").returns<TaskBasis[]>(),
  ]);

  // If a newer database script hasn't been run, fall back to the basic columns
  // so the board still works (without numbers, labels, steps...).
  const tasksRes = isMissingSchema(firstTasksRes.error)
    ? await supabase.from("tasks").select(BASE_TASK_COLUMNS).order("position").returns<TaskRow[]>()
    : firstTasksRes;
  if (isMissingSchema(firstTasksRes.error)) {
    console.warn("Board: falling back to basic task columns. Run the latest supabase/migrations scripts.", firstTasksRes.error?.message);
  }
  if (tasksRes.error) throw new Error(`Couldn't load tasks: ${tasksRes.error.message}`);
  if (peopleRes.error) throw new Error(`Couldn't load people: ${peopleRes.error.message}`);

  const unreadTaskIds = [...new Set((unreadRes.data ?? []).map((n) => n.task_id as string))];

  return {
    tasks: (tasksRes.data ?? []).map(toTask),
    people: peopleRes.data ?? [],
    labels: labelsRes.error ? [] : (labelsRes.data ?? []),
    unreadTaskIds,
    archivedCount: archivedRes.count ?? 0,
    bases: basesRes.error ? null : (basesRes.data ?? []),
    columns: sortColumns(
      columnsRes.error || !columnsRes.data?.length
        ? // Before the columns script runs: one built-in column per stage.
          STAGE_ORDER.map((stage) => ({ id: `builtin-${stage}`, stage, title: null, position: 0, is_builtin: true }))
        : columnsRes.data
    ),
  };
}

export function sortColumns(columns: BoardColumn[]) {
  return [...columns].sort(
    (a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage) || a.position - b.position
  );
}

/** Done tasks older than the archive cutoff, newest first. */
export async function getArchivedTasks(limit = 200): Promise<Task[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("tasks")
    .select(TASK_COLUMNS)
    .eq("status", "done")
    .lt("done_at", archiveCutoff())
    .order("done_at", { ascending: false })
    .limit(limit)
    .returns<TaskRow[]>();
  if (error) throw new Error(error.message);
  return (data ?? []).map(toTask);
}
