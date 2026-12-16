-- How far each demo visitor got through the guided demo (to know who's a hot lead).
alter table public.demo_leads
  add column if not exists steps text[] not null default '{}',
  add column if not exists last_step_at timestamptz,
  add column if not exists hot_alert_sent_at timestamptz;
create index if not exists demo_leads_tenant_idx on public.demo_leads (demo_tenant);
