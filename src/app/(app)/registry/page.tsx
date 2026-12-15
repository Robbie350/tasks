import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/i18n/server";
import { ARCHIVE_PAGE_SIZE, parseArchiveQuery, queryArchive } from "@/lib/archive";
import { sortColumns } from "@/lib/board";
import { teamDay } from "@/lib/execution";
import { summarize } from "@/lib/registry-summary";
import { STAGE_ORDER, type BoardColumn, type Department, type Person, type TaskBasis, type TeamLabel } from "@/lib/types";
import { ArchiveView } from "./archive-view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("archive.title")} · ${t("common.appName")}` };
}

export default async function ArchivePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const profile = await requireProfile();
  const query = parseArchiveQuery(await searchParams);
  const supabase = await createClient();

  const [result, summaryRes, peopleRes, labelsRes, columnsRes, basesRes, departmentsRes, personDeptRes] = await Promise.all([
    queryArchive(query),
    // The summary counts every task matching the filters, whatever status is chosen.
    queryArchive({ ...query, scope: "all", page: 1 }, { limit: 5000, offset: 0 }),
    supabase.from("profiles").select("id, full_name, role, is_active, avatar_url").order("full_name").returns<Person[]>(),
    supabase.from("task_labels").select("id, name, color").order("name").returns<TeamLabel[]>(),
    supabase.from("board_columns").select("id, stage, title, position, is_builtin").returns<BoardColumn[]>(),
    supabase.from("task_bases").select("id, name").order("name").returns<TaskBasis[]>(),
    supabase.from("departments").select("id, name").order("name").returns<Department[]>(),
    supabase.from("profiles").select("id, department_id"),
  ]);
  const departmentsOk = !departmentsRes.error && !personDeptRes.error;

  const columns = sortColumns(
    columnsRes.error || !columnsRes.data?.length
      ? STAGE_ORDER.map((stage) => ({ id: `builtin-${stage}`, stage, title: null, position: 0, is_builtin: true }))
      : columnsRes.data
  );

  return (
    <ArchiveView
      query={query}
      tasks={result.tasks}
      total={result.total}
      error={result.error ?? null}
      pageSize={ARCHIVE_PAGE_SIZE}
      people={peopleRes.data ?? []}
      labels={labelsRes.error ? [] : (labelsRes.data ?? [])}
      columns={columns}
      summary={summaryRes.error ? null : summarize(summaryRes.tasks, teamDay())}
      bases={basesRes.error ? null : (basesRes.data ?? [])}
      departments={departmentsOk ? (departmentsRes.data ?? []) : null}
      personDepartment={
        departmentsOk
          ? Object.fromEntries((personDeptRes.data ?? []).map((p) => [p.id as string, (p.department_id as string | null) ?? null]))
          : {}
      }
      me={{ id: profile.id, role: profile.role }}
    />
  );
}
