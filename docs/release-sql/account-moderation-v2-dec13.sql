-- Candidate migration. Review and test in isolation before deployment.
-- Existing account profile is the canonical state; feature restrictions are private.
ALTER TABLE public.user_moderation_profiles DROP CONSTRAINT user_moderation_profiles_status_check;
ALTER TABLE public.user_moderation_profiles ADD CONSTRAINT user_moderation_profiles_status_check CHECK(status IN ('active','flagged','restricted','suspended','blocked'));
CREATE TABLE private.account_feature_restrictions (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 feature text NOT NULL CHECK(feature IN ('post_work','post_vehicles','apply','message','offer','dealer','showroom','call')),
 expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,feature)
);
ALTER TABLE private.account_feature_restrictions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_feature_restrictions FROM PUBLIC,anon,authenticated;
CREATE TABLE private.account_moderation_decisions (
 id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
 previous_state text NOT NULL, next_state text NOT NULL,
 reason text NOT NULL, notes text NOT NULL DEFAULT '', features text[] NOT NULL DEFAULT '{}',
 expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE private.account_moderation_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.account_moderation_decisions FROM PUBLIC,anon,authenticated;
CREATE INDEX account_moderation_history_user_date ON private.account_moderation_decisions(user_id,created_at DESC);
CREATE OR REPLACE FUNCTION public.loadlink_account_status(p_user_id uuid DEFAULT auth.uid())
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN p_user_id IS NULL THEN 'active'
 WHEN EXISTS(SELECT 1 FROM public.marketplace_user_restrictions r WHERE r.user_id=p_user_id AND r.status='banned' AND (r.suspended_until IS NULL OR r.suspended_until>now())) THEN 'blocked'
 WHEN EXISTS(SELECT 1 FROM public.user_moderation_profiles m WHERE m.user_id=p_user_id AND m.status='blocked') THEN 'blocked'
 WHEN EXISTS(SELECT 1 FROM public.marketplace_user_restrictions r WHERE r.user_id=p_user_id AND r.status='suspended' AND (r.suspended_until IS NULL OR r.suspended_until>now())) THEN 'suspended'
 WHEN EXISTS(SELECT 1 FROM public.user_moderation_profiles m WHERE m.user_id=p_user_id AND m.status='suspended' AND (m.suspended_until IS NULL OR m.suspended_until>now())) THEN 'suspended'
 WHEN EXISTS(SELECT 1 FROM private.account_feature_restrictions r WHERE r.user_id=p_user_id AND (r.expires_at IS NULL OR r.expires_at>now())) THEN 'restricted'
 WHEN EXISTS(SELECT 1 FROM public.user_moderation_profiles m WHERE m.user_id=p_user_id AND m.status='flagged') THEN 'flagged'
 ELSE 'active' END;
$$;
CREATE OR REPLACE FUNCTION public.loadlink_marketplace_is_restricted(p_user_id uuid DEFAULT auth.uid())
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.loadlink_account_status(p_user_id) IN ('suspended','blocked');
$$;
CREATE OR REPLACE FUNCTION private.account_feature_allowed(p_user_id uuid,p_feature text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_user_id IS NOT NULL
 AND p_feature IN ('post_work','post_vehicles','apply','message','offer','dealer','showroom','call')
 AND public.loadlink_account_status(p_user_id) NOT IN ('suspended','blocked')
 AND NOT EXISTS(SELECT 1 FROM private.account_feature_restrictions r WHERE r.user_id=p_user_id AND r.feature=p_feature AND (r.expires_at IS NULL OR r.expires_at>now()));
$$;
REVOKE ALL ON FUNCTION private.account_feature_allowed(uuid,text) FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.loadlink_my_account_access()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('status',public.loadlink_account_status(auth.uid()),'features',
 (SELECT jsonb_object_agg(f,private.account_feature_allowed(auth.uid(),f)) FROM unnest(ARRAY['post_work','post_vehicles','apply','message','offer','dealer','showroom','call']) f),
 'authenticated',auth.uid() IS NOT NULL);
$$;
REVOKE ALL ON FUNCTION public.loadlink_my_account_access() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.loadlink_my_account_access() TO authenticated,service_role;
CREATE OR REPLACE FUNCTION private.assert_account_feature(p_user_id uuid,p_feature text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT private.account_feature_allowed(p_user_id,p_feature) THEN RAISE EXCEPTION 'ACCOUNT_FEATURE_RESTRICTED: %',p_feature USING ERRCODE='42501'; END IF;
END $$;
REVOKE ALL ON FUNCTION private.assert_account_feature(uuid,text) FROM PUBLIC,anon,authenticated;
-- Guard actual mutations, including those inside security-definer RPCs.
CREATE OR REPLACE FUNCTION private.enforce_account_feature()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); feature text:=TG_ARGV[0]; rowj jsonb; dealer uuid; owner uuid; subject uuid;
BEGIN
 rowj:=CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 IF feature='listing' THEN feature:=CASE WHEN rowj->>'listing_kind' IN ('asset','vehicle') THEN 'post_vehicles' ELSE 'post_work' END; END IF;
 IF feature='structured_message' THEN
   feature:=CASE rowj->>'message_kind' WHEN 'application' THEN 'apply' WHEN 'quote' THEN 'offer' ELSE 'message' END;
   IF actor IS NOT NULL THEN PERFORM private.assert_account_feature(actor,'message'); END IF;
 END IF;
 -- Trusted background operations remain possible, while user-bound writes are checked.
 IF actor IS NOT NULL THEN PERFORM private.assert_account_feature(actor,feature); END IF;
 IF TG_ARGV[1] IS NOT NULL AND TG_ARGV[1]<>'' AND rowj->>TG_ARGV[1] IS NOT NULL THEN
   subject:=(rowj->>TG_ARGV[1])::uuid;
   IF TG_OP='INSERT' OR subject=actor THEN PERFORM private.assert_account_feature(subject,feature); END IF;
 END IF;
 IF TG_ARGV[2]='dealer' AND rowj->>'dealership_id' IS NOT NULL THEN
   dealer:=(rowj->>'dealership_id')::uuid;
   SELECT owner_user_id INTO owner FROM public.dealership_profiles WHERE id=dealer;
   IF owner IS NOT NULL THEN PERFORM private.assert_account_feature(owner,'dealer'); IF feature<>'dealer' THEN PERFORM private.assert_account_feature(owner,feature); END IF; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION private.enforce_account_feature() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_account_listing_insert BEFORE INSERT ON public.job_listings FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('listing','user_id','dealer');
CREATE TRIGGER aa_account_listing_edit BEFORE UPDATE OF title,description,rate,price_amount,photos,listing_kind,expires_at,stock_status,lifecycle_status ON public.job_listings FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION private.enforce_account_feature('listing','user_id','dealer');
CREATE TRIGGER aa_account_vacancy BEFORE INSERT OR UPDATE OF title,description,pay_terms ON public.driver_vacancies FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('post_work','user_id','');
CREATE TRIGGER aa_account_vehicle_submission BEFORE INSERT ON public.vehicle_prelisting_reviews FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('post_vehicles','user_id','');
CREATE TRIGGER aa_account_driver_application BEFORE INSERT ON public.driver_vacancy_applications FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('apply','driver_user_id','');
CREATE TRIGGER aa_account_job_interest BEFORE INSERT ON public.job_interests FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('apply','applicant_user_id','');
CREATE TRIGGER aa_account_conversation BEFORE INSERT ON public.listing_guest_threads FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('message','buyer_user_id','');
CREATE TRIGGER aa_account_message BEFORE INSERT ON public.listing_guest_messages FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('structured_message','','');
CREATE TRIGGER aa_account_message_edit BEFORE UPDATE OF body,structured_payload ON public.listing_guest_messages FOR EACH ROW WHEN (OLD IS DISTINCT FROM NEW) EXECUTE FUNCTION private.enforce_account_feature('structured_message','','');
CREATE TRIGGER aa_account_chat BEFORE INSERT ON public.chat_messages FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('message','sender_id','');
CREATE TRIGGER aa_account_driver_thread BEFORE INSERT ON public.driver_message_threads FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('message','enquirer_user_id','');
CREATE TRIGGER aa_account_driver_message BEFORE INSERT ON public.driver_thread_messages FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('message','sender_id','');
CREATE TRIGGER aa_account_application_message BEFORE INSERT ON public.driver_application_messages FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('message','sender_user_id','');
CREATE TRIGGER aa_account_offer BEFORE INSERT OR UPDATE ON public.job_offer_awards FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('offer','','');
CREATE TRIGGER aa_account_assignment BEFORE INSERT ON public.job_driver_assignments FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('apply','','');
CREATE TRIGGER aa_account_call BEFORE INSERT ON public.call_sessions FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('call','caller_user_id','');
CREATE TRIGGER aa_account_showroom BEFORE INSERT OR UPDATE OF title,body,media_url,publication_status ON public.dealership_statuses FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('showroom','created_by','dealer');
CREATE TRIGGER aa_account_updates BEFORE INSERT OR UPDATE OF title,body,publication_status ON public.dealership_updates FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('showroom','author_user_id','dealer');
CREATE TRIGGER aa_account_import BEFORE INSERT ON public.dealership_inventory_imports FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('post_vehicles','requested_by','dealer');
-- Other dealer mutations remain guarded by the established dealer permissions as well.
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_quotes FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_appointments FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_staff_invitations FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_campaigns FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_tasks FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_branches FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_promotions FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_settings FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_media_library FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_sales_records FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
CREATE TRIGGER aa_account_dealer_action BEFORE INSERT OR UPDATE OR DELETE ON public.dealership_trade_ins FOR EACH ROW EXECUTE FUNCTION private.enforce_account_feature('dealer','','dealer');
-- One atomic decision. No subscription dates, listing approvals or auth bans rewritten.
CREATE OR REPLACE FUNCTION public.loadlink_apply_account_decision(p_id uuid,p_user_id uuid,p_actor_id uuid,p_state text,p_reason text,p_notes text,p_features text[],p_days integer,p_expected_at timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior text; version_at timestamptz; expiry timestamptz; actor_role text; existing private.account_moderation_decisions%ROWTYPE;
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE insufficient_privilege; END IF;
 SELECT role INTO actor_role FROM public.admin_users WHERE user_id=p_actor_id AND is_active AND coalesce(employment_status,'active')='active' AND NOT must_change_password;
 IF actor_role IS NULL OR actor_role NOT IN ('owner','admin','moderator') OR p_user_id=p_actor_id OR EXISTS(SELECT 1 FROM public.admin_users WHERE user_id=p_user_id AND (role='owner' OR actor_role<>'owner')) THEN RAISE insufficient_privilege; END IF;
 IF p_state NOT IN ('active','flagged','restricted','suspended','blocked') OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 1000 OR length(coalesce(p_notes,''))>4000 THEN RAISE EXCEPTION 'INVALID_DECISION' USING ERRCODE='22023'; END IF;
 IF p_state='restricted' AND (coalesce(cardinality(p_features),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_features) f WHERE f IS NULL OR f NOT IN ('post_work','post_vehicles','apply','message','offer','dealer','showroom','call'))) THEN RAISE EXCEPTION 'INVALID_FEATURES' USING ERRCODE='22023'; END IF;
 IF p_state IN ('restricted','suspended') AND (p_days IS NULL OR p_days NOT BETWEEN 1 AND 365) THEN RAISE EXCEPTION 'INVALID_DURATION' USING ERRCODE='22023'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text,7831));
 SELECT * INTO existing FROM private.account_moderation_decisions WHERE id=p_id;
 IF FOUND THEN
   IF existing.user_id<>p_user_id OR existing.actor_id<>p_actor_id OR existing.next_state<>p_state THEN RAISE EXCEPTION 'DECISION_CONFLICT' USING ERRCODE='40001'; END IF;
   RETURN jsonb_build_object('status',public.loadlink_account_status(p_user_id),'decisionId',p_id,'replayed',true);
 END IF;
 SELECT last_action_at INTO version_at FROM public.user_moderation_profiles WHERE user_id=p_user_id;
 IF version_at IS DISTINCT FROM p_expected_at THEN RAISE EXCEPTION 'ACCOUNT_CHANGED_REFRESH' USING ERRCODE='40001'; END IF;
 prior:=public.loadlink_account_status(p_user_id);
 IF prior IN ('blocked','suspended','restricted') AND p_state='flagged' THEN RAISE EXCEPTION 'RESTORE_ACCOUNT_FIRST'; END IF;
 -- Legacy entitlement mutations or independent restrictions must be reconciled rather than silently undone.
 IF EXISTS(SELECT 1 FROM public.user_moderation_profiles WHERE user_id=p_user_id AND status IN ('blocked','suspended') AND coalesce(access_snapshot,'{}'::jsonb)<>'{}'::jsonb) OR EXISTS(SELECT 1 FROM public.marketplace_user_restrictions WHERE user_id=p_user_id AND status IN ('banned','suspended')) THEN RAISE EXCEPTION 'LEGACY_RESTRICTION_REVIEW_REQUIRED'; END IF;
 IF p_state='blocked' AND actor_role NOT IN ('owner','admin') THEN RAISE insufficient_privilege; END IF;
 expiry:=CASE WHEN p_state IN ('suspended','restricted') THEN now()+make_interval(days=>p_days) ELSE NULL END;
 DELETE FROM private.account_feature_restrictions WHERE user_id=p_user_id;
 IF p_state='restricted' THEN INSERT INTO private.account_feature_restrictions(user_id,feature,expires_at) SELECT p_user_id,f,expiry FROM (SELECT DISTINCT unnest(p_features) f) s; END IF;
 INSERT INTO public.user_moderation_profiles(user_id,status,reason,internal_notes,strike_count,suspended_until,last_action_by,last_action_at,updated_at)
 VALUES(p_user_id,p_state,p_reason,p_notes,CASE WHEN p_state='flagged' THEN 1 ELSE 0 END,CASE WHEN p_state='suspended' THEN expiry END,p_actor_id,now(),now())
 ON CONFLICT(user_id) DO UPDATE SET status=excluded.status,reason=excluded.reason,internal_notes=excluded.internal_notes,strike_count=public.user_moderation_profiles.strike_count+CASE WHEN p_state='flagged' AND prior<>'flagged' THEN 1 ELSE 0 END,suspended_until=excluded.suspended_until,last_action_by=excluded.last_action_by,last_action_at=excluded.last_action_at,updated_at=now();
 INSERT INTO private.account_moderation_decisions(id,user_id,actor_id,previous_state,next_state,reason,notes,features,expires_at) VALUES(p_id,p_user_id,p_actor_id,prior,p_state,p_reason,coalesce(p_notes,''),CASE WHEN p_state='restricted' THEN p_features ELSE '{}'::text[] END,expiry);
 INSERT INTO public.admin_audit_logs(admin_user_id,action,entity_type,entity_id,metadata) VALUES(p_actor_id,'account_decision','user',p_user_id,jsonb_build_object('decisionId',p_id,'previous',prior,'status',p_state,'reason',p_reason,'expiresAt',expiry));
 INSERT INTO public.user_notifications(user_id,type,title,message,action_url,entity_type,entity_id,metadata) VALUES(p_user_id,'account_'||p_state,'Account access updated',p_reason,'/','user',p_user_id,jsonb_build_object('status',p_state,'expiresAt',expiry));
 RETURN jsonb_build_object('status',p_state,'decisionId',p_id,'expiresAt',expiry);
END $$;
REVOKE ALL ON FUNCTION public.loadlink_apply_account_decision(uuid,uuid,uuid,text,text,text,text[],integer,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.loadlink_apply_account_decision(uuid,uuid,uuid,text,text,text,text[],integer,timestamptz) TO service_role;
CREATE OR REPLACE FUNCTION public.loadlink_account_moderation_detail(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF coalesce(auth.jwt()->>'role','')<>'service_role' THEN RAISE insufficient_privilege; END IF;
 RETURN jsonb_build_object('status',public.loadlink_account_status(p_user_id),'profile',(SELECT to_jsonb(m)-'access_snapshot' FROM public.user_moderation_profiles m WHERE m.user_id=p_user_id),
 'restrictions',(SELECT coalesce(jsonb_agg(to_jsonb(r)-'user_id'),'[]') FROM private.account_feature_restrictions r WHERE r.user_id=p_user_id AND (r.expires_at IS NULL OR r.expires_at>now())),
 'history',(SELECT coalesce(jsonb_agg(to_jsonb(d)),'[]') FROM (SELECT * FROM private.account_moderation_decisions WHERE user_id=p_user_id ORDER BY created_at DESC LIMIT 100)d));
END $$;
REVOKE ALL ON FUNCTION public.loadlink_account_moderation_detail(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.loadlink_account_moderation_detail(uuid) TO service_role;
