-- Calendar sync, both ways.
-- 1) Subscribe: each person gets a private calendar link (signed; bumping calendar_feed_version turns old links off).
-- 2) Busy time: an instructor can link an outside calendar (its private iCal address). FlightLine reads it and
--    keeps only the busy times (no titles or details), so students can't book them over it.
alter table public.people
  add column if not exists calendar_feed_version integer not null default 1,
  add column if not exists busy_calendar_url text,
  add column if not exists busy_synced_at timestamptz,
  add column if not exists busy_sync_error text;
alter table public.people drop constraint if exists people_calendar_chk;
alter table public.people add constraint people_calendar_chk check (
  calendar_feed_version between 1 and 1000000
  and (busy_calendar_url is null or char_length(busy_calendar_url) between 10 and 2000)
  and (busy_sync_error is null or char_length(busy_sync_error) <= 300));

create table if not exists public.calendar_busy (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null,
  person_id uuid not null references public.people(id) on delete cascade,
  start_time timestamptz not null,
  end_time timestamptz not null,
  check (end_time > start_time)
);
create index if not exists calendar_busy_person_idx on public.calendar_busy (ghl_location_id, person_id, start_time);
alter table public.calendar_busy enable row level security;
revoke all on public.calendar_busy from anon, authenticated;
