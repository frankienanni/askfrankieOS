import test from 'node:test';
import assert from 'node:assert/strict';
import os from '../netlify/functions/os.mjs';
import social,{instagramReady} from '../netlify/functions/social.mjs';
import assets,{assetInput} from '../netlify/functions/assets.mjs';
import {profileSnapshot,jobInput} from '../lib/tenant.mjs';
const a='00000000-0000-4000-8000-000000000000',b='11111111-1111-4111-8111-111111111111',record='22222222-2222-4222-8222-222222222222';
const p={identity:'A',audience:'Audience',voice:'Voice',objectives:'Goal',constraints:'Limits'};
test('scoped HTTP endpoints: same-name tenants, foreign ID, owner check, creation and asset list',async()=>{
 const original=globalThis.fetch, saved={...process.env};Object.assign(process.env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'server',OWNER_EMAIL:'owner@example.test',OWNER_USER_ID:a,AF_ASSET_ACCESS_ENABLED:'true',AF_STORAGE_POLICY_MODE:'restrictive'});
 const calls=[];const rows=[{id:a,name:'Same name',status:'active'},{id:b,name:'Same name',status:'active'}];
 globalThis.fetch=async (input,opts={})=>{const u=new URL(input),path=u.pathname,method=opts.method||'GET',body=opts.body?JSON.parse(opts.body):null;calls.push({path,method,query:u.searchParams,body});
 if(path==='/auth/v1/user')return Response.json({id:a,email:'owner@example.test',email_confirmed_at:'2026-01-01T00:00:00Z',is_anonymous:false});
 const table=path.split('/').at(-1);if(table==='af_asset_storage_mode')return Response.json('restrictive');if(table==='af_clients')return Response.json(rows.filter(x=>u.searchParams.get('id')==='eq.'+x.id));
 if(table==='af_director_profiles')return Response.json([{client_id:a,version:1,profile:p}]);
 if(method==='POST')return Response.json([body]);
 if(table==='af_os_jobs'&&u.searchParams.has('id'))return Response.json(u.searchParams.get('client_id')==='eq.'+b?[{id:record,client_id:b,status:'review'}]:[]);
 if(table==='af_social_leads'&&method==='PATCH')return Response.json([]);
 if(method==='PATCH')return Response.json([]);
 return Response.json([{client_id:a,client:'Same name'}].filter(x=>u.searchParams.get('client_id')==='eq.'+x.client_id))};
 const req=(name,body,client=a,authorized=true)=>new Request('https://os.invalid/.netlify/functions/'+name+'?client_id='+client,{method:body?'POST':'GET',headers:authorized?{Authorization:'Bearer owner'}:{},body:body?JSON.stringify({...body,client_id:client}):undefined});
 try{
 assert.equal((await os(req('os',null,a,false))).status,401);
 let result=await os(req('os'));assert.equal(result.status,200);assert.equal((await result.json()).jobs[0].client_id,a);
 result=await os(req('os',null,b));assert.equal((await result.json()).jobs.length,0);
 result=await os(req('os',{action:'approve',id:record}));assert.equal(result.status,404);
 result=await os(req('os',{action:'ledger',client:'Impostor',day:'2026-11-29',revenue:10,cost:0,hours:1}));assert.equal(result.status,201);assert.equal((await result.json()).client_id,a);
 result=await os(req('os',{action:'job',role:'marketing',brief:'Test',client:'Impostor'}));assert.equal(result.status,201);assert.equal((await result.json()).profile_version,1);
 result=await social(req('social',{action:'lead_status',id:record,status:'qualified',revenue_eur:0}));assert.equal(result.status,404);
 assert.equal(calls.find(x=>x.path.endsWith('/af_social_leads')&&x.method==='PATCH').query.get('client_id'),'eq.'+a);
 result=await assets(req('assets'));assert.equal(result.status,200);assert.equal(calls.find(x=>x.path.endsWith('/af_client_assets')).query.get('client_id'),'eq.'+a);
 assert.equal(instagramReady(),false);
 for(const call of calls.filter(x=>['af_os_jobs','af_os_ledger','af_os_metrics','af_social_leads','af_client_assets'].includes(x.path.split('/').at(-1)))){if(call.method==='POST')assert.ok(call.body.client_id);else assert.ok(call.query.get('client_id'))}
 }finally{globalThis.fetch=original;for(const key of Object.keys(process.env))if(!(key in saved))delete process.env[key];Object.assign(process.env,saved)}
});
test('profile mismatch blocks AI context and asset path cannot be supplied by caller',async()=>{await assert.rejects(profileSnapshot(async()=>[{client_id:b,version:1,profile:p}],a,1));const asset=assetInput(a,{filename:'creative.txt',base64:'aGVsbG8=',object_path:b+'/fake'});assert.equal(asset.row.object_path,a+'/'+asset.row.id);assert.equal(asset.row.byte_length,5);assert.equal(asset.row.sha256,'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');assert.throws(()=>assetInput(a,{filename:'../unsafe',base64:'aGVsbG8='}));assert.equal(JSON.parse(jobInput({client_id:a,profile_version:1,brief:'Test'},p)).client_id,a)});
