-- Business-first dealership onboarding. No subscription or personal identity approval is required to submit a business application.
alter table public.dealership_verification add column if not exists business_details jsonb;
-- Only vetted RPCs may create verification applications, rather than client-supplied approval state.
revoke insert, update, delete on public.dealership_verification from anon,authenticated;
revoke insert, update, delete on public.dealership_profiles from anon,authenticated;

create or replace function public.loadlink_create_dealership_application(p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d uuid; k text; nm text:=btrim(coalesce(p_payload->>'name','')); legal text:=btrim(coalesce(p_payload->>'legal_name','')); reg text:=upper(btrim(coalesce(p_payload->>'registration_number',''))); addr text:=btrim(coalesce(p_payload->>'address','')); city text:=btrim(coalesce(p_payload->>'city','')); province text:=btrim(coalesce(p_payload->>'province','')); em text:=lower(btrim(coalesce(p_payload->>'email',''))); ph text:=btrim(coalesce(p_payload->>'phone','')); web text:=btrim(coalesce(p_payload->>'website','')); rep text:=btrim(coalesce(p_payload->>'representative','')); pos text:=btrim(coalesce(p_payload->>'position','')); slug text;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue'; end if;
 if not exists(select 1 from auth.users where id=uid and email_confirmed_at is not null) then raise exception 'Confirm your account email before applying'; end if;
 if exists(select 1 from public.user_moderation_profiles where user_id=uid and status in ('blocked','suspended')) then raise exception 'Your account is restricted'; end if;
 perform pg_advisory_xact_lock(hashtext(uid::text||':dealership-application'));
 select kind into k from private.loadlink_seller_classification where user_id=uid;
 if k is distinct from 'dealership' then raise exception 'Choose vehicle dealership first'; end if;
 select id into d from public.dealership_profiles where owner_user_id=uid;
 if d is not null then return jsonb_build_object('dealership_id',d,'created',false); end if;
 if char_length(nm) not between 2 and 120 or char_length(legal) not between 2 and 160 or reg !~ '^[0-9]{4}/[0-9]{6}/[0-9]{2}$' or char_length(addr) not between 5 and 180 or char_length(city) not between 2 and 80 or province not in ('Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','North West','Northern Cape','Western Cape') or char_length(em)>160 or em !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' or ph !~ '^[+0-9 ()-]{7,24}$' or char_length(regexp_replace(ph,'[^0-9]','','g')) not between 7 and 15 or char_length(web)>200 or (web<>'' and web !~ '^https?://[^[:space:]]+$') or char_length(rep) not between 2 and 160 or char_length(pos) not between 2 and 100 or coalesce(p_payload->>'authority','')<>'true' then raise exception 'Check all registered business details and representative authority'; end if;
 slug:=coalesce(nullif(trim(both '-' from lower(regexp_replace(nm,'[^a-zA-Z0-9]+','-','g'))),''),'dealer')||'-'||substr(replace(gen_random_uuid()::text,'-',''),1,8);
 insert into public.dealership_profiles(owner_user_id,name,slug,physical_location,city,province,contact_email,phone_number,website_url,verification_status,is_public,showroom_status,platform_status)
 values(uid,nm,slug,concat_ws(', ',addr,city,province),city,province,em,ph,nullif(web,''),'not_started',false,'draft','active') returning id into d;
 insert into public.dealership_staff(dealership_id,user_id,role,is_active,invited_by) values(d,uid,'owner',true,uid) on conflict do nothing;
 insert into public.dealership_verification(dealership_id,applicant_user_id,status,business_details) values(d,uid,'pending',jsonb_build_object('registered_name',legal,'registration_number',reg,'representative_name',rep,'representative_position',pos,'authority_confirmed',true));
 return jsonb_build_object('dealership_id',d,'created',true);
end $$;
revoke all on function public.loadlink_create_dealership_application(jsonb) from public,anon;
grant execute on function public.loadlink_create_dealership_application(jsonb) to authenticated;

CREATE OR REPLACE FUNCTION public.loadlink_get_my_dealer_context()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid:=auth.uid(); v_dealer public.dealership_profiles%rowtype; v_role text; v_owner uuid;
  v_sub jsonb; v_account text:='active'; v_verification text; v_showroom text; v_permissions jsonb; v_can_public boolean;
begin
  if v_uid is null then raise exception 'Authentication required'; end if;
  select * into v_dealer from public.dealership_profiles where owner_user_id=v_uid order by created_at asc nulls last limit 1;
  if found then
    v_role:='owner'; v_owner:=v_uid;
  else
    select p.* into v_dealer
    from public.dealership_staff s join public.dealership_profiles p on p.id=s.dealership_id
    where s.user_id=v_uid and s.is_active=true order by s.created_at asc limit 1;
    if not found then return null; end if;
    select s.role into v_role from public.dealership_staff s where s.dealership_id=v_dealer.id and s.user_id=v_uid and s.is_active=true order by s.created_at asc limit 1;
    v_owner:=v_dealer.owner_user_id;
  end if;
  v_sub:=public.loadlink_dealer_subscription_state(v_owner);
  if to_regclass('public.user_moderation_profiles') is not null then
    begin execute 'select coalesce(status,''active'') from public.user_moderation_profiles where user_id=$1' into v_account using v_uid; exception when others then v_account:='active'; end;
    v_account:=coalesce(v_account,'active');
  end if;
  v_verification:=case lower(coalesce(v_dealer.verification_status,'not_started'))
    when 'pending' then 'submitted' when 'verified' then 'approved' when 'approved' then 'approved'
    when 'under_review' then 'under_review' when 'changes_required' then 'changes_required'
    when 'rejected' then 'rejected' when 'documents_required' then 'documents_required' else 'not_started' end;
  v_showroom:=case lower(coalesce(v_dealer.showroom_status,'draft')) when 'live' then 'live' when 'ready' then 'ready' when 'hidden' then 'hidden' else 'draft' end;
  v_permissions:=public.loadlink_dealer_role_permissions(v_role);
  if v_verification<>'approved' or (v_sub->>'status') not in ('active','past_due','grace_period') then
    v_permissions:=coalesce((select jsonb_agg(value) from jsonb_array_elements_text(v_permissions) as value where value in ('verification.read','verification.write','billing.read','billing.write','support.write')),'[]'::jsonb);
  end if;
  v_can_public:=(v_sub->>'status') in ('active','past_due','grace_period') and v_account not in ('blocked','suspended') and v_verification='approved' and coalesce(v_dealer.platform_status,'active')='active';
  return jsonb_build_object(
    'user_id',v_uid,'dealership_id',v_dealer.id,'dealership_name',v_dealer.name,'slug',v_dealer.slug,'role',v_role,'permissions',v_permissions,
    'account_status',v_account,'subscription_status',v_sub->>'status','verification_status',v_verification,'showroom_status',v_showroom,
    'renewal_at',v_sub->>'renews_at','grace_ends_at',v_sub->>'grace_ends_at','photo_limit',30,'minimum_photos',10,'staff_seat_limit',5,
    'can_add_stock',v_can_public,
    'can_publish_stock',v_can_public and (v_permissions ? 'inventory.publish'),
    'can_manage_team',(v_permissions ? 'team.write'),'can_manage_billing',(v_permissions ? 'billing.write'),
    'can_publish_marketing',v_can_public and (v_permissions ? 'marketing.publish'),'can_receive_leads',v_can_public,'alerts','[]'::jsonb
  );
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_dealer_has_permission(p_dealership_id uuid, p_permission text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare role text;
begin
  if auth.uid() is null or p_dealership_id is null then return false; end if;
  if exists(select 1 from public.dealership_profiles where id=p_dealership_id and owner_user_id=auth.uid()) then role:='owner';
  else select s.role into role from public.dealership_staff s where s.dealership_id=p_dealership_id and s.user_id=auth.uid() and s.is_active=true limit 1; end if;
  if role is null then return false; end if;
  if p_permission not in ('verification.read','verification.write','billing.read','billing.write','support.write') and not exists(select 1 from public.dealership_profiles p where p.id=p_dealership_id and p.verification_status='approved' and p.platform_status='active' and public.loadlink_user_has_dealer_subscription(p.owner_user_id)) then return false; end if;
  return public.loadlink_dealer_role_permissions(role) ? p_permission;
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_dealer_verification_action(p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c jsonb; d uuid; n int;
begin
  c:=public.loadlink_get_my_dealer_context(); d:=(c->>'dealership_id')::uuid;
  if not (c->'permissions' ? 'verification.write') then raise exception 'You do not have verification submission permission'; end if;
  if p_action<>'submit' then raise exception 'Unsupported verification action'; end if;
  if d is null then raise exception 'Dealership application not found'; end if;
  perform pg_advisory_xact_lock(hashtext(d::text||':verification'));
  if (c->>'verification_status') in ('under_review','submitted','approved') then return jsonb_build_object('ok',true,'status',c->>'verification_status'); end if;
  select count(distinct document_type) into n from public.dealership_verification_documents where dealership_id=d and is_current=true and status in ('pending','under_review','approved');
  if n<4 then raise exception 'Upload all four required business documents before submitting'; end if;
  update public.dealership_verification_documents set status=case when status='approved' then 'approved' else 'under_review' end where dealership_id=d and is_current=true;
  update public.dealership_profiles set verification_status='under_review',verification_reason=null,is_public=false,showroom_status=case when showroom_status='live' then 'ready' else showroom_status end,updated_at=now() where id=d;
  if to_regclass('public.dealership_verification') is not null then
    insert into public.dealership_verification(dealership_id,applicant_user_id,status,company_registration_path,tax_document_path,business_address_path,representative_authority_path)
    select d,(select owner_user_id from public.dealership_profiles where id=d),'under_review',
      max(storage_path) filter(where document_type='company_registration'),
      max(storage_path) filter(where document_type='tax'),
      max(storage_path) filter(where document_type='business_address'),
      max(storage_path) filter(where document_type='representative_authority')
    from public.dealership_verification_documents where dealership_id=d and is_current
    on conflict(dealership_id) do update set status='under_review',rejection_reason=null,reviewed_at=null,
      company_registration_path=excluded.company_registration_path,tax_document_path=excluded.tax_document_path,
      business_address_path=excluded.business_address_path,representative_authority_path=excluded.representative_authority_path;
  end if;
  perform public.loadlink_log_dealer_activity(d,'submitted business verification','verification',d::text,null,null,null,null);
  insert into public.user_notifications(user_id,type,title,message,action_url,metadata)
    values(auth.uid(),'dealership_verification','Dealership documents submitted','Your documents have been submitted to the LoadLink Control Centre. We aim to get back to you within 10 minutes.','/dealer/apply',jsonb_build_object('dealership_id',d,'status','under_review'));
  return jsonb_build_object('ok',true,'status','under_review');
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_request_plan(p_plan_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  uid uuid := auth.uid();
  current_state jsonb;
  existing record;
  price bigint;
  new_id uuid;
begin
  if uid is null then
    raise exception 'Sign in to continue.';
  end if;

  if p_plan_code not in ('pro', 'dealer') then
    raise exception 'Choose Pro or Dealer.';
  end if;

  -- Only one subscription-plan request may be under review per account.
  -- Lock per user so two taps or two browser tabs cannot race each other.
  perform pg_advisory_xact_lock(hashtext(uid::text));

  current_state := public.loadlink_get_my_intelligence_state();
  if p_plan_code='dealer' and current_state->>'seller_kind' is null then raise exception 'Choose how you sell vehicles before requesting Dealer.'; end if;
  if p_plan_code='dealer' and current_state->>'seller_kind'='dealership' and not exists(select 1 from public.dealership_profiles where owner_user_id=uid and verification_status='approved' and platform_status='active') then raise exception 'Submit your dealership business application and wait for approval before activating the Dealer package.'; end if;

  if current_state->>'account_status' in ('blocked', 'suspended') then
    raise exception '%', coalesce(current_state->>'account_reason', 'This account cannot request a plan right now.');
  end if;

  if current_state->>'plan' = 'dealer'
     and current_state->>'plan_state' in ('active', 'trialing', 'grace_period', 'cancelled') then
    return jsonb_build_object(
      'ok', true,
      'status', 'active',
      'message', 'Your Dealer plan is already on this account.'
    );
  end if;

  if current_state->>'plan' = p_plan_code
     and current_state->>'plan_state' in ('active', 'trialing', 'grace_period', 'cancelled') then
    return jsonb_build_object(
      'ok', true,
      'status', 'active',
      'message', 'This plan is already on your account.'
    );
  end if;

  -- Respect the existing one-pending-request database rule before attempting
  -- an insert. This is intentionally across plans, not just the requested plan.
  select * into existing
  from public.custom_package_requests
  where user_id = uid
    and status = 'pending_review'
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'id', existing.id,
      'status', existing.status,
      'plan', existing.recommended_plan,
      'message', case
        when existing.recommended_plan = p_plan_code
          then 'Your plan request is already under review. You do not need to submit it again.'
        else 'You already have a ' || initcap(coalesce(existing.recommended_plan, 'plan')) || ' request under review. Finish that request before choosing another plan.'
      end
    );
  end if;

  -- An approved request for this exact plan should be reused for payment.
  select * into existing
  from public.custom_package_requests
  where user_id = uid
    and recommended_plan = p_plan_code
    and status = 'approved'
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'id', existing.id,
      'status', existing.status,
      'plan', existing.recommended_plan,
      'message', 'Your plan is approved. Continue to payment.'
    );
  end if;

  select price_cents into price
  from public.subscription_plans
  where code = p_plan_code
    and is_active = true;

  if price is null then
    raise exception 'This plan is currently unavailable.';
  end if;

  begin
    insert into public.custom_package_requests(
      user_id,
      requested_features,
      estimated_amount_cents,
      recommended_plan,
      status
    )
    values(
      uid,
      jsonb_build_object('source', 'loadlink_packages_rebuild_20260815', 'requested_at', now()) || case when p_plan_code='dealer' then jsonb_build_object('seller_kind',current_state->>'seller_kind','photos',30) else '{}'::jsonb end,
      price::int,
      p_plan_code,
      'pending_review'
    )
    returning id into new_id;
  exception
    when unique_violation then
      -- Keep the unique index as final race protection, but never expose its
      -- PostgreSQL error text to the user.
      select * into existing
      from public.custom_package_requests
      where user_id = uid
        and status = 'pending_review'
      order by created_at desc
      limit 1;

      if found then
        return jsonb_build_object(
          'ok', true,
          'id', existing.id,
          'status', existing.status,
          'plan', existing.recommended_plan,
          'message', case
            when existing.recommended_plan = p_plan_code
              then 'Your plan request is already under review. You do not need to submit it again.'
            else 'You already have a ' || initcap(coalesce(existing.recommended_plan, 'plan')) || ' request under review. Finish that request before choosing another plan.'
          end
        );
      end if;

      raise;
  end;

  insert into public.user_notifications(user_id, type, title, message, action_url, metadata)
  values(
    uid,
    'plan_request_received',
    'Plan request received',
    'Your request has been received. LoadLink is reviewing your account and will notify you when it is ready.',
    '/packages',
    jsonb_build_object('plan', p_plan_code, 'request_id', new_id)
  );

  return jsonb_build_object(
    'ok', true,
    'id', new_id,
    'status', 'pending_review',
    'plan', p_plan_code,
    'message', 'Your request has been received. LoadLink is reviewing your account and will notify you when it is ready.'
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_validate_dealer_custom_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  f jsonb:=coalesce(new.requested_features,'{}'::jsonb);
  dealer_intent boolean:=false;
  photos int:=0;
  listings int:=0;
  seats int:=1;
  effective_amount int:=0;
begin
  -- A reviewer must always be able to reject an old or malformed request.
  if coalesce(new.status,'pending_review')='rejected' then return new; end if;
  begin photos:=coalesce(nullif(f->>'photos','')::int,0); exception when others then photos:=0; end;
  begin listings:=coalesce(nullif(f->>'listings','')::int,0); exception when others then listings:=0; end;
  begin seats:=coalesce(nullif(f->>'teamSeats','')::int,1); exception when others then seats:=1; end;
  dealer_intent:=coalesce((f->>'showroom')::boolean,false) or seats>1 or listings>=10 or new.recommended_plan='dealer';
  effective_amount:=coalesce(new.final_amount_cents,new.estimated_amount_cents,0);
  if dealer_intent then
    if new.status='approved' and exists(select 1 from private.loadlink_seller_classification where user_id=new.user_id and kind='dealership') and not exists(select 1 from public.dealership_profiles where owner_user_id=new.user_id and verification_status='approved' and platform_status='active') then raise exception 'Approve dealership business verification before approving the Dealer package'; end if;
    if photos<10 then raise exception 'Dealer-tailored packages require at least 10 photos per vehicle'; end if;
    if effective_amount<250000 then raise exception 'Dealer-tailored packages cannot be approved below R2 500/month'; end if;
  end if;
  return new;
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_apply_dealer_subscription_visibility()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare j jsonb:=to_jsonb(new); uid uuid; state jsonb; st text; d uuid;
begin
  if coalesce(j->>'plan_code','')<>'dealer' then return new; end if;
  uid:=(j->>'user_id')::uuid; if uid is null then return new; end if;
  select id into d from public.dealership_profiles where owner_user_id=uid limit 1; if d is null then return new; end if;
  state:=public.loadlink_dealer_subscription_state(uid); st:=state->>'status';
  if st in ('expired','cancelled') then
    update public.dealership_profiles set showroom_status_before_billing_hold=case when showroom_status='live' then 'live' else showroom_status_before_billing_hold end,showroom_status='hidden',is_public=false,updated_at=now() where id=d;
    update public.job_listings set dealer_entitlement_paused=true,lifecycle_status='paused',updated_at=now() where dealership_id=d and lifecycle_status='live';
  elsif st in ('active','past_due','grace_period') then
    update public.dealership_profiles set showroom_status=case when showroom_status='hidden' and showroom_status_before_billing_hold='live' and verification_status='approved' and platform_status='active' then 'live' when showroom_status='hidden' and verification_status='approved' then 'ready' else showroom_status end,is_public=case when showroom_status_before_billing_hold='live' and verification_status='approved' and platform_status='active' then true else is_public end,showroom_status_before_billing_hold=null,updated_at=now() where id=d;
    update public.dealership_profiles p set showroom_status='live',is_public=true,updated_at=now() where p.id=d and p.verification_status='approved' and p.platform_status='active' and p.showroom_status='ready' and exists(select 1 from public.dealership_verification v where v.dealership_id=d and v.business_details is not null and v.status='approved');
    update public.job_listings set lifecycle_status='live',dealer_entitlement_paused=false,updated_at=now() where dealership_id=d and dealer_entitlement_paused=true and moderation_status='approved' and stock_status='available';
  end if;
  return new;
end $function$
;

-- Canonical verification and visibility must agree across both Control Centre paths.
create or replace function public.loadlink_sync_dealership_application_state()
returns trigger language plpgsql security definer set search_path='' as $$
declare business_app boolean; eligible boolean; n int;
begin
 select exists(select 1 from public.dealership_verification v where v.dealership_id=new.id and v.business_details is not null) into business_app;
 eligible:=public.loadlink_user_has_dealer_subscription(new.owner_user_id);
 if tg_op='UPDATE' and new.verification_status='approved' and old.verification_status<>'approved' then
   if business_app then
     if old.verification_status not in ('under_review','submitted') then raise exception 'Submit the dealership business documents before approval'; end if;
     select count(distinct document_type) into n from public.dealership_verification_documents where dealership_id=new.id and is_current and status in ('pending','under_review','approved');
     if n<>4 then raise exception 'Four current business documents are required before approval'; end if;
   end if;
   new.showroom_status:=case when eligible and new.platform_status='active' then 'live' else 'ready' end;
   new.is_public:=eligible and new.platform_status='active';
   new.approved_at:=now();
 elsif new.verification_status<>'approved' or new.platform_status<>'active' or not eligible then
   new.is_public:=false;
   if new.showroom_status='live' then new.showroom_status:=case when new.verification_status='approved' then 'ready' else 'draft' end; end if;
 elsif new.is_public then new.showroom_status:='live';
 end if;
 new.verified:=new.verification_status='approved';
 new.public_visible:=new.is_public and new.showroom_status='live' and new.verified and new.platform_status='active' and eligible;
 new.status:=case when new.platform_status in ('blocked','suspended') then 'suspended' when new.verified then 'approved' when new.verification_status='rejected' then 'rejected' else 'pending' end;
 new.profile_status:=case when new.verified then 'approved' when new.verification_status='rejected' then 'rejected' else 'pending' end;
 return new;
end $$;
revoke all on function public.loadlink_sync_dealership_application_state() from public,anon,authenticated;
drop trigger if exists loadlink_sync_dealership_application_state on public.dealership_profiles;
create trigger loadlink_sync_dealership_application_state before insert or update on public.dealership_profiles for each row execute function public.loadlink_sync_dealership_application_state();

create or replace function public.loadlink_complete_dealership_application_review()
returns trigger language plpgsql security definer set search_path='' as $$
declare price integer; req uuid;
begin
 if new.verification_status='approved' and old.verification_status<>'approved' then
   update public.dealership_verification set status='approved',rejection_reason=null,reviewed_at=now() where dealership_id=new.id;
   update public.dealership_verification_documents set status='approved',reason=null,reviewed_at=now() where dealership_id=new.id and is_current;
   if exists(select 1 from public.dealership_verification where dealership_id=new.id and business_details is not null) and not public.loadlink_user_has_dealer_subscription(new.owner_user_id) then
     select price_cents into price from public.subscription_plans where code='dealer' and is_active;
     if price is not null then
       perform pg_advisory_xact_lock(hashtext(new.owner_user_id::text));
       select id into req from public.custom_package_requests where user_id=new.owner_user_id and recommended_plan='dealer' and status in ('pending_review','approved') order by created_at desc limit 1;
       if req is null then
         insert into public.custom_package_requests(user_id,requested_features,estimated_amount_cents,recommended_plan,status,final_amount_cents,reviewed_at,admin_note) values(new.owner_user_id,jsonb_build_object('seller_kind','dealership','photos',30,'source','business_application'),price,'dealer','approved',price,now(),'Dealership business verification approved') returning id into req;
       else
         update public.custom_package_requests set status='approved',final_amount_cents=coalesce(final_amount_cents,price),reviewed_at=now(),admin_note='Dealership business verification approved' where id=req and status='pending_review';
       end if;
     end if;
   end if;
   insert into public.user_notifications(user_id,type,title,message,action_url,metadata) values(new.owner_user_id,'dealership_verification','Dealership approved',case when public.loadlink_user_has_dealer_subscription(new.owner_user_id) then 'Your dealership is approved and your package is available.' else 'Your dealership is approved. Complete your Dealer package activation.' end,'/dealer/apply',jsonb_build_object('dealership_id',new.id,'status','approved'));
 elsif new.verification_status in ('rejected','changes_required') and new.verification_status is distinct from old.verification_status then
   update public.dealership_verification set status=case when new.verification_status='rejected' then 'rejected' else 'pending' end,rejection_reason=new.verification_reason,reviewed_at=now() where dealership_id=new.id;
 end if;
 return new;
end $$;
revoke all on function public.loadlink_complete_dealership_application_review() from public,anon,authenticated;
drop trigger if exists loadlink_complete_dealership_application_review on public.dealership_profiles;
create trigger loadlink_complete_dealership_application_review after update of verification_status on public.dealership_profiles for each row execute function public.loadlink_complete_dealership_application_review();

-- Reconcile existing public rows only. Never approve an unverified dealership or grant a subscription.
update public.dealership_profiles set updated_at=updated_at where verification_status='approved' and is_public and showroom_status='live' and platform_status='active' and public.loadlink_user_has_dealer_subscription(owner_user_id);

CREATE OR REPLACE FUNCTION public.loadlink_dealer_register_verification_document(p_document_type text, p_storage_path text, p_filename text, p_mime text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c jsonb; d uuid; ver int; doc_id uuid;
begin
  c:=public.loadlink_get_my_dealer_context(); d:=(c->>'dealership_id')::uuid;
  if not (c->'permissions' ? 'verification.write') then raise exception 'You do not have verification upload permission'; end if;
  if p_document_type not in ('company_registration','tax','business_address','representative_authority') then raise exception 'Invalid verification document type'; end if;
  if p_mime not in ('application/pdf','image/jpeg','image/png','image/webp') then raise exception 'Unsupported verification file type'; end if;
  if d is null or p_storage_path is null or p_storage_path not like d::text||'/'||p_document_type||'/%' or position('..' in p_storage_path)>0 then raise exception 'Invalid verification document path'; end if;
  perform pg_advisory_xact_lock(hashtext(d::text||':verification'));
  if exists(select 1 from public.dealership_profiles where id=d and verification_status in ('submitted','under_review','approved')) then raise exception 'This application has already been submitted'; end if;
  if not exists(select 1 from storage.objects where bucket_id='dealership-documents' and name=p_storage_path and owner_id=auth.uid()::text) then raise exception 'The verification file could not be found'; end if;
  select coalesce(max(version),0)+1 into ver from public.dealership_verification_documents where dealership_id=d and document_type=p_document_type;
  update public.dealership_verification_documents set is_current=false where dealership_id=d and document_type=p_document_type and is_current=true;
  insert into public.dealership_verification_documents(dealership_id,document_type,version,storage_path,filename,mime_type,status,uploaded_by,is_current)
  values(d,p_document_type,ver,p_storage_path,p_filename,p_mime,'pending',auth.uid(),true) returning id into doc_id;
  update public.dealership_profiles set verification_status=case when verification_status='approved' then 'changes_required' else 'documents_required' end,verification_reason=null,updated_at=now() where id=d;
  perform public.loadlink_log_dealer_activity(d,'uploaded a verification document','verification',doc_id::text,p_document_type,'Version '||ver,null,null);
  return jsonb_build_object('ok',true,'document_id',doc_id,'version',ver);
end $function$
;
CREATE OR REPLACE FUNCTION public.control_update_dealership(p_id uuid, p_status text, p_visible boolean, p_actor uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare d public.dealership_profiles%rowtype; v_status text;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise insufficient_privilege; end if;
 if p_status is not null and p_status not in ('pending','approved','suspended','rejected') then raise exception 'INVALID_DEALERSHIP_STATUS'; end if;
 select * into d from public.dealership_profiles where id=p_id for update;
 if not found then raise exception 'DEALERSHIP_NOT_FOUND'; end if;
 if p_status='approved' then d.verification_status:='approved';d.platform_status:='active';d.is_public:=true;
 elsif p_status='suspended' then d.platform_status:='suspended';d.is_public:=false;
 elsif p_status='rejected' then d.verification_status:='rejected';d.is_public:=false;
 elsif p_status='pending' then d.verification_status:='submitted';d.is_public:=false; end if;
 if p_visible is not null then d.is_public:=p_visible; end if;
 if d.is_public and not public.loadlink_user_has_dealer_subscription(d.owner_user_id) then
   if p_visible is true then raise exception 'DEALERSHIP_PACKAGE_NOT_ACTIVE'; end if;
   d.is_public:=false;
 end if;
 if d.is_public and (d.verification_status<>'approved' or d.platform_status<>'active') then raise exception 'DEALERSHIP_NOT_READY'; end if;
 if d.is_public and exists(select 1 from public.user_moderation_profiles m where m.user_id=d.owner_user_id and (m.status='blocked' or (m.status='suspended' and (m.suspended_until is null or m.suspended_until>now())))) then raise exception 'DEALERSHIP_ACCOUNT_RESTRICTED'; end if;
 update public.dealership_profiles set verification_status=d.verification_status,platform_status=d.platform_status,is_public=d.is_public,updated_at=now() where id=p_id returning * into d;
 v_status:=case when d.platform_status in ('suspended','blocked') then 'suspended' when d.verification_status='approved' then 'approved' when d.verification_status='rejected' then 'rejected' else 'pending' end;
 insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url,metadata)
 values(d.owner_user_id,'dealership_'||coalesce(p_status,'visibility'),'Dealership account updated','The LoadLink team updated '||d.name||'.','dealership',p_id,'/dealer',jsonb_build_object('status',v_status,'public_visible',d.is_public));
 insert into public.admin_audit_logs(admin_user_id,action,entity_type,entity_id,metadata)
 values(p_actor,'dealership_'||coalesce(p_status,'visibility'),'dealership',p_id,jsonb_build_object('verification_status',d.verification_status,'platform_status',d.platform_status,'is_public',d.is_public));
 return jsonb_build_object('id',d.id,'owner_user_id',d.owner_user_id,'display_name',d.name,'status',v_status,'public_visible',d.is_public,'verified',d.verification_status='approved');
end; $function$
;

create or replace function public.control_review_dealership_business(p_id uuid,p_actor uuid,p_action text,p_reason text,p_expected_documents jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare d public.dealership_profiles%rowtype; actual jsonb; expected jsonb; n int; v_reason text:=nullif(btrim(coalesce(p_reason,'')),'');
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then raise insufficient_privilege; end if;
 if p_actor is null or p_action not in ('approved','rejected') then raise exception 'INVALID_DEALERSHIP_DECISION'; end if;
 perform pg_advisory_xact_lock(hashtext(p_id::text||':verification'));
 select * into d from public.dealership_profiles where id=p_id for update;
 if not found then raise exception 'DEALERSHIP_NOT_FOUND'; end if;
 if d.verification_status not in ('submitted','under_review') then raise exception 'This application is not awaiting a decision. Refresh the review queue.'; end if;
 if p_action='approved' then
  if jsonb_typeof(p_expected_documents) is distinct from 'array' then raise exception 'Review all four documents first'; end if;
  select count(*),jsonb_agg(jsonb_build_object('id',v.id,'version',v.version) order by v.id::text) into n,actual
  from public.dealership_verification_documents v where v.dealership_id=p_id and v.is_current and v.status in ('pending','under_review','approved') and exists(select 1 from storage.objects o where o.bucket_id='dealership-documents' and o.name=v.storage_path and o.name like p_id::text||'/'||v.document_type||'/%');
  select jsonb_agg(value order by value->>'id') into expected from jsonb_array_elements(p_expected_documents);
  if n<>4 or actual is distinct from expected then raise exception 'The application documents changed or are incomplete. Reopen the current evidence before approving.'; end if;
 elsif char_length(coalesce(v_reason,'')) not between 5 and 1000 then raise exception 'Provide a clear rejection reason'; end if;
 update public.dealership_profiles set verification_status=p_action,verification_reason=case when p_action='rejected' then v_reason else null end,is_public=false,updated_at=now() where id=p_id returning * into d;
 update public.dealership_verification_documents set status=p_action,reason=case when p_action='rejected' then v_reason else null end,reviewed_by=p_actor,reviewed_at=now() where dealership_id=p_id and is_current;
 if p_action='rejected' then insert into public.user_notifications(user_id,type,title,message,action_url,metadata) values(d.owner_user_id,'dealership_verification','Dealership application needs attention',v_reason,'/dealer/apply',jsonb_build_object('dealership_id',p_id,'status','rejected')); end if;
 insert into public.admin_audit_logs(admin_user_id,action,entity_type,entity_id,metadata) values(p_actor,'dealership_business_'||p_action,'dealership',p_id,jsonb_build_object('status',p_action,'reason',v_reason));
 return jsonb_build_object('id',d.id,'status',d.verification_status,'public_visible',d.is_public,'verified',d.verification_status='approved');
end $$;
revoke all on function public.control_review_dealership_business(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.control_review_dealership_business(uuid,uuid,text,text,jsonb) to service_role;
