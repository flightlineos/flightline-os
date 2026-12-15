-- (Unused: the parent feature was removed 2026-12-15. Columns kept, they are empty and harmless.)
-- Parent / guardian for a student (usually a minor). Parents don't get a login: they get a private,
-- signed link to a read-only page (and can pay the balance), plus copies of booking, receipt and
-- lesson-note emails. Bumping guardian_link_version invalidates every link sent before.
alter table public.people
  add column if not exists is_minor boolean not null default false,
  add column if not exists guardian_name text,
  add column if not exists guardian_email text,
  add column if not exists guardian_phone text,
  add column if not exists guardian_link_version integer not null default 1,
  add column if not exists guardian_link_sent_at timestamptz;
alter table public.people drop constraint if exists people_guardian_chk;
alter table public.people add constraint people_guardian_chk check (
  (guardian_name is null or char_length(guardian_name) between 1 and 120)
  and (guardian_email is null or char_length(guardian_email) between 3 and 254)
  and (guardian_phone is null or char_length(guardian_phone) <= 30)
  and guardian_link_version between 1 and 1000000);
