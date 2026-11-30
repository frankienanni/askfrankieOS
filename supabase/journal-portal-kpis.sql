begin;
-- Internal double-entry journal from immutable documented financial evidence.
-- EUR only. No tax rate, VAT treatment or invoice issuance inferred.
create table public.af_journal_entries(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),
 evidence_id uuid not null,posting_date date not null,description text not null,
 debit_account text not null check(debit_account in ('cash','expense_provider','expense_supplier','accounts_receivable','unapplied_receipts','accounts_payable','revenue')),
 credit_account text not null check(credit_account in ('cash','expense_provider','expense_supplier','accounts_receivable','unapplied_receipts','accounts_payable','revenue')),
 amount_eur numeric(12,2) not null check(amount_eur>0),created_at timestamptz not null default now(),
 check(debit_account<>credit_account),unique(client_id,evidence_id),
 foreign key(client_id,evidence_id) references public.af_financial_evidence(client_id,id)
);
alter table public.af_journal_entries enable row level security;
revoke all on public.af_journal_entries from public,anon,authenticated,service_role;
grant select,insert on public.af_journal_entries to service_role;
create or replace function public.af_journal_post_evidence(p_client uuid,p_evidence uuid) returns uuid language plpgsql security invoker set search_path=public as $$
declare e public.af_financial_evidence%rowtype; i uuid; debit text; credit text;
begin
 perform 1 from public.af_clients where id=p_client for update;
 if not found then return null;end if;
 select id into i from public.af_journal_entries where client_id=p_client and evidence_id=p_evidence;
 if found then return i;end if;
 select * into e from public.af_financial_evidence where client_id=p_client and id=p_evidence;
 if not found or e.amount_eur<=0 then return null;end if;
 case e.kind
 when 'customer_receipt' then debit:='cash';credit:='unapplied_receipts';
 when 'provider_cost' then debit:='expense_provider';credit:='accounts_payable';
 when 'supplier_cost' then debit:='expense_supplier';credit:='accounts_payable';
 else return null; -- drafts are not invoices or recognised revenue
 end case;
 insert into public.af_journal_entries(client_id,evidence_id,posting_date,description,debit_account,credit_account,amount_eur) values(p_client,e.id,e.period,e.reference,debit,credit,e.amount_eur) returning id into i;
 return i;
end $$;
create or replace function public.af_journal_trial_balance(p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 with lines as (select debit_account account,amount_eur debit,0::numeric credit from public.af_journal_entries where client_id=p_client union all select credit_account,0::numeric,amount_eur from public.af_journal_entries where client_id=p_client),
 totals as (select account,sum(debit) debit,sum(credit) credit,sum(debit-credit) balance from lines group by account)
 select jsonb_build_object('accounts',coalesce((select jsonb_agg(to_jsonb(t) order by account) from totals t),'[]'::jsonb),'total_debit',coalesce((select sum(debit) from totals),0),'total_credit',coalesce((select sum(credit) from totals),0),'scope','internal documented evidence only; not statutory accounts');
$$;
create trigger af_governance_audit after insert on public.af_journal_entries for each row execute function public.af_governance_audit();
revoke execute on function public.af_journal_post_evidence(uuid,uuid),public.af_journal_trial_balance(uuid) from public,anon,authenticated;
grant execute on function public.af_journal_post_evidence(uuid,uuid),public.af_journal_trial_balance(uuid) to service_role;
-- Reviewed client-safe KPI snapshots. Never expose internal ledger, draft model output or lead PII.
create table public.af_portal_kpi_snapshots(
 id uuid primary key default gen_random_uuid(),client_id uuid not null references public.af_clients(id),module text not null references public.af_portal_catalog(code),
 period_start date not null,period_end date not null check(period_end>=period_start),
 metric text not null check(length(metric) between 1 and 100),unit text not null check(unit in ('count','EUR','percent','ratio','seconds')),
 value numeric(18,4) not null,source_label text not null check(length(source_label) between 1 and 200),
 evidence_ref text not null check(length(evidence_ref) between 1 and 500),visible boolean not null default true,
 created_at timestamptz not null default now(),check(unit<>'percent' or value between 0 and 100),
 unique(client_id,module,period_start,period_end,metric)
);
alter table public.af_portal_kpi_snapshots enable row level security;
revoke all on public.af_portal_kpi_snapshots from public,anon,authenticated,service_role;
grant select,insert,update(visible) on public.af_portal_kpi_snapshots to service_role;
create trigger af_governance_audit after insert or update on public.af_portal_kpi_snapshots for each row execute function public.af_governance_audit();
create or replace function public.af_portal_kpis(p_user uuid,p_client uuid) returns jsonb language sql stable security invoker set search_path=public as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.period_end desc,x.metric),'[]'::jsonb) from (
 select s.id,s.module,s.period_start,s.period_end,s.metric,s.unit,s.value,s.source_label from public.af_portal_kpi_snapshots s
 where s.client_id=p_client and s.visible
 and exists(select 1 from public.af_portal_members m join public.af_clients c on c.id=m.client_id where m.client_id=p_client and m.user_id=p_user and m.enabled and c.status='active')
 and exists(select 1 from public.af_portal_contracts k where k.client_id=p_client and k.state='active' and now()>=k.starts_at and now()<k.ends_at and now()<k.paid_until and s.module=any(k.modules))
 order by s.period_end desc limit 200) x;
$$;
revoke execute on function public.af_portal_kpis(uuid,uuid) from public,anon,authenticated;
grant execute on function public.af_portal_kpis(uuid,uuid) to service_role;
commit;
