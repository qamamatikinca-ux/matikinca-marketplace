-- Central ownership and interaction guards; preserve existing records and unrelated workflows.
create or replace function private.loadlink_logic_business_member(p_dealer uuid,p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
select p_dealer is not null and p_user is not null and
(exists(select 1 from public.dealership_profiles p where p.id=p_dealer and p.owner_user_id=p_user)
or exists(select 1 from public.dealership_staff s where s.dealership_id=p_dealer and s.user_id=p_user and s.is_active));
$$;
revoke all on function private.loadlink_logic_business_member(uuid,uuid) from public,anon,authenticated;

create or replace function private.loadlink_guard_marketplace_interaction()
returns trigger language plpgsql security definer set search_path='' as $$
declare l public.job_listings%rowtype; target uuid; actor uuid; dealer uuid; target_id uuid; source record; newj jsonb:=to_jsonb(new); oldj jsonb; is_staff boolean:=false;
begin
 if tg_op='UPDATE' then oldj:=to_jsonb(old); end if;
 if tg_table_name in ('user_reports','job_interests','listing_guest_threads') then
   select * into l from public.job_listings where id=(newj->>'listing_id')::uuid;
   if not found then raise exception 'Listing not found';end if;
   actor:=case tg_table_name when 'user_reports' then (newj->>'reporter_user_id')::uuid when 'job_interests' then (newj->>'applicant_user_id')::uuid else (newj->>'buyer_user_id')::uuid end;
   if actor is null then raise exception 'Sign in to continue';end if;
   if actor=l.user_id or private.loadlink_logic_business_member(l.dealership_id,actor) then raise exception 'You cannot interact with your own listing in this way';end if;
   if tg_table_name='user_reports' then
      if new.reported_user_id is distinct from l.user_id then raise exception 'Report target does not match the listing';end if;
      perform pg_advisory_xact_lock(hashtextextended(actor::text||':'||l.id::text,718));
      if exists(select 1 from public.user_reports r where r.reporter_user_id=actor and r.listing_id=l.id and r.status in ('open','reviewing')) then raise exception 'You have already reported this listing';end if;
   elsif tg_table_name='job_interests' then
      if tg_op='INSERT' then
        if l.listing_kind not in ('job','contract') or l.status<>'active' or l.lifecycle_status<>'live' or l.moderation_status<>'approved' or (l.expires_at is not null and l.expires_at<=now()) then raise exception 'This listing is no longer accepting applications';end if;
        if public.loadlink_account_is_restricted(actor) then raise exception 'Account access is restricted';end if;
        if not private.loadlink_full_identity_ready(actor) then raise exception 'Verify your identity before applying';end if;
        new.status:='submitted';
      else
        if new.listing_id is distinct from old.listing_id or new.applicant_user_id is distinct from old.applicant_user_id or new.id is distinct from old.id then raise exception 'Application ownership cannot be changed';end if;
        if new.status is distinct from old.status and new.status<>'withdrawn' then raise exception 'Applicants can only withdraw their own applications';end if;
        if old.status='withdrawn' and newj is distinct from oldj then raise exception 'This application is closed';end if;
      end if;
   elsif tg_table_name='listing_guest_threads' then
      if public.loadlink_account_is_restricted(actor) then raise exception 'Account access is restricted';end if;
      if l.status<>'active' or l.moderation_status<>'approved' or l.lifecycle_status<>'live' or (l.expires_at is not null and l.expires_at<=now()) then raise exception 'This listing is not available for new conversations';end if;
   end if;
 elsif tg_table_name in ('dealership_followers','dealership_reviews','dealership_leads') then
   dealer:=(newj->>'dealership_id')::uuid;
   actor:=case tg_table_name when 'dealership_followers' then (newj->>'user_id')::uuid when 'dealership_reviews' then (newj->>'reviewer_user_id')::uuid else (newj->>'customer_user_id')::uuid end;
   if actor is not null and private.loadlink_logic_business_member(dealer,actor) and (tg_op='INSERT' or newj->'dealership_id' is distinct from oldj->'dealership_id' or newj->'customer_user_id' is distinct from oldj->'customer_user_id' or newj->'rating' is distinct from oldj->'rating' or newj->'body' is distinct from oldj->'body' or newj->'review_text' is distinct from oldj->'review_text') then raise exception 'You cannot create customer activity for your own dealership';end if;
   if tg_table_name='dealership_leads' then
      if (tg_op='INSERT' or newj->'listing_id' is distinct from oldj->'listing_id' or newj->'dealership_id' is distinct from oldj->'dealership_id') and new.listing_id is not null and not exists(select 1 from public.job_listings j where j.id=new.listing_id and j.dealership_id=dealer) then raise exception 'Lead listing belongs to a different dealership';end if;
   elsif tg_table_name='dealership_reviews' then
      if tg_op='UPDATE' and (new.dealership_id is distinct from old.dealership_id or new.reviewer_user_id is distinct from old.reviewer_user_id or new.id is distinct from old.id) then raise exception 'Review ownership cannot be changed';end if;
      if tg_op='INSERT' or new.rating is distinct from old.rating or new.body is distinct from old.body or new.review_text is distinct from old.review_text then
        if not exists(select 1 from public.listing_guest_threads t join public.job_listings j on j.id=t.listing_id where j.dealership_id=dealer and t.buyer_user_id=actor and exists(select 1 from public.listing_guest_messages m where m.thread_id=t.id and m.sender_role='owner' and m.deleted_at is null) and exists(select 1 from public.listing_guest_messages m where m.thread_id=t.id and m.sender_role='buyer' and m.deleted_at is null)) and not exists(select 1 from public.dealership_sales_records s join public.dealership_leads dl on dl.id=s.lead_id where s.dealership_id=dealer and dl.customer_user_id=actor) then raise exception 'A genuine dealership interaction is required to leave a review';end if;
      end if;
      if tg_op='UPDATE' and auth.uid()=actor and old.status in ('removed','rejected','reported') and new.status='approved' then raise exception 'This review is under moderation';end if;
   end if;
 elsif tg_table_name='profile_reviews' then
   actor:=new.reviewer_user_id;target:=new.target_user_id;
   if actor=target and (tg_op='INSERT' or newj->'rating' is distinct from oldj->'rating' or newj->'body' is distinct from oldj->'body') then raise exception 'You cannot review yourself';end if;
   if tg_op='UPDATE' and (new.id is distinct from old.id or new.reviewer_user_id is distinct from old.reviewer_user_id or new.target_user_id is distinct from old.target_user_id) then raise exception 'Review ownership cannot be changed';end if;
   if tg_op='INSERT' or new.rating is distinct from old.rating or new.body is distinct from old.body or new.related_listing_id is distinct from old.related_listing_id then
     select j.id into target_id from public.job_listings j join public.job_closures c on c.listing_id=j.id and c.outcome='completed'
      where (new.related_listing_id is null or j.id=new.related_listing_id)
      and (exists(select 1 from public.job_offer_awards a where a.listing_id=j.id and a.status='confirmed' and ((a.poster_user_id=actor and a.transporter_user_id=target) or (a.poster_user_id=target and a.transporter_user_id=actor)))
       or exists(select 1 from public.job_driver_assignments a where a.listing_id=j.id and a.status='completed' and ((a.operator_user_id=actor and a.driver_user_id=target) or (a.operator_user_id=target and a.driver_user_id=actor)))) order by c.closed_at desc limit 1;
     if target_id is null then raise exception 'A confirmed completed job or contract is required to review this user';end if;
     new.related_listing_id:=target_id;
   end if;
   if tg_op='UPDATE' and auth.uid()=actor and old.status<>'published' and new.status='published' then raise exception 'This review is under moderation';end if;
 elsif tg_table_name='job_offer_awards' then
   if new.poster_user_id=new.transporter_user_id then raise exception 'You cannot accept an offer from yourself';end if;
   if not exists(select 1 from public.job_listings j where j.id=new.listing_id and j.user_id=new.poster_user_id and not private.loadlink_logic_business_member(j.dealership_id,new.transporter_user_id)) then raise exception 'Offer does not match listing ownership';end if;
 elsif tg_table_name='job_driver_assignments' then
   if exists(select 1 from public.driver_profiles p where p.id=new.driver_profile_id and p.user_id=new.operator_user_id) then raise exception 'You cannot assign yourself as a separate driver';end if;
 elsif tg_table_name='work_completion_records' then
   if new.created_by is null or new.counterparty_user_id is null or new.created_by=new.counterparty_user_id then raise exception 'Completion requires two distinct participants';end if;
 elsif tg_table_name='driver_message_threads' then
   if new.driver_user_id=new.enquirer_user_id then raise exception 'You cannot message yourself';end if;
 elsif tg_table_name='chat_conversations' then
   if new.listing_id is not null and new.buyer_user_id is not null and exists(select 1 from public.job_listings j where j.id=new.listing_id and (j.user_id=new.buyer_user_id or private.loadlink_logic_business_member(j.dealership_id,new.buyer_user_id))) then raise exception 'You cannot message your own listing';end if;
 elsif tg_table_name='driver_vacancy_applications' then
   if exists(select 1 from public.driver_vacancies v join public.dealership_profiles d on d.owner_user_id=v.user_id where v.id=new.vacancy_id and private.loadlink_logic_business_member(d.id,new.driver_user_id)) then raise exception 'You cannot apply to your own business vacancy';end if;
 elsif tg_table_name='loadlink_profile_follows' then
   if new.target_id=new.user_id::text or exists(select 1 from public.dealership_profiles p where p.id::text=new.target_id and private.loadlink_logic_business_member(p.id,new.user_id)) or exists(select 1 from public.driver_profiles p where p.id::text=new.target_id and p.user_id=new.user_id) then raise exception 'You cannot follow your own profile';end if;
 elsif tg_table_name='marketplace_cases' then
   if new.case_type<>'report' then return new;end if;
   actor:=new.reporter_user_id;
   if actor is null then raise exception 'Sign in to report';end if;
   if new.entity_type in ('listing','job','contract','vehicle') then
     select * into l from public.job_listings where id::text=new.entity_id;
     if not found then raise exception 'Listing not found';end if;
     if l.user_id=actor or private.loadlink_logic_business_member(l.dealership_id,actor) then raise exception 'You cannot report your own listing';end if;
   elsif new.entity_type in ('user','profile','account') then
     select id into target from auth.users where id::text=new.entity_id;
     if target is null then raise exception 'Account not found';end if;
     if target=actor then raise exception 'You cannot report yourself';end if;
   elsif new.entity_type='dealership' then
     select id into dealer from public.dealership_profiles where id::text=new.entity_id;
     if dealer is null then raise exception 'Dealership not found';end if;
     if private.loadlink_logic_business_member(dealer,actor) then raise exception 'You cannot report your own dealership';end if;
   elsif new.entity_type in ('driver','driver_profile') then
     select user_id into target from public.driver_profiles where id::text=new.entity_id;
     if target is null then raise exception 'Driver not found';end if;
     if target=actor then raise exception 'You cannot report yourself';end if;
   elsif new.entity_type in ('vacancy','driver_vacancy') then
     select user_id into target from public.driver_vacancies where id::text=new.entity_id;
     if target is null then raise exception 'Vacancy not found';end if;
     if target=actor then raise exception 'You cannot report your own vacancy';end if;
   end if;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_guard_marketplace_interaction() from public,anon,authenticated;

-- BEFORE guards use the already established canonical ownership fields.
do $$ declare t text; ev text; begin
 foreach t in array array['user_reports','job_interests','listing_guest_threads','dealership_followers','dealership_reviews','dealership_leads','profile_reviews','job_offer_awards','job_driver_assignments','work_completion_records','driver_message_threads','chat_conversations','driver_vacancy_applications','loadlink_profile_follows','marketplace_cases'] loop
  ev:=case when t in ('job_interests','profile_reviews','dealership_reviews','dealership_leads','loadlink_profile_follows','chat_conversations') then 'insert or update' else 'insert' end;
  execute format('drop trigger if exists loadlink_zz_logic_integrity on public.%I',t);
  execute format('create trigger loadlink_zz_logic_integrity before %s on public.%I for each row execute function private.loadlink_guard_marketplace_interaction()',ev,t);
 end loop;
end $$;

CREATE OR REPLACE FUNCTION public.loadlink_report_listing(p_listing_id uuid, p_category text DEFAULT 'other'::text, p_details text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_reporter uuid := auth.uid();
  v_reported uuid;
  v_category text := lower(trim(coalesce(p_category,'other')));
  v_details text := trim(coalesce(p_details,''));
  v_existing uuid;
  v_id uuid;
begin
  if v_reporter is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'SIGN_IN_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_reporter::text||':'||p_listing_id::text,718));
  if v_category not in ('suspected_scam','incorrect_information','no_longer_available','duplicate','misleading_price','inappropriate','other') then
    v_category := 'other';
  end if;
  if length(v_details) < 3 then raise exception 'Add a short reason for the report'; end if;
  if length(v_details) > 2000 then v_details := left(v_details,2000); end if;

  select user_id into v_reported
  from public.job_listings
  where id=p_listing_id
    and coalesce(status,'active') not in ('deleted','removed')
  limit 1;
  if not found then raise exception 'Listing not found'; end if;
  if v_reported is not null and v_reported=v_reporter then raise exception 'You cannot report your own listing'; end if;

  select id into v_existing
  from public.user_reports
  where reporter_user_id=v_reporter
    and listing_id=p_listing_id
    and status in ('open','reviewing')
  order by created_at desc
  limit 1;

  if v_existing is not null then
    return jsonb_build_object('ok',true,'duplicate',true,'report_id',v_existing);
  end if;

  perform public.loadlink_enforce_rate_limit('report:listing', 12, 3600);
  insert into public.user_reports(reported_user_id,reporter_user_id,listing_id,category,details,status)
  values(v_reported,v_reporter,p_listing_id,v_category,v_details,'open')
  returning id into v_id;

  if to_regclass('public.admin_audit_trail') is not null then
    insert into public.admin_audit_trail(actor_user_id,action,entity_type,entity_id,after_data)
    values(v_reporter,'listing.reported','listing',p_listing_id::text,jsonb_build_object('report_id',v_id,'category',v_category));
  end if;

  return jsonb_build_object('ok',true,'duplicate',false,'report_id',v_id);
end;
$function$
;
CREATE OR REPLACE FUNCTION public.send_listing_guest_application(p_thread_id uuid, p_access_key text, p_payload jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_role text;
  v_listing record;
  v_message_id uuid;
  v_payload jsonb;
  v_token text;
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if public.loadlink_account_is_restricted(auth.uid()) then raise exception 'ACCOUNT_ACCESS_RESTRICTED'; end if;
  v_role := public.guest_chat_role(p_thread_id,p_access_key);
  if not private.loadlink_full_identity_ready(auth.uid()) then raise exception 'Verify your identity before applying';end if;
  if v_role is distinct from 'buyer' then
    raise exception 'Only a signed-in applicant can apply to this listing';
  end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or length(p_payload::text)>7500 then
    raise exception 'Invalid application preview';
  end if;

  select j.id, j.title, j.city, j.rate, j.listing_kind, j.status, j.moderation_status, j.user_id, j.expires_at
  into v_listing
  from public.listing_guest_threads t
  join public.job_listings j on j.id=t.listing_id
  where t.id=p_thread_id;

  if not found or coalesce(v_listing.listing_kind,'') not in ('job','contract') then
    raise exception 'Applications are only available for jobs or contracts';
  end if;
  if v_listing.user_id=auth.uid() then raise exception 'You cannot apply to your own listing'; end if;
  if v_listing.expires_at is not null and v_listing.expires_at<=now() then raise exception 'This listing is no longer accepting applications'; end if;
  if coalesce(v_listing.status,'') <> 'active' or coalesce(v_listing.moderation_status,'') <> 'approved' then
    raise exception 'This listing is no longer accepting applications';
  end if;
  if coalesce(p_payload->>'kind','') <> v_listing.listing_kind
     or coalesce(p_payload->>'listing_id','') <> v_listing.id::text then
    raise exception 'Application does not match the selected listing';
  end if;
  if length(trim(coalesce(p_payload->>'applicant_name',''))) not between 1 and 160 then
    raise exception 'Enter an applicant name';
  end if;

  v_token := coalesce(p_payload->>'client_token','');
  if v_token !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
    raise exception 'Invalid application request';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||v_listing.id::text||':application',719));
  -- An interrupted request can be retried without creating duplicate applications.
  select m.id into v_message_id
  from public.listing_guest_messages m
  where m.thread_id=p_thread_id and m.sender_role='buyer'
    and m.message_kind='application' and m.structured_payload->>'client_token'=v_token
  limit 1;
  if v_message_id is not null then return v_message_id; end if;
  if exists(select 1 from public.listing_guest_messages m join public.listing_guest_threads t on t.id=m.thread_id where t.listing_id=v_listing.id and t.buyer_user_id=auth.uid() and m.sender_role='buyer' and m.message_kind='application' and m.deleted_at is null) then raise exception 'You have already applied for this listing. Continue in Messages.'; end if;
  if exists(select 1 from public.job_listings j where j.id=v_listing.id and (j.lifecycle_status<>'live' or private.loadlink_logic_business_member(j.dealership_id,auth.uid()))) then raise exception 'You cannot apply to this listing'; end if;

  if not public.guest_chat_is_pro(p_access_key)
     and public.guest_chat_daily_message_count(p_access_key) >= 50 then
    raise exception 'Daily message limit reached';
  end if;

  v_payload := jsonb_build_object(
    'kind', v_listing.listing_kind,
    'listing_id', v_listing.id::text,
    'listing_title', left(coalesce(v_listing.title,''),220),
    'city', left(coalesce(v_listing.city,''),160),
    'advertised_rate', left(coalesce(v_listing.rate,''),160),
    'vehicle', left(trim(coalesce(p_payload->>'vehicle','')),160),
    'applicant_name', left(trim(p_payload->>'applicant_name'),160),
    'company', left(trim(coalesce(p_payload->>'company','')),160),
    'email', left(trim(coalesce(p_payload->>'email','')),180),
    'phone', left(trim(coalesce(p_payload->>'phone','')),80),
    'area', left(trim(coalesce(p_payload->>'area','')),160),
    'offer', left(trim(coalesce(p_payload->>'offer','')),100),
    'note', left(trim(coalesce(p_payload->>'note','')),600),
    'details', left(trim(coalesce(p_payload->>'details','')),3400),
    'client_token', v_token
  );
  insert into public.listing_guest_messages(thread_id,sender_role,body,message_kind,structured_payload)
  values (p_thread_id,'buyer',
    case when v_listing.listing_kind='job' then 'LoadLink job application' else 'LoadLink contract application' end,
    'application',v_payload)
  on conflict do nothing
  returning id into v_message_id;

  if v_message_id is null then
    select m.id into v_message_id
    from public.listing_guest_messages m
    where m.thread_id=p_thread_id and m.sender_role='buyer'
      and m.message_kind='application' and m.structured_payload->>'client_token'=v_token
    limit 1;
  end if;
  if v_message_id is null then raise exception 'Application send failed; please retry'; end if;

  update public.listing_guest_threads
  set updated_at=now(), buyer_typing_until=null
  where id=p_thread_id;
  return v_message_id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_create_moderation_case(p_entity_type text, p_entity_id text, p_reason text, p_case_type text DEFAULT 'report'::text, p_evidence jsonb DEFAULT '[]'::jsonb)
 RETURNS TABLE(id uuid, case_number text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_case public.marketplace_cases%rowtype;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Authentication required'; end if;
  if p_case_type='report' then
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||coalesce(p_entity_type,'')||':'||coalesce(p_entity_id,''),720));
    select * into v_case from public.marketplace_cases c where c.reporter_user_id=auth.uid() and c.case_type='report' and c.entity_type=p_entity_type and c.entity_id=p_entity_id and c.status not in ('resolved','dismissed','closed','rejected') order by c.created_at desc limit 1;
    if found then return query select v_case.id,v_case.case_number;return;end if;
    perform public.loadlink_enforce_rate_limit('report:case',12,3600);
  end if;
  if length(trim(coalesce(p_reason,''))) < 8 then raise exception 'Please provide a useful reason'; end if;
  insert into public.marketplace_cases(case_type, entity_type, entity_id, reporter_user_id, reason, evidence)
  values (p_case_type, p_entity_type, p_entity_id, auth.uid(), left(trim(p_reason), 2000), coalesce(p_evidence,'[]'::jsonb))
  returning * into v_case;
  perform public.loadlink_emit_event('case.created', p_entity_type, p_entity_id, jsonb_build_object('case_id',v_case.id));
  return query select v_case.id, v_case.case_number;
end $function$
;

-- Reconcile legacy staff-approved active work records only, without changing their moderation decisions.
update public.job_listings set lifecycle_status='live',updated_at=now()
where listing_kind in ('job','contract') and status='active' and moderation_status='approved' and lifecycle_status='draft';

-- Future administrative review cannot leave an approved work opportunity marked as a draft.
create or replace function private.loadlink_sync_work_publication()
returns trigger language plpgsql set search_path='' as $$
begin
 if new.listing_kind in ('job','contract') and new.moderation_status is distinct from old.moderation_status then
  if new.moderation_status='approved' and new.status='active' and new.lifecycle_status='draft' then new.lifecycle_status:='live';
  elsif new.moderation_status in ('rejected','changes_required','pending') and new.lifecycle_status='live' then new.lifecycle_status:='draft';end if;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_sync_work_publication() from public,anon,authenticated;
drop trigger if exists loadlink_zzz_sync_work_publication on public.job_listings;
create trigger loadlink_zzz_sync_work_publication before update of moderation_status on public.job_listings for each row execute function private.loadlink_sync_work_publication();

create or replace function public.get_public_job_listings()
returns setof public.job_listings language sql stable security definer set search_path='public','pg_temp' as $$
 select j.* from public.job_listings j
 where j.moderation_status='approved' and j.status='active' and j.lifecycle_status='live'
 and (j.expires_at is null or j.expires_at>now())
 and coalesce(j.stock_status,'available') not in ('removed','sold','unavailable')
 and not public.loadlink_marketplace_is_restricted(j.user_id)
 and (j.dealership_id is null or exists(select 1 from public.dealership_profiles d where d.id=j.dealership_id and d.verification_status='approved' and d.platform_status='active' and public.loadlink_user_has_dealer_subscription(d.owner_user_id)))
 order by j.created_at desc nulls last;
$$;
