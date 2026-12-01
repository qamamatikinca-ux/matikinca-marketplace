drop policy if exists loadlink_saved_nonanonymous on public.saved_marketplace_items;
create policy loadlink_saved_nonanonymous on public.saved_marketplace_items as restrictive for all to authenticated using (not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)) with check (not coalesce((auth.jwt()->>'is_anonymous')::boolean,false));
insert into public.saved_marketplace_items(user_id,entity_type,entity_id)
select distinct s.user_id,'listing',j.id::text from public.user_account_state s cross join lateral jsonb_array_elements(case when jsonb_typeof(s.liked_listings)='array' then s.liked_listings else '[]'::jsonb end) item join public.job_listings j on j.id::text=item->>'id' where j.user_id is distinct from s.user_id on conflict do nothing;
create or replace function public.loadlink_set_listing_liked(p_listing_id uuid,p_liked boolean) returns boolean language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to save listings' using errcode='28000'; end if;
 if p_liked then
  if not exists(select 1 from public.job_listings j where j.id=p_listing_id and j.user_id is distinct from uid and j.status='active' and j.moderation_status='approved' and (j.expires_at is null or j.expires_at>now())) then raise exception 'This listing cannot be saved'; end if;
  insert into public.saved_marketplace_items(user_id,entity_type,entity_id) values(uid,'listing',p_listing_id::text) on conflict do nothing;
 else delete from public.saved_marketplace_items where user_id=uid and entity_type='listing' and entity_id=p_listing_id::text; end if;
 return p_liked;
end $$;
revoke all on function public.loadlink_set_listing_liked(uuid,boolean) from public,anon;
grant execute on function public.loadlink_set_listing_liked(uuid,boolean) to authenticated;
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

  -- An interrupted request can be retried without creating duplicate applications.
  select m.id into v_message_id
  from public.listing_guest_messages m
  where m.thread_id=p_thread_id and m.sender_role='buyer'
    and m.message_kind='application' and m.structured_payload->>'client_token'=v_token
  limit 1;
  if v_message_id is not null then return v_message_id; end if;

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
create or replace function private.loadlink_no_self_application() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.message_kind='application' and exists(select 1 from public.listing_guest_threads t join public.job_listings j on j.id=t.listing_id where t.id=new.thread_id and (j.user_id=auth.uid() or j.user_id=t.buyer_user_id)) then raise exception 'You cannot apply to your own listing'; end if;
 return new;
end $$;
revoke all on function private.loadlink_no_self_application() from public,anon,authenticated;
drop trigger if exists loadlink_no_self_application on public.listing_guest_messages;
create trigger loadlink_no_self_application before insert on public.listing_guest_messages for each row execute function private.loadlink_no_self_application();
