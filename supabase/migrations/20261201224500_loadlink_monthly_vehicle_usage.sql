-- Count successful new listings, including stock created under an unlimited plan.
-- Deleting a listing does not restore its consumed monthly allowance.
-- Existing live records can be seeded; historic deletions without a listing type cannot be reconstructed.
lock table public.job_listings in share row exclusive mode;
create table if not exists private.loadlink_monthly_vehicle_usage (
 user_id uuid not null references auth.users(id) on delete cascade,
 month_start date not null,
 used integer not null check(used>=0),
 primary key(user_id,month_start)
);
alter table private.loadlink_monthly_vehicle_usage enable row level security;
revoke all on private.loadlink_monthly_vehicle_usage from public,anon,authenticated;
insert into private.loadlink_monthly_vehicle_usage(user_id,month_start,used)
 select j.user_id,date_trunc('month',now() at time zone 'Africa/Johannesburg')::date,count(*)::int
 from public.job_listings j join auth.users u on u.id=j.user_id
 where j.listing_kind='vehicle' and j.created_at>=date_trunc('month',now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'
 and j.created_at<(date_trunc('month',now() at time zone 'Africa/Johannesburg')+interval '1 month') at time zone 'Africa/Johannesburg'
 group by j.user_id on conflict(user_id,month_start) do nothing;
CREATE OR REPLACE FUNCTION public.loadlink_enforce_vehicle_monthly_quota()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_plan text; v_limit integer; v_used integer; v_start timestamptz; v_end timestamptz;
begin
 if tg_op='UPDATE' then
   if new.photos is distinct from old.photos and new.listing_kind='vehicle' then
     v_plan:=coalesce(public.loadlink_active_plan(new.user_id),'standard');
     v_limit:=case when new.dealership_id is not null or v_plan='dealer' then 30 when v_plan='pro' then 10 else 2 end;
     if coalesce(cardinality(new.photos),0)>v_limit then raise exception 'PHOTO_LIMIT_EXCEEDED:%',v_limit using errcode='P0001'; end if;
   end if;
   return new;
 end if;
 if new.listing_kind <> 'vehicle' or new.user_id is null then return new; end if;
 v_plan:=coalesce(public.loadlink_active_plan(new.user_id),'standard');
 if new.dealership_id is not null or v_plan='dealer' then v_limit:=30;
 elsif v_plan='pro' then v_limit:=10;
 else v_limit:=2; end if;
 if coalesce(cardinality(new.photos),0)>v_limit then raise exception 'PHOTO_LIMIT_EXCEEDED:%',v_limit using errcode='P0001'; end if;
 if v_plan='dealer' or new.dealership_id is not null then return new; end if;
 v_start:=(date_trunc('month',now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg');
 v_end:=v_start+interval '1 month';
 perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,276));
 select coalesce((select used from private.loadlink_monthly_vehicle_usage where user_id=new.user_id and month_start=(v_start at time zone 'Africa/Johannesburg')::date),0) into v_used;
 if v_used >= (case when v_plan='pro' then 10 else 5 end) then
   raise exception 'MONTHLY_VEHICLE_LIMIT_REACHED:%',(case when v_plan='pro' then 10 else 5 end) using errcode='P0001';
 end if;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_vehicle_preflight(p_vin text DEFAULT ''::text, p_registration text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_owner uuid:=auth.uid();v_vin text;v_reg text;
 v_owned boolean:=false;v_other boolean:=false;v_plan text;
 v_count integer;v_first timestamptz;v_last timestamptz;v_limit integer;
BEGIN
 IF v_owner IS NULL THEN RAISE EXCEPTION 'SIGN_IN_REQUIRED'; END IF;
 v_vin:=upper(regexp_replace(coalesce(p_vin,''),'[^a-zA-Z0-9]','','g'));
 v_reg:=upper(regexp_replace(coalesce(p_registration,''),'[^a-zA-Z0-9]','','g'));
 IF length(v_vin)>=6 OR length(v_reg)>=5 THEN
   SELECT coalesce(bool_or(j.user_id=v_owner),false),coalesce(bool_or(j.user_id<>v_owner),false)
   INTO v_owned,v_other
   FROM (
     SELECT d.listing_id,d.vin,d.registration_number FROM public.truck_listing_details d
     UNION ALL
     SELECT c.listing_id,c.vin_normalized,c.plate_normalized FROM public.vehicle_identity_claims c
   ) x JOIN public.job_listings j ON j.id=x.listing_id
   WHERE j.listing_kind='vehicle' AND j.status='active'
     AND coalesce(j.stock_status,'available') NOT IN ('removed','sold','unavailable')
     AND (j.expires_at IS NULL OR j.expires_at>now())
     AND ((length(v_vin)>=6 AND upper(regexp_replace(x.vin,'[^a-zA-Z0-9]','','g'))=v_vin)
       OR (length(v_reg)>=5 AND upper(regexp_replace(x.registration_number,'[^a-zA-Z0-9]','','g'))=v_reg));
 END IF;
 v_plan:=coalesce(public.loadlink_active_plan(v_owner),'standard');
 v_limit:=CASE WHEN v_plan='dealer' THEN NULL WHEN v_plan='pro' THEN 10 ELSE 5 END;
 v_first:=date_trunc('month',now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
 v_last:=(date_trunc('month',now() at time zone 'Africa/Johannesburg')+interval '1 month') at time zone 'Africa/Johannesburg';
 SELECT coalesce((select used from private.loadlink_monthly_vehicle_usage where user_id=v_owner and month_start=(v_first at time zone 'Africa/Johannesburg')::date),0) INTO v_count;
 RETURN jsonb_build_object('owned_duplicate',v_owned,'identity_requires_review',v_other,
   'monthly_used',v_count,'monthly_limit',v_limit,
   'photo_limit',CASE WHEN v_plan='dealer' THEN 30 WHEN v_plan='pro' THEN 10 ELSE 2 END,
   'package',v_plan);
END $function$
;
create or replace function private.loadlink_record_vehicle_usage() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.listing_kind='vehicle' and new.user_id is not null and exists(select 1 from auth.users where id=new.user_id) then
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,276));
  insert into private.loadlink_monthly_vehicle_usage as u(user_id,month_start,used)
  values(new.user_id,date_trunc('month',now() at time zone 'Africa/Johannesburg')::date,1)
  on conflict(user_id,month_start) do update set used=u.used+1;
 end if;
 return new;
end $$;
revoke all on function private.loadlink_record_vehicle_usage() from public,anon,authenticated;
drop trigger if exists loadlink_record_vehicle_usage on public.job_listings;
create trigger loadlink_record_vehicle_usage after insert on public.job_listings for each row execute function private.loadlink_record_vehicle_usage();
