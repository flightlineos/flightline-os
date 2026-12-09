-- Sign-ins issued before this time are no longer valid (set on password change/reset).
alter table public.profiles add column if not exists sessions_valid_after timestamptz;

-- Failed sign-in / reset-request counters shared by every server instance. Keys are hashed.
create table if not exists public.auth_throttle (
  key text primary key,
  failures integer not null default 0,
  reset_at timestamptz not null
);
alter table public.auth_throttle enable row level security;

create or replace function public.fl_auth_fail(p_key text, p_window_seconds integer)
returns integer
language plpgsql
security definer
set search_path = public
as $fn$
declare
  v_count integer;
begin
  insert into public.auth_throttle as t (key, failures, reset_at)
  values (p_key, 1, now() + make_interval(secs => p_window_seconds))
  on conflict (key) do update
    set failures = case when t.reset_at < now() then 1 else t.failures + 1 end,
        reset_at = case when t.reset_at < now() then now() + make_interval(secs => p_window_seconds) else t.reset_at end
  returning failures into v_count;
  delete from public.auth_throttle where reset_at < now() - interval '1 day';
  return v_count;
end
$fn$;

revoke all on function public.fl_auth_fail(text, integer) from public, anon, authenticated;

notify pgrst, 'reload schema';
