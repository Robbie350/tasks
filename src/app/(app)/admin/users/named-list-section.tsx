"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/confirm-dialog";
import { useT } from "@/i18n/client";
import type { Department } from "@/lib/types";
import {
  addDepartment,
  addTaskBasis,
  deleteDepartment,
  deleteTaskBasis,
  renameDepartment,
  renameTaskBasis,
  type ActionResult,
} from "./actions";

/** userCount is shown for departments (how many users are in it). */
type Row = Department & { userCount?: number };
type Kind = "departments" | "bases";

const ACTIONS = {
  departments: { add: addDepartment, rename: renameDepartment, remove: deleteDepartment },
  bases: { add: addTaskBasis, rename: renameTaskBasis, remove: deleteTaskBasis },
} as const;

/** An admin-managed list of names: departments, or task basis types. */
export function NamedListSection({ kind, items }: { kind: Kind; items: Row[] }) {
  const { t, tr } = useT();
  const [name, setName] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const res = await ACTIONS[kind].add(name);
      setResult(res.ok ? null : res);
      if (res.ok) setName("");
    });
  }

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="font-semibold">{t(`${kind}.title`)}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{t(`${kind}.desc`)}</p>

      {items.length === 0 ? (
        <p className="mb-4 text-sm text-muted-foreground">{t(`${kind}.empty`)}</p>
      ) : (
        <ul className="mb-4 divide-y rounded-lg border">
          {items.map((d) => (
            <ListItem key={d.id} kind={kind} item={d} />
          ))}
        </ul>
      )}

      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label={t(`${kind}.newName`)}
          placeholder={t(`${kind}.newName`)}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          className="sm:max-w-sm"
        />
        <Button type="submit" disabled={pending || !name.trim()}>
          {t(`${kind}.add`)}
        </Button>
      </form>
      {result && !result.ok && <p className="mt-2 text-sm text-destructive">{tr(result.error)}</p>}
    </section>
  );
}

function ListItem({ kind, item: department }: { kind: Kind; item: Row }) {
  const { t, tn, tr } = useT();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(department.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await ACTIONS[kind].rename(department.id, name);
      if (res.ok) {
        setEditing(false);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }

  async function remove() {
    const count = department.userCount ?? 0;
    const ok = await confirm({
      message:
        kind === "departments" && count > 0
          ? t("departments.confirmDeleteUsed", { name: department.name, count })
          : t(`${kind}.confirmDelete`, { name: department.name }),
      confirmLabel: t(`${kind}.delete`),
      danger: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await ACTIONS[kind].remove(department.id);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <li className="px-3 py-2">
      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            aria-label={t(`${kind}.newName`)}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            autoFocus
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending || !name.trim()}>
              {pending ? t("common.saving") : t("common.save")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setEditing(false);
                setName(department.name);
                setError(null);
              }}
            >
              {t("common.cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{department.name}</p>
            {department.userCount !== undefined && (
              <p className="text-xs text-muted-foreground">{tn("departments.users", department.userCount)}</p>
            )}
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setEditing(true)}
            title={t(`${kind}.rename`)}
          >
            <Pencil />
            <span className="sr-only">{t(`${kind}.rename`)}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={pending}
            onClick={remove}
            title={t(`${kind}.delete`)}
          >
            <Trash2 />
            <span className="sr-only">{t(`${kind}.delete`)}</span>
          </Button>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{tr(error)}</p>}
    </li>
  );
}
