-- People who opened the live demo (first name + email, asked before the demo opens). Server-only.
create table if not exists public.demo_leads (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 60),
  email text not null check (char_length(email) between 3 and 254),
  demo_tenant text,
  created_at timestamptz not null default now()
);
create index if not exists demo_leads_email_idx on public.demo_leads (email);
create index if not exists demo_leads_created_idx on public.demo_leads (created_at desc);
alter table public.demo_leads enable row level security;
revoke all on public.demo_leads from anon, authenticated;
