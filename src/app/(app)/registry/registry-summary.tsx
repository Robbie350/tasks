"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useT } from "@/i18n/client";
import { cn } from "@/lib/utils";
import { EXECUTION_STATES, formatDMY, type ExecutionState } from "@/lib/execution";
import type { ArchiveScope } from "@/lib/archive-query";
import type { RegistrySummary as Summary, StateCounts } from "@/lib/registry-summary";
import type { Person } from "@/lib/types";

/** Chart colours live in globals.css (--viz-*), with their own dark-mode steps. */
const COLOR: Record<ExecutionState, string> = {
  on_time: "var(--viz-on-time)",
  late: "var(--viz-late)",
  in_progress: "var(--viz-in-progress)",
  due_soon: "var(--viz-due-soon)",
  overdue: "var(--viz-overdue)",
};
const MAX_PEOPLE = 12;
const HIDE_KEY = "registry-summary-hidden";

function Swatch({ state, className }: { state: ExecutionState; className?: string }) {
  return <span aria-hidden className={cn("inline-block size-2.5 shrink-0 rounded-[3px]", className)} style={{ background: COLOR[state] }} />;
}

/** Segments laid end to end, 2px surface gap between them, rounded outer ends. */
function SegmentedBar({
  counts,
  className,
  onHover,
}: {
  counts: StateCounts;
  className?: string;
  onHover?: (state: ExecutionState | null, e?: React.MouseEvent) => void;
}) {
  const parts = EXECUTION_STATES.filter((s) => counts[s] > 0);
  return (
    <div className={cn("flex gap-[2px]", className)} onMouseLeave={() => onHover?.(null)}>
      {parts.map((s, i) => (
        <div
          key={s}
          className="flex h-6 min-w-[3px] items-center"
          style={{ flexGrow: counts[s], flexBasis: 0 }}
          onMouseMove={(e) => onHover?.(s, e)}
        >
          <div
            className={cn("h-3 w-full", i === 0 && "rounded-l-[4px]", i === parts.length - 1 && "rounded-r-[4px]")}
            style={{ background: COLOR[s] }}
          />
        </div>
      ))}
    </div>
  );
}

export function RegistrySummary({
  summary,
  people,
  scopeHref,
}: {
  summary: Summary;
  people: Map<string, Person>;
  scopeHref: (scope: ArchiveScope) => string;
}) {
  const { t, tn } = useT();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    try {
      setHidden(localStorage.getItem(HIDE_KEY) === "1");
    } catch {}
  }, []);
  const toggle = () => {
    setHidden((h) => {
      try {
        localStorage.setItem(HIDE_KEY, h ? "0" : "1");
      } catch {}
      return !h;
    });
  };

  const { counts } = summary;
  const stateName = (s: ExecutionState) => t(`archive.state.${s}`);

  const tiles: { label: string; value: string; sub: string; scope: ArchiveScope; state?: ExecutionState }[] = [
    { label: t("summary.total"), value: String(summary.total), sub: t("summary.totalSub"), scope: "all" },
    { label: t("summary.finished"), value: String(summary.done), sub: t("summary.finishedSub", { n: counts.on_time }), scope: "done" },
    { label: t("summary.open"), value: String(summary.open), sub: t("summary.openSub"), scope: "open" },
    { label: t("summary.overdue"), value: String(counts.overdue), sub: t("summary.overdueSub"), scope: "overdue", state: "overdue" },
    { label: t("summary.dueSoon"), value: String(counts.due_soon), sub: t("summary.dueSoonSub"), scope: "due_soon", state: "due_soon" },
    {
      label: t("summary.discipline"),
      value: summary.discipline === null ? "—" : `${summary.discipline}%`,
      sub: t("summary.disciplineSub"),
      scope: "on_time",
    },
  ];

  return (
    <section className="space-y-4" aria-label={t("summary.title")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {t("summary.headline", { total: summary.total, done: summary.done, overdue: counts.overdue, soon: counts.due_soon })}
        </p>
        <Button variant="ghost" size="sm" onClick={toggle} aria-expanded={!hidden}>
          {hidden ? <ChevronDown /> : <ChevronUp />}
          {hidden ? t("summary.show") : t("summary.hide")}
        </Button>
      </div>

      {!hidden && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            {tiles.map((tile) => (
              <Link
                key={tile.label}
                href={scopeHref(tile.scope)}
                className="rounded-xl border bg-card p-4 shadow-xs transition-colors hover:bg-muted/50"
              >
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {tile.state && <Swatch state={tile.state} />}
                  {tile.label}
                </span>
                <span className="mt-1 block text-3xl font-semibold tabular-nums">{tile.value}</span>
                <span className="mt-1 block text-xs text-muted-foreground">{tile.sub}</span>
              </Link>
            ))}
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <ByPerson summary={summary} people={people} />

            <div className="rounded-xl border bg-card p-4 shadow-xs lg:col-span-2">
              <h2 className="mb-3 text-sm font-semibold">{t("summary.split")}</h2>
              {summary.total === 0 ? (
                <p className="text-sm text-muted-foreground">{t("summary.noTasks")}</p>
              ) : (
                <>
                  <SegmentedBar counts={counts} />
                  <ul className="mt-3 space-y-1">
                    {EXECUTION_STATES.map((s) => (
                      <li key={s}>
                        <Link
                          href={scopeHref(s)}
                          className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm hover:bg-muted"
                        >
                          <Swatch state={s} />
                          <span className="flex-1">{stateName(s)}</span>
                          <span className="font-medium tabular-nums">{counts[s]}</span>
                          <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">
                            {Math.round((counts[s] / summary.total) * 100)}%
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>

          <div className="rounded-xl border bg-card p-4 shadow-xs">
            <h2 className="text-sm font-semibold">{t("summary.issues")}</h2>
            <p className="mb-3 text-xs text-muted-foreground">{t("summary.issuesDesc")}</p>
            {summary.issues.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("summary.noIssues")}</p>
            ) : (
              <ul className="space-y-2">
                {summary.issues.map((task) => {
                  const names = task.assignee_ids
                    .map((id) => people.get(id)?.full_name)
                    .filter(Boolean)
                    .join(", ");
                  const when =
                    task.daysLeft === null
                      ? t("summary.noDue")
                      : task.daysLeft < 0
                        ? tn("summary.daysOverdue", -task.daysLeft)
                        : task.daysLeft === 0
                          ? t("summary.dueToday")
                          : tn("summary.daysLeft", task.daysLeft);
                  return (
                    <li key={task.id} className="rounded-r-md border-l-4 bg-muted/40 py-2 pr-3 pl-3" style={{ borderLeftColor: COLOR[task.state] }}>
                      {/* Important issues are never finished, so they open on the board. */}
                      <Link href={`/?task=${task.id}`} className="text-sm font-medium hover:underline">
                        {task.number != null && <span className="text-muted-foreground tabular-nums">#{task.number} · </span>}
                        {task.title}
                      </Link>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {[
                          names || t("common.nobodyYet"),
                          task.due_date ? `${t("archive.colDue")} ${formatDMY(task.due_date)} — ${when}` : when,
                          t(`priority.${task.priority}`),
                          stateName(task.state),
                        ].join(" · ")}
                      </p>
                      {task.problem && (
                        <p className="mt-1 flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-200">
                          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
                          <span className="break-words">{task.problem}</span>
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {summary.issuesTotal > summary.issues.length && (
              <p className="mt-3 text-xs text-muted-foreground">
                {t("summary.moreIssues", { n: summary.issuesTotal - summary.issues.length })}{" "}
                <Link href={scopeHref("overdue")} className="font-medium text-foreground hover:underline">
                  {t("summary.showOverdue")}
                </Link>
              </p>
            )}
          </div>

          <p className="text-xs text-muted-foreground">{t("summary.note")}</p>
        </>
      )}
    </section>
  );
}

function ByPerson({ summary, people }: { summary: Summary; people: Map<string, Person> }) {
  const { t } = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const rows = summary.people.slice(0, MAX_PEOPLE);
  const max = Math.max(1, ...rows.map((r) => r.total));
  const nameOf = (id: string) => people.get(id)?.full_name ?? t("common.someone");

  return (
    <div className="rounded-xl border bg-card p-4 shadow-xs lg:col-span-3">
      <h2 className="text-sm font-semibold">{t("summary.byPerson")}</h2>
      <ul className="mt-2 mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-hidden>
        {EXECUTION_STATES.map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <Swatch state={s} />
            {t(`archive.state.${s}`)}
          </li>
        ))}
      </ul>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("summary.noPeople")}</p>
      ) : (
        <div ref={boxRef} className="relative">
          <ul className="space-y-0.5">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center gap-3">
                <span className="w-36 shrink-0 truncate text-sm" title={nameOf(row.id)}>
                  {nameOf(row.id)}
                </span>
                <div className="min-w-0 flex-1">
                  <div style={{ width: `${(row.total / max) * 100}%` }}>
                    <SegmentedBar
                      counts={row.counts}
                      onHover={(s, e) => {
                        const box = boxRef.current?.getBoundingClientRect();
                        if (!s || !e || !box) return setTip(null);
                        setTip({
                          text: `${nameOf(row.id)} · ${t(`archive.state.${s}`)}: ${row.counts[s]}`,
                          x: e.clientX - box.left,
                          y: e.clientY - box.top,
                        });
                      }}
                    />
                  </div>
                </div>
                <span className="w-8 shrink-0 text-right text-sm text-muted-foreground tabular-nums">{row.total}</span>
                <span className="sr-only">
                  {EXECUTION_STATES.filter((s) => row.counts[s] > 0)
                    .map((s) => `${t(`archive.state.${s}`)}: ${row.counts[s]}`)
                    .join(", ")}
                </span>
              </li>
            ))}
          </ul>
          {tip && (
            <div
              role="tooltip"
              className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap text-popover-foreground shadow-md"
              style={{ left: tip.x, top: tip.y - 8 }}
            >
              {tip.text}
            </div>
          )}
          {summary.people.length > MAX_PEOPLE && (
            <p className="mt-2 text-xs text-muted-foreground">{t("summary.morePeople", { n: summary.people.length - MAX_PEOPLE })}</p>
          )}
        </div>
      )}
    </div>
  );
}
