-- DEFERRED: SMS verification has been removed from the website for now. Do not apply or commit this rollback-only prototype. It is retained solely for future review.
-- Rollback-only until SMS provider and all UI flows are tested.
BEGIN;
-- Contact ownership is independent from document approval. Apply before enabling the frontend gate.
-- No existing verified document, listing or account is changed.
CREATE TABLE IF NOT EXISTS public.account_verified_phones (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 phone text NOT NULL CHECK (phone ~ '^\+27[6-8][0-9]{8}$'),
 verified_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,phone)
);
CREATE TABLE IF NOT EXISTS public.account_phone_challenges (
 phone text PRIMARY KEY CHECK(phone ~ '^\+27[6-8][0-9]{8}$'),
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 challenge_id uuid NOT NULL DEFAULT gen_random_uuid(),
 provider_sid text,
 expires_at timestamptz NOT NULL DEFAULT now()+interval '10 minutes'
);
ALTER TABLE public.account_verified_phones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.account_phone_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_verified_phones,public.account_phone_challenges FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON public.account_verified_phones,public.account_phone_challenges TO service_role;
CREATE OR REPLACE FUNCTION private.contact_phone_e164(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT CASE WHEN regexp_replace(trim(coalesce(p,'')),'[ ()-]','','g') ~ '^0[6-8][0-9]{8}$' THEN '+27'||substring(regexp_replace(trim(p),'[ ()-]','','g'),2)
 WHEN regexp_replace(trim(coalesce(p,'')),'[ ()-]','','g') ~ '^\+27[6-8][0-9]{8}$' THEN regexp_replace(trim(p),'[ ()-]','','g')
 WHEN regexp_replace(trim(coalesce(p,'')),'[ ()-]','','g') ~ '^27[6-8][0-9]{8}$' THEN '+'||regexp_replace(trim(p),'[ ()-]','','g') ELSE NULL END
$$;
CREATE OR REPLACE FUNCTION private.contact_phone_verified(p_uid uuid,p_phone text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.account_verified_phones v WHERE v.user_id=p_uid AND v.phone=private.contact_phone_e164(p_phone))
 OR EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_uid AND u.phone_confirmed_at IS NOT NULL AND private.contact_phone_e164(u.phone)=private.contact_phone_e164(p_phone))
$$;
CREATE OR REPLACE FUNCTION private.require_contact_email(p_uid uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 BEGIN IF NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_uid AND NOT coalesce(u.is_anonymous,false) AND u.email_confirmed_at IS NOT NULL AND nullif(u.email,'') IS NOT NULL) THEN RAISE EXCEPTION 'EMAIL_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF; END
$$;
CREATE OR REPLACE FUNCTION private.require_contact_number(p_uid uuid,p_phone text,p_required boolean DEFAULT false) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 BEGIN IF nullif(trim(coalesce(p_phone,'')),'') IS NULL AND NOT p_required THEN RETURN; END IF;
 IF NOT private.contact_phone_verified(p_uid,p_phone) THEN RAISE EXCEPTION 'PHONE_VERIFICATION_REQUIRED' USING ERRCODE='42501'; END IF; END
$$;
CREATE OR REPLACE FUNCTION public.loadlink_my_contact_status(p_phone text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); profile_phone text; profile_whatsapp text; email_ok boolean;
 BEGIN IF uid IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='28000'; END IF;
 SELECT phone,whatsapp_number INTO profile_phone,profile_whatsapp FROM public.profiles WHERE id=uid;
 SELECT email_confirmed_at IS NOT NULL AND nullif(email,'') IS NOT NULL INTO email_ok FROM auth.users WHERE id=uid;
 RETURN jsonb_build_object('emailVerified',coalesce(email_ok,false),'phone',coalesce(profile_phone,''),'phoneVerified',private.contact_phone_verified(uid,profile_phone),'whatsapp',coalesce(profile_whatsapp,''),'whatsappVerified',private.contact_phone_verified(uid,profile_whatsapp),'requestedVerified',private.contact_phone_verified(uid,p_phone));
 END
$$;
REVOKE ALL ON FUNCTION public.loadlink_my_contact_status(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.loadlink_my_contact_status(text) TO authenticated;
-- A pending verification belongs to one account and one exact normalized phone.
CREATE OR REPLACE FUNCTION public.loadlink_reserve_phone_challenge(p_user uuid,p_phone text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE cid uuid;
 BEGIN PERFORM private.require_contact_email(p_user);
 INSERT INTO public.account_phone_challenges(phone,user_id) VALUES(p_phone,p_user)
 ON CONFLICT(phone) DO UPDATE SET user_id=excluded.user_id,challenge_id=gen_random_uuid(),provider_sid=NULL,expires_at=now()+interval '10 minutes'
 WHERE account_phone_challenges.expires_at<=now()
 RETURNING challenge_id INTO cid;
 RETURN cid; END
$$;
REVOKE ALL ON FUNCTION public.loadlink_reserve_phone_challenge(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.loadlink_reserve_phone_challenge(uuid,text) TO service_role;
CREATE OR REPLACE FUNCTION public.loadlink_complete_phone_challenge(p_user uuid,p_phone text,p_challenge uuid,p_sid text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 BEGIN
 PERFORM private.require_contact_email(p_user);
 DELETE FROM public.account_phone_challenges WHERE user_id=p_user AND phone=p_phone AND challenge_id=p_challenge AND provider_sid=p_sid AND expires_at>now();
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO public.account_verified_phones(user_id,phone) VALUES(p_user,p_phone) ON CONFLICT(user_id,phone) DO UPDATE SET verified_at=now();
 RETURN true; END
$$;
REVOKE ALL ON FUNCTION public.loadlink_complete_phone_challenge(uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.loadlink_complete_phone_challenge(uuid,text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION private.contact_phone_e164(text),private.contact_phone_verified(uuid,text),private.require_contact_email(uuid),private.require_contact_number(uuid,text,boolean) FROM PUBLIC,anon,authenticated;
-- Guards cover direct writes as well as RPCs. Only check contacts when added/changed;
-- unrelated staff decisions and draft edits are not forced through a new verification.
CREATE OR REPLACE FUNCTION private.enforce_profile_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 BEGIN
 IF TG_OP='INSERT' THEN
  PERFORM private.require_contact_number(NEW.id,NEW.phone); PERFORM private.require_contact_number(NEW.id,NEW.whatsapp_number);
 ELSE
  IF NEW.phone IS DISTINCT FROM OLD.phone THEN PERFORM private.require_contact_number(NEW.id,NEW.phone); END IF;
  IF NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number THEN PERFORM private.require_contact_number(NEW.id,NEW.whatsapp_number); END IF;
 END IF; RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_profile_guard ON public.profiles;
CREATE TRIGGER ll_contact_profile_guard BEFORE INSERT OR UPDATE OF phone,whatsapp_number ON public.profiles FOR EACH ROW EXECUTE FUNCTION private.enforce_profile_contact();
CREATE OR REPLACE FUNCTION private.require_posting_contact(p_user uuid) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE n text; w text;
 BEGIN PERFORM private.require_contact_email(p_user); SELECT phone,whatsapp_number INTO n,w FROM public.profiles WHERE id=p_user;
 PERFORM private.require_contact_number(p_user,n,true); PERFORM private.require_contact_number(p_user,w);
 END
$$;
CREATE OR REPLACE FUNCTION private.enforce_listing_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE actor uuid:=coalesce(auth.uid(),NEW.user_id); contact_owner uuid:=NEW.user_id;
 BEGIN
 IF TG_OP='INSERT' OR NEW.contact_number IS DISTINCT FROM OLD.contact_number OR NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN
  PERFORM private.require_posting_contact(actor);
  PERFORM private.require_contact_number(actor,NEW.contact_number,true); PERFORM private.require_contact_number(actor,NEW.whatsapp_number);
 END IF; RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_listing_guard ON public.job_listings;
CREATE TRIGGER ll_contact_listing_guard BEFORE INSERT OR UPDATE OF contact_number,whatsapp_number,user_id ON public.job_listings FOR EACH ROW EXECUTE FUNCTION private.enforce_listing_contact();
CREATE OR REPLACE FUNCTION private.enforce_vacancy_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 BEGIN PERFORM private.require_posting_contact(coalesce(auth.uid(),NEW.user_id)); RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_vacancy_guard ON public.driver_vacancies;
CREATE TRIGGER ll_contact_vacancy_guard BEFORE INSERT ON public.driver_vacancies FOR EACH ROW EXECUTE FUNCTION private.enforce_vacancy_contact();
CREATE OR REPLACE FUNCTION private.enforce_driver_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 BEGIN
 IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN PERFORM private.require_contact_number(NEW.user_id,NEW.phone); END IF;
 IF NEW.status IN ('pending','submitted','under_review') AND (TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
 PERFORM private.require_posting_contact(NEW.user_id); PERFORM private.require_contact_number(NEW.user_id,NEW.phone,true);
 END IF; RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_driver_guard ON public.driver_profiles;
CREATE TRIGGER ll_contact_driver_guard BEFORE INSERT OR UPDATE OF phone,status ON public.driver_profiles FOR EACH ROW EXECUTE FUNCTION private.enforce_driver_contact();
CREATE OR REPLACE FUNCTION private.enforce_declared_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 BEGIN IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN PERFORM private.require_contact_email(NEW.user_id); PERFORM private.require_contact_number(NEW.user_id,NEW.phone,true); END IF; RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_identity_guard ON private.loadlink_identity_contacts;
CREATE TRIGGER ll_contact_identity_guard BEFORE INSERT OR UPDATE OF phone ON private.loadlink_identity_contacts FOR EACH ROW EXECUTE FUNCTION private.enforce_declared_contact();
DROP TRIGGER IF EXISTS ll_contact_organisation_guard ON private.loadlink_posting_organisations;
CREATE TRIGGER ll_contact_organisation_guard BEFORE INSERT OR UPDATE OF phone ON private.loadlink_posting_organisations FOR EACH ROW EXECUTE FUNCTION private.enforce_declared_contact();
CREATE OR REPLACE FUNCTION private.enforce_dealer_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE actor uuid:=coalesce(auth.uid(),NEW.owner_user_id);
 BEGIN
 IF TG_OP='INSERT' THEN PERFORM private.require_posting_contact(actor); END IF;
 IF TG_OP='INSERT' OR NEW.phone_number IS DISTINCT FROM OLD.phone_number THEN PERFORM private.require_contact_number(actor,NEW.phone_number); END IF;
 IF TG_OP='INSERT' OR NEW.whatsapp_number IS DISTINCT FROM OLD.whatsapp_number THEN PERFORM private.require_contact_number(actor,NEW.whatsapp_number); END IF;
 IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN PERFORM private.require_contact_number(actor,NEW.phone); END IF;
 IF TG_OP='INSERT' OR NEW.whatsapp IS DISTINCT FROM OLD.whatsapp THEN PERFORM private.require_contact_number(actor,NEW.whatsapp); END IF;
 RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_dealer_guard ON public.dealership_profiles;
CREATE TRIGGER ll_contact_dealer_guard BEFORE INSERT OR UPDATE OF phone_number,whatsapp_number,phone,whatsapp ON public.dealership_profiles FOR EACH ROW EXECUTE FUNCTION private.enforce_dealer_contact();
CREATE OR REPLACE FUNCTION private.enforce_branch_contact() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
 DECLARE actor uuid:=auth.uid();
 BEGIN IF TG_OP='INSERT' OR NEW.phone IS DISTINCT FROM OLD.phone THEN
 IF actor IS NULL THEN SELECT owner_user_id INTO actor FROM public.dealership_profiles WHERE id=NEW.dealership_id; END IF;
 PERFORM private.require_contact_number(actor,NEW.phone);
 END IF; RETURN NEW; END
$$;
DROP TRIGGER IF EXISTS ll_contact_branch_guard ON public.dealership_branches;
CREATE TRIGGER ll_contact_branch_guard BEFORE INSERT OR UPDATE OF phone ON public.dealership_branches FOR EACH ROW EXECUTE FUNCTION private.enforce_branch_contact();
REVOKE ALL ON FUNCTION private.require_posting_contact(uuid),private.enforce_profile_contact(),private.enforce_listing_contact(),private.enforce_vacancy_contact(),private.enforce_driver_contact(),private.enforce_declared_contact(),private.enforce_dealer_contact(),private.enforce_branch_contact() FROM PUBLIC,anon,authenticated;
DO $$ DECLARE u uuid; other uuid; phone text:='+27821234567'; BEGIN
 SELECT id INTO u FROM auth.users WHERE email_confirmed_at IS NOT NULL AND NOT coalesce(is_anonymous,false) LIMIT 1;
 SELECT id INTO other FROM auth.users WHERE id<>u AND email_confirmed_at IS NOT NULL AND NOT coalesce(is_anonymous,false) LIMIT 1;
 IF private.contact_phone_e164('082 123 4567')<>phone THEN RAISE EXCEPTION 'normalization failed'; END IF;
 IF private.contact_phone_verified(u,phone) THEN RAISE EXCEPTION 'fixture phone already verified'; END IF;
 BEGIN PERFORM private.require_contact_number(u,phone,true); RAISE EXCEPTION 'unverified phone passed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.account_verified_phones(user_id,phone) VALUES(u,phone);
 IF NOT private.contact_phone_verified(u,'0821234567') OR private.contact_phone_verified(other,phone) OR private.contact_phone_verified(u,'0821234568') THEN RAISE EXCEPTION 'number ownership isolation failed'; END IF;
 PERFORM private.require_contact_email(u);
 IF has_table_privilege('authenticated','public.account_verified_phones','INSERT') OR has_function_privilege('authenticated','public.loadlink_complete_phone_challenge(uuid,text,uuid,text)','EXECUTE') THEN RAISE EXCEPTION 'client can forge verification'; END IF;
 END $$;
 SELECT 'contact normalization, exact account binding, unverified denial, write privileges passed' AS result;
ROLLBACK;
