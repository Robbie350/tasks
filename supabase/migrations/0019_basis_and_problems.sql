-- Task basis (Асос) and problems (Муаммо)
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.
--
-- * task_bases: the admin keeps a list of "basis" types (e.g. Chairman's order,
--   Work plan, Meeting minutes). A manager picks one when creating or editing a
--   task. Deleting a basis type leaves its tasks with none.
-- * tasks.problem: a short text that people on the task (or a manager) write
--   when they are stuck, and clear when it's solved. Writing one notifies the
--   manager who created the task (bell + Telegram).

-- ---------------------------------------------------------------------------
-- Basis list
-- ---------------------------------------------------------------------------
create table if not exists public.task_bases (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  created_at  timestamptz not null default now()
);

create unique index if not exists task_bases_name_unique on public.task_bases (lower(btrim(name)));

alter table public.task_bases enable row level security;
revoke all on public.task_bases from anon, authenticated;
grant select on public.task_bases to authenticated;
grant select, insert, update, delete on public.task_bases to service_role;

drop policy if exists "Active users can view task bases" on public.task_bases;
create policy "Active users can view task bases" on public.task_bases
  for select to authenticated using (public.is_active_user());

-- A starting list, only when the table is empty (so a re-run doesn't bring
-- back types the admin deleted).
insert into public.task_bases (name)
select n from unnest(array[
  'Rais topshirig‘i', 'Ish rejasi', 'Yig‘ilish bayonnomasi',
  'Boshqaruv qarori', 'Murojaat natijasi', 'Xalqaro loyiha rejasi'
]) n
where not exists (select 1 from public.task_bases);

-- ---------------------------------------------------------------------------
-- New task columns
-- ---------------------------------------------------------------------------
alter table public.tasks
  add column if not exists basis_id uuid references public.task_bases (id) on delete set null;
alter table public.tasks
  add column if not exists problem text check (problem is null or char_length(problem) between 1 and 500);
alter table public.tasks
  add column if not exists problem_by uuid references public.profiles (id) on delete set null;
alter table public.tasks
  add column if not exists problem_at timestamptz;

-- New activity and notification types.
alter table public.task_activity drop constraint if exists task_activity_action_check;
alter table public.task_activity add constraint task_activity_action_check check (action in (
  'created', 'assigned', 'grabbed', 'joined', 'left',
  'moved', 'approved', 'rejected', 'edited', 'attached', 'detached',
  'problem', 'problem_solved'));

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
  check (type in ('assigned', 'rejected', 'problem'));

-- ---------------------------------------------------------------------------
-- Admin: manage the basis list
-- ---------------------------------------------------------------------------
create or replace function public._require_basis_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_user_role() is distinct from 'admin' then
    raise exception 'Only the admin can manage the basis list.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public._require_basis_admin() from public, anon, authenticated;

create or replace function public._check_basis_name(p_name text, p_except uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 80 then
    raise exception 'A basis name can have 1 to 80 characters.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.task_bases
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_except
  ) then
    raise exception 'A basis with this name already exists.' using errcode = '23505';
  end if;
  return v_name;
end;
$$;
revoke all on function public._check_basis_name(text, uuid) from public, anon, authenticated;

create or replace function public.add_task_basis(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public._require_basis_admin();
  insert into public.task_bases (name)
  values (public._check_basis_name(p_name, null))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.rename_task_basis(p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_basis_admin();
  update public.task_bases set name = public._check_basis_name(p_name, p_id) where id = p_id;
  if not found then
    raise exception 'That basis no longer exists.' using errcode = 'P0002';
  end if;
end;
$$;

-- Tasks with this basis keep everything else; their basis becomes empty.
create or replace function public.delete_task_basis(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_basis_admin();
  delete from public.task_bases where id = p_id;
  if not found then
    raise exception 'That basis no longer exists.' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Managers: set a task's basis
-- ---------------------------------------------------------------------------
create or replace function public.set_task_basis(p_task_id uuid, p_basis_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
begin
  if public.current_user_role() is distinct from 'manager' then
    raise exception 'Only managers can edit tasks.' using errcode = '42501';
  end if;
  v_task := public._lock_task(p_task_id);
  if p_basis_id is not null and not exists (select 1 from public.task_bases where id = p_basis_id) then
    raise exception 'That basis no longer exists.' using errcode = 'P0002';
  end if;
  if v_task.basis_id is not distinct from p_basis_id then
    return;
  end if;

  update public.tasks set basis_id = p_basis_id where id = p_task_id;

  insert into public.task_activity (task_id, actor_id, action, details)
  values (p_task_id, auth.uid(), 'edited', jsonb_build_object('fields', jsonb_build_array('basis')));
end;
$$;

-- ---------------------------------------------------------------------------
-- People on the task and managers: write or clear the problem
-- ---------------------------------------------------------------------------
create or replace function public.set_task_problem(p_task_id uuid, p_problem text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me      uuid := auth.uid();
  v_role    public.user_role := public._require_worker();
  v_task    public.tasks;
  v_problem text := nullif(btrim(coalesce(p_problem, '')), '');
begin
  v_task := public._lock_task(p_task_id);

  if v_role <> 'manager' and not public._is_assignee(p_task_id, v_me) then
    raise exception 'Only managers and people on this task can report a problem.' using errcode = '42501';
  end if;
  if char_length(v_problem) > 500 then
    raise exception 'A problem can have up to 500 characters.' using errcode = '22023';
  end if;
  if v_problem is not null and v_task.status = 'done' then
    raise exception 'This task is already done.' using errcode = '55000';
  end if;
  if v_task.problem is not distinct from v_problem then
    return;
  end if;

  update public.tasks
  set problem    = v_problem,
      problem_by = case when v_problem is null then null else v_me end,
      problem_at = case when v_problem is null then null else now() end
  where id = p_task_id;

  insert into public.task_activity (task_id, actor_id, action, details)
  values (
    p_task_id, v_me,
    case when v_problem is null then 'problem_solved' else 'problem' end,
    case when v_problem is null then '{}'::jsonb else jsonb_build_object('text', v_problem) end
  );

  -- Tell the manager who created the task (unless they wrote it themselves).
  if v_problem is not null and v_task.created_by is not null and v_task.created_by <> v_me then
    insert into public.notifications (user_id, task_id, type)
    select p.id, p_task_id, 'problem'
    from public.profiles p
    where p.id = v_task.created_by and p.is_active;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_task: now also takes a basis and an optional problem.
-- (Same rules as before; the old 5-argument version is replaced.)
-- ---------------------------------------------------------------------------
drop function if exists public.create_task(text, text, public.task_priority, date, uuid[]);

create or replace function public.create_task(
  p_title        text,
  p_description  text default null,
  p_priority     public.task_priority default 'medium',
  p_due_date     date default null,
  p_assignee_ids uuid[] default '{}',
  p_basis_id     uuid default null,
  p_problem      text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me        uuid := auth.uid();
  v_role      public.user_role := public.current_user_role();
  v_assignees uuid[] := coalesce(
                          (select array_agg(distinct a) from unnest(p_assignee_ids) a where a is not null),
                          '{}');
  v_problem   text := nullif(btrim(coalesce(p_problem, '')), '');
  v_status    public.task_status;
  v_task_id   uuid;
  v_bad       int;
begin
  if v_role is distinct from 'manager' then
    raise exception 'Only managers can create tasks.' using errcode = '42501';
  end if;

  if p_title is null or char_length(btrim(p_title)) = 0 then
    raise exception 'A task needs a title.' using errcode = '22023';
  end if;

  if p_basis_id is not null and not exists (select 1 from public.task_bases where id = p_basis_id) then
    raise exception 'That basis no longer exists.' using errcode = 'P0002';
  end if;

  if char_length(v_problem) > 500 then
    raise exception 'A problem can have up to 500 characters.' using errcode = '22023';
  end if;

  select count(*) into v_bad
  from unnest(v_assignees) a
  where not exists (
    select 1 from public.profiles p
    where p.id = a and p.is_active and p.role in ('manager', 'specialist')
  );
  if v_bad > 0 then
    raise exception 'Assignees must be active managers or specialists.' using errcode = '22023';
  end if;

  v_status := case when cardinality(v_assignees) > 0 then 'todo' else 'unassigned' end;

  insert into public.tasks (
    title, description, status, priority, due_date, position, created_by,
    basis_id, problem, problem_by, problem_at)
  values (
    btrim(p_title),
    nullif(btrim(coalesce(p_description, '')), ''),
    v_status,
    coalesce(p_priority, 'medium'),
    p_due_date,
    public._next_position(v_status),
    v_me,
    p_basis_id,
    v_problem,
    case when v_problem is null then null else v_me end,
    case when v_problem is null then null else now() end
  )
  returning id into v_task_id;

  insert into public.task_activity (task_id, actor_id, action, to_status, details)
  values (v_task_id, v_me, 'created', v_status, jsonb_build_object('title', btrim(p_title)));

  insert into public.task_assignees (task_id, user_id, assigned_by)
  select v_task_id, a, v_me from unnest(v_assignees) a;

  insert into public.task_activity (task_id, actor_id, action, details)
  select v_task_id, v_me, 'assigned', jsonb_build_object('user_id', a)
  from unnest(v_assignees) a;

  insert into public.notifications (user_id, task_id, type)
  select a, v_task_id, 'assigned' from unnest(v_assignees) a where a <> v_me;

  return v_task_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Telegram: problem notifications carry the problem text.
-- ---------------------------------------------------------------------------
create or replace function public.claim_telegram_batch(p_limit int default 50)
returns table (
  notification_id uuid, type text, task_id uuid, task_title text,
  chat_id bigint, locale text, note text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.notifications n set telegram_sent_at = now()
  where n.telegram_sent_at is null
    and not exists (
      select 1 from public.telegram_links l join public.profiles p on p.id = l.user_id
      where l.user_id = n.user_id and p.is_active);

  return query
  with claimed as (
    update public.notifications n set telegram_sent_at = now()
    where n.id in (
      select id from public.notifications
      where telegram_sent_at is null
      order by created_at
      limit greatest(1, least(p_limit, 200))
      for update skip locked)
    returning n.id, n.type, n.task_id, n.user_id
  )
  select c.id, c.type, c.task_id, t.title, l.chat_id, p.locale,
         case
           when c.type = 'rejected' then (
             select tn.body from public.task_notes tn
             where tn.task_id = c.task_id and tn.is_rejection
             order by tn.created_at desc limit 1)
           when c.type = 'problem' then t.problem
         end
  from claimed c
  join public.tasks t on t.id = c.task_id
  join public.telegram_links l on l.user_id = c.user_id
  join public.profiles p on p.id = c.user_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Who can call what
-- ---------------------------------------------------------------------------
revoke all on function public.add_task_basis(text) from public, anon;
revoke all on function public.rename_task_basis(uuid, text) from public, anon;
revoke all on function public.delete_task_basis(uuid) from public, anon;
revoke all on function public.set_task_basis(uuid, uuid) from public, anon;
revoke all on function public.set_task_problem(uuid, text) from public, anon;
revoke all on function public.create_task(text, text, public.task_priority, date, uuid[], uuid, text) from public, anon;
revoke all on function public.claim_telegram_batch(int) from public, anon, authenticated;

grant execute on function public.add_task_basis(text) to authenticated;
grant execute on function public.rename_task_basis(uuid, text) to authenticated;
grant execute on function public.delete_task_basis(uuid) to authenticated;
grant execute on function public.set_task_basis(uuid, uuid) to authenticated;
grant execute on function public.set_task_problem(uuid, text) to authenticated;
grant execute on function public.create_task(text, text, public.task_priority, date, uuid[], uuid, text) to authenticated;
grant execute on function public.claim_telegram_batch(int) to service_role;
