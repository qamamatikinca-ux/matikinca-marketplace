-- All new management flows require a fresh verified-email session.
create or replace function public.loadlink_manage_security_code(p_action text, p_code text default null, p_current_code text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare status jsonb; verification jsonb;
begin
  if auth.uid() is null or coalesce(auth.jwt()->>'is_anonymous','false')='true'
    or not exists(select 1 from auth.users u where u.id=auth.uid() and u.email_confirmed_at is not null and lower(u.email)=lower(auth.jwt()->>'email'))
    or not exists(select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) m
      where m->>'method' in ('otp','magiclink') and case when jsonb_typeof(m->'timestamp')='number' then (m->>'timestamp')::numeric between extract(epoch from now())-600 and extract(epoch from now())+60 else false end)
  then return jsonb_build_object('ok',false,'reason','proof_expired'); end if;
  if p_action not in ('setup','change','disable','recover') then return jsonb_build_object('ok',false,'reason','invalid_action'); end if;
  if p_action <> 'disable' and (p_code is null or p_code !~ '^[0-9]{4}$') then return jsonb_build_object('ok',false,'reason','invalid_code'); end if;
  status := public.loadlink_security_code_status();
  if p_action = 'setup' and coalesce((status->>'enabled')::boolean,false) then return jsonb_build_object('ok',false,'reason','already_enabled'); end if;
  if p_action in ('change','disable') then
    if not coalesce((status->>'enabled')::boolean,false) then return jsonb_build_object('ok',false,'reason','not_enabled'); end if;
    if p_current_code is null or p_current_code !~ '^[0-9]{4}$' then return jsonb_build_object('ok',false,'reason','invalid_code'); end if;
    verification := public.loadlink_verify_security_code(p_current_code);
    if not coalesce((verification->>'ok')::boolean,false) then return verification; end if;
  end if;
  if p_action = 'recover' then perform public.loadlink_recover_security_code(p_code);
  elsif p_action = 'disable' then perform public.loadlink_disable_security_code(p_current_code);
  else perform public.loadlink_set_security_code(p_code, case when p_action='change' then p_current_code else null end);
  end if;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.loadlink_manage_security_code(text,text,text) from public, anon;
grant execute on function public.loadlink_manage_security_code(text,text,text) to authenticated;
