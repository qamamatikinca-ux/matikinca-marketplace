-- STAGED: deploy only with compatible profile/recovery UI; never expose fingerprints.
-- ID numbers are used for account recovery only, not document approval.
create table if not exists private.loadlink_recovery_identities (
  user_id uuid primary key references auth.users(id) on delete cascade,
  fingerprint bytea not null,
  document_type text not null check(document_type in ('south_african_id','passport')),
  enrolled_at timestamptz not null default now()
);
alter table private.loadlink_recovery_identities enable row level security;
revoke all on private.loadlink_recovery_identities from public,anon,authenticated;
create or replace function private.loadlink_recovery_expected(p_user uuid) returns bytea
language sql stable security definer set search_path='' as $fn$
select coalesce(
 (select c.fingerprint from private.loadlink_identity_claims c join public.verification_requests v on v.id=c.request_id and v.user_id=c.user_id where c.user_id=p_user and v.status='verified' order by c.confirmed_at desc nulls last limit 1),
 (select b.fingerprint from private.loadlink_basic_identity_details b where b.user_id=p_user),
 (select r.fingerprint from private.loadlink_recovery_identities r where r.user_id=p_user)
)
$fn$;
revoke all on function private.loadlink_recovery_expected(uuid) from public,anon,authenticated;
create or replace function public.loadlink_complete_my_profile_with_recovery_id(p_payload jsonb,p_type text,p_number text,p_issuer text)
returns jsonb language plpgsql security definer set search_path='' as $fn$
declare uid uuid:=auth.uid(); expected bytea; fp bytea; result jsonb;
begin
 if uid is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or not exists(select 1 from auth.users u where u.id=uid and u.email_confirmed_at is not null) then raise exception 'EMAIL_VERIFICATION_REQUIRED';end if;
 if not exists(select 1 from auth.sessions s where s.id::text=auth.jwt()->>'session_id' and s.user_id=uid and (s.not_after is null or s.not_after>now())) then raise exception 'SIGN_IN_REQUIRED';end if;
 perform pg_advisory_xact_lock(hashtext(uid::text||':recovery-id'));
 expected:=private.loadlink_recovery_expected(uid);
 -- An existing completed account without an identity must first sign in normally.
 if expected is null and exists(select 1 from public.profiles p where p.id=uid and p.onboarding_complete) and not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method' in ('password','oauth')) then raise exception 'RECOVERY_ID_LOCKED';end if;
 fp:=private.loadlink_document_fingerprint(p_type,p_number,p_issuer);
 if expected is not null and expected<>fp then raise exception 'RECOVERY_ID_MISMATCH';end if;
 insert into private.loadlink_recovery_identities(user_id,fingerprint,document_type) values(uid,fp,p_type) on conflict(user_id) do nothing;
 result:=public.loadlink_complete_my_profile(p_payload - 'id_number' - 'passport_number' - 'document_number');
 return result;
end $fn$;
revoke all on function public.loadlink_complete_my_profile_with_recovery_id(jsonb,text,text,text) from public,anon;
grant execute on function public.loadlink_complete_my_profile_with_recovery_id(jsonb,text,text,text) to authenticated;
create or replace function public.loadlink_check_recovery_identity(p_type text,p_number text,p_issuer text)
returns text language plpgsql security definer set search_path='' as $fn$
declare uid uuid:=auth.uid(); fp bytea; expected bytea;
begin
 if uid is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or not exists(select 1 from auth.users u join auth.sessions s on s.user_id=u.id where u.id=uid and u.email_confirmed_at is not null and s.id::text=auth.jwt()->>'session_id' and s.created_at>now()-interval '10 minutes' and (s.not_after is null or s.not_after>now())) then return 'unavailable';end if;
 if not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method' in ('otp','magiclink') and case when (m->>'timestamp')~'^[0-9]+$' then to_timestamp((m->>'timestamp')::double precision)>now()-interval '10 minutes' else false end) then return 'unavailable';end if;
 -- Return (rather than raise) on mismatch so failed attempt counters persist.
 perform public.loadlink_enforce_rate_limit('password-recovery:identity',5,900);
 expected:=private.loadlink_recovery_expected(uid);
 if expected is null then return 'not_enrolled';end if;
 begin fp:=private.loadlink_document_fingerprint(p_type,p_number,p_issuer);exception when invalid_parameter_value then return 'mismatch';end;
 if fp=expected then return 'matched';end if;
 return 'mismatch';
end $fn$;
revoke all on function public.loadlink_check_recovery_identity(text,text,text) from public,anon;
grant execute on function public.loadlink_check_recovery_identity(text,text,text) to authenticated;
-- IMPORTANT: this is an application-level recovery check only. Supabase's native
-- Auth updateUser endpoint is independent of this RPC. Do not describe as an
-- unbypassable provider-wide password change policy. Review supported provider
-- controls and run end-to-end recovery tests before mandatory rollout.
