import "server-only";
import { createClient } from "@/lib/supabase/server";
import { TASK_COLUMNS, isMissingSchema, toTask } from "@/lib/board";
import { DUE_SOON_DAYS, addDays, teamDay } from "@/lib/execution";
import type { Task } from "@/lib/types";

import {
  ARCHIVE_PAGE_SIZE,
  FINISHED_SCOPES,
  type ArchiveQuery,
} from "@/lib/archive-query";

export * from "@/lib/archive-query";

/**
 * Searches every task in the database (RLS: active users only), not just the
 * ones on the board. "#12" or "12" finds task number 12.
 */
export async function queryArchive(
  query: ArchiveQuery,
  opts: { limit?: number; offset?: number; client?: Awaited<ReturnType<typeof createClient>> } = {}
): Promise<{ tasks: Task[]; total: number; error?: string }> {
  // The client can be passed in for tests; normally it's the user's own session.
  const supabase = opts.client ?? (await createClient());
  const limit = opts.limit ?? ARCHIVE_PAGE_SIZE;
  const offset = opts.offset ?? (query.page - 1) * ARCHIVE_PAGE_SIZE;

  // Tasks a person is on, or anyone in a department is on (kept as separate
  // lookups so each task still lists everyone on it).
  const taskIdsOf = async (userIds: string[]) => {
    if (userIds.length === 0) return [];
    const { data } = await supabase.from("task_assignees").select("task_id").in("user_id", userIds);
    return [...new Set((data ?? []).map((r) => r.task_id as string))];
  };
  let onlyTaskIds: string[] | null = null;
  const narrow = (ids: string[]) => {
    onlyTaskIds = onlyTaskIds === null ? ids : onlyTaskIds.filter((id) => ids.includes(id));
  };
  if (query.person) narrow(await taskIdsOf([query.person]));
  if (query.department) {
    const { data, error } = await supabase.from("profiles").select("id").eq("department_id", query.department);
    if (error) return { tasks: [], total: 0, error: error.message };
    narrow(await taskIdsOf((data ?? []).map((p) => p.id as string)));
  }
  if (onlyTaskIds !== null && (onlyTaskIds as string[]).length === 0) return { tasks: [], total: 0 };

  // Tasks created by managers, or by specialists.
  let creatorIds: string[] | null = null;
  if (query.creator) {
    const role = query.creator === "managers" ? "manager" : "specialist";
    const { data, error } = await supabase.from("profiles").select("id").eq("role", role);
    if (error) return { tasks: [], total: 0, error: error.message };
    creatorIds = (data ?? []).map((p) => p.id as string);
    if (creatorIds.length === 0) return { tasks: [], total: 0 };
  }

  // Search also finds tasks of people whose name matches.
  let nameTaskIds: string[] = [];
  const numberMatch = query.q.match(/^#?(\d{1,9})$/);
  // Escape characters that have meaning in PostgREST filters and LIKE patterns.
  const safe = query.q.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()"]/g, " ");
  if (query.q && !numberMatch) {
    const { data } = await supabase.from("profiles").select("id").ilike("full_name", `%${safe}%`);
    nameTaskIds = (await taskIdsOf((data ?? []).map((p) => p.id as string))).slice(0, 500);
  }

  let req = supabase.from("tasks").select(TASK_COLUMNS, { count: "exact" });

  const today = teamDay();
  const soon = addDays(today, DUE_SOON_DAYS);
  if (numberMatch) {
    req = req.eq("number", Number(numberMatch[1])); // a number finds that task in any column
  } else {
    switch (query.scope) {
      case "open":
        req = req.neq("status", "done");
        break;
      case "done":
        req = req.eq("status", "done");
        break;
      case "on_time":
        req = req.eq("status", "done").eq("finished_late", false);
        break;
      case "late":
        req = req.eq("status", "done").eq("finished_late", true);
        break;
      case "overdue":
        req = req.neq("status", "done").lt("due_date", today);
        break;
      case "due_soon":
        req = req.neq("status", "done").gte("due_date", today).lte("due_date", soon);
        break;
      case "in_progress":
        req = req.neq("status", "done").or(`due_date.is.null,due_date.gt.${soon}`);
        break;
    }
    if (query.q) {
      req = req.or(
        [`title.ilike.*${safe}*`, `description.ilike.*${safe}*`, ...(nameTaskIds.length ? [`id.in.(${nameTaskIds.join(",")})`] : [])].join(",")
      );
    }
  }
  if (onlyTaskIds !== null) req = req.in("id", onlyTaskIds);
  if (query.priority) req = req.eq("priority", query.priority);
  if (query.basis) req = req.eq("basis_id", query.basis);
  if (creatorIds) req = req.in("created_by", creatorIds);
  if (query.label) req = req.contains("label_ids", [query.label]);
  // Date range applies to the finish date (or creation date when showing all tasks).
  const dateField = FINISHED_SCOPES.includes(query.scope) ? "done_at" : "created_at";
  if (query.from) req = req.gte(dateField, `${query.from}T00:00:00`);
  if (query.to) req = req.lte(dateField, `${query.to}T23:59:59.999`);

  switch (query.sort) {
    case "due_asc":
      req = req.order("due_date", { ascending: true, nullsFirst: false });
      break;
    case "finished_asc":
      req = req.order(dateField, { ascending: true, nullsFirst: false });
      break;
    case "number_desc":
      req = req.order("number", { ascending: false });
      break;
    case "number_asc":
      req = req.order("number", { ascending: true });
      break;
    case "title":
      req = req.order("title", { ascending: true });
      break;
    default:
      req = req.order(dateField, { ascending: false, nullsFirst: false });
  }
  req = req.order("number", { ascending: false }).range(offset, offset + limit - 1);

  const { data, count, error } = await req;
  if (error) {
    if (isMissingSchema(error) && (query.scope === "on_time" || query.scope === "late")) {
      return { tasks: [], total: 0, error: "This filter needs the database script 0020_registry.sql. Ask the admin to run it in Supabase." };
    }
    return { tasks: [], total: 0, error: error.message };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { tasks: (data ?? []).map((r: any) => toTask(r)), total: count ?? 0 };
}
