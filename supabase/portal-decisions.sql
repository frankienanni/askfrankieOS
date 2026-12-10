begin;
-- Customer decision on an exact shared item, never a publishing authorisation.
create table public.af_portal_decisions(
 client_id uuid not null,item_id uuid not null,user_id uuid not null,decision text not null check(decision in ('accepted','changes_requested')),
 note text not null check(length(note) between 1 and 2000),created_at timestamptz not null default now(),
 primary key(client_id,item_id,user_id),foreign key(client_id,item_id) references public.af_portal_items(client_id,id),
 foreign key(client_id,user_id) references public.af_portal_members(client_id,user_id)
);
alter table public.af_portal_decisions enable row level security;
revoke all on public.af_portal_decisions from public,anon,authenticated,service_role;
grant select,insert on public.af_portal_decisions to service_role;
create or replace function public.af_portal_decide(p_user uuid,p_client uuid,p_item uuid,p_decision text,p_note text) returns boolean language plpgsql security invoker set search_path=public as $$
declare m text; old public.af_portal_decisions%rowtype;
begin
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 perform 1 from public.af_portal_members where client_id=p_client and user_id=p_user and enabled and role='client_admin' for update;
 if not found then return false;end if;
 select module into m from public.af_portal_items where client_id=p_client and id=p_item and visible and kind in ('review','deliverable') for share;
 if not found or not public.af_portal_access(p_user,p_client,m) then return false;end if;
 select * into old from public.af_portal_decisions where client_id=p_client and item_id=p_item and user_id=p_user;
 if found then return old.decision=p_decision and old.note=p_note;end if;
 insert into public.af_portal_decisions(client_id,item_id,user_id,decision,note) values(p_client,p_item,p_user,p_decision,p_note);
 return true;
end $$;
create or replace function public.af_portal_my_decisions(p_user uuid,p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(d) order by d.created_at desc),'[]'::jsonb) from (
 select d.item_id,d.decision,d.note,d.created_at from public.af_portal_decisions d join public.af_portal_items i on i.client_id=d.client_id and i.id=d.item_id
 where d.client_id=p_client and d.user_id=p_user and i.visible and public.af_portal_access(p_user,p_client,i.module) order by d.created_at desc limit 200) d;
$$;
revoke execute on function public.af_portal_decide(uuid,uuid,uuid,text,text),public.af_portal_my_decisions(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_portal_decide(uuid,uuid,uuid,text,text),public.af_portal_my_decisions(uuid,uuid) to service_role;
create trigger af_governance_audit after insert on public.af_portal_decisions for each row execute function public.af_governance_audit();
commit;
