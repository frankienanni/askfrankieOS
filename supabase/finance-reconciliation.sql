begin;
-- Internal accounting bridge, not a VAT return or fiscal invoice generator.
-- Recorded amounts are EUR, immutable, and never counted again through the journal.
create unique index af_financial_evidence_tenant_id on public.af_financial_evidence(client_id,id);
create table public.af_finance_receipt_matches(
 client_id uuid not null,receipt_id uuid not null,invoice_draft_id uuid not null,amount_eur numeric(12,2) not null check(amount_eur>0),
 match_ref text not null check(length(match_ref) between 1 and 500),created_at timestamptz not null default now(),
 primary key(client_id,receipt_id,invoice_draft_id),
 foreign key(client_id,receipt_id) references public.af_financial_evidence(client_id,id),
 foreign key(client_id,invoice_draft_id) references public.af_financial_evidence(client_id,id),check(receipt_id<>invoice_draft_id)
);
alter table public.af_finance_receipt_matches enable row level security;
revoke all on public.af_finance_receipt_matches from public,anon,authenticated,service_role;
grant select,insert on public.af_finance_receipt_matches to service_role;
create trigger af_governance_audit after insert on public.af_finance_receipt_matches for each row execute function public.af_governance_audit();
create or replace function public.af_finance_match_receipt(p_client uuid,p_receipt uuid,p_draft uuid,p_amount numeric,p_ref text) returns boolean language plpgsql security invoker set search_path=public as $$
declare receipt numeric; draft numeric; old public.af_finance_receipt_matches%rowtype;
begin
 if p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2) then return false;end if;
 perform 1 from public.af_clients where id=p_client for update;
 if not found then return false;end if;
 select amount_eur into receipt from public.af_financial_evidence where client_id=p_client and id=p_receipt and kind='customer_receipt';
 select amount_eur into draft from public.af_financial_evidence where client_id=p_client and id=p_draft and kind='invoice_draft';
 if receipt is null or draft is null then return false;end if;
 select * into old from public.af_finance_receipt_matches where client_id=p_client and receipt_id=p_receipt and invoice_draft_id=p_draft;
 if found then return old.amount_eur=p_amount and old.match_ref=p_ref;end if;
 if coalesce((select sum(amount_eur) from public.af_finance_receipt_matches where client_id=p_client and receipt_id=p_receipt),0)+p_amount>receipt or
 coalesce((select sum(amount_eur) from public.af_finance_receipt_matches where client_id=p_client and invoice_draft_id=p_draft),0)+p_amount>draft then return false;end if;
 insert into public.af_finance_receipt_matches(client_id,receipt_id,invoice_draft_id,amount_eur,match_ref) values(p_client,p_receipt,p_draft,p_amount,p_ref);
 return true;
end $$;
create or replace function public.af_finance_match_summary(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select jsonb_build_object('draft_total',coalesce(sum(e.amount_eur) filter(where kind='invoice_draft'),0),'receipt_total',coalesce(sum(e.amount_eur) filter(where kind='customer_receipt'),0),
 'allocated',coalesce((select sum(amount_eur) from public.af_finance_receipt_matches where client_id=p_client),0),
 'draft_unallocated',coalesce(sum(e.amount_eur) filter(where kind='invoice_draft'),0)-coalesce((select sum(amount_eur) from public.af_finance_receipt_matches where client_id=p_client),0),
 'receipt_unallocated',coalesce(sum(e.amount_eur) filter(where kind='customer_receipt'),0)-coalesce((select sum(amount_eur) from public.af_finance_receipt_matches where client_id=p_client),0))
 from public.af_financial_evidence e where e.client_id=p_client;
$$;
revoke execute on function public.af_finance_match_receipt(uuid,uuid,uuid,numeric,text),public.af_finance_match_summary(uuid) from public,anon,authenticated;
grant execute on function public.af_finance_match_receipt(uuid,uuid,uuid,numeric,text),public.af_finance_match_summary(uuid) to service_role;
commit;
