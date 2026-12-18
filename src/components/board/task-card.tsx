"use client";

import { useDraggable } from "@dnd-kit/core";
import { ArrowDown, ArrowRight, ArrowUp, CheckSquare, GripVertical, MessageSquare, Paperclip, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Person, Task, TeamLabel } from "@/lib/types";
import { CHIP, isColor } from "@/components/personal/palette";
import { useT } from "@/i18n/client";
import { canGrab, type Me } from "@/lib/rules";
import { AssigneeNames, Avatar } from "./avatar";
import { DueDate } from "./due-date";

const PRIORITY_ICON = {
  low: { Icon: ArrowDown, className: "text-zinc-500 dark:text-zinc-400" },
  medium: { Icon: ArrowRight, className: "text-amber-600 dark:text-amber-400" },
  high: { Icon: ArrowUp, className: "text-red-600 dark:text-red-400" },
} as const;

const PRIORITY_EDGE = {
  low: "border-l-zinc-300 dark:border-l-zinc-600",
  medium: "border-l-amber-400",
  high: "border-l-red-500",
} as const;

export function TaskCard({
  task,
  people,
  me,
  draggable,
  overlay = false,
  isNew = false,
  labelsById,
  onOpen,
  onGrab,
}: {
  task: Task;
  people: Map<string, Person>;
  me: Me;
  draggable: boolean;
  overlay?: boolean;
  isNew?: boolean;
  labelsById?: Map<string, TeamLabel>;
  onOpen?: () => void;
  onGrab?: () => void;
}) {
  const { t, tn } = useT();
  const { setNodeRef, listeners, isDragging } = useDraggable({
    id: task.id,
    disabled: !draggable || overlay,
  });

  // The manager who created the task.
  const creator = task.created_by ? people.get(task.created_by) : undefined;
  const assignees = task.assignee_ids
    .map((id) => people.get(id))
    .filter((p): p is Person => Boolean(p));

  return (
    <article
      ref={overlay ? undefined : setNodeRef}
      {...(overlay ? {} : listeners)}
      onClick={onOpen}
      className={cn(
        "task-card group relative rounded-lg border border-l-4 border-card-border bg-card p-3 shadow-(--card-shadow) transition-shadow hover:shadow-md",
        PRIORITY_EDGE[task.priority],
        draggable && "cursor-grab active:cursor-grabbing",
        !draggable && onOpen && "cursor-pointer",
        isDragging && "opacity-30",
        overlay && "rotate-2 cursor-grabbing shadow-lg"
      )}
    >
      {draggable && !overlay && (
        <GripVertical
          className="absolute top-2 right-1.5 size-4 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100"
          aria-hidden
        />
      )}
      {isNew && (
        <span
          className="absolute top-2 right-2 size-2.5 group-hover:right-6 rounded-full bg-sky-500 ring-2 ring-card"
          title={t("board.newForYou")}
        >
          <span className="sr-only">{t("board.newForYou")}</span>
        </span>
      )}
      {labelsById && task.label_ids.length > 0 && (
        <div className="task-card-labels mb-1.5 flex flex-wrap gap-1 pr-3">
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
      {/* The title is a real button so keyboard users can open the task. */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpen?.();
        }}
        className="pr-3 text-left text-sm leading-snug font-medium break-words outline-none focus-visible:underline"
      >
        {task.number != null && <span className="mr-1 font-normal text-muted-foreground tabular-nums">#{task.number}</span>}
        {task.title}
      </button>
      <span className="sr-only">{t("priority.label", { priority: t(`priority.${task.priority}`) })}</span>

      {task.problem && (
        <p
          className="mt-2 flex items-start gap-1.5 rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
          title={task.problem}
        >
          <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-2 break-words">
            <span className="sr-only">{t("problem.title")}: </span>
            {task.problem}
          </span>
        </p>
      )}

      {(
        <div className="task-card-meta mt-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
          {assignees.length > 0 ? <AssigneeNames people={assignees} className="max-w-[65%]" /> : <span />}
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1">
            {task.checklist.length > 0 && (
              <span
                className={cn(
                  "inline-flex items-center gap-1 text-xs text-muted-foreground",
                  task.checklist.every((i) => i.done) && "text-green-700 dark:text-green-400"
                )}
                title={t("panel.checklist")}
              >
                <CheckSquare className="size-3.5" aria-hidden />
                {task.checklist.filter((i) => i.done).length}/{task.checklist.length}
              </span>
            )}
            {task.attachments_count > 0 && (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground" title={tn("board.attachments", task.attachments_count)}>
                <Paperclip className="size-3.5" aria-hidden />
                <span aria-hidden>{task.attachments_count}</span>
                <span className="sr-only">{tn("board.attachments", task.attachments_count)}</span>
              </span>
            )}
            {task.notes_count > 0 && (
              <span
                className="inline-flex items-center gap-1 text-xs text-muted-foreground"
                title={tn("board.notes", task.notes_count)}
              >
                <MessageSquare className="size-3.5" aria-hidden />
                <span aria-hidden>{task.notes_count}</span>
                <span className="sr-only">{tn("board.notes", task.notes_count)}</span>
              </span>
            )}
            {task.due_date && <DueDate date={task.due_date} done={task.status === "done"} />}
            <PriorityMark priority={task.priority} label={t(`priority.${task.priority}`)} />
          </div>
        </div>
      )}

      {creator && (
        <p className="task-card-creator mt-2 flex items-center gap-1.5 border-t pt-2 text-[0.6875rem] text-muted-foreground" title={creator.full_name}>
          <Avatar id={creator.id} name={creator.full_name} url={creator.avatar_url} className="size-4 text-[0.4375rem] ring-0" />
          <span className="truncate">{creator.role === "manager"
              ? t("board.manager", { name: creator.full_name })
              : t("board.createdBy", { name: creator.full_name })}</span>
        </p>
      )}
      {!overlay && onGrab && canGrab(task, me) && (
        <Button
          size="sm"
          variant="outline"
          className="mt-3 w-full"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onGrab();
          }}
        >
          {t("board.grab")}
        </Button>
      )}
    </article>
  );
}

function PriorityMark({ priority, label }: { priority: Task["priority"]; label: string }) {
  const { Icon, className } = PRIORITY_ICON[priority];
  return (
    <span title={label} className={cn("inline-flex", className)}>
      <Icon className="size-3.5" strokeWidth={2.5} aria-hidden />
    </span>
  );
}
