-- Personal "Density" (comfortable / compact) and "Text size" (normal / large).
-- Saved on the profile so they follow the user to every device.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.

alter table public.profiles
  add column if not exists density   text not null default 'comfortable',
  add column if not exists text_size text not null default 'normal';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_density_check') then
    alter table public.profiles add constraint profiles_density_check
      check (density in ('comfortable', 'compact'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_text_size_check') then
    alter table public.profiles add constraint profiles_text_size_check
      check (text_size in ('normal', 'large'));
  end if;
end $$;

-- The same function as in 0007, with two more optional settings.
drop function if exists public.update_my_profile(text, text, text, text);

create or replace function public.update_my_profile(
  p_full_name text default null,
  p_theme     text default null,
  p_accent    text default null,
  p_locale    text default null,
  p_density   text default null,
  p_text_size text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_active_user() then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  if p_full_name is not null and char_length(btrim(p_full_name)) not between 1 and 100 then
    raise exception 'Enter a name (up to 100 characters).' using errcode = '22023';
  end if;

  update public.profiles
  set full_name = coalesce(nullif(btrim(p_full_name), ''), full_name),
      theme     = coalesce(p_theme, theme),
      accent    = coalesce(p_accent, accent),
      locale    = coalesce(p_locale, locale),
      density   = coalesce(p_density, density),
      text_size = coalesce(p_text_size, text_size)
  where id = auth.uid();
end;
$$;

revoke all on function public.update_my_profile(text, text, text, text, text, text) from public, anon;
grant execute on function public.update_my_profile(text, text, text, text, text, text) to authenticated;
