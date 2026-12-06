-- Dev seed for the local auth bypass. Run in the Supabase SQL editor (postgres role bypasses RLS).
-- Airport/runway values are placeholders: replace with your real field and runway heading.
insert into public.locations (ghl_location_id, name, timezone)
values ('dev_location_001', 'Dev Flight School', 'America/Chicago')
on conflict do nothing;

insert into public.airports (ghl_location_id, icao_airport_code, name, primary_runway_heading, is_home_base)
values ('dev_location_001', 'KPVB', 'Dev Home Field', 90, true)
on conflict do nothing;

insert into public.people
  (ghl_location_id, ghl_user_id, role, full_name, email, stage, max_wind_kts, max_crosswind_kts, min_ceiling_ft, min_visibility_sm)
values
  ('dev_location_001', 'dev-admin',      'admin',      'Dev Admin',      'admin@dev.local',      null, null, null, null, null),
  ('dev_location_001', 'dev-dispatcher', 'dispatcher', 'Dev Dispatcher', 'dispatcher@dev.local', null, null, null, null, null),
  ('dev_location_001', 'dev-cfi',        'cfi',        'Dev CFI',        'cfi@dev.local',        null, null, null, null, null),
  ('dev_location_001', 'dev-student',    'student',    'Dev Student',    'student@dev.local',    'pre_solo', 12, 5, 3000, 5.0)
on conflict do nothing;

insert into public.aircraft
  (ghl_location_id, tail_number, make_model, home_airport_id, is_for_hire, hourly_rate_cents,
   current_hobbs, current_tach, next_100hr_tach, annual_due_date, elt_due_date, transponder_due_date)
select 'dev_location_001', 'N172DV', 'Cessna 172S', a.id, true, 17500,
       1200.0, 1100.0, 1150.0, current_date + 200, current_date + 300, current_date + 400
from public.airports a
where a.ghl_location_id = 'dev_location_001' and a.icao_airport_code = 'KPVB'
on conflict do nothing;
