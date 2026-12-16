-- When each school's free trial ends (from Stripe) and when we emailed the "trial ends soon" reminder.
alter table public.organizations
  add column if not exists trial_ends_at timestamptz,
  add column if not exists trial_reminder_sent_at timestamptz;
create index if not exists organizations_trial_ends_idx on public.organizations (trial_ends_at) where trial_reminder_sent_at is null;
