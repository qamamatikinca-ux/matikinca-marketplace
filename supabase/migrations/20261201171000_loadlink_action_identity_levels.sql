-- Basic details are syntactically validated, not independently verified. No public badge is awarded.
create table if not exists private.loadlink_basic_identity_details (
 user_id uuid primary key references auth.users(id) on delete cascade,
 fingerprint bytea not null, full_name text not null, document_type text not null,
 submitted_at timestamptz not null default now()
);
alter table private.loadlink_basic_identity_details enable row level security;
revoke all on private.loadlink_basic_identity_details from public,anon,authenticated;
create or replace function private.loadlink_full_identity_ready(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.verification_requests where user_id=p_user and status='verified')
$$;
revoke all on function private.loadlink_full_identity_ready(uuid) from public,anon,authenticated;
create or replace function private.loadlink_basic_identity_ready(p_user uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select private.loadlink_full_identity_ready(p_user) or exists(select 1 from private.loadlink_basic_identity_details b where b.user_id=p_user)
$$;
revoke all on function private.loadlink_basic_identity_ready(uuid) from public,anon,authenticated;
create or replace function public.loadlink_my_identity_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then return jsonb_build_object('basic',false,'full',false,'status','not_started'); end if;
 return jsonb_build_object('basic',private.loadlink_basic_identity_ready(uid),'full',private.loadlink_full_identity_ready(uid),'status',coalesce((select status from public.verification_requests where user_id=uid),'not_started'));
end $$;
revoke all on function public.loadlink_my_identity_access() from public,anon;
grant execute on function public.loadlink_my_identity_access() to authenticated;
create or replace function public.loadlink_submit_basic_identity(p_name text,p_type text,p_number text,p_issuer text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); fp bytea; current_fp bytea;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue' using errcode='28000'; end if;
 if public.loadlink_account_is_restricted(uid) or public.loadlink_marketplace_is_restricted(uid) then raise exception 'Account access is restricted' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=uid and (email_confirmed_at is not null or phone_confirmed_at is not null)) then raise exception 'Confirm your account email first' using errcode='28000'; end if;
 if private.loadlink_full_identity_ready(uid) then return public.loadlink_my_identity_access(); end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 160 then raise exception 'Enter your full legal name' using errcode='22023'; end if;
 perform public.loadlink_enforce_rate_limit('basic-identity:submit',5,3600);
 fp:=private.loadlink_document_fingerprint(p_type,p_number,p_issuer);
 perform pg_advisory_xact_lock(hashtext(uid::text||':basic-identity'));
 select fingerprint into current_fp from private.loadlink_basic_identity_details where user_id=uid;
 if current_fp is not null and current_fp<>fp then raise exception 'Contact support to correct your identity details' using errcode='55000'; end if;
 insert into private.loadlink_basic_identity_details(user_id,fingerprint,full_name,document_type)
 values(uid,fp,trim(p_name),p_type) on conflict(user_id) do update set full_name=excluded.full_name;
 return public.loadlink_my_identity_access();
end $$;
revoke all on function public.loadlink_submit_basic_identity(text,text,text,text) from public,anon;
grant execute on function public.loadlink_submit_basic_identity(text,text,text,text) to authenticated;
-- Server-authorised posting and structured application gates, independent of subscription.
create or replace function private.loadlink_require_action_identity() returns trigger
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); kind text;
begin
 if tg_table_name='listing_guest_messages' then
   if new.message_kind is distinct from 'application' then return new; end if;
 end if;
 if uid is null and session_user in ('postgres','supabase_admin') then return new; end if;
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue' using errcode='28000'; end if;
 if tg_table_name='job_listings' then kind:=lower(coalesce(new.listing_kind,'job'));
 elsif tg_table_name='driver_vacancies' then kind:=lower(coalesce(new.listing_term,'job'));
 else
  if new.message_kind is distinct from 'application' then return new; end if;
  select j.listing_kind into kind from public.listing_guest_threads t join public.job_listings j on j.id=t.listing_id where t.id=new.thread_id;
 end if;
 if kind='job' then
  if not private.loadlink_basic_identity_ready(uid) then raise exception 'BASIC_IDENTITY_REQUIRED' using errcode='42501'; end if;
 elsif kind in ('contract','vehicle') then
  if not private.loadlink_full_identity_ready(uid) then raise exception 'FULL_IDENTITY_REQUIRED' using errcode='42501'; end if;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_require_action_identity() from public,anon,authenticated;
drop trigger if exists loadlink_z_identity_action_gate on public.job_listings;
create trigger loadlink_z_identity_action_gate before insert on public.job_listings for each row execute function private.loadlink_require_action_identity();
drop trigger if exists loadlink_z_identity_application_gate on public.listing_guest_messages;
create trigger loadlink_z_identity_application_gate before insert on public.listing_guest_messages for each row execute function private.loadlink_require_action_identity();
drop trigger if exists loadlink_z_driver_vacancy_identity_gate on public.driver_vacancies;
create trigger loadlink_z_driver_vacancy_identity_gate before insert on public.driver_vacancies for each row execute function private.loadlink_require_action_identity();
-- Vehicle evidence refers to the approved account, instead of collecting ID and facial evidence again.
alter table public.vehicle_verifications add column if not exists account_verification_id uuid references public.verification_requests(id) on delete set null;
alter table public.vehicle_verifications alter column id_document_path drop not null;
alter table public.vehicle_verifications alter column licence_document_path drop not null;
alter table public.vehicle_prelisting_reviews add column if not exists account_verification_id uuid references public.verification_requests(id) on delete set null;
alter table public.vehicle_prelisting_reviews alter column id_document_path drop not null;
CREATE OR REPLACE FUNCTION public.loadlink_guard_vehicle_verification_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then return new; end if;
  if auth.uid() is null then
    if session_user in ('postgres','supabase_admin') then return new; end if;
    raise exception 'Authentication required';
  end if;
  if public.loadlink_account_is_restricted(auth.uid()) then raise exception 'ACCOUNT_ACCESS_RESTRICTED'; end if;

  if split_part(coalesce(new.registration_document_path,''),'/',1)<>auth.uid()::text or split_part(coalesce(new.ownership_document_path,''),'/',1)<>auth.uid()::text or not exists(select 1 from storage.objects where bucket_id='vehicle-verification' and name=new.registration_document_path) or not exists(select 1 from storage.objects where bucket_id='vehicle-verification' and name=new.ownership_document_path) then raise exception 'Upload your own registration and ownership documents'; end if;
  select id into new.account_verification_id from public.verification_requests where user_id=auth.uid() and status='verified';
  if new.account_verification_id is not null then
    new.id_document_path:=null;new.face_portrait_path:=null;new.face_video_path:=null;new.face_consent_at:=null;new.face_review_mode:='manual';
  end if;
  if tg_op='INSERT' then
    if new.user_id is distinct from auth.uid() then new.user_id:=auth.uid(); end if;
    if not exists(select 1 from public.job_listings j where j.id=new.listing_id and j.user_id=auth.uid()) then
      raise exception 'Vehicle listing not found';
    end if;
    new.status:='pending';
    new.reviewer_notes:=null;
    new.updated_at:=now();
    return new;
  end if;

  if old.user_id is distinct from auth.uid() then raise exception 'Only the listing owner can update this verification'; end if;
  if new.user_id is distinct from old.user_id or new.listing_id is distinct from old.listing_id then
    raise exception 'Vehicle verification ownership cannot be changed';
  end if;

  new.status:='pending';
  new.reviewer_notes:=null;
  new.updated_at:=now();

  perform set_config('loadlink.resubmission','on',true);
  update public.job_listings
  set moderation_status='pending',moderation_notes=null,moderated_at=null,moderated_by=null,
      approved_at=null,rejection_reason=null,lifecycle_status='draft',status='active',updated_at=now()
  where id=old.listing_id and user_id=auth.uid();
  perform set_config('loadlink.resubmission','off',true);
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_guard_vehicle_prelisting_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF auth.uid() IS NULL OR new.user_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Authenticated seller required'; END IF;
 IF public.loadlink_account_is_restricted(auth.uid()) THEN RAISE EXCEPTION 'Account restricted'; END IF;
 IF length(new.payload::text)>18000 THEN RAISE EXCEPTION 'Vehicle details too large'; END IF;
 IF cardinality(new.photo_urls)<2 OR cardinality(new.photo_urls)>30 THEN RAISE EXCEPTION 'At least two vehicle photos are required'; END IF;
 IF EXISTS(SELECT 1 FROM public.vehicle_prelisting_reviews r WHERE r.user_id=new.user_id AND r.request_token=new.request_token) THEN RETURN new; END IF;
 IF (SELECT count(*) FROM public.vehicle_prelisting_reviews r WHERE r.user_id=new.user_id AND r.created_at>now()-interval '1 day')>=3
 THEN RAISE EXCEPTION 'Please contact LoadLink support before sending more than three vehicle review requests in a day'; END IF;
 IF NOT private.loadlink_full_identity_ready(auth.uid()) THEN RAISE EXCEPTION 'FULL_IDENTITY_REQUIRED' USING ERRCODE='42501'; END IF;
 IF split_part(coalesce(new.registration_document_path,''),'/',1)<>auth.uid()::text OR split_part(coalesce(new.ownership_document_path,''),'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='vehicle-verification' AND name=new.registration_document_path) OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='vehicle-verification' AND name=new.ownership_document_path) THEN RAISE EXCEPTION 'Upload your own registration and ownership documents'; END IF;
 SELECT id INTO new.account_verification_id FROM public.verification_requests WHERE user_id=auth.uid() AND status='verified';
 IF new.account_verification_id IS NOT NULL THEN new.id_document_path:=NULL;new.face_consent_at:=NULL;new.face_portrait_path:=NULL;new.face_video_path:=NULL;new.face_mode:='manual'; END IF;
 IF new.account_verification_id IS NULL AND new.seller_type='private' AND (new.face_consent_at IS NULL OR new.face_mode='camera' AND (new.face_portrait_path IS NULL OR new.face_video_path IS NULL))
 THEN RAISE EXCEPTION 'Owner identity review evidence is incomplete'; END IF;
 RETURN new;
END; $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_require_private_seller_face_evidence()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v public.vehicle_verifications%rowtype;
BEGIN
 IF new.listing_kind='vehicle' AND new.dealership_id IS NULL
  AND new.moderation_status='approved'
  AND old.moderation_status IS DISTINCT FROM 'approved' THEN
  SELECT * INTO v FROM public.vehicle_verifications WHERE listing_id=new.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle verification documents must be submitted before approval'; END IF;
  IF v.account_verification_id IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM public.verification_requests a WHERE a.id=v.account_verification_id AND a.user_id=new.user_id AND a.status='verified') THEN RAISE EXCEPTION 'Account identity must be approved'; END IF;
   IF v.registration_document_path IS NULL OR v.ownership_document_path IS NULL THEN RAISE EXCEPTION 'Vehicle registration and ownership evidence required'; END IF;
   RETURN new;
  END IF;
  IF coalesce(v.dealership_application,false) THEN RETURN new; END IF;
  IF v.face_consent_at IS NULL THEN
   RAISE EXCEPTION 'Private seller consent and identity review are required';
  END IF;
  IF v.id_document_path IS NULL OR v.registration_document_path IS NULL OR v.ownership_document_path IS NULL THEN
   RAISE EXCEPTION 'Private seller documents are incomplete';
  END IF;
  IF v.face_review_mode='camera' AND (v.face_portrait_path IS NULL OR v.face_video_path IS NULL) THEN
   RAISE EXCEPTION 'Private seller camera evidence is incomplete';
  END IF;
  IF v.face_review_mode NOT IN ('camera','manual') THEN RAISE EXCEPTION 'Invalid private seller identity review method'; END IF;
 END IF;
 RETURN new;
END; $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_admin_listing_queue(p_status text DEFAULT 'pending'::text, p_kind text DEFAULT 'all'::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS SETOF jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if not public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then
    raise exception 'Admin permission required';
  end if;
  if coalesce(p_status,'pending') not in ('all','pending','approved','rejected') then
    raise exception 'Invalid moderation status';
  end if;
  if coalesce(p_kind,'all') not in ('all','job','contract','vehicle') then
    raise exception 'Invalid listing type';
  end if;

  return query
  select jsonb_build_object(
    'id', j.id,
    'title', j.title,
    'city', j.city,
    'listing_kind', j.listing_kind,
    'vehicle_group', j.vehicle_group,
    'rate', j.rate,
    'posted_by', j.posted_by,
    'user_id', j.user_id,
    'owner_name', coalesce(nullif(trim(p.full_name),''), nullif(trim(p.company_name),''), j.posted_by),
    'owner_email', p.email,
    'package_type', j.package_type,
    'photos', coalesce(j.photos,'{}'::text[]),
    'description', j.description,
    'moderation_status', j.moderation_status,
    'moderation_notes', j.moderation_notes,
    'rejection_reason', j.rejection_reason,
    'status', j.status,
    'lifecycle_status', j.lifecycle_status,
    'stock_status', j.stock_status,
    'dealership_id', j.dealership_id,
    'dealership_name', dp.name,
    'dealership_verification_status', dp.verification_status,
    'dealership_platform_status', dp.platform_status,
    'created_at', j.created_at,
    'expires_at', j.expires_at,
    'verification_id', vv.id,'account_verification_id',vv.account_verification_id,
    'vehicle_verification_status', vv.status,
    'id_document_path', vv.id_document_path,
    'licence_document_path', vv.licence_document_path,
    'registration_document_path', vv.registration_document_path,
    'ownership_document_path', vv.ownership_document_path,
    'company_registration_document_path', vv.company_registration_document_path,
    'tax_document_path', vv.tax_document_path,
    'business_address_document_path', vv.business_address_document_path,
    'representative_authority_document_path', vv.representative_authority_document_path, 'face_portrait_path', vv.face_portrait_path, 'face_video_path', vv.face_video_path, 'face_review_mode', vv.face_review_mode, 'face_consent_at', vv.face_consent_at
  )
  from public.job_listings j
  left join public.profiles p on p.id=j.user_id
  left join public.vehicle_verifications vv on vv.listing_id=j.id
  left join public.dealership_profiles dp on dp.id=j.dealership_id
  where (coalesce(p_status,'pending')='all' or j.moderation_status=coalesce(p_status,'pending'))
    and (coalesce(p_kind,'all')='all' or j.listing_kind=coalesce(p_kind,'all') or (coalesce(p_kind,'all')='vehicle' and j.listing_kind='asset'))
  order by case when j.moderation_status='pending' then 0 else 1 end, j.created_at asc
  limit greatest(1,least(coalesce(p_limit,100),200))
  offset greatest(0,coalesce(p_offset,0));
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_admin_vehicle_prelisting_queue(p_limit integer DEFAULT 40)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 SELECT jsonb_build_object('id',r.id,'title',r.title,'user_id',r.user_id,
   'owner_email',(SELECT p.email FROM public.profiles p WHERE p.id=r.user_id),
   'status',r.status,'created_at',r.created_at,'details',r.payload,'photos',r.photo_urls,
   'account_verification_id',r.account_verification_id,'id_path',r.id_document_path,'registration_path',r.registration_document_path,
   'ownership_path',r.ownership_document_path,'face_mode',r.face_mode,
   'portrait_path',r.face_portrait_path,'video_path',r.face_video_path,
   'face_consent_at',r.face_consent_at,'notes',r.reviewer_notes)
 FROM public.vehicle_prelisting_reviews r
 WHERE public.loadlink_is_staff(array['moderator','operations','verification','admin','owner'])
 ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT greatest(1,least(p_limit,100));
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_review_manual_identity(p_request_id uuid, p_document_number text, p_issuer text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v public.verification_requests%rowtype; fp bytea; existing bytea;
begin
 if auth.uid() is null or not public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then raise exception 'Authorised reviewer required' using errcode='42501'; end if;
 select * into v from public.verification_requests where id=p_request_id for update;
 if not found or v.status not in ('pending','under_review') then raise exception 'Request is not awaiting review'; end if;
 if v.user_id=auth.uid() then raise exception 'A reviewer cannot approve their own identity' using errcode='42501'; end if;
 fp:=private.loadlink_document_fingerprint(v.id_type,p_document_number,p_issuer);
 if right(upper(trim(p_document_number)),4)<>v.id_number_last4 then raise exception 'Document number does not match submitted details'; end if;
 select fingerprint into existing from private.loadlink_identity_claims where user_id=v.user_id;
 if existing is not null and existing<>fp then raise exception 'Document number does not match submitted details'; end if;
 begin
  insert into private.loadlink_identity_claims(user_id,request_id,fingerprint,confirmed_at) values(v.user_id,v.id,fp,now())
  on conflict(user_id) do update set confirmed_at=now() where private.loadlink_identity_claims.fingerprint=excluded.fingerprint and private.loadlink_identity_claims.request_id=excluded.request_id;
  if not found then raise exception 'Identity recovery requires authorised review'; end if;
 exception when unique_violation then raise exception 'Identity is associated with an existing verified account. Refer to account recovery.'; end;
 return public.review_verification(p_request_id,'verified',null);
end $function$
;
