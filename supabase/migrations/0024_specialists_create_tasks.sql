-- Specialists create tasks and invite colleagues
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.
-- Needs 0019 (basis and problems) first.
--
-- Rules:
--   create   managers and specialists. A specialist is always on their own task.
--   invite   add people to a task that isn't done: managers on any task, anyone
--            already on the task (invited people get a notification).
--   remove   take someone off a task: managers only. Last person off a To Do
--            task sends it back to Unassigned (like leaving).
--   edit     title / description / priority / due date / basis: managers, and
--            the specialist who created the task.
--   problem  alerts go to the creator if they are a manager, otherwise to all
--            active managers (never to the person who wrote it).
-- Approving, rejecting and deleting stay as before.

alter table public.task_activity drop constraint if exists task_activity_action_check;
alter table public.task_activity add constraint task_activity_action_check check (action in (
  'created', 'assigned', 'grabbed', 'joined', 'left',
  'moved', 'approved', 'rejected', 'edited', 'attached', 'detached',
  'problem', 'problem_solved', 'removed'));

-- ---------------------------------------------------------------------------
-- Who may edit a task's fields: managers, or the specialist who created it.
-- ---------------------------------------------------------------------------
create or replace function public._require_editor(p_task public.tasks)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.current_user_role();
begin
  if v_role = 'manager' then
    return;
  end if;
  if v_role = 'specialist' and p_task.created_by = auth.uid() then
    return;
  end if;
  raise exception 'Only managers and the person who created this task can edit it.' using errcode = '42501';
end;
$$;

revoke all on function public._require_editor(public.tasks) from public, anon, authenticated;

-- Active managers or specialists only (the people a task can be given to).
create or replace function public._check_assignable(p_ids uuid[])
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(p_ids) a
    where not exists (
      select 1 from public.profiles p
      where p.id = a and p.is_active and p.role in ('manager', 'specialist')
    )
  ) then
    raise exception 'Assignees must be active managers or specialists.' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public._check_assignable(uuid[]) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_task: specialists too (same arguments as 0019)
-- ---------------------------------------------------------------------------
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
begin
  if v_role is null or v_role not in ('manager', 'specialist') then
    raise exception 'Only managers and specialists can create tasks.' using errcode = '42501';
  end if;

  -- A specialist always works on the task they create.
  if v_role = 'specialist' and not (v_me = any(v_assignees)) then
    v_assignees := array_append(v_assignees, v_me);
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
  perform public._check_assignable(v_assignees);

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

revoke all on function public.create_task(text, text, public.task_priority, date, uuid[], uuid, text) from public, anon;
grant execute on function public.create_task(text, text, public.task_priority, date, uuid[], uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- add_task_assignees: invite people onto a task
-- ---------------------------------------------------------------------------
create or replace function public.add_task_assignees(p_task_id uuid, p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := auth.uid();
  v_role public.user_role := public._require_worker();
  v_task public.tasks;
  v_new  uuid[];
begin
  v_task := public._lock_task(p_task_id);

  if v_role <> 'manager' and not public._is_assignee(p_task_id, v_me) then
    raise exception 'Only managers and people on this task can invite others.' using errcode = '42501';
  end if;
  if v_task.status = 'done' then
    raise exception 'This task is already done.' using errcode = '55000';
  end if;

  select coalesce(array_agg(distinct a), '{}') into v_new
  from unnest(p_user_ids) a
  where a is not null and not public._is_assignee(p_task_id, a);

  if cardinality(v_new) = 0 then
    return;
  end if;
  perform public._check_assignable(v_new);

  insert into public.task_assignees (task_id, user_id, assigned_by)
  select p_task_id, a, v_me from unnest(v_new) a;

  insert into public.task_activity (task_id, actor_id, action, details)
  select p_task_id, v_me, 'assigned', jsonb_build_object('user_id', a)
  from unnest(v_new) a;

  insert into public.notifications (user_id, task_id, type)
  select a, p_task_id, 'assigned' from unnest(v_new) a where a <> v_me;

  -- Giving an Unassigned task to someone puts it in To Do.
  if v_task.status = 'unassigned' then
    perform public._set_status(p_task_id, 'todo');
    insert into public.task_activity (task_id, actor_id, action, from_status, to_status)
    values (p_task_id, v_me, 'moved', 'unassigned', 'todo');
  end if;
end;
$$;

revoke all on function public.add_task_assignees(uuid, uuid[]) from public, anon;
grant execute on function public.add_task_assignees(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- remove_task_assignee: managers take someone off a task
-- ---------------------------------------------------------------------------
create or replace function public.remove_task_assignee(p_task_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := auth.uid();
  v_task public.tasks;
  v_left int;
begin
  if public.current_user_role() is distinct from 'manager' then
    raise exception 'Only managers can remove people from a task.' using errcode = '42501';
  end if;
  v_task := public._lock_task(p_task_id);

  if v_task.status = 'done' then
    raise exception 'This task is already done.' using errcode = '55000';
  end if;
  if not public._is_assignee(p_task_id, p_user_id) then
    raise exception 'That person is not on this task.' using errcode = '55000';
  end if;

  delete from public.task_assignees where task_id = p_task_id and user_id = p_user_id;
  select count(*) into v_left from public.task_assignees where task_id = p_task_id;

  insert into public.task_activity (task_id, actor_id, action, details)
  values (p_task_id, v_me, 'removed', jsonb_build_object('user_id', p_user_id));

  if v_left = 0 and v_task.status = 'todo' then
    perform public._set_status(p_task_id, 'unassigned');
    insert into public.task_activity (task_id, actor_id, action, from_status, to_status)
    values (p_task_id, v_me, 'moved', 'todo', 'unassigned');
  end if;
end;
$$;

revoke all on function public.remove_task_assignee(uuid, uuid) from public, anon;
grant execute on function public.remove_task_assignee(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- update_task / set_task_basis: managers, or the specialist who created it
-- ---------------------------------------------------------------------------
create or replace function public.update_task(
  p_task_id     uuid,
  p_title       text,
  p_description text,
  p_priority    public.task_priority,
  p_due_date    date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task    public.tasks;
  v_title   text := btrim(coalesce(p_title, ''));
  v_desc    text := nullif(btrim(coalesce(p_description, '')), '');
  v_changed text[] := '{}';
begin
  if char_length(v_title) = 0 then
    raise exception 'A task needs a title.' using errcode = '22023';
  end if;

  v_task := public._lock_task(p_task_id);
  perform public._require_editor(v_task);

  if v_task.title is distinct from v_title then v_changed := array_append(v_changed, 'title'); end if;
  if v_task.description is distinct from v_desc then v_changed := array_append(v_changed, 'description'); end if;
  if v_task.priority is distinct from p_priority then v_changed := array_append(v_changed, 'priority'); end if;
  if v_task.due_date is distinct from p_due_date then v_changed := array_append(v_changed, 'due date'); end if;

  if cardinality(v_changed) = 0 then
    return;
  end if;

  update public.tasks
  set title = v_title, description = v_desc, priority = p_priority, due_date = p_due_date
  where id = p_task_id;

  insert into public.task_activity (task_id, actor_id, action, details)
  values (p_task_id, auth.uid(), 'edited', jsonb_build_object('fields', to_jsonb(v_changed)));
end;
$$;

create or replace function public.set_task_basis(p_task_id uuid, p_basis_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_task public.tasks;
begin
  v_task := public._lock_task(p_task_id);
  perform public._require_editor(v_task);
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
-- set_task_problem: alerts go to managers when a specialist created the task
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
  v_creator_is_manager boolean;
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

  if v_problem is null then
    return;
  end if;

  select exists (
    select 1 from public.profiles
    where id = v_task.created_by and role = 'manager' and is_active
  ) into v_creator_is_manager;

  insert into public.notifications (user_id, task_id, type)
  select p.id, p_task_id, 'problem'
  from public.profiles p
  where p.is_active
    and p.id <> v_me
    and (case when v_creator_is_manager then p.id = v_task.created_by else p.role = 'manager' end);
end;
$$;
