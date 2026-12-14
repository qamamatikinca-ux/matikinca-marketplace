-- Applied to production on 14 December 2026 as loadlink_account_security_audit_capture. Do not rerun.
-- No ID numbers, passwords, hashes, email codes or tokens are stored in security event records.
create table public.loadlink_account_security_events(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 event_type text not null check(event_type in ('password_changed','sign_in_code_enabled','sign_in_code_changed','sign_in_code_disabled')),
 created_at timestamptz not null default now()
);
create index ll_account_security_events_user_time on public.loadlink_account_security_events(user_id,created_at desc);
alter table public.loadlink_account_security_events enable row level security;
revoke all on public.loadlink_account_security_events from public,anon,authenticated;
grant select on public.loadlink_account_security_events to service_role;
create or replace function private.ll_record_account_security_event() returns trigger language plpgsql security definer set search_path='' as $$
declare event_name text;account_id uuid;
begin
 if tg_table_schema='auth' and tg_table_name='users' then
  if old.encrypted_password is not distinct from new.encrypted_password then return new;end if;
  account_id=new.id;event_name='password_changed';
 elsif tg_table_name='loadlink_security_codes' then
  account_id=new.user_id;
  if tg_op='INSERT' then if new.enabled then event_name='sign_in_code_enabled';end if;
  elsif old.enabled is distinct from new.enabled then event_name=case when new.enabled then 'sign_in_code_enabled' else 'sign_in_code_disabled' end;
  elsif new.enabled and old.code_hash is distinct from new.code_hash then event_name='sign_in_code_changed';end if;
 end if;
 if event_name is not null then insert into public.loadlink_account_security_events(user_id,event_type) values(account_id,event_name);end if;
 return new;
exception when others then
 raise warning 'LoadLink account security audit capture failed';
 return new;
end $$;
revoke all on function private.ll_record_account_security_event() from public,anon,authenticated;
create trigger ll_audit_password_change after update of encrypted_password on auth.users for each row execute function private.ll_record_account_security_event();
create trigger ll_audit_sign_in_code after insert or update of enabled,code_hash on public.loadlink_security_codes for each row execute function private.ll_record_account_security_event();
