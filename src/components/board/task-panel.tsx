"use client";

import { useEffect, useRef, useState } from "react";
import { Trash2, TriangleAlert, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import type { BoardColumn, Person, Task, TaskBasis, TaskPriority, TeamLabel } from "@/lib/types";
import { CHIP, isColor } from "@/components/personal/palette";
import { useT } from "@/i18n/client";
import { useConfirm } from "@/components/confirm-dialog";
import {
  canEdit,
  canGrab,
  canInvite,
  canLabel,
  canRemovePerson,
  canReportProblem,
  canJoin,
  canLeave,
  availableMoves,
  canReview,
  columnOf,
  isAssignee,
  type Me,
} from "@/lib/rules";
import {
  addTaskAssignees,
  deleteTask,
  rejectTask,
  removeTaskAssignee,
  setTaskBasis,
  setTaskLabels,
  setTaskProblem,
  updateTask,
} from "@/app/(app)/task-actions";
import type { BoardActions } from "./board";
import { Avatar } from "./avatar";
import { DueDate } from "./due-date";
import { TaskHistory } from "./task-history";
import { TaskChecklist } from "./task-checklist";


const PRIORITY_DOT = {
  low: "bg-zinc-300",
  medium: "bg-amber-400",
  high: "bg-red-500",
} as const;

export function TaskPanel({
  columns,
  labels,
  bases = null,
  task,
  people,
  me,
  actions,
  startInRejectMode,
  onClose,
}: {
  columns: BoardColumn[];
  labels: TeamLabel[];
  /** null before script 0019: no basis or problem fields. */
  bases?: TaskBasis[] | null;
  task: Task | null;
  people: Map<string, Person>;
  me: Me;
  actions: BoardActions;
  startInRejectMode: boolean;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (task && !d.open) d.showModal();
    if (!task && d.open) d.close();
  }, [task]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => {
        // Click on the dimmed backdrop closes the panel.
        if (e.target === e.currentTarget) ref.current?.close();
      }}
      aria-label={task?.title ?? "Task"}
      className="fixed inset-y-0 right-0 left-auto m-0 h-dvh max-h-dvh w-full max-w-md border-l bg-card p-0 text-card-foreground shadow-xl backdrop:bg-black/30"
    >
      {task && (
        <PanelBody
          columns={columns}
          labels={labels}
          bases={bases}
          key={task.id + String(startInRejectMode)}
          task={task}
          people={people}
          me={me}
          actions={actions}
          startInRejectMode={startInRejectMode}
          close={() => ref.current?.close()}
        />
      )}
    </dialog>
  );
}

function PanelBody({
  columns,
  labels,
  bases,
  task,
  people,
  me,
  actions,
  startInRejectMode,
  close,
}: {
  columns: BoardColumn[];
  labels: TeamLabel[];
  bases: TaskBasis[] | null;
  task: Task;
  people: Map<string, Person>;
  me: Me;
  actions: BoardActions;
  startInRejectMode: boolean;
  close: () => void;
}) {
  const { t, locale } = useT();
  const confirm = useConfirm();
  const [mode, setMode] = useState<"view" | "edit" | "reject">(
    startInRejectMode && canReview(task, me) ? "reject" : "view"
  );
  const assignees = task.assignee_ids
    .map((id) => people.get(id))
    .filter((p): p is Person => Boolean(p));
  const creator = task.created_by ? people.get(task.created_by) : undefined;
  const onTask = isAssignee(task, me);
  const colName = (c: BoardColumn) => c.title ?? t(`status.${c.stage}`);
  const current = columnOf(task, columns);
  const moves = availableMoves(task, me, columns);
  // Assignee's forward move: next step, or the next stage from the last step.
  const forward = moves.find((m) => (m.kind === "step" || m.kind === "stage") && !canReview(task, me));
  const reviewStep = canReview(task, me) ? moves.find((m) => m.kind === "step") : undefined;
  const approve = moves.find((m) => m.kind === "approve");

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-start justify-between gap-3 border-b p-5">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {task.number != null && <span className="font-medium text-muted-foreground tabular-nums">#{task.number}</span>}
            <span className="rounded-full bg-muted px-2 py-0.5 font-medium">
              {t(`status.${task.status}`)}
              {current.title && ` · ${current.title}`}
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <span className={cn("size-2 rounded-full", PRIORITY_DOT[task.priority])} />
              {t("priority.label", { priority: t(`priority.${task.priority}`) })}
            </span>
            {task.due_date && <DueDate date={task.due_date} done={task.status === "done"} />}
          </div>
          <h2 className="text-lg leading-snug font-semibold break-words">{task.title}</h2>
        </div>
        <Button variant="ghost" size="icon" aria-label={t("common.close")} onClick={close}>
          <X />
        </Button>
      </header>

      <div className="flex-1 space-y-6 overflow-y-auto p-5">
        {mode === "edit" ? (
          <EditForm task={task} bases={bases} actions={actions} done={() => setMode("view")} />
        ) : (
          <>
            {task.description ? (
              <p className="text-sm whitespace-pre-wrap">{task.description}</p>
            ) : (
              <p className="text-sm text-muted-foreground italic">{t("panel.noDescription")}</p>
            )}

            {bases && <ProblemBox task={task} people={people} me={me} actions={actions} />}

            {/* Labels: managers toggle them, everyone sees them */}
            {(labels.length > 0 && (canLabel(me) || task.label_ids.length > 0)) && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold">{t("board.labels")}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {labels
                    .filter((l) => canLabel(me) || task.label_ids.includes(l.id))
                    .map((l) => {
                      const on = task.label_ids.includes(l.id);
                      const chip = cn("rounded px-2 py-1 text-xs font-medium", CHIP[isColor(l.color) ? l.color : "gray"]);
                      return canLabel(me) ? (
                        <button
                          key={l.id}
                          aria-pressed={on}
                          onClick={() =>
                            actions.run(() =>
                              setTaskLabels(task.id, on ? task.label_ids.filter((x) => x !== l.id) : [...task.label_ids, l.id])
                            )
                          }
                          className={cn(chip, "transition", on ? "ring-2 ring-foreground/60" : "opacity-45 hover:opacity-100")}
                        >
                          {l.name}
                        </button>
                      ) : (
                        <span key={l.id} className={chip}>
                          {l.name}
                        </span>
                      );
                    })}
                </div>
              </section>
            )}

            {/* People */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">{t("panel.onThisTask")}</h3>
                <div className="flex gap-2">
                  {canGrab(task, me) && (
                    <Button size="sm" onClick={() => actions.grab(task)}>
                      {t("board.grab")}
                    </Button>
                  )}
                  {canJoin(task, me) && (
                    <Button size="sm" variant="outline" onClick={() => actions.join(task)}>
                      {t("panel.join")}
                    </Button>
                  )}
                  {canLeave(task, me) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={async () => {
                        const last = task.assignee_ids.length === 1;
                        const question =
                          task.status === "todo"
                            ? t("panel.leaveLastTodo")
                            : t("panel.leaveLastStay", { column: t(`status.${task.status}`) });
                        if (!last || (await confirm({ message: question, confirmLabel: t("panel.leave") })))
                          actions.leave(task);
                      }}
                    >
                      {t("panel.leave")}
                    </Button>
                  )}
                </div>
              </div>
              {assignees.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("common.nobodyYet")}</p>
              ) : (
                <ul className="space-y-2">
                  {assignees.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 text-sm">
                      <Avatar id={p.id} name={p.full_name} url={p.avatar_url} className="ring-0" />
                      <span>
                        {p.full_name}
                        {p.id === me.id && <span className="text-muted-foreground"> ({t("common.you")})</span>}
                      </span>
                      <span className="ml-auto text-xs text-muted-foreground">
                        {t(`roles.${p.role}`)}
                      </span>
                      {canRemovePerson(task, me) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-my-1 size-7 text-muted-foreground"
                          aria-label={t("panel.removePerson", { name: p.full_name })}
                          title={t("panel.removePerson", { name: p.full_name })}
                          onClick={async () => {
                            if (await confirm({ message: t("panel.removeConfirm", { name: p.full_name }), confirmLabel: t("panel.remove") }))
                              actions.run(() => removeTaskAssignee(task.id, p.id));
                          }}
                        >
                          <X className="size-4" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {canInvite(task, me) && <InvitePicker task={task} people={people} actions={actions} />}
            </section>

            <TaskChecklist
              task={task}
              editable={task.status !== "done" && (me.role === "manager" || (me.role === "specialist" && onTask))}
              actions={actions}
            />

            {/* Workflow */}
            {(forward || canReview(task, me) || (task.status === "review" && me.role === "manager" && onTask)) && (
              <section className="space-y-3 rounded-lg border p-4">
                {forward && (
                  <Button
                    className="w-full"
                    onClick={() =>
                      forward.kind === "step" ? actions.step(task, forward.target) : forward.kind === "stage" && actions.move(task, forward.to)
                    }
                  >
                    {forward.kind === "step"
                      ? t("panel.nextStep", { column: colName(forward.target) })
                      : forward.target.stage === "in_progress"
                        ? t("panel.start", { column: colName(forward.target) })
                        : t("panel.submit", { column: colName(forward.target) })}
                  </Button>
                )}

                {canReview(task, me) && mode === "view" && (
                  <div className="flex gap-2">
                    {reviewStep && (
                      <Button className="flex-1" onClick={() => actions.step(task, reviewStep.target)}>
                        {t("panel.nextStep", { column: colName(reviewStep.target) })}
                      </Button>
                    )}
                    {approve && (
                      <Button className="flex-1" onClick={() => actions.approve(task)}>
                        {t("panel.approve", { column: colName(approve.target) })}
                      </Button>
                    )}
                    <Button variant="outline" className="flex-1" onClick={() => setMode("reject")}>
                      {t("panel.reject")}
                    </Button>
                  </div>
                )}

                {canReview(task, me) && mode === "reject" && (
                  <RejectForm task={task} actions={actions} cancel={() => setMode("view")} />
                )}

                {task.status === "review" && me.role === "manager" && onTask && (
                  <p className="text-xs text-muted-foreground">
                    {t("panel.reviewerOnTask")}
                  </p>
                )}
              </section>
            )}

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {bases && (
                <>
                  <dt>{t("bases.label")}</dt>
                  <dd>{bases.find((b) => b.id === task.basis_id)?.name ?? "—"}</dd>
                </>
              )}
              <dt>{t("panel.createdBy")}</dt>
              <dd>{creator?.full_name ?? t("common.unknown")}</dd>
              <dt>{t("panel.created")}</dt>
              <dd>{new Date(task.created_at).toLocaleDateString(locale)}</dd>
            </dl>

            <TaskHistory task={task} people={people} me={me} actions={actions} />
          </>
        )}
      </div>

      {me.role === "admin" && mode === "view" && (
        <footer className="border-t p-4">
          <Button
            variant="ghost"
            className="w-full text-destructive hover:text-destructive"
            onClick={async () => {
              const ok = await confirm({
                message: t("panel.deleteTaskConfirm", { number: task.number ?? "", title: task.title }),
                confirmLabel: t("panel.deleteTask"),
                danger: true,
              });
              if (ok && (await actions.run(() => deleteTask(task.id)))) close();
            }}
          >
            <Trash2 /> {t("panel.deleteTask")}
          </Button>
        </footer>
      )}

      {canEdit(task, me) && mode === "view" && (
        <footer className="border-t p-4">
          <Button variant="outline" className="w-full" onClick={() => setMode("edit")}>
            {t("panel.editTask")}
          </Button>
        </footer>
      )}
    </div>
  );
}

function RejectForm({
  task,
  actions,
  cancel,
}: {
  task: Task;
  actions: BoardActions;
  cancel: () => void;
}) {
  const { t } = useT();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await actions.run(() => rejectTask(task.id, note));
        setBusy(false);
        if (ok) cancel();
      }}
    >
      <Label htmlFor="reject-note">{t("panel.rejectLabel")}</Label>
      <Textarea
        id="reject-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        required
        autoFocus
        rows={4}
        maxLength={5000}
        placeholder={t("panel.rejectPlaceholder")}
      />
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" disabled={busy || !note.trim()}>
          {busy ? t("panel.rejectSending") : t("panel.rejectSubmit")}
        </Button>
        <Button type="button" variant="ghost" onClick={cancel} disabled={busy}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}

function EditForm({
  task,
  bases,
  actions,
  done,
}: {
  task: Task;
  bases: TaskBasis[] | null;
  actions: BoardActions;
  done: () => void;
}) {
  const { t } = useT();
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? "");
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [dueDate, setDueDate] = useState(task.due_date ?? "");
  const [basisId, setBasisId] = useState(task.basis_id ?? "");
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        const ok = await actions.run(async () => {
          const res = await updateTask(task.id, { title, description, priority, dueDate });
          if (!res.ok || !bases || basisId === (task.basis_id ?? "")) return res;
          return setTaskBasis(task.id, basisId);
        });
        setBusy(false);
        if (ok) done();
      }}
    >
      <div className="space-y-2">
        <Label htmlFor="edit-title">{t("newTask.title")}</Label>
        <Input
          id="edit-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={200}
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="edit-description">{t("newTask.description")}</Label>
        <Textarea
          id="edit-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={5}
          maxLength={5000}
        />
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="edit-priority">{t("newTask.priority")}</Label>
          <Select
            id="edit-priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
          >
            <option value="low">{t("priority.low")}</option>
            <option value="medium">{t("priority.medium")}</option>
            <option value="high">{t("priority.high")}</option>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="edit-due">{t("newTask.dueDate")}</Label>
          <Input id="edit-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
      </div>
      {bases && (
        <div className="space-y-2">
          <Label htmlFor="edit-basis">{t("bases.label")}</Label>
          <Select id="edit-basis" value={basisId} onChange={(e) => setBasisId(e.target.value)}>
            <option value="">{t("bases.none")}</option>
            {bases.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
        </div>
      )}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? t("common.saving") : t("panel.saveChanges")}
        </Button>
        <Button type="button" variant="ghost" onClick={done} disabled={busy}>
          {t("common.cancel")}
        </Button>
      </div>
    </form>
  );
}

/** The task's open problem: shown to everyone, written / cleared by managers and people on the task. */
function ProblemBox({
  task,
  people,
  me,
  actions,
}: {
  task: Task;
  people: Map<string, Person>;
  me: Me;
  actions: BoardActions;
}) {
  const { t, locale } = useT();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(task.problem ?? "");
  const [busy, setBusy] = useState(false);
  const allowed = canReportProblem(task, me);
  const author = task.problem_by ? people.get(task.problem_by) : undefined;

  async function save(value: string) {
    setBusy(true);
    const ok = await actions.run(() => setTaskProblem(task.id, value));
    setBusy(false);
    if (ok) setEditing(false);
  }

  if (editing) {
    return (
      <form
        className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
        onSubmit={(e) => {
          e.preventDefault();
          save(text);
        }}
      >
        <Label htmlFor="problem-text">{t("problem.title")}</Label>
        <Textarea
          id="problem-text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={500}
          autoFocus
          placeholder={t("problem.placeholder")}
          className="bg-card"
        />
        <p className="text-xs text-muted-foreground">{t("problem.hint")}</p>
        <div className="flex gap-2">
          <Button type="submit" size="sm" disabled={busy || !text.trim()}>
            {busy ? t("common.saving") : t("common.save")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setEditing(false);
              setText(task.problem ?? "");
            }}
          >
            {t("common.cancel")}
          </Button>
        </div>
      </form>
    );
  }

  if (!task.problem) {
    if (!allowed || task.status === "done") return null;
    return (
      <Button
        size="sm"
        variant="outline"
        className="text-amber-800 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200"
        onClick={() => {
          setText("");
          setEditing(true);
        }}
      >
        <TriangleAlert /> {t("problem.report")}
      </Button>
    );
  }

  return (
    <section className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <TriangleAlert className="size-4" aria-hidden /> {t("problem.title")}
      </h3>
      <p className="text-sm whitespace-pre-wrap break-words">{task.problem}</p>
      <p className="text-xs text-amber-800/80 dark:text-amber-200/70">
        {t("problem.by", {
          name: author?.full_name ?? t("common.unknown"),
          date: task.problem_at ? new Date(task.problem_at).toLocaleDateString(locale) : "",
        })}
      </p>
      {allowed && (
        <div className="flex gap-2">
          {task.status !== "done" && (
            <Button
              size="sm"
              variant="outline"
              className="bg-card"
              disabled={busy}
              onClick={() => {
                setText(task.problem ?? "");
                setEditing(true);
              }}
            >
              {t("common.edit")}
            </Button>
          )}
          <Button size="sm" variant="outline" className="bg-card" disabled={busy} onClick={() => save("")}>
            {t("problem.solved")}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Pick colleagues to add to the task; they get an "assigned" notification. */
function InvitePicker({ task, people, actions }: { task: Task; people: Map<string, Person>; actions: BoardActions }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const candidates = [...people.values()]
    .filter((p) => p.is_active && p.role !== "admin" && !task.assignee_ids.includes(p.id))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  if (candidates.length === 0) return null;
  if (!open)
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <UserPlus /> {t("panel.invite")}
      </Button>
    );

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm font-medium">{t("panel.inviteTitle")}</p>
      <div className="max-h-48 space-y-1 overflow-y-auto">
        {candidates.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted">
            <input
              type="checkbox"
              className="size-4"
              checked={picked.includes(p.id)}
              onChange={() => setPicked((s) => (s.includes(p.id) ? s.filter((x) => x !== p.id) : [...s, p.id]))}
            />
            <Avatar id={p.id} name={p.full_name} url={p.avatar_url} className="ring-0" />
            <span className="text-sm">{p.full_name}</span>
            <span className="ml-auto text-xs text-muted-foreground">{t(`roles.${p.role}`)}</span>
          </label>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => (setOpen(false), setPicked([]))}>
          {t("common.cancel")}
        </Button>
        <Button
          size="sm"
          disabled={picked.length === 0 || busy}
          onClick={async () => {
            setBusy(true);
            const ok = await actions.run(() => addTaskAssignees(task.id, picked));
            setBusy(false);
            if (ok) {
              setPicked([]);
              setOpen(false);
            }
          }}
        >
          {t("panel.inviteAdd", { n: picked.length })}
        </Button>
      </div>
    </div>
  );
}
