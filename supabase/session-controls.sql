begin;
-- Strict optional session checking after Auth has validated the access token.
-- Column-only grants; no access to refresh tokens, passwords or other auth fields.
-- AF-DEC-004 REVIEW CANDIDATE. Hosted evidence shows service_role already
-- has Auth schema USAGE, while postgres cannot grant that schema privilege.
-- Require existing USAGE and the narrow column grants to be grantable.
do $$ begin
 if not has_schema_privilege('service_role','auth','USAGE') or
    not has_column_privilege(current_user,'auth.sessions','id','SELECT WITH GRANT OPTION') or
    not has_column_privilege(current_user,'auth.sessions','user_id','SELECT WITH GRANT OPTION') then
  raise exception 'AF-DEC-004: managed Auth privileges differ; stop for review';
 end if;
end $$;
grant select(id,user_id) on auth.sessions to service_role;
create or replace function public.af_session_present(p_user uuid,p_session uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user);
$$;
revoke execute on function public.af_session_present(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_session_present(uuid,uuid) to service_role;
commit;
