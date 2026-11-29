import {scope} from './tenant.mjs';
import {clientId} from './director.mjs';
const txt=(v,n)=>{if(typeof v!=='string'||!v.trim()||v.length>n)throw Error('Invalid text');return v.trim()};
const stamp=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v)))throw Error('Timestamp with timezone required');return new Date(v).toISOString()};
const moduleCode=v=>{if(typeof v!=='string'||!(/^[a-z][a-z_]{0,40}$/).test(v))throw Error('Invalid module');return v};
export async function portalClientAction(b,{db,respond,user}){
 const uid=clientId(user.id);
 if(b.action==='clients'){const memberships=await db('af_portal_members?user_id=eq.'+uid+'&enabled=eq.true&select=client_id,role&limit=100');const rows=[];for(const m of memberships){const p=await db('rpc/af_portal_snapshot','POST',{p_user:uid,p_client:clientId(m.client_id)});if(p)rows.push({client:p.client,role:p.role})}return respond({clients:rows})}
 const cid=clientId(b.client_id);
 if(b.action==='load'){const p=await db('rpc/af_portal_snapshot','POST',{p_user:uid,p_client:cid});return p?respond({...p,notices:await db('rpc/af_portal_visible_notices','POST',{p_user:uid,p_client:cid})}):respond({error:'Workspace unavailable'},404)}
 if(b.action!=='request'||b.confirm!==true)return respond({error:'Invalid action or missing confirmation'},400);
 if(!['service','feedback','renewal','upgrade','support'].includes(b.kind))throw Error('Invalid request');
 const module=b.module?moduleCode(b.module):null,item=b.item_id?clientId(b.item_id):null;
 if((['service','feedback'].includes(b.kind)&&!module)||(b.kind==='feedback'&&!item)||(b.kind!=='feedback'&&item))throw Error('Invalid module request');
 const id=await db('rpc/af_portal_submit','POST',{p_user:uid,p_client:cid,p_key:clientId(b.request_key),p_kind:b.kind,p_module:module,p_item:item,p_body:txt(b.body,3000)});
 return respond({request_id:id,status:'submitted'},201);
}
export async function portalAdminAction(b,{db,respond,client}){
 const tenant=scope(client.id);
 if(b.action==='portal_admin_overview')return respond({clients:await db('rpc/af_portal_overview','POST',{}),limit:1000});
 if(b.action==='portal_admin_load'){const [catalog,members,contracts,items,requests]=await Promise.all([db('af_portal_catalog?order=code'),db('af_portal_members?'+tenant+'&limit=100'),db('af_portal_contracts?'+tenant+'&order=starts_at.desc&limit=100'),db('af_portal_items?'+tenant+'&order=created_at.desc&limit=100'),db('af_portal_requests?'+tenant+'&order=created_at.desc&limit=100')]);return respond({catalog,members,contracts,items,requests,server_time:new Date().toISOString()})}
 if(b.confirm!==true)return respond({error:'Explicit founder confirmation required'},409);
 if(b.action==='portal_admin_member'){if(!['viewer','client_admin'].includes(b.role)||typeof b.enabled!=='boolean')throw Error('Invalid membership');const id=clientId(b.user_id);const old=await db('af_portal_members?'+tenant+'&user_id=eq.'+id);const data={role:b.role,enabled:b.enabled};const rows=old.length?await db('af_portal_members?'+tenant+'&user_id=eq.'+id,'PATCH',data):await db('af_portal_members','POST',{...data,client_id:client.id,user_id:id});return respond(rows[0],201)}
 if(b.action==='portal_admin_contract'){if(!['START','GROW','RUN','COMMERCIAL','ENTERPRISE','CUSTOM','INTERNAL'].includes(b.plan)||!['confirmed_paid','approved_trial','internal'].includes(b.payment_basis)||!Array.isArray(b.modules))throw Error('Invalid contract');const modules=[...new Set(b.modules.map(moduleCode))];const id=await db('rpc/af_portal_contract_create','POST',{p_client:client.id,p_plan:b.plan,p_start:stamp(b.starts_at),p_end:stamp(b.ends_at),p_renew:stamp(b.renew_by),p_paid:stamp(b.paid_until),p_basis:b.payment_basis,p_ref:txt(b.contract_ref,500),p_modules:modules});return respond({contract_id:id},201)}
 if(b.action==='portal_admin_amend'){if(!['START','GROW','RUN','COMMERCIAL','ENTERPRISE','CUSTOM','INTERNAL'].includes(b.plan)||!['confirmed_paid','approved_trial','internal'].includes(b.payment_basis)||!Array.isArray(b.modules))throw Error('Invalid amendment');const id=await db('rpc/af_portal_amend_now','POST',{p_client:client.id,p_old:clientId(b.contract_id),p_plan:b.plan,p_end:stamp(b.ends_at),p_renew:stamp(b.renew_by),p_paid:stamp(b.paid_until),p_basis:b.payment_basis,p_ref:txt(b.contract_ref,500),p_modules:[...new Set(b.modules.map(moduleCode))],p_reason:txt(b.reason,1500)});return respond({contract_id:id},201)}
 if(b.action==='portal_admin_contract_update'){if(!['active','suspended','cancelled'].includes(b.state))throw Error('Invalid state');const ok=await db('rpc/af_portal_contract_update','POST',{p_client:client.id,p_contract:clientId(b.contract_id),p_paid:stamp(b.paid_until),p_state:b.state});return ok?respond({updated:true}):respond({error:'Contract unavailable'},409)}
 if(b.action==='portal_admin_item'){if(!['report','deliverable','update','review'].includes(b.kind))throw Error('Invalid item');const rows=await db('af_portal_items','POST',{client_id:client.id,module:moduleCode(b.module),kind:b.kind,title:txt(b.title,160),body:txt(b.body,10000),release_ref:txt(b.release_ref,500)});return respond(rows[0],201)}
 if(b.action==='portal_admin_hide'){const rows=await db('af_portal_items?'+tenant+'&id=eq.'+clientId(b.item_id),'PATCH',{visible:false});return rows.length?respond({updated:true}):respond({error:'Item unavailable'},404)}
 if(b.action==='portal_admin_reply'){if(!['reviewing','answered','closed'].includes(b.state))throw Error('Invalid request state');const rows=await db('af_portal_requests?'+tenant+'&id=eq.'+clientId(b.request_id),'PATCH',{state:b.state,reply:txt(b.reply,5000)});return rows.length?respond({updated:true}):respond({error:'Request unavailable'},404)}
 return respond({error:'Unknown portal action'},400);
}
