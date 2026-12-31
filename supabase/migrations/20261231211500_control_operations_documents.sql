-- Document catalogue: only shared work records, applications, structured quotations,
-- recognised logistics document messages and actual attachments. No generic private chat feed.
create or replace function private.ll_work_document_index()
returns table(source text,record_id uuid,listing_id uuid,listing_title text,listing_kind text,document_type text,filename text,created_at timestamptz)
language sql stable security definer set search_path='' as $$
 select 'tool',r.id,j.id,j.title,j.listing_kind,r.tool_key,r.title,r.created_at
 from public.job_tool_records r join public.job_listings j on j.id=r.listing_id
 where j.listing_kind in ('job','contract') and r.shared_with_counterparty is true
 union all
 select 'message',m.id,j.id,j.title,j.listing_kind,
 case when m.message_kind in ('quote','application') then m.message_kind else lower(replace(split_part(split_part(m.body,E'\n',1),' — ',1),' ','_')) end,
 case when m.message_kind in ('quote','application') then m.message_kind else left(split_part(m.body,E'\n',1),120) end,m.created_at
 from public.listing_guest_messages m join public.listing_guest_threads t on t.id=m.thread_id join public.job_listings j on j.id=t.listing_id
 where j.listing_kind in ('job','contract') and m.deleted_at is null and
 (m.message_kind in ('quote','application') and m.structured_payload is not null or m.body ~* '^(TRIP BRIEF|LOAD CHECKLIST|DOCUMENT REQUEST|DRIVER HANDOVER|COST BREAKDOWN REQUEST|PAYMENT TERMS|POD REQUEST|INCIDENT UPDATE|COLLECTION BRIEF|DELIVERY BRIEF|ETA UPDATE)([[:space:]]|—|$)')
 union all
 select 'attachment',a.id,j.id,j.title,j.listing_kind,'attachment',a.file_name,m.created_at
 from public.listing_guest_attachments a join public.listing_guest_messages m on m.id=a.message_id or m.attachment_id=a.id
 join public.listing_guest_threads t on t.id=m.thread_id join public.job_listings j on j.id=t.listing_id
 where j.listing_kind in ('job','contract') and m.deleted_at is null
 union all
 select 'award',a.id,j.id,j.title,j.listing_kind,'accepted_quote','Accepted quotation',a.accepted_at
 from public.job_offer_awards a join public.job_listings j on j.id=a.listing_id where j.listing_kind in ('job','contract') and a.quote_snapshot is not null
 union all
 select 'completion',w.id,j.id,j.title,j.listing_kind,'completion_record','Work completion record',w.created_at
 from public.work_completion_records w join public.job_listings j on j.id=w.listing_id where j.listing_kind in ('job','contract')
 union all
 select 'application',i.id,j.id,j.title,j.listing_kind,'application','Job or contract application',i.created_at
 from public.job_interests i join public.job_listings j on j.id=i.listing_id where j.listing_kind in ('job','contract');
$$;
revoke all on function private.ll_work_document_index() from public,anon,authenticated;
create or replace function public.loadlink_admin_work_document_index(p_query text default '',p_kind text default '',p_offset integer default 0,p_limit integer default 50) returns jsonb
language sql stable security definer set search_path='' as $$
 with matched as (select distinct * from private.ll_work_document_index() d where (p_kind='' or d.listing_kind=p_kind) and (p_query='' or concat_ws(' ',d.listing_title,d.document_type,d.filename,d.listing_id::text) ilike '%'||left(p_query,120)||'%')),
 page as (select * from matched order by created_at desc nulls last,record_id offset greatest(0,p_offset) limit greatest(1,least(100,p_limit)))
 select jsonb_build_object('total',(select count(*) from matched),'rows',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb))
$$;
revoke all on function public.loadlink_admin_work_document_index(text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.loadlink_admin_work_document_index(text,text,integer,integer) to service_role;
create or replace function public.loadlink_admin_work_document_detail(p_source text,p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare d record; content jsonb;
begin
 select * into d from private.ll_work_document_index() where source=p_source and record_id=p_id limit 1;
 if not found then return null;end if;
 if p_source='tool' then select jsonb_build_object('text',r.document_text) into content from public.job_tool_records r where r.id=p_id;
 elsif p_source='message' then select jsonb_build_object('text',m.body,'structured',m.structured_payload) into content from public.listing_guest_messages m where m.id=p_id and m.deleted_at is null;
 elsif p_source='attachment' then select jsonb_build_object('file_name',a.file_name,'mime_type',a.file_type,'size_bytes',a.file_size,'available',a.file_data is not null and octet_length(a.file_data)<=10485760) into content from public.listing_guest_attachments a where a.id=p_id;
 elsif p_source='award' then select jsonb_build_object('status',a.status,'quote',a.quote_snapshot,'accepted_at',a.accepted_at,'confirmed_at',a.transporter_confirmed_at) into content from public.job_offer_awards a where a.id=p_id;
 elsif p_source='completion' then select jsonb_build_object('status',w.completion_status,'completed_at',w.completed_at,'notes',w.notes,'proof_count',coalesce(cardinality(w.proof_paths),0)) into content from public.work_completion_records w where w.id=p_id;
 elsif p_source='application' then select jsonb_build_object('status',i.status,'message',i.message,'proposed_rate',i.proposed_rate) into content from public.job_interests i where i.id=p_id;
 end if;
 return to_jsonb(d)||jsonb_build_object('content',coalesce(content,'{}'));
end $$;
revoke all on function public.loadlink_admin_work_document_detail(text,uuid) from public,anon,authenticated;
grant execute on function public.loadlink_admin_work_document_detail(text,uuid) to service_role;
create or replace function public.loadlink_admin_work_attachment(p_id uuid) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('filename',a.file_name,'mime_type',a.file_type,'data',encode(a.file_data,'base64'))
 from public.listing_guest_attachments a where a.id=p_id and octet_length(a.file_data)<=10485760
 and exists(select 1 from private.ll_work_document_index() d where d.source='attachment' and d.record_id=a.id)
$$;
revoke all on function public.loadlink_admin_work_attachment(uuid) from public,anon,authenticated;
grant execute on function public.loadlink_admin_work_attachment(uuid) to service_role;

create or replace function public.loadlink_admin_refund_queue(p_offset integer default 0,p_limit integer default 50) returns jsonb
language sql stable security definer set search_path='' as $$
 with matched as (select t.* from public.support_tickets t where t.related_entity_type='refund_request' or t.subject='Refund eligibility or payment dispute'),
 page as (select * from matched order by case when status in ('resolved','closed','cancelled') then 1 else 0 end,created_at desc offset greatest(p_offset,0) limit greatest(1,least(p_limit,100)))
 select jsonb_build_object('total',(select count(*) from matched),'rows',coalesce((select jsonb_agg(jsonb_build_object(
 'id',t.id,'case_number',t.ticket_number,'subject',t.subject,'description',t.description,'status',t.status,'created_at',t.created_at,'related_type',t.related_entity_type,'customer',coalesce(p.full_name,'LoadLink member'),
 'payment',case when t.related_entity_type='refund_request' and t.related_entity_id ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then private.ll_refund_assessment(t.related_entity_id::uuid,t.requester_user_id) else null end,
 'decision',case when r.case_id is not null then jsonb_build_object('decision',r.decision,'reason',r.reason,'decided_at',r.decided_at) end)) from page t left join public.profiles p on p.id=t.requester_user_id left join public.loadlink_refund_reviews r on r.case_id=t.id),'[]'::jsonb))
$$;
revoke all on function public.loadlink_admin_refund_queue(integer,integer) from public,anon,authenticated;
grant execute on function public.loadlink_admin_refund_queue(integer,integer) to service_role;
