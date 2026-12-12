-- Rollback-only candidate. Requires staging tests and release review before applying.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE OR REPLACE FUNCTION public.loadlink_listing_public_state(p_listing_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE v public.job_listings%ROWTYPE;
BEGIN
 SELECT * INTO v FROM public.job_listings WHERE id=p_listing_id;
 IF NOT FOUND OR v.moderation_status IS DISTINCT FROM 'approved'
 OR public.loadlink_marketplace_is_restricted(v.user_id)
 OR (v.expires_at IS NOT NULL AND v.expires_at<=now())
 OR coalesce(v.stock_status,'available') IN ('removed','sold','unavailable') 
 OR (v.dealership_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.dealership_profiles d WHERE d.id=v.dealership_id AND d.verification_status='approved' AND d.platform_status='active' AND public.loadlink_user_has_dealer_subscription(d.owner_user_id)))
 THEN RETURN jsonb_build_object('state','unavailable'); END IF;
 IF v.status='active' AND v.lifecycle_status IS DISTINCT FROM 'live' THEN RETURN jsonb_build_object('state','unavailable'); END IF;
 IF v.status NOT IN ('active','closed','filled') OR v.status IS NULL THEN RETURN jsonb_build_object('state','unavailable'); END IF;
 RETURN jsonb_build_object('state',CASE WHEN v.status='active' THEN 'active' ELSE 'closed' END,'title',v.title,'city',v.city,'vehicle_group',v.vehicle_group,'checked_at',now());
END; $$;
DO $$ BEGIN
 IF EXISTS(SELECT id FROM public.job_listings WHERE public.loadlink_listing_public_state(id)->>'state'='active' EXCEPT SELECT id FROM public.get_public_job_listings()) OR EXISTS(SELECT id FROM public.get_public_job_listings() EXCEPT SELECT id FROM public.job_listings WHERE public.loadlink_listing_public_state(id)->>'state'='active') THEN RAISE EXCEPTION 'Public detail and catalogue disagree'; END IF;
END $$;
SELECT count(*) FILTER (WHERE public.loadlink_listing_public_state(id)->>'state'='active') AS active_detail_count, count(*) FILTER (WHERE moderation_status='rejected' AND public.loadlink_listing_public_state(id)->>'state'='active') AS rejected_active FROM public.job_listings;
ROLLBACK;
