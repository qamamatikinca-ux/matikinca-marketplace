create table public.loadlink_email_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 jobs boolean not null default false, contracts boolean not null default false, driver_jobs boolean not null default false, marketing boolean not null default false,
 province text not null default 'All South Africa' check(province in ('All South Africa','Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','North West','Northern Cape','Western Cape')),
 jobs_since timestamptz, contracts_since timestamptz, driver_jobs_since timestamptz, marketing_since timestamptz, updated_at timestamptz not null default now()
);
alter table public.loadlink_email_preferences enable row level security;
revoke all on public.loadlink_email_preferences from anon, authenticated;
grant select on public.loadlink_email_preferences to authenticated;
grant all on public.loadlink_email_preferences to service_role;
create policy email_preference_own_read on public.loadlink_email_preferences for select to authenticated using (auth.uid()=user_id);
create function public.loadlink_save_email_preferences(p_jobs boolean,p_contracts boolean,p_driver_jobs boolean,p_marketing boolean,p_province text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 insert into public.loadlink_email_preferences as p(user_id,jobs,contracts,driver_jobs,marketing,province,jobs_since,contracts_since,driver_jobs_since,marketing_since)
 values(auth.uid(),p_jobs,p_contracts,p_driver_jobs,p_marketing,p_province,
 case when p_jobs then now() end,case when p_contracts then now() end,case when p_driver_jobs then now() end,case when p_marketing then now() end)
 on conflict(user_id) do update set jobs=excluded.jobs,contracts=excluded.contracts,driver_jobs=excluded.driver_jobs,marketing=excluded.marketing,province=excluded.province,
 jobs_since=case when not excluded.jobs then null when p.jobs and p.province=excluded.province then p.jobs_since else now() end,
 contracts_since=case when not excluded.contracts then null when p.contracts and p.province=excluded.province then p.contracts_since else now() end,
 driver_jobs_since=case when not excluded.driver_jobs then null when p.driver_jobs and p.province=excluded.province then p.driver_jobs_since else now() end,
 marketing_since=case when not excluded.marketing then null when p.marketing then p.marketing_since else now() end,updated_at=now();
end $$;
revoke all on function public.loadlink_save_email_preferences(boolean,boolean,boolean,boolean,text) from public,anon;
grant execute on function public.loadlink_save_email_preferences(boolean,boolean,boolean,boolean,text) to authenticated;
create table public.loadlink_customer_email_settings (id boolean primary key default true check(id),enabled boolean not null default false);
insert into public.loadlink_customer_email_settings values(true,false);
alter table public.loadlink_customer_email_settings enable row level security;
revoke all on public.loadlink_customer_email_settings from anon,authenticated;
grant all on public.loadlink_customer_email_settings to service_role;
create table public.loadlink_customer_email_outbox (
 id uuid primary key default gen_random_uuid(), event_key text not null unique, user_id uuid not null references auth.users(id) on delete cascade,
 template_key text not null, source text not null check(source in ('transactional','opportunity','marketing')),category text check(category in ('jobs','contracts','driver_jobs','marketing')),
 entity_source text,entity_id uuid,details jsonb not null default '{}',
 status text not null default 'queued' check(status in ('queued','sending','sent','failed','unknown','skipped')),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),sent_at timestamptz,provider_message_id text,error_code text
);
create index ll_email_queue_idx on public.loadlink_customer_email_outbox(status,created_at);
create index ll_email_user_idx on public.loadlink_customer_email_outbox(user_id,created_at);
alter table public.loadlink_customer_email_outbox enable row level security;
revoke all on public.loadlink_customer_email_outbox from anon,authenticated;
grant all on public.loadlink_customer_email_outbox to service_role;
create function private.ll_email_live(p_source text,p_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select case when p_source='driver_vacancy' then exists(select 1 from public.driver_vacancies v where v.id=p_id and v.status='open' and v.moderation_status='approved')
 else exists(select 1 from public.job_listings l where l.id=p_id and l.status='active' and l.moderation_status='approved' and l.lifecycle_status='live' and coalesce(l.stock_status::text,'available') not in ('removed','sold','unavailable') and (l.expires_at is null or l.expires_at>now())) end
$$;
revoke all on function private.ll_email_live(text,uuid) from public,anon,authenticated;
create function public.loadlink_expand_customer_email_opportunities() returns void language sql security definer set search_path='' as $$
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,category,entity_source,entity_id,details)
 select 'opportunity:'||e.source||':'||e.listing_id||':'||p.user_id,p.user_id,
 case when e.source='driver_vacancy' then 'opportunity_driver' when e.kind='contract' then 'opportunity_contract' else 'opportunity_job' end,'opportunity',
 case when e.source='driver_vacancy' then 'driver_jobs' when e.kind='contract' then 'contracts' else 'jobs' end,e.source,e.listing_id,
 jsonb_build_object('listing_title',coalesce(v.title,l.title,'New opportunity'),'city',coalesce(v.city,l.city,''),'province',coalesce(v.province,l.province,''),'listing_id',e.listing_id,'entity_source',e.source)
 from public.loadlink_opportunity_publications e
 left join public.job_listings l on e.source<>'driver_vacancy' and l.id=e.listing_id
 left join public.driver_vacancies v on e.source='driver_vacancy' and v.id=e.listing_id
 join public.loadlink_email_preferences p on p.user_id<>e.owner_id
 join auth.users u on u.id=p.user_id and u.email_confirmed_at is not null and u.email is not null
 where e.published_at>now()-interval '24 hours'
 and (case when e.source='driver_vacancy' then p.driver_jobs and p.driver_jobs_since<=e.published_at when e.kind='contract' then p.contracts and p.contracts_since<=e.published_at else p.jobs and p.jobs_since<=e.published_at end)
 and (p.province='All South Africa' or lower(trim(p.province))=lower(trim(coalesce(nullif(v.province,''),nullif(l.province,''),''))))
 and private.ll_email_live(e.source,e.listing_id)
 on conflict(event_key) do nothing
$$;
revoke all on function public.loadlink_expand_customer_email_opportunities() from public,anon,authenticated;
grant execute on function public.loadlink_expand_customer_email_opportunities() to service_role;
create function public.loadlink_claim_customer_email(p_limit integer default 4)
returns table(id uuid,user_id uuid,template_key text,details jsonb,source text,category text,recipient_email text,first_name text)
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.loadlink_customer_email_settings s where s.enabled) then return; end if;
 update public.loadlink_customer_email_outbox o set status='unknown',error_code='SEND_INTERRUPTED',updated_at=now() where o.status='sending' and o.updated_at<now()-interval '10 minutes';
 update public.loadlink_customer_email_outbox o set status='skipped',error_code='NO_LONGER_ELIGIBLE',updated_at=now()
 where o.status='queued' and (
 not exists(select 1 from auth.users u where u.id=o.user_id and u.email_confirmed_at is not null and u.email is not null)
 or (o.source<>'transactional' and not exists(select 1 from public.loadlink_email_preferences p where p.user_id=o.user_id
 and case o.category when 'jobs' then p.jobs and p.jobs_since<=o.created_at when 'contracts' then p.contracts and p.contracts_since<=o.created_at when 'driver_jobs' then p.driver_jobs and p.driver_jobs_since<=o.created_at when 'marketing' then p.marketing and p.marketing_since<=o.created_at else false end))
 or (o.source='opportunity' and (not private.ll_email_live(o.entity_source,o.entity_id) or o.created_at<now()-interval '24 hours')));
 return query
 with next_rows as (select o.id from public.loadlink_customer_email_outbox o where o.status='queued'
 order by case o.source when 'transactional' then 0 when 'opportunity' then 1 else 2 end,o.created_at
 limit greatest(0,least(p_limit,4,150-(select count(*)::int from public.loadlink_customer_email_outbox z where z.status in ('sent','sending','unknown') and z.updated_at>=date_trunc('day',now())))) for update skip locked),
 claimed as (update public.loadlink_customer_email_outbox o set status='sending',updated_at=now() from next_rows n where o.id=n.id returning o.*)
 select c.id,c.user_id,c.template_key,c.details,c.source,c.category,u.email::text,coalesce(split_part(p.full_name,' ',1),'')::text
 from claimed c join auth.users u on u.id=c.user_id left join public.profiles p on p.id=c.user_id;
end $$;
revoke all on function public.loadlink_claim_customer_email(integer) from public,anon,authenticated;
grant execute on function public.loadlink_claim_customer_email(integer) to service_role;
create function private.ll_enqueue_customer_email(p_user uuid,p_template text,p_event text,p_details jsonb)
returns void language sql security definer set search_path='' as $$
 insert into public.loadlink_customer_email_outbox(event_key,user_id,template_key,source,details)
 select p_template||':'||p_event||':'||p_user,p_user,p_template,'transactional',p_details
 where exists(select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and u.email is not null)
 on conflict(event_key) do nothing
$$;
revoke all on function private.ll_enqueue_customer_email(uuid,text,text,jsonb) from public,anon,authenticated;
create function private.ll_capture_customer_email() returns trigger language plpgsql security definer set search_path='' as $$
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
 if tg_op='INSERT' then k:='support-case-received'; elsif s in ('resolved','closed') and o->>'status' is distinct from s then k:='support-case-resolved'; end if;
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
revoke all on function private.ll_capture_customer_email() from public,anon,authenticated;
do $$ declare t text; begin foreach t in array array['job_listings','driver_vacancies','driver_profiles','driver_vacancy_applications','support_tickets','user_subscriptions'] loop
 execute format('create trigger ll_capture_customer_email after insert or update on public.%I for each row execute function private.ll_capture_customer_email()',t);
end loop; end $$;
