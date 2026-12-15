import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseArchiveQuery, queryArchive } from "@/lib/archive";
import { daysLeft, executionState, formatDMY, teamDay } from "@/lib/execution";
import { getI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

const MAX_ROWS = 5000;

/** CSV of the current Registry filters (all pages), opened directly by Excel. */
export async function GET(request: NextRequest) {
  const me = await getCurrentProfile();
  if (!me) return new NextResponse("Unauthorized", { status: 401 });

  const query = parseArchiveQuery(Object.fromEntries(request.nextUrl.searchParams));
  const { t } = await getI18n();
  const supabase = await createClient();

  const [{ tasks, error }, people, labels, bases, departments, personDept] = await Promise.all([
    queryArchive(query, { limit: MAX_ROWS, offset: 0 }),
    supabase.from("profiles").select("id, full_name"),
    supabase.from("task_labels").select("id, name"),
    supabase.from("task_bases").select("id, name"),
    supabase.from("departments").select("id, name"),
    supabase.from("profiles").select("id, department_id"),
  ]);
  if (error) return new NextResponse(error, { status: 500 });

  const name = new Map((people.data ?? []).map((p) => [p.id as string, p.full_name as string]));
  const label = new Map((labels.data ?? []).map((l) => [l.id as string, l.name as string]));
  // Basis and department exist only after scripts 0019 / 0018; empty before.
  const basis = new Map((bases.error ? [] : (bases.data ?? [])).map((b) => [b.id as string, b.name as string]));
  const department = new Map((departments.error ? [] : (departments.data ?? [])).map((d) => [d.id as string, d.name as string]));
  const deptOf = new Map(
    (personDept.error ? [] : (personDept.data ?? [])).map((p) => [p.id as string, (p.department_id as string | null) ?? null])
  );

  // Quote every cell; neutralise values Excel would treat as formulas.
  const cell = (v: unknown) => {
    if (typeof v === "number") return String(v); // e.g. -35 days left stays a number
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const today = teamDay();

  const header = [
    t("archive.colNumber"),
    t("archive.colTask"),
    t("archive.colBasis"),
    t("archive.colAssignee"),
    t("archive.colDepartment"),
    t("archive.colPriority"),
    t("archive.colGiven"),
    t("archive.colDue"),
    t("archive.colState"),
    t("archive.colDaysLeft"),
    t("archive.colProblem"),
    t("archive.colStage"),
    t("archive.colFinished"),
    t("archive.colLabels"),
    t("archive.colCreatedBy"),
  ];
  const rows = tasks.map((task) => {
    const left = daysLeft(task, today);
    const depts = [
      ...new Set(
        task.assignee_ids
          .map((id) => deptOf.get(id))
          .map((d) => (d ? department.get(d) : undefined))
          .filter((n): n is string => Boolean(n))
      ),
    ];
    return [
      task.number,
      task.title,
      (task.basis_id && basis.get(task.basis_id)) || "",
      task.assignee_ids.map((id) => name.get(id) ?? "").join(", "),
      depts.join(", "),
      t(`priority.${task.priority}`),
      formatDMY(task.created_at),
      formatDMY(task.due_date),
      t(`archive.state.${executionState(task, today)}`),
      left ?? "",
      task.problem ?? "",
      t(`status.${task.status}`),
      formatDMY(task.done_at),
      task.label_ids.map((id) => label.get(id) ?? "").join(", "),
      (task.created_by && name.get(task.created_by)) || "",
    ];
  });

  // BOM so Excel reads Cyrillic and Uzbek letters correctly.
  const csv = "﻿" + [header, ...rows].map((r) => r.map(cell).join(",")).join("\r\n");
  const stamp = today;
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="tasks-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}
