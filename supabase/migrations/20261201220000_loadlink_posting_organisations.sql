-- A pending manual identity submission already contains format-checked details.
-- It does not confer approved or independently verified status.
CREATE OR REPLACE FUNCTION private.loadlink_basic_identity_ready(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select private.loadlink_full_identity_ready(p_user) or exists(select 1 from private.loadlink_basic_identity_details b where b.user_id=p_user) or exists(select 1 from public.verification_requests v join private.loadlink_identity_claims c on c.request_id=v.id and c.user_id=v.user_id where v.user_id=p_user and v.status in ('pending','under_review'))
$function$
;
CREATE OR REPLACE FUNCTION public.loadlink_my_identity_access()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid();
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then return jsonb_build_object('basic',false,'full',false,'status','not_started'); end if;
 return jsonb_build_object('basic',private.loadlink_basic_identity_ready(uid),'full',private.loadlink_full_identity_ready(uid),'status',coalesce((select status from public.verification_requests where user_id=uid),'not_started'),'legal_name',coalesce((select full_name from public.verification_requests where user_id=uid and status='verified'),(select full_name from private.loadlink_basic_identity_details where user_id=uid),(select v.full_name from public.verification_requests v join private.loadlink_identity_claims c on c.request_id=v.id and c.user_id=v.user_id where v.user_id=uid and v.status in ('pending','under_review'))),'contact_number',coalesce((select phone from private.loadlink_identity_contacts where user_id=uid),(select nullif(phone,'') from public.verification_requests where user_id=uid and status='verified'),(select nullif(phone,'') from public.profiles where id=uid),''),'contact_locked',exists(select 1 from private.loadlink_identity_contacts where user_id=uid));
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_submit_basic_identity(p_name text, p_type text, p_number text, p_issuer text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid:=auth.uid(); fp bytea; current_fp bytea;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to continue' using errcode='28000'; end if;
 if public.loadlink_account_is_restricted(uid) or public.loadlink_marketplace_is_restricted(uid) then raise exception 'Account access is restricted' using errcode='42501'; end if;
 if not exists(select 1 from auth.users where id=uid and (email_confirmed_at is not null or phone_confirmed_at is not null)) then raise exception 'Confirm your account email first' using errcode='28000'; end if;
 if private.loadlink_basic_identity_ready(uid) then return public.loadlink_my_identity_access(); end if;
 if length(trim(coalesce(p_name,''))) not between 2 and 160 then raise exception 'Enter your full legal name' using errcode='22023'; end if;
 perform public.loadlink_enforce_rate_limit('basic-identity:submit',5,3600);
 fp:=private.loadlink_document_fingerprint(p_type,p_number,p_issuer);
 perform pg_advisory_xact_lock(hashtext(uid::text||':basic-identity'));
 select fingerprint into current_fp from private.loadlink_basic_identity_details where user_id=uid;
 if current_fp is not null and current_fp<>fp then raise exception 'Contact support to correct your identity details' using errcode='55000'; end if;
 insert into private.loadlink_basic_identity_details(user_id,fingerprint,full_name,document_type)
 values(uid,fp,trim(p_name),p_type) on conflict(user_id) do nothing;
 return public.loadlink_my_identity_access();
end $function$
;
create table if not exists private.loadlink_posting_organisations (
 user_id uuid primary key references auth.users(id) on delete cascade,
 name text not null check(length(name) between 2 and 160),
 kind text not null check(kind in ('registered_company','nonprofit','government','other')),
 registration text not null default '',
 phone text not null check(phone ~ '^0[0-9]{9}$'),
 email text not null,
 authority_declared_at timestamptz not null,
 updated_at timestamptz not null default now()
);
alter table private.loadlink_posting_organisations enable row level security;
revoke all on private.loadlink_posting_organisations from public,anon,authenticated;
create or replace function public.loadlink_my_posting_organisation() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare uid uuid:=auth.uid(); result jsonb;
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000'; end if;
 select jsonb_build_object('name',name,'kind',kind,'registration',registration,'phone',phone,'email',email) into result from private.loadlink_posting_organisations where user_id=uid;
 return coalesce(result,'{}'::jsonb);
end $$;
revoke all on function public.loadlink_my_posting_organisation() from public,anon;
grant execute on function public.loadlink_my_posting_organisation() to authenticated;
create or replace function public.loadlink_save_posting_organisation(p_name text,p_kind text,p_registration text,p_phone text,p_email text,p_authority boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); n text:=trim(coalesce(p_name,'')); reg text:=upper(trim(coalesce(p_registration,''))); email_value text:=lower(trim(coalesce(p_email,'')));
begin
 if uid is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in required' using errcode='28000'; end if;
 if not private.loadlink_basic_identity_ready(uid) or public.loadlink_account_is_restricted(uid) or public.loadlink_marketplace_is_restricted(uid) then raise exception 'Confirm your identity first' using errcode='42501'; end if;
 if length(n) not between 2 and 160 or p_kind is null or p_kind not in ('registered_company','nonprofit','government','other') or p_authority is distinct from true then raise exception 'Confirm your organisation details and authority' using errcode='22023'; end if;
 if (p_kind='registered_company' and length(reg)<4) or length(reg)>40 or reg !~ '^[A-Z0-9 /.-]*$' then raise exception 'Enter the registration number' using errcode='22023'; end if;
 if coalesce(p_phone,'') !~ '^0[0-9]{9}$' or length(email_value)>254 or email_value !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter valid business contact details' using errcode='22023'; end if;
 perform public.loadlink_enforce_rate_limit('posting-organisation:save',20,3600);
 insert into private.loadlink_posting_organisations(user_id,name,kind,registration,phone,email,authority_declared_at)
 values(uid,n,p_kind,case when p_kind='government' then '' else reg end,p_phone,email_value,now())
 on conflict(user_id) do update set name=excluded.name,kind=excluded.kind,registration=excluded.registration,phone=excluded.phone,email=excluded.email,authority_declared_at=now(),updated_at=now();
 return public.loadlink_my_posting_organisation();
end $$;
revoke all on function public.loadlink_save_posting_organisation(text,text,text,text,text,boolean) from public,anon;
grant execute on function public.loadlink_save_posting_organisation(text,text,text,text,text,boolean) to authenticated;
-- No verification badge is awarded for declaring an organisation.
