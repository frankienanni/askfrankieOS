-- AF-DEC-003 REVIEW CANDIDATE. Not in database-plan.json.
-- Local validation only; production use requires a separate founder release decision.
-- Preserve the original migration hashes. Correct excess legacy table privileges
-- observed on the recovered foundation; no row or schema changes.
begin;
revoke all on public.af_os_jobs,public.af_os_ledger,public.af_os_daily,public.af_os_metrics
 from public,anon,authenticated,service_role;
grant select,insert,update on public.af_os_jobs,public.af_os_ledger,public.af_os_daily,public.af_os_metrics
 to service_role;
commit;
