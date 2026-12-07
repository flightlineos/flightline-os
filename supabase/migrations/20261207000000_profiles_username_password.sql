-- Username + password sign-in, and the profile columns the app already writes.
-- Safe to run more than once. Run it in the Supabase dashboard: SQL Editor -> paste -> Run.

-- 1. Columns from 20261129170000_people_medical_and_license_docs.sql (never applied in some projects;
--    without them every member save fails and silently falls back to non-persistent storage).
alter table public.profiles
  add column if not exists medical_class text,
  add column if not exists medical_doc_path text,
  add column if not exists driver_license_expires_at date,
  add column if not exists driver_license_doc_path text;

-- 2. Credentials. Usernames are unique across all schools (case-insensitive) so sign-in is unambiguous.
alter table public.profiles
  add column if not exists username text,
  add column if not exists password_hash text,
  add column if not exists must_change_password boolean not null default false;

create unique index if not exists profiles_username_lower_key on public.profiles (lower(username));

alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles
  add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9][a-z0-9._-]{2,31}$');

-- 3. Only the server (service role, which bypasses RLS) may read these tables. With RLS on and no
--    policies, the anon and tenant-JWT roles get nothing, so password hashes are never exposed.
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.organization_members enable row level security;
