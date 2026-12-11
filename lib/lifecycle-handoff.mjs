import {clientId} from './director.mjs';
// Explicit tenant allowlist, no default activation. A failed tenant never authorises another.
export async function collectLifecycleHandoffs({db,env}){
 if(env.AF_LIFECYCLE_CRM_ENABLED!=='true')return {state:'disabled'};
 let ids;
 try{ids=[...new Set((env.AF_LIFECYCLE_CLIENT_IDS||'').split(',').map(s=>s.trim()).filter(Boolean).map(clientId))];if(!ids.length||ids.length>10)throw Error('Invalid tenant allowlist')}catch{return {state:'configuration_missing'}}
 let tasks=0,workflows=0,failed=0,unavailable=0;
 for(const id of ids){try{const r=await db('rpc/af_lifecycle_prepare','POST',{p_client:id});if(r?.state==='prepared'){tasks+=Number(r.internal_tasks)||0;if(r.workflow==='paused')workflows++}else unavailable++}catch{failed++}}
 return {state:failed?'partial_failure':'complete',tenants:ids.length,internal_tasks:tasks,paused_workflows:workflows,unavailable,failed,external_actions:0};
}
