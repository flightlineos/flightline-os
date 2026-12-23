-- HQ: also record Stripe webhook deliveries ('stripe') and plan changes ('plan') so the founder
-- dashboard can show when Stripe last reached FlightLine and how many schools moved up to Pro.
alter table public.system_events drop constraint if exists system_events_kind_check;
alter table public.system_events add constraint system_events_kind_check
  check (kind in ('error', 'email_failed', 'cron', 'stripe', 'plan'));
