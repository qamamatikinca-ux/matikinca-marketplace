-- Apply alongside the CV storage migration and the private receipt routes.
-- Notifications are informational; they never grant marketplace approval.
begin;
create or replace function public.loadlink_notify_verification_submitted()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.status in ('pending','under_review') then
  insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
  values(new.user_id,'verification_submitted','Documents received','Your documents have been sent to Control Centre. Our target response time is 10–30 minutes. We will notify you if more information is needed.','/verification-status','verification_request',new.id,jsonb_build_object('status',new.status));
 end if;
 return new;
end; $$;
create or replace function public.loadlink_notify_identity_decision()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.status is not distinct from old.status then return new; end if;
 if new.status='pending' then
   insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
   values(new.user_id,'verification_submitted','Documents received','Your documents have been sent to Control Centre. Our target response time is 10–30 minutes. We will notify you if more information is needed.','/verification-status','verification_request',new.id,jsonb_build_object('status',new.status));
 elsif new.status<>'under_review' then
   insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
   values(new.user_id,'verification_'||new.status,case new.status when 'verified' then 'Verification approved' when 'rejected' then 'Verification needs attention' when 'more_information_required' then 'More verification information required' else 'Verification updated' end,
   case new.status when 'verified' then 'Your LoadLink identity verification has been approved.' when 'rejected' then coalesce(new.rejection_reason,new.reviewer_notes,'Your verification could not be approved.') when 'more_information_required' then coalesce(new.reviewer_notes,'Please update your verification documents.') else 'Your verification status has changed.' end,
   '/verification-status','verification_request',new.id,jsonb_build_object('status',new.status));
 end if;
 return new;
end; $$;
create or replace function public.loadlink_notify_listing_submitted()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.user_id is not null then
  insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
  values(new.user_id,'listing_submitted','Post received','Your post has been sent to Control Centre. Our target response time is 10–30 minutes. We will notify you if more information is needed.','/submissions/'||new.id::text,'job_listing',new.id,jsonb_build_object('status',new.moderation_status,'listing_kind',new.listing_kind));
 end if;
 return new;
end; $$;
create or replace function public.loadlink_notify_listing_decision()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if new.user_id is null or new.moderation_status is not distinct from old.moderation_status then return new; end if;
 insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
 values(new.user_id,case when new.moderation_status='pending' then 'listing_submitted' else 'listing_'||new.moderation_status end,
 case new.moderation_status when 'approved' then 'Your post was approved' when 'rejected' then 'Your post needs attention' else 'Post received' end,
 case new.moderation_status when 'approved' then 'Your post has been approved. View your submission for the current listing status.' when 'rejected' then coalesce(new.moderation_notes,'Review the listing requirements and update your post.') else 'Your post has been sent to Control Centre. Our target response time is 10–30 minutes.' end,
 '/submissions/'||new.id::text,'job_listing',new.id,jsonb_build_object('status',new.moderation_status,'reason',new.moderation_notes));
 return new;
end; $$;
-- A client-side gate is not sufficient to prevent an unapproved profile applying.
create or replace function private.loadlink_require_approved_driver_application()
returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
 if new.driver_user_id is distinct from auth.uid() or not exists (
  select 1 from public.driver_profiles p where p.id=new.driver_profile_id and p.user_id=auth.uid() and p.status='approved'
 ) then raise exception 'Complete driver profile verification before applying' using errcode='42501'; end if;
 return new;
end; $$;
revoke execute on function private.loadlink_require_approved_driver_application() from public,anon,authenticated;
create trigger loadlink_require_approved_driver_application before insert on public.driver_vacancy_applications
for each row execute function private.loadlink_require_approved_driver_application();
commit;
