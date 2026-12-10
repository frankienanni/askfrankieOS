begin;
create table public.af_release_archive_queue(
 client_id uuid not null,revision_id uuid not null,state text not null default 'queued' check(state in ('queued','running','verified','uncertain')),
 drive_folder_id text not null check(drive_folder_id ~ '^[A-Za-z0-9_-]{10,200}$'),drive_file_id text unique,
 error_code text,reconcile_attempts int not null default 0 check(reconcile_attempts between 0 and 1),created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id)
);
alter table public.af_release_archive_queue enable row level security;
revoke all on public.af_release_archive_queue from public,anon,authenticated,service_role;
grant select,insert,update on public.af_release_archive_queue to service_role;
create or replace function public.af_archive_claim() returns jsonb language plpgsql security invoker set search_path=public as $$
declare q public.af_release_archive_queue%rowtype; r public.af_release_revisions%rowtype;
begin
 select x.* into q from public.af_release_archive_queue x join public.af_report_archives a on a.client_id=x.client_id and a.drive_folder_id=x.drive_folder_id
 where x.state='queued' or (x.state='uncertain' and x.drive_file_id is not null and x.reconcile_attempts=0 and x.updated_at<now()-interval '5 minutes') order by x.created_at limit 1 for update of x skip locked;
 if not found then return null;end if;
 update public.af_release_archive_queue set state='running',reconcile_attempts=case when q.state='uncertain' then 1 else q.reconcile_attempts end,updated_at=now() where client_id=q.client_id and revision_id=q.revision_id;
 select * into r from public.af_release_revisions where client_id=q.client_id and id=q.revision_id;
 return jsonb_build_object('queue',to_jsonb(q),'revision',to_jsonb(r));
end $$;
create or replace function public.af_archive_finish(p_client uuid,p_revision uuid,p_file text,p_digest text) returns boolean language plpgsql security invoker set search_path=public as $$
declare q public.af_release_archive_queue%rowtype;
begin
 select * into q from public.af_release_archive_queue where client_id=p_client and revision_id=p_revision and state='running' and drive_file_id=p_file for update;
 if not found or not exists(select 1 from public.af_release_revisions where client_id=p_client and id=p_revision and digest=p_digest) or not exists(select 1 from public.af_report_archives where client_id=p_client and drive_folder_id=q.drive_folder_id) then return false;end if;
 insert into public.af_release_archives(client_id,revision_id,receipt_ref,readback_digest) values(p_client,p_revision,'drive:'||p_file,p_digest);
 update public.af_release_archive_queue set state='verified',updated_at=now() where client_id=p_client and revision_id=p_revision;
 return true;
end $$;
revoke execute on function public.af_archive_claim(),public.af_archive_finish(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_archive_claim(),public.af_archive_finish(uuid,uuid,text,text) to service_role;
-- Controlled internal release only. External advertisements remain disabled.
create unique index af_release_portal_item_tenant on public.af_portal_items(client_id,id);
create table public.af_release_portal_links(
 client_id uuid not null,revision_id uuid not null,item_id uuid not null,
 primary key(client_id,revision_id),foreign key(client_id,revision_id) references public.af_release_revisions(client_id,id),
 foreign key(client_id,item_id) references public.af_portal_items(client_id,id)
);
alter table public.af_release_portal_links enable row level security;
revoke all on public.af_release_portal_links from public,anon,authenticated,service_role;
grant select,insert on public.af_release_portal_links to service_role;
create or replace function public.af_release_to_portal(p_client uuid,p_revision uuid,p_module text,p_title text) returns uuid language plpgsql security invoker set search_path=public as $$
declare r public.af_release_revisions%rowtype; jid uuid; role_name text; previous uuid;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found or not public.af_release_ready(p_client,p_revision) then raise exception 'Release not eligible';end if;
 select item_id into previous from public.af_release_portal_links where client_id=p_client and revision_id=p_revision;
 if found then return previous;end if;
 select * into r from public.af_release_revisions where client_id=p_client and id=p_revision;
 select role into role_name from public.af_os_jobs where client_id=p_client and id=r.job_id;
 if not (case role_name when 'creative' then p_module='creative' when 'social' then p_module='social' when 'audience' then p_module='audience' when 'advertising' then p_module='advertising' when 'analytics' then p_module='analytics' when 'marketing' then p_module in ('social','advertising','seo','strategy') when 'sales' then p_module in ('crm','retention') when 'developer' then p_module in ('website','commerce','integrations') else false end) then raise exception 'Module mismatch';end if;
 if not exists(select 1 from public.af_portal_contracts k where k.client_id=p_client and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until and p_module=any(k.modules)) then raise exception 'Module not active';end if;
 insert into public.af_portal_items(client_id,module,kind,title,body,release_ref) values(p_client,p_module,'deliverable',p_title,r.output,'release:'||r.id::text) returning id into jid;
 insert into public.af_release_portal_links values(p_client,p_revision,jid);
 return jid;
end $$;
revoke execute on function public.af_release_to_portal(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.af_release_to_portal(uuid,uuid,text,text) to service_role;
commit;
