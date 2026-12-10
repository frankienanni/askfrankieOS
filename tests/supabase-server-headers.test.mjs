import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {supabaseServerHeaders} from '../lib/supabase-server-headers.mjs';
import {sessionAllowed} from '../lib/session-controls.mjs';
const secret='sb_secret_fixture_only_0123456789abcdef0123456789',legacy='fixture.jwt.value';
test('modern secret uses only apikey; legacy compatibility preserved',()=>{
 assert.deepEqual(supabaseServerHeaders(secret),{apikey:secret});
 assert.deepEqual(supabaseServerHeaders(legacy),{apikey:legacy,Authorization:'Bearer '+legacy});
});
test('publishable, empty and malformed server keys rejected without revealing them',()=>{
 for(const bad of [undefined,'','sb_publishable_fixture','sb_unknown_fixture','sb_secret_',' test','key\nvalue'])assert.throws(()=>supabaseServerHeaders(bad),/Server API key unavailable|Invalid server API key type/);
});
test('strict session RPC uses modern key; verified user JWT remains separate',async()=>{
 const id='22222222-2222-4222-8222-222222222222',sid='33333333-3333-4333-8333-333333333333';
 const payload=Buffer.from(JSON.stringify({sub:id,session_id:sid,role:'authenticated',aal:'aal1',exp:Math.floor(Date.now()/1000)+60})).toString('base64url');
 let called=0;
 const allowed=await sessionAllowed('Bearer fake.'+payload+'.fixture',{id},{SUPABASE_URL:'https://fixture.invalid',SUPABASE_SERVICE_ROLE_KEY:secret,AF_STRICT_SESSION_CHECK:'true'},async(url,opts)=>{
  called++;assert.equal(url,'https://fixture.invalid/rest/v1/rpc/af_session_present');assert.equal(opts.headers.apikey,secret);assert.ok(!('Authorization' in opts.headers));assert.deepEqual(JSON.parse(opts.body),{p_user:id,p_session:sid});return Response.json(true);
 });
 assert.equal(called,1);assert.equal(allowed,true);
});
test('server callers cannot reintroduce direct service-role bearer header',()=>{
 const root=fileURLToPath(new URL('../',import.meta.url));
 function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())walk(p);else if(/\.(mjs|js|cjs)$/.test(e.name)){const c=readFileSync(p,'utf8');assert.doesNotMatch(c,/Authorization[^\n]{0,80}SUPABASE_SERVICE_ROLE_KEY/,p);}}}
 for(const dir of ['lib','netlify/functions','scripts'])walk(join(root,dir));
});
