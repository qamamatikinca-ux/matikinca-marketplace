-- Review and apply as one transaction before enabling FIREBASE_PUSH_ENABLED.
-- No historical alerts are backfilled. No new notification preferences are enabled automatically.
create table if not exists public.loadlink_opportunity_alert_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 jobs boolean not null default false,
 contracts boolean not null default false,
 jobs_since timestamptz,
 contracts_since timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.loadlink_opportunity_alert_preferences enable row level security;
revoke all on public.loadlink_opportunity_alert_preferences from anon,authenticated;
grant select,insert,update on public.loadlink_opportunity_alert_preferences to authenticated;
grant all on public.loadlink_opportunity_alert_preferences to service_role;
create policy opportunity_preferences_owner_select on public.loadlink_opportunity_alert_preferences for select to authenticated using ((select auth.uid())=user_id);
create policy opportunity_preferences_owner_insert on public.loadlink_opportunity_alert_preferences for insert to authenticated with check ((select auth.uid())=user_id);
create policy opportunity_preferences_owner_update on public.loadlink_opportunity_alert_preferences for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create or replace function private.loadlink_stamp_opportunity_preferences() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at=now();
 if tg_op='INSERT' then new.jobs_since=case when new.jobs then now() end;new.contracts_since=case when new.contracts then now() end;
 else
 new.jobs_since=case when not new.jobs then null when not old.jobs then now() else old.jobs_since end;
 new.contracts_since=case when not new.contracts then null when not old.contracts then now() else old.contracts_since end;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_stamp_opportunity_preferences() from public,anon,authenticated;
create trigger ll_stamp_opportunity_preferences before insert or update on public.loadlink_opportunity_alert_preferences for each row execute function private.loadlink_stamp_opportunity_preferences();
create table if not exists public.loadlink_opportunity_publications (
 listing_id uuid not null,
 source text not null default 'listing' check(source in ('listing','driver_vacancy')),
 primary key(source,listing_id),
 owner_id uuid,
 kind text not null check(kind in ('job','contract')),
 published_at timestamptz not null default now(),
 after_user uuid,
 completed boolean not null default false
);
create table if not exists public.loadlink_firebase_devices (
 token text primary key check(length(token) between 20 and 4096),
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,
 enabled_at timestamptz not null default now(),
 last_seen_at timestamptz not null default now(),
 last_test_at timestamptz
);
create index if not exists ll_firebase_devices_user on public.loadlink_firebase_devices(user_id);
create table if not exists public.loadlink_firebase_deliveries (
 id uuid primary key default gen_random_uuid(),
 notification_id uuid not null references public.user_notifications(id) on delete cascade,
 device_token text not null references public.loadlink_firebase_devices(token) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 session_id uuid not null,
 category text not null,
 state text not null default 'pending' check(state in ('pending','processing','sent','failed','cancelled')),
 attempts integer not null default 0,
 available_at timestamptz not null default now(),
 leased_until timestamptz,
 last_http_status integer,
 created_at timestamptz not null default now(),
 unique(notification_id,device_token)
);
create index if not exists ll_firebase_deliveries_pending on public.loadlink_firebase_deliveries(state,available_at);
alter table public.loadlink_opportunity_publications enable row level security;
alter table public.loadlink_firebase_devices enable row level security;
alter table public.loadlink_firebase_deliveries enable row level security;
revoke all on public.loadlink_opportunity_publications,public.loadlink_firebase_devices,public.loadlink_firebase_deliveries from public,anon,authenticated;
grant all on public.loadlink_opportunity_publications,public.loadlink_firebase_devices,public.loadlink_firebase_deliveries to service_role;
create or replace function private.loadlink_capture_opportunity_publication() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.listing_kind in ('job','contract') and new.moderation_status='approved' and new.status='active' and new.lifecycle_status='live' and coalesce(new.stock_status,'available') not in ('removed','sold','unavailable') and (new.expires_at is null or new.expires_at>now()) then
  if tg_op='UPDATE' then
   if old.moderation_status='approved' and old.status='active' and old.lifecycle_status='live' then return new; end if;
  end if;
  insert into public.loadlink_opportunity_publications(listing_id,owner_id,kind) values(new.id,new.user_id,new.listing_kind) on conflict(source,listing_id) do nothing;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_capture_opportunity_publication() from public,anon,authenticated;
create trigger ll_capture_opportunity_publication after insert or update of moderation_status,status,lifecycle_status on public.job_listings for each row execute function private.loadlink_capture_opportunity_publication();
create unique index if not exists ll_opportunity_notification_once on public.user_notifications(user_id,type,entity_id) where type in ('new_job_alert','new_contract_alert');
create or replace function public.loadlink_expand_opportunity_alerts(p_limit integer default 300) returns integer language plpgsql set search_path='' as $$
declare ev public.loadlink_opportunity_publications%rowtype;u uuid;last_user uuid;n integer:=0;cap integer:=least(greatest(coalesce(p_limit,300),1),500);
begin
 select * into ev from public.loadlink_opportunity_publications where not completed order by published_at for update skip locked limit 1;
 if not found then return 0;end if;
 if (ev.source='listing' and not exists(select 1 from public.job_listings j where j.id=ev.listing_id and j.moderation_status='approved' and j.status='active' and j.lifecycle_status='live' and (j.expires_at is null or j.expires_at>now()) and coalesce(j.stock_status,'available') not in ('removed','sold','unavailable'))) or (ev.source='driver_vacancy' and not exists(select 1 from public.driver_vacancies v where v.id=ev.listing_id and v.moderation_status='approved' and v.status='open')) then update public.loadlink_opportunity_publications set completed=true where listing_id=ev.listing_id and source=ev.source;return 0;end if;
 for u in select p.user_id from public.loadlink_opportunity_alert_preferences p join public.profiles a on a.id=p.user_id where p.user_id is distinct from ev.owner_id and (ev.after_user is null or p.user_id>ev.after_user) and ((ev.kind='job' and p.jobs and p.jobs_since<=ev.published_at) or (ev.kind='contract' and p.contracts and p.contracts_since<=ev.published_at)) order by p.user_id limit cap loop
  insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url,metadata)
  values(u,case when ev.kind='job' then 'new_job_alert' else 'new_contract_alert' end,case when ev.kind='job' then 'New job available' else 'New transport contract available' end,'A new approved opportunity is available on LoadLink.',ev.source,ev.listing_id,case when ev.source='driver_vacancy' then '/jobs/driver/'||ev.listing_id::text when ev.kind='job' then '/jobs?portal=job' else '/contracts' end,'{}'::jsonb) on conflict do nothing;
  last_user=u;n=n+1;
 end loop;
 update public.loadlink_opportunity_publications set after_user=coalesce(last_user,after_user),completed=(n<cap) where listing_id=ev.listing_id;
 return n;
end $$;
revoke all on function public.loadlink_expand_opportunity_alerts(integer) from public,anon,authenticated;
grant execute on function public.loadlink_expand_opportunity_alerts(integer) to service_role;
-- Restrict session lookup to a single boolean helper; never expose auth.sessions.
create schema if not exists ll_push_private;
revoke all on schema ll_push_private from public,anon,authenticated;
grant usage on schema ll_push_private to service_role;
create or replace function ll_push_private.session_is_live(p_session uuid,p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user and (s.not_after is null or s.not_after>now()))
$$;
revoke all on function ll_push_private.session_is_live(uuid,uuid) from public,anon,authenticated;
grant execute on function ll_push_private.session_is_live(uuid,uuid) to service_role;
create or replace function public.loadlink_claim_firebase_deliveries(p_limit integer default 40)
returns table(delivery_id uuid,notification_id uuid,device_token text,category text)
language plpgsql set search_path='' as $$
declare cap integer:=least(greatest(coalesce(p_limit,40),1),100);
begin
 -- User notifications are the existing canonical event stream. Only recent unread events and a valid signed-in device are eligible.
 insert into public.loadlink_firebase_deliveries(notification_id,device_token,user_id,session_id,category)
 select n.id,d.token,d.user_id,d.session_id,case when n.type='new_job_alert' then 'job' when n.type='new_contract_alert' then 'contract' when n.type ~* '(message|chat|call)' then 'message' else 'account' end
 from public.loadlink_firebase_devices d join public.profiles p on p.id=d.user_id join public.user_notifications n on n.user_id=d.user_id
 left join public.loadlink_opportunity_alert_preferences pref on pref.user_id=d.user_id
 where ll_push_private.session_is_live(d.session_id,d.user_id) and n.created_at>=d.enabled_at and n.created_at>now()-interval '24 hours' and not n.is_read
 and case when n.type='new_job_alert' then coalesce(pref.jobs,false) when n.type='new_contract_alert' then coalesce(pref.contracts,false) when n.type ~* '(message|chat|call)' then coalesce(p.chat_notifications,false) when n.type ~* '(marketing|campaign|promotion|product_news)' then coalesce(p.marketing_notifications,false) when n.type ~* '(listing|application|dealership|contract|job)' then coalesce(p.listing_notifications,false) else true end
 and not exists(select 1 from public.loadlink_firebase_deliveries x where x.notification_id=n.id and x.device_token=d.token)
 order by n.created_at limit cap*3 on conflict do nothing;
 return query with eligible as (
 select q.id from public.loadlink_firebase_deliveries q join public.loadlink_firebase_devices d on d.token=q.device_token and d.user_id=q.user_id and d.session_id=q.session_id join public.user_notifications n on n.id=q.notification_id and n.user_id=q.user_id join public.profiles p on p.id=q.user_id left join public.loadlink_opportunity_alert_preferences pref on pref.user_id=q.user_id
 where q.state='pending' and q.attempts<4 and q.available_at<=now() and not n.is_read and n.created_at>now()-interval '24 hours' and ll_push_private.session_is_live(d.session_id,d.user_id)
 and case when q.category='job' then coalesce(pref.jobs,false) when q.category='contract' then coalesce(pref.contracts,false) when q.category='message' then coalesce(p.chat_notifications,false) when n.type ~* '(marketing|campaign|promotion|product_news)' then coalesce(p.marketing_notifications,false) when n.type ~* '(listing|application|dealership|contract|job)' then coalesce(p.listing_notifications,false) else true end
 order by q.created_at for update of q skip locked limit cap
 ),claimed as (update public.loadlink_firebase_deliveries q set state='processing',attempts=q.attempts+1,leased_until=now()+interval '3 minutes' from eligible e where q.id=e.id returning q.id,q.notification_id,q.device_token,q.category)
 select c.id,c.notification_id,c.device_token,c.category from claimed c;
end $$;
revoke all on function public.loadlink_claim_firebase_deliveries(integer) from public,anon,authenticated;
grant execute on function public.loadlink_claim_firebase_deliveries(integer) to service_role;
create or replace function public.loadlink_finish_firebase_delivery(p_id uuid,p_status integer,p_ok boolean) returns void language plpgsql set search_path='' as $$
begin
 update public.loadlink_firebase_deliveries set state=case when p_ok then 'sent' when p_status in (429,500,502,503,504) and attempts<4 then 'pending' else 'failed' end,last_http_status=p_status,available_at=now()+interval '5 minutes',leased_until=null where id=p_id and state='processing';
end $$;
revoke all on function public.loadlink_finish_firebase_delivery(uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.loadlink_finish_firebase_delivery(uuid,integer,boolean) to service_role;
-- Approved driver vacancies use the same job-alert preference.
create or replace function private.loadlink_capture_driver_opportunity() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.moderation_status='approved' and new.status='open' then
  if tg_op='UPDATE' then if old.moderation_status='approved' and old.status='open' then return new;end if;end if;
  insert into public.loadlink_opportunity_publications(listing_id,source,owner_id,kind) values(new.id,'driver_vacancy',new.user_id,'job') on conflict(source,listing_id) do nothing;
 end if;return new;
end $$;
revoke all on function private.loadlink_capture_driver_opportunity() from public,anon,authenticated;
create trigger ll_capture_driver_opportunity after insert or update of moderation_status,status on public.driver_vacancies for each row execute function private.loadlink_capture_driver_opportunity();
-- Canonical inbox events for authenticated marketplace chats and driver applications.
-- Existing driver-thread and dealership event producers are left intact.
create or replace function private.loadlink_notify_marketplace_chat() returns trigger language plpgsql security definer set search_path='' as $$
declare buyer uuid;owner_id uuid;recipient uuid;
begin
 if new.sender_id is null or new.conversation_id is null then return new;end if;
 if auth.uid() is not null and auth.uid()<>new.sender_id then return new;end if;
 select c.buyer_user_id,j.user_id into buyer,owner_id from public.chat_conversations c join public.job_listings j on j.id=c.listing_id where c.id=new.conversation_id;
 if new.sender_id=buyer then recipient=owner_id;elsif new.sender_id=owner_id then recipient=buyer;end if;
 if recipient is not null and recipient<>new.sender_id and exists(select 1 from public.profiles p where p.id=recipient and p.chat_notifications) then
 insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) values(recipient,'marketplace_message_received','New message','You have a new message on LoadLink.','chat_message',new.id,'/messages');
 end if;return new;
end $$;
revoke all on function private.loadlink_notify_marketplace_chat() from public,anon,authenticated;
create trigger ll_notify_marketplace_chat after insert on public.chat_messages for each row execute function private.loadlink_notify_marketplace_chat();
create or replace function private.loadlink_notify_driver_application_event() returns trigger language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 if tg_op='INSERT' then
  select v.user_id into recipient from public.driver_vacancies v where v.id=new.vacancy_id;
  if recipient is not null and recipient<>new.driver_user_id then
   insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) values(recipient,'driver_application_received','New driver application','A driver has applied for your vacancy.','driver_application',new.id,'/messages');
  end if;
 elsif old.status is distinct from new.status then
  if new.driver_user_id is not null then
   insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) values(new.driver_user_id,'driver_application_status','Application updated','Your driver application status has changed.','driver_application',new.id,'/messages');
  end if;
 end if;return new;
end $$;
revoke all on function private.loadlink_notify_driver_application_event() from public,anon,authenticated;
create trigger ll_notify_driver_application_event after insert or update of status on public.driver_vacancy_applications for each row execute function private.loadlink_notify_driver_application_event();

-- Do not activate any network schedule until the application, key rotation, and explicit test delivery have passed.
