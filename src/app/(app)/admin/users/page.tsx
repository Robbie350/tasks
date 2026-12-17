import type { Metadata } from "next";
import { getI18n } from "@/i18n/server";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { Department, Profile, TaskBasis } from "@/lib/types";
import { AddUserForm } from "./add-user-form";
import { NamedListSection } from "./named-list-section";
import { UserRow } from "./user-row";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: `${t("users.title")} · ${t("common.appName")}` };
}

export default async function UsersPage() {
  const me = await requireRole("admin");
  const { t } = await getI18n();

  const supabase = await createClient();
  const { data: users, error } = await supabase
    .from("profiles")
    .select("*")
    .order("is_active", { ascending: false })
    .order("full_name")
    .returns<Profile[]>();

  // null when the departments script (0018) hasn't been run yet: the page then
  // works as before, without department fields.
  const { data: departmentRows, error: departmentsError } = await supabase
    .from("departments")
    .select("id, name")
    .order("name")
    .returns<Department[]>();
  const departments = departmentsError ? null : (departmentRows ?? []);

  // null when script 0019 hasn't been run yet.
  const { data: basisRows, error: basesError } = await supabase
    .from("task_bases")
    .select("id, name")
    .order("name")
    .returns<TaskBasis[]>();
  const bases = basesError ? null : (basisRows ?? []);

  const activeCount = users?.filter((u) => u.is_active).length ?? 0;

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("users.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {t("users.summary", { active: activeCount, inactive: (users?.length ?? 0) - activeCount })}
          </p>
        </div>
        <AddUserForm departments={departments} />
      </div>

      {error ? (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {t("users.loadError", { error: error.message })}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
          <table className="data-table w-full min-w-[760px] text-sm">
            <thead className="border-b text-left text-xs text-muted-foreground uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">{t("users.colName")}</th>
                <th className="px-4 py-3 font-medium">{t("users.colEmail")}</th>
                <th className="px-4 py-3 font-medium">{t("users.colRole")}</th>
                {departments && <th className="px-4 py-3 font-medium">{t("users.colDepartment")}</th>}
                <th className="px-4 py-3 font-medium">{t("users.colStatus")}</th>
                <th className="px-4 py-3 text-right font-medium">{t("users.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((user) => (
                <UserRow key={user.id} user={user} isSelf={user.id === me.id} departments={departments} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {departments ? (
        <NamedListSection
          kind="departments"
          items={departments.map((d) => ({
            ...d,
            userCount: users?.filter((u) => u.department_id === d.id).length ?? 0,
          }))}
        />
      ) : (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {t("departments.needsScript")}
        </p>
      )}

      {bases ? (
        <NamedListSection kind="bases" items={bases} />
      ) : (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {t("bases.needsScript")}
        </p>
      )}
    </main>
  );
}
