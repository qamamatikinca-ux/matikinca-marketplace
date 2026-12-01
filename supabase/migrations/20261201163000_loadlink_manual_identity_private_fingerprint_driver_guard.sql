-- Manual identity review, no SMS prerequisite, no plaintext ID database column.
create table if not exists private.loadlink_identity_fingerprint_key (
 singleton boolean primary key default true check(singleton), secret bytea not null
);
alter table private.loadlink_identity_fingerprint_key enable row level security;
revoke all on private.loadlink_identity_fingerprint_key from public,anon,authenticated;
insert into private.loadlink_identity_fingerprint_key(singleton,secret) values(true,extensions.gen_random_bytes(32)) on conflict do nothing;
create table if not exists private.loadlink_identity_claims (
 user_id uuid primary key references auth.users(id) on delete cascade,
 request_id uuid not null unique references public.verification_requests(id) on delete cascade,
 fingerprint bytea not null, confirmed_at timestamptz
);
alter table private.loadlink_identity_claims enable row level security;
revoke all on private.loadlink_identity_claims from public,anon,authenticated;
create unique index if not exists loadlink_one_confirmed_identity on private.loadlink_identity_claims(fingerprint) where confirmed_at is not null;
create or replace function private.loadlink_document_fingerprint(p_type text,p_number text,p_issuer text) returns bytea
language plpgsql security definer set search_path='' as $$
declare n text:=upper(trim(coalesce(p_number,''))); issuer text:=upper(trim(coalesce(p_issuer,''))); total int:=0; digit int; i int; k bytea; yy int; mm int; dd int;
begin
 if p_type='south_african_id' then
  if n !~ '^[0-9]{13}$' then raise exception 'Enter a valid 13-digit South African ID.' using errcode='22023'; end if;
  yy:=substring(n,1,2)::int; mm:=substring(n,3,2)::int; dd:=substring(n,5,2)::int;
  begin perform make_date(case when yy<=extract(year from current_date)::int%100 then 2000+yy else 1900+yy end,mm,dd);
  exception when others then raise exception 'Enter a valid South African ID.' using errcode='22023'; end;
  for i in 1..13 loop
   digit:=substring(n,i,1)::int;
   if i%2=0 then digit:=digit*2; if digit>9 then digit:=digit-9; end if; end if;
   total:=total+digit;
  end loop;
  if total%10<>0 or substring(n,11,1) not in ('0','1') then raise exception 'Enter a valid South African ID.' using errcode='22023'; end if;
  issuer:='ZA';
 elsif p_type='passport' then
  if issuer !~ '^[A-Z]{2}$' or n !~ '^[A-Z0-9]{4,20}$' then raise exception 'Enter the passport number and issuing country code.' using errcode='22023'; end if;
 else raise exception 'Select a valid document type.' using errcode='22023';
 end if;
 select secret into k from private.loadlink_identity_fingerprint_key where singleton;
 if k is null then raise exception 'Identity verification temporarily unavailable'; end if;
 return extensions.hmac(convert_to(p_type||':'||issuer||':'||n,'UTF8'),k,'sha256');
end $$;
revoke all on function private.loadlink_document_fingerprint(text,text,text) from public,anon,authenticated;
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
revoke all on function public.loadlink_submit_manual_identity(text,text,text,text,text,text) from public,anon;
grant execute on function public.loadlink_submit_manual_identity(text,text,text,text,text,text) to authenticated;
create or replace function private.loadlink_identity_approval_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.status='verified' and (tg_op='INSERT' or old.status is distinct from 'verified') then
  if not exists(select 1 from private.loadlink_identity_claims c where c.request_id=new.id and c.user_id=new.user_id and c.confirmed_at is not null) then
   raise exception 'Use the protected document confirmation review to approve this identity.';
  end if;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_identity_approval_guard() from public,anon,authenticated;
drop trigger if exists loadlink_identity_approval_guard on public.verification_requests;
create trigger loadlink_identity_approval_guard before insert or update of status on public.verification_requests for each row execute function private.loadlink_identity_approval_guard();
create or replace function public.loadlink_review_manual_identity(p_request_id uuid,p_document_number text,p_issuer text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare v public.verification_requests%rowtype; fp bytea; existing bytea;
begin
 if auth.uid() is null or not public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then raise exception 'Authorised reviewer required' using errcode='42501'; end if;
 select * into v from public.verification_requests where id=p_request_id for update;
 if not found or v.status not in ('pending','under_review') then raise exception 'Request is not awaiting review'; end if;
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
end $$;
revoke all on function public.loadlink_review_manual_identity(uuid,text,text) from public,anon;
grant execute on function public.loadlink_review_manual_identity(uuid,text,text) to authenticated;
revoke delete on public.verification_requests from anon,authenticated;
CREATE OR REPLACE FUNCTION public.loadlink_save_and_submit_my_driver_profile(p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user uuid := auth.uid();
  v_profile public.driver_profiles;
  v_has_identity boolean := false;
  v_has_licence boolean := false;
  v_has_prdp boolean := false;
  v_missing text[] := '{}';
begin
  if v_user is null then raise exception 'Sign in required'; end if;

  v_profile := public.loadlink_upsert_my_driver_profile(coalesce(p_payload, '{}'::jsonb));

  select * into v_profile
  from public.driver_profiles
  where user_id = v_user
  for update;

  if not found then
    raise exception 'DRIVER_PROFILE_INCOMPLETE: profile information was not saved';
  end if;

  select exists(select 1 from public.driver_documents where profile_id=v_profile.id and document_type='identity') into v_has_identity;
  select exists(select 1 from public.driver_documents where profile_id=v_profile.id and document_type='drivers_licence') into v_has_licence;
  select exists(select 1 from public.driver_documents where profile_id=v_profile.id and document_type='prdp') into v_has_prdp;

  if trim(coalesce(v_profile.full_name, '')) = '' then v_missing := array_append(v_missing, 'full name'); end if;
  if trim(coalesce(v_profile.city, '')) = '' then v_missing := array_append(v_missing, 'city or town'); end if;
  if trim(coalesce(v_profile.province, '')) = '' then v_missing := array_append(v_missing, 'province'); end if;
  if trim(coalesce(v_profile.phone, '')) = '' then v_missing := array_append(v_missing, 'contact number'); end if;
  if trim(coalesce(v_profile.email, '')) = '' then v_missing := array_append(v_missing, 'email'); end if;
  if trim(coalesce(v_profile.licence_code, '')) = '' then v_missing := array_append(v_missing, 'licence code'); end if;
  if cardinality(coalesce(v_profile.vehicle_types, '{}'::text[])) = 0 then v_missing := array_append(v_missing, 'vehicle experience'); end if;
  if not v_has_identity then v_missing := array_append(v_missing, 'ID or passport'); end if;
  if not v_has_licence then v_missing := array_append(v_missing, 'driver''s licence'); end if;
  if v_profile.prdp_required and not v_has_prdp then v_missing := array_append(v_missing, 'PrDP'); end if;

  if v_profile.citizenship_status is null then v_missing := array_append(v_missing, 'citizenship status'); end if;
  if v_profile.citizenship_status='foreign_national' then
    if nullif(trim(v_profile.nationality),'') is null then v_missing := array_append(v_missing, 'nationality'); end if;
    if v_profile.passport_expiry is not null and v_profile.passport_expiry < (now() at time zone 'Africa/Johannesburg')::date then v_missing := array_append(v_missing, 'valid passport expiry'); end if;
    if v_profile.work_authorisation_type is null then v_missing := array_append(v_missing, 'work authorisation type'); end if;
    if v_profile.work_authorisation_type is distinct from 'permanent_residence' and (v_profile.work_authorisation_expiry is null or v_profile.work_authorisation_expiry < (now() at time zone 'Africa/Johannesburg')::date) then v_missing := array_append(v_missing, 'valid work authorisation expiry'); end if;
    if not exists(select 1 from public.driver_documents where profile_id=v_profile.id and document_type='work_authorisation' and validation_status='validated') then v_missing := array_append(v_missing, 'work authorisation document'); end if;
  end if;
  if not exists(select 1 from public.driver_documents where profile_id=v_profile.id and document_type='portrait' and mime_type in ('image/jpeg','image/png') and validation_status='validated') then v_missing := array_append(v_missing, 'clear profile photo'); end if;
  if cardinality(v_missing) > 0 then
    raise exception 'DRIVER_PROFILE_INCOMPLETE: %', array_to_string(v_missing, ', ');
  end if;

  if not exists(select 1 from auth.users u where u.id=v_user and u.email_confirmed_at is not null and lower(trim(u.email))=lower(trim(v_profile.email))) then
    raise exception 'DRIVER_PROFILE_INCOMPLETE: confirmed account email';
  end if;
  if not exists (
    select 1 from public.identity_live_checks c
    join public.driver_documents i on i.profile_id=v_profile.id and i.document_type='identity' and i.validation_status='validated'
    join public.driver_documents d on d.profile_id=v_profile.id and d.document_type='portrait' and d.validation_status='validated'
    where c.user_id=v_user and c.purpose='driver' and c.status in ('pending_review','manual_match')
      and c.client_observations->>'source'='driver_identity_service_v2'
      and c.client_observations#>>'{binding,profile_id}'=v_profile.id::text
      and c.client_observations#>>'{binding,identity_sha256}'=i.sha256
      and c.client_observations#>>'{binding,portrait_sha256}'=d.sha256
      and c.client_observations#>>'{binding,identity_path}'=i.storage_path
      and c.client_observations#>>'{binding,portrait_path}'=d.storage_path
  ) then raise exception 'DRIVER_PROFILE_INCOMPLETE: current private identity check'; end if;
  update public.driver_profiles
  set status='pending', submitted_at=now(), approved_at=null,
      reviewed_at=null, reviewed_by=null, review_reason=null,
      missing_document_type=null, updated_at=now()
  where id=v_profile.id and user_id=v_user;

  if not found then raise exception 'Driver profile state could not be updated'; end if;

  return jsonb_build_object('ok', true, 'status', 'pending', 'profileId', v_profile.id, 'submittedAt', now());
end;
$function$
;
drop policy if exists loadlink_sensitive_storage_authenticated on storage.objects;
create policy loadlink_sensitive_storage_authenticated on storage.objects as restrictive for all to public
using (bucket_id not in ('verification-documents','vehicle-verification','loadlink-driver-documents','identity-live-evidence','dealership-documents') or (auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)))
with check (bucket_id not in ('verification-documents','vehicle-verification','loadlink-driver-documents','identity-live-evidence','dealership-documents') or (auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)));
