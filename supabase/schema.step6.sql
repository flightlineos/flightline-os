-- =====================================================================
-- FlightLine OS — Step 6: squawk photos (private Storage bucket), squawk reporting, hardening.
-- Run AFTER schema.sql, schema.step3.sql, schema.step4.sql. Run in the Supabase SQL editor (postgres role).
-- Idempotent.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) Private bucket. Objects are keyed  {ghl_location_id}/{squawk_id}/{filename}
--    Never public: the app serves photos through short-lived signed URLs.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('squawk-photos', 'squawk-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Path shape: <location>/<uuid>/<safe filename>.(jpg|jpeg|png|webp), exactly three segments.
create or replace function public.fl_squawk_path_ok(p_name text) returns boolean
language sql immutable parallel safe as $$
  select p_name ~ '^[^/]+/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(jpg|jpeg|png|webp)$'
$$;

-- One place that decides who may touch a squawk photo. SECURITY DEFINER so it can read squawks and
-- storage.objects regardless of the caller's own RLS; it reads tenant, role and user ONLY from the JWT.
--   staff (admin/dispatcher/cfi): any squawk in their location
--   student: only squawks THEY reported; uploads only within 2 hours of the report (the solo check-in)
--   uploads are capped at 5 objects per squawk
create or replace function public.fl_squawk_photo_access(p_name text, p_write boolean) returns boolean
language plpgsql stable security definer set search_path = public, storage, pg_temp as $$
declare
  v_loc text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
  v_sub text := auth.jwt() ->> 'sub';
  v_sq uuid; s public.squawks%rowtype; v_n integer;
begin
  if v_loc is null or v_sub is null or p_name is null then return false; end if;
  if not public.fl_squawk_path_ok(p_name) then return false; end if;
  if split_part(p_name, '/', 1) <> v_loc then return false; end if;
  v_sq := split_part(p_name, '/', 2)::uuid;
  select * into s from public.squawks where id = v_sq and ghl_location_id = v_loc;
  if not found then return false; end if;

  if v_role in ('admin', 'dispatcher', 'cfi') then
    null;
  elsif v_role = 'student' then
    if s.reported_by is distinct from v_sub then return false; end if;
    if p_write and s.created_at < now() - interval '2 hours' then return false; end if;
  else
    return false;
  end if;

  if p_write then
    select count(*) into v_n from storage.objects
     where bucket_id = 'squawk-photos' and starts_with(name, v_loc || '/' || v_sq::text || '/');
    if v_n >= 5 then return false; end if;
  end if;
  return true;
end $$;

revoke all on function public.fl_squawk_photo_access(text, boolean) from public, anon;
grant execute on function public.fl_squawk_photo_access(text, boolean) to authenticated;
grant execute on function public.fl_squawk_path_ok(text) to authenticated;

drop policy if exists squawk_photos_insert on storage.objects;
create policy squawk_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'squawk-photos' and public.fl_squawk_photo_access(name, true));

drop policy if exists squawk_photos_select on storage.objects;
create policy squawk_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'squawk-photos' and public.fl_squawk_photo_access(name, false));

-- Only admins/dispatchers delete, and only inside their own tenant prefix. No UPDATE policy: no overwrite/upsert.
drop policy if exists squawk_photos_delete on storage.objects;
create policy squawk_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'squawk-photos'
         and (select auth.jwt() ->> 'app_role') in ('admin', 'dispatcher')
         and split_part(name, '/', 1) = (select auth.jwt() ->> 'ghl_location_id'));

-- ---------------------------------------------------------------------
-- 2) Attach an uploaded object to its squawk (students cannot UPDATE squawks directly).
-- ---------------------------------------------------------------------
create or replace function public.attach_squawk_photo(p_squawk_id uuid, p_path text) returns jsonb
language plpgsql security definer set search_path = public, storage, pg_temp as $$
declare
  v_loc text := auth.jwt() ->> 'ghl_location_id';
  v_role text := auth.jwt() ->> 'app_role';
  v_sub text := auth.jwt() ->> 'sub';
  s public.squawks%rowtype;
begin
  if v_loc is null or v_sub is null then raise exception 'UNAUTHENTICATED: missing claims'; end if;
  if p_path is null or not public.fl_squawk_path_ok(p_path)
     or split_part(p_path, '/', 1) <> v_loc or split_part(p_path, '/', 2) <> p_squawk_id::text then
    raise exception 'PHOTO_BAD_PATH: that file path is not valid for this squawk';
  end if;

  select * into s from public.squawks where id = p_squawk_id and ghl_location_id = v_loc for update;
  if not found then raise exception 'SQUAWK_NOT_FOUND: no such squawk'; end if;

  if v_role in ('admin', 'dispatcher', 'cfi') then null;
  elsif v_role = 'student' then
    if s.reported_by is distinct from v_sub then raise exception 'FORBIDDEN: not your squawk'; end if;
    if s.created_at < now() - interval '2 hours' then raise exception 'FORBIDDEN: photos can only be added shortly after reporting'; end if;
  else raise exception 'FORBIDDEN: role not allowed';
  end if;

  perform 1 from storage.objects where bucket_id = 'squawk-photos' and name = p_path;
  if not found then raise exception 'PHOTO_NOT_FOUND: the upload did not complete'; end if;

  if p_path = any (s.photo_paths) then
    return jsonb_build_object('photo_count', cardinality(s.photo_paths), 'already', true);
  end if;
  if cardinality(s.photo_paths) >= 5 then raise exception 'PHOTO_LIMIT: a squawk can have at most 5 photos'; end if;

  update public.squawks set photo_paths = photo_paths || p_path where id = s.id and ghl_location_id = v_loc;
  return jsonb_build_object('photo_count', cardinality(s.photo_paths) + 1, 'already', false);
end $$;

-- ---------------------------------------------------------------------
-- 3) Staff-reported squawk outside a check-in (preflight, walk-around, maintenance note).
--    A grounding squawk grounds the aircraft and queues aircraft.grounded, exactly like check-in does.
-- ---------------------------------------------------------------------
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
  if v_role is null or v_role not in ('admin', 'dispatcher', 'cfi') then
    raise exception 'FORBIDDEN: only staff can report a squawk outside a check-in';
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

-- ---------------------------------------------------------------------
-- 4) Student booking needs to know what is busy WITHOUT seeing other students' reservations.
-- ---------------------------------------------------------------------
create or replace function public.student_availability(p_from timestamptz, p_to timestamptz)
returns table (aircraft_id uuid, cfi_id uuid, start_time timestamptz, end_time timestamptz)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_loc text := auth.jwt() ->> 'ghl_location_id';
begin
  if v_loc is null then raise exception 'UNAUTHENTICATED: missing claims'; end if;
  if p_from is null or p_to is null or p_to <= p_from or p_to - p_from > interval '31 days' then
    raise exception 'BAD_RANGE: window must be between 0 and 31 days';
  end if;
  return query
    select r.aircraft_id, r.cfi_id, r.start_time, r.end_time
      from public.reservations r
     where r.ghl_location_id = v_loc and r.status = 'booked' and r.start_time < p_to and r.end_time > p_from
     order by r.start_time limit 3000;
end $$;

revoke all on function public.attach_squawk_photo(uuid, text)              from public, anon;
revoke all on function public.report_squawk(uuid, text, text, uuid)         from public, anon;
revoke all on function public.student_availability(timestamptz, timestamptz) from public, anon;
grant execute on function public.attach_squawk_photo(uuid, text)              to authenticated;
grant execute on function public.report_squawk(uuid, text, text, uuid)         to authenticated;
grant execute on function public.student_availability(timestamptz, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 5) Hardening (restrictive policies are AND-ed with tenant_isolation)
-- ---------------------------------------------------------------------
-- squawks: students see only their own; nobody inserts/deletes directly (definer functions do);
-- only admins/dispatchers update (resolve).
drop policy if exists squawks_student_select on public.squawks;
create policy squawks_student_select on public.squawks as restrictive for select to authenticated
  using ((select auth.jwt() ->> 'app_role') <> 'student' or reported_by = (select auth.jwt() ->> 'sub'));
drop policy if exists squawks_no_direct_insert on public.squawks;
create policy squawks_no_direct_insert on public.squawks as restrictive for insert to authenticated with check (false);
drop policy if exists squawks_staff_update on public.squawks;
create policy squawks_staff_update on public.squawks as restrictive for update to authenticated
  using ((select auth.jwt() ->> 'app_role') in ('admin', 'dispatcher'));
drop policy if exists squawks_no_delete on public.squawks;
create policy squawks_no_delete on public.squawks as restrictive for delete to authenticated using (false);

-- checkins are written only by check_in_reservation(); students read only their own.
drop policy if exists checkins_no_direct_insert on public.checkins;
create policy checkins_no_direct_insert on public.checkins as restrictive for insert to authenticated with check (false);
drop policy if exists checkins_no_direct_update on public.checkins;
create policy checkins_no_direct_update on public.checkins as restrictive for update to authenticated using (false);
drop policy if exists checkins_no_direct_delete on public.checkins;
create policy checkins_no_direct_delete on public.checkins as restrictive for delete to authenticated using (false);
drop policy if exists checkins_student_select on public.checkins;
create policy checkins_student_select on public.checkins as restrictive for select to authenticated
  using ((select auth.jwt() ->> 'app_role') <> 'student'
         or exists (select 1 from public.reservations r
                     where r.id = checkins.reservation_id and r.ghl_location_id = checkins.ghl_location_id));

-- reservations: students read only their own (availability comes from student_availability()).
drop policy if exists reservations_student_select on public.reservations;
create policy reservations_student_select on public.reservations as restrictive for select to authenticated
  using ((select auth.jwt() ->> 'app_role') <> 'student'
         or student_id in (select p.id from public.people p
                            where p.ghl_user_id = (select auth.jwt() ->> 'sub')
                              and p.ghl_location_id = (select auth.jwt() ->> 'ghl_location_id')));
