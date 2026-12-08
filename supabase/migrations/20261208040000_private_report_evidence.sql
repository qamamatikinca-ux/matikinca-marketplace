-- Evidence for listing reports is private and linked to an authenticated report.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('loadlink-report-evidence','loadlink-report-evidence',false,5242880,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
create table if not exists public.loadlink_report_evidence (
 report_id uuid not null references public.user_reports(id) on delete cascade,
 object_path text not null unique,
 created_at timestamptz not null default now(),
 primary key(report_id,object_path)
);
alter table public.loadlink_report_evidence enable row level security;
revoke all on public.loadlink_report_evidence from public,anon,authenticated;
grant select,insert,delete on public.loadlink_report_evidence to service_role;
create or replace function private.loadlink_report_evidence_unlinked(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select split_part(p_path,'/',1)=auth.uid()::text and not exists(select 1 from public.loadlink_report_evidence where object_path=p_path);
$$;
revoke all on function private.loadlink_report_evidence_unlinked(text) from public,anon;
grant execute on function private.loadlink_report_evidence_unlinked(text) to authenticated;
drop policy if exists loadlink_report_evidence_insert on storage.objects;
create policy loadlink_report_evidence_insert on storage.objects for insert to authenticated with check (
 bucket_id='loadlink-report-evidence' and (storage.foldername(name))[1]=(select auth.uid())::text and array_length(storage.foldername(name),1)=2 and public.loadlink_storage_upload_allowed('loadlink-report-evidence',12,900,30) and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false)
);
drop policy if exists loadlink_report_evidence_read on storage.objects;
create policy loadlink_report_evidence_read on storage.objects for select to authenticated using (
 bucket_id='loadlink-report-evidence' and ((storage.foldername(name))[1]=(select auth.uid())::text or public.loadlink_is_staff(array['moderator','operations','admin','owner']))
);
drop policy if exists loadlink_report_evidence_remove_unlinked on storage.objects;
create policy loadlink_report_evidence_remove_unlinked on storage.objects for delete to authenticated using (
 bucket_id='loadlink-report-evidence' and (storage.foldername(name))[1]=(select auth.uid())::text and private.loadlink_report_evidence_unlinked(name)
);
create or replace function public.loadlink_report_listing_with_evidence(p_listing_id uuid,p_category text,p_details text,p_paths text[] default '{}'::text[])
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result jsonb; rid uuid; path text; paths text[]:=coalesce(p_paths,'{}'::text[]);
begin
 if actor is null or coalesce((auth.jwt()->>'is_anonymous')::boolean,false) then raise exception 'Sign in to report';end if;
 if cardinality(paths)>3 then raise exception 'Attach no more than three files';end if;
 foreach path in array paths loop
   if path is null or split_part(path,'/',1)<>actor::text or split_part(path,'/',2)<>p_listing_id::text or not exists(select 1 from storage.objects o where o.bucket_id='loadlink-report-evidence' and o.name=path and (o.metadata->>'size')::bigint between 1 and 5242880 and o.metadata->>'mimetype' in ('image/jpeg','image/png','image/webp','application/pdf')) then raise exception 'Attachment could not be verified';end if;
 end loop;
 result:=public.loadlink_report_listing(p_listing_id,p_category,p_details);
 if coalesce((result->>'ok')::boolean,false) is not true then raise exception 'Report not confirmed';end if;
 rid:=(result->>'report_id')::uuid;
 perform pg_advisory_xact_lock(hashtextextended(rid::text,733));
 if not exists(select 1 from public.user_reports where id=rid and reporter_user_id=actor and listing_id=p_listing_id and status in ('open','reviewing')) then raise exception 'Report is unavailable';end if;
 if (select count(*) from (select object_path from public.loadlink_report_evidence where report_id=rid union select unnest(paths)) p)>3 then raise exception 'This report already has three attachments';end if;
 insert into public.loadlink_report_evidence(report_id,object_path) select rid,unnest(paths) on conflict do nothing;
 return result;
end $$;
revoke all on function public.loadlink_report_listing_with_evidence(uuid,text,text,text[]) from public,anon;
grant execute on function public.loadlink_report_listing_with_evidence(uuid,text,text,text[]) to authenticated;

-- Restrictive policies prevent unrelated permissive storage policies from widening evidence access.
drop policy if exists loadlink_report_evidence_read_boundary on storage.objects;
create policy loadlink_report_evidence_read_boundary on storage.objects as restrictive for select to public using (
 bucket_id <> 'loadlink-report-evidence' or (auth.uid() is not null and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and ((storage.foldername(name))[1]=auth.uid()::text or public.loadlink_is_staff(array['moderator','operations','admin','owner'])))
);
drop policy if exists loadlink_report_evidence_insert_boundary on storage.objects;
create policy loadlink_report_evidence_insert_boundary on storage.objects as restrictive for insert to public with check (
 bucket_id <> 'loadlink-report-evidence' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text and array_length(storage.foldername(name),1)=2 and not coalesce((auth.jwt()->>'is_anonymous')::boolean,false))
);
drop policy if exists loadlink_report_evidence_update_boundary on storage.objects;
create policy loadlink_report_evidence_update_boundary on storage.objects as restrictive for update to public using(bucket_id <> 'loadlink-report-evidence') with check(bucket_id <> 'loadlink-report-evidence');
drop policy if exists loadlink_report_evidence_delete_boundary on storage.objects;
create policy loadlink_report_evidence_delete_boundary on storage.objects as restrictive for delete to public using (
 bucket_id <> 'loadlink-report-evidence' or (auth.uid() is not null and (storage.foldername(name))[1]=auth.uid()::text and private.loadlink_report_evidence_unlinked(name))
);
