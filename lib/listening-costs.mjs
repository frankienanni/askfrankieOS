import {scope} from './tenant.mjs';
import {clientId} from './director.mjs';
const txt=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
const date=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString().slice(0,10)!==v)throw Error('Invalid date');return v};
export function listeningRecord(b){
 if(!['owned_feedback','consented_survey','public_competitor','public_review_aggregate'].includes(b.source_kind)||typeof b.language!=='string'||!(/^[a-z]{2,3}(-[A-Z]{2})?$/).test(b.language))throw Error('Invalid source or language');
 const start=date(b.period_start),end=date(b.period_end);if(end<start||end>new Date().toISOString().slice(0,10))throw Error('Invalid observation period');
 const counts=Object.fromEntries(['sample_count','positive','neutral','negative','unknown'].map(k=>{if(b[k]===''||b[k]===null||typeof b[k]==='boolean'||!Number.isInteger(Number(b[k]))||Number(b[k])<0||Number(b[k])>1000000)throw Error('Invalid count');return [k,Number(b[k])]}));
 if(counts.sample_count<5||counts.positive+counts.neutral+counts.negative+counts.unknown!==counts.sample_count)throw Error('Counts do not reconcile or sample too small');
 return {source_kind:b.source_kind,language:b.language,period_start:start,period_end:end,topic:txt(b.topic,100),source_ref:txt(b.source_ref,500),method:txt(b.method,500),limitations:txt(b.limitations,1000),...counts};
}
export async function listeningAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='listening_load')return respond({rows:await db('af_listening_observations?'+tenant+'&order=period_end.desc&limit=200'),costs:await db('rpc/af_ai_cost_summary','POST',{p_client:client.id}),cache:await db('rpc/af_cache_usage_summary','POST',{p_client:client.id})});
 if(b.confirm!==true)return respond({error:'Confirmation required'},409);
 if(b.action==='listening_record'&&b.deidentified===true)return respond((await db('af_listening_observations','POST',{client_id:client.id,...listeningRecord(b)}))[0],201);
 if(b.action==='listening_cost'){const n=Number(b.amount_eur);if(b.amount_eur===''||!Number.isFinite(n)||n<0||n>100000||Math.abs(n*10000-Math.round(n*10000))>1e-5)throw Error('Invalid amount');return respond((await db('af_ai_cost_receipts','POST',{client_id:client.id,job_id:clientId(b.job_id),amount_eur:n,billing_ref:txt(b.billing_ref,500)}))[0],201)}
 return respond({error:'Invalid action or de-identification missing'},400)
}
