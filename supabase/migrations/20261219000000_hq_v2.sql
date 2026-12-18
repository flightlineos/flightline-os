-- Founder dashboard v2: hide your own/test data, lead sources, site visits, system health, cancellation reasons.
-- All server-only: RLS on with no policies, and no access for app roles.

-- Schools and emails the founder hid from the numbers (own school, test accounts).
create table if not exists public.hq_hidden (
  kind text not null check (kind in ('school', 'email')),
  value text not null check (char_length(value) between 1 and 320),
  created_at timestamptz not null default now(),
  primary key (kind, value)
);

-- Where each demo visitor and trial came from (first visit: ad, search engine, referral link…).
alter table public.demo_leads
  add column if not exists source text,
  add column if not exists campaign text;
alter table public.organizations
  add column if not exists source text,
  add column if not exists campaign text,
  add column if not exists canceled_at timestamptz,
  add column if not exists cancel_reason text,
  add column if not exists cancel_comment text;

-- Daily visitor counts for the public pages. No personal data: day, page, source, count.
create table if not exists public.site_visits (
  day date not null,
  path text not null check (char_length(path) <= 40),
  source text not null check (char_length(source) <= 60),
  visits integer not null default 0,
  primary key (day, path, source)
);
create or replace function public.count_site_visit(p_day date, p_path text, p_source text) returns void
language sql security definer set search_path = public, pg_temp as $$
  insert into public.site_visits (day, path, source, visits) values (p_day, p_path, p_source, 1)
  on conflict (day, path, source) do update set visits = public.site_visits.visits + 1;
$$;
revoke all on function public.count_site_visit(date, text, text) from public, anon, authenticated;
grant execute on function public.count_site_visit(date, text, text) to service_role;

-- App errors, failed emails and scheduled-job runs, for the health box and the morning email (kept 30 days).
create table if not exists public.system_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('error', 'email_failed', 'cron')),
  source text not null check (char_length(source) <= 120),
  message text not null check (char_length(message) <= 1000)
);
create index if not exists system_events_at_idx on public.system_events (at desc);
create index if not exists system_events_kind_at_idx on public.system_events (kind, at desc);

alter table public.hq_hidden enable row level security;
alter table public.site_visits enable row level security;
alter table public.system_events enable row level security;
revoke all on public.hq_hidden, public.site_visits, public.system_events from anon, authenticated;
