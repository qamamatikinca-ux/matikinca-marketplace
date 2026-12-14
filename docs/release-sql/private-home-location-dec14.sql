-- Optional private route origin; never part of public profile or listings.
begin;
create table if not exists public.loadlink_private_home_location(
 user_id uuid primary key references auth.users(id) on delete cascade,
 address text not null check(char_length(btrim(address)) between 3 and 220),
 latitude double precision,
 longitude double precision,
 updated_at timestamptz not null default now(),
 constraint ll_home_coordinate_pair check((latitude is null and longitude is null) or (latitude is not null and longitude is not null and latitude between -35 and -22 and longitude between 16 and 33))
);
alter table public.loadlink_private_home_location enable row level security;
revoke all on public.loadlink_private_home_location from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.loadlink_private_home_location to authenticated;
drop policy if exists ll_private_home_owner on public.loadlink_private_home_location;
create policy ll_private_home_owner on public.loadlink_private_home_location for all to authenticated
using((select auth.uid())=user_id and coalesce((select auth.jwt())->>'is_anonymous','false')='false')
with check((select auth.uid())=user_id and coalesce((select auth.jwt())->>'is_anonymous','false')='false');
commit;
