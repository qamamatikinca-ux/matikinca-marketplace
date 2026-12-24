-- Service profiles are independent of jobs, paid vehicle stock and dealer entitlements.
-- The Data API exposes only invoker wrappers. The underlying schema has no table grants.
create schema loadlink_services;
revoke all on schema loadlink_services from public, anon, authenticated;

create table loadlink_services.providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  business text not null check (length(business) between 2 and 100),
  categories text[] not null check (cardinality(categories) between 1 and 8 and
    categories <@ array['repairs','tyres','fuel','insurance','tracking','storage','towing','training']::text[]),
  city text not null check (length(city) between 2 and 80),
  province text not null check (province in ('Eastern Cape','Free State','Gauteng','KwaZulu-Natal','Limpopo','Mpumalanga','North West','Northern Cape','Western Cape')),
  description text not null check (length(description) between 20 and 800),
  hours text not null default '' check (length(hours) <= 100),
  status text not null default 'pending' check (status in ('pending','approved','rejected','withdrawn')),
  reason text,
  version integer not null default 1,
  consent_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index providers_by_state on loadlink_services.providers(status,updated_at,id);
create index providers_by_category on loadlink_services.providers using gin(categories) where status='approved';
create table loadlink_services.reviews (
  provider_id uuid not null references loadlink_services.providers on delete cascade,
  version integer not null,
  reviewer uuid references auth.users on delete set null,
  decision text not null,
  reason text,
  reviewed_at timestamptz not null default now(),
  primary key (provider_id,version)
);
create table loadlink_services.threads (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references loadlink_services.providers on delete cascade,
  customer_id uuid not null references auth.users on delete cascade,
  business text not null,
  customer_name text not null,
  provider_blocked boolean not null default false,
  customer_blocked boolean not null default false,
  updated_at timestamptz not null default now(),
  unique(provider_id,customer_id)
);
create index customer_threads on loadlink_services.threads(customer_id,updated_at desc);
create table loadlink_services.messages (
  id bigint generated always as identity primary key,
  thread_id uuid not null references loadlink_services.threads on delete cascade,
  sender uuid not null references auth.users on delete cascade,
  request_id uuid not null,
  body text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique(sender,request_id)
);
create index thread_messages on loadlink_services.messages(thread_id,id desc);
create index recent_messages on loadlink_services.messages(sender,created_at);
alter table loadlink_services.providers enable row level security;
alter table loadlink_services.reviews enable row level security;
alter table loadlink_services.threads enable row level security;
alter table loadlink_services.messages enable row level security;
revoke all on all tables in schema loadlink_services from public, anon, authenticated;
revoke all on all sequences in schema loadlink_services from public, anon, authenticated;

create function loadlink_services.active_account(uid uuid)
returns boolean language sql stable security invoker set search_path='' as $$
  select exists(select 1 from auth.users u where u.id=uid and u.deleted_at is null and not coalesce(u.is_anonymous,false)
    and (u.banned_until is null or u.banned_until<=now()) and u.email_confirmed_at is not null)
    and not public.loadlink_marketplace_is_restricted(uid) and not public.loadlink_account_is_restricted(uid)
$$;

-- Do not send account identifiers, emails, verification documents or moderation data to visitors.
create function loadlink_services.directory(category text, words text[], place text, provider uuid, page_size int, start_at int)
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(r),'[]'::jsonb) from (
    select p.id,p.business,p.categories,p.city,p.province,p.description,p.hours
    from loadlink_services.providers p
    where p.status='approved' and (provider is null or p.id=provider)
      and (category is null or p.categories @> array[category])
      and (place is null or strpos(lower(p.city||' '||p.province),lower(place))>0)
      and cardinality(words)<=15 and not exists (
        select 1 from unnest(words) w
        where strpos(lower(concat_ws(' ',p.business,p.city,p.province,p.description,array_to_string(p.categories,' '))), lower(w))=0
      )
      and loadlink_services.active_account(p.owner_id)
    order by p.updated_at desc,p.id limit least(100,greatest(1,page_size)) offset greatest(0,start_at)
  ) r
$$;

create function loadlink_services.profile(action text, form jsonb, expected integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  p loadlink_services.providers%rowtype;
  chosen text[];
begin
  if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then
    raise exception 'Sign in to manage your services.' using errcode='42501';
  end if;
  select * into p from loadlink_services.providers where owner_id=uid for update;
  if action='read' then
    return case when p.id is not null then to_jsonb(p)-'owner_id' end;
  end if;
  if expected is distinct from coalesce(p.version,0) then raise exception 'Profile changed. Refresh and try again.'; end if;
  if action='withdraw' and p.status in ('approved','pending') then
    update loadlink_services.providers set status='withdrawn',version=version+1,updated_at=now()
      where owner_id=uid returning * into p;
  elsif action='submit' then
    if loadlink_services.active_account(uid) is not true then raise exception 'A confirmed email and an active account are required.'; end if;
    if form->'consent' is distinct from 'true'::jsonb or jsonb_typeof(form->'categories') is distinct from 'array' then
      raise exception 'Select your services and confirm permission to publish.';
    end if;
    select array_agg(distinct c order by c) into chosen from jsonb_array_elements_text(form->'categories') c;
    if chosen is null or array_position(chosen,null) is not null then raise exception 'Select your services.'; end if;
    insert into loadlink_services.providers as s (owner_id,business,categories,city,province,description,hours)
      values(uid,btrim(form->>'business'),chosen,btrim(form->>'city'),form->>'province',btrim(form->>'description'),btrim(coalesce(form->>'hours','')))
      on conflict(owner_id) do update set business=excluded.business,categories=excluded.categories,city=excluded.city,
        province=excluded.province,description=excluded.description,hours=excluded.hours,status='pending',
        reason=null,consent_at=now(),updated_at=now(),version=s.version+1
      where s.version=expected returning * into p;
    if not found then raise exception 'Profile changed. Refresh and try again.'; end if;
  else
    raise exception 'Invalid profile action.';
  end if;
  return to_jsonb(p)-'owner_id';
exception when check_violation or not_null_violation then
  raise exception 'Check the business name, services, location and description.';
end $$;

create function loadlink_services.review(action text, provider uuid, expected integer, note text, start_at integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  p loadlink_services.providers%rowtype;
  reason_text text:=nullif(btrim(note),'');
begin
  if uid is null or ((loadlink_private.control_staff_session_allowed()
      and public.loadlink_is_staff(array['moderator','operations','admin','owner']))
      or private.control_review_owner_session_ok()) is not true then
    raise exception 'Authorised staff required.' using errcode='42501';
  end if;
  if action in ('pending','approved') then
    return (select coalesce(jsonb_agg(r),'[]'::jsonb) from (
      select s.id,s.owner_id,s.business,s.categories,s.city,s.province,s.description,s.hours,s.updated_at,s.version,
        loadlink_services.active_account(s.owner_id) as active,
        coalesce((select v.status from public.verification_requests v where v.user_id=s.owner_id order by v.updated_at desc limit 1),'not_started') as identity_status
      from loadlink_services.providers s where s.status=action order by s.updated_at,s.id limit 21 offset greatest(0,start_at)
    ) r);
  end if;
  if action is null or action not in ('approve','reject') or (action='reject' and coalesce(length(reason_text),0) not between 5 and 500)
    then raise exception 'Provide a valid decision and a reason for rejection.'; end if;
  select * into p from loadlink_services.providers where id=provider for update;
  if not found or p.version is distinct from expected or not (p.status='pending' or (action='reject' and p.status='approved'))
    then raise exception 'This profile has changed. Refresh before reviewing.'; end if;
  if p.owner_id=uid then raise exception 'You cannot review your own profile.' using errcode='42501'; end if;
  if action='approve' then
    if loadlink_services.active_account(p.owner_id) is not true then raise exception 'This account is unavailable.'; end if;
    reason_text:=null;
  end if;
  insert into loadlink_services.reviews(provider_id,version,reviewer,decision,reason) values(p.id,p.version,uid,action,reason_text);
  update loadlink_services.providers set status=case when action='approve' then 'approved' else 'rejected' end,
    reason=reason_text,version=version+1,updated_at=now() where id=provider returning * into p;
  insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
    values(p.owner_id,'service_profile_'||p.status,case when action='approve' then 'Your service profile is live' else 'Your service profile needs changes' end,
      coalesce(reason_text,'Customers can now find your services on LoadLink.'),'/services/manage','service_provider',p.id,jsonb_build_object('status',p.status));
  return 'true'::jsonb;
end $$;

-- Threads exist only after a customer sends a message. Neither party can supply
-- a sender, a recipient, a moderation status or somebody else's profile details.
create function loadlink_services.inbox()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(r),'[]'::jsonb) from (
    select t.id,t.updated_at,case when t.customer_id=auth.uid() then t.business else t.customer_name end as name,
      t.business,(select count(*) from loadlink_services.messages m where m.thread_id=t.id
        and m.sender<>auth.uid() and m.read_at is null) as unread
    from loadlink_services.threads t join loadlink_services.providers p on p.id=t.provider_id
    where auth.uid() is not null and auth.uid() in (p.owner_id,t.customer_id)
      and (select loadlink_services.active_account(auth.uid()))
    order by t.updated_at desc limit 150
  ) r
$$;

create function loadlink_services.conversation(
  provider uuid, thread uuid, body_text text, request_key uuid, block_chat boolean, before_id bigint
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();
  p loadlink_services.providers%rowtype;
  t loadlink_services.threads%rowtype;
  recipient uuid;
  can_send boolean;
  sent bigint;
  items jsonb;
  customer_label text;
begin
  if uid is null or loadlink_services.active_account(uid) is not true then
    raise exception 'Confirm your email and sign in to message a provider.' using errcode='42501';
  end if;
  if (thread is null)=(provider is null) then raise exception 'Choose one conversation.'; end if;
  if body_text is not null and (length(btrim(body_text)) not between 1 and 2000 or request_key is null or block_chat is not null)
    then raise exception 'Check your message and try again.'; end if;
  if thread is not null then
    select * into p from loadlink_services.providers s where s.id=(select a.provider_id from loadlink_services.threads a where a.id=thread) for share;
    select * into t from loadlink_services.threads where id=thread and uid in (customer_id,p.owner_id) for update;
    if not found then raise exception 'Conversation unavailable.' using errcode='42501'; end if;
  else
    select * into p from loadlink_services.providers where id=provider and status='approved' for share;
    if not found or loadlink_services.active_account(p.owner_id) is not true then raise exception 'Service profile unavailable.'; end if;
    if uid=p.owner_id then raise exception 'This is your own profile.'; end if;
    select * into t from loadlink_services.threads where provider_id=p.id and customer_id=uid for update;
    if t.id is null and body_text is not null then
      select case when nullif(btrim(full_name),'') is not null and full_name not like '%@%' then left(btrim(full_name),80) end
        into customer_label from public.profiles where id=uid;
      insert into loadlink_services.threads(provider_id,customer_id,business,customer_name)
        values(p.id,uid,p.business,coalesce(customer_label,'LoadLink customer'))
        on conflict(provider_id,customer_id) do nothing;
      select * into t from loadlink_services.threads where provider_id=p.id and customer_id=uid for update;
    end if;
  end if;
  recipient:=case when uid=p.owner_id then t.customer_id else p.owner_id end;
  if block_chat is not null and t.id is not null then
    update loadlink_services.threads set provider_blocked=case when uid=p.owner_id then block_chat else provider_blocked end,
      customer_blocked=case when uid=customer_id then block_chat else customer_blocked end
      where id=t.id returning * into t;
  end if;
  can_send:=p.status='approved' and loadlink_services.active_account(recipient)
    and not coalesce(t.provider_blocked or t.customer_blocked,false)
    and not exists(select 1 from public.chat_blocks b where (b.blocker_user_id=uid and b.blocked_user_id=recipient)
      or (b.blocker_user_id=recipient and b.blocked_user_id=uid))
    and (uid=p.owner_id or coalesce((select message_requests_enabled from public.profiles where id=recipient),true));
  if body_text is not null then
    if can_send is not true then raise exception 'This conversation is closed to new messages.'; end if;
    if (select count(*) from loadlink_services.messages where sender=uid and created_at>now()-interval '1 minute')>=30
      then raise exception 'Please wait a minute before sending another message.'; end if;
    insert into loadlink_services.messages(thread_id,sender,request_id,body) values(t.id,uid,request_key,btrim(body_text))
      on conflict(sender,request_id) do nothing returning id into sent;
    if sent is not null then
      update loadlink_services.threads set updated_at=now(),business=p.business where id=t.id;
      insert into public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata)
        values(recipient,'service_message','New service message','Open Messages to view your service enquiry.',
          '/messages?serviceThread='||t.id,'service_thread',t.id,'{}');
    elsif not exists(select 1 from loadlink_services.messages m where m.thread_id=t.id and m.sender=uid
          and m.request_id=request_key and m.body=btrim(body_text)) then raise exception 'Invalid message reference.';
    end if;
  end if;
  if t.id is not null and before_id is null then
    update loadlink_services.messages set read_at=now() where thread_id=t.id and sender<>uid and read_at is null;
  end if;
  select coalesce(jsonb_agg(r order by r.id),'[]'::jsonb) into items from (
    select m.id,m.sender=uid as mine,m.body,m.created_at from loadlink_services.messages m
    where m.thread_id=t.id and (before_id is null or m.id<before_id) order by m.id desc limit 50
  ) r;
  return jsonb_build_object('id',t.id,'name',case when uid=p.owner_id then t.customer_name else coalesce(t.business,p.business) end,
    'business',coalesce(t.business,p.business),'messages',items,'can_send',can_send,
    'blocked',case when uid=p.owner_id then t.provider_blocked else t.customer_blocked end);
end $$;

-- Only the explicitly listed entry points are reachable from the client.
revoke all on all functions in schema loadlink_services from public,anon,authenticated;
grant usage on schema loadlink_services to anon,authenticated;
grant execute on function loadlink_services.directory(text,text[],text,uuid,integer,integer) to anon,authenticated;
grant execute on function loadlink_services.profile(text,jsonb,integer),
  loadlink_services.review(text,uuid,integer,text,integer),loadlink_services.inbox(),
  loadlink_services.conversation(uuid,uuid,text,uuid,boolean,bigint) to authenticated;

create function public.loadlink_service_directory(p_category text default null,p_words text[] default '{}',p_place text default null,
  p_id uuid default null,p_limit integer default 24,p_offset integer default 0)
returns jsonb language sql stable security invoker set search_path='' as $$
  select loadlink_services.directory(p_category,p_words,p_place,p_id,p_limit,p_offset)
$$;
create function public.loadlink_service_profile(p_action text default 'read',p_form jsonb default null,p_version integer default null)
returns jsonb language sql security invoker set search_path='' as $$
  select loadlink_services.profile(p_action,p_form,p_version)
$$;
create function public.loadlink_review_services(p_action text default 'pending',p_id uuid default null,p_version integer default null,p_reason text default null,p_offset integer default 0)
returns jsonb language sql security invoker set search_path='' as $$
  select loadlink_services.review(p_action,p_id,p_version,p_reason,p_offset)
$$;
create function public.loadlink_service_inbox()
returns jsonb language sql stable security invoker set search_path='' as $$
  select loadlink_services.inbox()
$$;
create function public.loadlink_service_conversation(p_provider uuid default null,p_thread uuid default null,
  p_body text default null,p_request uuid default null,p_block boolean default null,p_before bigint default null)
returns jsonb language sql security invoker set search_path='' as $$
  select loadlink_services.conversation(p_provider,p_thread,p_body,p_request,p_block,p_before)
$$;
revoke all on function public.loadlink_service_directory(text,text[],text,uuid,integer,integer),
  public.loadlink_service_profile(text,jsonb,integer),public.loadlink_review_services(text,uuid,integer,text,integer),
  public.loadlink_service_inbox(),public.loadlink_service_conversation(uuid,uuid,text,uuid,boolean,bigint) from public,anon,authenticated;
grant execute on function public.loadlink_service_directory(text,text[],text,uuid,integer,integer) to anon,authenticated;
grant execute on function public.loadlink_service_profile(text,jsonb,integer),public.loadlink_review_services(text,uuid,integer,text,integer),
  public.loadlink_service_inbox(),public.loadlink_service_conversation(uuid,uuid,text,uuid,boolean,bigint) to authenticated;
notify pgrst, 'reload schema';
