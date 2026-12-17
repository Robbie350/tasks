-- Personal styles: 8 full looks (colours, shapes, font) on top of the
-- 6 accent colours. A style is stored in profiles.accent, so the existing
-- update_my_profile() function saves it; this script only widens the list.
-- Run once in Supabase: SQL Editor -> New query -> paste -> Run. Safe to re-run.

alter table public.profiles drop constraint if exists profiles_accent_check;
alter table public.profiles add constraint profiles_accent_check
  check (accent in (
    'neutral', 'blue', 'green', 'violet', 'orange', 'rose',
    'board', 'calm', 'coral', 'sky', 'ocean', 'forest', 'sunset', 'midnight'
  ));
