-- Apply in staging first; do not expose CVs through public profile or document buckets.
begin;
alter table public.driver_vacancy_applications add column cv_attached boolean not null default false;
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('loadlink-application-cvs','loadlink-application-cvs',false,5242880,array['application/pdf']);
create policy "CV owner can stage one file per application" on storage.objects for insert to authenticated with check (
  bucket_id='loadlink-application-cvs'
  and auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
  and split_part(name,'/',1)=auth.uid()::text
  and split_part(name,'/',2) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and split_part(name,'/',3)='cv.pdf' and array_length(string_to_array(name,'/'),1)=3
  and not public.loadlink_marketplace_is_restricted(auth.uid())
  and public.loadlink_storage_upload_allowed('loadlink-application-cvs',20,900,100)
  and not exists (select 1 from public.driver_vacancy_applications a where a.driver_user_id=auth.uid() and a.id::text=split_part(objects.name,'/',2))
);
create policy "CV owner or receiving employer reads application file" on storage.objects for select to authenticated using (
  bucket_id='loadlink-application-cvs'
  and auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
  and (split_part(name,'/',1)=auth.uid()::text or exists (
    select 1 from public.driver_vacancy_applications a join public.driver_vacancies v on v.id=a.vacancy_id
    where v.user_id=auth.uid() and a.cv_attached and a.status<>'withdrawn'
      and objects.name=a.driver_user_id::text||'/'||a.id::text||'/cv.pdf'
  ))
);
create policy "CV owner can remove unsubmitted or withdrawn CV" on storage.objects for delete to authenticated using (
  bucket_id='loadlink-application-cvs'
  and auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
  and split_part(name,'/',1)=auth.uid()::text
  and not exists (select 1 from public.driver_vacancy_applications a where a.driver_user_id=auth.uid()
    and a.id::text=split_part(objects.name,'/',2) and a.status<>'withdrawn')
);
-- There is intentionally no storage UPDATE policy; submitted snapshots cannot be overwritten.
create function public.loadlink_guard_application_cv() returns trigger language plpgsql
set search_path=public,pg_temp as $$
begin
  if tg_op='UPDATE' then
    if new.cv_attached is distinct from old.cv_attached then raise exception 'Submitted CV cannot be changed'; end if;
  elsif new.cv_attached then
    if new.driver_user_id is distinct from auth.uid() or not exists (
      select 1 from storage.objects o where o.bucket_id='loadlink-application-cvs'
        and o.name=new.driver_user_id::text||'/'||new.id::text||'/cv.pdf'
    ) then raise exception 'Upload your CV before submitting your application'; end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.loadlink_guard_application_cv() from public,anon,authenticated;
create trigger loadlink_guard_application_cv before insert or update on public.driver_vacancy_applications
for each row execute function public.loadlink_guard_application_cv();
commit;
