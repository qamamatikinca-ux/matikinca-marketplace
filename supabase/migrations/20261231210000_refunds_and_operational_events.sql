-- Refunds: voluntary change-of-mind policy only; statutory claims remain available via support.
-- Private, append-only evidence keyed to the actual payment. Never infer use from a login.
create table if not exists private.loadlink_paid_benefit_usage (
 payment_id uuid not null references public.admin_payments(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete restrict,
 benefit text not null,
 entity_key text not null,
 used_at timestamptz not null default now(),
 primary key(payment_id,benefit,entity_key)
);
alter table private.loadlink_paid_benefit_usage enable row level security;
revoke all on private.loadlink_paid_benefit_usage from public,anon,authenticated;
create index if not exists ll_paid_benefit_user_idx on private.loadlink_paid_benefit_usage(user_id,used_at);

create or replace function private.ll_record_paid_benefit(p_user uuid,p_benefit text,p_entity text,p_plan text default null) returns void
language plpgsql security definer set search_path='' as $$
declare v_payment uuid;
begin
 if p_user is null or p_entity is null then return; end if;
 -- Use the current, actually paid subscription (not a free trial or a client-supplied tier).
 select p.id into v_payment from public.user_subscriptions s join public.admin_payments p on p.id=s.payment_id and p.user_id=s.user_id
 where s.user_id=p_user and p.status='paid' and p.payment_type='subscription' and p.amount_cents>0
 and s.plan_code in ('pro','dealer') and (p_plan is null or s.plan_code=p_plan)
 and s.status in ('active','cancelled','grace_period') and coalesce(s.current_period_end,s.ends_at,s.renews_at)>now()
 and coalesce(p.paid_at,p.settled_at)<=now() 
 order by case when s.plan_code='dealer' then 0 else 1 end,p.paid_at desc nulls last limit 1;
 if v_payment is not null then
   perform pg_advisory_xact_lock(hashtextextended('ll-refund-request:'||v_payment,0));
   insert into private.loadlink_paid_benefit_usage(payment_id,user_id,benefit,entity_key) values(v_payment,p_user,p_benefit,p_entity) on conflict do nothing;
 end if;
end $$;
revoke all on function private.ll_record_paid_benefit(uuid,text,text,text) from public,anon,authenticated;

create or replace function private.ll_capture_paid_benefit() returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb:=to_jsonb(new); o jsonb:='{}'; uid uuid; k text; d uuid;
begin
 if tg_op='UPDATE' then o:=to_jsonb(old); end if;
 if tg_table_name='job_listings' then
  if n->>'lifecycle_status'='live' and n->>'status'='active' and n->>'moderation_status'='approved'
  and (tg_op='INSERT' or o->>'lifecycle_status' is distinct from n->>'lifecycle_status' or o->>'moderation_status' is distinct from n->>'moderation_status' or o->'photos' is distinct from n->'photos')
  and (n->>'package_type' in ('pro','dealer') or n->>'dealership_id' is not null) then
    perform private.ll_record_paid_benefit((n->>'user_id')::uuid,'Paid-plan listing published',n->>'id',case when n->>'dealership_id' is not null then 'dealer' else n->>'package_type' end);
  end if;
 elsif tg_table_name='daily_message_usage' then
  if (n->>'message_count')::integer>50 and (tg_op='INSERT' or coalesce((o->>'message_count')::integer,0)<=50) then
   perform private.ll_record_paid_benefit((n->>'user_id')::uuid,'Paid messaging allowance used',n->>'usage_date',null);
  end if;
 elsif tg_table_name='dealership_activity_log' then
  -- Only authenticated, active staff actions; not passive views, lead arrivals or background analytics.
  d:=(n->>'dealership_id')::uuid;
  if n->>'actor_user_id' is not null and lower(coalesce(n->>'action','')) ~ '(created|published|sent|invited|uploaded|imported|assigned|edited|updated)' 
   and (exists(select 1 from public.dealership_staff s where s.dealership_id=d and s.user_id=(n->>'actor_user_id')::uuid and s.is_active) or exists(select 1 from public.dealership_profiles d1 where d1.id=d and d1.owner_user_id=(n->>'actor_user_id')::uuid))
   then select owner_user_id into uid from public.dealership_profiles where id=d;
   perform private.ll_record_paid_benefit(uid,'Dealer workspace used',n->>'id','dealer'); end if;
 end if;
 return new;
end $$;
revoke all on function private.ll_capture_paid_benefit() from public,anon,authenticated;
drop trigger if exists ll_capture_paid_benefit on public.job_listings;
create trigger ll_capture_paid_benefit after insert or update on public.job_listings for each row execute function private.ll_capture_paid_benefit();
drop trigger if exists ll_capture_paid_benefit on public.daily_message_usage;
create trigger ll_capture_paid_benefit after insert or update on public.daily_message_usage for each row execute function private.ll_capture_paid_benefit();
drop trigger if exists ll_capture_paid_benefit on public.dealership_activity_log;
create trigger ll_capture_paid_benefit after insert on public.dealership_activity_log for each row execute function private.ll_capture_paid_benefit();

create or replace function private.ll_refund_assessment(p_id uuid,p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.admin_payments%rowtype; paid_at timestamptz; reasons text[]:='{}'; code text; evidence jsonb; active_case uuid; case_no text; 
begin
 select * into p from public.admin_payments where id=p_id and user_id=p_user;
 if not found then return jsonb_build_object('eligible',false,'code','not_found','reason','Payment not found.'); end if;
 paid_at:=coalesce(p.paid_at,p.settled_at);
 select coalesce(jsonb_agg(jsonb_build_object('benefit',benefit,'used_at',used_at) order by used_at),'[]'::jsonb) into evidence from private.loadlink_paid_benefit_usage where payment_id=p.id and user_id=p_user;
 if exists(select 1 from public.manual_listing_credits c where c.payment_id=p.id and c.user_id=p_user and (c.activated_at is not null or c.consumed_at is not null or c.status in ('active','consumed','expired'))) then reasons:=array_append(reasons,'A paid listing credit was activated or consumed.');end if;
 if exists(select 1 from public.listing_access_periods a join public.manual_listing_payments m on m.id=a.manual_payment_id where m.payment_id=p.id and a.user_id=p_user and (a.consumed_at is not null or a.consumed_listing_id is not null)) then reasons:=array_append(reasons,'Purchased posting access was used.');end if;
 if exists(select 1 from public.job_boosts b where b.user_id=p_user and b.payment_reference=p.reference and b.starts_at is not null and b.starts_at<=now() and b.status in ('active','expired','completed')) then reasons:=array_append(reasons,'The purchased listing boost was activated.');end if;
 if jsonb_array_length(evidence)>0 then reasons:=array_append(reasons,'Paid package benefits have been used.');end if;
 -- Historic paid-plan evidence: only actual paid-plan publication, not a normal free feature or login.
 if p.payment_type='subscription' and p.package_type in ('pro','dealer') and paid_at is not null and exists(
 select 1 from public.job_listings j where j.user_id=p_user and j.package_type=p.package_type and j.approved_at>=paid_at and j.approved_at<paid_at+interval '7 days' and j.lifecycle_status in ('live','expired','closed') and j.moderation_status='approved') then reasons:=array_append(reasons,'A listing was published using the purchased plan.');end if;
 select t.id,t.ticket_number into active_case,case_no from public.support_tickets t where t.requester_user_id=p_user and t.related_entity_type='refund_request' and t.related_entity_id=p.id::text and t.status not in ('closed','resolved','cancelled') order by t.created_at desc limit 1;
 code:=case when active_case is not null then 'already_requested' when p.refunded_at is not null or p.status='refunded' then 'already_refunded' when p.status<>'paid' or p.amount_cents<=0 or paid_at is null then 'not_verified' when now()>paid_at+interval '7 days' then 'outside_window' when cardinality(reasons)>0 then 'benefits_used' else 'eligible' end;
 return jsonb_build_object('eligible',code='eligible','code',code,'reason',case code when 'eligible' then 'Eligible for a change-of-mind refund review.' when 'already_requested' then 'You already have an open refund request.' when 'already_refunded' then 'This payment is already recorded as refunded.' when 'not_verified' then 'This payment is not yet verified as paid.' when 'outside_window' then 'The seven-day change-of-mind period has ended.' when 'benefits_used' then 'Records show that paid package benefits were used.' end,
 'payment_id',p.id,'reference',coalesce(nullif(p.reference,''),p.id::text),'amount_cents',p.amount_cents,'currency',p.currency,'status',p.status,'package_type',p.package_type,'description',p.description,'paid_at',paid_at,'deadline',paid_at+interval '7 days','usage_reasons',to_jsonb(reasons),'usage_evidence',evidence,'case_id',active_case,'case_number',case_no);
end $$;
revoke all on function private.ll_refund_assessment(uuid,uuid) from public,anon,authenticated;

create or replace function public.loadlink_my_payment_refund_statuses() returns setof jsonb
language sql stable security definer set search_path='' as $$
 select private.ll_refund_assessment(p.id,auth.uid()) from public.admin_payments p where auth.uid() is not null and p.user_id=auth.uid() and p.amount_cents>0 order by p.created_at desc limit 100
$$;
revoke all on function public.loadlink_my_payment_refund_statuses() from public,anon,authenticated;
grant execute on function public.loadlink_my_payment_refund_statuses() to authenticated;
create or replace function public.loadlink_admin_refund_assessment(p_payment_id uuid,p_user_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$ select private.ll_refund_assessment(p_payment_id,p_user_id) $$;
revoke all on function public.loadlink_admin_refund_assessment(uuid,uuid) from public,anon,authenticated;
grant execute on function public.loadlink_admin_refund_assessment(uuid,uuid) to service_role;
create or replace function public.loadlink_refund_eligible_payments() returns table(payment_id uuid,reference text,amount_cents bigint,currency text,status text)
language sql security definer set search_path='' as $$
 select p.id,coalesce(nullif(p.reference,''),p.id::text),p.amount_cents,p.currency,p.status from public.admin_payments p
 where auth.uid() is not null and p.user_id=auth.uid() and (private.ll_refund_assessment(p.id,auth.uid())->>'eligible')::boolean order by p.created_at desc limit 60
$$;
revoke all on function public.loadlink_refund_eligible_payments() from public,anon,authenticated;
grant execute on function public.loadlink_refund_eligible_payments() to authenticated;

-- Reject attempts to bypass the eligibility RPC through the generic support form.
-- Disputes, statutory claims, duplicate/unauthorised charges and service failures use normal agent support.
create or replace function private.ll_guard_refund_case() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid; a jsonb;
begin
 if new.related_entity_type is distinct from 'refund_request' then return new;end if;
 if tg_op='UPDATE' and old.related_entity_type='refund_request' and old.related_entity_id is not distinct from new.related_entity_id and old.requester_user_id is not distinct from new.requester_user_id then return new;end if;
 if new.related_entity_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'REFUND_PAYMENT_REQUIRED';end if;
 pid:=new.related_entity_id::uuid;
 perform pg_advisory_xact_lock(hashtextextended('ll-refund-request:'||pid,0));
 a:=private.ll_refund_assessment(pid,new.requester_user_id);
 if coalesce((a->>'eligible')::boolean,false) is not true then raise exception 'REFUND_NOT_ELIGIBLE: %',a->>'code';end if;
 return new;
end $$;
revoke all on function private.ll_guard_refund_case() from public,anon,authenticated;
drop trigger if exists ll_guard_refund_case on public.support_tickets;
create trigger ll_guard_refund_case before insert or update of related_entity_type,related_entity_id,requester_user_id on public.support_tickets for each row execute function private.ll_guard_refund_case();

create or replace function public.loadlink_request_refund_review(p_payment_id uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a jsonb; t public.support_tickets%rowtype;
begin
 if u is null then raise exception 'Sign in first';end if;
 if length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>2000 then raise exception 'Provide a reason between 10 and 2000 characters';end if;
 perform pg_advisory_xact_lock(hashtextextended('ll-refund-request:'||p_payment_id,0));
 a:=private.ll_refund_assessment(p_payment_id,u);
 if a->>'code'='already_requested' then return jsonb_build_object('ticket_number',a->>'case_number','case_id',a->>'case_id','duplicate',true);end if;
 if coalesce((a->>'eligible')::boolean,false) is not true then return jsonb_build_object('eligible',false,'code',a->>'code','reason',a->>'reason');end if;
 perform public.loadlink_enforce_rate_limit('refund:request',3,3600);
 insert into public.support_tickets(requester_user_id,subject,description,related_entity_type,related_entity_id,status,priority,channel,department)
 values(u,'Refund request',trim(p_reason),'refund_request',p_payment_id::text,'open','normal','web','customer_support') returning * into t;
 return jsonb_build_object('ticket_number',t.ticket_number,'case_id',t.id,'duplicate',false,'eligible',true);
end $$;
revoke all on function public.loadlink_request_refund_review(uuid,text) from public,anon,authenticated;
grant execute on function public.loadlink_request_refund_review(uuid,text) to authenticated;

-- Routine emails: once per genuine event, with revalidation just before each claim.
create or replace function public.loadlink_queue_additional_routine_emails() returns void language plpgsql security definer set search_path='' as $$
begin
 -- One useful onboarding reminder, recent accounts only; no retrospective spam.
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'profile-completion-reminder:'||p.id,p.id,'profile-completion-reminder','transactional','profile',p.id,'{}'
 from public.profiles p join auth.users u on u.id=p.id and u.email_confirmed_at is not null and u.email is not null
 where p.onboarding_complete is not true and p.email_notifications is not false and p.created_at<=now()-interval '48 hours' and p.created_at>=now()-interval '14 days' on conflict(event_key) do nothing;
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'verification-expiry-reminder:'||d.id||':'||x.kind||':'||x.expiry,d.user_id,'verification-expiry-reminder','transactional','driver_profile',d.id,jsonb_build_object('expiry_date',to_char(x.expiry,'DD Mon YYYY'),'document_type',x.kind)
 from public.driver_profiles d cross join lateral(values('licence',coalesce(d.licence_expires_at,d.licence_expiry)),('prdp',coalesce(d.prdp_expires_at,d.prdp_expiry)),('passport',d.passport_expiry),('work_authorisation',d.work_authorisation_expiry)) x(kind,expiry)
 join auth.users u on u.id=d.user_id and u.email_confirmed_at is not null and u.email is not null
 where d.status='approved' and x.expiry between (now() at time zone 'Africa/Johannesburg')::date and (now() at time zone 'Africa/Johannesburg')::date+7
 and (x.kind<>'prdp' or d.prdp_required is true) on conflict(event_key) do nothing;
 -- Treat only actual unread messages as eligible; require user's explicit email and chat preferences.
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'unread-message-reminder:'||q.user_id||':'||q.last_msg_id,q.user_id,'unread-message-reminder','transactional','chat_conversation',q.conversation_id,'{}'
 from (select distinct on (cp.user_id) cp.user_id,cp.conversation_id,m.id last_msg_id,m.created_at
  from public.chat_participants cp join public.chat_messages m on m.conversation_id=cp.conversation_id and m.sender_id is distinct from cp.user_id
  join public.profiles p on p.id=cp.user_id and p.email_notifications is true and p.chat_notifications is true
  join auth.users u on u.id=cp.user_id and u.email_confirmed_at is not null and u.email is not null
  where m.created_at>coalesce(cp.last_read_at,cp.joined_at) and m.created_at between now()-interval '7 days' and now()-interval '24 hours'
  and not exists(select 1 from public.loadlink_customer_email_outbox o where o.user_id=cp.user_id and o.template_key='unread-message-reminder' and o.created_at>now()-interval '7 days')
  order by cp.user_id,m.created_at desc) q on conflict(event_key) do nothing;
 update public.loadlink_customer_email_outbox o set status='skipped',error_code='NO_LONGER_ELIGIBLE',updated_at=now()
 where o.status='queued' and ((o.template_key='profile-completion-reminder' and not exists(select 1 from public.profiles p where p.id=o.user_id and p.onboarding_complete is not true and p.email_notifications is not false))
 or (o.template_key='unread-message-reminder' and not exists(select 1 from public.chat_participants cp join public.chat_messages m on m.conversation_id=cp.conversation_id and m.sender_id is distinct from cp.user_id join public.profiles p on p.id=cp.user_id and p.email_notifications is true and p.chat_notifications is true where cp.user_id=o.user_id and cp.conversation_id=o.entity_id and m.created_at>coalesce(cp.last_read_at,cp.joined_at)))
 or (o.template_key='verification-expiry-reminder' and not exists(select 1 from public.driver_profiles d cross join lateral(values('licence',coalesce(d.licence_expires_at,d.licence_expiry)),('prdp',coalesce(d.prdp_expires_at,d.prdp_expiry)),('passport',d.passport_expiry),('work_authorisation',d.work_authorisation_expiry)) x(kind,expiry) where d.id=o.entity_id and d.user_id=o.user_id and d.status='approved' and x.kind=o.details->>'document_type' and to_char(x.expiry,'DD Mon YYYY')=o.details->>'expiry_date' and x.expiry>=(now() at time zone 'Africa/Johannesburg')::date)));
end $$;
revoke all on function public.loadlink_queue_additional_routine_emails() from public,anon,authenticated;
grant execute on function public.loadlink_queue_additional_routine_emails() to service_role;

create or replace function private.ll_capture_additional_routine_events() returns trigger language plpgsql security definer set search_path='' as $$
declare j public.job_listings%rowtype; n jsonb:=to_jsonb(new); o jsonb:='{}'; rec record; k text; uid uuid;
begin
 if tg_op='UPDATE' then o:=to_jsonb(old);end if;
 if tg_table_name='user_moderation_profiles' then
  if n->>'status' in ('suspended','blocked','restricted') and n->>'status' is distinct from o->>'status' then
   perform private.ll_enqueue_customer_email((n->>'user_id')::uuid,'account-restriction-or-suspension',(n->>'user_id')||':'||coalesce(n->>'last_action_at',now()::text),jsonb_build_object('status',n->>'status'));end if;
 elsif tg_table_name='loadlink_account_devices' then
  if exists(select 1 from public.loadlink_account_devices d where d.user_id=new.user_id and d.id<>new.id and d.first_seen<new.first_seen) then
   perform private.ll_enqueue_customer_email(new.user_id,'new-sign-in-security-alert',new.id::text,jsonb_build_object('event_date',to_char(new.first_seen at time zone 'Africa/Johannesburg','DD Mon YYYY HH24:MI')));end if;
 elsif tg_table_name='job_closures' then
  if n->>'outcome'='completed' then
   select * into j from public.job_listings where id=(n->>'listing_id')::uuid;
   if found and j.listing_kind in ('job','contract') then
    perform private.ll_enqueue_customer_email(j.user_id,'job-or-contract-completion',j.id::text,jsonb_build_object('listing_title',j.title,'status','completed'));
    for rec in select distinct a.transporter_user_id as uid from public.job_offer_awards a where a.listing_id=j.id and a.transporter_confirmed_at is not null loop
     perform private.ll_enqueue_customer_email(rec.uid,'job-or-contract-completion',j.id::text,jsonb_build_object('listing_title',j.title,'status','completed'));
    end loop;
   end if;
  end if;
 elsif tg_table_name='job_listings' then
  if new.listing_kind in ('job','contract') and new.status='cancelled' and old.status is distinct from new.status then
   for rec in select new.user_id as uid union select a.transporter_user_id from public.job_offer_awards a where a.listing_id=new.id and a.transporter_confirmed_at is not null union select i.applicant_user_id from public.job_interests i where i.listing_id=new.id and i.status not in ('withdrawn','rejected') loop
    perform private.ll_enqueue_customer_email(rec.uid,'job-or-contract-cancelled',new.id::text,jsonb_build_object('listing_title',new.title,'status','cancelled'));
   end loop;
  end if;
 end if;
 return new;
exception when others then raise warning 'Routine customer email capture failed: % %',tg_table_name,sqlstate;return new;
end $$;
revoke all on function private.ll_capture_additional_routine_events() from public,anon,authenticated;
drop trigger if exists ll_capture_additional_routine_events on public.user_moderation_profiles;
create trigger ll_capture_additional_routine_events after insert or update of status on public.user_moderation_profiles for each row execute function private.ll_capture_additional_routine_events();
drop trigger if exists ll_capture_additional_routine_events on public.loadlink_account_devices;
create trigger ll_capture_additional_routine_events after insert on public.loadlink_account_devices for each row execute function private.ll_capture_additional_routine_events();
drop trigger if exists ll_capture_additional_routine_events on public.job_closures;
create trigger ll_capture_additional_routine_events after insert on public.job_closures for each row execute function private.ll_capture_additional_routine_events();
drop trigger if exists ll_capture_additional_routine_events on public.job_listings;
create trigger ll_capture_additional_routine_events after update of status on public.job_listings for each row execute function private.ll_capture_additional_routine_events();

-- A financial decision is not a payment-provider refund. Record it separately.
create table if not exists public.loadlink_refund_reviews (
 case_id uuid primary key references public.support_tickets(id) on delete restrict,
 payment_id uuid not null references public.admin_payments(id) on delete restrict,
 decision text not null check(decision in ('approved','declined')),
 reason text not null,
 decided_by uuid not null references auth.users(id) on delete restrict,
 decided_at timestamptz not null default now()
);
alter table public.loadlink_refund_reviews enable row level security;
revoke all on public.loadlink_refund_reviews from public,anon,authenticated;
grant select,insert on public.loadlink_refund_reviews to service_role;
create or replace function public.loadlink_admin_record_refund_decision(p_case_id uuid,p_actor uuid,p_decision text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; p public.admin_payments%rowtype; msg text;
begin
 if not exists(select 1 from public.admin_users a where a.user_id=p_actor and a.is_active and coalesce(a.employment_status,'active')='active' and a.role in ('owner','admin','finance')) then raise exception 'FORBIDDEN';end if;
 if p_decision not in ('approved','declined') or length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>2000 then raise exception 'Provide a decision and a clear customer-facing explanation.';end if;
 select * into t from public.support_tickets where id=p_case_id and related_entity_type='refund_request' for update;
 if not found or t.status in ('resolved','closed','cancelled') then raise exception 'This refund case is no longer open.';end if;
 if t.related_entity_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'Invalid payment reference.';end if;
 select * into p from public.admin_payments where id=t.related_entity_id::uuid and user_id=t.requester_user_id;
 if not found then raise exception 'The payment could not be verified.';end if;
 if p_decision='approved' and (p.status<>'paid' or p.refunded_at is not null) then raise exception 'Payment is not verified or has already been refunded.';end if;
 insert into public.loadlink_refund_reviews(case_id,payment_id,decision,reason,decided_by) values(t.id,p.id,p_decision,trim(p_reason),p_actor);
 msg:=case when p_decision='approved' then 'Your refund review has been approved. This is a decision, not confirmation that funds have been returned. We will update you after payment processing.' else 'Your change-of-mind refund request has been declined. If you believe another consumer right applies, contact LoadLink support for review.' end||E'\n\n'||trim(p_reason);
 insert into public.support_case_messages(ticket_id,author_user_id,author_kind,visibility,body) values(t.id,p_actor,'agent','customer',msg);
 update public.support_tickets set status='resolved',resolved_at=now(),updated_at=now(),last_agent_message_at=now() where id=t.id;
 return jsonb_build_object('ok',true,'case_id',t.id,'decision',p_decision);
end $$;
revoke all on function public.loadlink_admin_record_refund_decision(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.loadlink_admin_record_refund_decision(uuid,uuid,text,text) to service_role;

-- Dedicated destinations for authenticated recipients; no arbitrary URLs or private staff notes.
create or replace function public.loadlink_my_email_event(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e public.loadlink_customer_email_outbox%rowtype; target uuid; dest text; current jsonb:='{}'; r record; kind text; u uuid:=auth.uid();
begin
 if u is null then return null; end if;
 select * into e from public.loadlink_customer_email_outbox where id=p_id and user_id=u and source='transactional';
 if not found then return null; end if;
 target:=coalesce(e.entity_id,substring(e.event_key from '([a-fA-F0-9]{8}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{4}-[a-fA-F0-9]{12})')::uuid);
 kind:=e.template_key;
 -- The outbox belongs to this user; every linked live record is also checked for ownership.
 if kind like 'listing-%' then
   if exists(select 1 from public.job_listings where id=target and user_id=u) then dest:='/submissions/'||target;
   elsif exists(select 1 from public.driver_vacancies where id=target and user_id=u) then dest:='/jobs/driver/'||target;
   else dest:='/my-posts'; end if;
 elsif kind like 'application-%' or kind='new-application-received' then
   select a.vacancy_id,a.status,v.title into r from public.driver_vacancy_applications a join public.driver_vacancies v on v.id=a.vacancy_id where a.id=target and (a.driver_user_id=u or v.user_id=u);
   if found then dest:='/jobs/driver/'||r.vacancy_id;current:=jsonb_build_object('status',r.status,'listing_title',r.title);else dest:='/jobs?category=professional-driver';end if;
 elsif kind like 'support-case-%' or kind in ('refund-request-received','refund-decision','account-closure-request') then
   if exists(select 1 from public.support_tickets where id=target and requester_user_id=u) then dest:='/support/cases?case='||target;else dest:='/support/cases';end if;
 elsif kind like 'payment%' or kind='refund-processed' then
   select p.reference,p.amount_cents,p.currency,p.status,p.description into r from public.admin_payments p where p.user_id=u and (p.id=target or p.reference=e.details->>'reference' or p.id::text=e.details->>'reference') order by (p.id=target) desc,p.created_at desc limit 1;
   if found then current:=jsonb_build_object('reference',r.reference,'amount_cents',r.amount_cents,'currency',r.currency,'status',r.status,'description',r.description);end if;
   -- The detail page shows the exact payment and current status, not a generic payment confirmation.
 elsif kind in ('package-activated-or-renewed','package-cancelled-or-expired','renewal-reminder') then
   select s.plan_code,s.status,s.renews_at,s.current_period_end into r from public.user_subscriptions s where s.id=target and s.user_id=u;
   if found then current:=jsonb_build_object('plan',r.plan_code,'status',r.status,'renewal_date',coalesce(r.renews_at,r.current_period_end));end if;
 elsif kind='quote-ready' then
   select q.quote_number,q.status,q.total_amount,q.expires_at into r from public.dealership_quotes q join public.dealership_leads l on l.id=q.lead_id where q.id=target and l.customer_user_id=u and q.status<>'draft';
   if found then current:=jsonb_build_object('reference',r.quote_number,'status',r.status,'total',r.total_amount,'expiry_date',r.expires_at);end if;
 elsif kind in ('appointment-confirmed','appointment-changed-or-cancelled') then
   select a.status,a.starts_at,a.location,a.appointment_type into r from public.dealership_appointments a join public.dealership_leads l on l.id=a.lead_id join public.dealership_profiles d on d.id=l.dealership_id where a.id=target and (l.customer_user_id=u or d.owner_user_id=u);
   if found then current:=jsonb_build_object('status',r.status,'appointment_time',r.starts_at,'location',r.location,'appointment_type',r.appointment_type);end if;
 elsif kind in ('trade-in-request-received','trade-in-decision-or-offer') then
   select t.status,t.brand,t.model,t.year into r from public.dealership_trade_ins t join public.dealership_leads l on l.id=t.lead_id where t.id=target and l.customer_user_id=u;
   if found then current:=jsonb_build_object('status',r.status,'vehicle',concat_ws(' ',r.year,r.brand,r.model));end if;
 elsif kind='new-dealership-or-vehicle-enquiry' then
   select l.status,j.title into r from public.dealership_leads l join public.dealership_profiles d on d.id=l.dealership_id left join public.job_listings j on j.id=l.listing_id where l.id=target and d.owner_user_id=u;
   if found then current:=jsonb_build_object('status',r.status,'listing_title',r.title);end if;
 elsif kind like 'report-%' then
   select status,category into r from public.user_reports where id=target and reporter_user_id=u;
   if found then current:=jsonb_build_object('status',r.status,'category',r.category);end if;
 elsif kind like 'verification-%' then
   if e.details->>'profile_type'='driver' then dest:='/driver-profile';
   elsif e.details->>'profile_type'='vehicle' then
     select listing_id into target from public.vehicle_verifications where id=target and user_id=u;
     dest:=case when target is not null then '/submissions/'||target else '/verification-status' end;
   elsif e.details->>'profile_type'='dealership' then dest:='/dealer';
   else dest:='/verification-status';end if;
 elsif kind in ('welcome-to-loadlink','profile-completion-reminder') then dest:='/complete-profile';
 elsif kind='verification-expiry-reminder' then dest:='/driver-profile';
 elsif kind in ('new-sign-in-security-alert','account-restriction-or-suspension') then dest:='/account/activity';
 elsif kind='unread-message-reminder' then dest:='/messages';
 elsif kind in ('job-or-contract-completion','job-or-contract-cancelled') then
   select j.title,j.status into r from public.job_listings j where j.id=target and (j.user_id=u or exists(select 1 from public.job_offer_awards a where a.listing_id=j.id and a.transporter_user_id=u and a.transporter_confirmed_at is not null) or exists(select 1 from public.job_interests i where i.listing_id=j.id and i.applicant_user_id=u));
   if found then current:=jsonb_build_object('listing_title',r.title,'status',case when kind='job-or-contract-completion' then 'completed' else 'cancelled' end);end if;

 end if;
 return jsonb_build_object('template_key',kind,'created_at',e.created_at,'destination',dest,
  'details',jsonb_strip_nulls(jsonb_build_object('listing_title',e.details->>'listing_title','reference',e.details->>'reference','ticket_number',e.details->>'ticket_number','status',e.details->>'status','amount_cents',e.details->'amountCents','currency',e.details->>'currency','refund_amount_cents',e.details->'refund_amount_cents','plan',e.details->>'plan','appointment_time',e.details->>'appointment_time','expiry_date',e.details->>'expiry_date','renewal_date',e.details->>'renewal_date')),'current',jsonb_strip_nulls(current));
end $$;
revoke all on function public.loadlink_my_email_event(uuid) from public,anon,authenticated;
grant execute on function public.loadlink_my_email_event(uuid) to authenticated;

