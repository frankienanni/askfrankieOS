// Founder-only procedural case receipts. No deletion, release of holds or external transmission.
import {scope} from './tenant.mjs';
export const REQUEST_TYPES=Object.freeze(['access','rectification','erasure','restriction','portability','objection','withdrawal','restore_reconciliation','website_source_review']);
export const STEPS=Object.freeze(['identity_authority','scope_legal_basis','source_and_derived_records','recipients_and_processors','backup_reconciliation','response_and_evidence']);
const EVENT_TYPES=['privacy_case_opened','privacy_case_receipt'];
const opaque=v=>{if(typeof v!=='string'||!(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i).test(v))throw Error('Use an opaque UUIDv4 reference');return v.toLowerCase();};
function day(s){if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||!Number.isFinite(Date.parse(s))||new Date(s).toISOString().slice(0,10)!==s||s<'2000-01-01'||s>new Date().toISOString().slice(0,10))throw Error('Invalid received date');return s;}
export function responseTarget(received){const d=new Date(day(received)),date=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(date,last));return d.toISOString().slice(0,10);}
const allowKeys=(b,keys)=>{if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).some(k=>!keys.includes(k)))throw Error('Unexpected privacy fields; do not enter personal data');};
const rowOk=(r,c,k)=>r&&r.client_id===c&&r.kind===k&&r.evidence&&typeof r.evidence==='object';
export async function privacyAction(b,{db,respond,client}){
 const cid=client.id,tenant=scope(cid),select='&select=id,client_id,kind,evidence,created_at';
 if(b.action==='privacy_cases'){
  allowKeys(b,['action','client_id','offset']);const offset=b.offset??0;if(!Number.isInteger(offset)||offset<0||offset>100000)throw Error('Invalid offset');
  const rows=await db('af_governance_events?'+tenant+'&kind=in.('+EVENT_TYPES.join(',')+')'+select+'&order=created_at.desc,id.desc&limit=100&offset='+offset);
  if(!Array.isArray(rows)||rows.some(r=>!EVENT_TYPES.includes(r.kind)||!rowOk(r,cid,r.kind)))throw Error('Privacy register scope mismatch');
  return respond({rows,next_offset:rows.length===100?offset+100:null,attestations_only:true,automated_erasure:false});
 }
 if(b.confirm!==true)return respond({error:'Explicit founder confirmation required'},409);
 if(b.action==='privacy_open'){
  allowKeys(b,['action','client_id','confirm','case_id','request_type','received_on','evidence_ref']);
  const id=opaque(b.case_id),ref=opaque(b.evidence_ref);if(!REQUEST_TYPES.includes(b.request_type))throw Error('Invalid request type');
  const received=day(b.received_on),evidence={schema:'af-privacy-case-v1',case_id:id,request_type:b.request_type,received_on:received,initial_response_target:['restore_reconciliation','website_source_review'].includes(b.request_type)?null:responseTarget(received),evidence_ref:ref,verification:'founder_attestation_only'};
  const rows=await db('af_governance_events?'+tenant+'&id=eq.'+id+select+'&limit=2');
  if(!Array.isArray(rows)||rows.length>1)throw Error('Case identity ambiguous');
  if(rows.length){const prior=rows[0];if(!rowOk(prior,cid,'privacy_case_opened')||Object.keys(evidence).some(k=>prior.evidence[k]!==evidence[k]))return respond({error:'Case reference conflict'},409);return respond({case_id:id,already_recorded:true});}
  const out=await db('af_governance_events','POST',{id,client_id:cid,kind:'privacy_case_opened',evidence});
  if(!Array.isArray(out)||out.length!==1||!rowOk(out[0],cid,'privacy_case_opened')||out[0].id!==id||out[0].evidence.case_id!==id)throw Error('Case receipt unavailable; reconcile before retry');
  return respond({case_id:id,recorded:true,initial_response_target:evidence.initial_response_target},201);
 }
 if(b.action==='privacy_receipt'){
  allowKeys(b,['action','client_id','confirm','case_id','receipt_id','step','outcome','evidence_ref']);
  const id=opaque(b.case_id),receipt=opaque(b.receipt_id),ref=opaque(b.evidence_ref);if(id===receipt||!STEPS.includes(b.step)||!['completed_attested','not_applicable_attested','pending'].includes(b.outcome))throw Error('Invalid procedural receipt');
  const prior=await db('af_governance_events?'+tenant+'&id=eq.'+id+'&kind=eq.privacy_case_opened'+select+'&limit=2');
  if(!Array.isArray(prior)||prior.length!==1||!rowOk(prior[0],cid,'privacy_case_opened')||prior[0].id!==id||prior[0].evidence.case_id!==id)return respond({error:'Case unavailable'},404);
  const evidence={schema:'af-privacy-receipt-v1',case_id:id,step:b.step,outcome:b.outcome,evidence_ref:ref,verification:'founder_attestation_only'};
  const existing=await db('af_governance_events?'+tenant+'&id=eq.'+receipt+select+'&limit=2');
  if(!Array.isArray(existing)||existing.length>1)throw Error('Receipt identity ambiguous');
  if(existing.length){if(!rowOk(existing[0],cid,'privacy_case_receipt')||Object.keys(evidence).some(k=>existing[0].evidence[k]!==evidence[k]))return respond({error:'Receipt reference conflict'},409);return respond({receipt_id:receipt,already_recorded:true});}
  const out=await db('af_governance_events','POST',{id:receipt,client_id:cid,kind:'privacy_case_receipt',evidence});
  if(!Array.isArray(out)||out.length!==1||!rowOk(out[0],cid,'privacy_case_receipt')||out[0].id!==receipt||out[0].evidence.case_id!==id)throw Error('Receipt unavailable; reconcile before retry');
  return respond({receipt_id:receipt,recorded:true,hold_released:false,erasure_performed:false},201);
 }
 return respond({error:'Unknown privacy action'},400);
}
