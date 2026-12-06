#!/usr/bin/env bash
# Usage:  bash tests/run-sql-tests.sh schema.sql schema.step3.sql schema.step4.sql tests/step4.sql
# Needs a LOCAL, disposable Postgres 16+ (btree_gist, pgcrypto) with PGHOST/PGPORT/PGUSER set to a superuser.
# Builds two throwaway databases with a tiny Supabase shim (roles, auth.jwt(), and a stub of storage.buckets /
# storage.objects with RLS on):
#   fl_s6_reg  = schema + steps 3,4,6, then runs the STEP 4 test file  (proves the Step 6 hardening broke nothing)
#   fl_s6_test = schema + steps 3,4,6, then runs tests/step6.sql
# NEVER point this at a real Supabase project.
set -euo pipefail
[ $# -eq 4 ] || { echo "usage: $0 schema.sql schema.step3.sql schema.step4.sql step4-tests.sql"; exit 2; }
HERE="$(cd "$(dirname "$0")/.." && pwd)"
for DB in fl_s6_reg fl_s6_test; do
  dropdb --if-exists "$DB" >/dev/null 2>&1; createdb "$DB"
  psql -q -d "$DB" -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create function auth.jwt() returns jsonb language sql stable as
$$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create schema storage;
create table storage.buckets (id text primary key, name text not null, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text references storage.buckets(id), name text, owner_id text, created_at timestamptz default now(), unique (bucket_id, name));
alter table storage.objects enable row level security;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant select on storage.buckets to authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
SQL
  for f in "$1" "$2" "$3" "$HERE/supabase/schema.step6.sql"; do
    psql -q -d "$DB" -v ON_ERROR_STOP=1 -f "$f" 2>&1 | grep -v NOTICE || true
  done
done
echo "=== Step 4 regression (with Step 6 applied) ==="
psql -d fl_s6_reg -v ON_ERROR_STOP=1 -f "$4" 2>&1 | grep -v NOTICE | tail -12
echo "=== Step 6 ==="
psql -d fl_s6_test -v ON_ERROR_STOP=1 -f "$HERE/tests/step6.sql" 2>&1 | grep -v NOTICE
