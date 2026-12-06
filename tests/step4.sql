-- Local SQL test for Steps 1, 3, 4. Runs on plain Postgres with a tiny Supabase shim
-- (roles anon/authenticated/service_role + auth.jwt()); see tests/run-sql-tests.sh.
\set ON_ERROR_STOP on
\o /dev/null
create schema t;
grant usage on schema t to public;

create table t.results(ok boolean, name text, detail text);
grant all on t.results to public;

create function t.as_user(p_loc text, p_role text, p_sub text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('ghl_location_id',p_loc,'app_role',p_role,'sub',p_sub,'role','authenticated')::text, false);
  perform set_config('role','authenticated',false);
end $$;
create function t.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims','',false);
  perform set_config('role','service_role',false);
end $$;
create function t.as_owner() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims','',false);
  perform set_config('role','postgres',false);
end $$;
create function t.check(p_ok boolean, p_name text, p_detail text default null) returns void language plpgsql as $$
begin insert into t.results values (coalesce(p_ok,false), p_name, p_detail); end $$;
-- run SQL expecting an error whose message matches the pattern
create function t.fails(p_sql text, p_pattern text, p_name text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
    insert into t.results values (false, p_name, 'expected error /'||p_pattern||'/ but succeeded');
  exception when others then
    insert into t.results values (sqlerrm ~ p_pattern or sqlstate ~ p_pattern, p_name, sqlstate||': '||sqlerrm);
  end;
end $$;
create function t.ev(p_type text) returns bigint language sql as $$
  select count(*) from public.webhook_outbox where event_type = p_type $$;

-- ---------------------------------------------------------------- seed (as owner)
insert into public.locations(ghl_location_id,name,timezone,ghl_webhook_url) values
  ('L1','School One','America/Chicago','https://services.leadconnectorhq.com/hooks/x'),
  ('L2','School Two','America/Chicago',null);
insert into public.airports(ghl_location_id,id,icao_airport_code,primary_runway_heading,runway_headings,is_home_base) values
  ('L1','00000000-0000-0000-0000-0000000000f1','KPVB',90,'{90,270,180,360}',true),
  ('L2','00000000-0000-0000-0000-0000000000f2','KXXX',90,'{90}',true);
insert into public.people(ghl_location_id,id,ghl_user_id,ghl_contact_id,role,full_name,email,stage) values
  ('L1','00000000-0000-0000-0000-000000000001','u_admin','c_admin','admin','Ada Admin','admin@x.test',null),
  ('L1','00000000-0000-0000-0000-000000000002','u_disp','c_disp','dispatcher','Dee Dispatch','disp@x.test',null),
  ('L1','00000000-0000-0000-0000-000000000003','u_cfi','c_cfi','cfi','Cal CFI','cfi@x.test',null),
  ('L1','00000000-0000-0000-0000-000000000004','u_s1','c_s1','student','Sam Student','s1@x.test','pre_solo'),
  ('L1','00000000-0000-0000-0000-000000000005','u_s2','c_s2','student','Sue Student','s2@x.test','pre_solo'),
  ('L2','00000000-0000-0000-0000-000000000009','u_x','c_x','admin','Xavier','x@y.test',null);
insert into public.aircraft(ghl_location_id,id,tail_number,home_airport_id,is_for_hire,hourly_rate_cents,
    current_hobbs,current_tach,next_100hr_tach,annual_due_date,elt_due_date,transponder_due_date) values
  ('L1','00000000-0000-0000-0000-0000000000a1','N1',null,true,17500,1000.0,900.0,950.0,current_date+300,current_date+300,current_date+300),
  ('L1','00000000-0000-0000-0000-0000000000a2','N2',null,true,16000,2000.0,1500.0,1500.7,current_date+300,current_date+300,current_date+300),
  ('L1','00000000-0000-0000-0000-0000000000a3','N3',null,true,15000,500.0,400.0,800.0,current_date+300,current_date+300,current_date+300),
  ('L1','00000000-0000-0000-0000-0000000000a4','N4',null,false,9000,300.0,300.0,null,current_date+300,current_date+300,current_date+300);

-- ---------------------------------------------------------------- 1. booking as a student
select t.as_user('L1','student','u_s1');
insert into public.reservations(ghl_location_id,flight_type,aircraft_id,cfi_id,student_id,departure_airport_id,start_time,end_time,estimated_tach_hours,created_by)
values ('L1','dual','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004',
        '00000000-0000-0000-0000-0000000000f1', now()+interval '3 days', now()+interval '3 days 2 hours', 1.5, 'spoofed');
select t.as_owner();
select t.check((select count(*) from public.reservations where created_by='u_s1')=1, '1a student booking inserted, created_by forced to JWT sub');
select t.check(t.ev('flight.booked')=1, '1b flight.booked enqueued by trigger');
select t.check((select payload->'student'->>'ghl_contact_id' from public.webhook_outbox where event_type='flight.booked')='c_s1'
           and (select payload->'aircraft'->>'tail_number' from public.webhook_outbox where event_type='flight.booked')='N1'
           and (select payload->>'departure_airport' from public.webhook_outbox where event_type='flight.booked')='KPVB', '1c booked payload carries contact id, tail, airport');

select t.as_user('L1','student','u_s1');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,aircraft_id,cfi_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','dual','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',now()+interval '4 days',now()+interval '4 days 1 hour',1.0)$$,
  'row-level security|violates', '1d student cannot book for another student');
select t.fails($$insert into public.webhook_outbox(ghl_location_id,event_type,idempotency_key,payload) values ('L1','flight.booked','forged','{}')$$,
  'row-level security|violates', '1e nobody can insert outbox rows directly');
select t.fails($$update public.reservations set status='checked_in' where created_by='u_s1'$$, 'FORBIDDEN', '1f student cannot set status=checked_in directly');
select t.fails($$update public.reservations set weather_flag='red' where created_by='u_s1'$$, 'FORBIDDEN', '1g student cannot edit weather_flag');
select t.fails($$update public.reservations set weather_hold=true where created_by='u_s1'$$, 'FORBIDDEN', '1h student cannot edit weather_hold');
select t.fails($$update public.reservations set student_id='00000000-0000-0000-0000-000000000005' where created_by='u_s1'$$, 'FORBIDDEN|row-level security', '1i student cannot reassign student_id');
with d as (delete from public.reservations where created_by='u_s1' returning 1) select t.check((select count(*) from d)=0, '1j nobody can delete reservations through the API');
select t.check((select count(*) from public.people)=4 and not exists (select 1 from public.people where ghl_user_id='u_s2'), '1k student sees staff + self but not other students', (select count(*)::text from public.people));
select t.check((select count(*) from public.aircraft)=4 and (select count(*) from public.airports)=1, '1l tenant isolation: sees only L1 aircraft/airports');

-- ---------------------------------------------------------------- 2. conflicts and airworthiness
select t.as_user('L1','dispatcher','u_disp');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,aircraft_id,cfi_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','dual','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',now()+interval '3 days 1 hour',now()+interval '3 days 3 hours',1.0)$$,
  'reservations_no_aircraft_overlap|23P01', '2a overlapping aircraft rejected by exclusion constraint');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,aircraft_id,cfi_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','dual','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',now()+interval '3 days 1 hour',now()+interval '3 days 3 hours',1.0)$$,
  'reservations_no_cfi_overlap', '2b overlapping CFI rejected');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','solo','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000005',now()+interval '3 days',now()+interval '3 days 1 hour',1.0)$$,
  'MAINT_100HR', '2c booking longer than remaining 100-hr time rejected (N2 has 0.7)');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,cfi_id,student_id,start_time,end_time)
  values ('L1','dual','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',now()+interval '5 days',now()+interval '5 days 1 hour')$$,
  'reservations_resource_shape|23514', '2d dual flight without an aircraft rejected');
-- not-for-hire aircraft ignores the 100-hr rule (91.409(b)): N4 has no next_100hr_tach anyway; set one that is exhausted
select t.as_owner();
update public.aircraft set next_100hr_tach = 299 where id='00000000-0000-0000-0000-0000000000a4';
select t.as_user('L1','dispatcher','u_disp');
insert into public.reservations(ghl_location_id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','solo','00000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-000000000005',now()+interval '6 days',now()+interval '6 days 1 hour',1.0);
select t.check(true, '2e not-for-hire aircraft past its 100-hr number can still be booked');
select t.as_owner();
update public.aircraft set next_100hr_tach = null where id='00000000-0000-0000-0000-0000000000a4';

-- ---------------------------------------------------------------- 3. weather hold
select t.as_user('L1','student','u_s1');
select t.fails($$select public.trigger_weather_hold((select id from public.reservations where created_by='u_s1'))$$, 'FORBIDDEN', '3a student cannot trigger a weather hold');
select t.as_user('L1','cfi','u_cfi');
select t.check(((select public.trigger_weather_hold((select id from public.reservations where created_by='u_s1')))->>'queued')='true', '3b CFI weather hold queues event');
select t.check(((select public.trigger_weather_hold((select id from public.reservations where created_by='u_s1')))->>'queued')='false', '3c second click is deduplicated (idempotent)');
select t.as_owner();
select t.check(t.ev('flight.weather_warning')=1 and (select weather_hold from public.reservations where created_by='u_s1'), '3d one weather_warning event, hold set');
select t.as_user('L2','admin','u_x');
select t.fails($$select public.trigger_weather_hold((select id from public.reservations limit 1))$$, 'RESERVATION_NOT_FOUND|null value', '3e other tenant cannot hold our reservation');
select t.as_user('L1','dispatcher','u_disp');
select t.check(((select public.release_weather_hold((select id from public.reservations where created_by='u_s1')))->>'weather_hold')='false', '3f release hold');

-- ---------------------------------------------------------------- 4. dual check-in by staff (with a minor squawk)
select t.as_owner();
update public.reservations set start_time = now()-interval '2 hours', end_time = now()-interval '30 minutes'
 where created_by='u_s1';  -- pretend the flight happened (owner bypasses the student guard)
select t.as_user('L1','cfi','u_cfi');
select t.fails($$select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 999.0, 900.0)$$, 'CHECKIN_METERS_BACKWARDS', '4a Hobbs below aircraft reading rejected');
select t.fails($$select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 1100.0, 900.5)$$, 'CHECKIN_METERS_IMPLAUSIBLE', '4b >24h rejected');
select t.fails($$select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 1001.5, null)$$, 'CHECKIN_METERS_REQUIRED', '4c missing tach rejected');
select t.fails($$select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 1001.5, 901.3, null, '[{"description":"x","severity":"bogus"}]')$$, 'CHECKIN_BAD_INPUT', '4d bad squawk severity rejected');
select t.check((select current_hobbs from public.aircraft where id='00000000-0000-0000-0000-0000000000a1')=1000.0, '4e failed check-ins left no partial writes');
select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 1001.5, 901.3, null,
  '[{"description":"Left brake spongy","severity":"minor"}]') as r \gset
select t.as_owner();
select t.check((select hobbs_delta from public.checkins)=1.5 and (select tach_delta from public.checkins)=1.3 and (select billed_rate_cents from public.checkins)=17500 and (select cfi_minutes from public.checkins)=90, '4f checkin row: deltas, rate, CFI minutes (= Hobbs time for dual)');
select t.check((select current_hobbs from public.aircraft where id='00000000-0000-0000-0000-0000000000a1')=1001.5 and (select current_tach from public.aircraft where id='00000000-0000-0000-0000-0000000000a1')=901.3, '4g aircraft meters updated');
select t.check((select status from public.reservations where created_by='u_s1')='checked_in', '4h reservation checked_in');
select t.check(t.ev('flight.checked_in')=1 and (select (payload->'checkin'->>'hobbs_delta')::numeric from public.webhook_outbox where event_type='flight.checked_in')=1.5
           and (select (payload->'checkin'->>'billed_rate_cents')::int from public.webhook_outbox where event_type='flight.checked_in')=17500
           and (select (payload->'checkin'->>'cfi_minutes')::int from public.webhook_outbox where event_type='flight.checked_in')=90
           and (select payload->'cfi'->>'ghl_contact_id' from public.webhook_outbox where event_type='flight.checked_in')='c_cfi', '4i flight.checked_in payload for invoicing');
select t.check((select count(*) from public.squawks where severity='minor')=1 and t.ev('aircraft.grounded')=0 and (select status from public.aircraft where id='00000000-0000-0000-0000-0000000000a1')='available', '4j minor squawk recorded, aircraft stays available');
select t.as_user('L1','cfi','u_cfi');
select t.fails($$select public.check_in_reservation((select id from public.reservations where created_by='u_s1'), 1002.0, 902.0)$$, 'ALREADY_CHECKED_IN', '4k second check-in rejected');
select t.as_owner();
select t.check(t.ev('flight.checked_in')=1, '4l no duplicate event');

-- ---------------------------------------------------------------- 5. solo check-in by a student, and auto-grounding at 0.0 hrs remaining
select t.as_owner();
-- future booking on N2 that will be affected once N2 is grounded
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
 values ('L1','10000000-0000-0000-0000-000000000002','solo','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000005',now()+interval '9 days',now()+interval '9 days 1 hour',0.5);
update public.aircraft set next_100hr_tach = 1500.7 where id='00000000-0000-0000-0000-0000000000a2';
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
 values ('L1','10000000-0000-0000-0000-000000000001','solo','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000005',now()-interval '3 hours',now()-interval '2 hours',0.6);
-- future booking on N2 would be rejected at booking now (0.7 remaining >= 0.5), so book before the flight is checked in
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
 values ('L1','10000000-0000-0000-0000-000000000003','solo','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000004',now()+interval '10 days',now()+interval '10 days 30 minutes',0.5);

select t.as_user('L1','student','u_s1');
select t.fails($$select public.check_in_reservation('10000000-0000-0000-0000-000000000001', 2000.8, 1500.7)$$, 'FORBIDDEN', '5a student cannot check in another student''s solo flight');
select t.as_user('L1','student','u_s2');
select public.check_in_reservation('10000000-0000-0000-0000-000000000001', 2000.8, 1500.7) as r2 \gset
select t.as_owner();
select t.check((select status from public.aircraft where id='00000000-0000-0000-0000-0000000000a2')='grounded', '5b solo student check-in works and auto-grounds N2 (0.0 hrs remaining)');
select t.check((select cfi_minutes from public.checkins where reservation_id='10000000-0000-0000-0000-000000000001')=0, '5c solo: 0 CFI minutes');
select t.check(t.ev('aircraft.grounded')=1
  and (select payload->>'cause' from public.webhook_outbox where event_type='aircraft.grounded')='100_hour'
  and (select jsonb_array_length(payload->'affected_reservations') from public.webhook_outbox where event_type='aircraft.grounded')=1
  and (select payload->'affected_reservations'->0->'student'->>'ghl_contact_id' from public.webhook_outbox where event_type='aircraft.grounded')='c_s1', '5d aircraft.grounded event lists the future booking affected');
select t.as_user('L1','dispatcher','u_disp');
select t.fails($$insert into public.reservations(ghl_location_id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
  values ('L1','solo','00000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-000000000005',now()+interval '12 days',now()+interval '12 days 1 hour',0.5)$$, 'AIRCRAFT_UNAVAILABLE', '5e grounded aircraft cannot be booked');

-- ---------------------------------------------------------------- 6. grounding squawk
select t.as_owner();
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,cfi_id,student_id,start_time,end_time,estimated_tach_hours)
 values ('L1','10000000-0000-0000-0000-000000000004','dual','00000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005',now()-interval '8 hours',now()-interval '6 hours 30 minutes',1.5);
select t.as_user('L1','cfi','u_cfi');
select public.check_in_reservation('10000000-0000-0000-0000-000000000004', 501.6, 401.4, 100, '[{"description":"Oil leak at the cowl","severity":"grounding"}]') as r3 \gset
select t.as_owner();
select t.check((select status from public.aircraft where id='00000000-0000-0000-0000-0000000000a3')='grounded', '6a grounding squawk grounds the aircraft');
select t.check(t.ev('aircraft.grounded')=2 and (select count(*) from public.webhook_outbox where event_type='aircraft.grounded' and payload->>'cause'='squawk')=1, '6b squawk-caused aircraft.grounded event');
select t.check((select cfi_minutes from public.checkins where reservation_id='10000000-0000-0000-0000-000000000004')=100, '6c staff can set explicit CFI minutes');

-- ---------------------------------------------------------------- 7. ground session check-in (no aircraft)
select t.as_owner();
insert into public.reservations(ghl_location_id,id,flight_type,cfi_id,student_id,start_time,end_time)
 values ('L1','10000000-0000-0000-0000-000000000005','ground','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004',now()-interval '12 hours',now()-interval '11 hours');
select t.as_user('L1','cfi','u_cfi');
select public.check_in_reservation('10000000-0000-0000-0000-000000000005') as r4 \gset
select t.as_owner();
select t.check((select cfi_minutes from public.checkins where reservation_id='10000000-0000-0000-0000-000000000005')=60
  and (select hobbs_end from public.checkins where reservation_id='10000000-0000-0000-0000-000000000005') is null, '7a ground session: CFI minutes = scheduled duration, no meters');

-- ---------------------------------------------------------------- 8. cross-tenant check-in
select t.as_user('L2','admin','u_x');
select t.fails($$select public.check_in_reservation('10000000-0000-0000-0000-000000000003', 2001.0, 1501.0)$$, 'RESERVATION_NOT_FOUND', '8a other tenant cannot check in our reservation');
select t.check((select count(*) from public.aircraft)=0 and (select count(*) from public.reservations)=0 and (select count(*) from public.webhook_outbox)=0, '8b other tenant sees none of our data');

-- ---------------------------------------------------------------- 9. cancel + update events
select t.as_owner();
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,student_id,start_time,end_time,estimated_tach_hours)
 values ('L1','10000000-0000-0000-0000-000000000006','solo','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000005',now()+interval '20 days',now()+interval '20 days 1 hour',1.0);
select t.as_user('L1','student','u_s2');
update public.reservations set notes='moved' where id='10000000-0000-0000-0000-000000000006';
select t.as_owner();
select t.check((select count(*) from public.webhook_outbox where event_type='flight.updated' and payload->>'reservation_id'='10000000-0000-0000-0000-000000000006')=0, '9a notes-only edit does not fire flight.updated');
select t.as_user('L1','student','u_s2');
update public.reservations set start_time = now()+interval '9 days 1 hour', end_time = now()+interval '9 days 2 hours'
 where id='10000000-0000-0000-0000-000000000006';
select t.as_owner();
select t.check((select count(*) from public.webhook_outbox where event_type='flight.updated' and payload->>'reservation_id'='10000000-0000-0000-0000-000000000006')=1 and (select payload->'previous' ? 'start_time' from public.webhook_outbox where event_type='flight.updated' and payload->>'reservation_id'='10000000-0000-0000-0000-000000000006'), '9b reschedule fires flight.updated with previous times');
select t.as_user('L1','student','u_s2');
update public.reservations set status='canceled', cancel_reason='sick', canceled_at=now() where id='10000000-0000-0000-0000-000000000006';
select t.as_owner();
select t.check(t.ev('flight.canceled')=1 and (select payload->>'cancel_reason' from public.webhook_outbox where event_type='flight.canceled')='sick', '9c cancel fires flight.canceled with reason');
select t.as_user('L1','student','u_s2');
select t.fails($$update public.reservations set status='booked' where id='10000000-0000-0000-0000-000000000006'$$, 'FORBIDDEN', '9d student cannot revive a canceled reservation');
select t.fails($$update public.reservations set start_time=now() where id='10000000-0000-0000-0000-000000000001'$$, 'FORBIDDEN', '9e student cannot edit a checked-in reservation');

-- ---------------------------------------------------------------- 10. outbox claim
select t.as_user('L1','student','u_s1');
select t.fails($$select * from public.claim_webhook_outbox(10)$$, 'permission denied', '10a app roles cannot claim outbox rows');
select t.as_user('L1','student','u_s1');
select t.check((select count(*) from public.webhook_outbox)=0, '10b students cannot read the outbox');
select t.as_service();
select t.check((select count(*) from public.claim_webhook_outbox(100))=(select count(*) from public.webhook_outbox where status='pending'), '10c service role claims every due event');
select t.check((select count(*) from public.claim_webhook_outbox(100))=0, '10d claimed events are leased (second claim gets nothing)');
select t.check((select min(attempts) from public.webhook_outbox)=1, '10e claim bumps attempts');
select t.as_owner();
select t.check((select count(*) from (select 1 from public.webhook_outbox group by ghl_location_id, idempotency_key having count(*)>1) x)=0, '10f idempotency keys unique per tenant');

-- ---------------------------------------------------------------- report
select t.as_owner();
\o
select case when ok then 'PASS' else 'FAIL' end as res, name, case when ok then '' else detail end as detail from t.results order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
