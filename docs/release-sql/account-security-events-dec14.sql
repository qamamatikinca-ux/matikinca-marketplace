-- REVIEW ONLY: audit capture already applied separately. Do not enable these authorization changes until compatible marketplace code is live and fresh-email proof tested.
-- Guard the existing code RPC implementations, without exposing or copying their hashes.
create schema if not exists ll_account_security_private;
revoke all on schema ll_account_security_private from public,anon,authenticated;
create table ll_account_security_private.consumed_proofs(session_id uuid primary key,user_id uuid not null,used_at timestamptz not null default now());
alter table ll_account_security_private.consumed_proofs enable row level security;
revoke all on ll_account_security_private.consumed_proofs from public,anon,authenticated;
create or replace function ll_account_security_private.require_fresh_email_proof() returns void language plpgsql security definer set search_path='' as $$
declare sid uuid;uid uuid:=auth.uid();
begin
 if uid is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then raise exception 'EMAIL_VERIFICATION_REQUIRED';end if;
 sid=(auth.jwt()->>'session_id')::uuid;
 if not exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id where s.id=sid and s.user_id=uid and s.created_at>now()-interval '10 minutes' and (s.not_after is null or s.not_after>now()) and u.email_confirmed_at is not null) then raise exception 'EMAIL_VERIFICATION_REQUIRED';end if;
 if not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m where m->>'method' in ('otp','magiclink') and case when (m->>'timestamp')~'^[0-9]+$' then to_timestamp((m->>'timestamp')::double precision)>now()-interval '10 minutes' else false end) then raise exception 'EMAIL_VERIFICATION_REQUIRED';end if;
 insert into ll_account_security_private.consumed_proofs(session_id,user_id) values(sid,uid) on conflict do nothing;
 if not found then raise exception 'EMAIL_VERIFICATION_ALREADY_USED';end if;
end $$;
revoke all on function ll_account_security_private.require_fresh_email_proof() from public,anon,authenticated;
alter function public.loadlink_set_security_code(text,text) set schema ll_account_security_private;
alter function public.loadlink_disable_security_code(text) set schema ll_account_security_private;
alter function public.loadlink_recover_security_code(text) set schema ll_account_security_private;
revoke all on function ll_account_security_private.loadlink_set_security_code(text,text),ll_account_security_private.loadlink_disable_security_code(text),ll_account_security_private.loadlink_recover_security_code(text) from public,anon,authenticated;
create function public.loadlink_set_security_code(p_code text,p_current_code text default null) returns jsonb language plpgsql security definer set search_path='' as $$ begin perform ll_account_security_private.require_fresh_email_proof();return ll_account_security_private.loadlink_set_security_code(p_code,p_current_code);end $$;
create function public.loadlink_disable_security_code(p_current_code text) returns jsonb language plpgsql security definer set search_path='' as $$ begin perform ll_account_security_private.require_fresh_email_proof();return ll_account_security_private.loadlink_disable_security_code(p_current_code);end $$;
create function public.loadlink_recover_security_code(p_code text) returns jsonb language plpgsql security definer set search_path='' as $$ begin perform ll_account_security_private.require_fresh_email_proof();return ll_account_security_private.loadlink_recover_security_code(p_code);end $$;
revoke all on function public.loadlink_set_security_code(text,text),public.loadlink_disable_security_code(text),public.loadlink_recover_security_code(text) from public,anon;
grant execute on function public.loadlink_set_security_code(text,text),public.loadlink_disable_security_code(text),public.loadlink_recover_security_code(text) to authenticated;
