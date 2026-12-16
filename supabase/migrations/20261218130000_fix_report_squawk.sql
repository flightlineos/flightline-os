-- Fix: reporting a GROUNDING squawk failed for every school ("function public.enqueue_outbox_event does not exist").
-- 20261129153400 replaced report_squawk with a version calling a helper that was never created.
-- This restores the working body (schema.step6.sql, using fl_enqueue_event) and keeps students allowed to report.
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
  if length(v_desc) not between 1 and 4000 then raise exception 'SQUAWK_BAD_INPUT: description must be 1-4000 characters'; end if;
  v_sev := case lower(coalesce(p_severity, 'minor')) when 'minor' then 'minor'::public.squawk_severity
                                                     when 'grounding' then 'grounding'::public.squawk_severity end;
  if v_sev is null then raise exception 'SQUAWK_BAD_INPUT: severity must be minor or grounding'; end if;

  select * into a from public.aircraft where id = p_aircraft_id and ghl_location_id = v_loc for update;
  if not found then raise exception 'AIRCRAFT_NOT_FOUND: no such aircraft'; end if;
  if p_reservation_id is not null then
    perform 1 from public.reservations where id = p_reservation_id and ghl_location_id = v_loc and aircraft_id = a.id;
    if not found then raise exception 'RESERVATION_NOT_FOUND: that reservation is not for this aircraft'; end if;
  end if;

  insert into public.squawks (ghl_location_id, aircraft_id, reservation_id, reported_by, description, severity)
  values (v_loc, a.id, p_reservation_id, v_sub, v_desc, v_sev) returning id into v_id;

  if v_sev = 'grounding' then
    if a.status <> 'grounded' then
      update public.aircraft set status = 'grounded', grounded_reason = 'Grounding squawk: ' || left(v_desc, 200)
       where id = a.id and ghl_location_id = v_loc returning * into a;
    end if;
    perform public.fl_enqueue_event(v_loc, 'aircraft.grounded', 'aircraft.grounded:' || a.id || ':squawk:' || v_id,
      public.fl_aircraft_grounded_payload(a.id, v_loc, 'squawk',
        jsonb_build_object('squawk_id', v_id, 'description', v_desc, 'reservation_id', p_reservation_id)));
  end if;

  return jsonb_build_object('squawk_id', v_id, 'aircraft_status', a.status::text, 'grounded_reason', a.grounded_reason);
end $$;

revoke all on function public.report_squawk(uuid, text, text, uuid) from public, anon;
grant execute on function public.report_squawk(uuid, text, text, uuid) to authenticated;
