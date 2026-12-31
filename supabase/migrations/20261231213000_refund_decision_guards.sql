-- Prevent duplicate reviewed cases and revalidate paid benefit use at decision time.
create or replace function private.ll_refund_assessment(p_id uuid,p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.admin_payments%rowtype; paid_at timestamptz; reasons text[]:='{}'; code text; evidence jsonb; active_case uuid; case_no text; 
begin
 select * into p from public.admin_payments where id=p_id and user_id=p_user;
 if not found then return jsonb_build_object('eligible',false,'code','not_found','reason','Payment not found.'); end if;
 paid_at:=coalesce(p.paid_at,p.settled_at);
 select coalesce(jsonb_agg(jsonb_build_object('benefit',benefit,'used_at',used_at) order by used_at),'[]'::jsonb) into evidence from private.loadlink_paid_benefit_usage where payment_id=p.id and user_id=p_user;
 if exists(select 1 from public.manual_listing_credits c where c.payment_id=p.id and c.user_id=p_user and (c.activated_at is not null or c.consumed_at is not null or c.status in ('active','consumed','expired'))) then reasons:=array_append(reasons,'A paid listing credit was activated or consumed.');end if;
 if exists(select 1 from public.listing_access_periods a join public.manual_listing_payments m on m.id=a.manual_payment_id where m.payment_id=p.id and a.user_id=p_user and (a.consumed_at is not null or a.consumed_listing_id is not null)) then reasons:=array_append(reasons,'Purchased posting access was used.');end if;
 if exists(select 1 from public.job_boosts b where b.user_id=p_user and b.payment_reference=p.reference and b.starts_at is not null and b.starts_at<=now() and b.status in ('active','expired','completed')) then reasons:=array_append(reasons,'The purchased listing boost was activated.');end if;
 if jsonb_array_length(evidence)>0 then reasons:=array_append(reasons,'Paid package benefits have been used.');end if;
 -- Historic paid-plan evidence: only actual paid-plan publication, not a normal free feature or login.
 if p.payment_type='subscription' and p.package_type in ('pro','dealer') and paid_at is not null and exists(
 select 1 from public.job_listings j where j.user_id=p_user and j.package_type=p.package_type and j.approved_at>=paid_at and j.approved_at<paid_at+interval '7 days' and j.lifecycle_status in ('live','expired','closed') and j.moderation_status='approved') then reasons:=array_append(reasons,'A listing was published using the purchased plan.');end if;
 select t.id,t.ticket_number into active_case,case_no from public.support_tickets t where t.requester_user_id=p_user and t.related_entity_type='refund_request' and t.related_entity_id=p.id::text and (t.status not in ('closed','resolved','cancelled') or exists(select 1 from public.loadlink_refund_reviews rr where rr.case_id=t.id)) order by t.created_at desc limit 1;
 code:=case when p.refunded_at is not null or p.status='refunded' then 'already_refunded' when active_case is not null then 'already_requested' when p.status<>'paid' or p.amount_cents<=0 or paid_at is null then 'not_verified' when now()>paid_at+interval '7 days' then 'outside_window' when cardinality(reasons)>0 then 'benefits_used' else 'eligible' end;
 return jsonb_build_object('eligible',code='eligible','code',code,'reason',case code when 'eligible' then 'Eligible for a change-of-mind refund review.' when 'already_requested' then 'A refund request has already been recorded for this payment. Review the case or contact support.' when 'already_refunded' then 'This payment is already recorded as refunded.' when 'not_verified' then 'This payment is not yet verified as paid.' when 'outside_window' then 'The seven-day change-of-mind period has ended.' when 'benefits_used' then 'Records show that paid package benefits were used.' end,
 'payment_id',p.id,'reference',coalesce(nullif(p.reference,''),p.id::text),'amount_cents',p.amount_cents,'currency',p.currency,'status',p.status,'package_type',p.package_type,'description',p.description,'paid_at',paid_at,'deadline',paid_at+interval '7 days','usage_reasons',to_jsonb(reasons),'usage_evidence',evidence,'case_id',active_case,'case_number',case_no);
end $$;
revoke all on function private.ll_refund_assessment(uuid,uuid) from public,anon,authenticated;


create or replace function public.loadlink_admin_record_refund_decision(p_case_id uuid,p_actor uuid,p_decision text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t public.support_tickets%rowtype; p public.admin_payments%rowtype; msg text;
begin
 if not exists(select 1 from public.admin_users a where a.user_id=p_actor and a.is_active and coalesce(a.employment_status,'active')='active' and a.role in ('owner','admin','finance')) then raise exception 'FORBIDDEN';end if;
 if p_decision not in ('approved','declined') or length(trim(coalesce(p_reason,'')))<10 or length(p_reason)>2000 then raise exception 'Provide a decision and a clear customer-facing explanation.';end if;
 select * into t from public.support_tickets where id=p_case_id and related_entity_type='refund_request' for update;
 if not found or t.status in ('resolved','closed','cancelled') then raise exception 'This refund case is no longer open.';end if;
 if t.related_entity_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then raise exception 'Invalid payment reference.';end if;
 select * into p from public.admin_payments where id=t.related_entity_id::uuid and user_id=t.requester_user_id;
 if not found then raise exception 'The payment could not be verified.';end if;
 perform pg_advisory_xact_lock(hashtextextended('ll-refund-request:'||p.id,0));
 if p_decision='approved' and jsonb_array_length(private.ll_refund_assessment(p.id,p.user_id)->'usage_reasons')>0 then raise exception 'Paid benefits are recorded as used. Refer any statutory entitlement to support for manual assessment.';end if;
 if p_decision='approved' and (p.status<>'paid' or p.refunded_at is not null) then raise exception 'Payment is not verified or has already been refunded.';end if;
 insert into public.loadlink_refund_reviews(case_id,payment_id,decision,reason,decided_by) values(t.id,p.id,p_decision,trim(p_reason),p_actor);
 msg:=case when p_decision='approved' then 'Your refund review has been approved. This is a decision, not confirmation that funds have been returned. We will update you after payment processing.' else 'Your change-of-mind refund request has been declined. If you believe another consumer right applies, contact LoadLink support for review.' end||E'\n\n'||trim(p_reason);
 insert into public.support_case_messages(ticket_id,author_user_id,author_kind,visibility,body) values(t.id,p_actor,'agent','customer',msg);
 update public.support_tickets set status='resolved',resolved_at=now(),updated_at=now(),last_agent_message_at=now() where id=t.id;
 return jsonb_build_object('ok',true,'case_id',t.id,'decision',p_decision);
end $$;
revoke all on function public.loadlink_admin_record_refund_decision(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.loadlink_admin_record_refund_decision(uuid,uuid,text,text) to service_role;
