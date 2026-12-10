-- Run with a database administrative test role; rollback only.
BEGIN;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.get_public_job_listings() WHERE owner_key IS NOT NULL OR payment_reference IS NOT NULL OR moderation_notes IS NOT NULL OR idempotency_key IS NOT NULL OR fraud_score IS NOT NULL) THEN RAISE EXCEPTION 'Public feed includes internal data'; END IF;
 IF has_function_privilege('anon','public.claim_guest_listings(text)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous claim enabled'; END IF;
END $$;
SELECT set_config('request.jwt.claims',json_build_object('sub',(SELECT id FROM auth.users ORDER BY created_at LIMIT 1),'role','authenticated','is_anonymous',false)::text,true);
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.profiles WHERE id<>auth.uid()) THEN RAISE EXCEPTION 'Profile isolation failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.loadlink_account_devices WHERE user_id<>auth.uid()) THEN RAISE EXCEPTION 'Device isolation failed'; END IF;
 IF EXISTS(SELECT 1 FROM public.user_notifications WHERE user_id<>auth.uid()) THEN RAISE EXCEPTION 'Notification isolation failed'; END IF;
 IF public.claim_guest_listings('invalid-test-key-not-a-secret')<>0 THEN RAISE EXCEPTION 'Legacy claim enabled'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
