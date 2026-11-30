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
