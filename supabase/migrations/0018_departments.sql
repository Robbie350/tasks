-- Departments: the admin keeps a list of departments and puts each user in one
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.
--
-- * departments: a simple list (name only), visible to every active user
--   (the Registry shows each assignee's department)
-- * profiles.department_id: optional; deleting a department leaves its users
--   with no department
-- * only the admin adds / renames / deletes departments (functions below);
--   a user's department is set by the admin from the Users screen (server code
--   with the secret key, after an admin check), like name and role

create table if not exists public.departments (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  created_at  timestamptz not null default now()
);

create unique index if not exists departments_name_unique on public.departments (lower(btrim(name)));

alter table public.departments enable row level security;
revoke all on public.departments from anon, authenticated;
grant select on public.departments to authenticated;
grant select, insert, update, delete on public.departments to service_role;

drop policy if exists "Active users can view departments" on public.departments;
create policy "Active users can view departments" on public.departments
  for select to authenticated using (public.is_active_user());

alter table public.profiles
  add column if not exists department_id uuid references public.departments (id) on delete set null;
create index if not exists profiles_department on public.profiles (department_id);

-- ---------------------------------------------------------------------------
-- Admin: manage the list
-- ---------------------------------------------------------------------------
create or replace function public._require_department_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if public.current_user_role() is distinct from 'admin' then
    raise exception 'Only the admin can manage departments.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public._require_department_admin() from public, anon, authenticated;

create or replace function public._check_department_name(p_name text, p_except uuid)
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
    raise exception 'A department name can have 1 to 80 characters.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.departments
    where lower(btrim(name)) = lower(v_name) and id is distinct from p_except
  ) then
    raise exception 'A department with this name already exists.' using errcode = '23505';
  end if;
  return v_name;
end;
$$;
revoke all on function public._check_department_name(text, uuid) from public, anon, authenticated;

create or replace function public.add_department(p_name text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform public._require_department_admin();
  insert into public.departments (name)
  values (public._check_department_name(p_name, null))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.rename_department(p_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_department_admin();
  update public.departments
  set name = public._check_department_name(p_name, p_id)
  where id = p_id;
  if not found then
    raise exception 'That department no longer exists.' using errcode = 'P0002';
  end if;
end;
$$;

-- Users in the department are kept, with no department (ON DELETE SET NULL).
create or replace function public.delete_department(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._require_department_admin();
  delete from public.departments where id = p_id;
  if not found then
    raise exception 'That department no longer exists.' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.add_department(text) from public, anon;
revoke all on function public.rename_department(uuid, text) from public, anon;
revoke all on function public.delete_department(uuid) from public, anon;
grant execute on function public.add_department(text) to authenticated;
grant execute on function public.rename_department(uuid, text) to authenticated;
grant execute on function public.delete_department(uuid) to authenticated;
