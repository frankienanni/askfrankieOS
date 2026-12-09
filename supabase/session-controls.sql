begin;
-- Strict optional session checking after Auth has validated the access token.
-- Column-only grants; no access to refresh tokens, passwords or other auth fields.
grant usage on schema auth to service_role;
grant select(id,user_id) on auth.sessions to service_role;
create or replace function public.af_session_present(p_user uuid,p_session uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.sessions s where s.id=p_session and s.user_id=p_user);
$$;
revoke execute on function public.af_session_present(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_session_present(uuid,uuid) to service_role;
commit;
