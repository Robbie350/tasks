# Team Task Board — working notes for Claude

Read `docs/HANDOFF.md` first: it has the full state of the project, the
infrastructure, what is deployed and what is still open.

## The person
- Owner/admin of the app: Akbarali Fozilov (GitHub: Robbie350). Not a developer:
  explain in plain language, give copy-paste commands one per code block, and
  say exactly where to click (Coolify, Supabase).
- The team uses English, Russian and Uzbek.

## Stack
Next.js 15 (App Router, TypeScript, standalone output) · Tailwind v4 + shadcn-style
components in `src/components/ui` · Supabase (Postgres + RLS, Auth, Realtime,
Storage) · dnd-kit · deployed by Coolify (Dockerfile) on an Oracle ARM VPS.

## Rules that must not be broken
1. **Permissions live in the database.** Every write goes through a
   `security definer` function that checks the caller's role (or an RLS policy).
   The UI only hides buttons. `src/lib/rules.ts` mirrors the rules for the UI; the
   database wins if they disagree.
2. **New database changes = a new numbered script** in `supabase/migrations/`
   (next number after the highest). Scripts must be safe to run twice
   (`if not exists`, `create or replace`, `drop policy if exists`). Add a row to
   `supabase/README.md`. The owner runs them by hand in the Supabase SQL Editor,
   so always tell them which script to run.
3. **Test SQL locally** with `scripts/test-db.sh start` (throwaway Postgres with
   Supabase stubs, runs every migration twice), then act as users with
   `set role authenticated; set request.jwt.claim.sub = '<uuid>';`.
4. **Every user-visible string goes in `src/i18n/en.ts`** and the same key in
   `ru.ts` and `uz.ts` (TypeScript enforces matching keys). Server/database error
   messages are translated by their English text in `serverMessages` (ru/uz).
   Use `getI18n()` on the server, `useT()` in client components.
5. **The secret key** (`SUPABASE_SERVICE_ROLE_KEY`) is used only in server code
   (`src/lib/supabase/admin.ts`, marked `server-only`) and only after an admin /
   permission check.
6. **No native `window.confirm()`** — use `useConfirm()` from
   `src/components/confirm-dialog.tsx`.
7. Dark mode: every hard-coded colour class needs a `dark:` variant.

## Before saying something works
- `npm run lint`, `npx tsc --noEmit`, `npm run build` must be clean.
- For UI changes, render with sample data and screenshot (Playwright is
  pre-installed): create a temporary page in `src/app/zz-preview/page.tsx` that
  renders the component with fake props; build; run `node .next/standalone/server.js`
  (copy `.next/static` into `.next/standalone/.next/` first) on a fresh port; then
  **delete `src/app/zz-preview`** before committing. Pages behind login need
  `/zz-preview` temporarily added to `PUBLIC_PATHS` in
  `src/lib/supabase/middleware.ts` — revert it after.
- Check phone width (390 px) and dark mode for layout changes.
- Say clearly what could not be tested here (anything needing the real Supabase,
  Telegram, or the VPS).

## Git
- Work on `main`; commit and push after each finished change (the owner deploys
  from GitHub `Robbie350/tasks`, branch `main`, by pressing Redeploy in Coolify).
- Commit author: `-c user.name="Robbie Stewart" -c user.email=stewartrobbie350@gmail.com`.
- After pushing, tell the owner the commit hash to look for in Coolify, and any
  SQL script to run first.
