-- Trade-in network: customer-authorised, dealership-only purchasing opportunities.
-- No direct-sale marketplace. Apply only alongside the matching UI release.
create table private.tradein_network_requests (
 id uuid primary key default gen_random_uuid(),
 tradein_id uuid not null references public.dealership_trade_ins(id) on delete restrict,
 origin_id uuid not null references public.dealership_profiles(id) on delete restrict,
 customer_id uuid not null references auth.users(id) on delete restrict,
 target_listing_id uuid not null references public.job_listings(id) on delete restrict,
 target_title text not null, target_price numeric(14,2) not null check(target_price>0),
 make text not null check(length(make) between 1 and 80),
 model text not null check(length(model) between 1 and 100),
 vehicle_year integer not null check(vehicle_year between 1980 and 2100),
 mileage integer not null check(mileage between 0 and 5000000),
 condition text not null check(condition in ('excellent','good','fair','needs_repair')),
 province text not null check(province in ('Gauteng','Western Cape','Eastern Cape','KwaZulu-Natal','Free State','Limpopo','Mpumalanga','North West','Northern Cape')),
 vin_hash text not null, vin_suffix text not null,
 settlement numeric(14,2) not null check(settlement>=0),
 state text not null default 'consent_required' check(state in ('consent_required','review','open','selected','completed','withdrawn','rejected','disputed','expired','closed_unresolved')),
 created_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), consent_at timestamptz,
 review_at timestamptz, reviewed_by uuid, review_reason text,
 expires_at timestamptz not null default now()+interval '14 days',
 selected_offer uuid, origin_selected_at timestamptz, customer_selected_at timestamptz,
 customer_trade_confirmed_at timestamptz, buyer_trade_confirmed_at timestamptz,
 customer_sale_confirmed_at timestamptz, origin_sale_confirmed_at timestamptz
);
create unique index tradein_network_active_vin on private.tradein_network_requests(vin_hash) where state in ('consent_required','review','open','selected','disputed');
create unique index tradein_network_active_source on private.tradein_network_requests(tradein_id) where state in ('consent_required','review','open','selected','disputed');
create unique index tradein_network_selected_target on private.tradein_network_requests(target_listing_id) where state in ('selected','disputed');
create index tradein_network_origin_idx on private.tradein_network_requests(origin_id,created_at desc);
create index tradein_network_customer_idx on private.tradein_network_requests(customer_id,created_at desc);
create table private.tradein_network_offers (
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null references private.tradein_network_requests(id) on delete restrict,
 buyer_id uuid not null references public.dealership_profiles(id) on delete restrict,
 amount numeric(14,2) not null check(amount>0 and amount<=100000000),
 condition text not null check(condition in ('inspection','documents','both')),
 state text not null default 'active' check(state in ('active','withdrawn','superseded','selected','declined')),
 offered_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default now()+interval '3 days',
 counter_amount numeric(14,2) check(counter_amount>0 and counter_amount<=100000000),
 counter_at timestamptz
);
create unique index tradein_network_one_offer on private.tradein_network_offers(request_id,buyer_id) where state in ('active','selected');
alter table private.tradein_network_requests add constraint tradein_network_selected_offer foreign key(selected_offer) references private.tradein_network_offers(id) on delete restrict;
create table private.tradein_network_events (
 id bigint generated always as identity primary key,
 request_id uuid not null references private.tradein_network_requests(id) on delete restrict,
 actor_id uuid not null, action text not null, offer_id uuid,
 recorded_at timestamptz not null default now()
);
create index tradein_events_request_idx on private.tradein_network_events(request_id,recorded_at desc);
alter table private.tradein_network_requests enable row level security;
alter table private.tradein_network_offers enable row level security;
alter table private.tradein_network_events enable row level security;
revoke all on private.tradein_network_requests,private.tradein_network_offers,private.tradein_network_events from public,anon,authenticated;

create function private.tradein_session_ok() returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
 and exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.user_id=auth.uid() and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now()) and not coalesce(u.is_anonymous,false) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()))
 and not public.loadlink_marketplace_is_restricted(auth.uid())
 and not exists(select 1 from public.user_moderation_profiles m where m.user_id=auth.uid() and m.status in ('blocked','suspended'))
$$;
revoke execute on function private.tradein_session_ok() from public,anon,authenticated;

-- Evidence uploads are isolated in a private bucket. No public URLs.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('loadlink-tradein-evidence','loadlink-tradein-evidence',false,10485760,array['application/pdf','image/jpeg']);
create function private.tradein_dealer_active(p_dealer uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.dealership_profiles d join auth.users u on u.id=d.owner_user_id
 where d.id=p_dealer and d.verification_status='approved' and d.platform_status='active'
 and public.loadlink_dealer_subscription_state(d.owner_user_id)->>'status'='active'
 and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
 and not public.loadlink_marketplace_is_restricted(d.owner_user_id)
 and not exists(select 1 from public.user_moderation_profiles m where m.user_id=d.owner_user_id and m.status in ('blocked','suspended')))
$$;
revoke execute on function private.tradein_dealer_active(uuid) from public,anon,authenticated;

-- Only owner/manager can commit the business to a purchase or sale.
create function private.tradein_dealer_authorised(p_dealer uuid) returns boolean language sql stable security definer set search_path='' as $$
 select private.tradein_session_ok() and private.tradein_dealer_active(p_dealer)
 and public.loadlink_dealer_has_permission(p_dealer,'leads.write')
 and public.loadlink_dealer_has_permission(p_dealer,'inventory.write')
$$;
revoke execute on function private.tradein_dealer_authorised(uuid) from public,anon,authenticated;

create function private.tradein_dealer_conflict(p_origin uuid,p_buyer uuid,p_customer uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_origin=p_buyer or exists(
 select 1 from public.dealership_profiles a join public.dealership_profiles b on b.id=p_buyer
 where a.id=p_origin and (a.owner_user_id=b.owner_user_id or b.owner_user_id=p_customer
 or exists(select 1 from public.dealership_staff x where x.dealership_id=b.id and x.is_active and x.user_id in (a.owner_user_id,p_customer))
 or exists(select 1 from public.dealership_staff x where x.dealership_id=a.id and x.is_active and x.user_id=b.owner_user_id)
 or exists(select 1 from public.dealership_staff x join public.dealership_staff y on y.user_id=x.user_id and y.is_active where x.dealership_id=a.id and y.dealership_id=b.id and x.is_active)))
$$;
revoke execute on function private.tradein_dealer_conflict(uuid,uuid,uuid) from public,anon,authenticated;
-- The path contains only the opaque request ID, never a customer identity number.
create function public.loadlink_tradein_evidence_access(p_name text,p_write boolean)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare r private.tradein_network_requests%rowtype; dealer uuid; part text;
begin
 if not private.tradein_session_ok() or p_write is null or p_name is null or p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/(ownership\.pdf|vehicle\.jpg)$' then return false;end if;
 select * into r from private.tradein_network_requests where id=split_part(p_name,'/',1)::uuid;
 if not found then return false;end if;
 part:=split_part(p_name,'/',2);
 if p_write then return r.customer_id=auth.uid() and r.state='consent_required' and r.expires_at>now();end if;
 if r.customer_id=auth.uid() or public.loadlink_is_staff(array['moderator','operations','admin','owner']) then return true;end if;
 if part<>'vehicle.jpg' then return false;end if;
 dealer:=(public.loadlink_get_my_dealer_context()->>'dealership_id')::uuid;
 return private.tradein_dealer_authorised(dealer) and (dealer=r.origin_id or (r.state='open' and r.expires_at>now() and r.consent_at is not null and private.tradein_dealer_active(r.origin_id) and not private.tradein_dealer_conflict(r.origin_id,dealer,r.customer_id)) or (r.state in ('selected','completed','disputed') and (r.customer_selected_at is not null or (r.expires_at>now() and exists(select 1 from private.tradein_network_offers x where x.id=r.selected_offer and x.expires_at>now()))) and exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.buyer_id=dealer)));
end $$;
revoke execute on function public.loadlink_tradein_evidence_access(text,boolean) from public,anon;
grant execute on function public.loadlink_tradein_evidence_access(text,boolean) to authenticated;
create policy "Trade-in evidence customer upload" on storage.objects for insert to authenticated with check(bucket_id='loadlink-tradein-evidence' and public.loadlink_tradein_evidence_access(name,true) and public.loadlink_storage_upload_allowed('loadlink-tradein-evidence',10,900,30));
create policy "Trade-in evidence restricted reads" on storage.objects for select to authenticated using(bucket_id='loadlink-tradein-evidence' and public.loadlink_tradein_evidence_access(name,false));
create policy "Trade-in evidence customer replace before consent" on storage.objects for delete to authenticated using(bucket_id='loadlink-tradein-evidence' and public.loadlink_tradein_evidence_access(name,true));

create function private.tradein_log(p_request uuid,p_action text,p_offer uuid default null) returns void language sql security definer set search_path='' as $$
 insert into private.tradein_network_events(request_id,actor_id,action,offer_id) values(p_request,auth.uid(),p_action,p_offer)
$$;
revoke execute on function private.tradein_log(uuid,text,uuid) from public,anon,authenticated;

create function private.tradein_notice(p_user uuid,p_request uuid,p_title text,p_message text,p_customer boolean default false) returns void language sql security definer set search_path='' as $$
 insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url)
 select p_user,'trade_in_network',p_title,p_message,'trade_in_network',p_request,case when p_customer then '/trade-ins' else '/dealer?section=tradeins' end where p_user is not null
$$;
revoke execute on function private.tradein_notice(uuid,uuid,text,text,boolean) from public,anon,authenticated;

-- Owner and customer see offers on their own request. Buyers see only their own offers.
-- Public opportunities omit VIN, registration, finance, customer identity and target vehicle.
create function public.loadlink_tradein_network_list(p_mode text default 'dealer') returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); d uuid; c jsonb; result jsonb;
begin
 if not private.tradein_session_ok() then raise exception 'Sign in again to access trade-ins' using errcode='28000';end if;
 if p_mode='dealer' then
 c:=public.loadlink_get_my_dealer_context();d:=(c->>'dealership_id')::uuid;
 if not private.tradein_dealer_authorised(d) then raise exception 'Active verified dealership owner or manager required' using errcode='42501';end if;
 elsif p_mode<>'customer' then raise exception 'Invalid view';end if;
 select coalesce(jsonb_agg(row_data order by case when row_data->>'match_reason' is not null then 0 else 1 end,created_at desc),'[]'::jsonb) into result from (
 select r.created_at,
 jsonb_build_object('id',r.id,'make',r.make,'model',r.model,'year',r.vehicle_year,'mileage',r.mileage,'condition',r.condition,'province',r.province,
 'state',case when (r.state in ('consent_required','review','open') and r.expires_at<=now()) or (r.state='selected' and r.customer_selected_at is null and (r.expires_at<=now() or exists(select 1 from private.tradein_network_offers z where z.id=r.selected_offer and z.expires_at<=now()))) then 'expired' else r.state end,
 'expires_at',r.expires_at,'match_reason',case when p_mode='dealer' and r.origin_id<>d and exists(select 1 from public.job_listings v where v.dealership_id=d and v.moderation_status='approved' and v.lifecycle_status='live' and v.stock_status='available' and lower(btrim(v.brand))=lower(btrim(r.make))) then 'Matches a make in your current stock' else null end,'ownership_uploaded',case when p_mode='customer' then exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/ownership.pdf') end,'photo_uploaded',exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/vehicle.jpg'),'role',case when p_mode='customer' then 'customer' when r.origin_id=d then 'origin' else 'buyer' end,
 'origin_name',case when p_mode='customer' or r.origin_id=d or exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.buyer_id=d) then dp.name else null end,
 'target_title',case when p_mode='customer' or r.origin_id=d then r.target_title end,
 'target_price',case when p_mode='customer' or r.origin_id=d then r.target_price end,
 'settlement',case when p_mode='customer' or r.origin_id=d then r.settlement end,
 'vin_suffix',case when p_mode='customer' or r.origin_id=d then r.vin_suffix end,
 'review_reason',case when p_mode='customer' or r.origin_id=d then r.review_reason end,
 'selected_offer',case when p_mode='customer' or r.origin_id=d or exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.buyer_id=d) then r.selected_offer end,
 'customer_selected',r.customer_selected_at is not null,'origin_selected',r.origin_selected_at is not null,
 'customer_trade_confirmed',r.customer_trade_confirmed_at is not null,'buyer_trade_confirmed',r.buyer_trade_confirmed_at is not null,
 'customer_sale_confirmed',r.customer_sale_confirmed_at is not null,'origin_sale_confirmed',r.origin_sale_confirmed_at is not null,
 'offers',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'amount',o.amount,'condition',o.condition,'state',case when o.state='active' and o.expires_at<=now() then 'expired' else o.state end,'expires_at',o.expires_at,'buyer_name',b.name,'counter_amount',o.counter_amount) order by o.amount desc)
 from private.tradein_network_offers o join public.dealership_profiles b on b.id=o.buyer_id where o.request_id=r.id and (p_mode='customer' or r.origin_id=d or o.buyer_id=d)),'[]'::jsonb)) row_data
 from private.tradein_network_requests r join public.dealership_profiles dp on dp.id=r.origin_id
 where (p_mode='customer' and r.customer_id=uid) or (p_mode='dealer' and (r.origin_id=d or exists(select 1 from private.tradein_network_offers o where o.request_id=r.id and o.buyer_id=d) or (r.state='open' and r.expires_at>now() and r.origin_id<>d and r.customer_id<>uid and private.tradein_dealer_active(r.origin_id) and not private.tradein_dealer_conflict(r.origin_id,d,r.customer_id))))
 order by case when p_mode='dealer' and r.origin_id<>d and exists(select 1 from public.job_listings v where v.dealership_id=d and v.moderation_status='approved' and v.lifecycle_status='live' and v.stock_status='available' and lower(btrim(v.brand))=lower(btrim(r.make))) then 0 else 1 end,r.created_at desc limit 200
 ) q;
 return result;
end $$;
revoke execute on function public.loadlink_tradein_network_list(text) from public,anon;
grant execute on function public.loadlink_tradein_network_list(text) to authenticated;

create function public.loadlink_tradein_network_action(p_action text,p_payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); c jsonb; d uuid; r private.tradein_network_requests%rowtype; o private.tradein_network_offers%rowtype; t public.dealership_trade_ins%rowtype; l public.dealership_leads%rowtype; j public.job_listings%rowtype; vin text; rid uuid; amt numeric; cond text; is_origin boolean; is_customer boolean; is_buyer boolean; buyer uuid; origin_owner uuid; buyer_owner uuid;
begin
 if not private.tradein_session_ok() then raise exception 'Sign in again to continue' using errcode='28000';end if;
 if p_action is null or p_payload is null or jsonb_typeof(p_payload)<>'object' then raise exception 'Invalid request';end if;
 perform pg_advisory_xact_lock(hashtextextended('tradein:'||uid::text,0));
 c:=public.loadlink_get_my_dealer_context();d:=(c->>'dealership_id')::uuid;
 if p_action in ('create','offer') and d is not null then perform pg_advisory_xact_lock(hashtextextended('tradein-dealer:'||d::text,0));end if;
 if p_action='create' then
  if not private.tradein_dealer_authorised(d) then raise exception 'Owner or manager of an active verified dealership required' using errcode='42501';end if;
  select * into t from public.dealership_trade_ins where id=(p_payload->>'tradein_id')::uuid and dealership_id=d;
  if not found then raise exception 'Trade-in record unavailable' using errcode='42501';end if;
  select * into l from public.dealership_leads where id=t.lead_id and dealership_id=d and status not in ('won','lost');
  if not found or l.customer_user_id is null or l.customer_user_id=uid or exists(select 1 from public.dealership_profiles x where x.id=d and x.owner_user_id=l.customer_user_id) or exists(select 1 from public.dealership_staff s where s.dealership_id=d and s.user_id=l.customer_user_id and s.is_active) then raise exception 'Choose a live lead linked to an independent LoadLink customer';end if;
  if not exists(select 1 from auth.users u where u.id=l.customer_user_id and not coalesce(u.is_anonymous,false) and u.deleted_at is null) then raise exception 'Customer account unavailable';end if;
  select * into j from public.job_listings where id=l.listing_id and dealership_id=d and listing_kind in ('vehicle','asset','truck_sale','vehicle_listing') and moderation_status='approved' and lifecycle_status='live' and status='active' and stock_status='available' and price_amount>0;
  if not found then raise exception 'Choose an available, approved vehicle with a recorded selling price';end if;
  vin:=upper(btrim(coalesce(p_payload->>'vin','')));
  if vin !~ '^[A-HJ-NPR-Z0-9]{17}$' then raise exception 'Enter a valid 17-character VIN';end if;
  if t.year is null or t.year<1980 or t.year>extract(year from now())+1 or t.mileage is null or t.mileage<0 or t.mileage>5000000 or length(btrim(coalesce(t.brand,''))) not between 1 and 80 or length(btrim(coalesce(t.model,''))) not between 1 and 100 then raise exception 'Complete make, model, year and mileage on the trade-in first';end if;
  cond:=p_payload->>'condition';amt:=(p_payload->>'settlement')::numeric;
  if cond is null or cond not in ('excellent','good','fair','needs_repair') or amt is null or amt<0 or amt>100000000 or amt<>round(amt,2) then raise exception 'Enter condition and outstanding finance';end if;
  if (select count(*) from private.tradein_network_requests x where x.origin_id=d and x.created_at>now()-interval '1 day')>=20 then raise exception 'Daily request limit reached';end if;
  update private.tradein_network_requests x set state='expired' where ((x.state in ('consent_required','review','open') and x.expires_at<=now()) or (x.state='selected' and x.customer_selected_at is null and (x.expires_at<=now() or exists(select 1 from private.tradein_network_offers z where z.id=x.selected_offer and z.expires_at<=now())))) and (x.tradein_id=t.id or x.vin_hash=encode(extensions.digest(vin,'sha256'),'hex'));
  insert into private.tradein_network_requests(tradein_id,origin_id,customer_id,target_listing_id,target_title,target_price,make,model,vehicle_year,mileage,condition,province,vin_hash,vin_suffix,settlement,created_by)
  values(t.id,d,l.customer_user_id,j.id,j.title,j.price_amount,btrim(t.brand),btrim(t.model),t.year,t.mileage,cond,p_payload->>'province',encode(extensions.digest(vin,'sha256'),'hex'),right(vin,6),amt,uid) returning id into rid;
  perform private.tradein_log(rid,'created');perform private.tradein_notice(l.customer_user_id,rid,'Review your trade-in','Your dealership requests permission to circulate your trade-in specifications.',true);
  return jsonb_build_object('id',rid,'state','consent_required');
 end if;
 rid:=(p_payload->>'request_id')::uuid;
 select * into r from private.tradein_network_requests where id=rid for update;
 if not found then raise exception 'Trade-in unavailable' using errcode='42501';end if;
 is_origin:=coalesce(d=r.origin_id,false) and private.tradein_dealer_authorised(d);
 is_customer:=r.customer_id=uid;
 select buyer_id into buyer from private.tradein_network_offers where id=r.selected_offer and request_id=r.id;
 is_buyer:=coalesce(d=buyer,false) and private.tradein_dealer_authorised(d);
 select owner_user_id into origin_owner from public.dealership_profiles where id=r.origin_id;
 if buyer is not null then select owner_user_id into buyer_owner from public.dealership_profiles where id=buyer;end if;
 if p_action='consent' then
  if not is_customer or r.state<>'consent_required' or r.expires_at<=now() or not private.loadlink_full_identity_ready(uid) or p_payload->>'accept' is distinct from 'true' then raise exception 'Verified customer consent required' using errcode='42501';end if;
  if encode(extensions.digest(upper(btrim(coalesce(p_payload->>'vin',''))),'sha256'),'hex')<>r.vin_hash then raise exception 'VIN does not match the submitted vehicle';end if;
  if not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=rid::text||'/ownership.pdf') or not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=rid::text||'/vehicle.jpg') then raise exception 'Upload the ownership document and vehicle photograph first';end if;
  update private.tradein_network_requests set state='review',consent_at=now() where id=rid;
 elsif p_action='offer' then
  if not private.tradein_dealer_authorised(d) or private.tradein_dealer_conflict(r.origin_id,d,r.customer_id) or d=r.origin_id or uid=r.customer_id or exists(select 1 from public.dealership_profiles a join public.dealership_profiles b on b.id=d where a.id=r.origin_id and a.owner_user_id=b.owner_user_id) or exists(select 1 from public.dealership_staff s where s.dealership_id=r.origin_id and s.user_id=uid and s.is_active) or r.state<>'open' or r.expires_at<=now() or not private.tradein_dealer_active(r.origin_id) then raise exception 'Opportunity unavailable' using errcode='42501';end if;
  amt:=(p_payload->>'amount')::numeric;cond:=p_payload->>'condition';
  if amt is null or amt<=0 or amt>100000000 or amt<>round(amt,2) or cond is null or cond not in ('inspection','documents','both') then raise exception 'Enter a valid offer and conditions';end if;
  select * into o from private.tradein_network_offers where request_id=rid and buyer_id=d and state='active';
  if found and o.amount=amt and o.condition=cond and o.expires_at>now() then return jsonb_build_object('id',rid,'offer_id',o.id,'state',r.state);end if;
  if (select count(*) from private.tradein_network_offers x where x.buyer_id=d and x.created_at>now()-interval '1 day')>=50 or (select count(*) from private.tradein_network_offers x where x.buyer_id=d and x.request_id=rid and x.created_at>now()-interval '1 day')>=5 then raise exception 'Offer limit reached';end if;
  update private.tradein_network_offers set state='superseded' where request_id=rid and buyer_id=d and state='active';
  insert into private.tradein_network_offers(request_id,buyer_id,amount,condition,offered_by) values(rid,d,amt,cond,uid) returning * into o;
  perform private.tradein_log(rid,'offer',o.id);perform private.tradein_notice(origin_owner,rid,'New trade-in offer','A dealership submitted a confidential offer.');
  return jsonb_build_object('id',rid,'offer_id',o.id,'state',r.state);
 elsif p_action='counter' then
  if not is_origin or r.state<>'open' or r.expires_at<=now() then raise exception 'Negotiation unavailable' using errcode='42501';end if;
  amt:=(p_payload->>'amount')::numeric;
  if amt is null or amt<=0 or amt>100000000 or amt<>round(amt,2) then raise exception 'Enter a valid counteroffer';end if;
  select * into o from private.tradein_network_offers where request_id=rid and id=(p_payload->>'offer_id')::uuid and state='active' and expires_at>now();
  if not found or not private.tradein_dealer_active(o.buyer_id) or private.tradein_dealer_conflict(r.origin_id,o.buyer_id,r.customer_id) then raise exception 'Offer unavailable';end if;
  if o.counter_amount=amt then return jsonb_build_object('id',rid,'state',r.state);end if;
  if o.counter_at>now()-interval '1 minute' then raise exception 'Allow the dealership time to respond';end if;
  update private.tradein_network_offers set counter_amount=amt,counter_at=now() where id=o.id;
  perform private.tradein_log(rid,'counter',o.id);select owner_user_id into buyer_owner from public.dealership_profiles where id=o.buyer_id;
  perform private.tradein_notice(buyer_owner,rid,'Trade-in counteroffer','Review the proposed amount and submit a revised offer if you agree.');
  return jsonb_build_object('id',rid,'state',r.state);
 elsif p_action='withdraw_offer' then
  if not private.tradein_dealer_authorised(d) or r.state<>'open' then raise exception 'Offer unavailable' using errcode='42501';end if;
  update private.tradein_network_offers set state='withdrawn' where request_id=rid and id=(p_payload->>'offer_id')::uuid and buyer_id=d and state='active';
  if not found then raise exception 'Offer unavailable' using errcode='42501';end if;
 elsif p_action='select' then
  if not is_origin or r.state<>'open' or r.expires_at<=now() then raise exception 'Selection unavailable' using errcode='42501';end if;
  select * into o from private.tradein_network_offers where id=(p_payload->>'offer_id')::uuid and request_id=rid and state='active' and expires_at>now();
  if not found or not private.tradein_dealer_active(o.buyer_id) or private.tradein_dealer_conflict(r.origin_id,o.buyer_id,r.customer_id) then raise exception 'Offer expired or unavailable';end if;
  if not exists(select 1 from public.job_listings x where x.id=r.target_listing_id and x.dealership_id=r.origin_id and x.price_amount=r.target_price and x.stock_status='available' and x.status='active' and x.moderation_status='approved' and x.lifecycle_status='live') then raise exception 'Target vehicle or price changed; restart the request';end if;
  update private.tradein_network_requests x set state='expired' where x.target_listing_id=r.target_listing_id and x.id<>rid and x.state='selected' and x.customer_selected_at is null and (x.expires_at<=now() or exists(select 1 from private.tradein_network_offers z where z.id=x.selected_offer and z.expires_at<=now()));
  update private.tradein_network_requests set state='selected',selected_offer=o.id,origin_selected_at=now() where id=rid;
  update private.tradein_network_offers set state='selected' where id=o.id;
  perform private.tradein_notice(r.customer_id,rid,'Review selected trade-in offer','Confirm the exact offer and estimated purchase balance in your account.',true);
 elsif p_action='accept' then
  if not is_customer or r.state<>'selected' or r.customer_selected_at is not null or p_payload->>'offer_id' is distinct from r.selected_offer::text or p_payload->>'accept' is distinct from 'true' or not private.loadlink_full_identity_ready(uid) then raise exception 'Customer approval required' using errcode='42501';end if;
  select * into o from private.tradein_network_offers where id=r.selected_offer and request_id=rid and state='selected' and expires_at>now();
  if not found or not private.tradein_dealer_active(o.buyer_id) or private.tradein_dealer_conflict(r.origin_id,o.buyer_id,r.customer_id) or not private.tradein_dealer_active(r.origin_id) or r.expires_at<=now() then raise exception 'Offer expired or dealership unavailable';end if;
  if not exists(select 1 from public.job_listings x where x.id=r.target_listing_id and x.dealership_id=r.origin_id and x.price_amount=r.target_price and x.stock_status='available' and x.status='active' and x.moderation_status='approved' and x.lifecycle_status='live') then raise exception 'Target vehicle or price changed; restart the request';end if;
  update private.tradein_network_requests set customer_selected_at=now() where id=rid;
  update private.tradein_network_offers set state='declined' where request_id=rid and id<>r.selected_offer and state='active';
  perform private.tradein_notice(origin_owner,rid,'Trade-in approved by customer','Arrange inspection and finalise the separate transactions.');
  perform private.tradein_notice(buyer_owner,rid,'Trade-in offer accepted','Arrange inspection and finalise the purchase.');
 elsif p_action in ('confirm_trade','confirm_sale') then
  if r.state<>'selected' or r.customer_selected_at is null or p_payload->>'accept' is distinct from 'true' or (is_customer and not private.loadlink_full_identity_ready(uid)) then raise exception 'Accepted transaction required' using errcode='42501';end if;
  if not private.tradein_dealer_active(r.origin_id) or not private.tradein_dealer_active(buyer) or private.tradein_dealer_conflict(r.origin_id,buyer,r.customer_id) then raise exception 'A dealership is no longer eligible; contact Control Centre';end if;
  if p_action='confirm_trade' and is_customer then update private.tradein_network_requests set customer_trade_confirmed_at=coalesce(customer_trade_confirmed_at,now()) where id=rid;
  elsif p_action='confirm_trade' and is_buyer and not is_customer then update private.tradein_network_requests set buyer_trade_confirmed_at=coalesce(buyer_trade_confirmed_at,now()) where id=rid;
  elsif p_action='confirm_sale' and is_customer then update private.tradein_network_requests set customer_sale_confirmed_at=coalesce(customer_sale_confirmed_at,now()) where id=rid;
  elsif p_action='confirm_sale' and is_origin and not is_customer then update private.tradein_network_requests set origin_sale_confirmed_at=coalesce(origin_sale_confirmed_at,now()) where id=rid;
  else raise exception 'Only the actual transaction parties may confirm' using errcode='42501';end if;
  update private.tradein_network_requests set state='completed' where id=rid and customer_trade_confirmed_at is not null and buyer_trade_confirmed_at is not null and customer_sale_confirmed_at is not null and origin_sale_confirmed_at is not null;
 elsif p_action='withdraw' then
  if not (is_origin or is_customer) or r.customer_selected_at is not null or r.state not in ('consent_required','review','open','selected') then raise exception 'Withdrawal unavailable' using errcode='42501';end if;
  update private.tradein_network_requests set state='withdrawn' where id=rid;
  update private.tradein_network_offers set state='declined' where request_id=rid and state in ('active','selected');
 elsif p_action='dispute' then
  if not (is_origin or is_customer or is_buyer) or r.state<>'selected' or r.customer_selected_at is null then raise exception 'Dispute unavailable' using errcode='42501';end if;
  update private.tradein_network_requests set state='disputed' where id=rid;
  perform private.tradein_notice(origin_owner,rid,'Trade-in dispute','A participant has paused the transaction for review.');
  perform private.tradein_notice(buyer_owner,rid,'Trade-in dispute','A participant has paused the transaction for review.');
  perform private.tradein_notice(r.customer_id,rid,'Trade-in dispute','The transaction has been paused for review.',true);
 else raise exception 'Invalid action';end if;
 perform private.tradein_log(rid,p_action,r.selected_offer);
 return jsonb_build_object('id',rid,'state',(select state from private.tradein_network_requests where id=rid));
end $$;
revoke execute on function public.loadlink_tradein_network_action(text,jsonb) from public,anon;
grant execute on function public.loadlink_tradein_network_action(text,jsonb) to authenticated;

create function public.loadlink_tradein_staff_queue() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not private.tradein_session_ok() or not public.loadlink_is_staff(array['moderator','operations','admin','owner']) then raise exception 'Staff permission required' using errcode='42501';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'state',r.state,'make',r.make,'model',r.model,'year',r.vehicle_year,'mileage',r.mileage,'province',r.province,'vin_suffix',r.vin_suffix,'origin',d.name,'verified_customer_name',(select v.full_name from public.verification_requests v where v.user_id=r.customer_id and v.status='verified' limit 1),'consent_at',r.consent_at,'ownership_uploaded',exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/ownership.pdf'),'photo_uploaded',exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=r.id::text||'/vehicle.jpg'),'created_at',r.created_at,'offer_count',(select count(*) from private.tradein_network_offers o where o.request_id=r.id),'events',(select coalesce(jsonb_agg(jsonb_build_object('action',e.action,'actor_id',e.actor_id,'recorded_at',e.recorded_at) order by e.recorded_at desc),'[]'::jsonb) from private.tradein_network_events e where e.request_id=r.id)) order by r.created_at desc),'[]'::jsonb) from (select * from private.tradein_network_requests order by created_at desc limit 100) r join public.dealership_profiles d on d.id=r.origin_id);
end $$;
revoke execute on function public.loadlink_tradein_staff_queue() from public,anon;
grant execute on function public.loadlink_tradein_staff_queue() to authenticated;

create function public.loadlink_tradein_staff_review(p_id uuid,p_decision text,p_reason text,p_document_vin text default null) returns boolean language plpgsql security definer set search_path='' as $$
declare r private.tradein_network_requests%rowtype; ownerid uuid;
begin
 if not private.tradein_session_ok() or not public.loadlink_is_staff(array['moderator','operations','admin','owner']) then raise exception 'Staff permission required' using errcode='42501';end if;
 if p_decision is null or p_decision not in ('open','rejected','disputed','resume','close_unresolved') or length(btrim(coalesce(p_reason,''))) not between 10 and 1000 then raise exception 'Record a review reason';end if;
 select * into r from private.tradein_network_requests where id=p_id for update;
 if not found or (p_decision in ('open','rejected') and r.state<>'review') or (p_decision='disputed' and r.state not in ('open','selected')) or (p_decision in ('resume','close_unresolved') and r.state<>'disputed') then raise exception 'Review unavailable';end if;
 if p_decision='open' and (p_document_vin is null or encode(extensions.digest(upper(btrim(p_document_vin)),'sha256'),'hex')<>r.vin_hash or not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=p_id::text||'/ownership.pdf') or not exists(select 1 from storage.objects x where x.bucket_id='loadlink-tradein-evidence' and x.name=p_id::text||'/vehicle.jpg') or r.consent_at is null or r.expires_at<=now() or not private.tradein_dealer_active(r.origin_id) or not private.loadlink_full_identity_ready(r.customer_id)) then raise exception 'Consent, verification or eligibility no longer valid';end if;
 if p_decision='resume' then
  if r.consent_at is null or not private.tradein_dealer_active(r.origin_id) or not private.loadlink_full_identity_ready(r.customer_id) then raise exception 'Consent or eligibility no longer valid';end if;
  if r.selected_offer is null then
   if r.expires_at<=now() then raise exception 'Request expired; close it without completion';end if;
   update private.tradein_network_requests set state='open' where id=p_id;
  else
   if not exists(select 1 from private.tradein_network_offers o where o.id=r.selected_offer and o.request_id=r.id and o.state='selected' and private.tradein_dealer_active(o.buyer_id) and not private.tradein_dealer_conflict(r.origin_id,o.buyer_id,r.customer_id) and (r.customer_selected_at is not null or (r.expires_at>now() and o.expires_at>now()))) then raise exception 'Selected offer or dealership unavailable';end if;
   update private.tradein_network_requests set state='selected' where id=p_id;
  end if;
 elsif p_decision='close_unresolved' then
  update private.tradein_network_requests set state='closed_unresolved' where id=p_id;
  update private.tradein_network_offers set state='declined' where request_id=p_id and state in ('active','selected');
 else
  update private.tradein_network_requests set state=p_decision where id=p_id;
 end if;
 update private.tradein_network_requests set review_at=now(),reviewed_by=auth.uid(),review_reason=left(btrim(p_reason),1000) where id=p_id;
 perform private.tradein_log(p_id,'staff_'||p_decision);
 if p_decision='open' then
  perform private.tradein_notice(z.owner_user_id,p_id,'Matching trade-in opportunity','A reviewed vehicle matches a make in your current inventory.') from (select d.owner_user_id from public.dealership_profiles d where d.id<>r.origin_id and private.tradein_dealer_active(d.id) and not private.tradein_dealer_conflict(r.origin_id,d.id,r.customer_id) and exists(select 1 from public.job_listings v where v.dealership_id=d.id and v.moderation_status='approved' and v.lifecycle_status='live' and v.stock_status='available' and lower(btrim(v.brand))=lower(btrim(r.make))) order by d.id limit 20) z;
 end if;
 select owner_user_id into ownerid from public.dealership_profiles where id=r.origin_id;
 perform private.tradein_notice(ownerid,p_id,'Trade-in review updated','Review the request in the Dealership Centre.');
 perform private.tradein_notice(r.customer_id,p_id,'Trade-in review updated','Review your request in LoadLink.',true);
 return true;
end $$;
revoke execute on function public.loadlink_tradein_staff_review(uuid,text,text,text) from public,anon;
grant execute on function public.loadlink_tradein_staff_review(uuid,text,text,text) to authenticated;

-- Prevent any permissive policy from another Storage feature granting cross-bucket access.
create policy "Trade-in strict evidence read boundary" on storage.objects as restrictive for select to authenticated using(bucket_id<>'loadlink-tradein-evidence' or public.loadlink_tradein_evidence_access(name,false));
create policy "Trade-in strict evidence insert boundary" on storage.objects as restrictive for insert to authenticated with check(bucket_id<>'loadlink-tradein-evidence' or public.loadlink_tradein_evidence_access(name,true));
create policy "Trade-in evidence cannot be overwritten" on storage.objects as restrictive for update to authenticated using(bucket_id<>'loadlink-tradein-evidence') with check(bucket_id<>'loadlink-tradein-evidence');
create policy "Trade-in strict evidence deletion boundary" on storage.objects as restrictive for delete to authenticated using(bucket_id<>'loadlink-tradein-evidence' or public.loadlink_tradein_evidence_access(name,true));
