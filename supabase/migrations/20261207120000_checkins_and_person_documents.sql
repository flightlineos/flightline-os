create table if not exists public.flight_checkins (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null,
  reservation_id text not null,
  tail_number text not null,
  hobbs_delta numeric(7, 1) not null,
  tach_delta numeric(7, 1) not null,
  tach_end numeric(8, 1) not null,
  hours_until_100hr numeric(8, 1) not null,
  maintenance_alert text not null check (maintenance_alert in ('OK', 'DUE_SOON', 'OVERDUE')),
  squawk_notes text,
  completed_by text,
  completed_at timestamptz not null default now()
);

create index if not exists flight_checkins_location_time_idx
  on public.flight_checkins (ghl_location_id, completed_at desc);

alter table public.flight_checkins enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('person-documents', 'person-documents', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
