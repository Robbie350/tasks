"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TaskPanel } from "@/components/board/task-panel";
import type { BoardActions } from "@/components/board/board";
import { CHIP, isColor } from "@/components/personal/palette";
import { cn } from "@/lib/utils";
import { daysLeft, executionState, formatDMY, teamDay, type ExecutionState } from "@/lib/execution";
import { useT } from "@/i18n/client";
import { FINISHED_SCOPES, type ArchiveQuery } from "@/lib/archive-query";
import type { RegistrySummary as Summary } from "@/lib/registry-summary";
import { RegistrySummary } from "./registry-summary";
import type { Me } from "@/lib/rules";
import type { BoardColumn, Department, Person, Task, TaskBasis, TeamLabel } from "@/lib/types";
import type { ActionResult } from "@/app/(app)/task-actions";

const PRIORITY_DOT = { low: "bg-zinc-300", medium: "bg-amber-400", high: "bg-red-500" } as const;

const STATE_BADGE: Record<ExecutionState, string> = {
  on_time: "border-green-600 bg-green-50 text-green-800 dark:border-green-700 dark:bg-green-950/40 dark:text-green-300",
  late: "border-pink-500 bg-pink-50 text-pink-800 dark:border-pink-700 dark:bg-pink-950/40 dark:text-pink-300",
  in_progress: "border-blue-500 bg-blue-50 text-blue-800 dark:border-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
  due_soon: "border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300",
  overdue: "border-red-500 bg-red-50 text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300",
};

export function ArchiveView({
  query,
  tasks,
  total,
  error,
  pageSize,
  people,
  labels,
  columns,
  summary,
  bases,
  departments,
  personDepartment,
  me,
}: {
  query: ArchiveQuery;
  tasks: Task[];
  total: number;
  error: string | null;
  pageSize: number;
  people: Person[];
  labels: TeamLabel[];
  columns: BoardColumn[];
  /** null when it couldn't be loaded. */
  summary: Summary | null;
  bases: TaskBasis[] | null;
  /** null before script 0018. */
  departments: Department[] | null;
  /** user id → department id */
  personDepartment: Record<string, string | null>;
  me: Me;
}) {
  const { t, tn, tr } = useT();
  const router = useRouter();
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const labelsById = useMemo(() => new Map(labels.map((l) => [l.id, l])), [labels]);
  const pages = Math.max(1, Math.ceil(total / pageSize));

  // Finished tasks can't be moved, so the panel only needs "run" (notes,
  // edits, labels). Unfinished tasks are opened on the board instead.
  const actions: BoardActions = {
    grab: () => {},
    join: () => {},
    leave: () => {},
    move: () => {},
    step: () => {},
    approve: () => {},
    run: async (fn: () => Promise<ActionResult>) => {
      try {
        const res = await fn();
        if (!res.ok) setToast(tr(res.error));
        else router.refresh();
        return res.ok;
      } catch {
        setToast(tr("Couldn't reach the server. Check your connection and try again."));
        return false;
      }
    },
  };

  const href = (patch: Partial<Record<keyof ArchiveQuery, string | number>>) => {
    const p = new URLSearchParams();
    const merged = { ...query, ...patch } as Record<string, string | number>;
    for (const [k, v] of Object.entries(merged)) {
      if (v === "" || (k === "page" && v === 1) || (k === "scope" && v === "open") || (k === "sort" && v === "finished_desc")) continue;
      p.set(k, String(v));
    }
    const s = p.toString();
    return `/registry${s ? `?${s}` : ""}`;
  };
  const exportHref = href({ page: 1 }).replace("/registry", "/registry/export");

  const openTask = tasks.find((x) => x.id === openId) ?? null;
  const today = teamDay();
  const basisName = new Map((bases ?? []).map((b) => [b.id, b.name]));
  const departmentName = new Map((departments ?? []).map((d) => [d.id, d.name]));
  // Name of an added step (built-in columns just show the status).
  const stepName = (task: Task) => {
    const c = columns.find((x) => x.id === task.column_id);
    return c?.title && c.title !== t(`status.${c.stage}`) ? c.title : null;
  };
  const finishedScope = FINISHED_SCOPES.includes(query.scope);
  const filterSelect = "min-w-40 flex-1";

  return (
    <main className="mx-auto max-w-[1600px] space-y-5 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("archive.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("archive.subtitle")}</p>
      </div>

      {/* Filters: a plain GET form, so results have a shareable URL */}
      <form action="/registry" method="get" className="space-y-3 rounded-xl border bg-card p-4 shadow-xs">
        <div className="grid gap-3 md:grid-cols-6">
          <div className="relative md:col-span-3">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input name="q" type="search" defaultValue={query.q} placeholder={t("archive.search")} aria-label={t("archive.search")} className="pl-8" />
          </div>
          <Select name="scope" defaultValue={query.scope} aria-label={t("archive.colState")} className="md:col-span-1">
            <option value="open">{t("archive.scopeOpen")}</option>
            <option value="all">{t("archive.scopeAll")}</option>
            <option value="done">{t("archive.scopeDone")}</option>
            <optgroup label={t("archive.colState")}>
              <option value="in_progress">{t("archive.state.in_progress")}</option>
              <option value="due_soon">{t("archive.state.due_soon")}</option>
              <option value="overdue">{t("archive.state.overdue")}</option>
              <option value="on_time">{t("archive.state.on_time")}</option>
              <option value="late">{t("archive.state.late")}</option>
            </optgroup>
          </Select>
          <Select name="sort" defaultValue={query.sort} aria-label={t("archive.sort")} className="md:col-span-2">
            <option value="finished_desc">{t("archive.sortFinishedDesc")}</option>
            <option value="finished_asc">{t("archive.sortFinishedAsc")}</option>
            <option value="due_asc">{t("archive.sortDue")}</option>
            <option value="number_desc">{t("archive.sortNumberDesc")}</option>
            <option value="number_asc">{t("archive.sortNumberAsc")}</option>
            <option value="title">{t("archive.sortTitle")}</option>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Select name="person" defaultValue={query.person} aria-label={t("archive.everyone")} className={filterSelect}>
            <option value="">{t("archive.everyone")}</option>
            {people
              .filter((p) => p.role !== "admin")
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                  {p.is_active ? "" : ` (${t("common.inactive")})`}
                </option>
              ))}
          </Select>
          {departments && departments.length > 0 && (
            <Select name="department" defaultValue={query.department} aria-label={t("archive.allDepartments")} className={filterSelect}>
              <option value="">{t("archive.allDepartments")}</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </Select>
          )}
          {bases && bases.length > 0 && (
            <Select name="basis" defaultValue={query.basis} aria-label={t("archive.allBases")} className={filterSelect}>
              <option value="">{t("archive.allBases")}</option>
              {bases.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          )}
          <Select name="creator" defaultValue={query.creator} aria-label={t("archive.anyCreator")} className={filterSelect}>
            <option value="">{t("archive.anyCreator")}</option>
            <option value="managers">{t("archive.createdByManagers")}</option>
            <option value="specialists">{t("archive.createdBySpecialists")}</option>
          </Select>
          <Select name="priority" defaultValue={query.priority} aria-label={t("archive.allPriorities")} className={filterSelect}>
            <option value="">{t("archive.allPriorities")}</option>
            <option value="high">{t("priority.high")}</option>
            <option value="medium">{t("priority.medium")}</option>
            <option value="low">{t("priority.low")}</option>
          </Select>
          {labels.length > 0 && (
            <Select name="label" defaultValue={query.label} aria-label={t("archive.allLabels")} className={filterSelect}>
              <option value="">{t("archive.allLabels")}</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </Select>
          )}
          <label
            className="flex items-center gap-2 text-xs text-muted-foreground"
            title={finishedScope ? t("archive.dateHintDone") : t("archive.dateHintAll")}
          >
            {t("archive.from")}
            <Input name="from" type="date" defaultValue={query.from} aria-label={t("archive.from")} className="w-40" />
          </label>
          <label
            className="flex items-center gap-2 text-xs text-muted-foreground"
            title={finishedScope ? t("archive.dateHintDone") : t("archive.dateHintAll")}
          >
            {t("archive.to")}
            <Input name="to" type="date" defaultValue={query.to} aria-label={t("archive.to")} className="w-40" />
          </label>
          <div className="ml-auto flex items-center gap-2">
            <Button type="submit">{t("archive.apply")}</Button>
            <Button asChild variant="ghost">
              <Link href="/registry">{t("archive.reset")}</Link>
            </Button>
          </div>
        </div>
      </form>

      {summary && (
        <RegistrySummary
          summary={summary}
          people={peopleById}
          scopeHref={(scope) => href({ scope, page: 1 })}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-sm font-medium">{tn("archive.results", total)}</p>
          <Link
            href={href({ scope: query.scope === "overdue" ? "open" : "overdue", page: 1 })}
            aria-current={query.scope === "overdue" ? "true" : undefined}
            className={cn(
              "rounded-full border px-3 py-1 text-xs font-medium",
              query.scope === "overdue"
                ? "border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {t("archive.overdueOnly")}
          </Link>
        </div>
        <Button asChild variant="outline" size="sm">
          <a href={exportHref}>
            <Download /> {t("archive.export")}
          </a>
        </Button>
      </div>

      {error && <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{tr(error)}</p>}

      {/* Scrolls inside its own box so the header row can stay visible. */}
      <div className="max-h-[calc(100dvh-10rem)] overflow-auto rounded-xl border bg-card shadow-xs">
        <table className="data-table w-full min-w-[1280px] text-sm">
          <thead className="sticky top-0 z-10 border-b bg-card text-left text-xs text-muted-foreground shadow-[0_1px_0_var(--border)]">
            <tr>
              <th className="w-14 px-3 py-3 font-medium">{t("archive.colNumber")}</th>
              <th className="min-w-56 px-3 py-3 font-medium">{t("archive.colTask")}</th>
              {bases && <th className="px-3 py-3 font-medium">{t("archive.colBasis")}</th>}
              <th className="px-3 py-3 font-medium">{t("archive.colAssignee")}</th>
              {departments && <th className="px-3 py-3 font-medium">{t("archive.colDepartment")}</th>}
              <th className="px-3 py-3 font-medium">{t("archive.colPriority")}</th>
              <th className="px-3 py-3 font-medium">{t("archive.colGiven")}</th>
              <th className="px-3 py-3 font-medium">{t("archive.colDue")}</th>
              <th className="px-3 py-3 font-medium">{t("archive.colState")}</th>
              <th className="px-3 py-3 text-right font-medium">{t("archive.colDaysLeft")}</th>
              {bases && <th className="min-w-48 px-3 py-3 font-medium">{t("archive.colProblem")}</th>}
            </tr>
          </thead>
          <tbody>
            {tasks.map((task) => {
              const assignees = task.assignee_ids.map((id) => peopleById.get(id)).filter((p): p is Person => Boolean(p));
              const depts = [
                ...new Set(
                  task.assignee_ids
                    .map((id) => personDepartment[id])
                    .filter((d): d is string => Boolean(d))
                    .map((d) => departmentName.get(d))
                    .filter((n): n is string => Boolean(n))
                ),
              ];
              const state = executionState(task, today);
              const left = daysLeft(task, today);
              const open = () => (task.status === "done" ? setOpenId(task.id) : router.push(`/?task=${task.id}`));
              return (
                <tr key={task.id} className="cursor-pointer border-b align-top last:border-0 hover:bg-muted/50" onClick={open}>
                  <td className="px-3 py-3 text-muted-foreground tabular-nums">#{task.number ?? "—"}</td>
                  <td className="px-3 py-3">
                    <button
                      className="text-left font-medium hover:underline"
                      onClick={(e) => {
                        e.stopPropagation();
                        open();
                      }}
                    >
                      {task.title}
                    </button>
                    {task.label_ids.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {task.label_ids
                          .map((id) => labelsById.get(id))
                          .filter((l): l is TeamLabel => Boolean(l))
                          .map((l) => (
                            <span key={l.id} className={cn("rounded px-1.5 py-0.5 text-[0.6875rem] font-medium", CHIP[isColor(l.color) ? l.color : "gray"])}>
                              {l.name}
                            </span>
                          ))}
                      </div>
                    )}
                  </td>
                  {bases && <td className="px-3 py-3 text-muted-foreground">{(task.basis_id && basisName.get(task.basis_id)) || "—"}</td>}
                  <td className="px-3 py-3">
                    {assignees.length > 0 ? (
                      <ul className="space-y-0.5">
                        {assignees.map((p) => (
                          <li key={p.id} className="whitespace-nowrap">
                            {p.full_name}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  {departments && <td className="px-3 py-3 text-muted-foreground">{depts.length > 0 ? depts.join(", ") : "—"}</td>}
                  <td className="px-3 py-3 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={cn("size-2 rounded-full", PRIORITY_DOT[task.priority])} aria-hidden />
                      {t(`priority.${task.priority}`)}
                    </span>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap text-muted-foreground tabular-nums">{formatDMY(task.created_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap tabular-nums">{formatDMY(task.due_date) || "—"}</td>
                  <td className="px-3 py-3">
                    <span className={cn("inline-block rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap", STATE_BADGE[state])}>
                      {t(`archive.state.${state}`)}
                    </span>
                    {task.status !== "done" && (
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {t(`status.${task.status}`)}
                        {stepName(task) && ` · ${stepName(task)}`}
                      </span>
                    )}
                    {task.status === "done" && task.done_at && (
                      <span className="mt-1 block text-xs text-muted-foreground tabular-nums">{formatDMY(task.done_at)}</span>
                    )}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-3 text-right font-medium whitespace-nowrap tabular-nums",
                      left === null ? "text-muted-foreground" : left < 0 ? "text-red-600 dark:text-red-400" : state === "due_soon" ? "text-amber-700 dark:text-amber-400" : ""
                    )}
                  >
                    {left === null
                      ? "—"
                      : left < 0
                        ? tn("summary.daysOverdue", -left)
                        : left === 0
                          ? t("summary.dueToday")
                          : tn("summary.daysLeft", left)}
                  </td>
                  {bases && (
                    <td className="px-3 py-3 text-xs">
                      {task.problem ? <span className="line-clamp-3 break-words">{task.problem}</span> : null}
                    </td>
                  )}
                </tr>
              );
            })}
            {tasks.length === 0 && !error && (
              <tr>
                <td colSpan={11} className="px-4 py-10 text-center text-muted-foreground">
                  {t("archive.empty")}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav className="flex items-center justify-center gap-3 text-sm" aria-label={t("archive.page", { page: query.page, pages })}>
          <Button asChild={query.page > 1} variant="outline" size="sm" disabled={query.page <= 1}>
            {query.page > 1 ? (
              <Link href={href({ page: query.page - 1 })}>
                <ChevronLeft /> {t("archive.prev")}
              </Link>
            ) : (
              <span className="inline-flex items-center gap-2">
                <ChevronLeft /> {t("archive.prev")}
              </span>
            )}
          </Button>
          <span className="text-muted-foreground">{t("archive.page", { page: query.page, pages })}</span>
          <Button asChild={query.page < pages} variant="outline" size="sm" disabled={query.page >= pages}>
            {query.page < pages ? (
              <Link href={href({ page: query.page + 1 })}>
                {t("archive.next")} <ChevronRight />
              </Link>
            ) : (
              <span className="inline-flex items-center gap-2">
                {t("archive.next")} <ChevronRight />
              </span>
            )}
          </Button>
        </nav>
      )}

      <TaskPanel
        columns={columns}
        labels={labels}
        bases={bases}
        task={openTask}
        people={peopleById}
        me={me}
        actions={actions}
        startInRejectMode={false}
        onClose={() => setOpenId(null)}
      />

      {toast && (
        <div role="alert" onClick={() => setToast(null)} className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-md rounded-lg bg-destructive px-4 py-3 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
    </main>
  );
}
