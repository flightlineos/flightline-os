-- Endorsements a CFI has signed in the student's logbook, recorded so FlightLine can track
-- expirations and stop solo bookings on an expired one. This is a record, not the legal endorsement.
-- Read and written only by the server (service role) after an explicit role check, like ledger_entries.
create table if not exists public.endorsements (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null references public.locations(ghl_location_id) on delete cascade,
  student_id uuid not null references public.people(id) on delete cascade,
  kind text not null check (kind in ('solo', 'solo_xc', 'solo_class_b', 'pre_solo_knowledge', 'knowledge_test',
                                     'practical_test', 'flight_review', 'complex', 'high_performance', 'tailwheel', 'other')),
  label text check (label is null or char_length(label) between 1 and 120),
  aircraft text check (aircraft is null or char_length(aircraft) <= 60),
  issued_on date not null,
  expires_on date,
  cfi_id uuid references public.people(id) on delete set null,
  cfi_name text check (cfi_name is null or char_length(cfi_name) <= 120),
  notes text check (notes is null or char_length(notes) <= 1000),
  revoked_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  constraint endorsements_dates_chk check (expires_on is null or expires_on >= issued_on),
  constraint endorsements_other_label_chk check (kind <> 'other' or label is not null)
);
create index if not exists endorsements_student_idx on public.endorsements (ghl_location_id, student_id, issued_on desc);

alter table public.endorsements enable row level security;
revoke all on public.endorsements from anon, authenticated;
