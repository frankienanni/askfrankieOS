import {finiteNumber} from '../public/numbers.js';
import {clientId} from './director.mjs';
import {scope,currentProfile,attachClient} from './tenant.mjs';
export const categories=Object.freeze({
 adult_age_band:['18_24','25_34','35_44','45_54','55_64','65_plus','unknown'],
 occupation_group:['business_owner','employee','self_employed','student_adult','retired','other','unknown'],
 purchase_budget:['entry','mid','premium','undecided','unknown'],
 interest:['technology','food','home','travel','arts','sports','education','business','fashion','other','unknown'],
 purchase_goal:['quality','convenience','value','reliability','design','service','other','unknown'],
 purchase_barrier:['price','availability','trust','timing','complexity','other','unknown']
});
const key=(x,n=160)=>{if(typeof x!=='string'||x.length>n||!(/^[A-Za-z0-9._:-]+$/).test(x))throw Error('Use an opaque evidence reference');return x};
const date=x=>{if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(x)||!Number.isFinite(Date.parse(x))||new Date(x).toISOString().slice(0,10)!==x)throw Error('Invalid date');return x};
function period(b){const start=date(b.period_start),end=date(b.period_end);if(end<start||end>=new Date().toISOString().slice(0,10)||Date.parse(end)-Date.parse(start)>365*86400000)throw Error('Closed reporting period required');return {start,end}}
const count=x=>{const n=finiteNumber(x);if(!Number.isInteger(n)||n<20||n>10000000)throw Error('At least twenty aggregate respondents required');return n};
export function aggregateEvidence(b){
 if(b.aggregate_attested!==true||b.no_personal_identifiers!==true||b.adult_only!==true)throw Error('Only pre-aggregated adult research is permitted');
 const {start,end}=period(b),d=b.dimension,c=b.category;
 if(!((Object.hasOwn(categories,d)&&categories[d].includes(c))||(d==='service_market'&&typeof c==='string'&&(/^[A-Z]{2}$/.test(c)||c==='unknown'))))throw Error('Unsupported dimension/category');
 const respondents=count(b.respondents),sample=count(b.sample_size);if(respondents>sample)throw Error('Invalid sample');
 if(!['voluntary_survey','published_statistics','aggregate_customer_research'].includes(b.methodology))throw Error('Invalid methodology');
 return {study_key:key(b.study_key,100),dimension:d,category:c,period_start:start,period_end:end,respondents,sample_size:sample,methodology:b.methodology,evidence_ref:key(b.evidence_ref)};
}
export function declaredNeeds(b){
 if(b.identity_verified!==true||b.adult_verified!==true||b.preference_consent!==true||b.declared_by_customer!==true)throw Error('Verified voluntary adult preference declaration required');
 const fields={interest:b.interest,goal:b.goal,budget:b.budget_band,barrier:b.barrier};
 for(const [k,d] of [['interest','interest'],['goal','purchase_goal'],['budget','purchase_budget'],['barrier','purchase_barrier']])if(!categories[d].includes(fields[k]))throw Error('Unsupported service preference');
 return {p_interest:fields.interest,p_goal:fields.goal,p_budget:fields.budget,p_barrier:fields.barrier,p_notice:key(b.notice_version,100)};
}
export async function researchAction(b,{db,respond,client,E={}}){
 const tenant=scope(client.id);
 if(b.action==='research_load')return respond({research:await db('rpc/af_market_research_report','POST',{p_client:client.id}),needs:await db('rpc/af_cdp_needs_report','POST',{p_client:client.id})});
 if(b.action==='research_customer_needs'){if(b.confirm!==true)throw Error('Confirm authorized individual service review');return respond({needs:await db('rpc/af_cdp_customer_needs','POST',{p_client:client.id,p_customer:clientId(b.customer_id)}),scope:'Voluntary customer declaration only; not an audience list or inferred profile'})}
 if(b.action==='research_value'){const {start,end}=period(b),days=finiteNumber(b.days);if(![30,90,180,365].includes(days))throw Error('Invalid maturity window');return respond({value:await db('rpc/af_cdp_value_cohort','POST',{p_client:client.id,p_start:start,p_end:end,p_days:days}),reactivation:await db('rpc/af_cdp_reactivation_report','POST',{p_client:client.id,p_start:start,p_end:end})})}
 if(b.confirm!==true)throw Error('Explicit founder confirmation required');
 if(b.action==='research_portal_prepare'){const {start,end}=period(b);return respond({prepared:await db('rpc/af_cdp_prepare_portal','POST',{p_client:client.id,p_start:start,p_end:end}),visible:false})}
 if(b.action==='research_record')return respond((await db('af_market_research_aggregates','POST',{client_id:client.id,...aggregateEvidence(b)}))[0],201);
 if(b.action==='research_reactivation_cost'){const {start,end}=period(b),amount=finiteNumber(b.amount_eur);if(b.complete_attested!==true||b.amount_eur===''||b.amount_eur===null||typeof b.amount_eur==='boolean'||!Number.isFinite(amount)||amount<0||amount>1e10||Math.abs(amount*100-Math.round(amount*100))>1e-5)throw Error('Complete dedicated cost evidence required');return respond((await db('af_cdp_reactivation_cost_evidence','POST',{client_id:client.id,period_start:start,period_end:end,amount_eur:amount,evidence_ref:key(b.evidence_ref)}))[0],201)}
 if(b.action==='research_workflow'||b.action==='research_brief'){
 // Only non-demographic service needs, aggregate research and qualified general creative concepts.
 let cfg;try{cfg=JSON.parse(E.AF_CDP_SOURCES_JSON||'{}')[client.id]}catch{}
 if(cfg?.measurement_only!==false||E.AF_CDP_RESEARCH_DRAFT_ENABLED!=='true')return respond({error:'General research draft planning disabled'},409);
 const rows=await db('rpc/af_cdp_needs_report','POST',{p_client:client.id});
 if(!rows.length)return respond({error:'No eligible aggregate service needs'},409);
 const profile=await currentProfile(db,client.id);
 if(b.action==='research_workflow'){const id=await db('rpc/af_cdp_research_workflow','POST',{p_client:client.id,p_version:profile.version});return id?respond({workflow_id:id,state:'paused'},201):respond({error:'No eligible aggregate service needs'},409)}
 const brief=JSON.stringify({schema:'af-market-research-v1',aggregate_service_needs:rows.slice(0,100),objective:'Propose general product, service and creative improvements and a measurable contextual experiment. No individual targeting, no demographic or sensitive inference, no outreach/spend/publication. Label evidence and uncertainty. Require human QA.'});
 return respond((await db('af_os_jobs','POST',attachClient({role:'audience',brief,status:'pending',profile_version:profile.version},client)))[0],201)
 }
 return respond({error:'Unknown action'},400)
}
