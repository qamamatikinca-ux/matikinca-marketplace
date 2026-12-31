-- Customer email dispatch cadence. Push notification tables and jobs are untouched.
alter table public.loadlink_customer_email_outbox add column attempt_count integer not null default 0, add column next_attempt_at timestamptz not null default now();
create index ll_email_cadence_idx on public.loadlink_customer_email_outbox(user_id,source,status,updated_at desc);
create table public.loadlink_customer_email_health (
 id boolean primary key default true check(id), last_run_at timestamptz, last_run_status text, last_processed integer not null default 0,
 test_started_at timestamptz, test_finished_at timestamptz, test_status text, test_message_id text
);
insert into public.loadlink_customer_email_health(id) values(true);
alter table public.loadlink_customer_email_health enable row level security;
revoke all on public.loadlink_customer_email_health from public,anon,authenticated;
grant all on public.loadlink_customer_email_health to service_role;

create function public.loadlink_queue_automatic_promotions() returns void language sql security definer set search_path='' as $$
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,category,details)
 select 'auto-promotion:'||p.user_id||':'||date_trunc('week',now() at time zone 'Africa/Johannesburg')::date,p.user_id,
 case
 when mod(extract(week from now() at time zone 'Africa/Johannesburg')::int,3)=0 then 'marketplace-product-update'
 when mod(extract(week from now() at time zone 'Africa/Johannesburg')::int,3)=1 then
 case when p.driver_jobs then 'driver-recruitment-campaign' when p.jobs or p.contracts then 'transporter-introduction'
 else 'listing-improvement-tips' end
 else 'industry-opportunity-digest' end,
 'marketing','marketing','{}'::jsonb
 from public.loadlink_email_preferences p
 join auth.users u on u.id=p.user_id and u.email_confirmed_at is not null and u.email is not null
 where p.marketing and p.marketing_since<=now()-interval '2 days'
 and extract(hour from now() at time zone 'Africa/Johannesburg') between 9 and 16
 and not exists(select 1 from public.loadlink_customer_email_outbox o where o.user_id=p.user_id and o.source='marketing' and
   (o.status in ('queued','sending') or o.created_at>now()-interval '7 days' or (o.status in ('sent','unknown') and o.updated_at>now()-interval '7 days')))
 on conflict(event_key) do nothing
$$;
revoke all on function public.loadlink_queue_automatic_promotions() from public,anon,authenticated;
grant execute on function public.loadlink_queue_automatic_promotions() to service_role;

-- Financial delivery checks are based on the linked account and verified provider evidence.
create function private.ll_customer_payment_evidence(p_id uuid,p_kind text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.admin_payments p where p.id=p_id and p.user_id is not null and
 case p_kind
 when 'payment_pending' then p.status='pending' and nullif(p.proof_path,'') is null
 when 'payment_proof_received' then p.status='pending' and nullif(p.proof_path,'') is not null
 when 'payment-received-review' then p.status='received_pending_review' and p.provider<>'manual' and p.paid_at is not null and p.settled_at is not null and p.reconciliation_status in ('matched','reconciled') and exists(select 1 from public.admin_payment_events e where e.payment_id=p.id and e.signature_verified and e.provider=p.provider and e.event_type='charge.success')
 when 'payment_receipt' then p.status='paid' and p.provider<>'manual' and (p.paid_at is not null or p.settled_at is not null) and p.reconciliation_status in ('matched','reconciled') and exists(select 1 from public.admin_payment_events e where e.payment_id=p.id and e.signature_verified and e.provider=p.provider and e.event_type in ('charge.success','payment.succeeded','payment.success','payment.paid'))
 when 'payment-failure' then p.status='failed' and p.provider<>'manual' and exists(select 1 from public.admin_payment_events e where e.payment_id=p.id and e.signature_verified and e.provider=p.provider and e.event_type in ('charge.failed','payment.failed','invoice.payment_failed'))
 else false end)
$$;
revoke all on function private.ll_customer_payment_evidence(uuid,text) from public,anon,authenticated;

create function private.ll_queue_financial_email(p_id uuid,p_key text) returns void language plpgsql security definer set search_path='' as $$
declare p public.admin_payments%rowtype;
begin
 if not private.ll_customer_payment_evidence(p_id,p_key) then return; end if;
 select * into p from public.admin_payments where id=p_id;
 perform pg_advisory_xact_lock(hashtextextended('ll-financial-email:'||p_key||':'||p_id,0));
 if exists(select 1 from public.loadlink_marketing_send_log m where m.template_key=p_key and m.context_id=p_id and m.status in ('sent','sending','unknown')) then return; end if;
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'finance:'||p_key||':'||p_id,p.user_id,p_key,'transactional','admin_payment',p_id,
 jsonb_build_object('reference',coalesce(nullif(p.reference,''),p.id::text),'amountCents',p.amount_cents,'currency',coalesce(p.currency,'ZAR'),'description',coalesce(p.description,'LoadLink payment'))
 where exists(select 1 from auth.users u where u.id=p.user_id and u.email_confirmed_at is not null and u.email is not null)
 on conflict(event_key) do nothing;
end $$;
revoke all on function private.ll_queue_financial_email(uuid,text) from public,anon,authenticated;

-- Legacy manual sends use the same reservation lock as the event enqueue.
create function private.ll_prevent_duplicate_financial_email() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.template_key in ('payment_pending','payment_proof_received','payment_receipt') and new.context_id is not null and new.status='sending' then
 perform pg_advisory_xact_lock(hashtextextended('ll-financial-email:'||new.template_key||':'||new.context_id,0));
 if exists(select 1 from public.loadlink_customer_email_outbox o where o.template_key=new.template_key and o.entity_source='admin_payment' and o.entity_id=new.context_id and o.status in ('queued','sending','sent','unknown')) or
 exists(select 1 from public.loadlink_marketing_send_log m where m.template_key=new.template_key and m.context_id=new.context_id and m.status in ('sending','sent','unknown')) then
 raise exception 'This financial email is already queued, sent or has an unconfirmed delivery outcome.' using errcode='23505';
 end if;
 end if;return new;
end $$;
revoke all on function private.ll_prevent_duplicate_financial_email() from public,anon,authenticated;
create trigger ll_manual_finance_duplicate_guard before insert on public.loadlink_marketing_send_log for each row execute function private.ll_prevent_duplicate_financial_email();

-- Strict per-account SAST calendar-day cap, and at least 4 hours between opportunities.
-- The advisory lock makes reservations atomic even if two scheduler runs overlap.
create or replace function public.loadlink_claim_customer_email(p_limit integer default 4)
returns table(id uuid,user_id uuid,template_key text,details jsonb,source text,category text,recipient_email text,first_name text)
language plpgsql security definer set search_path='' as $$
declare day_start timestamptz:=date_trunc('day',now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
 local_hour int:=extract(hour from now() at time zone 'Africa/Johannesburg');
begin
 if not exists(select 1 from public.loadlink_customer_email_settings s where s.enabled) then return; end if;
 if not pg_try_advisory_xact_lock(hashtextextended('loadlink-customer-email-claim-v2',0)) then return; end if;
 update public.loadlink_customer_email_outbox o set status='unknown',error_code='SEND_INTERRUPTED',updated_at=now() where o.status='sending' and o.updated_at<now()-interval '10 minutes';
 update public.loadlink_customer_email_outbox o set status='skipped',error_code='NO_LONGER_ELIGIBLE',updated_at=now()
 where o.status='queued' and (
 not exists(select 1 from auth.users u where u.id=o.user_id and u.email_confirmed_at is not null and u.email is not null)
 or (o.source<>'transactional' and not exists(select 1 from public.loadlink_email_preferences p where p.user_id=o.user_id and case o.category when 'jobs' then p.jobs and p.jobs_since<=o.created_at when 'contracts' then p.contracts and p.contracts_since<=o.created_at when 'driver_jobs' then p.driver_jobs and p.driver_jobs_since<=o.created_at when 'marketing' then p.marketing and p.marketing_since<=o.created_at else false end))
 or (o.source='opportunity' and (not private.ll_email_live(o.entity_source,o.entity_id) or o.created_at<now()-interval '24 hours'))
 or (o.source='marketing' and o.created_at<now()-interval '14 days')
 or (o.entity_source='admin_payment' and not private.ll_customer_payment_evidence(o.entity_id,o.template_key))
 );
 return query
 with candidates as (
 select o.id,o.source,o.created_at,row_number() over(partition by o.user_id,o.source order by o.created_at desc,o.id) as rn
 from public.loadlink_customer_email_outbox o
 where o.status='queued' and o.next_attempt_at<=now()
 and (
 o.source='transactional'
 or (o.source='opportunity' and local_hour between 8 and 19
 and (select count(*) from public.loadlink_customer_email_outbox z where z.user_id=o.user_id and z.source='opportunity' and z.status in ('sending','sent','unknown') and z.updated_at>=day_start)<2
 and not exists(select 1 from public.loadlink_customer_email_outbox z where z.user_id=o.user_id and z.source='opportunity' and z.status in ('sending','sent','unknown') and z.updated_at>now()-interval '4 hours'))
 or (o.source='marketing' and local_hour between 9 and 16
 and not exists(select 1 from public.loadlink_customer_email_outbox z where z.user_id=o.user_id and z.source='marketing' and z.status in ('sending','sent','unknown') and z.updated_at>now()-interval '7 days'))
 )
 and (o.source='transactional' or (select count(*) from public.loadlink_customer_email_outbox z where z.source<>'transactional' and z.status in ('sending','sent','unknown') and z.updated_at>=day_start)<100)
 ),next_rows as (
 select o.id from public.loadlink_customer_email_outbox o join candidates c on c.id=o.id
 where c.source='transactional' or c.rn=1
 order by case c.source when 'transactional' then 0 when 'opportunity' then 1 else 2 end,
 case when c.source='transactional' then c.created_at end asc,c.created_at desc
 limit greatest(0,least(p_limit,4,150-(select count(*)::int from public.loadlink_customer_email_outbox z where z.status in ('sent','sending','unknown') and z.updated_at>=day_start))) for update of o skip locked
 ),claimed as (update public.loadlink_customer_email_outbox o set status='sending',updated_at=now(),attempt_count=o.attempt_count+1 from next_rows n where o.id=n.id returning o.*)
 select c.id,c.user_id,c.template_key,c.details,c.source,c.category,u.email::text,coalesce(split_part(p.full_name,' ',1),'')::text from claimed c join auth.users u on u.id=c.user_id left join public.profiles p on p.id=c.user_id;
end $$;
revoke all on function public.loadlink_claim_customer_email(integer) from public,anon,authenticated;
grant execute on function public.loadlink_claim_customer_email(integer) to service_role;

-- Customer can request review of their own paid payment, not initiate a financial refund.
create function public.loadlink_refund_eligible_payments() returns table(payment_id uuid,reference text,amount_cents bigint,currency text,status text)
language sql security definer set search_path='' as $$
 select p.id,coalesce(nullif(p.reference,''),p.id::text),p.amount_cents,p.currency,p.status
 from public.admin_payments p where auth.uid() is not null and p.user_id=auth.uid() and p.status in ('paid','received_pending_review') and p.amount_cents>0 order by p.created_at desc limit 60
$$;
revoke all on function public.loadlink_refund_eligible_payments() from public,anon;
grant execute on function public.loadlink_refund_eligible_payments() to authenticated;
create function public.loadlink_request_refund_review(p_payment_id uuid,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); p public.admin_payments%rowtype; t public.support_tickets%rowtype;
begin
 if u is null then raise exception 'Sign in first'; end if;
 if length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>2000 then raise exception 'Provide a reason between 10 and 2000 characters'; end if;
 select * into p from public.admin_payments where id=p_payment_id and user_id=u and status in ('paid','received_pending_review') and amount_cents>0;
 if not found then raise exception 'Payment is not eligible or does not belong to your account'; end if;
 perform pg_advisory_xact_lock(hashtextextended('ll-refund-request:'||p_payment_id,0));
 select * into t from public.support_tickets where requester_user_id=u and related_entity_type='refund_request' and related_entity_id=p_payment_id::text and status not in ('closed','resolved','cancelled') order by created_at desc limit 1;
 if found then return jsonb_build_object('ticket_number',t.ticket_number,'duplicate',true); end if;
 perform public.loadlink_enforce_rate_limit('refund:request',3,3600);
 insert into public.support_tickets(requester_user_id,subject,description,related_entity_type,related_entity_id,status,priority,channel,department)
 values(u,'Refund request',trim(p_reason),'refund_request',p_payment_id::text,'open','normal','web','customer_support') returning * into t;
 return jsonb_build_object('ticket_number',t.ticket_number,'duplicate',false);
end $$;
revoke all on function public.loadlink_request_refund_review(uuid,text) from public,anon;
grant execute on function public.loadlink_request_refund_review(uuid,text) to authenticated;

create function private.ll_capture_financial_email() returns trigger language plpgsql security definer set search_path='' as $$
declare p_id uuid; p public.admin_payments%rowtype; d jsonb;
begin
 if tg_table_name='admin_payments' then p_id:=new.id;
 elsif tg_table_name='admin_payment_events' then
  if not new.signature_verified or new.payment_id is null then return new; end if;
  p_id:=new.payment_id;
  if new.event_type='refund.processed' and new.provider='paystack' and new.payload->>'verified_refund_id' is not null then
    select * into p from public.admin_payments where id=p_id and provider='paystack';
    if found and p.user_id is not null then
      perform private.ll_enqueue_customer_email(p.user_id,'refund-processed',new.provider_event_id,jsonb_build_object('reference',coalesce(nullif(p.reference,''),p.id::text),'refund_amount_cents',new.payload->>'amount_cents','currency',new.payload->>'currency'));
    end if;
  end if;
 end if;
 if p_id is not null then
 perform private.ll_queue_financial_email(p_id,'payment_pending');
 perform private.ll_queue_financial_email(p_id,'payment_proof_received');
 perform private.ll_queue_financial_email(p_id,'payment-received-review');
 perform private.ll_queue_financial_email(p_id,'payment_receipt');
 perform private.ll_queue_financial_email(p_id,'payment-failure');
 end if;
 return new;
exception when others then raise warning 'Customer finance email capture failed: %',sqlstate; return new;
end $$;
revoke all on function private.ll_capture_financial_email() from public,anon,authenticated;
create trigger ll_finance_email_payment after insert or update of status,paid_at,settled_at,proof_path,reconciliation_status on public.admin_payments for each row execute function private.ll_capture_financial_email();
create trigger ll_finance_email_event after insert or update of payment_id,signature_verified on public.admin_payment_events for each row execute function private.ll_capture_financial_email();

create or replace function private.ll_capture_customer_email() returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb:=to_jsonb(new); o jsonb:='{}'; k text; d jsonb; owner uuid; reference text; s text;
begin
 if tg_op='UPDATE' then o:=to_jsonb(old); end if;
 reference:=coalesce(n->>'id',n->>'user_id'); s:=n->>'status';
 if tg_table_name in ('job_listings','driver_vacancies') then
 owner:=(n->>'user_id')::uuid;
 d:=jsonb_build_object('listing_title',coalesce(n->>'title','Your listing'));
 if n->>'moderation_status'='pending' and (tg_op='INSERT' or o->>'moderation_status' is distinct from n->>'moderation_status') then k:='listing-submitted';
 elsif n->>'moderation_status'='approved' and private.ll_email_live(case when tg_table_name='driver_vacancies' then 'driver_vacancy' else 'job_listing' end,(n->>'id')::uuid) and (tg_op='INSERT' or o->>'moderation_status' is distinct from n->>'moderation_status' or o->>'lifecycle_status' is distinct from n->>'lifecycle_status' or o->>'status' is distinct from s) then k:='listing-published';
 elsif n->>'moderation_status' in ('rejected','changes_required') and o->>'moderation_status' is distinct from n->>'moderation_status' then k:='listing-action-required';
 elsif (s in ('closed','filled','cancelled') or n->>'lifecycle_status'='expired') and (o->>'status' is distinct from s or o->>'lifecycle_status' is distinct from n->>'lifecycle_status') then k:='listing-expired-or-closed'; end if;
 elsif tg_table_name='driver_profiles' then
 owner:=(n->>'user_id')::uuid; d:=jsonb_build_object('profile_type','driver');
 if o->>'status' is distinct from s then k:=case s when 'pending' then 'verification-received' when 'approved' then 'verification-approved' when 'rejected' then 'verification-action-required' else null end; end if;
 elsif tg_table_name='driver_vacancy_applications' then
 owner:=(n->>'driver_user_id')::uuid; 
 select jsonb_build_object('listing_title',v.title) into d from public.driver_vacancies v where v.id=(n->>'vacancy_id')::uuid;
 if tg_op='INSERT' and s='submitted' then
 k:='application-confirmation';
 perform private.ll_enqueue_customer_email((select v.user_id from public.driver_vacancies v where v.id=(n->>'vacancy_id')::uuid),'new-application-received',reference,d);
 elsif o->>'status' is distinct from s then k:=case s when 'shortlisted' then 'application-shortlisted' when 'accepted' then 'application-accepted' when 'unsuccessful' then 'application-unsuccessful' when 'withdrawn' then 'application-withdrawn' else null end; end if;
 if k='application-withdrawn' then perform private.ll_enqueue_customer_email((select v.user_id from public.driver_vacancies v where v.id=(n->>'vacancy_id')::uuid),k,reference,d); end if;
 elsif tg_table_name='support_tickets' then
 owner:=(n->>'requester_user_id')::uuid; d:=jsonb_build_object('ticket_number',n->>'ticket_number','status',s);
 if n->>'related_entity_type'='refund_request' then
  select jsonb_build_object('reference',coalesce(nullif(p.reference,''),p.id::text),'ticket_number',n->>'ticket_number','status',s) into d from public.admin_payments p where p.id::text=n->>'related_entity_id' and p.user_id=owner;
  if d is not null then
   if tg_op='INSERT' then k:='refund-request-received';
   elsif s in ('resolved','closed') and o->>'status' is distinct from s then k:='refund-decision'; end if;
  else
   d:=jsonb_build_object('ticket_number',n->>'ticket_number','status',s);
   if tg_op='INSERT' then k:='support-case-received'; elsif s in ('resolved','closed') and o->>'status' is distinct from s then k:='support-case-resolved'; end if;
  end if;
 elsif n->>'related_entity_type'='account_deletion' and tg_op='INSERT' then k:='account-closure-request';
 elsif tg_op='INSERT' then k:='support-case-received'; elsif s in ('resolved','closed') and o->>'status' is distinct from s then k:='support-case-resolved'; end if;
 elsif tg_table_name='user_subscriptions' then
 owner:=(n->>'user_id')::uuid; d:=jsonb_build_object('plan',n->>'plan_code','status',s);
 if s='active' and o->>'status' is distinct from s then k:='package-activated-or-renewed'; elsif s in ('cancelled','expired','suspended') and o->>'status' is distinct from s then k:='package-cancelled-or-expired'; end if;
 end if;
 if k is not null and owner is not null and d is not null then perform private.ll_enqueue_customer_email(owner,k,reference,d); end if;
 return new;
exception when others then
 -- Notification failures cannot block customer actions; surface SQLSTATE in database logs without PII.
 raise warning 'LoadLink email capture failed: % (%)',tg_table_name,sqlstate; return new;
end $$;
-- Other real customer events. Never email internal notes, identity docs or private message content.
create function private.ll_capture_additional_customer_email() returns trigger language plpgsql security definer set search_path='' as $$
declare n jsonb:=to_jsonb(new); o jsonb:='{}'; k text; d jsonb; u uuid; ref text; s text; lead record; title text; label text;
begin
 if tg_op='UPDATE' then o:=to_jsonb(old); end if;
 ref:=coalesce(n->>'id',n->>'user_id');s:=n->>'status';
 if tg_table_name='profiles' then
  if n->>'onboarding_complete'='true' and o->>'onboarding_complete' is distinct from 'true' then u:=(n->>'id')::uuid;k:='welcome-to-loadlink';d:='{}'; end if;
 elsif tg_table_name in ('verification_requests','vehicle_verifications','dealership_verification') then
  u:=coalesce(n->>'user_id',n->>'applicant_user_id')::uuid;
  label:=case tg_table_name when 'verification_requests' then 'account' when 'vehicle_verifications' then 'vehicle' else 'dealership' end;
  ref:=label||':'||ref;d:=jsonb_build_object('profile_type',label);
  if o->>'status' is distinct from s then
    if s='pending' then k:='verification-received';elsif s in ('verified','approved') then k:='verification-approved';elsif s in ('more_information_required','rejected') then k:='verification-action-required';end if;
  end if;
 elsif tg_table_name='user_reports' then
  u:=(n->>'reporter_user_id')::uuid;d:=jsonb_build_object('reference',left(ref,12));
  if tg_op='INSERT' then k:='report-received';elsif o->>'status' is distinct from s and s in ('resolved','dismissed') then k:='report-outcome';end if;
 elsif tg_table_name='dealership_leads' and tg_op='INSERT' then
  select owner_user_id into u from public.dealership_profiles where id=(n->>'dealership_id')::uuid;
  select l.title into title from public.job_listings l where l.id=(n->>'listing_id')::uuid;
  d:=jsonb_build_object('listing_title',coalesce(title,'your dealership'));k:='new-dealership-or-vehicle-enquiry';
 elsif tg_table_name in ('dealership_quotes','dealership_appointments','dealership_trade_ins') then
  select l.customer_user_id,l.dealership_id,l.listing_id into lead from public.dealership_leads l where l.id=(n->>'lead_id')::uuid;
  u:=lead.customer_user_id;
  select j.title into title from public.job_listings j where j.id=lead.listing_id;
  if tg_table_name='dealership_quotes' then
   if s='sent' and n->>'sent_at' is not null and o->>'status' is distinct from s then k:='quote-ready';d:=jsonb_build_object('reference',coalesce(nullif(n->>'quote_number',''),left(ref,12)));end if;
  elsif tg_table_name='dealership_appointments' then
   d:=jsonb_build_object('listing_title',coalesce(title,'your dealership enquiry'),'appointment_time',to_char((n->>'starts_at')::timestamptz at time zone 'Africa/Johannesburg','DD Mon YYYY HH24:MI')||' SAST');
   if tg_op='INSERT' and s='scheduled' and d->>'appointment_time' is not null then k:='appointment-confirmed';
   elsif tg_op='UPDATE' and ((s='cancelled' and o->>'status' is distinct from s) or (s='scheduled' and n->>'starts_at' is distinct from o->>'starts_at')) then k:='appointment-changed-or-cancelled';ref:=ref||':'||coalesce(n->>'updated_at',s);
   end if;
   if k is not null then perform private.ll_enqueue_customer_email((select owner_user_id from public.dealership_profiles where id=lead.dealership_id),k,ref,d); end if;
  elsif tg_table_name='dealership_trade_ins' then
   d:=jsonb_build_object('reference',left(ref,12));
   if tg_op='INSERT' then k:='trade-in-request-received';elsif s in ('valued','accepted','declined','reviewing') and o->>'status' is distinct from s then k:='trade-in-decision-or-offer';ref:=ref||':'||s; end if;
  end if;
 end if;
 if k is not null and u is not null and d is not null then perform private.ll_enqueue_customer_email(u,k,ref,d);end if;
 return new;
exception when others then raise warning 'Additional customer email capture failed: % (%)',tg_table_name,sqlstate;return new;
end $$;
revoke all on function private.ll_capture_additional_customer_email() from public,anon,authenticated;
do $$ declare t text;begin foreach t in array array['profiles','verification_requests','vehicle_verifications','dealership_verification','user_reports','dealership_leads','dealership_quotes','dealership_appointments','dealership_trade_ins'] loop
 execute format('create trigger ll_capture_additional_customer_email after insert or update on public.%I for each row execute function private.ll_capture_additional_customer_email()',t);
end loop;end $$;
-- New template keys are not sent until the matching worker deployment is ready.
update public.loadlink_customer_email_settings set enabled=false where id=true;
