begin;
-- Staff actions are restricted by verified user identity, active assignment and role.
create table public.af_staff_action_records(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 user_id uuid not null references public.af_staff_members(user_id),action text not null check(action in ('reply_service','pause_workflow','finance_review')),
 target_id uuid not null,note text not null check(length(note) between 1 and 2000),created_at timestamptz not null default now()
);
alter table public.af_staff_action_records enable row level security;
revoke all on public.af_staff_action_records from public,anon,authenticated,service_role;
grant select,insert on public.af_staff_action_records to service_role;
create trigger af_governance_audit after insert on public.af_staff_action_records for each row execute function public.af_governance_audit();
create or replace function public.af_staff_role(p_user uuid,p_client uuid) returns text language sql stable security invoker set search_path=public as $$
 select m.role from public.af_staff_members m join public.af_staff_clients s on s.user_id=m.user_id join public.af_clients c on c.id=s.client_id
 where m.user_id=p_user and s.client_id=p_client and m.enabled and c.status='active';
$$;
create or replace function public.af_staff_snapshot(p_user uuid,p_client uuid) returns jsonb language plpgsql stable security invoker set search_path=public as $$
declare r text:=public.af_staff_role(p_user,p_client); payload jsonb;
begin
 if r='account_manager' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into payload from (select id,kind,module,state,body,reply,created_at from public.af_portal_requests where client_id=p_client and kind in ('service','feedback','support') order by created_at desc limit 100) x;
 elsif r='operations_manager' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into payload from (select id,objective,state,created_at from public.af_workflows where client_id=p_client order by created_at desc limit 100) x;
 elsif r='finance_reviewer' then
 select coalesce(jsonb_agg(to_jsonb(x)),'[]') into payload from (select id,kind,amount_eur,period,reference from public.af_financial_evidence where client_id=p_client order by created_at desc limit 100) x;
 else return null;end if;
 return jsonb_build_object('role',r,'rows',payload);
end $$;
create or replace function public.af_staff_operate(p_user uuid,p_client uuid,p_action text,p_target uuid,p_note text) returns boolean language plpgsql security invoker set search_path=public as $$
declare r text;
begin
 if p_note is null or length(trim(p_note)) not between 1 and 2000 then return false;end if;
 perform 1 from public.af_clients where id=p_client and status='active' for update;
 if not found then return false;end if;
 select m.role into r from public.af_staff_members m join public.af_staff_clients s on s.user_id=m.user_id where m.user_id=p_user and m.enabled and s.client_id=p_client for share of m;
 if not found then return false;end if;
 if r='account_manager' and p_action='reply_service' then
 update public.af_portal_requests set reply=p_note,state='reviewing' where client_id=p_client and id=p_target and kind in ('service','feedback','support') and state in ('open','reviewing');
 elsif r='operations_manager' and p_action='pause_workflow' then
 update public.af_workflows set state='paused' where client_id=p_client and id=p_target and state='active';
 elsif r='finance_reviewer' and p_action='finance_review' then
 perform 1 from public.af_financial_evidence where client_id=p_client and id=p_target;
 else return false;end if;
 if not found then return false;end if;
 insert into public.af_staff_action_records(client_id,user_id,action,target_id,note) values(p_client,p_user,p_action,p_target,p_note);
 return true;
end $$;
create or replace function public.af_staff_revoke(p_client uuid,p_user uuid) returns boolean language plpgsql security invoker set search_path=public as $$
begin
 perform 1 from public.af_clients where id=p_client for update;
 if not found then return false;end if;
 delete from public.af_staff_clients where client_id=p_client and user_id=p_user;
 return found;
end $$;
revoke execute on function public.af_staff_revoke(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_staff_revoke(uuid,uuid) to service_role;
revoke execute on function public.af_staff_role(uuid,uuid),public.af_staff_snapshot(uuid,uuid),public.af_staff_operate(uuid,uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.af_staff_role(uuid,uuid),public.af_staff_snapshot(uuid,uuid),public.af_staff_operate(uuid,uuid,text,uuid,text) to service_role;
commit;
