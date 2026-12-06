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
create function t.affected(p_sql text) returns bigint language plpgsql as $$ declare n bigint; begin execute p_sql; get diagnostics n = row_count; return n; end $$;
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


-- extra fixtures for Step 6
insert into storage.buckets(id,name,public) values ('other','other',false);
insert into public.reservations(ghl_location_id,id,flight_type,aircraft_id,cfi_id,student_id,start_time,end_time,estimated_tach_hours,created_by) values
 ('L1','20000000-0000-0000-0000-000000000001','solo','00000000-0000-0000-0000-0000000000a3',null,'00000000-0000-0000-0000-000000000004', now()+interval '1 day', now()+interval '1 day 2 hours', 1.0,'u_s1'),
 ('L1','20000000-0000-0000-0000-000000000002','solo','00000000-0000-0000-0000-0000000000a4',null,'00000000-0000-0000-0000-000000000005', now()+interval '1 day', now()+interval '1 day 2 hours', 1.0,'u_s2'),
 ('L1','20000000-0000-0000-0000-000000000003','dual','00000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000005', now()+interval '2 day', now()+interval '2 day 2 hours', 1.0,'u_s2');

-- 0. bucket config + path validator
select t.check((select not public and file_size_limit=5242880 and allowed_mime_types @> array['image/jpeg'] from storage.buckets where id='squawk-photos'), '0a bucket is private, 5MB cap, image types only');
select t.check(public.fl_squawk_path_ok('L1/20000000-0000-0000-0000-000000000009/a.jpg')
  and not public.fl_squawk_path_ok('L1/20000000-0000-0000-0000-000000000009/a.exe')
  and not public.fl_squawk_path_ok('L1/20000000-0000-0000-0000-000000000009/../a.jpg')
  and not public.fl_squawk_path_ok('L1/not-a-uuid/a.jpg')
  and not public.fl_squawk_path_ok('L1/20000000-0000-0000-0000-000000000009/sub/a.jpg')
  and not public.fl_squawk_path_ok('20000000-0000-0000-0000-000000000009/a.jpg')
  and not public.fl_squawk_path_ok('L1/20000000-0000-0000-0000-000000000009/.hidden.jpg'), '0b path validator accepts the key shape only');

-- 1. student solo check-in with a squawk
select t.as_user('L1','student','u_s1');
select public.check_in_reservation('20000000-0000-0000-0000-000000000001', 501.0, 401.0, null,
  '[{"description":"Cracked tail-light lens","severity":"minor"}]') as r1 \gset
select (:'r1'::jsonb -> 'squawk_ids' ->> 0) as sq1 \gset
select t.as_owner();
select t.check((select reported_by from public.squawks where id=:'sq1')='u_s1', '1a squawk reported_by = student JWT sub');

-- 2. storage: upload policy
select t.as_user('L1','student','u_s1');
select t.check(true, '2-setup');
insert into storage.objects(bucket_id,name,owner_id) values ('squawk-photos','L1/' || :'sq1' || '/one.jpg','u_s1');
select t.as_owner();
select t.check((select count(*) from storage.objects where name like '%/one.jpg')=1, '2a student uploads to own squawk under own tenant prefix');

select t.as_user('L1','student','u_s1');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L2/$$ || :'sq1' || $$/x.jpg')$$, 'row-level security', '2b wrong tenant prefix denied');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/30000000-0000-0000-0000-000000000000/x.jpg')$$, 'row-level security', '2c unknown squawk id denied');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/$$ || :'sq1' || $$/evil.exe')$$, 'row-level security', '2d bad extension denied');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/$$ || :'sq1' || $$/a/b.jpg')$$, 'row-level security', '2e extra path depth denied');
select t.fails($$insert into storage.objects(bucket_id,name) values ('other','L1/$$ || :'sq1' || $$/x.jpg')$$, 'row-level security', '2f other bucket not opened by these policies');
select t.as_user('L1','student','u_s2');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/$$ || :'sq1' || $$/steal.jpg')$$, 'row-level security', '2g other student cannot upload to my squawk');
select t.check((select count(*) from storage.objects)=0, '2h other student cannot see my photos');
select t.as_user('L2','admin','u_x');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/$$ || :'sq1' || $$/x2.jpg')$$, 'row-level security', '2i other tenant admin cannot upload');
select t.check((select count(*) from storage.objects)=0, '2j other tenant cannot see photos');
select t.as_user('L1','cfi','u_cfi');
insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/' || :'sq1' || '/two.png');
select t.check((select count(*) from storage.objects)=2, '2k staff upload to any tenant squawk; staff see all');

-- cap at 5 objects
insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/' || :'sq1' || '/three.webp'),('squawk-photos','L1/' || :'sq1' || '/four.jpg'),('squawk-photos','L1/' || :'sq1' || '/five.jpeg');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/$$ || :'sq1' || $$/six.jpg')$$, 'row-level security', '2l sixth photo denied');

-- student window: 2 hours after report
select t.as_owner();
insert into public.squawks(ghl_location_id,id,aircraft_id,reported_by,description,created_at)
 values ('L1','40000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000a3','u_s1','old squawk', now()-interval '3 hours');
select t.as_user('L1','student','u_s1');
select t.fails($$insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/40000000-0000-0000-0000-000000000001/late.jpg')$$, 'row-level security', '2m student cannot add photos 3h after reporting');
select t.as_user('L1','dispatcher','u_disp');
insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/40000000-0000-0000-0000-000000000001/late.jpg');
select t.check(true, '2n staff can still add photos to old squawks');

-- delete / update
select t.as_user('L1','cfi','u_cfi');
select t.check(t.affected('delete from storage.objects where name like ''%/late.jpg''')=0, '2o cfi cannot delete photos');
select t.as_user('L1','student','u_s1');
select t.check(t.affected('delete from storage.objects where name like ''%/one.jpg''')=0, '2p student cannot delete photos');
select t.as_user('L2','admin','u_x');
select t.check(t.affected('delete from storage.objects where name like ''%/late.jpg''')=0, '2q other-tenant admin cannot delete');
select t.as_user('L1','admin','u_admin');
select t.check(t.affected('update storage.objects set name = ''L1/' || :'sq1' || '/renamed.jpg'' where name like ''%/one.jpg''')=0, '2r overwrite/rename denied for everyone');
select t.check(t.affected('delete from storage.objects where name like ''%/late.jpg''')=1, '2s admin can delete in own tenant');

-- 3. attach_squawk_photo
select t.as_user('L1','student','u_s1');
select t.check((public.attach_squawk_photo(:'sq1'::uuid, 'L1/' || :'sq1' || '/one.jpg') ->> 'photo_count')::int=1, '3a student attaches own uploaded photo');
select t.check((public.attach_squawk_photo(:'sq1'::uuid, 'L1/' || :'sq1' || '/one.jpg') ->> 'already')::boolean, '3b attach is idempotent');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L1/$$ || :'sq1' || $$/ghost.jpg')$$, 'PHOTO_NOT_FOUND', '3c missing object rejected');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L1/40000000-0000-0000-0000-000000000001/late.jpg')$$, 'PHOTO_BAD_PATH', '3d path for a different squawk rejected');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L2/$$ || :'sq1' || $$/one.jpg')$$, 'PHOTO_BAD_PATH', '3e path in another tenant rejected');
select t.as_user('L1','student','u_s2');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L1/$$ || :'sq1' || $$/one.jpg')$$, 'SQUAWK_NOT_FOUND|FORBIDDEN', '3f other student cannot attach to my squawk');
select t.as_user('L2','admin','u_x');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L2/$$ || :'sq1' || $$/one.jpg')$$, 'SQUAWK_NOT_FOUND', '3g other tenant cannot attach');
select t.as_user('L1','student','u_s1');
select t.fails($$select public.attach_squawk_photo('40000000-0000-0000-0000-000000000001'::uuid, 'L1/40000000-0000-0000-0000-000000000001/late.jpg')$$, 'FORBIDDEN', '3h student cannot attach 3h after reporting');
select t.as_owner();
insert into storage.objects(bucket_id,name) values ('squawk-photos','L1/' || :'sq1' || '/six.jpg');
select t.as_user('L1','cfi','u_cfi');
select public.attach_squawk_photo(:'sq1'::uuid,'L1/' || :'sq1' || '/two.png');
select public.attach_squawk_photo(:'sq1'::uuid,'L1/' || :'sq1' || '/three.webp');
select public.attach_squawk_photo(:'sq1'::uuid,'L1/' || :'sq1' || '/four.jpg');
select public.attach_squawk_photo(:'sq1'::uuid,'L1/' || :'sq1' || '/five.jpeg');
select t.fails($$select public.attach_squawk_photo('$$ || :'sq1' || $$'::uuid, 'L1/$$ || :'sq1' || $$/six.jpg')$$, 'PHOTO_LIMIT', '3i sixth attach rejected');
select t.check((select cardinality(photo_paths) from public.squawks where id=:'sq1')=5, '3j five photos recorded');

-- 4. squawk RLS
select t.as_user('L1','student','u_s2');
select t.check((select count(*) from public.squawks)=0, '4a other student cannot read my squawk');
select t.fails($$insert into public.squawks(ghl_location_id,aircraft_id,reported_by,description) values ('L1','00000000-0000-0000-0000-0000000000a1','u_s2','fake')$$, 'row-level security', '4b student cannot insert squawks directly');
select t.as_user('L1','student','u_s1');
select t.check((select count(*) from public.squawks)=2, '4c student reads only own squawks');
select t.check(t.affected('update public.squawks set status=''resolved'' where id=''' || :'sq1' || '''')=0, '4d student cannot resolve');
select t.as_user('L1','cfi','u_cfi');
select t.fails($$insert into public.squawks(ghl_location_id,aircraft_id,reported_by,description) values ('L1','00000000-0000-0000-0000-0000000000a1','u_cfi','direct')$$, 'row-level security', '4e even staff insert only through report_squawk()');
select t.check(t.affected('update public.squawks set status=''resolved'' where id=''' || :'sq1' || '''')=0, '4f cfi cannot resolve');
select t.as_user('L1','dispatcher','u_disp');
select t.check(t.affected('update public.squawks set status=''resolved'', resolved_at=now() where id=''' || :'sq1' || '''')=1, '4g dispatcher resolves');
select t.check(t.affected('delete from public.squawks where id=''' || :'sq1' || '''')=0, '4h nobody deletes squawks');

-- 5. checkins + reservations visibility
select t.as_user('L1','student','u_s1');
select t.check((select count(*) from public.checkins)=1, '5a student reads own check-in');
select t.fails($$insert into public.checkins(ghl_location_id,reservation_id,billed_rate_cents,cfi_minutes,checked_in_by) values ('L1','20000000-0000-0000-0000-000000000002',0,0,'u_s1')$$, 'row-level security', '5b no direct check-in writes');
select t.as_user('L1','student','u_s2');
select t.check((select count(*) from public.checkins)=0, '5c other student cannot read it');
select t.check((select count(*) from public.reservations where student_id='00000000-0000-0000-0000-000000000004')=0
           and (select count(*) from public.reservations)=(select count(*) from public.reservations where student_id='00000000-0000-0000-0000-000000000005'), '5d student reads only own reservations');
select t.check((select count(*) from public.student_availability(now(), now()+interval '10 days'))>=2, '5e availability still shows what is busy');
select t.fails($$select * from public.student_availability(now(), now()+interval '60 days')$$, 'BAD_RANGE', '5f availability window capped');
select t.as_user('L2','admin','u_x');
select t.check((select count(*) from public.student_availability(now(), now()+interval '10 days'))=0, '5g availability is tenant-scoped');
select t.as_user('L1','admin','u_admin');
select t.check((select count(*) from public.reservations)>=3, '5h staff still read all reservations');

-- 6. report_squawk
select t.as_user('L1','cfi','u_cfi');
select public.report_squawk('00000000-0000-0000-0000-0000000000a1','Left brake spongy','minor') as r6 \gset
select t.check((:'r6'::jsonb ->> 'aircraft_status')='available' and (select reported_by from public.squawks where id=(:'r6'::jsonb ->> 'squawk_id')::uuid)='u_cfi', '6a minor squawk recorded, aircraft stays available');
select t.as_owner();
select count(*) as ev0 from public.webhook_outbox where event_type='aircraft.grounded' \gset
select t.as_user('L1','dispatcher','u_disp');
select public.report_squawk('00000000-0000-0000-0000-0000000000a1','Nose gear shimmy, strut leaking','grounding') as r7 \gset
select t.as_owner();
select t.check((select status::text from public.aircraft where id='00000000-0000-0000-0000-0000000000a1')='grounded'
           and (select count(*) from public.webhook_outbox where event_type='aircraft.grounded')=:ev0+1
           and (select payload->>'cause' from public.webhook_outbox where idempotency_key='aircraft.grounded:00000000-0000-0000-0000-0000000000a1:squawk:' || ((:'r7'::jsonb)->>'squawk_id'))='squawk', '6b grounding squawk grounds the aircraft and queues aircraft.grounded');
select t.as_user('L1','student','u_s1');
select t.fails($$select public.report_squawk('00000000-0000-0000-0000-0000000000a2','sneaky')$$, 'FORBIDDEN', '6c students cannot call report_squawk');
select t.as_user('L2','admin','u_x');
select t.fails($$select public.report_squawk('00000000-0000-0000-0000-0000000000a2','cross tenant')$$, 'AIRCRAFT_NOT_FOUND', '6d other tenant cannot report on our aircraft');
select t.as_user('L1','cfi','u_cfi');
select t.fails($$select public.report_squawk('00000000-0000-0000-0000-0000000000a2','   ')$$, 'SQUAWK_BAD_INPUT', '6e empty description rejected');
select t.fails($$select public.report_squawk('00000000-0000-0000-0000-0000000000a2','x','urgent')$$, 'SQUAWK_BAD_INPUT', '6f bad severity rejected');
select t.fails($$select public.report_squawk('00000000-0000-0000-0000-0000000000a2','x','minor','20000000-0000-0000-0000-000000000001')$$, 'RESERVATION_NOT_FOUND', '6g reservation must be for that aircraft');

-- report
select t.as_owner();
\o
select case when ok then 'PASS' else 'FAIL' end as res, name, case when ok then '' else detail end as detail from t.results order by ok, name;
select count(*) filter (where ok) as passed, count(*) filter (where not ok) as failed from t.results;
