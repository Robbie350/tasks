"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { sendTaskNotifications } from "@/lib/telegram";
import { getCurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type CreateTaskResult = { ok: true; number: number | null } | { ok: false; error: string };

const PRIORITIES = ["low", "medium", "high"];

export async function createTask(
  _prev: CreateTaskResult | null,
  formData: FormData
): Promise<CreateTaskResult> {
  // Friendly early check; the database function enforces the same rule.
  const me = await getCurrentProfile();
  if (!me || (me.role !== "manager" && me.role !== "specialist"))
    return { ok: false, error: "Only managers and specialists can create tasks." };

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const priority = String(formData.get("priority") ?? "medium");
  const dueDate = String(formData.get("due_date") ?? "");
  const assigneeIds = formData.getAll("assignees").map(String);
  const labelIds = formData.getAll("labels").map(String);
  const basisId = String(formData.get("basis_id") ?? "");
  const problem = String(formData.get("problem") ?? "").trim();

  if (!title) return { ok: false, error: "Give the task a title." };
  if (title.length > 200) return { ok: false, error: "Keep the title under 200 characters." };
  if (!PRIORITIES.includes(priority)) return { ok: false, error: "Choose a priority." };
  if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate))
    return { ok: false, error: "That due date isn't valid." };
  if (problem.length > 500) return { ok: false, error: "A problem can have up to 500 characters." };

  let newNumber: number | null = null;
  try {
    const supabase = await createClient();
    const { data: taskId, error } = await supabase.rpc("create_task", {
      p_title: title,
      p_description: description || null,
      p_priority: priority,
      p_due_date: dueDate || null,
      p_assignee_ids: assigneeIds,
      // Only sent when filled in, so creating tasks keeps working before script 0019.
      ...(basisId ? { p_basis_id: basisId } : {}),
      ...(problem ? { p_problem: problem } : {}),
    });
    if (error) {
      // Before script 0024 the database still allows managers only.
      if (me.role === "specialist" && error.message === "Only managers can create tasks.")
        return {
          ok: false,
          error: "Creating tasks as a specialist needs the database script 0024_specialists_create_tasks.sql. Ask the admin to run it in Supabase.",
        };
      return { ok: false, error: error.message };
    }
    if (labelIds.length > 0 && taskId && me.role === "manager") {
      await supabase.rpc("set_task_labels", { p_task_id: taskId, p_label_ids: labelIds });
    }
    const { data: created } = await supabase.from("tasks").select("number").eq("id", taskId).maybeSingle();
    newNumber = (created?.number as number | undefined) ?? null;
  } catch (e) {
    console.error("create_task failed", e);
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }

  after(sendTaskNotifications);
  revalidatePath("/");
  return { ok: true, number: newNumber };
}
