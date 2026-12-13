-- Compatibility migration: deploy key-free client and test all consumers before committing.
BEGIN;
SET LOCAL lock_timeout = '2s';
REVOKE SELECT ON TABLE public.job_listings FROM authenticated;
REVOKE SELECT (owner_key) ON TABLE public.job_listings FROM authenticated;
DO $grant$ DECLARE cols text; BEGIN
 SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum) INTO cols
 FROM pg_attribute WHERE attrelid='public.job_listings'::regclass AND attnum>0 AND NOT attisdropped AND attname<>'owner_key';
 EXECUTE 'GRANT SELECT ('||cols||') ON public.job_listings TO authenticated';
END $grant$;
DO $verify$ BEGIN
 IF has_column_privilege('authenticated','public.job_listings','owner_key','SELECT') OR has_column_privilege('anon','public.job_listings','owner_key','SELECT') THEN RAISE EXCEPTION 'Owner key still readable'; END IF;
 IF NOT has_column_privilege('authenticated','public.job_listings','id','SELECT') OR NOT has_column_privilege('service_role','public.job_listings','owner_key','SELECT') THEN RAISE EXCEPTION 'Required access lost'; END IF;
END $verify$;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claims = '{"role":"authenticated","sub":"00000000-0000-4000-8000-000000000001"}';
SELECT count(id) AS permitted_listing_count FROM public.job_listings;
DO $negative$ BEGIN
 BEGIN
   PERFORM owner_key FROM public.job_listings LIMIT 1;
   RAISE EXCEPTION 'Owner key unexpectedly accessible';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $negative$;
RESET ROLE;
ROLLBACK;
