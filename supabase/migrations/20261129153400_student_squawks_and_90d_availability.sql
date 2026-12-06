create or replace function public.report_squawk(
  p_aircraft_id uuid, p_description text, p_severity text default 'minor', p_reservation_id uuid default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_loc text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
  v_sub text := auth.jwt() ->> 'sub';
  a public.aircraft%rowtype;
  v_desc text := btrim(coalesce(p_description, ''));
  v_sev public.squawk_severity;
  v_id uuid;
begin
  if v_loc is null or v_sub is null then raise exception 'UNAUTHENTICATED: missing claims'; end if;
  if v_role is null or v_role not in ('admin', 'dispatcher', 'cfi', 'student') then
    raise exception 'FORBIDDEN: unauthorized role';
  end if;
  if v_desc = '' then raise exception 'BAD_INPUT: description is required'; end if;

  begin
    v_sev := coalesce(nullif(btrim(p_severity), ''), 'minor')::public.squawk_severity;
  exception when invalid_text_representation then
    raise exception 'BAD_INPUT: invalid severity';
  end;

  select * into a from public.aircraft where id = p_aircraft_id and ghl_location_id = v_loc;
  if not found then raise exception 'NOT_FOUND: aircraft not found'; end if;

  insert into public.squawks (ghl_location_id, aircraft_id, reservation_id, reported_by, description, severity)
  values (v_loc, a.id, p_reservation_id, v_sub, v_desc, v_sev)
  returning id into v_id;

  if v_sev = 'grounding' then
    update public.aircraft
       set status = 'grounded',
           grounded_reason = v_desc
     where id = a.id and ghl_location_id = v_loc;

    perform public.enqueue_outbox_event(
      v_loc,
      'aircraft.grounded',
      jsonb_build_object(
        'squawk_id', v_id,
        'aircraft_id', a.id,
        'tail_number', a.tail_number,
        'reason', v_desc,
        'reported_by', v_sub
      )
    );
  end if;

  return jsonb_build_object(
    'squawk_id', v_id,
    'aircraft_status', case when v_sev = 'grounding' then 'grounded' else a.status::text end,
    'grounded_reason', case when v_sev = 'grounding' then v_desc else a.grounded_reason end
  );
end $$;

create or replace function public.student_availability(p_from timestamptz, p_to timestamptz)
returns table (aircraft_id uuid, cfi_id uuid, start_time timestamptz, end_time timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_loc text := auth.jwt() ->> 'ghl_location_id';
begin
  if v_loc is null then raise exception 'UNAUTHENTICATED: missing claims'; end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '90 days' then
    raise exception 'BAD_RANGE: window must be between 0 and 90 days';
  end if;
  return query
    select r.aircraft_id, r.cfi_id, r.start_time, r.end_time
      from public.reservations r
     where r.ghl_location_id = v_loc and r.status = 'booked' and r.start_time < p_to and r.end_time > p_from
     order by r.start_time limit 3000;
end $$;
