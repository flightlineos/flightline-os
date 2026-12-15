-- Hours toward a certificate. Total/dual/solo time comes from check-ins (Hobbs); this adds the parts a
-- meter can't tell: cross-country, night, simulated instrument, landings. One row per flight.
create table if not exists public.flight_times (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null references public.locations(ghl_location_id) on delete cascade,
  reservation_id uuid not null unique references public.reservations(id) on delete cascade,
  student_id uuid not null references public.people(id) on delete cascade,
  xc_hours numeric(4,1) not null default 0 check (xc_hours between 0 and 24),
  night_hours numeric(4,1) not null default 0 check (night_hours between 0 and 24),
  instrument_hours numeric(4,1) not null default 0 check (instrument_hours between 0 and 24),
  night_landings smallint not null default 0 check (night_landings between 0 and 99),
  towered_landings smallint not null default 0 check (towered_landings between 0 and 99),
  night_xc_100nm boolean not null default false,
  long_solo_xc boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now()
);
create index if not exists flight_times_student_idx on public.flight_times (ghl_location_id, student_id);
alter table public.flight_times enable row level security;
revoke all on public.flight_times from anon, authenticated;

-- Time a student logged before FlightLine (another school, or before the school started using it).
create table if not exists public.prior_flight_time (
  student_id uuid primary key references public.people(id) on delete cascade,
  ghl_location_id text not null references public.locations(ghl_location_id) on delete cascade,
  total numeric(6,1) not null default 0 check (total between 0 and 9999),
  dual numeric(6,1) not null default 0 check (dual between 0 and 9999),
  solo numeric(6,1) not null default 0 check (solo between 0 and 9999),
  xc_dual numeric(6,1) not null default 0 check (xc_dual between 0 and 9999),
  night_dual numeric(6,1) not null default 0 check (night_dual between 0 and 9999),
  instrument numeric(6,1) not null default 0 check (instrument between 0 and 9999),
  solo_xc numeric(6,1) not null default 0 check (solo_xc between 0 and 9999),
  night_landings smallint not null default 0 check (night_landings between 0 and 999),
  towered_landings smallint not null default 0 check (towered_landings between 0 and 999),
  night_xc_100nm boolean not null default false,
  long_solo_xc boolean not null default false,
  updated_by text,
  updated_at timestamptz not null default now()
);
create index if not exists prior_flight_time_loc_idx on public.prior_flight_time (ghl_location_id);
alter table public.prior_flight_time enable row level security;
revoke all on public.prior_flight_time from anon, authenticated;

-- What each student is training for (drives the progress bars) and the certificates they already hold.
alter table public.people
  add column if not exists training_goal text not null default 'ppl_asel',
  add column if not exists certificates_held text[] not null default '{}';
alter table public.people drop constraint if exists people_training_goal_chk;
alter table public.people add constraint people_training_goal_chk check (training_goal in ('ppl_asel', 'none'));
alter table public.people drop constraint if exists people_certificates_held_chk;
alter table public.people add constraint people_certificates_held_chk check (
  certificates_held <@ array['student', 'sport', 'recreational', 'private', 'instrument', 'commercial', 'atp', 'cfi', 'cfii', 'mei']::text[]);
