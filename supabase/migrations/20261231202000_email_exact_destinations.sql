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
 elsif kind='welcome-to-loadlink' then dest:='/complete-profile';
 end if;
 return jsonb_build_object('template_key',kind,'created_at',e.created_at,'destination',dest,
  'details',jsonb_strip_nulls(jsonb_build_object('listing_title',e.details->>'listing_title','reference',e.details->>'reference','ticket_number',e.details->>'ticket_number','status',e.details->>'status','amount_cents',e.details->'amountCents','currency',e.details->>'currency','refund_amount_cents',e.details->'refund_amount_cents','plan',e.details->>'plan','appointment_time',e.details->>'appointment_time','expiry_date',e.details->>'expiry_date','renewal_date',e.details->>'renewal_date')),'current',jsonb_strip_nulls(current));
end $$;
revoke all on function public.loadlink_my_email_event(uuid) from public,anon,authenticated;
grant execute on function public.loadlink_my_email_event(uuid) to authenticated;

-- These two routine reminders use actual dates and immutable per-cycle deduplication.
create or replace function public.loadlink_queue_customer_email_reminders() returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'listing-expiring:'||l.id||':'||extract(epoch from l.expires_at)::bigint||':'||l.user_id,l.user_id,'listing-expiring','transactional','job_listing',l.id,
 jsonb_build_object('listing_title',coalesce(l.title,'Your listing'),'expiry_date',to_char(l.expires_at at time zone 'Africa/Johannesburg','DD Mon YYYY'))
 from public.job_listings l join auth.users u on u.id=l.user_id and u.email_confirmed_at is not null and u.email is not null
 where l.expires_at>now() and l.expires_at<=now()+interval '7 days' and private.ll_email_live('job_listing',l.id)
 on conflict(event_key) do nothing;
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,entity_source,entity_id,details)
 select 'renewal-reminder:'||s.id||':'||extract(epoch from coalesce(s.renews_at,s.current_period_end))::bigint||':'||s.user_id,s.user_id,'renewal-reminder','transactional','subscription',s.id,
 jsonb_build_object('plan',s.plan_code,'renewal_date',to_char(coalesce(s.renews_at,s.current_period_end) at time zone 'Africa/Johannesburg','DD Mon YYYY'))
 from public.user_subscriptions s join auth.users u on u.id=s.user_id and u.email_confirmed_at is not null and u.email is not null
 where s.status='active' and coalesce(s.renews_at,s.current_period_end)>now() and coalesce(s.renews_at,s.current_period_end)<=now()+interval '7 days'
 on conflict(event_key) do nothing;
 -- Suppress changed or outdated reminders before claiming, including after renewal/closure.
 update public.loadlink_customer_email_outbox o set status='skipped',error_code='REMINDER_NO_LONGER_ELIGIBLE',updated_at=now()
 where o.status='queued' and ((o.template_key='listing-expiring' and not exists(select 1 from public.job_listings l where l.id=o.entity_id and private.ll_email_live('job_listing',l.id) and l.expires_at>now() and to_char(l.expires_at at time zone 'Africa/Johannesburg','DD Mon YYYY')=o.details->>'expiry_date'))
 or (o.template_key='renewal-reminder' and not exists(select 1 from public.user_subscriptions s where s.id=o.entity_id and s.status='active' and coalesce(s.renews_at,s.current_period_end)>now() and to_char(coalesce(s.renews_at,s.current_period_end) at time zone 'Africa/Johannesburg','DD Mon YYYY')=o.details->>'renewal_date')));
end $$;
revoke all on function public.loadlink_queue_customer_email_reminders() from public,anon,authenticated;
grant execute on function public.loadlink_queue_customer_email_reminders() to service_role;

-- Recruiter stages already exist in the marketplace. Capture each actual stage once.
create or replace function private.ll_capture_other_application_stage() returns trigger language plpgsql security definer set search_path='' as $$
declare k text; title text;
begin
 if new.status is not distinct from old.status then return new; end if;
 k:=case new.status when 'under_review' then 'application-under-review' when 'interview' then 'application-interview' when 'offered' then 'application-offered' when 'hired' then 'application-hired' end;
 if k is not null then
 select v.title into title from public.driver_vacancies v where v.id=new.vacancy_id;
 perform private.ll_enqueue_customer_email(new.driver_user_id,k,new.id::text,jsonb_build_object('listing_title',coalesce(title,'Your driver vacancy')));
 end if;
 return new;
exception when others then raise warning 'Application stage email capture failed: %',sqlstate; return new;
end $$;
revoke all on function private.ll_capture_other_application_stage() from public,anon,authenticated;
drop trigger if exists ll_capture_other_application_stage on public.driver_vacancy_applications;
create trigger ll_capture_other_application_stage after update of status on public.driver_vacancy_applications for each row execute function private.ll_capture_other_application_stage();
