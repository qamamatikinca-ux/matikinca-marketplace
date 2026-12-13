-- Rollback-only scoped owner session compatibility test. No global staff policy change.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE OR REPLACE FUNCTION private.control_review_owner_session_ok() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.admin_users a JOIN auth.users u ON u.id=a.user_id JOIN auth.sessions s ON s.user_id=u.id AND s.id::text=auth.jwt()->>'session_id'
 WHERE a.user_id=auth.uid() AND a.role='owner' AND a.is_active AND coalesce(a.employment_status,'active')='active'
 AND lower(a.email)=lower(u.email) AND NOT a.must_change_password AND NOT coalesce(u.is_anonymous,false)
 AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean,false) AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
 AND s.created_at>now()-interval '8 hours' AND (s.not_after IS NULL OR s.not_after>now())
 );
$$;
REVOKE ALL ON FUNCTION private.control_review_owner_session_ok() FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.loadlink_staff_driver_vacancy_queue()
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is null or not (public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) OR private.control_review_owner_session_ok()) then raise exception 'Authorised staff required' using errcode='42501'; end if;
 return query select to_jsonb(v) from public.driver_vacancies v where v.moderation_status='pending' order by v.created_at limit 100;
end $function$
;

CREATE OR REPLACE FUNCTION public.loadlink_staff_review_driver_vacancy(p_id uuid, p_decision text, p_reason text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.driver_vacancies%rowtype;
begin
 if auth.uid() is null or not (public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) OR private.control_review_owner_session_ok()) then raise exception 'Authorised staff required' using errcode='42501';end if;
 if p_decision not in ('approved','rejected') or (p_decision='rejected' and length(trim(coalesce(p_reason,'')))<5) then raise exception 'Valid decision and rejection reason required';end if;
 select * into v from public.driver_vacancies where id=p_id for update;
 if not found or v.moderation_status<>'pending' then raise exception 'Vacancy is not awaiting review';end if;
 if v.user_id=auth.uid() then raise exception 'Cannot approve your own vacancy';end if;
 update public.driver_vacancies set moderation_status=p_decision,moderation_notes=case when p_decision='rejected' then trim(p_reason) else null end where id=p_id;
 insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata) values(v.user_id,'driver_vacancy_'||p_decision,case when p_decision='approved' then 'Driver opportunity approved' else 'Driver opportunity needs attention' end,case when p_decision='approved' then 'Your driver opportunity has been approved.' else trim(p_reason) end,'/jobs/driver/'||v.id::text,'driver_vacancy',v.id,jsonb_build_object('status',p_decision));
 return true;
end $function$
;

CREATE OR REPLACE FUNCTION public.loadlink_tradein_evidence_access(p_name text, p_write boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.tradein_network_requests%rowtype; dealer uuid; part text;
begin
 if not private.tradein_session_ok() or p_write is null or p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(ownership\.pdf|vehicle\.jpg)$' then return false;end if;
 select * into r from private.tradein_network_requests where id=split_part(p_name,'/',1)::uuid;
 if not found then return false;end if;
 part:=split_part(p_name,'/',2);
 if p_write then return r.customer_id=auth.uid() and r.state='consent_required' and r.expires_at>now();end if;
 if r.customer_id=auth.uid() or (public.loadlink_is_staff(array['moderator','operations','admin','owner']) OR private.control_review_owner_session_ok()) then return true;end if;
 if part<>'vehicle.jpg' then return false;end if;
 dealer:=(public.loadlink_get_my_dealer_context()->>'dealership_id')::uuid;
 return private.tradein_dealer_authorised(dealer) and (dealer=r.origin_id or (r.state='open' and r.expires_at>now() and r.consent_at is not null and private.tradein_dealer_active(r.origin_id) and not private.tradein_dealer_conflict(r.origin_id,dealer,r.customer_id)) or (r.state in ('selected','completed','disputed') and (r.customer_selected_at is not null or (r.expires_at>now() and exists(select 1 from private.tradein_network_offers x where x.id=r.selected_offer and x.expires_at>now()))) and exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.buyer_id=dealer)));
end $function$
;

CREATE OR REPLACE FUNCTION public.loadlink_tradein_staff_queue()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not private.tradein_session_ok() or not (public.loadlink_is_staff(array['moderator','operations','admin','owner']) OR private.control_review_owner_session_ok()) then raise exception 'Staff permission required' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'state',r.state,'make',r.make,'model',r.model,'year',r.vehicle_year,'mileage',r.mileage,'province',r.province,'vin_suffix',r.vin_suffix,'origin',d.name,'verified_customer_name',(select v.full_name from public.verification_requests v where v.user_id=r.customer_id and v.status='verified' limit 1),'consent_at',r.consent_at,'ownership_uploaded',exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/ownership.pdf'),'photo_uploaded',exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/vehicle.jpg'),'created_at',r.created_at,'offer_count',(select count(*) from private.tradein_network_offers o where o.request_id=r.id),'events',(select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'actor_id',e.actor_id,'recorded_at',e.recorded_at) order by e.recorded_at desc),'[]'::jsonb) from private.tradein_network_events e where e.request_id=r.id)) order by r.created_at desc),'[]'::jsonb) from (select * from private.tradein_network_requests order by created_at desc limit 100) r join public.dealership_profiles d on d.id=r.origin_id);
end $function$
;

CREATE OR REPLACE FUNCTION public.loadlink_tradein_staff_review(p_id uuid, p_decision text, p_reason text, p_document_vin text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r private.tradein_network_requests%rowtype; ownerid uuid;
begin
 if not private.tradein_session_ok() or not (public.loadlink_is_staff(array['moderator','operations','admin','owner']) OR private.control_review_owner_session_ok()) then raise exception 'Staff permission required' using errcode='42501';end if;
 if p_decision is null or p_decision not in ('open','rejected','disputed','resume','close_unresolved') or length(btrim(coalesce(p_reason,''))) not between 10 and 1000 then raise exception 'Record a review reason';end if;
 select * into r from private.tradein_network_requests where id=p_id for update;
 if not found or (p_decision in ('open','rejected') and r.state<>'review') or (p_decision='disputed' and r.state not in ('open','selected')) or (p_decision in ('resume','close_unresolved') and r.state<>'disputed') then raise exception 'Review unavailable';end if;
 if p_decision='open' and (p_document_vin is null or encode(extensions.digest(upper(btrim(p_document_vin)),'sha256'),'hex')<>r.vin_hash or not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=p_id::text||'/ownership.pdf') or not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=p_id::text||'/vehicle.jpg') or r.consent_at is null or r.expires_at<=now() or not private.tradein_dealer_active(r.origin_id) or not private.loadlink_full_identity_ready(r.customer_id)) then raise exception 'Consent, verification or eligibility no longer valid';end if;
 if p_decision='resume' then
  if r.consent_at is null or not private.tradein_dealer_active(r.origin_id) or not private.loadlink_full_identity_ready(r.customer_id) then raise exception 'Consent or eligibility no longer valid';end if;
  if r.selected_offer is null then
   if r.expires_at<=now() then raise exception 'Request expired; close it without completion';end if;
   update private.tradein_network_requests set state='open' where id=p_id;
  else
   if not exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.request_id=r.id and o.state='selected' and private.tradein_dealer_active(o.buyer_id) and not private.tradein_dealer_conflict(r.origin_id,o.buyer_id,r.customer_id) and (r.customer_selected_at is not null or (r.expires_at>now() and o.expires_at>now()))) then raise exception 'Selected offer or dealership unavailable';end if;
   update private.tradein_network_requests set state='selected' where id=p_id;
  end if;
 elsif p_decision='close_unresolved' then
  update private.tradein_network_requests set state='closed_unresolved' where id=p_id;
  update private.tradein_network_offers set state='declined' where request_id=p_id and state in ('active','selected');
 else
  update private.tradein_network_requests set state=p_decision where id=p_id;
 end if;
 update private.tradein_network_requests set review_at=now(),reviewed_by=auth.uid(),review_reason=left(btrim(p_reason),1000) where id=p_id;
 perform private.tradein_log(p_id,'staff_'||p_decision);
 if p_decision='open' then
  perform private.tradein_notice(z.owner_user_id,p_id,'Matching trade-in opportunity','A reviewed vehicle matches a make in your current inventory.') from (select d.owner_user_id from public.dealership_profiles d where d.id<>r.origin_id and private.tradein_dealer_active(d.id) and not private.tradein_dealer_conflict(r.origin_id,d.id,r.customer_id) and exists(select 1 from public.job_listings v where v.dealership_id=d.id and v.moderation_status='approved' and v.lifecycle_status='live' and v.stock_status='available' and lower(btrim(v.brand))=lower(btrim(r.make))) order by d.id limit 20) z;
 end if;
 select owner_user_id into ownerid from public.dealership_profiles where id=r.origin_id;
 perform private.tradein_notice(ownerid,p_id,'Trade-in review updated','Review the request in the Dealership Centre.');
 perform private.tradein_notice(r.customer_id,p_id,'Trade-in review updated','Review your request in LoadLink.',true);
 return true;
end $function$
;
DO $$ DECLARE actor uuid; sid uuid; BEGIN
 SELECT a.user_id,s.id INTO actor,sid FROM public.admin_users a JOIN auth.sessions s ON s.user_id=a.user_id WHERE a.role='owner' AND a.is_active AND s.created_at>now()-interval '8 hours' ORDER BY s.created_at DESC LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'No valid owner fixture'; END IF;
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id',sid,'role','authenticated','is_anonymous',false)::text,true);
 IF NOT private.control_review_owner_session_ok() THEN RAISE EXCEPTION 'Owner session denied'; END IF;
 PERFORM public.loadlink_staff_driver_vacancy_queue(); PERFORM public.loadlink_tradein_staff_queue();
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'session_id','00000000-0000-4000-8000-000000000001','role','authenticated')::text,true);
 IF private.control_review_owner_session_ok() THEN RAISE EXCEPTION 'Invalid session granted'; END IF;
 BEGIN PERFORM public.loadlink_staff_driver_vacancy_queue(); RAISE EXCEPTION 'Invalid owner session allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.loadlink_tradein_staff_queue(); RAISE EXCEPTION 'Invalid owner tradein allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims','{"role":"anon"}',true);
 IF private.control_review_owner_session_ok() THEN RAISE EXCEPTION 'Anonymous allowed'; END IF;
 BEGIN PERFORM public.loadlink_staff_driver_vacancy_queue(); RAISE EXCEPTION 'Anonymous vacancy allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.loadlink_tradein_staff_queue(); RAISE EXCEPTION 'Anonymous tradein allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END $$; SELECT 'owner queues allowed; forged session and anonymous denied' AS result;
ROLLBACK;
