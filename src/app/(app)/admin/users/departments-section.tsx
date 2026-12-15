"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfirm } from "@/components/confirm-dialog";
import { useT } from "@/i18n/client";
import type { Department } from "@/lib/types";
import { addDepartment, deleteDepartment, renameDepartment, type ActionResult } from "./actions";

type Row = Department & { userCount: number };

export function DepartmentsSection({ departments }: { departments: Row[] }) {
  const { t, tr } = useT();
  const [name, setName] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, startTransition] = useTransition();

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    startTransition(async () => {
      const res = await addDepartment(name);
      setResult(res.ok ? null : res);
      if (res.ok) setName("");
    });
  }

  return (
    <section className="rounded-xl border bg-card p-5 shadow-sm">
      <h2 className="font-semibold">{t("departments.title")}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{t("departments.desc")}</p>

      {departments.length === 0 ? (
        <p className="mb-4 text-sm text-muted-foreground">{t("departments.empty")}</p>
      ) : (
        <ul className="mb-4 divide-y rounded-lg border">
          {departments.map((d) => (
            <DepartmentItem key={d.id} department={d} />
          ))}
        </ul>
      )}

      <form onSubmit={add} className="flex flex-col gap-2 sm:flex-row">
        <Input
          aria-label={t("departments.newName")}
          placeholder={t("departments.newName")}
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          className="sm:max-w-sm"
        />
        <Button type="submit" disabled={pending || !name.trim()}>
          {t("departments.add")}
        </Button>
      </form>
      {result && !result.ok && <p className="mt-2 text-sm text-destructive">{tr(result.error)}</p>}
    </section>
  );
}

function DepartmentItem({ department }: { department: Row }) {
  const { t, tn, tr } = useT();
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(department.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await renameDepartment(department.id, name);
      if (res.ok) {
        setEditing(false);
        setError(null);
      } else {
        setError(res.error);
      }
    });
  }

  async function remove() {
    const ok = await confirm({
      message:
        department.userCount > 0
          ? t("departments.confirmDeleteUsed", { name: department.name, count: department.userCount })
          : t("departments.confirmDelete", { name: department.name }),
      confirmLabel: t("departments.delete"),
      danger: true,
    });
    if (!ok) return;
    startTransition(async () => {
      const res = await deleteDepartment(department.id);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <li className="px-3 py-2">
      {editing ? (
        <form onSubmit={save} className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Input
            aria-label={t("departments.newName")}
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
            <p className="text-xs text-muted-foreground">{tn("departments.users", department.userCount)}</p>
          </div>
          <Button
            size="sm"
            variant="ghost"
            disabled={pending}
            onClick={() => setEditing(true)}
            title={t("departments.rename")}
          >
            <Pencil />
            <span className="sr-only">{t("departments.rename")}</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={pending}
            onClick={remove}
            title={t("departments.delete")}
          >
            <Trash2 />
            <span className="sr-only">{t("departments.delete")}</span>
          </Button>
        </div>
      )}
      {error && <p className="mt-1 text-xs text-destructive">{tr(error)}</p>}
    </li>
  );
}
