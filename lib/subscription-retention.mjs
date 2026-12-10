// Aggregate opening-cohort subscription retention. No individual targeting.
export function subscriptionRetention(e) {
 if (!e || e.complete_attested!==true || e.source_verified!==true) throw Error('Verified complete opening cohort required');
 const {opening,retained,churned,unresolved,opening_mrr_cents,retained_mrr_cents,expansion_cents}=e;
 const counts=[opening,retained,churned,unresolved];
 if(!counts.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=10000000)||opening!==retained+churned+unresolved) throw Error('Opening cohort does not reconcile');
 const amounts=[opening_mrr_cents,retained_mrr_cents,expansion_cents];
 if(!amounts.every(x=>Number.isSafeInteger(x)&&x>=0)||retained_mrr_cents>opening_mrr_cents||!Number.isSafeInteger(retained_mrr_cents+expansion_cents))throw Error('Invalid recurring revenue evidence');
 if((opening===0&&(opening_mrr_cents!==0||retained_mrr_cents!==0||expansion_cents!==0))||(retained===0&&(retained_mrr_cents!==0||expansion_cents!==0)))throw Error('Revenue without eligible accounts');
 const eligible=opening>=10&&unresolved===0;
 return {opening:opening>=10?opening:null,retention_rate:eligible?retained/opening:null,churn_rate:eligible?churned/opening:null,gross_revenue_retention:eligible&&opening_mrr_cents>0?retained_mrr_cents/opening_mrr_cents:null,net_revenue_retention:eligible&&opening_mrr_cents>0?(retained_mrr_cents+expansion_cents)/opening_mrr_cents:null,reportable:eligible,scope:'Verified aggregate opening subscription cohort; excludes new accounts; retained MRR before expansion; no currency mixing'};
}

const day=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)throw Error('Invalid date');return x};
export async function retentionAction(b,{db,respond,client}){
 const start=day(b.period_start),end=day(b.period_end);
 if(end<start||end>=new Date().toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>365*86400000)throw Error('Closed UTC period required');
 const query='af_subscription_evidence?client_id=eq.'+encodeURIComponent(client.id)+'&period_start=eq.'+start+'&period_end=eq.'+end+'&order=revision.desc&limit=1';
 if(b.action==='retention_load'){
 const rows=await db(query);if(!rows.length)return respond({report:null});
 const x=rows[0];return respond({report:subscriptionRetention(x),revision:x.revision,period_start:start,period_end:end,currency:x.currency,source:'Founder-attested billing evidence, not independently authenticated'});
 }
 if(b.action==='retention_value_scenario'){
 if(b.confirm!==true||b.assumptions_confirmed!==true)throw Error('Explicit confirmation of planning assumptions required');
 const next=new Date(start+'T00:00:00Z');if(next.getUTCDate()!==1)throw Error('Select one complete calendar month');next.setUTCMonth(next.getUTCMonth()+1);next.setUTCDate(0);if(next.toISOString().slice(0,10)!==end)throw Error('Select one complete calendar month');
 const x=(await db(query))[0];if(!x||!subscriptionRetention(x).reportable||x.unresolved!==0||x.currency!=='EUR')return respond({error:'No eligible reconciled monthly retention evidence'},409);
 if(b.expected_revision!==x.revision)return respond({error:'Evidence revision changed; reload'},409);
 const {customerValueScenarios}=await import('./customer-value.mjs');
 const report=customerValueScenarios({complete_attested:x.complete_attested,assumptions_confirmed:true,currency:x.currency,opening_accounts:x.opening,retained_accounts:x.retained,monthly_revenue_per_account_cents:b.monthly_revenue_per_account_cents,monthly_variable_cost_per_account_cents:b.monthly_variable_cost_per_account_cents,cac_cents:b.cac_cents,horizon_months:b.horizon_months,annual_discount_rate:b.annual_discount_rate});
 return respond({report,revision:x.revision,period_start:start,period_end:end,source:'Founder-attested monthly cohort; economic inputs are confirmed planning assumptions, not verified accounting results'});
 }
 if(b.action!=='retention_record')return respond({error:'Unknown action'},400);
 if(b.confirm!==true||b.currency!=='EUR'||typeof b.evidence_ref!=='string'||!/^[A-Za-z0-9._:-]{1,160}$/.test(b.evidence_ref))throw Error('Confirmed EUR evidence required');
 const fields=['opening','retained','churned','unresolved','opening_mrr_cents','retained_mrr_cents','expansion_cents'];
 const data=Object.fromEntries(fields.map(k=>[k,b[k]]));data.complete_attested=b.complete_attested;data.source_verified=b.source_verified;
 subscriptionRetention(data);
 if(fields.slice(4).some(k=>data[k]>1000000000000))throw Error('Amount exceeds supported limit');
 const previous=(await db(query))[0];const revision=(previous?.revision||0)+1;
 if(b.expected_revision!==revision-1||revision>1000)return respond({error:'Revision conflict; reload evidence'},409);
 await db('af_subscription_evidence','POST',{client_id:client.id,period_start:start,period_end:end,revision,currency:'EUR',...data,evidence_ref:b.evidence_ref});
 return respond({recorded:true,revision},201);
}
