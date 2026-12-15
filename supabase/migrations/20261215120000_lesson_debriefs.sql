-- What the instructor covered on a flight, what to work on, and what's next. One per flight.
-- Shown as "Last time" on the student's next flight and sent to the student.
-- Read and written only by the server (service role) after an explicit role check.
create table if not exists public.lesson_debriefs (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null references public.locations(ghl_location_id) on delete cascade,
  reservation_id uuid not null unique references public.reservations(id) on delete cascade,
  student_id uuid not null references public.people(id) on delete cascade,
  cfi_id uuid references public.people(id) on delete set null,
  cfi_name text check (cfi_name is null or char_length(cfi_name) <= 120),
  lesson_date date not null,
  flight_type text,
  tail text,
  covered text[] not null default '{}' check (cardinality(covered) <= 30),
  went_well text check (went_well is null or char_length(went_well) <= 2000),
  work_on text check (work_on is null or char_length(work_on) <= 2000),
  next_up text check (next_up is null or char_length(next_up) <= 1000),
  notified_at timestamptz,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lesson_debriefs_student_idx on public.lesson_debriefs (ghl_location_id, student_id, lesson_date desc, created_at desc);

alter table public.lesson_debriefs enable row level security;
revoke all on public.lesson_debriefs from anon, authenticated;
