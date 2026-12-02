-- Private submission readiness and genuine approval are separate.
create or replace function private.loadlink_posting_documents_ready(p_user uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.verification_requests r join private.loadlink_identity_claims c on c.user_id=r.user_id and c.request_id=r.id where r.user_id=p_user and r.status in ('pending','under_review','verified')) or private.loadlink_full_identity_ready(p_user)
$$;
revoke execute on function private.loadlink_posting_documents_ready(uuid) from public,anon,authenticated;

create or replace function private.loadlink_require_action_identity()
returns trigger language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); kind text;
begin
 if tg_table_name='listing_guest_messages' then
  if new.message_kind is distinct from 'application' then return new; end if;
 end if;
 if uid is null and session_user in ('postgres','supabase_admin') then return new; end if;
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue' using errcode='28000'; end if;
 if tg_table_name='listing_guest_messages' then
  if not private.loadlink_full_identity_ready(uid) then raise exception 'FULL_IDENTITY_REQUIRED' using errcode='42501'; end if;
  return new;
 end if;
 if tg_table_name='job_listings' then kind:=lower(coalesce(new.listing_kind,'job'));
 elsif tg_table_name='driver_vacancies' then kind:=lower(coalesce(new.listing_term,'job'));
 else raise exception 'Unsupported posting action'; end if;
 if kind='job' then
  if not private.loadlink_basic_identity_ready(uid) then raise exception 'BASIC_IDENTITY_REQUIRED' using errcode='42501'; end if;
 elsif kind in ('contract','vehicle') then
  if not private.loadlink_posting_documents_ready(uid) then raise exception 'Submit your identity documents before posting' using errcode='42501'; end if;
 else raise exception 'Unsupported listing kind'; end if;
 return new;
end $$;
-- Recheck full identity approval at the point a new listing becomes publicly visible.
create or replace function private.loadlink_guard_publication_identity()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.moderation_status='approved' and (tg_op='INSERT' or old.moderation_status is distinct from 'approved') then
  if not private.loadlink_full_identity_ready(new.user_id) then raise exception 'Approve the posting account identity before approving this listing' using errcode='42501'; end if;
  if public.loadlink_marketplace_is_restricted(new.user_id) then raise exception 'Posting account restricted' using errcode='42501'; end if;
 end if;
 return new;
end $$;
revoke execute on function private.loadlink_guard_publication_identity() from public,anon,authenticated;
create trigger loadlink_guard_publication_identity before insert or update of moderation_status on public.job_listings for each row execute function private.loadlink_guard_publication_identity();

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
  select id into new.account_verification_id from public.verification_requests where user_id=auth.uid() and status in ('pending','under_review','verified');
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
$function$;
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
 IF NOT private.loadlink_posting_documents_ready(auth.uid()) THEN RAISE EXCEPTION 'FULL_IDENTITY_REQUIRED' USING ERRCODE='42501'; END IF;
 IF split_part(coalesce(new.registration_document_path,''),'/',1)<>auth.uid()::text OR split_part(coalesce(new.ownership_document_path,''),'/',1)<>auth.uid()::text OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='vehicle-verification' AND name=new.registration_document_path) OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='vehicle-verification' AND name=new.ownership_document_path) THEN RAISE EXCEPTION 'Upload your own registration and ownership documents'; END IF;
 SELECT id INTO new.account_verification_id FROM public.verification_requests WHERE user_id=auth.uid() AND status in ('pending','under_review','verified');
 IF new.account_verification_id IS NOT NULL THEN new.id_document_path:=NULL;new.face_consent_at:=NULL;new.face_portrait_path:=NULL;new.face_video_path:=NULL;new.face_mode:='manual'; END IF;
 IF new.account_verification_id IS NULL AND new.seller_type='private' AND (new.face_consent_at IS NULL OR new.face_mode='camera' AND (new.face_portrait_path IS NULL OR new.face_video_path IS NULL))
 THEN RAISE EXCEPTION 'Owner identity review evidence is incomplete'; END IF;
 RETURN new;
END; $function$;
-- A linked account submission is checked by the existing BEFORE INSERT guard.
-- The owner can submit the vehicle for private review without repeating a selfie.
alter policy "vehicle_review_owner_submit" on public.vehicle_prelisting_reviews with check (
 user_id=auth.uid() and status='pending' and reviewer_notes is null
 and (seller_type='dealership' or account_verification_id is not null or
 (face_consent_at is not null and face_consent_at<=now() and (face_mode='manual' or (face_portrait_path is not null and face_video_path is not null))))
);
-- Ensure an approval cannot proceed with an incomplete or mismatched private vehicle request.
create or replace function private.loadlink_guard_vehicle_publication_evidence() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.listing_kind='vehicle' and new.moderation_status='approved' and (tg_op='INSERT' or old.moderation_status is distinct from 'approved') then
  if not exists(select 1 from public.vehicle_verifications v where v.listing_id=new.id and v.user_id=new.user_id and v.registration_document_path is not null and v.ownership_document_path is not null and exists(select 1 from public.verification_requests a where a.id=v.account_verification_id and a.user_id=new.user_id and a.status='verified')) then
   raise exception 'Approved seller identity, registration and ownership documents are required before publication';
  end if;
 end if;
 return new;
end $$;
revoke execute on function private.loadlink_guard_vehicle_publication_evidence() from public,anon,authenticated;
create trigger loadlink_guard_vehicle_publication_evidence before insert or update of moderation_status on public.job_listings for each row execute function private.loadlink_guard_vehicle_publication_evidence();
-- New driver opportunities have a moderation state independent of vacancy status.
alter table public.driver_vacancies add column moderation_status text not null default 'pending' check (moderation_status in ('pending','approved','rejected'));
alter table public.driver_vacancies add column moderation_notes text;
-- The only existing public vacancy policy remains subject to this restrictive boundary.
create policy "Driver vacancy public approval boundary" on public.driver_vacancies as restrictive for select to anon,authenticated using (
  (moderation_status='approved' and not public.loadlink_marketplace_is_restricted(user_id)) or user_id=auth.uid()
);
create or replace function private.loadlink_guard_driver_vacancy_moderation()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then new.moderation_status:='pending';new.moderation_notes:=null;return new; end if;
 if new.user_id is distinct from old.user_id then raise exception 'Vacancy owner cannot change'; end if;
 if public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then
  if new.moderation_status='approved' and old.moderation_status is distinct from 'approved' and (not private.loadlink_full_identity_ready(new.user_id) or public.loadlink_marketplace_is_restricted(new.user_id)) then raise exception 'Approve the posting account identity first';end if;
 else
  new.moderation_status:=old.moderation_status;new.moderation_notes:=old.moderation_notes;
  if (to_jsonb(new)-array['status','updated_at','moderation_status','moderation_notes']) is distinct from (to_jsonb(old)-array['status','updated_at','moderation_status','moderation_notes']) then new.moderation_status:='pending';new.moderation_notes:=null;end if;
 end if;
 return new;
end $$;
revoke execute on function private.loadlink_guard_driver_vacancy_moderation() from public,anon,authenticated;
create trigger loadlink_guard_driver_vacancy_moderation before insert or update on public.driver_vacancies for each row execute function private.loadlink_guard_driver_vacancy_moderation();
create or replace function public.loadlink_staff_driver_vacancy_queue() returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then raise exception 'Authorised staff required' using errcode='42501'; end if;
 return query select to_jsonb(v) from public.driver_vacancies v where v.moderation_status='pending' order by v.created_at limit 100;
end $$;
revoke execute on function public.loadlink_staff_driver_vacancy_queue() from public,anon;
grant execute on function public.loadlink_staff_driver_vacancy_queue() to authenticated;
create or replace function public.loadlink_staff_review_driver_vacancy(p_id uuid,p_decision text,p_reason text default null) returns boolean language plpgsql security definer set search_path='' as $$
declare v public.driver_vacancies%rowtype;
begin
 if auth.uid() is null or not public.loadlink_is_staff(array['moderator','operations','verification','admin','owner']) then raise exception 'Authorised staff required' using errcode='42501';end if;
 if p_decision not in ('approved','rejected') or (p_decision='rejected' and length(trim(coalesce(p_reason,'')))<5) then raise exception 'Valid decision and rejection reason required';end if;
 select * into v from public.driver_vacancies where id=p_id for update;
 if not found or v.moderation_status<>'pending' then raise exception 'Vacancy is not awaiting review';end if;
 if v.user_id=auth.uid() then raise exception 'Cannot approve your own vacancy';end if;
 update public.driver_vacancies set moderation_status=p_decision,moderation_notes=case when p_decision='rejected' then trim(p_reason) else null end where id=p_id;
 insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata) values(v.user_id,'driver_vacancy_'||p_decision,case when p_decision='approved' then 'Driver opportunity approved' else 'Driver opportunity needs attention' end,case when p_decision='approved' then 'Your driver opportunity has been approved.' else trim(p_reason) end,'/jobs/driver/'||v.id::text,'driver_vacancy',v.id,jsonb_build_object('status',p_decision));
 return true;
end $$;
revoke execute on function public.loadlink_staff_review_driver_vacancy(uuid,text,text) from public,anon;
grant execute on function public.loadlink_staff_review_driver_vacancy(uuid,text,text) to authenticated;
create or replace function private.loadlink_notify_driver_vacancy_received() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.moderation_status='pending' and (tg_op='INSERT' or old.moderation_status is distinct from 'pending') then
 insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata) values(new.user_id,'driver_submission_received','Driver opportunity received','Your post has been sent to Control Centre. Our target response time is 10–30 minutes.','/jobs/driver/'||new.id::text,'driver_vacancy',new.id,jsonb_build_object('status','pending'));
 end if;
 return new;
end $$;
revoke execute on function private.loadlink_notify_driver_vacancy_received() from public,anon,authenticated;
create trigger loadlink_notify_driver_vacancy_received after insert or update of moderation_status on public.driver_vacancies for each row execute function private.loadlink_notify_driver_vacancy_received();
-- Only actual public listings are exposed by the canonical-link lookup.
create or replace function public.loadlink_listing_public_state(p_listing_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare v public.job_listings%rowtype;
begin
 select * into v from public.job_listings where id=p_listing_id;
 if not found or v.moderation_status is distinct from 'approved' or public.loadlink_marketplace_is_restricted(v.user_id) or (v.expires_at is not null and v.expires_at<=now()) or coalesce(v.stock_status,'available')='removed' then return jsonb_build_object('state','unavailable');end if;
 return jsonb_build_object('state',case when v.status='active' then 'active' else 'closed' end,'title',v.title,'city',v.city,'vehicle_group',v.vehicle_group,'checked_at',now());
end $$;
