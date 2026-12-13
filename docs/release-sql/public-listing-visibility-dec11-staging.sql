-- RELEASE CANDIDATE ONLY. Do not execute against production before isolated staging,
-- dependency review, approval and backup. The existing view deliberately exposes
-- a limited set of public columns; its privilege model requires a separate review.
-- Read-only predicate comparison on 2026-12-11: canonical=9, candidate=9, symmetric difference=0.
BEGIN;
CREATE OR REPLACE VIEW public.loadlink_public_listings WITH (security_barrier=true) AS
 SELECT id,
    title,
    city,
    province,
    vehicle_group,
    rate,
    price_amount,
    price_type,
    description,
    photos,
    sponsored,
    poster_photo,
    featured_until,
    view_count,
    sponsor_label,
    sponsored_until,
    package_type,
    created_at,
    updated_at,
    listing_kind,
    lifecycle_status,
    moderation_status,
    stock_status,
    status,
    expires_at,
    vehicle_type,
    vehicle_year,
    brand,
    model,
    body_type,
    transmission,
    fuel_type,
    axle_configuration,
    odometer_km,
    gvm_kg,
    payload_kg,
    condition,
    service_history,
    previous_owners,
    video_url,
    verification_level,
    completion_score,
    document_check_status,
    route_start,
    route_end,
    route_distance_km,
    load_type,
    required_equipment,
    rate_amount,
    rate_unit,
    payment_terms,
    recurrence_type,
    recurrence_until,
    work_starts_at,
    work_ends_at,
    dealership_id,
    posted_by
   FROM public.job_listings j
  WHERE j.moderation_status='approved' AND j.status='active' AND j.lifecycle_status='live'
    AND (j.expires_at IS NULL OR j.expires_at>now())
    AND coalesce(j.stock_status,'available') NOT IN ('removed','sold','unavailable')
    AND NOT public.loadlink_marketplace_is_restricted(j.user_id)
    AND (j.dealership_id IS NULL OR EXISTS(SELECT 1 FROM public.dealership_profiles d
      WHERE d.id=j.dealership_id AND d.verification_status='approved' AND d.platform_status='active'
        AND public.loadlink_user_has_dealer_subscription(d.owner_user_id)));
-- Fail the transaction if the candidate diverges from the canonical public RPC.
DO $$ BEGIN
  IF EXISTS(SELECT id FROM public.loadlink_public_listings EXCEPT SELECT id FROM public.get_public_job_listings())
  OR EXISTS(SELECT id FROM public.get_public_job_listings() EXCEPT SELECT id FROM public.loadlink_public_listings) THEN
    RAISE EXCEPTION 'Public listing visibility differs from canonical RPC';
  END IF;
END $$;
-- Staging safety: deliberately roll back. After successful staging and approval,
-- a separately reviewed migration may replace ROLLBACK with COMMIT.
ROLLBACK;
