import test from 'node:test';
import assert from 'node:assert/strict';
import {portalAdminAction,portalClientAction} from '../lib/portal.mjs';
import endpoint from '../netlify/functions/client-portal.mjs';
const a='00000000-0000-4000-8000-000000000000',u='22222222-2222-4222-8222-222222222222',foreign='33333333-3333-4333-8333-333333333333';
const respond=(body,status=200)=>({body,status});
test('client identity is server derived and no founder or billing action is available',async()=>{
 const calls=[];const ctx={user:{id:u},respond,db:async(...args)=>{calls.push(args);return 'request-id'}};
 const b={action:'request',client_id:a,user_id:foreign,kind:'upgrade',module:'advertising',body:'Discuss upgrade',request_key:foreign,confirm:true};
 assert.equal((await portalClientAction(b,ctx)).status,201);assert.equal(calls[0][2].p_user,u);
 assert.equal((await portalClientAction({...b,action:'portal_admin_contract'},ctx)).status,400);
 assert.equal(calls.length,1);
});
test('founder actions are client scoped and explicit',async()=>{
 const calls=[];const ctx={client:{id:a},respond,db:async(...args)=>{calls.push(args);return []}};
 assert.equal((await portalAdminAction({action:'portal_admin_hide',item_id:foreign},ctx)).status,409);
 assert.equal((await portalAdminAction({action:'portal_admin_hide',item_id:foreign,confirm:true,client_id:foreign},ctx)).status,404);
 assert.ok(calls[0][0].includes('client_id=eq.'+a));
});
test('portal endpoint disabled by default; verified identity required',async()=>{
 const before=process.env.AF_CLIENT_PORTAL_ENABLED;delete process.env.AF_CLIENT_PORTAL_ENABLED;
 try{const r=await endpoint(new Request('https://os.invalid/.netlify/functions/client-portal',{method:'POST',body:'{}'}));assert.equal(r.status,503)}finally{if(before!==undefined)process.env.AF_CLIENT_PORTAL_ENABLED=before}
});
