CREATE OR REPLACE FUNCTION public.claim_guest_listings(p_owner_key text)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN RAISE EXCEPTION 'A signed-in account is required'; END IF;
 -- Previously published legacy ownership keys cannot establish identity.
 -- Legacy records must be recovered through verified staff review.
 RETURN 0;
END; $function$
;

CREATE OR REPLACE FUNCTION public.get_public_job_listings()
 RETURNS SETOF job_listings
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT (jsonb_populate_record(NULL::public.job_listings,(SELECT jsonb_object_agg(key,value) FROM jsonb_each(to_jsonb(j)) WHERE key=ANY(ARRAY['id','title','city','vehicle_group','rate','posted_by','contact_number','description','photos','sponsored','package_type','created_at','view_count','last_viewed_at','whatsapp_number','poster_photo','user_id','status','moderation_status','listing_kind','expires_at','dealership_id','stock_status','display_tier','boost_expires_at','featured_until','lifecycle_status','province','price_amount','price_type','vehicle_type','vehicle_year','brand','model','body_type','transmission','fuel_type','axle_configuration','odometer_km','gvm_kg','payload_kg','condition','service_history','previous_owners','video_url','verification_level','completion_score','updated_at','sponsor_label','sponsored_until','route_start','route_end','route_distance_km','load_type','required_equipment','rate_amount','rate_unit','payment_terms','recurrence_type','recurrence_until','work_starts_at','work_ends_at','dealer_stock_number','availability_confirmed_at','poster_kind'])))).*
 FROM public.job_listings j WHERE j.moderation_status='approved' AND j.status='active' AND j.lifecycle_status='live'
 AND (j.expires_at IS NULL OR j.expires_at>now()) AND coalesce(j.stock_status,'available') NOT IN ('removed','sold','unavailable')
 AND NOT public.loadlink_marketplace_is_restricted(j.user_id)
 AND (j.dealership_id IS NULL OR EXISTS(SELECT 1 FROM public.dealership_profiles d WHERE d.id=j.dealership_id AND d.verification_status='approved' AND d.platform_status='active' AND public.loadlink_user_has_dealer_subscription(d.owner_user_id)))
 ORDER BY j.created_at DESC NULLS LAST;
$function$
;
REVOKE EXECUTE ON FUNCTION public.claim_guest_listings(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_guest_listings(text) TO authenticated;
