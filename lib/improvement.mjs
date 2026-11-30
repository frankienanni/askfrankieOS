import {scope} from './tenant.mjs';
import {clientId} from './director.mjs';
const str=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
export async function improvementAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='improvement_load'){const [evaluations,routes,incidents]=await Promise.all([db('af_model_evaluations?'+tenant+'&order=created_at.desc&limit=200'),db('af_model_route_receipts?'+tenant+'&order=created_at.desc&limit=200'),db('af_continuity_events?'+tenant+'&order=created_at.desc&limit=200')]);return respond({evaluations,routes,incidents,performance:await db('rpc/af_agent_performance','POST',{p_client:client.id})})}
 if(b.confirm!==true)return respond({error:'Confirmation required'},409);
 if(b.action==='improvement_evaluate'){const model=str(b.model,100),role=str(b.role,40),sample=Number(b.sample_count),passed=Number(b.passed),cost=Number(b.max_call_eur),until=new Date(b.valid_until);if(!/^[A-Za-z0-9._:-]+$/.test(model)||!['marketing','creative','social','sales','analytics','audience','quality','finance','developer','operations','advertising'].includes(role)||!Number.isInteger(sample)||sample<1||sample>100000||!Number.isInteger(passed)||passed<0||passed>sample||!Number.isFinite(cost)||cost<=0||cost>100||!Number.isFinite(until.getTime())||until<=new Date()||typeof b.approved!=='boolean')throw Error('Invalid evaluation');return respond((await db('af_model_evaluations','POST',{client_id:client.id,model,role,sample_count:sample,passed,max_call_eur:cost,valid_until:until.toISOString(),evidence_ref:str(b.evidence_ref,500),approved:b.approved}))[0],201)}
 if(b.action==='improvement_revoke'){const rows=await db('af_model_evaluations?'+tenant+'&id=eq.'+clientId(b.id),'PATCH',{approved:false});return respond({revoked:rows.length===1})}
 return respond({error:'Unknown action'},400)
}
