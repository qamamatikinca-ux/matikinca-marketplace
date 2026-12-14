-- Apply only after the category cover assets are deployed.
CREATE OR REPLACE FUNCTION public.loadlink_default_listing_cover() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE cover text;
BEGIN
  IF EXISTS (SELECT 1 FROM unnest(coalesce(new.photos,ARRAY[]::text[])) p WHERE nullif(btrim(p),'') IS NOT NULL) THEN RETURN new; END IF;
  IF new.listing_kind IN ('job','contract') THEN
    cover := CASE WHEN coalesce(new.vehicle_group,'') ~* 'equipment|plant|mobile unit' THEN 'equipment' WHEN new.listing_kind='contract' THEN 'contract' ELSE 'job' END;
    new.photos := ARRAY['/images/listing-covers/'||cover||'.svg'];
  ELSIF new.listing_kind IN ('asset','vehicle') THEN
    RAISE EXCEPTION 'Upload photos of the actual vehicle or asset before submitting.' USING ERRCODE='23514';
  END IF;
  RETURN new;
END;
$fn$;
REVOKE ALL ON FUNCTION public.loadlink_default_listing_cover() FROM public,anon,authenticated;
DROP TRIGGER IF EXISTS loadlink_default_listing_cover ON public.job_listings;
CREATE TRIGGER loadlink_default_listing_cover BEFORE INSERT OR UPDATE OF photos ON public.job_listings FOR EACH ROW EXECUTE FUNCTION public.loadlink_default_listing_cover();
-- Backfill old opportunities only; do not fabricate vehicle photos.
UPDATE public.job_listings SET photos=ARRAY[]::text[] WHERE listing_kind IN ('job','contract') AND NOT EXISTS (SELECT 1 FROM unnest(coalesce(photos,ARRAY[]::text[])) p WHERE nullif(btrim(p),'') IS NOT NULL);
