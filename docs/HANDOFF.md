# Hand-off: Team Task Board (state as of 15 Dec 2026, commit b59b3d6)

Everything needed to continue the project in a new chat.

## 1. What it is
An internal kanban board for one team (Uzbekistan; EN / RU / UZ), built step by
step from the original spec (`Team_Task_Board_Spec.pdf`, summarised below) and then
extended in phases A–G plus several follow-up requests.

- **Live site:** https://tasks.overlysecuredomain.com
- **Repo:** https://github.com/Robbie350/tasks (branch `main`, public)
- **Admin:** Akbarali Fozilov (signs in with the owner's email)

## 2. Infrastructure
| Piece | Details |
|---|---|
| VPS | Oracle Cloud free tier, **ARM (Ampere)**, 12 GB RAM, 100 GB, Ubuntu, IP `129.146.74.16`. Also runs Nextcloud, Navidrome, Kanboard, Cockpit and **Coolify v4.1.2** (Coolify's proxy owns ports 80/443). |
| Hosting | Coolify project **Tasks** → app **tasks**: source = public GitHub repo, branch `main`, **Build Pack: Dockerfile**, port **3000**, domain `https://tasks.overlysecuredomain.com`, health check path `/api/health`. **No auto-deploy**: the owner presses **Redeploy** after each push. |
| Build | `next.config.ts` limits the build to 2 workers + webpack memory optimisations, because a build once died silently ("Collecting page data") on the shared VPS. A later build failure that died within seconds was fixed by simply redeploying. If builds die again: check `free -h`, `df -h`, `dmesg` for OOM; suggested fix is a 4 GB swap file. |
| Env vars (Coolify) | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key) — **Buildtime + Runtime**; `SUPABASE_SERVICE_ROLE_KEY` (secret key) and `TELEGRAM_BOT_TOKEN` — **Runtime only**. |
| Supabase | Cloud project ref `onaobuxxparcpwrahrsu` (Europe), free plan. Sign-ups disabled; "Automatically expose new tables" **off** (so every table needs explicit grants); automatic RLS on. Storage buckets: `task-files` (private, 25 MB), `avatars` (public, 2 MB, random file names). |
| Telegram | Bot **@cbuteam_tasks_bot**. Webhook connected by the admin from My account → "Connect bot to this site" (stores the site URL in `app_settings.app_url`). Linking was confirmed working. |
| Backups | Nightly `pg_dump` at 03:15 (server time) via cron on the VPS: `~/tasks-repo/deploy/backup.sh` (a clone of the repo), connection string in `~/.tasks-backup.env` (Supabase **Session pooler**, port 5432), files in `~/tasks-backups`, kept 14 days. First manual backup succeeded (21 KB). The owner was given the cron command; confirm it's in `crontab -l`. Storage files are **not** in the backup. |

## 3. Database scripts (supabase/migrations)
Run in order in the Supabase SQL Editor; all are safe to re-run.

| Script | Adds |
|---|---|
| 0001_profiles | profiles, roles, auto-profile trigger, RLS helpers `current_user_role()`, `is_active_user()` |
| 0002_admin_access | grants for the service role on profiles |
| 0003_tasks | tasks, task_assignees, task_activity, `create_task()` |
| 0004_task_flow | task_notes, notifications, grab/join/leave/move/approve/reject/update functions |
| 0005_notes | add/edit/delete note functions |
| 0006_realtime_notifications | `mark_notifications_read()`, Realtime publication |
| 0007_preferences | theme / accent / locale on profiles, `update_my_profile()` |
| 0008_personal_board | personal columns / cards / labels / settings (owner-only RLS) |
| 0009_archive_and_labels | `done_at`, team labels, `set_task_labels()` |
| 0010_checklists_attachments | task checklist, attachments + private bucket |
| 0011_reports_avatars | report functions, `set_my_avatar()`, avatars bucket |
| 0012_telegram | Telegram links, link codes, notification send queue |
| 0013_board_columns | admin-managed steps inside To Do / In Progress / Review |
| 0014_task_numbers | permanent task numbers #1, #2… |
| 0015_dashboard | `dashboard_last_activity()` |
| 0016_delete_task | `delete_task()` (admin) |
| 0017_delete_user | user deletion (history kept as "Former user"), `prepare_user_delete()` |
| 0018_departments | admin-managed departments; each user can belong to one (Users screen) |
| 0019_basis_and_problems | task Basis (admin-managed list, picked by managers) and Problem (written by people on the task / managers; notifies the creating manager) |
| 0020_registry | `finished_late()` for the Registry's on-time / late filter |
| 0021_styles | widens `profiles_accent_check` for the 8 personal styles (stored in `accent`) |
| 0022_density_text_size | `density`, `text_size` on profiles; `update_my_profile()` takes them (6 arguments) |
| 0023_default_style_ocean | default `accent` = ocean; moves existing neutral users once |
| 0024_specialists_create_tasks | `create_task` for specialists, `add_task_assignees`, `remove_task_assignee`, `_require_editor` (managers or the creator), problem alerts to managers |

**Deployment status:** the owner confirmed through roughly 0012 and the dashboard
being deployed. Whether **0013–0017** have all been run, and whether the latest
commit (`b59b3d6`) is deployed, was **not confirmed** — ask at the start. The Board
and Dashboard fall back to basic columns if a newer script is missing, and the
Dashboard shows the real error instead of crashing.

## 4. Roles and rules (what the database enforces)
- **Admin:** manages users (add, edit name/role/password, deactivate, reactivate,
  **delete**), manages board columns/steps, **deletes tasks**, sees Reports and the
  Team dashboard. Cannot create, move or approve tasks. Can't change own role or
  deactivate/delete self.
- **Manager:** creates/edits any task, labels, assigns, invites and **removes**
  people; approves/rejects only tasks they are **not** on (reject needs a note);
  sees Reports.
- **Specialist:** grabs, joins, leaves, moves own tasks forward, notes,
  checklists, files. Since 0024 also **creates tasks** (always on them),
  **invites** colleagues onto tasks they're on, and edits tasks they created
  (not labels). Problem alerts on their tasks go to all managers.
- **Flow:** Unassigned → To Do → In Progress → Review → Done. Assignees move one
  step at a time (through admin-added steps); a task leaves a stage only from its
  last step; approve only from the last Review step; reject from any Review step
  back to the first In Progress step. Join allowed in To Do / In Progress / Review.
  Last person leaving a To Do task → Unassigned; In Progress / Review stay put.
  Done tasks archive after 14 days (still in the Registry).
- Deactivated users see nothing (RLS) and can't sign in (banned in Auth).

## 5. Features (where to find them)
| Area | Files |
|---|---|
| Login, session, roles | `src/app/login`, `src/middleware.ts`, `src/lib/auth.ts` |
| Team board, drag and drop, task panel, notes/files/activity tabs, checklist, labels, steps menu | `src/components/board/*`, `src/app/(app)/page.tsx`, `src/app/(app)/task-actions.ts`, `src/lib/rules.ts`, `src/lib/board.ts` |
| Dashboard (My work / Team) | `src/app/(app)/dashboard/*`, `src/lib/dashboard.ts` |
| Registry (all tasks in the PDF layout: basis, assignee, department, execution status, days left, problem; filters, CSV export; `/archive` redirects) | `src/app/(app)/registry/*`, `src/lib/archive.ts`, `src/lib/archive-query.ts`, `src/lib/execution.ts` (status rules, Tashkent dates). Summary above the table (cards, per-person bars, status split, important issues): `registry-summary.tsx`, `src/lib/registry-summary.ts`; chart colours `--viz-*` in `globals.css` (validated with the dataviz palette checker, light + dark) |
| Reports | `src/app/(app)/reports/*` |
| My board (personal) | `src/app/(app)/me`, `src/components/personal/*` |
| Users (admin) | `src/app/(app)/admin/users/*` |
| My account (name, photo, password, language, theme, Telegram, admin bot setup) | `src/app/(app)/account/*` |
| Styles (8 full looks + Classic with accent colours): tokens per `[data-accent]` in `globals.css` (header, column, card, board surface, font, radius); density / text size via `data-density` / `data-text` on `<html>` (CSS hooks `task-card*`, `board-column*`, `data-table`); fonts from `next/font` in `src/app/layout.tsx`; list in `src/lib/preferences.ts` | `globals.css`, `preferences.ts`, `account/forms.tsx` |
| Notifications bell, live updates | `src/components/notification-bell.tsx`, `src/components/realtime-refresher.tsx` |
| Telegram | `src/lib/telegram.ts`, `src/app/api/telegram/webhook/route.ts` |
| Translations | `src/i18n/{en,ru,uz}.ts` |
| Themes | `src/app/globals.css`, `src/lib/preferences.ts` |
| Deployment / backup | `Dockerfile`, `deploy/DEPLOY.md`, `deploy/backup.sh` |
| Docs | `docs/dashboards-plan.md` (dashboard brainstorm/brief), `docs/qa-agent-prompt.md` (prompt for the owner's "Hermes" QA agent) |

Cards show: `#number`, title, labels, assignee circles **with names** (one: full
name; two: first names; 3+: "First +N"), the creating **manager** line, due date
(red when overdue), checklist progress, file and note counts.

## 6. QA so far
A first automated QA pass (Hermes agent) found no real bugs but covered only about
half the app (single browser session, no screenshots, no phone). Fixed from it:
in-app confirm dialogs, "Task #N created" message, clearer column menu and hint.
**Still untested end to end:** approve/reject with two managers, file
upload/download against real Storage, Registry search + CSV export on real data,
live updates between two users, Reports with real data, phone layout on a real
device, RU/UZ wording review by a native speaker, deleting a real user/task.

Clean-up still to do on the live site: delete the `QA-` users, `QA-` tasks and the
`QA-Step-InProgress` column left by the QA run; delete
`/home/ubuntu/qa_ttb_credentials.md` on the VPS if not already done.

## 7. Ideas discussed but not built
- @mentions in notes; due-date reminders and daily digest on Telegram; recurring
  tasks; subtasks; calendar view; task templates; time tracking; dependencies;
  bulk actions; keyboard shortcuts; install as phone app (PWA); email
  notifications; multiple boards.
- Recycle bin for deleted tasks (30-day undo).
- Warning when demoting a user (QA UX-04); visual grouping of steps under a stage
  header (UX-05).
- Open question to the owner: should the Dashboard be the start page instead of
  the Board?

## 8. Working pattern that worked well
Small, complete changes → database script tested locally → UI rendered with sample
data and checked (desktop, phone, dark, RU/UZ) → lint/typecheck/build → commit +
push → tell the owner: which SQL script to run, which commit to look for in
Coolify, and exactly what to click to test.
