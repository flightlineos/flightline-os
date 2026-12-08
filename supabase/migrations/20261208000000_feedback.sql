create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  tenant_key text not null,
  school_name text,
  member_id text,
  user_name text,
  user_role text not null,
  category text not null check (category in ('idea', 'problem', 'praise')),
  message text not null check (char_length(message) between 1 and 4000),
  page text,
  user_agent text,
  status text not null default 'new' check (status in ('new', 'read', 'done'))
);
create index if not exists feedback_created_at_idx on public.feedback (created_at desc);
alter table public.feedback enable row level security;
