-- Two-party completion attribution. Stage with the matching marketplace release.
create table private.loadlink_work_confirmations (
 id uuid primary key default gen_random_uuid(),
 listing_id uuid not null references public.job_listings(id) on delete cascade,
 poster_id uuid not null references auth.users(id),
 worker_id uuid not null references auth.users(id),
 thread_id uuid references public.listing_guest_threads(id) on delete set null,
 source text not null check(source in ('award','driver_assignment','conversation')),
 poster_name text not null, worker_name text not null, title text not null, listing_kind text not null check(listing_kind in ('job','contract')),
 state text not null default 'pending' check(state in ('pending','confirmed','disputed','withdrawn')),
 requested_by uuid not null references auth.users(id),
 requested_at timestamptz not null default now(),
 responded_at timestamptz,
 note text not null default '' check(length(note)<=1500),
 check(poster_id<>worker_id and requested_by in (poster_id,worker_id))
);
alter table private.loadlink_work_confirmations enable row level security;
revoke all on private.loadlink_work_confirmations from public,anon,authenticated;
create unique index work_confirmation_active_listing on private.loadlink_work_confirmations(listing_id) where state in ('pending','confirmed');
create index work_confirmation_poster on private.loadlink_work_confirmations(poster_id,requested_at desc);
create index work_confirmation_worker on private.loadlink_work_confirmations(worker_id,requested_at desc);

create or replace function private.loadlink_completion_candidates(p_listing uuid)
returns table(worker_id uuid,worker_name text,thread_id uuid,source text)
language sql stable security definer set search_path='' as $$
 with j as (select id,user_id from public.job_listings where id=p_listing),
 candidates as (
 select t.buyer_user_id worker_id,coalesce(nullif(p.full_name,''),nullif(t.buyer_name,''),'LoadLink participant') worker_name,t.id thread_id,
 case when exists(select 1 from public.job_offer_awards a where a.listing_id=t.listing_id and a.thread_id=t.id and a.poster_user_id=j.user_id and a.transporter_user_id=t.buyer_user_id and a.status='confirmed') then 'award' else 'conversation' end source,
 case when exists(select 1 from public.job_offer_awards a where a.listing_id=t.listing_id and a.thread_id=t.id and a.poster_user_id=j.user_id and a.transporter_user_id=t.buyer_user_id and a.status='confirmed') then 1 else 3 end rank
 from j join public.listing_guest_threads t on t.listing_id=j.id left join public.profiles p on p.id=t.buyer_user_id
 where t.request_status='accepted' and t.buyer_user_id is not null and t.buyer_user_id<>j.user_id
 union all
 select a.driver_user_id,coalesce(nullif(a.driver_display_name,''),'Assigned driver'),null::uuid,'driver_assignment',2
 from j join public.job_driver_assignments a on a.listing_id=j.id
 join public.driver_profiles d on d.id=a.driver_profile_id and d.user_id=a.driver_user_id and d.status='approved'
 where a.status in ('accepted','in_transit','delivery_reported','completed') and a.driver_user_id<>j.user_id and
 (a.operator_user_id=j.user_id or exists(select 1 from public.job_offer_awards w where w.id=a.award_id and w.listing_id=j.id and w.poster_user_id=j.user_id and w.transporter_user_id=a.operator_user_id and w.status='confirmed'))
 )
 select distinct on (c.worker_id) c.worker_id,c.worker_name,c.thread_id,c.source from candidates c
 where not public.loadlink_marketplace_is_restricted(c.worker_id)
 order by c.worker_id,c.rank,c.thread_id nulls last
$$;
revoke execute on function private.loadlink_completion_candidates(uuid) from public,anon,authenticated;

create or replace function public.loadlink_work_completion_details(p_listing uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); j public.job_listings%rowtype; c jsonb; r jsonb;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000';end if;
 select * into j from public.job_listings where id=p_listing and listing_kind in ('job','contract');
 if not found then raise exception 'Work record unavailable' using errcode='42501';end if;
 if uid<>j.user_id and not exists(select 1 from private.loadlink_completion_candidates(p_listing) x where x.worker_id=uid) and not exists(select 1 from private.loadlink_work_confirmations x where x.listing_id=p_listing and x.worker_id=uid) then raise exception 'Work record unavailable' using errcode='42501';end if;
 select coalesce(jsonb_agg(to_jsonb(x) order by case x.source when 'award' then 1 when 'driver_assignment' then 2 else 3 end,x.worker_name),'[]'::jsonb) into c from private.loadlink_completion_candidates(p_listing) x where uid=j.user_id or x.worker_id=uid;
 select coalesce(jsonb_agg(to_jsonb(x) order by x.requested_at desc),'[]'::jsonb) into r from private.loadlink_work_confirmations x where x.listing_id=p_listing and uid in (x.poster_id,x.worker_id);
 return jsonb_build_object('listing_id',j.id,'title',j.title,'kind',j.listing_kind,'poster_name',j.posted_by,'is_poster',uid=j.user_id,'viewer_id',uid,'candidates',c,'requests',r,
 'eligible',j.status in ('active','filled') and j.moderation_status='approved' and coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) is not null and (coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) at time zone 'Africa/Johannesburg')::date <= (now() at time zone 'Africa/Johannesburg')::date and not exists(select 1 from public.job_closures z where z.listing_id=j.id));
end $$;
revoke execute on function public.loadlink_work_completion_details(uuid) from public,anon;
grant execute on function public.loadlink_work_completion_details(uuid) to authenticated;

create or replace function public.loadlink_my_work_confirmations(p_kind text)
returns setof jsonb language sql stable security definer set search_path='' as $$
 select to_jsonb(r) from private.loadlink_work_confirmations r where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and auth.uid() in (r.poster_id,r.worker_id) and r.listing_kind=p_kind order by r.requested_at desc limit 100
$$;
revoke execute on function public.loadlink_my_work_confirmations(text) from public,anon;
grant execute on function public.loadlink_my_work_confirmations(text) to authenticated;

create or replace function public.loadlink_request_work_completion(p_listing uuid,p_worker uuid,p_note text default '')
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); j public.job_listings%rowtype; c record; r private.loadlink_work_confirmations%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000';end if;
 select * into j from public.job_listings where id=p_listing for update;
 if not found or j.listing_kind not in ('job','contract') or j.moderation_status<>'approved' or j.status not in ('active','filled') then raise exception 'Work is not available for completion';end if;
 if uid not in (j.user_id,p_worker) or p_worker=j.user_id then raise exception 'Only the two participants can request completion' using errcode='42501';end if;
 if public.loadlink_marketplace_is_restricted(j.user_id) or public.loadlink_marketplace_is_restricted(p_worker) then raise exception 'An account is restricted';end if;
 if coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) is null or (coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) at time zone 'Africa/Johannesburg')::date>(now() at time zone 'Africa/Johannesburg')::date then raise exception 'The scheduled completion date has not arrived';end if;
 select * into c from private.loadlink_completion_candidates(j.id) x where x.worker_id=p_worker;
 if not found then raise exception 'Choose an eligible LoadLink participant' using errcode='42501';end if;
 if exists(select 1 from public.job_closures z where z.listing_id=j.id) then raise exception 'Work is already closed';end if;
 select * into r from private.loadlink_work_confirmations x where x.listing_id=j.id and x.state in ('pending','confirmed');
 if found then
  if r.worker_id=p_worker and r.requested_by=uid and r.state='pending' then return r.id;end if;
  raise exception 'A completion request already exists. Open History to review it.';
 end if;
 if (select count(*) from private.loadlink_work_confirmations x where x.requested_by=uid and x.requested_at>now()-interval '1 day')>=20 then raise exception 'Too many completion requests today';end if;
 insert into private.loadlink_work_confirmations(listing_id,poster_id,worker_id,thread_id,source,poster_name,worker_name,title,listing_kind,requested_by,note)
 values(j.id,j.user_id,p_worker,c.thread_id,c.source,coalesce(nullif(j.posted_by,''),'Original poster'),c.worker_name,j.title,j.listing_kind,uid,left(coalesce(p_note,''),1500)) returning * into r;
 insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) values(case when uid=j.user_id then p_worker else j.user_id end,'work_completion_requested','Confirm completed work',r.title||': review the completion request from your counterpart.','job_listing',j.id,'/history/completion/'||j.id::text);
 return r.id;
end $$;
revoke execute on function public.loadlink_request_work_completion(uuid,uuid,text) from public,anon;
grant execute on function public.loadlink_request_work_completion(uuid,uuid,text) to authenticated;

-- Only the exact confirmed counterpart can read a new completed-work record.
create or replace function public.loadlink_can_read_work_closure(p_listing uuid,p_thread uuid,p_poster uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and (
  auth.uid()=p_poster or exists(select 1 from private.loadlink_work_confirmations r where r.listing_id=p_listing and r.poster_id=p_poster and r.worker_id=auth.uid() and r.state='confirmed')
  or (not exists(select 1 from private.loadlink_work_confirmations r where r.listing_id=p_listing and r.state='confirmed') and exists(select 1 from public.listing_guest_threads t where t.id=p_thread and t.listing_id=p_listing and t.buyer_user_id=auth.uid()))
 )
$$;
revoke execute on function public.loadlink_can_read_work_closure(uuid,uuid,uuid) from public,anon;
grant execute on function public.loadlink_can_read_work_closure(uuid,uuid,uuid) to authenticated;
alter policy "Posters and closure chat participants read history" on public.job_closures to authenticated using(public.loadlink_can_read_work_closure(listing_id,thread_id,closed_by));

-- Enforce exact candidate selection at the server even if an older client attempts direct closure.
create or replace function public.loadlink_job_closure_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
declare j public.job_listings%rowtype; r private.loadlink_work_confirmations%rowtype; uid uuid:=auth.uid();
begin
 select * into j from public.job_listings where id=new.listing_id for update;
 if not found or j.user_id is distinct from new.closed_by or uid is null or j.listing_kind not in ('job','contract') or j.moderation_status<>'approved' or j.status not in ('active','filled') then raise exception 'Work cannot be closed';end if;
 if new.outcome<>'completed' then raise exception 'Only completed work can enter History';end if;
 if coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) is null or (coalesce(j.work_ends_at,case when j.listing_kind='job' then j.work_starts_at end) at time zone 'Africa/Johannesburg')::date>(now() at time zone 'Africa/Johannesburg')::date then raise exception 'The scheduled completion date has not arrived';end if;
 select * into r from private.loadlink_work_confirmations x where x.listing_id=j.id and x.state='confirmed';
 if found then
  if uid not in (r.poster_id,r.worker_id) or new.thread_id is distinct from r.thread_id then raise exception 'Completion attribution does not match the confirmed work';end if;
 elsif uid<>j.user_id or new.thread_id is not null or exists(select 1 from private.loadlink_completion_candidates(j.id)) or exists(select 1 from private.loadlink_work_confirmations x where x.listing_id=j.id and x.state='pending') then
  raise exception 'Select the actual completing participant and obtain confirmation in History';
 end if;
 new.title:=coalesce(j.title,'');new.listing_kind:=j.listing_kind;new.city:=coalesce(j.city,'');new.rate:=coalesce(j.rate,'');new.closed_at:=now();
 return new;
end $$;

-- Worker-side final confirmation may archive only the exact mutually confirmed listing, changing no other fields.
do $patch$
declare original text; patched text; needle text:='  if tg_op=''UPDATE'' and old.user_id is distinct from auth.uid() then raise exception ''Only the listing owner can update this listing''; end if;';
begin
 select pg_get_functiondef('public.loadlink_enforce_listing_rules()'::regprocedure) into original;
 patched:=replace(original,needle,$code$
  if tg_op='UPDATE' and old.user_id is distinct from auth.uid() then
    if new.status='closed' and new.lifecycle_status='archived' and old.listing_kind in ('job','contract')
       and (to_jsonb(new)-array['status','lifecycle_status','updated_at'])=(to_jsonb(old)-array['status','lifecycle_status','updated_at'])
       and exists(select 1 from private.loadlink_work_confirmations r join public.job_closures c on c.listing_id=r.listing_id and c.closed_by=r.poster_id and c.outcome='completed' where r.listing_id=old.id and r.poster_id=old.user_id and r.worker_id=auth.uid() and r.state='confirmed') then return new;end if;
    raise exception 'Only the listing owner can update this listing';
  end if;
$code$);
 if patched=original then raise exception 'Listing owner guard changed; inspect before migration';end if;
 execute patched;
end $patch$;

create or replace function public.loadlink_respond_work_completion(p_request uuid,p_decision text)
returns text language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); r private.loadlink_work_confirmations%rowtype; j public.job_listings%rowtype;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000';end if;
 select * into r from private.loadlink_work_confirmations where id=p_request;
 if not found or uid not in (r.poster_id,r.worker_id) then raise exception 'Request unavailable' using errcode='42501';end if;
 select * into j from public.job_listings where id=r.listing_id for update;
 select * into r from private.loadlink_work_confirmations where id=p_request for update;
 if r.state<>'pending' then return r.state;end if;
 if p_decision='withdraw' and uid=r.requested_by then
  update private.loadlink_work_confirmations set state='withdrawn',responded_at=now() where id=r.id;
  return 'withdrawn';
 end if;
 if uid=r.requested_by or p_decision not in ('confirm','dispute') then raise exception 'Only the other participant can respond' using errcode='42501';end if;
 if p_decision='dispute' then
  update private.loadlink_work_confirmations set state='disputed',responded_at=now() where id=r.id;
  insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) values(r.requested_by,'work_completion_disputed','Completion not confirmed','The other participant did not confirm '||r.title||'. No completed-work credit was awarded.','job_listing',r.listing_id,'/history/completion/'||r.listing_id::text);
  return 'disputed';
 end if;
 if public.loadlink_marketplace_is_restricted(r.poster_id) or public.loadlink_marketplace_is_restricted(r.worker_id) then raise exception 'An account is restricted';end if;
 if j.user_id<>r.poster_id or not exists(select 1 from private.loadlink_completion_candidates(r.listing_id) x where x.worker_id=r.worker_id and x.thread_id is not distinct from r.thread_id) then raise exception 'The selected participant is no longer eligible';end if;
 update private.loadlink_work_confirmations set state='confirmed',responded_at=now() where id=r.id;
 insert into public.job_closures(listing_id,thread_id,closed_by,outcome,note) values(r.listing_id,r.thread_id,r.poster_id,'completed',r.note);
 insert into public.user_notifications(user_id,type,title,message,entity_type,entity_id,action_url) select person,'work_completion_confirmed','Completed work recorded',r.title||' has been confirmed by both parties.','job_listing',r.listing_id,'/history/completion/'||r.listing_id::text from unnest(array[r.poster_id,r.worker_id]) person;
 return 'confirmed';
end $$;
revoke execute on function public.loadlink_respond_work_completion(uuid,text) from public,anon;
grant execute on function public.loadlink_respond_work_completion(uuid,text) to authenticated;

-- Driver History must not credit a different driver merely because they were once assigned to the same listing.
create or replace function public.loadlink_my_driver_completed_jobs()
returns table(assignment_id uuid,listing_id uuid,job_title text,listing_kind text,closed_at timestamptz,rating numeric)
language sql stable security definer set search_path='' as $$
 select distinct on (a.listing_id) a.id,c.listing_id,c.title,c.listing_kind,c.closed_at,f.rating::numeric
 from public.job_driver_assignments a
 join public.job_closures c on c.listing_id=a.listing_id and c.outcome='completed'
 left join public.driver_completion_feedback f on f.listing_id=a.listing_id and f.driver_profile_id=a.driver_profile_id
 where auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
 and a.driver_user_id=auth.uid() and a.status in ('accepted','in_transit','delivery_reported','completed')
 and exists(select 1 from private.loadlink_work_confirmations r where r.listing_id=c.listing_id and r.worker_id=a.driver_user_id and r.state='confirmed')
 order by a.listing_id,c.closed_at desc
$$;
revoke execute on function public.loadlink_my_driver_completed_jobs() from public,anon;
grant execute on function public.loadlink_my_driver_completed_jobs() to authenticated;
create or replace function public.loadlink_can_rate_confirmed_driver(p_listing uuid,p_assignment uuid,p_profile uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(
 select 1 from private.loadlink_work_confirmations r
 join public.job_driver_assignments a on a.listing_id=r.listing_id and a.driver_user_id=r.worker_id
 where r.listing_id=p_listing and r.poster_id=auth.uid() and r.state='confirmed' and a.id=p_assignment and a.driver_profile_id=p_profile and a.status in ('accepted','in_transit','delivery_reported','completed'))
$$;
revoke execute on function public.loadlink_can_rate_confirmed_driver(uuid,uuid,uuid) from public,anon;
grant execute on function public.loadlink_can_rate_confirmed_driver(uuid,uuid,uuid) to authenticated;
create policy "Only mutually confirmed driver receives feedback" on public.driver_completion_feedback as restrictive for insert to authenticated with check(public.loadlink_can_rate_confirmed_driver(listing_id,assignment_id,driver_profile_id));
