import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {serverKeyHeaders} from '../lib/supabase-server-key.mjs';
import {sessionAllowed} from '../lib/session-controls.mjs';
import {founder} from '../lib/founder-auth.mjs';
const modern='sb_secret_synthetic_test_only_123456',legacy='legacy_synthetic_only',pub='sb_publishable_synthetic_test_only',id='00000000-0000-4000-8000-000000000000',sid='11111111-1111-4111-8111-111111111111';
test('modern API key only; legacy compatible; no public key or unsafe header values',()=>{
 assert.deepEqual(serverKeyHeaders(modern),{apikey:modern});
 assert.deepEqual(serverKeyHeaders(legacy),{apikey:legacy,Authorization:'Bearer '+legacy});
 for(const v of [undefined,null,0,'',' ','sb_secret_','sb_unknown_value',pub,'bad\r\nheader'])assert.throws(()=>serverKeyHeaders(v),/Server database credential unavailable/);
});
test('founder Auth uses user JWT and publishable key; session RPC uses only server secret',async()=>{
 const token='Bearer x.'+Buffer.from(JSON.stringify({sub:id,session_id:sid,role:'authenticated',aal:'aal2',exp:Math.floor(Date.now()/1000)+600})).toString('base64url')+'.x';
 const env={SUPABASE_URL:'https://example.invalid',SUPABASE_ANON_KEY:pub,SUPABASE_SERVICE_ROLE_KEY:modern,OWNER_USER_ID:id,OWNER_EMAIL:'owner@example.invalid',AF_STRICT_SESSION_CHECK:'true',AF_PRIVILEGED_MFA_REQUIRED:'true'};
 let calls=0;const fetcher=async(url,opt)=>{calls++;if(url.endsWith('/auth/v1/user')){assert.deepEqual(opt.headers,{apikey:pub,Authorization:token});return Response.json({id,email:env.OWNER_EMAIL,email_confirmed_at:'2026-01-01',is_anonymous:false})}assert.ok(url.endsWith('/rpc/af_session_present'));assert.equal(opt.headers.apikey,modern);assert.equal(opt.headers.Authorization,undefined);assert.deepEqual(JSON.parse(opt.body),{p_user:id,p_session:sid});return Response.json(true)};
 assert.equal(await founder(new Request('https://example.invalid',{headers:{authorization:token}}),env,fetcher),true);assert.equal(calls,2);
 assert.equal(await sessionAllowed(token,{id},env,async()=>Response.json(false),{privileged:true}),false);
});
test('production server modules do not construct raw service-role apikey/Bearer headers outside shared adapter',async()=>{
 for(const dir of ['lib','netlify/functions','engine','scripts']){
  for(const entry of await readdir(new URL('../'+dir+'/',import.meta.url),{withFileTypes:true})){
   if(!entry.isFile()||!entry.name.endsWith('.mjs')||entry.name==='supabase-server-key.mjs'||entry.name.startsWith('validate-')||entry.name.includes('-smoke')||entry.name.includes('-e2e'))continue;
   const source=await readFile(new URL('../'+dir+'/'+entry.name,import.meta.url),'utf8');
   assert.doesNotMatch(source,/apikey\s*:\s*\w+\.SUPABASE_SERVICE_ROLE_KEY|Authorization\s*:\s*(?:'Bearer '\s*\+\s*\w+\.SUPABASE_SERVICE_ROLE_KEY|`Bearer \$\{\w+\.SUPABASE_SERVICE_ROLE_KEY\})/,dir+'/'+entry.name);
  }
 }
});
