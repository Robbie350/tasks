-- Team default style: Ocean.
-- Everyone still on the old default (Classic, neutral grey) moves to Ocean;
-- people who picked another colour or style keep it. New users start on Ocean.
-- Anyone can switch back in My account > Appearance > Style > Classic.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run:
-- the switch happens only the first time (while the column default is still neutral).

-- Same list as 0021, in case 0021 has not been run yet.
alter table public.profiles drop constraint if exists profiles_accent_check;
alter table public.profiles add constraint profiles_accent_check
  check (accent in (
    'neutral', 'blue', 'green', 'violet', 'orange', 'rose',
    'board', 'calm', 'coral', 'sky', 'ocean', 'forest', 'sunset', 'midnight'
  ));

do $$
begin
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles' and column_name = 'accent') like '%neutral%' then
    update public.profiles set accent = 'ocean' where accent = 'neutral';
    alter table public.profiles alter column accent set default 'ocean';
  end if;
end $$;
