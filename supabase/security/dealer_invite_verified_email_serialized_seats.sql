CREATE OR REPLACE FUNCTION public.loadlink_accept_dealer_staff_invitation_token(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE inv public.dealership_staff_invitations%rowtype; me_email text; existing int;
BEGIN
 IF auth.uid() IS NULL OR coalesce((auth.jwt()->>'is_anonymous')::boolean,false) THEN RAISE EXCEPTION 'Authentication required'; END IF;
 SELECT lower(email) INTO me_email FROM auth.users WHERE id=auth.uid() AND email_confirmed_at IS NOT NULL;
 IF me_email IS NULL THEN RAISE EXCEPTION 'Confirm your email address first'; END IF;
 IF coalesce(p_token,'') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invitation not found'; END IF;
 SELECT * INTO inv FROM public.dealership_staff_invitations WHERE token_hash=encode(digest(p_token,'sha256'),'hex') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Invitation not found'; END IF;
 IF me_email<>lower(inv.invited_email) THEN RAISE EXCEPTION 'Sign in using the invited email address'; END IF;
 IF inv.status='accepted' AND inv.accepted_by=auth.uid() AND EXISTS(SELECT 1 FROM public.dealership_staff WHERE dealership_id=inv.dealership_id AND user_id=auth.uid() AND is_active) THEN RETURN jsonb_build_object('ok',true,'dealership_id',inv.dealership_id,'role',inv.role); END IF;
 IF inv.status<>'pending' THEN RAISE EXCEPTION 'Invitation is no longer pending'; END IF;
 IF inv.expires_at<=now() THEN RAISE EXCEPTION 'Invitation has expired'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 PERFORM pg_advisory_xact_lock(hashtextextended(inv.dealership_id::text,0));
 IF EXISTS(SELECT 1 FROM public.dealership_profiles WHERE owner_user_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.dealership_staff WHERE user_id=auth.uid() AND is_active AND dealership_id<>inv.dealership_id) THEN RAISE EXCEPTION 'This account already belongs to a dealership workspace'; END IF;
 SELECT count(*) INTO existing FROM public.dealership_staff WHERE dealership_id=inv.dealership_id AND is_active AND role<>'owner';
 IF existing>=5 THEN RAISE EXCEPTION 'The dealership has no available staff seats'; END IF;
 INSERT INTO public.dealership_staff(dealership_id,user_id,invited_email,role,is_active,invited_by) VALUES(inv.dealership_id,auth.uid(),inv.invited_email,inv.role,true,inv.invited_by)
 ON CONFLICT (dealership_id,user_id) WHERE user_id IS NOT NULL DO UPDATE SET role=excluded.role,is_active=true,invited_email=excluded.invited_email,updated_at=now();
 UPDATE public.dealership_staff_invitations SET status='accepted',accepted_by=auth.uid(),accepted_at=now(),updated_at=now() WHERE id=inv.id;
 PERFORM public.loadlink_log_dealer_activity(inv.dealership_id,'accepted a staff invitation','team',inv.id::text,inv.invited_email,'Role: '||inv.role,null,null);
 RETURN jsonb_build_object('ok',true,'dealership_id',inv.dealership_id,'role',inv.role);
END $function$
;
REVOKE EXECUTE ON FUNCTION public.loadlink_accept_dealer_staff_invitation_token(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.loadlink_accept_dealer_staff_invitation_token(text) TO authenticated;
