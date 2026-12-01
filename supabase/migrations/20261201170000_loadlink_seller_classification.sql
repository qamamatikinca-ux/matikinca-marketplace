-- Seller type is distinct from billing and verification. Existing verified dealerships retain their classification.
create table if not exists private.loadlink_seller_classification (
 user_id uuid primary key references auth.users(id) on delete cascade,
 kind text not null check(kind in ('independent','fleet','dealership')),
 declared_at timestamptz not null default now()
);
alter table private.loadlink_seller_classification enable row level security;
revoke all on private.loadlink_seller_classification from public,anon,authenticated;
insert into private.loadlink_seller_classification(user_id,kind)
 select distinct owner_user_id,'dealership' from public.dealership_profiles where owner_user_id is not null
 on conflict(user_id) do nothing;
create or replace function public.loadlink_choose_seller_kind(p_kind text) returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); existing text;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue.' using errcode='28000'; end if;
 if p_kind is null or p_kind not in ('independent','fleet','dealership') then raise exception 'Choose a seller type.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtext(uid::text||':seller-kind'));
 select kind into existing from private.loadlink_seller_classification where user_id=uid;
 if existing is not null and existing<>p_kind then raise exception 'Contact LoadLink support to change your seller type.'; end if;
 insert into private.loadlink_seller_classification(user_id,kind) values(uid,p_kind) on conflict do nothing;
 return p_kind;
end $$;
revoke all on function public.loadlink_choose_seller_kind(text) from public,anon;
grant execute on function public.loadlink_choose_seller_kind(text) to authenticated;
CREATE OR REPLACE FUNCTION public.loadlink_get_my_intelligence_state()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  uid uuid:=auth.uid();
  p public.profiles%rowtype;
  restriction record;
  req record;
  payment record;
  selected_sub public.user_subscriptions%rowtype;
  latest_sub public.user_subscriptions%rowtype;
  dealer public.dealership_profiles%rowtype;
  driver public.driver_profiles%rowtype;
  rule record;
  active_plan text:='standard';
  active_status text:='standard';
  period_end timestamptz:=null;
  has_history boolean:=false;
  entitled boolean:=false;
  dealer_ready boolean:=false;
  seller_kind text:=null;
  account_status text:='active';
  account_reason text:=null;
  normalized_state text:='standard';
  request_state text:=null;
  next_action text:=null;
begin
  if uid is null then
    return jsonb_build_object(
      'authenticated',false,'account_status','active','plan','standard','plan_state','standard',
      'capabilities',jsonb_build_object('can_post_vehicle',false,'analytics',false,'dealer_tools',false,'image_limit',5,'daily_message_limit',50)
    );
  end if;

  select * into p from public.profiles where id=uid;
  select kind into seller_kind from private.loadlink_seller_classification where user_id=uid;

  select * into restriction
  from public.marketplace_user_restrictions
  where user_id=uid
  order by coalesce(updated_at,set_at) desc nulls last
  limit 1;

  if found and restriction.status in ('blocked','suspended')
     and (restriction.suspended_until is null or restriction.suspended_until>now()) then
    account_status:=restriction.status;
    account_reason:=restriction.reason;
  end if;

  active_plan:=coalesce(public.loadlink_active_plan(uid),'standard');
  entitled:=active_plan in ('pro','dealer');

  if entitled then
    select * into selected_sub
    from public.user_subscriptions
    where user_id=uid and plan_code=active_plan
    order by created_at desc
    limit 1;

    if selected_sub.id is not null then
      active_status:=case lower(coalesce(selected_sub.status,'active'))
        when 'trial' then 'trialing'
        else lower(coalesce(selected_sub.status,'active'))
      end;
      period_end:=coalesce(selected_sub.current_period_end,selected_sub.ends_at,selected_sub.renews_at);
      has_history:=true;
    else
      active_status:='active';
    end if;
  else
    select * into latest_sub
    from public.user_subscriptions
    where user_id=uid and plan_code in ('pro','dealer')
    order by updated_at desc,created_at desc
    limit 1;

    if latest_sub.id is not null then
      has_history:=true;
      active_plan:=latest_sub.plan_code;
      period_end:=coalesce(latest_sub.current_period_end,latest_sub.ends_at,latest_sub.renews_at);
      active_status:=case
        when lower(coalesce(latest_sub.status,''))='past_due' then 'expired'
        when period_end is not null and period_end<=now() then 'expired'
        when lower(coalesce(latest_sub.status,'')) in ('expired','inactive','disabled','complete','cancelled','canceled') then 'expired'
        else lower(coalesce(latest_sub.status,'expired'))
      end;
    end if;
  end if;

  select * into req
  from public.custom_package_requests
  where user_id=uid and recommended_plan in ('pro','dealer')
  order by created_at desc
  limit 1;

  select * into payment
  from public.admin_payments
  where user_id=uid
    and req.id is not null
    and payment_type='subscription'
    and (
      coalesce(metadata->>'plan_request_id','')=req.id::text
      or (package_type=req.recommended_plan and created_at>=req.created_at)
    )
  order by created_at desc
  limit 1;

  select * into dealer
  from public.dealership_profiles
  where owner_user_id=uid
  order by created_at desc
  limit 1;

  if dealer.id is not null then
    dealer_ready:=((coalesce(dealer.status,'')='approved') or (coalesce(dealer.verification_status,'')='approved') or coalesce(dealer.verified,false))
      and coalesce(dealer.platform_status,'active') not in ('blocked','suspended')
      and coalesce(dealer.showroom_status,'')<>'billing_hold';
  end if;

  select * into driver
  from public.driver_profiles
  where user_id=uid
  order by created_at desc
  limit 1;

  select * into rule
  from public.marketplace_plan_rules
  where plan_code=case when entitled then active_plan else 'standard' end
  limit 1;

  if req.id is not null and req.status in ('pending','pending_review') then
    request_state:='under_review';
  elsif req.id is not null and req.status='rejected' then
    request_state:='rejected';
  elsif req.id is not null and req.status='approved' then
    if payment.id is not null and payment.status='pending' then request_state:='payment_pending';
    elsif payment.id is not null and payment.status in ('failed','cancelled') then request_state:='payment_failed';
    elsif payment.id is not null and payment.status='paid' then request_state:='payment_syncing';
    else request_state:='approved_for_payment';
    end if;
  end if;

  if entitled then normalized_state:=active_status;
  elsif request_state is not null then normalized_state:=request_state;
  elsif has_history then normalized_state:='expired';
  else normalized_state:='standard';
  end if;

  if account_status in ('blocked','suspended') then next_action:='account_status';
  elsif entitled and active_plan='dealer' and seller_kind is null then next_action:='seller_classification';
  elsif entitled and active_plan='dealer' and seller_kind in ('independent','fleet') then next_action:='continue';
  elsif entitled and active_plan='dealer' and dealer.id is null then next_action:='dealer_setup';
  elsif entitled and active_plan='dealer' and not dealer_ready then
    if coalesce(dealer.status,dealer.verification_status,dealer.profile_status,'') in ('rejected','changes_required') then next_action:='dealer_changes';
    else next_action:='dealer_review'; end if;
  elsif entitled then next_action:='continue';
  elsif normalized_state in ('approved_for_payment','payment_pending','payment_failed','payment_syncing') then next_action:='payment';
  elsif normalized_state='under_review' then next_action:='wait_review';
  elsif normalized_state='rejected' then next_action:='review_reason';
  elsif normalized_state='expired' then next_action:='renew';
  else next_action:='choose_plan';
  end if;

  return jsonb_build_object(
    'authenticated',true,'user_id',uid,'email',p.email,'role',p.role,
    'account_status',account_status,'account_reason',account_reason,
    'plan',active_plan,'plan_state',normalized_state,'current_period_end',period_end,
    'plan_request_id',req.id,'plan_request_plan',req.recommended_plan,'plan_request_status',req.status,
    'plan_request_state',request_state,'plan_request_reason',req.admin_note,
    'payment_status',payment.status,'payment_reference',payment.reference,
    'verification_status',p.verification_status,
    'dealer_status',coalesce(dealer.status,dealer.verification_status,dealer.profile_status),
    'dealer_profile_id',dealer.id,'dealer_ready',dealer_ready,'seller_kind',seller_kind,
    'driver_status',coalesce(driver.profile_status,driver.status),
    'capabilities',jsonb_build_object(
      'can_post_vehicle',account_status='active' and entitled and (active_plan='pro' or (active_plan='dealer' and (dealer_ready or seller_kind in ('independent','fleet')))),
      'analytics',account_status='active' and entitled and coalesce(rule.analytics_enabled,false),
      'dealer_tools',account_status='active' and entitled and active_plan='dealer' and dealer_ready and coalesce(rule.dealership_tools_enabled,false),
      'image_limit',coalesce(rule.listing_image_limit,5),
      'daily_message_limit',coalesce(rule.daily_message_limit,50)
    ),
    'next_action',next_action
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_dealer_profile_posting_gate(p_user_id uuid DEFAULT auth.uid())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_user uuid := coalesce(p_user_id, auth.uid());
  v_state jsonb;
  v_profile public.dealership_profiles%rowtype;
  v_missing text[] := array[]::text[];
  v_required boolean := false;
begin
  if v_user is null then
    return jsonb_build_object('required', false, 'complete', true, 'missing', '[]'::jsonb);
  end if;

  if exists(select 1 from private.loadlink_seller_classification where user_id=v_user and kind in ('independent','fleet')) then
    return jsonb_build_object('required',false,'complete',true,'missing','[]'::jsonb);
  end if;
  v_state := public.loadlink_dealer_subscription_state(v_user);
  v_required := coalesce(v_state->>'status','expired') in ('active','past_due','grace_period');

  if not v_required then
    return jsonb_build_object(
      'required', false,
      'complete', true,
      'missing', '[]'::jsonb,
      'subscription_status', coalesce(v_state->>'status','expired')
    );
  end if;

  select * into v_profile
  from public.dealership_profiles
  where owner_user_id = v_user
  order by created_at asc
  limit 1;

  if v_profile.id is null then
    v_missing := array_append(v_missing, 'dealership profile');
  else
    if nullif(btrim(coalesce(v_profile.name,'')), '') is null then v_missing := array_append(v_missing, 'dealership name'); end if;
    if nullif(btrim(coalesce(v_profile.physical_location,'')), '') is null then v_missing := array_append(v_missing, 'location'); end if;
    if nullif(btrim(coalesce(v_profile.trading_hours,'')), '') is null then v_missing := array_append(v_missing, 'opening hours'); end if;
    if nullif(btrim(coalesce(v_profile.profile_image_url,'')), '') is null then v_missing := array_append(v_missing, 'profile picture'); end if;
    if nullif(btrim(coalesce(v_profile.phone_number,'')), '') is null
       and nullif(btrim(coalesce(v_profile.whatsapp_number,'')), '') is null
       and nullif(btrim(coalesce(v_profile.contact_email,'')), '') is null then
      v_missing := array_append(v_missing, 'customer contact');
    end if;
  end if;

  return jsonb_build_object(
    'required', true,
    'complete', cardinality(v_missing) = 0,
    'missing', to_jsonb(v_missing),
    'dealership_id', v_profile.id,
    'dealership_slug', v_profile.slug,
    'verification_status', v_profile.verification_status,
    'subscription_status', coalesce(v_state->>'status','expired')
  );
end
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_require_complete_dealer_profile_before_posting()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_uid uuid := auth.uid();
  v_gate jsonb;
  v_missing text;
begin
  -- Service/admin migrations are not browser posting attempts.
  if v_uid is null or lower(coalesce(new.listing_kind,'job')) <> 'vehicle' then return new; end if;

  v_gate := public.loadlink_dealer_profile_posting_gate(v_uid);
  if coalesce((v_gate->>'required')::boolean, false)
     and not coalesce((v_gate->>'complete')::boolean, false) then
    select string_agg(value, ', ')
      into v_missing
    from jsonb_array_elements_text(coalesce(v_gate->'missing','[]'::jsonb));

    raise exception using
      errcode = 'P0001',
      message = 'Complete your Dealer profile before posting. Add ' || coalesce(v_missing, 'the missing dealership details') || '.';
  end if;

  return new;
end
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
CREATE OR REPLACE FUNCTION public.loadlink_grant_paid_plan_after_review(p_payment_id uuid, p_reference text, p_provider_transaction_id text, p_amount_cents bigint, p_currency text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  payment_row public.admin_payments%rowtype;
  user_sub public.user_subscriptions%rowtype;
  plan_price bigint;
  plan_currency text;
  plan_interval text;
  base_end timestamptz;
  period_end timestamptz;
  request_id uuid;
  approved_request public.custom_package_requests%rowtype;
  expected_amount bigint;
begin
  select * into payment_row from public.admin_payments where id=p_payment_id for update;
  if payment_row.id is null then raise exception 'LoadLink payment record not found.'; end if;
  if payment_row.reference is distinct from p_reference then raise exception 'Payment reference mismatch.'; end if;
  if payment_row.package_type not in ('pro','dealer') then raise exception 'Invalid LoadLink plan.'; end if;

  select price_cents,currency,billing_interval into plan_price,plan_currency,plan_interval
  from public.subscription_plans where code=payment_row.package_type and is_active=true;
  if plan_price is null then raise exception 'This LoadLink plan is unavailable.'; end if;

  begin
    request_id:=nullif(payment_row.metadata->>'plan_request_id','')::uuid;
  exception when invalid_text_representation then
    request_id:=null;
  end;

  if request_id is not null then
    select * into approved_request
    from public.custom_package_requests
    where id=request_id and user_id=payment_row.user_id and recommended_plan=payment_row.package_type and status='approved';
  end if;

  expected_amount:=case
    when approved_request.id is not null then coalesce(approved_request.final_amount_cents,approved_request.estimated_amount_cents,plan_price)::bigint
    else plan_price
  end;

  if payment_row.amount_cents<>expected_amount or p_amount_cents<>expected_amount
     or upper(coalesce(p_currency,''))<>upper(coalesce(plan_currency,'ZAR'))
     or upper(coalesce(payment_row.currency,''))<>upper(coalesce(plan_currency,'ZAR')) then
    raise exception 'Payment amount does not match the approved LoadLink plan.';
  end if;

  if payment_row.status='paid' then
    return jsonb_build_object(
      'ok',true,'already_processed',true,'plan',payment_row.package_type,
      'current_period_end',(select coalesce(s.current_period_end,s.ends_at,s.renews_at) from public.user_subscriptions s where s.user_id=payment_row.user_id and s.plan_code=payment_row.package_type order by s.created_at desc limit 1)
    );
  end if;

  update public.admin_payments
  set status='paid',paid_at=coalesce(paid_at,now()),settled_at=coalesce(settled_at,now()),provider_transaction_id=nullif(p_provider_transaction_id,''),updated_at=now()
  where id=payment_row.id;

  select * into user_sub
  from public.user_subscriptions
  where user_id=payment_row.user_id and plan_code=payment_row.package_type
  order by created_at desc limit 1 for update;

  base_end:=greatest(now(),coalesce(user_sub.current_period_end,user_sub.ends_at,user_sub.renews_at,now()));
  period_end:=case lower(coalesce(plan_interval,'month'))
    when 'month' then base_end+interval '1 month'
    when 'monthly' then base_end+interval '1 month'
    when 'year' then base_end+interval '1 year'
    when 'yearly' then base_end+interval '1 year'
    else null
  end;
  if period_end is null then raise exception 'Unsupported LoadLink billing interval.'; end if;

  if user_sub.id is not null then
    update public.user_subscriptions
    set status='active',starts_at=coalesce(starts_at,now()),renews_at=period_end,ends_at=period_end,current_period_end=period_end,
        payment_id=payment_row.id,amount_cents=payment_row.amount_cents,currency=payment_row.currency,cancelled_at=null,suspension_reason=null,
        metadata=coalesce(metadata,'{}'::jsonb)||jsonb_build_object('provider','paystack','reference',payment_row.reference,'plan_request_id',request_id),updated_at=now()
    where id=user_sub.id;
  else
    insert into public.user_subscriptions(user_id,plan_code,status,starts_at,renews_at,ends_at,current_period_end,payment_id,amount_cents,currency,metadata)
    values(payment_row.user_id,payment_row.package_type,'active',now(),period_end,period_end,period_end,payment_row.id,payment_row.amount_cents,payment_row.currency,
      jsonb_build_object('provider','paystack','reference',payment_row.reference,'plan_request_id',request_id));
  end if;

  perform public.loadlink_sync_subscription_mirror(payment_row.user_id,payment_row.package_type);
  perform public.loadlink_recompute_profile_subscription(payment_row.user_id);

  if not exists(select 1 from public.billing_history where reference=payment_row.reference and user_id=payment_row.user_id) then
    insert into public.billing_history(user_id,payment_id,item_type,item_code,amount_cents,currency,status,reference)
    values(payment_row.user_id,payment_row.id,'subscription',payment_row.package_type,payment_row.amount_cents,payment_row.currency,'paid',payment_row.reference);
  end if;

  if not exists(select 1 from public.user_notifications where user_id=payment_row.user_id and type='plan_activated' and coalesce(metadata->>'reference','')=payment_row.reference) then
    insert into public.user_notifications(user_id,type,title,message,action_url,metadata)
    values(payment_row.user_id,'plan_activated','Your LoadLink plan is active',
      case when payment_row.package_type='dealer' then 'Your Dealer package is active. Complete the seller checks applicable to your account before publishing vehicles.' else 'Congratulations. Your Pro access is active. You can continue your vehicle listing now.' end,
      case when payment_row.package_type='dealer' then '/dealer' else '/list-your-vehicle?plan=pro&smart=1' end,
      jsonb_build_object('plan',payment_row.package_type,'reference',payment_row.reference,'plan_request_id',request_id));
  end if;

  return jsonb_build_object('ok',true,'already_processed',false,'plan',payment_row.package_type,'current_period_end',period_end);
end;
$function$
;
