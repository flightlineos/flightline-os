-- =====================================================================
-- FlightLine OS : schema.step4.sql   (run AFTER schema.sql and schema.step3.sql)
--
--  * Transactional outbox: reservation changes enqueue GHL events from DB triggers, so an event
--    exists if and only if the change committed.
--  * check_in_reservation(): SECURITY DEFINER (solo students can't write aircraft directly).
--  * trigger_weather_hold() / release_weather_hold().
--  * claim_webhook_outbox(): lease-based claim for the dispatcher (service role only).
--  * Hardening of Step 1 policies that this step exposed (see section 6).
--
-- SECURITY DEFINER functions run as their owner (the migration role). In Supabase that is `postgres`,
-- which has BYPASSRLS; every query inside them therefore filters by ghl_location_id explicitly,
-- taken from the caller's JWT, never from a parameter.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0) Columns
-- ---------------------------------------------------------------------
alter table public.reservations
  add column if not exists cancel_reason text,
  add column if not exists canceled_at   timestamptz;

-- Ground / sim sessions are checked in for CFI billing but have no Hobbs/Tach.
alter table public.checkins
  alter column hobbs_start drop not null,
  alter column hobbs_end   drop not null,
  alter column tach_start  drop not null,
  alter column tach_end    drop not null;

-- ---------------------------------------------------------------------
-- 1) Outbox helpers (internal: not callable by app roles)
-- ---------------------------------------------------------------------
create or replace function public.fl_enqueue_event(p_loc text, p_type text, p_key text, p_payload jsonb)
returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_rows integer;
begin
  insert into public.webhook_outbox (ghl_location_id, event_type, idempotency_key, payload, created_at, next_attempt_at)
  values (p_loc, p_type, p_key, p_payload, clock_timestamp(), clock_timestamp())
  on conflict (ghl_location_id, idempotency_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0; -- false => this exact event was already queued (idempotent no-op)
end $$;

create or replace function public.fl_flight_payload(p_id uuid, p_loc text)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'reservation_id',       r.id,
    'location_id',          r.ghl_location_id,
    'timezone',             l.timezone,
    'flight_type',          r.flight_type,
    'status',               r.status,
    'start_time',           r.start_time,
    'end_time',             r.end_time,
    'estimated_tach_hours', r.estimated_tach_hours,
    'solo_supervision',     r.solo_supervision,
    'notes',                r.notes,
    'weather_flag',         r.weather_flag,
    'weather_hold',         r.weather_hold,
    'cancel_reason',        r.cancel_reason,
    'departure_airport',    ap.icao_airport_code,
    'student', jsonb_build_object('id', s.id, 'ghl_user_id', s.ghl_user_id, 'ghl_contact_id', s.ghl_contact_id,
                                  'name', s.full_name, 'email', s.email),
    'cfi', case when c.id is null then null else
           jsonb_build_object('id', c.id, 'ghl_user_id', c.ghl_user_id, 'ghl_contact_id', c.ghl_contact_id,
                              'name', c.full_name, 'email', c.email) end,
    'aircraft', case when a.id is null then null else
           jsonb_build_object('id', a.id, 'tail_number', a.tail_number, 'make_model', a.make_model,
                              'hourly_rate_cents', a.hourly_rate_cents) end
  )
  from public.reservations r
  join public.locations l on l.ghl_location_id = r.ghl_location_id
  left join public.people   s  on s.ghl_location_id  = r.ghl_location_id and s.id  = r.student_id
  left join public.people   c  on c.ghl_location_id  = r.ghl_location_id and c.id  = r.cfi_id
  left join public.aircraft a  on a.ghl_location_id  = r.ghl_location_id and a.id  = r.aircraft_id
  left join public.airports ap on ap.ghl_location_id = r.ghl_location_id and ap.id = r.departure_airport_id
  where r.id = p_id and r.ghl_location_id = p_loc
$$;

create or replace function public.fl_aircraft_grounded_payload(p_aircraft_id uuid, p_loc text, p_cause text, p_detail jsonb)
returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'aircraft_id',   a.id,
    'location_id',   a.ghl_location_id,
    'tail_number',   a.tail_number,
    'make_model',    a.make_model,
    'status',        a.status,
    'grounded_reason', a.grounded_reason,
    'cause',         p_cause,            -- '100_hour' | 'annual' | 'squawk'
    'detail',        coalesce(p_detail, '{}'::jsonb),
    'current_hobbs', a.current_hobbs,
    'current_tach',  a.current_tach,
    -- future bookings that can no longer fly, so GHL can notify/rebook those students
    'affected_reservations', coalesce((
      select jsonb_agg(jsonb_build_object(
               'reservation_id', r.id, 'start_time', r.start_time, 'end_time', r.end_time,
               'student', jsonb_build_object('ghl_contact_id', s.ghl_contact_id, 'name', s.full_name, 'email', s.email))
             order by r.start_time)
        from public.reservations r
        left join public.people s on s.ghl_location_id = r.ghl_location_id and s.id = r.student_id
       where r.ghl_location_id = a.ghl_location_id and r.aircraft_id = a.id
         and r.status = 'booked' and r.end_time > now()
    ), '[]'::jsonb)
  )
  from public.aircraft a where a.id = p_aircraft_id and a.ghl_location_id = p_loc
$$;

revoke all on function public.fl_enqueue_event(text, text, text, jsonb)                from public, anon, authenticated;
revoke all on function public.fl_flight_payload(uuid, text)                           from public, anon, authenticated;
revoke all on function public.fl_aircraft_grounded_payload(uuid, text, text, jsonb)   from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2) Reservation events: booked / updated / canceled
--    (checked_in, weather_warning and aircraft.grounded are enqueued by their own functions)
-- ---------------------------------------------------------------------
create or replace function public.trg_reservation_events() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'booked' then
      perform public.fl_enqueue_event(new.ghl_location_id, 'flight.booked',
        'flight.booked:' || new.id, public.fl_flight_payload(new.id, new.ghl_location_id));
    end if;

  elsif tg_op = 'UPDATE' then
    if old.status = 'booked' and new.status = 'canceled' then
      perform public.fl_enqueue_event(new.ghl_location_id, 'flight.canceled',
        'flight.canceled:' || new.id, public.fl_flight_payload(new.id, new.ghl_location_id));

    elsif old.status = 'booked' and new.status = 'booked' and (
          old.start_time  is distinct from new.start_time
       or old.end_time    is distinct from new.end_time
       or old.aircraft_id is distinct from new.aircraft_id
       or old.cfi_id      is distinct from new.cfi_id
       or old.student_id  is distinct from new.student_id
       or old.flight_type is distinct from new.flight_type
       or old.solo_supervision      is distinct from new.solo_supervision
       or old.departure_airport_id  is distinct from new.departure_airport_id
       or old.estimated_tach_hours  is distinct from new.estimated_tach_hours) then
      perform public.fl_enqueue_event(new.ghl_location_id, 'flight.updated',
        'flight.updated:' || new.id || ':' || floor(extract(epoch from new.updated_at) * 1000)::bigint,
        public.fl_flight_payload(new.id, new.ghl_location_id)
          || jsonb_build_object('previous', jsonb_build_object(
               'start_time', old.start_time, 'end_time', old.end_time,
               'aircraft_id', old.aircraft_id, 'cfi_id', old.cfi_id)));
    end if;
  end if;
  return null;
end $$;

drop trigger if exists trg_reservations_events on public.reservations;
create trigger trg_reservations_events
  after insert or update on public.reservations
  for each row execute function public.trg_reservation_events();

-- ---------------------------------------------------------------------
-- 3) Weather hold (explicit human action; never automatic)
-- ---------------------------------------------------------------------
create or replace function public.trigger_weather_hold(p_reservation_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_loc  text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
  v_sub  text := auth.jwt() ->> 'sub';
  r      public.reservations%rowtype;
  v_queued boolean;
begin
  if v_loc is null then raise exception 'UNAUTHENTICATED: missing tenant claim'; end if;
  if v_role is null or v_role not in ('admin', 'dispatcher', 'cfi') then
    raise exception 'FORBIDDEN: only staff can trigger a weather hold';
  end if;

  select * into r from public.reservations
   where id = p_reservation_id and ghl_location_id = v_loc for update;
  if not found then raise exception 'RESERVATION_NOT_FOUND: no such reservation'; end if;
  if r.status <> 'booked' then raise exception 'RESERVATION_NOT_ACTIVE: reservation is %', r.status; end if;
  if r.aircraft_id is null then raise exception 'WEATHER_NOT_APPLICABLE: ground/sim sessions have no weather hold'; end if;

  update public.reservations set weather_hold = true where id = r.id and ghl_location_id = v_loc;

  -- Same flag + same evaluation => same key => a double click cannot double-fire the GHL workflow.
  v_queued := public.fl_enqueue_event(v_loc, 'flight.weather_warning',
    'flight.weather_warning:' || r.id || ':' || r.weather_flag || ':' || coalesce(r.weather_detail ->> 'evaluatedAt', 'none'),
    public.fl_flight_payload(r.id, v_loc) || jsonb_build_object(
      'weather_hold', true,
      'weather', jsonb_build_object('flag', r.weather_flag, 'detail', r.weather_detail),
      'held_by', v_sub));

  return jsonb_build_object('reservation_id', r.id, 'weather_hold', true, 'queued', v_queued);
end $$;

create or replace function public.release_weather_hold(p_reservation_id uuid)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_loc  text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
begin
  if v_loc is null then raise exception 'UNAUTHENTICATED: missing tenant claim'; end if;
  if v_role is null or v_role not in ('admin', 'dispatcher', 'cfi') then
    raise exception 'FORBIDDEN: only staff can release a weather hold';
  end if;
  update public.reservations set weather_hold = false
   where id = p_reservation_id and ghl_location_id = v_loc and status = 'booked';
  if not found then raise exception 'RESERVATION_NOT_FOUND: no active reservation'; end if;
  return jsonb_build_object('reservation_id', p_reservation_id, 'weather_hold', false);
end $$;

-- ---------------------------------------------------------------------
-- 4) Check-in (SECURITY DEFINER)
--    Staff: any reservation in their location.  Student: only their OWN SOLO flight.
--    Atomically: checkins row, aircraft meters (+ auto-grounding trigger), squawks, reservation status,
--    and the outbox events, or nothing at all.
-- ---------------------------------------------------------------------
create or replace function public.check_in_reservation(
  p_reservation_id uuid,
  p_hobbs_end      numeric default null,
  p_tach_end       numeric default null,
  p_cfi_minutes    integer default null,
  p_squawks        jsonb   default '[]'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_loc  text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
  v_sub  text := auth.jwt() ->> 'sub';
  r      public.reservations%rowtype;
  a      public.aircraft%rowtype;
  v_hobbs_start numeric; v_tach_start numeric; v_hd numeric; v_td numeric;
  v_rate integer := 0;
  v_cfi_min integer;
  v_checkin_id uuid;
  v_status_before public.aircraft_status;
  v_sq jsonb; v_sq_id uuid; v_sq_sev public.squawk_severity; v_sq_desc text;
  v_sq_ids uuid[] := '{}';
  v_payload jsonb;
begin
  -- identity / authorization ------------------------------------------------
  if v_loc is null or v_sub is null then raise exception 'UNAUTHENTICATED: missing claims'; end if;

  select * into r from public.reservations
   where id = p_reservation_id and ghl_location_id = v_loc for update;
  if not found then raise exception 'RESERVATION_NOT_FOUND: no such reservation'; end if;

  if v_role = 'student' then
    if r.flight_type <> 'solo' then
      raise exception 'FORBIDDEN: students can only check in their own solo flights';
    end if;
    perform 1 from public.people p
     where p.id = r.student_id and p.ghl_location_id = v_loc and p.ghl_user_id = v_sub;
    if not found then raise exception 'FORBIDDEN: not your reservation'; end if;
    p_cfi_minutes := null; -- students cannot set instructor time
  elsif v_role is null or v_role not in ('admin', 'dispatcher', 'cfi') then
    raise exception 'FORBIDDEN: role not allowed to check in';
  end if;

  if r.status = 'checked_in' then raise exception 'ALREADY_CHECKED_IN: this reservation is already checked in'; end if;
  if r.status <> 'booked'    then raise exception 'RESERVATION_NOT_ACTIVE: reservation is %', r.status; end if;
  if p_cfi_minutes is not null and (p_cfi_minutes < 0 or p_cfi_minutes > 1440) then
    raise exception 'CHECKIN_BAD_INPUT: cfi_minutes must be 0-1440';
  end if;

  -- meters ------------------------------------------------------------------
  if r.aircraft_id is not null then
    select * into a from public.aircraft
     where id = r.aircraft_id and ghl_location_id = v_loc for update;
    if not found then raise exception 'AIRCRAFT_NOT_FOUND: aircraft missing for this reservation'; end if;
    if p_hobbs_end is null or p_tach_end is null then
      raise exception 'CHECKIN_METERS_REQUIRED: Hobbs and Tach end readings are required for flights';
    end if;
    v_hobbs_start := a.current_hobbs;
    v_tach_start  := a.current_tach;
    if p_hobbs_end < v_hobbs_start or p_tach_end < v_tach_start then
      raise exception 'CHECKIN_METERS_BACKWARDS: readings are lower than the aircraft''s last (Hobbs %, Tach %)',
        v_hobbs_start, v_tach_start;
    end if;
    v_hd := p_hobbs_end - v_hobbs_start;
    v_td := p_tach_end  - v_tach_start;
    if v_hd > 24 or v_td > 24 then
      raise exception 'CHECKIN_METERS_IMPLAUSIBLE: more than 24 hours in one check-in (Hobbs +%, Tach +%)', v_hd, v_td;
    end if;
    v_rate := coalesce(a.hourly_rate_cents, 0);
  else
    p_hobbs_end := null; p_tach_end := null; -- ground / sim: no meters
  end if;

  -- instructor time: explicit value, else Hobbs time for dual, else the scheduled duration for ground/sim
  v_cfi_min := coalesce(p_cfi_minutes,
    case when r.cfi_id is null then 0
         when r.aircraft_id is not null and r.flight_type = 'dual' then round(v_hd * 60)::integer
         else round(extract(epoch from (r.end_time - r.start_time)) / 60)::integer end);

  insert into public.checkins (ghl_location_id, reservation_id, hobbs_start, hobbs_end, tach_start, tach_end,
                               billed_rate_cents, cfi_minutes, checked_in_by)
  values (v_loc, r.id, v_hobbs_start, p_hobbs_end, v_tach_start, p_tach_end, v_rate, v_cfi_min, v_sub)
  returning id into v_checkin_id;

  update public.reservations set status = 'checked_in' where id = r.id and ghl_location_id = v_loc;

  v_payload := public.fl_flight_payload(r.id, v_loc) || jsonb_build_object('checkin', jsonb_build_object(
    'checkin_id', v_checkin_id,
    'hobbs_start', v_hobbs_start, 'hobbs_end', p_hobbs_end, 'hobbs_delta', v_hd,
    'tach_start',  v_tach_start,  'tach_end',  p_tach_end,  'tach_delta',  v_td,
    'billed_rate_cents', v_rate,
    'cfi_minutes', v_cfi_min,
    'checked_in_by', v_sub,
    'checked_in_at', now()));
  perform public.fl_enqueue_event(v_loc, 'flight.checked_in', 'flight.checked_in:' || r.id, v_payload);

  -- aircraft: meters advance, then the Step 1 trigger may ground it (100-hr / annual) ---------------
  if r.aircraft_id is not null then
    v_status_before := a.status;
    update public.aircraft set current_hobbs = p_hobbs_end, current_tach = p_tach_end
     where id = a.id and ghl_location_id = v_loc
    returning * into a;

    if v_status_before = 'available' and a.status = 'grounded' then
      perform public.fl_enqueue_event(v_loc, 'aircraft.grounded',
        'aircraft.grounded:' || a.id || ':maintenance:' || r.id,
        public.fl_aircraft_grounded_payload(a.id, v_loc,
          case when a.grounded_reason ilike '%annual%' then 'annual' else '100_hour' end,
          jsonb_build_object('reservation_id', r.id, 'next_100hr_tach', a.next_100hr_tach, 'annual_due_date', a.annual_due_date)));
    end if;

    -- squawks (photos are attached afterwards by the upload flow) ----------------------------------
    if p_squawks is not null and jsonb_typeof(p_squawks) <> 'array' then
      raise exception 'CHECKIN_BAD_INPUT: squawks must be an array';
    end if;
    for v_sq in select * from jsonb_array_elements(coalesce(p_squawks, '[]'::jsonb)) loop
      v_sq_desc := btrim(coalesce(v_sq ->> 'description', ''));
      if length(v_sq_desc) not between 1 and 4000 then
        raise exception 'CHECKIN_BAD_INPUT: squawk description must be 1-4000 characters';
      end if;
      v_sq_sev := case lower(coalesce(v_sq ->> 'severity', 'minor'))
                    when 'grounding' then 'grounding'::public.squawk_severity
                    when 'minor'     then 'minor'::public.squawk_severity
                    else null end;
      if v_sq_sev is null then raise exception 'CHECKIN_BAD_INPUT: squawk severity must be minor or grounding'; end if;

      insert into public.squawks (ghl_location_id, aircraft_id, reservation_id, reported_by, description, severity)
      values (v_loc, a.id, r.id, v_sub, v_sq_desc, v_sq_sev)
      returning id into v_sq_id;
      v_sq_ids := v_sq_ids || v_sq_id;

      if v_sq_sev = 'grounding' then
        if a.status <> 'grounded' then
          update public.aircraft
             set status = 'grounded', grounded_reason = 'Grounding squawk: ' || left(v_sq_desc, 200)
           where id = a.id and ghl_location_id = v_loc
          returning * into a;
        end if;
        perform public.fl_enqueue_event(v_loc, 'aircraft.grounded',
          'aircraft.grounded:' || a.id || ':squawk:' || v_sq_id,
          public.fl_aircraft_grounded_payload(a.id, v_loc, 'squawk',
            jsonb_build_object('squawk_id', v_sq_id, 'description', v_sq_desc, 'reservation_id', r.id)));
      end if;
    end loop;
  end if;

  return jsonb_build_object(
    'checkin_id', v_checkin_id, 'reservation_id', r.id,
    'hobbs_delta', v_hd, 'tach_delta', v_td, 'cfi_minutes', v_cfi_min,
    'aircraft_status', case when r.aircraft_id is not null then a.status::text else null end,
    'grounded_reason', case when r.aircraft_id is not null then a.grounded_reason else null end,
    'squawk_ids', to_jsonb(v_sq_ids));
end $$;

revoke all on function public.trigger_weather_hold(uuid)  from public, anon;
revoke all on function public.release_weather_hold(uuid)  from public, anon;
revoke all on function public.check_in_reservation(uuid, numeric, numeric, integer, jsonb) from public, anon;
grant execute on function public.trigger_weather_hold(uuid)  to authenticated;
grant execute on function public.release_weather_hold(uuid)  to authenticated;
grant execute on function public.check_in_reservation(uuid, numeric, numeric, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- 5) Dispatcher claim: lease-based, safe with concurrent drainers (service role only)
--    Claiming bumps attempts and pushes next_attempt_at 2 minutes out. If the worker dies mid-send the row
--    simply becomes claimable again after the lease. The worker then marks it sent / reschedules / failed.
-- ---------------------------------------------------------------------
create or replace function public.claim_webhook_outbox(
  p_limit    integer default 25,
  p_location text    default null,
  p_ids      uuid[]  default null
) returns setof public.webhook_outbox
language plpgsql as $$
begin
  return query
  with c as (
    select id from public.webhook_outbox
     where status = 'pending' and next_attempt_at <= now()
       and (p_location is null or ghl_location_id = p_location)
       and (p_ids is null or id = any (p_ids))
     order by created_at, id
     limit greatest(1, least(p_limit, 100))
       for update skip locked)
  update public.webhook_outbox o
     set attempts = o.attempts + 1,
         next_attempt_at = now() + interval '2 minutes'
    from c where o.id = c.id
  returning o.*;
end $$;

revoke all on function public.claim_webhook_outbox(integer, text, uuid[]) from public, anon, authenticated;
grant execute on function public.claim_webhook_outbox(integer, text, uuid[]) to service_role;

-- ---------------------------------------------------------------------
-- 6) Hardening (gaps in the Step 1 policies, found while building this step)
-- ---------------------------------------------------------------------
-- 6a) Nobody inserts outbox rows directly. Step 1 let ANY role insert arbitrary payloads, which could
--     trigger GHL SMS/email workflows. Events now come only from the trigger/functions above.
drop policy if exists outbox_no_direct_insert on public.webhook_outbox;
create policy outbox_no_direct_insert on public.webhook_outbox
  as restrictive for insert to authenticated with check (false);

-- 6b) Reservations are cancelled, never deleted (a delete would leave GHL without a flight.canceled).
drop policy if exists reservations_no_delete on public.reservations;
create policy reservations_no_delete on public.reservations
  as restrictive for delete to authenticated using (false);

-- 6c) Students see themselves and staff, not other students' email / weather profile.
drop policy if exists people_student_select on public.people;
create policy people_student_select on public.people
  as restrictive for select to authenticated
  using ((select auth.jwt() ->> 'app_role') <> 'student'
         or role in ('admin', 'dispatcher', 'cfi')
         or ghl_user_id = (select auth.jwt() ->> 'sub'));

-- 6d) Students can book/move/cancel their own reservations but cannot touch the fields that drive
--     dispatch (status other than booked->canceled, weather_*, student_id, flight_type, ...).
--     Runs only for direct API calls: inside SECURITY DEFINER functions current_user is the owner.
create or replace function public.reservations_student_guard() returns trigger
language plpgsql as $$
declare
  v_allowed constant text[] := array['start_time','end_time','time_range','aircraft_id','cfi_id',
    'departure_airport_id','estimated_tach_hours','notes','status','cancel_reason','canceled_at','updated_at'];
begin
  if current_user not in ('authenticated', 'anon')
     or coalesce(auth.jwt() ->> 'app_role', '') <> 'student' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status <> 'booked' or new.weather_hold or new.weather_flag <> 'green' or new.weather_detail is not null
       or new.cancel_reason is not null or new.canceled_at is not null then
      raise exception 'FORBIDDEN: students can only create plain bookings';
    end if;
    new.created_by := auth.jwt() ->> 'sub';
    return new;
  end if;

  if old.status <> 'booked' then
    raise exception 'FORBIDDEN: only booked reservations can be changed';
  end if;
  if (to_jsonb(new) - v_allowed) is distinct from (to_jsonb(old) - v_allowed) then
    raise exception 'FORBIDDEN: students cannot change that field';
  end if;
  if new.status is distinct from old.status and not (old.status = 'booked' and new.status = 'canceled') then
    raise exception 'FORBIDDEN: students can only cancel a booked reservation';
  end if;
  return new;
end $$;

drop trigger if exists trg_reservations_00_student_guard on public.reservations;
create trigger trg_reservations_00_student_guard
  before insert or update on public.reservations
  for each row execute function public.reservations_student_guard();
