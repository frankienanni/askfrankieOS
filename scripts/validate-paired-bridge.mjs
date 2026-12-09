// Offline paired repository contract test. Explicit local sibling path only;
// synthetic identifiers and injected DB/HTTP transports; no real service access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {readFileSync} from 'node:fs';
import {websiteAction} from '../lib/website.mjs';
import {articleAction} from '../lib/article-bridge.mjs';
import {contentDigest} from '../lib/release-checks.mjs';
import {FOUNDER_ID} from '../lib/tenant.mjs';
const args=process.argv.slice(2);assert.equal(args.length,1,'Specify the local website checkout directory');
const root=resolve(args[0]),local=p=>pathToFileURL(resolve(root,p)).href;
assert.equal(JSON.parse(readFileSync(resolve(root,'database-plan.json'))).project_ref,'clzuuhnlpbqkdvwouuxe');
const {exportLeads}=await import(local('netlify/functions/os-leads.mjs'));
const {stageArticle}=await import(local('netlify/functions/os-article-stage.mjs'));
const {publishArticle}=await import(local('netlify/functions/os-article-publication.mjs'));
const client={id:FOUNDER_ID},other={id:'11111111-1111-4111-8111-111111111111'};
const bridgeSecret='synthetic-bridge-'.padEnd(44,'b'),stageSecret='synthetic-stage-'.padEnd(44,'s'),publishSecret='synthetic-publish-'.padEnd(44,'p');
const E={AF_WEBSITE_IMPORT_ENABLED:'true',AF_WEBSITE_EXPORT_URL:'https://website.example.invalid/.netlify/functions/os-leads',AF_WEBSITE_BRIDGE_SECRET:bridgeSecret,AF_ARTICLE_BRIDGE_ENABLED:'true',AF_ARTICLE_STAGE_URL:'https://website.example.invalid/.netlify/functions/os-article-stage',AF_ARTICLE_BRIDGE_SECRET:stageSecret,AF_ARTICLE_PUBLICATION_ENABLED:'true',AF_ARTICLE_PUBLICATION_SECRET:publishSecret};
const env={AF_WEBSITE_EXPORT_ENABLED:'true',AF_WEBSITE_BRIDGE_SECRET:bridgeSecret,WEBSITE_SUPABASE_SERVICE_ROLE_KEY:'synthetic-server-key',AF_ARTICLE_STAGE_ENABLED:'true',AF_ARTICLE_BRIDGE_SECRET:stageSecret,AF_ARTICLE_PUBLICATION_ENABLED:'true',AF_ARTICLE_PUBLICATION_SECRET:publishSecret};
const respond=(body,status=200)=>({body,status});
// Catch any accidental use of the global transport before it can touch a service.
globalThis.fetch=async()=>{throw Error('Network disabled for paired test')};
test('website export -> OS import: Client 000 only, consent, duplicate handling, dedicated project',async()=>{
 let external=0,reads=0,seen=new Set();
 const row={id:7,created_at:'2026-01-01T00:00:00Z',name:'Synthetic fixture',email:'fixture@example.invalid',problem:'Test',privacy_acknowledged:true,marketing_opt_in:false,source:'askfrankie-website',utm_campaign:'test-1'};
 const db=async(path,method,body)=>{assert.equal(path,'rpc/af_import_website_page');assert.equal(method,'POST');assert.equal(body.p_rows[0].marketing_opt_in,false);assert.equal(body.p_rows[0].source,'askfrankie-website');const inserted=body.p_rows.filter(x=>!seen.has(x.id));inserted.forEach(x=>seen.add(x.id));return inserted.length};
 const fetcher=async(url,opts)=>{external++;assert.equal(new URL(url).hostname,'website.example.invalid');return exportLeads(new Request(url,opts),{env,fetcher:async(dbUrl,dbOpts)=>{reads++;assert.equal(new URL(dbUrl).hostname,'clzuuhnlpbqkdvwouuxe.supabase.co');assert.equal(new URL(dbUrl).searchParams.get('privacy_acknowledged'),'eq.true');assert.equal(new URL(dbUrl).searchParams.get('source'),'eq.askfrankie-website');assert.equal(dbOpts.headers.apikey,'synthetic-server-key');return Response.json([row])}})};
 const ctx={db,respond,client,E,fetcher},body={action:'website_import',confirm:true};
 assert.equal((await websiteAction(body,{...ctx,client:other})).status,404);
 assert.equal((await websiteAction({...body,confirm:false},ctx)).status,409);
 assert.equal((await websiteAction(body,{...ctx,E:{...E,AF_WEBSITE_IMPORT_ENABLED:'false'}})).status,409);assert.equal(external,0);
 const wrong=await websiteAction(body,{...ctx,E:{...E,AF_WEBSITE_BRIDGE_SECRET:'x'.repeat(44)}});assert.equal(wrong.status,502);assert.equal(reads,0);
 const first=await websiteAction(body,ctx);assert.equal(first.body.imported,1);assert.equal(first.body.alreadyImported,0);
 const retry=await websiteAction(body,ctx);assert.equal(retry.body.imported,0);assert.equal(retry.body.alreadyImported,1);
 assert.equal(seen.size,1);assert.equal(reads,2);
});
test('OS article staging -> website readback: authority, digest, unpublished default and explicit publication command',async()=>{
 const id='22222222-2222-4222-8222-222222222222',article={slug:'synthetic-test',locale:'en',title:'Fixture',summary:'Synthetic only',body:'No external action'};
 const output=JSON.stringify(article),revision={id,client_id:client.id,output,digest:contentDigest(output)};
 let stored=null,transfer=null,command=null,allowClaim=false,calls=0;
 const websiteDB=async(url,opts={})=>{const u=new URL(url);assert.equal(u.hostname,'clzuuhnlpbqkdvwouuxe.supabase.co');assert.equal(opts.headers.apikey,'synthetic-server-key');if(u.pathname.endsWith('/rpc/af_article_command')){const b=JSON.parse(opts.body);assert.equal(b.p_id,id);assert.deepEqual(b.p_article,article);stored.published=b.p_command==='publish';return Response.json(true)}assert.ok(u.pathname.endsWith('/public_articles'));if(opts.method==='POST'){stored=JSON.parse(opts.body);return Response.json([stored],{status:201})}return Response.json(stored?[stored]:[])};
 const fetcher=async(url,opts)=>{calls++;assert.equal(new URL(url).hostname,'website.example.invalid');const req=new Request(url,opts);return new URL(url).pathname.endsWith('os-article-stage')?stageArticle(req,{env,fetcher:websiteDB}):publishArticle(req,{env,fetcher:websiteDB})};
 const db=async(path,method='GET',b)=>{if(path.startsWith('af_release_revisions?')){assert.match(path,new RegExp('client_id=eq.'+client.id));return [revision]}
  if(path==='rpc/af_article_transfer_claim'){assert.equal(b.p_revision,id);if(!allowClaim)return false;transfer={state:'running'};return true}
  if(path.startsWith('af_website_article_transfers?')){if(method==='PATCH'){transfer={...transfer,...b};return [transfer]}return transfer?[transfer]:[]}
  if(path==='rpc/af_article_publication_claim'){assert.equal(b.p_revision,id);if(!allowClaim||transfer?.state!=='staged')return false;command={state:'running'};return true}
  if(path.startsWith('af_article_publication_commands?')){if(method==='PATCH'){command={...command,...b};return [command]}return command?[command]:[]}
  throw Error('Unexpected mocked OS route')};
 const ctx={db,respond,client,E,fetcher},body={action:'article_stage',revision_id:id,permission_ref:'synthetic-approval',confirm:true};
 assert.equal((await articleAction(body,{...ctx,client:other})).status,404);assert.equal((await articleAction({...body,confirm:false},ctx)).status,409);assert.equal((await articleAction(body,ctx)).status,409);assert.equal(calls,0);
 allowClaim=true;const staged=await articleAction(body,ctx);assert.equal(staged.status,201);assert.equal(stored.published,false);assert.equal(staged.body.receipt.article_digest,contentDigest(output));assert.equal(transfer.state,'staged');
 const repeat=await articleAction(body,ctx);assert.equal(repeat.body.state,'staged');assert.equal(calls,1);
 const pub={...body,action:'article_publish'};assert.equal((await articleAction(pub,{...ctx,E:{...E,AF_ARTICLE_PUBLICATION_ENABLED:'false'}})).status,409);assert.equal(stored.published,false);
 const published=await articleAction(pub,ctx);assert.equal(published.status,201);assert.equal(stored.published,true);assert.equal(published.body.receipt.readback_verified,true);assert.equal(command.state,'confirmed');assert.equal(calls,2);
});
