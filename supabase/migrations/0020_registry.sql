-- Registry: "finished late" for filtering finished tasks by on-time / late
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.
--
-- finished_late(task) is a computed field: the Registry asks for
-- tasks?finished_late=is.true. A task is late when it was finished (in
-- Uzbekistan time) after its due date. Tasks without a due date are never late.

create or replace function public.finished_late(t public.tasks)
returns boolean
language sql
stable
set search_path = ''
as $$
  select t.status = 'done'
     and t.due_date is not null
     and t.done_at is not null
     and (t.done_at at time zone 'Asia/Tashkent')::date > t.due_date;
$$;

revoke all on function public.finished_late(public.tasks) from public, anon;
grant execute on function public.finished_late(public.tasks) to authenticated;
