import {cleanObservation,cleanPersona,uid,HANDOFF_ROLES} from '../public/audience-intelligence.js';
import {scope,currentProfile,attachClient} from './tenant.mjs';
export async function audienceAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='audience_load'){const [observations,personas,handoffs,links]=await Promise.all([db('af_audience_observations?'+tenant+'&order=created_at.desc&limit=100'),db('af_audience_personas?'+tenant+'&order=created_at.desc&limit=100'),db('af_audience_handoffs?'+tenant+'&order=created_at.desc&limit=100'),db('af_persona_evidence?'+tenant+'&limit=1200')]);return respond({observations,personas,handoffs,links,limit:100})}
 if(b.confirm!==true)return respond({error:'Explicit founder confirmation required'},409);
 if(b.action==='audience_observation')return respond((await db('af_audience_observations','POST',{...cleanObservation(b),client_id:client.id}))[0],201);
 if(b.action==='audience_persona'){const p=cleanPersona(b);const id=await db('rpc/af_persona_create','POST',{p_client:client.id,p_definition:p,p_evidence:p.evidence_ids});return respond({persona_id:id},201)}
 if(b.action==='audience_decide'){if(!['approve','revoke'].includes(b.decision))throw Error('Invalid decision');const ok=await db('rpc/af_persona_decide','POST',{p_client:client.id,p_persona:uid(b.persona_id),p_action:b.decision});return ok===true?respond({updated:true}):respond({error:'Persona unavailable, outdated or invalid'},409)}
 if(b.action==='audience_handoff'){if(!HANDOFF_ROLES.includes(b.role)||typeof b.objective!=='string'||!b.objective.trim()||b.objective.length>1000)throw Error('Invalid handoff');const id=await db('rpc/af_persona_handoff','POST',{p_client:client.id,p_persona:uid(b.persona_id),p_role:b.role,p_objective:b.objective.trim()});return respond({job_id:id},201)}
 if(b.action==='audience_research'){
  if(!Array.isArray(b.evidence_ids)||!b.evidence_ids.length||b.evidence_ids.length>12||typeof b.objective!=='string'||!b.objective.trim()||b.objective.length>1000)throw Error('Invalid research brief');
  const ids=[...new Set(b.evidence_ids.map(uid))];const rows=await db('af_audience_observations?'+tenant+'&id=in.('+ids.join(',')+')');
  if(rows.length!==ids.length||rows.some(x=>x.client_id!==client.id||!ids.includes(x.id)))return respond({error:'Evidence unavailable'},404);
  const profile=await currentProfile(db,client.id);
  const brief=JSON.stringify({schema:'af-audience-research-v1',objective:b.objective.trim(),aggregate_evidence:rows.map(({client_id,...row})=>row)});
  return respond((await db('af_os_jobs','POST',attachClient({role:'audience',brief,status:'pending',profile_version:profile.version},client)))[0],201)
 }
 return respond({error:'Unknown audience action'},400)
}
export async function validPersonaJob(db,clientId,jobId){
 const rows=await db('af_audience_handoffs?'+scope(clientId)+'&job_id=eq.'+uid(jobId)+'&limit=1');
 if(!rows.length)return true;
 return rows.length===1&&rows[0].client_id===clientId&&await db('rpc/af_persona_current','POST',{p_client:clientId,p_persona:uid(rows[0].persona_id)})===true;
}
