#!/usr/bin/env bash
# Throwaway local Postgres for testing the SQL in supabase/migrations.
#
#   scripts/test-db.sh start   # create a fresh DB with Supabase-like stubs, run every migration twice
#   scripts/test-db.sh psql    # open psql on it (pipe SQL in, or use interactively)
#   scripts/test-db.sh stop    # stop and delete it
#
# Stubs: roles anon / authenticated / service_role, an auth.users table, auth.uid()
# reading the "request.jwt.claim.sub" setting, a supabase_realtime publication and a
# storage.buckets table. Act as a user in tests with:
#   set role authenticated; set request.jwt.claim.sub = '<uuid>';
# Insert users into auth.users with raw_app_meta_data {"role":"manager","full_name":"M1"}
# (the profile is created by the trigger from 0001).
#
# Needs Postgres 16 server binaries (Ubuntu: /usr/lib/postgresql/16/bin) and root (uses su postgres).
set -euo pipefail

DIR=/var/tmp/ttb-pgtest
PORT=5499
BIN=/usr/lib/postgresql/16/bin
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
P=(psql -h "$DIR" -p "$PORT" -U postgres -v ON_ERROR_STOP=1 -q)

case "${1:-}" in
  start)
    "$0" stop >/dev/null 2>&1 || true
    mkdir -p "$DIR" && chown postgres "$DIR"
    su postgres -c "$BIN/initdb -D $DIR/data -A trust >/dev/null && $BIN/pg_ctl -D $DIR/data -o '-p $PORT -k $DIR' -l $DIR/log start >/dev/null"
    "${P[@]}" <<'SQL'
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text,
  raw_app_meta_data jsonb default '{}', raw_user_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
create publication supabase_realtime;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint);
SQL
    for pass in 1 2; do
      for f in "$ROOT"/supabase/migrations/*.sql; do
        "${P[@]}" -f "$f" 2>&1 | grep -vE "NOTICE|wal_level|HINT|^ refk|^------|^ *$|\(1 row\)" || true
      done
    done
    echo "Test DB ready on $DIR:$PORT — all migrations ran twice. Use: $0 psql"
    ;;
  psql)
    exec psql -h "$DIR" -p "$PORT" -U postgres
    ;;
  stop)
    su postgres -c "$BIN/pg_ctl -D $DIR/data stop -m fast" >/dev/null 2>&1 || true
    rm -rf "$DIR"
    echo "Test DB removed."
    ;;
  *)
    echo "usage: $0 start|psql|stop" >&2
    exit 1
    ;;
esac
