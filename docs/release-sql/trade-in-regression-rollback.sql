-- Execute immediately after the staged migration in the SAME transaction. Rolls back all fixtures and DDL. Never commit these synthetic records.

-- Rollback-only synthetic records, no real customer data. Publication/identity
-- triggers are bypassed only while seeding fixtures, then re-enabled for feature tests.
set local session_replication_role=replica;
do $fixture$ declare u uuid;sid uuid;d uuid;j uuid;l uuid;t uuid;tag text;i int;begin
 for i in 1..7 loop
 u:=gen_random_uuid();sid:=gen_random_uuid();tag:='tradein-fixture-'||u::text;
 insert into auth.users(id,email,role,aud,created_at,updated_at,is_anonymous) values(u,tag||'@example.invalid','authenticated','authenticated',now(),now(),false);
 insert into auth.sessions(id,user_id,created_at,updated_at,not_after) values(sid,u,now(),now(),now()+interval '1 day');
 perform set_config('test.u'||i,u::text,true);perform set_config('test.s'||i,sid::text,true);
 if i in (1,2,3,7) then d:=gen_random_uuid();
 insert into public.dealership_profiles(id,owner_user_id,slug,name,verification_status,platform_status) values(d,u,tag,'Synthetic dealership '||i,'approved','active');
 insert into public.user_subscriptions(user_id,plan_code,status,current_period_end,amount_cents) values(u,'dealer',case when i=7 then 'expired' else 'active' end,now()+interval '30 days',299900);
 perform set_config('test.d'||i,d::text,true);end if;end loop;
 insert into public.staff_roles(user_id,role,active) values(current_setting('test.u5')::uuid,'moderator',true);
 insert into public.verification_requests(user_id,full_name,phone,id_type,id_number_last4,id_document_path,selfie_path,status) values(current_setting('test.u4')::uuid,'Synthetic test customer','0000000000','id','0000','test-only','test-only','verified');
 j:=gen_random_uuid();l:=gen_random_uuid();t:=gen_random_uuid();
 insert into public.job_listings(id,user_id,dealership_id,title,city,vehicle_group,rate,posted_by,description,package_type,listing_kind,status,moderation_status,lifecycle_status,stock_status,price_amount,brand) values(j,current_setting('test.u1')::uuid,current_setting('test.d1')::uuid,'Synthetic test Scania','Pretoria','Trucks / Trailers','R1 450 000','Test dealer','Test vehicle','dealer','vehicle','active','approved','live','available',1450000,'Scania');
 insert into public.dealership_leads(id,dealership_id,listing_id,customer_user_id) values(l,current_setting('test.d1')::uuid,j,current_setting('test.u4')::uuid);
 insert into public.dealership_trade_ins(id,dealership_id,lead_id,year,brand,model,mileage,condition) values(t,current_setting('test.d1')::uuid,l,2020,'Volvo','FH500',400000,'good');
 perform set_config('test.t',t::text,true);
end $fixture$;
set local session_replication_role=origin;
create function pg_temp.actor(i int) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub',current_setting('test.u'||i),true);perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.u'||i),'role','authenticated','is_anonymous',false,'session_id',current_setting('test.s'||i))::text,true);end $$;
set local role authenticated;
do $test$ declare r uuid;begin
 perform pg_temp.actor(1);
 r:=(public.loadlink_tradein_network_action('create',jsonb_build_object('tradein_id',current_setting('test.t'),'vin','YV2RT40A0LB123456','settlement','100000','condition','good','province','Gauteng'))->>'id')::uuid;
 perform set_config('test.r',r::text,true);
 begin perform public.loadlink_tradein_network_action('create',jsonb_build_object('tradein_id',current_setting('test.t'),'vin','YV2RT40A0LB123456','settlement','100000','condition','good','province','Gauteng'));raise exception 'Duplicate accepted';exception when unique_violation then null;end;
 perform pg_temp.actor(7);begin perform public.loadlink_tradein_network_list('dealer');raise exception 'Expired subscription allowed';exception when insufficient_privilege then null;end;
 perform pg_temp.actor(6);begin perform public.loadlink_tradein_staff_queue();raise exception 'Unrelated staff access';exception when insufficient_privilege then null;end;
 perform pg_temp.actor(4);
 if public.loadlink_tradein_evidence_access(r::text||'/ownership.pdf',null) then raise exception 'Null evidence mode accepted';end if;
 insert into storage.objects(bucket_id,name,owner_id) values('loadlink-tradein-evidence',r::text||'/ownership.pdf',current_setting('test.u4')),('loadlink-tradein-evidence',r::text||'/vehicle.jpg',current_setting('test.u4'));
 perform public.loadlink_tradein_network_action('consent',jsonb_build_object('request_id',r,'vin','YV2RT40A0LB123456','accept',true));
end $test$;
do $test$ declare r uuid:=current_setting('test.r')::uuid;oid uuid;comp uuid;result jsonb;begin
 perform pg_temp.actor(5);
 if not exists(select 1 from jsonb_array_elements(public.loadlink_tradein_staff_queue()) x where x->>'id'=r::text and x->>'verified_customer_name'='Synthetic test customer') then raise exception 'Staff customer check missing';end if;
 perform public.loadlink_tradein_staff_review(r,'open','Synthetic review only','YV2RT40A0LB123456');
 perform pg_temp.actor(2);
 if exists(select 1 from storage.objects where bucket_id='loadlink-tradein-evidence' and name=r::text||'/ownership.pdf') then raise exception 'Buyer proof visible';end if;
 if not exists(select 1 from storage.objects where bucket_id='loadlink-tradein-evidence' and name=r::text||'/vehicle.jpg') then raise exception 'Buyer photo unavailable';end if;
 begin insert into storage.objects(bucket_id,name,owner_id) values('loadlink-tradein-evidence',r::text||'/ownership.pdf',current_setting('test.u2'));raise exception 'Buyer uploaded evidence';exception when insufficient_privilege or unique_violation then if sqlstate='23505' then raise exception 'Unexpected unique violation; RLS failed first';end if;end;
 for i in 1..5 loop oid:=(public.loadlink_tradein_network_action('offer',jsonb_build_object('request_id',r,'amount',550000+i,'condition','both'))->>'offer_id')::uuid;end loop;
 if oid is distinct from (public.loadlink_tradein_network_action('offer',jsonb_build_object('request_id',r,'amount',550005,'condition','both'))->>'offer_id')::uuid then raise exception 'Retry after limit failed';end if;
 begin perform public.loadlink_tradein_network_action('offer',jsonb_build_object('request_id',r,'amount',550006,'condition','both'));raise exception 'Offer limit bypass';exception when raise_exception then if sqlerrm not like 'Offer limit reached%' then raise;end if;end;
 perform pg_temp.actor(3);
 comp:=(public.loadlink_tradein_network_action('offer',jsonb_build_object('request_id',r,'amount',540000,'condition','both'))->>'offer_id')::uuid;
 select x into result from jsonb_array_elements(public.loadlink_tradein_network_list('dealer')) x where x->>'id'=r::text;
 if jsonb_array_length(result->'offers')<>1 then raise exception 'Confidential offers exposed';end if;
 perform pg_temp.actor(1);perform public.loadlink_tradein_network_action('select',jsonb_build_object('request_id',r,'offer_id',oid));
 perform pg_temp.actor(4);perform public.loadlink_tradein_network_action('accept',jsonb_build_object('request_id',r,'offer_id',oid,'accept',true));
 perform public.loadlink_tradein_network_action('dispute',jsonb_build_object('request_id',r));
 begin perform public.loadlink_tradein_network_action('confirm_trade',jsonb_build_object('request_id',r,'accept',true));raise exception 'Disputed completion allowed';exception when insufficient_privilege then null;end;
 perform pg_temp.actor(5);perform public.loadlink_tradein_staff_review(r,'resume','Synthetic dispute resolved',null);
 perform pg_temp.actor(4);perform public.loadlink_tradein_network_action('confirm_trade',jsonb_build_object('request_id',r,'accept',true));perform public.loadlink_tradein_network_action('confirm_sale',jsonb_build_object('request_id',r,'accept',true));
 perform pg_temp.actor(2);perform public.loadlink_tradein_network_action('confirm_trade',jsonb_build_object('request_id',r,'accept',true));
 perform pg_temp.actor(1);
 if public.loadlink_tradein_network_action('confirm_sale',jsonb_build_object('request_id',r,'accept',true))->>'state'<>'completed' then raise exception 'Completion failed';end if;
 perform pg_temp.actor(6);
 if exists(select 1 from storage.objects where bucket_id='loadlink-tradein-evidence' and name like r::text||'/%') then raise exception 'Unrelated evidence exposed';end if;
 perform pg_temp.actor(4);perform set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('test.u4'),'role','authenticated','session_id',current_setting('test.s6'))::text,true);
 begin perform public.loadlink_tradein_network_list('customer');raise exception 'Mismatched session allowed';exception when invalid_authorization_specification then null;end;
end $test$;
reset role;
select json_build_object('duplicate_vin_blocked',true,'expired_dealer_blocked',true,'storage_rls_confidential',true,'unrelated_staff_blocked',true,'five_offer_limit_enforced',true,'idempotent_retry_at_limit',true,'competing_offer_confidential',true,'dispute_prevents_confirmation',true,'staff_resume',true,'mismatched_session_blocked',true,'completed_after_all_four_confirmations',(select state='completed' from private.tradein_network_requests where id=current_setting('test.r')::uuid),'audit_events',(select count(*) from private.tradein_network_events));
rollback;