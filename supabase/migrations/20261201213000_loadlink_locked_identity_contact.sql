-- Keep reusable identity contacts private. The number is declared, not SMS verified.
create table if not exists private.loadlink_identity_contacts (
 user_id uuid primary key references auth.users(id) on delete cascade,
 phone text not null check(phone ~ '^0[0-9]{9}$'), created_at timestamptz not null default now()
);
alter table private.loadlink_identity_contacts enable row level security;
revoke all on private.loadlink_identity_contacts from public,anon,authenticated;
create or replace function public.loadlink_save_identity_contact(p_phone text) returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); n text:=regexp_replace(trim(coalesce(p_phone,'')),'[^0-9+]','','g'); existing text;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000'; end if;
 if not exists(select 1 from auth.users where id=uid and (email_confirmed_at is not null or phone_confirmed_at is not null)) then raise exception 'Confirm your account first' using errcode='28000'; end if;
 if not exists(select 1 from public.verification_requests where user_id=uid and status in ('pending','under_review','verified')) then raise exception 'Submit your identity verification first' using errcode='42501'; end if;
 if n ~ '^\+27[0-9]{9}$' then n:='0'||substring(n,4); end if;
 if n !~ '^0[0-9]{9}$' then raise exception 'Enter a valid South African contact number' using errcode='22023'; end if;
 insert into private.loadlink_identity_contacts(user_id,phone) values(uid,n) on conflict(user_id) do nothing;
 select phone into existing from private.loadlink_identity_contacts where user_id=uid;
 if existing<>n then raise exception 'Contact support to correct your contact number.' using errcode='55000'; end if;
 return existing;
end $$;
revoke all on function public.loadlink_save_identity_contact(text) from public,anon;
grant execute on function public.loadlink_save_identity_contact(text) to authenticated;
CREATE OR REPLACE FUNCTION public.loadlink_my_identity_access()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then return jsonb_build_object('basic',false,'full',false,'status','not_started'); end if;
 return jsonb_build_object('basic',private.loadlink_basic_identity_ready(uid),'full',private.loadlink_full_identity_ready(uid),'status',coalesce((select status from public.verification_requests where user_id=uid),'not_started'),'legal_name',coalesce((select full_name from public.verification_requests where user_id=uid and status='verified'),(select full_name from private.loadlink_basic_identity_details where user_id=uid)),'contact_number',coalesce((select phone from private.loadlink_identity_contacts where user_id=uid),(select nullif(phone,'') from public.verification_requests where user_id=uid and status='verified'),(select nullif(phone,'') from public.profiles where id=uid),''),'contact_locked',exists(select 1 from private.loadlink_identity_contacts where user_id=uid));
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_submit_basic_identity(p_name text, p_type text, p_number text, p_issuer text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
 values(uid,fp,trim(p_name),p_type) on conflict(user_id) do nothing;
 return public.loadlink_my_identity_access();
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_submit_manual_identity(p_full_name text, p_id_type text, p_document_number text, p_issuer text, p_id_path text, p_selfie_path text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_phone text;
  v_fingerprint bytea;
  p_last4 text;
  p_company_path text := null;
  v_existing public.verification_requests%rowtype;
  v_saved public.verification_requests%rowtype;
  v_path text;
begin
  if v_uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Sign in before submitting verification.' using errcode='28000';
  end if;
  if exists(select 1 from public.user_moderation_profiles where user_id=v_uid and status in ('suspended','blocked')) then
    raise exception 'Account access is restricted.' using errcode='42501';
  end if;
  if not exists(select 1 from auth.users where id=v_uid and (email_confirmed_at is not null or phone_confirmed_at is not null)) then
    raise exception 'Confirm your account email before submitting.' using errcode='28000';
  end if;
  select coalesce(phone,'') into v_phone from auth.users where id=v_uid and phone_confirmed_at is not null;
  v_phone:=coalesce(v_phone,'');
  v_fingerprint:=private.loadlink_document_fingerprint(p_id_type,p_document_number,p_issuer);
  if exists(select 1 from private.loadlink_basic_identity_details b where b.user_id=v_uid and (b.fingerprint<>v_fingerprint or lower(trim(b.full_name))<>lower(trim(p_full_name)))) then raise exception 'Contact support to correct your identity details.' using errcode='55000'; end if;
  p_last4:=right(upper(trim(p_document_number)),4);
  if p_full_name is null or length(trim(p_full_name)) not between 2 and 160
    or p_id_type is null or p_id_type not in ('south_african_id','passport')
    or p_last4 is null or length(p_last4)<>4
    or p_id_path is null or p_selfie_path is null or p_id_path=p_selfie_path then
    raise exception 'Check your name, identity details and documents.' using errcode='22023';
  end if;
  foreach v_path in array array[p_id_path,p_selfie_path,p_company_path] loop
    if v_path is not null then
      if length(v_path)>512 or split_part(v_path,'/',1)<>v_uid::text
        or not exists(select 1 from storage.objects where bucket_id='verification-documents' and name=v_path) then
        raise exception 'Upload documents to your own verification account.' using errcode='42501';
      end if;
    end if;
  end loop;
  perform pg_advisory_xact_lock(hashtextextended('verification-submit:'||v_uid::text,0));
  select * into v_existing from public.verification_requests where user_id=v_uid for update;
  if found then
    if v_existing.status not in ('rejected','more_information_required','phone_verified') then
      raise exception 'This application is already being reviewed or verified. Check verification status.' using errcode='55000';
    end if;

  end if;
  if (select count(*) from private.verification_submission_history where user_id=v_uid and recorded_at>now()-interval '1 hour')>=5 then
    raise exception 'Too many verification submissions. Please try again later.' using errcode='54000';
  end if;
  if v_existing.id is not null then
    insert into private.verification_submission_history(request_id,revision,user_id,snapshot)
      values(v_existing.id,v_existing.evidence_revision,v_uid,to_jsonb(v_existing))
      on conflict(request_id,revision) do update set snapshot=excluded.snapshot;
  end if;
  insert into public.verification_requests(user_id,full_name,phone,id_type,id_number_last4,id_document_path,selfie_path,company_document_path,status)
    values(v_uid,trim(p_full_name),v_phone,p_id_type,p_last4,p_id_path,p_selfie_path,p_company_path,'pending')
    on conflict(user_id) do update set
      full_name=excluded.full_name,phone=excluded.phone,id_type=excluded.id_type,id_number_last4=excluded.id_number_last4,
      id_document_path=excluded.id_document_path,selfie_path=excluded.selfie_path,company_document_path=excluded.company_document_path,
      status='pending',reviewed_at=null,reviewed_by=null,reviewer_notes=null,rejection_reason=null,
      submitted_at=now(),updated_at=now(),evidence_revision=public.verification_requests.evidence_revision+1
    returning * into v_saved;
  insert into private.verification_submission_history(request_id,revision,user_id,snapshot)
    values(v_saved.id,v_saved.evidence_revision,v_uid,to_jsonb(v_saved));
  insert into private.loadlink_identity_claims(user_id,request_id,fingerprint,confirmed_at)
  values(v_uid,v_saved.id,v_fingerprint,null)
  on conflict(user_id) do update set request_id=excluded.request_id,fingerprint=excluded.fingerprint,confirmed_at=null
  where private.loadlink_identity_claims.confirmed_at is null;
  if not found then raise exception 'Identity recovery requires authorised review.' using errcode='55000'; end if;
  return v_saved.id;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_create_dealer_workspace(p_name text, p_location text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_uid uuid:=auth.uid(); v_id uuid; v_slug text;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  if not public.loadlink_user_has_dealer_subscription(v_uid) then raise exception 'An active Dealer package is required before creating a Dealer workspace'; end if;
  if not exists(select 1 from private.loadlink_seller_classification where user_id=v_uid and kind='dealership') then raise exception 'Choose vehicle dealership before opening a showroom.'; end if;
  if not private.loadlink_full_identity_ready(v_uid) then raise exception 'Verify your personal identity before opening a dealership.'; end if;
  select id into v_id from public.dealership_profiles where owner_user_id=v_uid limit 1;
  if v_id is not null then return jsonb_build_object('dealership_id',v_id,'created',false); end if;
  if char_length(btrim(coalesce(p_name,'')))<2 then raise exception 'Enter a dealership name'; end if;
  v_slug:=lower(regexp_replace(btrim(p_name),'[^a-zA-Z0-9]+','-','g'))||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,6);
  insert into public.dealership_profiles(owner_user_id,name,slug,physical_location,verification_status,is_public,showroom_status,platform_status)
  values(v_uid,btrim(p_name),v_slug,nullif(btrim(p_location),''),'not_started',false,'draft','active') returning id into v_id;
  insert into public.dealership_staff(dealership_id,user_id,role,is_active,invited_by) values(v_id,v_uid,'owner',true,v_uid) on conflict do nothing;
  perform public.loadlink_log_dealer_activity(v_id,'created the Dealer workspace','dealership',v_id::text,p_name,null,null,null);
  return jsonb_build_object('dealership_id',v_id,'created',true);
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_guard_dealership_profile()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_has_dealer_plan boolean := false;
begin
  if public.loadlink_is_staff(array['moderator','operations','admin','owner']) then return new; end if;
  if auth.uid() is null then raise exception 'Authentication required'; end if;

  select exists(
    select 1 from public.user_subscriptions s
    where s.user_id=auth.uid()
      and s.plan_code='dealer'
      and s.status='active'
      and coalesce(s.ends_at,s.renews_at,now()+interval '1 day') > now()
  ) into v_has_dealer_plan;
  if not v_has_dealer_plan then
    raise exception 'An active Dealer subscription is required';
  end if;

  if tg_op='INSERT' then
    if not exists(select 1 from private.loadlink_seller_classification where user_id=auth.uid() and kind='dealership') then raise exception 'Choose vehicle dealership before creating a showroom.'; end if;
    if not private.loadlink_full_identity_ready(auth.uid()) then raise exception 'Verify your personal identity before opening a dealership.'; end if;
    new.owner_user_id:=auth.uid();
    new.verification_status:='pending';
    new.is_public:=false;
    new.is_featured:=false;
    new.trust_score:=0;
    new.approved_at:=null;
    new.rejection_reason:=null;
    new.verification_reason:=null;
    new.profile_status:=coalesce(nullif(new.profile_status,''),'pending');
    return new;
  end if;

  if old.owner_user_id is distinct from auth.uid() or new.owner_user_id is distinct from old.owner_user_id then
    raise exception 'A dealership profile must remain linked to its owner account';
  end if;
  if new.verification_status is distinct from old.verification_status
     or new.approved_at is distinct from old.approved_at
     or new.rejection_reason is distinct from old.rejection_reason
     or new.verification_reason is distinct from old.verification_reason
     or new.is_public is distinct from old.is_public
     or new.is_featured is distinct from old.is_featured
     or new.trust_score is distinct from old.trust_score
     or new.average_response_minutes is distinct from old.average_response_minutes then
    raise exception 'Approval and trust fields can only be changed by authorized LoadLink staff';
  end if;
  return new;
end $function$
;
-- Atomic submission and contact capture. No full identity number is retained.
create or replace function public.loadlink_submit_identity_with_contact(p_full_name text,p_id_type text,p_document_number text,p_issuer text,p_id_path text,p_selfie_path text,p_phone text) returns uuid
language plpgsql security definer set search_path='' as $$
declare request_id uuid;
begin
 request_id:=public.loadlink_submit_manual_identity(p_full_name,p_id_type,p_document_number,p_issuer,p_id_path,p_selfie_path);
 perform public.loadlink_save_identity_contact(p_phone);
 return request_id;
end $$;
revoke all on function public.loadlink_submit_identity_with_contact(text,text,text,text,text,text,text) from public,anon;
grant execute on function public.loadlink_submit_identity_with_contact(text,text,text,text,text,text,text) to authenticated;
-- Use approved identity as the authoritative private seller name/contact.
create or replace function private.loadlink_lock_vehicle_seller_details() returns trigger language plpgsql security definer set search_path='' as $$
declare legal_name text; locked_phone text;
begin
 if auth.uid() is null or new.user_id is distinct from auth.uid() or new.listing_kind is distinct from 'vehicle' or new.dealership_id is not null then return new; end if;
 select full_name into legal_name from public.verification_requests where user_id=auth.uid() and status='verified';
 select phone into locked_phone from private.loadlink_identity_contacts where user_id=auth.uid();
 if legal_name is not null then new.posted_by:=legal_name; end if;
 if locked_phone is not null then new.contact_number:=locked_phone; if nullif(new.whatsapp_number,'') is not null then new.whatsapp_number:=locked_phone; end if; end if;
 return new;
end $$;
revoke all on function private.loadlink_lock_vehicle_seller_details() from public,anon,authenticated;
drop trigger if exists loadlink_z_lock_vehicle_seller_details on public.job_listings;
create trigger loadlink_z_lock_vehicle_seller_details before insert or update of posted_by,contact_number,whatsapp_number on public.job_listings for each row execute function private.loadlink_lock_vehicle_seller_details();
