CREATE OR REPLACE FUNCTION public.loadlink_admin_dealer_review(p_dealership_id uuid, p_action text, p_reason text DEFAULT NULL::text, p_document_type text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare owner_id uuid; dealer_name text; new_status text;
begin
  if not public.loadlink_dealer_admin_allowed() then raise exception 'Admin permission required'; end if;
  select owner_user_id,name into owner_id,dealer_name from public.dealership_profiles where id=p_dealership_id; if not found then raise exception 'Dealership not found'; end if;
  if p_action='approve' then
    update public.dealership_profiles set verification_status='approved',verification_reason=null,showroom_status=case when showroom_status in ('draft','hidden') then 'ready' else showroom_status end,updated_at=now() where id=p_dealership_id;
    update public.dealership_verification_documents set status='approved',reason=null,reviewed_by=auth.uid(),reviewed_at=now() where dealership_id=p_dealership_id and is_current=true;
    new_status:='approved';
  elsif p_action in ('changes_required','reject') then
    if char_length(btrim(coalesce(p_reason,'')))<3 then raise exception 'Add a clear reason for the dealership'; end if;
    new_status:=case when p_action='reject' then 'rejected' else 'changes_required' end;
    update public.dealership_profiles set verification_status=new_status,verification_reason=btrim(p_reason),is_public=false,showroom_status=case when showroom_status='live' then 'ready' else showroom_status end,updated_at=now() where id=p_dealership_id;
    if p_document_type is not null then update public.dealership_verification_documents set status=case when p_action='reject' then 'rejected' else 'changes_required' end,reason=btrim(p_reason),reviewed_by=auth.uid(),reviewed_at=now() where dealership_id=p_dealership_id and document_type=p_document_type and is_current=true;
    else update public.dealership_verification_documents set status=case when p_action='reject' then 'rejected' else 'changes_required' end,reason=btrim(p_reason),reviewed_by=auth.uid(),reviewed_at=now() where dealership_id=p_dealership_id and is_current=true and status<>'approved'; end if;
  elsif p_action='suspend' then
    if char_length(btrim(coalesce(p_reason,'')))<3 then raise exception 'Add a suspension reason'; end if;
    update public.dealership_profiles set platform_status='suspended',verification_reason=btrim(p_reason),is_public=false,showroom_status='hidden',updated_at=now() where id=p_dealership_id; new_status:='suspended';
  elsif p_action='restore' then
    update public.dealership_profiles set platform_status='active',verification_reason=null,showroom_status=case when verification_status='approved' then 'ready' else 'draft' end,updated_at=now() where id=p_dealership_id; new_status:='restored';
  else raise exception 'Unsupported dealership review action'; end if;
  if to_regclass('public.user_notifications') is not null then
    insert into public.user_notifications(user_id,type,title,message,action_url,metadata) values(owner_id,'dealership_review',case when new_status='approved' then 'Dealership approved' when new_status='changes_required' then 'Dealership verification needs an update' when new_status='rejected' then 'Dealership verification decision' when new_status='suspended' then 'Dealership access suspended' else 'Dealership access restored' end,coalesce(nullif(btrim(p_reason),''),case when new_status='approved' then 'Your business verification is approved. You can finish your showroom and publish qualifying stock.' else 'View your application for details.' end),'/dealer?section=verification',jsonb_build_object('dealership_id',p_dealership_id,'status',new_status));
  end if;
  if to_regclass('public.admin_audit_trail') is not null then insert into public.admin_audit_trail(actor_user_id,action,entity_type,entity_id,after_data) values(auth.uid(),'dealer.'||p_action,'dealership',p_dealership_id::text,jsonb_build_object('status',new_status,'reason',p_reason,'document_type',p_document_type)); end if;
  insert into public.dealership_activity_log(dealership_id,actor_user_id,action,entity_type,entity_id,entity_label,details) values(p_dealership_id,auth.uid(),'LoadLink review: '||replace(new_status,'_',' '),'verification',p_dealership_id::text,dealer_name,p_reason);
  return jsonb_build_object('ok',true,'status',new_status);
end $function$
;
CREATE OR REPLACE FUNCTION public.loadlink_dealer_verification_action(p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare c jsonb; d uuid; n int;
begin
  c:=public.loadlink_get_my_dealer_context(); d:=(c->>'dealership_id')::uuid;
  if not (c->'permissions' ? 'verification.write') then raise exception 'You do not have verification submission permission'; end if;
  if p_action<>'submit' then raise exception 'Unsupported verification action'; end if;
  if d is null then raise exception 'Dealership application not found'; end if;
  perform pg_advisory_xact_lock(hashtext(d::text||':verification'));
  if (c->>'verification_status') in ('under_review','submitted','approved') then return jsonb_build_object('ok',true,'status',c->>'verification_status'); end if;
  select count(distinct document_type) into n from public.dealership_verification_documents where dealership_id=d and is_current=true and status in ('pending','under_review','approved');
  if n<4 then raise exception 'Upload all four required business documents before submitting'; end if;
  update public.dealership_verification_documents set status=case when status='approved' then 'approved' else 'under_review' end where dealership_id=d and is_current=true;
  update public.dealership_profiles set verification_status='under_review',verification_reason=null,is_public=false,showroom_status=case when showroom_status='live' then 'ready' else showroom_status end,updated_at=now() where id=d;
  if to_regclass('public.dealership_verification') is not null then
    insert into public.dealership_verification(dealership_id,applicant_user_id,status,company_registration_path,tax_document_path,business_address_path,representative_authority_path)
    select d,(select owner_user_id from public.dealership_profiles where id=d),'under_review',
      max(storage_path) filter(where document_type='company_registration'),
      max(storage_path) filter(where document_type='tax'),
      max(storage_path) filter(where document_type='business_address'),
      max(storage_path) filter(where document_type='representative_authority')
    from public.dealership_verification_documents where dealership_id=d and is_current
    on conflict(dealership_id) do update set status='under_review',rejection_reason=null,reviewed_at=null,
      company_registration_path=excluded.company_registration_path,tax_document_path=excluded.tax_document_path,
      business_address_path=excluded.business_address_path,representative_authority_path=excluded.representative_authority_path;
  end if;
  perform public.loadlink_log_dealer_activity(d,'submitted business verification','verification',d::text,null,null,null,null);
  insert into public.user_notifications(user_id,type,title,message,action_url,metadata)
    values(auth.uid(),'dealership_verification','Dealership documents submitted','Your documents have been submitted. We aim to get back to you within 10 minutes.','/dealer/apply',jsonb_build_object('dealership_id',d,'status','under_review'));
  return jsonb_build_object('ok',true,'status','under_review');
end $function$
;
update public.user_notifications set message=replace(replace(message,'Your documents have been submitted to the LoadLink Control Centre.','Your documents have been submitted.'),'Open Dealer Control Centre for details.','View your application for details.') where type in ('dealership_verification','dealership_review') and (message like '%Your documents have been submitted to the LoadLink Control Centre.%' or message like '%Open Dealer Control Centre for details.%');