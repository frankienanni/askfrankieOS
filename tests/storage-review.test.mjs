import test from 'node:test';
import assert from 'node:assert/strict';
import {assertAssetStorage} from '../lib/asset-storage-guard.mjs';
import {inspectExperimentalRelease} from '../scripts/storage-review.mjs';
import {inspectRelease} from '../scripts/release-review.mjs';
import {migrationName} from '../scripts/migration-history.mjs';
import {readFileSync} from 'node:fs';
import assets from '../netlify/functions/assets.mjs';
import portal from '../netlify/functions/client-portal.mjs';
const env={AF_ASSET_ACCESS_ENABLED:'true',AF_STORAGE_POLICY_MODE:'default-deny'};
const a='00000000-0000-4000-8000-000000000000',b='11111111-1111-4111-8111-111111111111',id='22222222-2222-4222-8222-222222222222';
const read=p=>JSON.parse(readFileSync(new URL('../'+p,import.meta.url)));
test('guard disabled by default and requires exact explicit mode',async()=>{
 let calls=0;const db=async()=>{calls++;return 'default-deny'};
 for(const e of [{},{AF_ASSET_ACCESS_ENABLED:'true'},{...env,AF_ASSET_ACCESS_ENABLED:'false'},{...env,AF_STORAGE_POLICY_MODE:'typo'}])await assert.rejects(assertAssetStorage(db,e),/disabled/);
 assert.equal(calls,0);await assertAssetStorage(db,env);assert.equal(calls,1);
 await assert.rejects(assertAssetStorage(db,{...env,AF_STORAGE_POLICY_MODE:'restrictive'}),/Unsafe/);
});
test('guard rejects unavailable, unsafe, malformed and unexpected RPC response',async()=>{
 for(const result of [null,true,{},['default-deny'],'unsafe','restrictive'])await assert.rejects(assertAssetStorage(async()=>result,env));
 await assert.rejects(assertAssetStorage(async()=>{throw Error('offline')},env));
});
test('experimental identity distinct; baseline manifest untouched; no cross-variant history replay',()=>{
 const s=inspectExperimentalRelease(),base=inspectRelease([{name:'stage_shared_website_leads'}]);
 assert.equal(s.pending.length,44);assert.equal(s.productionAuthorized,false);
 assert.deepEqual(s.pending.filter((_,i)=>i!==5),base.pending.filter((_,i)=>i!==5));
 const strict=read('release/af-dec004/execution-plan.json'),alt=read('release/storage-review/experimental-execution-plan.json');
 const history=p=>p.migrations.slice(0,6).map(m=>({name:migrationName(m)}));
 assert.throws(()=>inspectExperimentalRelease(history(strict)),/Unrecognized/);
 assert.throws(()=>inspectRelease(history(alt)),/Unrecognized/);
});
test('unsafe guard prevents founder list, upload and portal download before object access',async()=>{
 const before={...process.env},fetchBefore=globalThis.fetch;Object.assign(process.env,env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'test',OWNER_EMAIL:'owner@example.test',OWNER_USER_ID:a,AF_CLIENT_PORTAL_ENABLED:'true',AF_STRICT_SESSION_CHECK:'false',AF_PRIVILEGED_MFA_REQUIRED:'false'});
 const paths=[];globalThis.fetch=async (url,opts={})=>{const u=new URL(url);paths.push(u.pathname);const path=u.pathname;
 if(path==='/auth/v1/user')return Response.json({id:a,email:'owner@example.test',email_confirmed_at:'2026-01-01',is_anonymous:false});
 if(path.endsWith('/af_portal_admit'))return Response.json(true);
 if(path.endsWith('/af_portal_shared_assets'))return Response.json([{asset_id:id,item_id:id,byte_length:1,sha256:'x',filename:'a.txt'}]);
 if(path.endsWith('/af_asset_storage_mode'))return Response.json('unsafe');
 throw Error('Unexpected request: '+path)};
 const req=(url,body)=>new Request('https://os.invalid/'+url,{method:body?'POST':'GET',headers:{Authorization:'Bearer fixture'},body:body?JSON.stringify(body):undefined});
 try{
 assert.equal((await assets(req('assets?client_id='+a))).status,503);
 assert.equal((await assets(req('assets',{client_id:a,action:'upload',filename:'x',base64:'YQ=='}))).status,503);
 assert.equal((await portal(req('client-portal',{action:'download',client_id:a,asset_id:id,item_id:id}))).status,400);
 assert.ok(!paths.some(p=>p.includes('/storage/v1/')||p.endsWith('/af_client_assets')));
 }finally{globalThis.fetch=fetchBefore;for(const k of Object.keys(process.env))if(!(k in before))delete process.env[k];Object.assign(process.env,before)}
});
test('founder refuses mismatched asset row even when guard passes',async()=>{
 const before={...process.env},fetchBefore=globalThis.fetch;Object.assign(process.env,env,{SUPABASE_URL:'https://mock.invalid',SUPABASE_ANON_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'test',OWNER_EMAIL:'owner@example.test',OWNER_USER_ID:a,AF_STRICT_SESSION_CHECK:'false',AF_PRIVILEGED_MFA_REQUIRED:'false'});
 const paths=[];globalThis.fetch=async url=>{const p=new URL(url).pathname;paths.push(p);if(p.endsWith('/user'))return Response.json({id:a,email:'owner@example.test',email_confirmed_at:'2026-01-01',is_anonymous:false});if(p.endsWith('/af_asset_storage_mode'))return Response.json('default-deny');if(p.endsWith('/af_clients'))return Response.json([{id:a,status:'active'}]);if(p.endsWith('/af_client_assets'))return Response.json([{id,client_id:b,object_path:a+'/'+id}]);throw Error('Unexpected request')};
 try{assert.equal((await assets(new Request('https://os.invalid/assets?client_id='+a+'&asset_id='+id,{headers:{Authorization:'Bearer fixture'}}))).status,404);assert.ok(!paths.some(p=>p.includes('/storage/v1/')))}finally{globalThis.fetch=fetchBefore;for(const k of Object.keys(process.env))if(!(k in before))delete process.env[k];Object.assign(process.env,before)}
});
