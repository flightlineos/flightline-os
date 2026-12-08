alter table public.reservations add column if not exists reminder_sent_at timestamptz;

create table if not exists public.password_resets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists password_resets_profile_idx on public.password_resets (profile_id, created_at desc);
alter table public.password_resets enable row level security;
