-- Rollback-only candidate. Requires staging fixture tests before a production migration.
BEGIN;
SET LOCAL lock_timeout='2s';
CREATE OR REPLACE FUNCTION private.loadlink_driver_public_eligibility_dec12(p_vacancy_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.driver_vacancies v
 WHERE v.id=p_vacancy_id AND v.moderation_status='approved'
 AND NOT public.loadlink_marketplace_is_restricted(v.user_id));
$$;
REVOKE ALL ON FUNCTION private.loadlink_driver_public_eligibility_dec12(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION private.loadlink_driver_public_eligibility_dec12(uuid) TO anon,authenticated;
ALTER POLICY "Driver vacancy public approval boundary" ON public.driver_vacancies
 USING (user_id=(SELECT auth.uid()) OR private.loadlink_driver_public_eligibility_dec12(id));
SET LOCAL ROLE anon;
SELECT count(*) AS public_vacancy_count FROM public.driver_vacancies;
RESET ROLE;
ROLLBACK;
