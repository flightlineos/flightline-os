alter table public.aircraft
  add column if not exists billing_basis text not null default 'hobbs',
  add column if not exists fuel_billing text not null default 'wet',
  add column if not exists fuel_price_cents_per_gal integer;

alter table public.aircraft drop constraint if exists aircraft_billing_basis_chk;
alter table public.aircraft add constraint aircraft_billing_basis_chk check (billing_basis in ('hobbs', 'tach'));
alter table public.aircraft drop constraint if exists aircraft_fuel_billing_chk;
alter table public.aircraft add constraint aircraft_fuel_billing_chk check (fuel_billing in ('wet', 'dry'));
alter table public.aircraft drop constraint if exists aircraft_billing_amounts_chk;
alter table public.aircraft add constraint aircraft_billing_amounts_chk check (
  (hourly_rate_cents is null or hourly_rate_cents between 0 and 10000000)
  and (fuel_price_cents_per_gal is null or fuel_price_cents_per_gal between 0 and 100000));

alter table public.people
  add column if not exists flight_rate_cents integer,
  add column if not exists ground_rate_cents integer;
alter table public.people drop constraint if exists people_rates_chk;
alter table public.people add constraint people_rates_chk check (
  (flight_rate_cents is null or flight_rate_cents between 0 and 10000000)
  and (ground_rate_cents is null or ground_rate_cents between 0 and 10000000));

create table if not exists public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  ghl_location_id text not null references public.locations(ghl_location_id) on delete cascade,
  student_id uuid not null references public.people(id) on delete cascade,
  reservation_id uuid references public.reservations(id) on delete set null,
  checkin_id uuid references public.checkins(id) on delete set null,
  kind text not null check (kind in ('charge', 'payment', 'adjustment')),
  line_key text,
  description text not null check (char_length(description) between 1 and 300),
  quantity numeric(10, 2),
  unit_cents integer,
  amount_cents integer not null check (amount_cents between -100000000 and 100000000),
  method text check (method is null or method in ('cash', 'check', 'card', 'other')),
  reason text check (reason is null or char_length(reason) <= 500),
  voids_entry_id uuid references public.ledger_entries(id),
  created_by text,
  created_at timestamptz not null default now()
);
create unique index if not exists ledger_checkin_line_uq on public.ledger_entries (checkin_id, line_key)
  where checkin_id is not null and line_key is not null;
create unique index if not exists ledger_void_uq on public.ledger_entries (voids_entry_id) where voids_entry_id is not null;
create index if not exists ledger_student_idx on public.ledger_entries (ghl_location_id, student_id, created_at desc);
alter table public.ledger_entries enable row level security;

create or replace function public.fl_bill_checkin()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $fn$
declare
  r public.reservations%rowtype;
  a public.aircraft%rowtype;
  c public.people%rowtype;
  v_hours numeric;
  v_rate integer;
begin
  select * into r from public.reservations where id = new.reservation_id and ghl_location_id = new.ghl_location_id;
  if not found then return new; end if;

  if r.aircraft_id is not null then
    select * into a from public.aircraft where id = r.aircraft_id and ghl_location_id = new.ghl_location_id;
    if found and coalesce(a.hourly_rate_cents, 0) > 0 then
      v_hours := case when a.billing_basis = 'tach' then new.tach_end - new.tach_start else new.hobbs_end - new.hobbs_start end;
      if v_hours is not null and v_hours > 0 then
        insert into public.ledger_entries (ghl_location_id, student_id, reservation_id, checkin_id, kind, line_key,
                                           description, quantity, unit_cents, amount_cents, created_by)
        values (new.ghl_location_id, r.student_id, r.id, new.id, 'charge', 'aircraft',
                format('%s · %s %s hr', a.tail_number, to_char(v_hours, 'FM9990.0'), case when a.billing_basis = 'tach' then 'Tach' else 'Hobbs' end),
                v_hours, a.hourly_rate_cents, round(v_hours * a.hourly_rate_cents)::integer, new.checked_in_by)
        on conflict (checkin_id, line_key) where checkin_id is not null and line_key is not null do nothing;
      end if;
    end if;
  end if;

  if r.cfi_id is not null and r.flight_type <> 'solo' and coalesce(new.cfi_minutes, 0) > 0 then
    select * into c from public.people where id = r.cfi_id and ghl_location_id = new.ghl_location_id;
    if found then
      v_rate := case when r.flight_type = 'ground' then coalesce(c.ground_rate_cents, c.flight_rate_cents) else c.flight_rate_cents end;
      if coalesce(v_rate, 0) > 0 then
        insert into public.ledger_entries (ghl_location_id, student_id, reservation_id, checkin_id, kind, line_key,
                                           description, quantity, unit_cents, amount_cents, created_by)
        values (new.ghl_location_id, r.student_id, r.id, new.id, 'charge', 'instructor',
                format('Instructor %s · %s min%s', c.full_name, new.cfi_minutes, case when r.flight_type = 'ground' then ' ground' else '' end),
                round(new.cfi_minutes / 60.0, 2), v_rate, round(new.cfi_minutes * v_rate / 60.0)::integer, new.checked_in_by)
        on conflict (checkin_id, line_key) where checkin_id is not null and line_key is not null do nothing;
      end if;
    end if;
  end if;
  return new;
end $fn$;

drop trigger if exists trg_bill_checkin on public.checkins;
create trigger trg_bill_checkin after insert on public.checkins
  for each row execute function public.fl_bill_checkin();
