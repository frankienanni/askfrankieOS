// AF-DEC-004 offline release evidence only. No database or provider calls.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {migrationName,pendingMigrations} from './migration-history.mjs';
const root=new URL('../',import.meta.url);
const read=p=>readFileSync(new URL(p,root));
const hash=b=>createHash('sha256').update(b).digest('hex');
const derived={6:'release/af-dec004/06-tenant-isolation-hosted-candidate.sql',23:'release/af-dec004/23-session-controls-hosted-candidate.sql'};
const acl='docs/recovery/af-dec003-foundation-acl.sql';
const privacy='release/af-dec004/44-website-lifecycle-review.sql';
export function inspectRelease(history){
 const original=JSON.parse(read('database-plan.json')), plan=JSON.parse(read('release/af-dec004/execution-plan.json'));
 assert.equal(plan.schema,'af-dec004-release-review-v1');
 assert.equal(plan.project_ref,'cvkoygnpswtqljgjafgz');assert.equal(original.project_ref,plan.project_ref);
 assert.equal(plan.postgres_major,17);assert.equal(plan.production_authorized,false);
 assert.equal(plan.requires_backup,true);assert.equal(plan.requires_coordinated_release,true);
 assert.equal(plan.original_plan_sha256,hash(read('database-plan.json')));
 assert.equal(original.migrations.length,42);assert.equal(plan.migrations.length,44);
 for(const [i,m] of plan.migrations.entries()){
  const n=i+1,o=original.migrations[i];assert.equal(m.number,n);
  assert.equal(m.name,n===44?'af_os_44_website_lifecycle':n===43?'af_os_43_foundation_acl':o.name);
  assert.equal(m.source_path,n===44?privacy:n===43?acl:o.path);
  assert.equal(m.path,n===44?privacy:n===43?acl:derived[n]??o.path);
  assert.equal(m.kind,n===44?'privacy-lifecycle-review-candidate':n===43?'acl-repair-review-candidate':derived[n]?'hosted-review-derivative':'original');
  assert.equal(m.source_sha256,hash(read(m.source_path)));if(o)assert.equal(m.source_sha256,o.sha256);
  assert.equal(m.sha256,hash(read(m.path)));migrationName(m);
 }
 let pending;
 if(history!==undefined){
  const records=Array.isArray(history)?history:history?.migrations;
  assert.ok(Array.isArray(records)&&records.every(x=>typeof x?.name==='string'),'Expected migration history');
  const names=records.map(x=>x.name);
  assert.equal(new Set(names).size,names.length,'Duplicate journal name; reconcile');
  const known=new Set(['stage_shared_website_leads',...plan.migrations.map(migrationName)]);
  for(const name of names)assert.ok(known.has(name),'Unrecognized journal identity; reconcile: '+name);
  pending=pendingMigrations(plan,records).map(({number,name,path,sha256})=>({number,name,path,sha256}));
 }
 return {scope:'offline review only',productionAuthorized:false,project:plan.project_ref,sourceMigrations:42,executionEntries:44,derived:[6,23],candidateAcl:43,candidateLifecycle:44,manifestVerified:true,...(pending?{pending}:{}),blockingPrerequisites:['Independent review of hosted managed-schema path and exact candidate payloads','Private Storage bucket and restrictive policy provisioned and verified via authorized supported path','Fresh verified backup and coordinated rollback','Website consent/deletion reconciliation and hosted Auth/REST/Storage/bridge checks','Separate founder production approval'],databaseChanged:false};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
 const args=process.argv.slice(2);assert.ok(args.length===0||(args.length===2&&args[0]==='--history'),'Only --history <local JSON> accepted');
 console.log(JSON.stringify(inspectRelease(args.length?JSON.parse(readFileSync(args[1],'utf8')):undefined),null,2));
}
