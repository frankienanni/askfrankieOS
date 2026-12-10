// Offline inspection only. No database or provider calls.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {inspectRelease} from './release-review.mjs';
import {migrationName,pendingMigrations} from './migration-history.mjs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root)),hash=b=>createHash('sha256').update(b).digest('hex');
export function inspectUnified(history){
 const strict=inspectRelease(),old=JSON.parse(read('release/af-dec004/execution-plan.json')),source=JSON.parse(read('release/af-dec006/integrated-source-plan.json')),plan=JSON.parse(read('release/af-dec006/execution-plan.json')),historical=JSON.parse(read('database-plan.json'));
 assert.equal(plan.schema,'af-dec006-unified-review-v1');assert.equal(plan.project_ref,strict.project);assert.equal(source.project_ref,strict.project);assert.equal(plan.postgres_major,17);assert.equal(plan.production_authorized,false);assert.equal(plan.requires_backup,true);assert.equal(plan.requires_coordinated_release,true);
 assert.equal(plan.strict_commit,'6adf1aa6816558450e6faed8f784b6ee01db246f');assert.equal(plan.integrated_commit,'4ef2e81af1f6d03c0906cb82b0deaaa6dcd47750');
 assert.equal(plan.strict_plan_sha256,hash(read('release/af-dec004/execution-plan.json')));assert.equal(plan.integrated_source_plan_sha256,hash(read('release/af-dec006/integrated-source-plan.json')));
 assert.equal(source.migrations.length,45);assert.deepEqual(source.migrations.slice(0,42),historical.migrations);assert.equal(plan.migrations.length,47);assert.deepEqual(plan.migrations.slice(0,44),old.migrations);
 const paths=new Set(),names=new Set();
 for(const [i,m] of plan.migrations.entries()){
  const n=i+1;assert.equal(m.number,n);assert.ok(!paths.has(m.path)&&!names.has(m.name),'Duplicate identity');paths.add(m.path);names.add(m.name);
  assert.equal(hash(read(m.source_path)),m.source_sha256);assert.equal(hash(read(m.path)),m.sha256);migrationName(m);
  if(n>=45){const src=source.migrations[42+n-45];assert.equal(m.source_path,src.path);assert.equal(m.source_name,src.name);assert.equal(m.source_sha256,src.sha256);assert.equal(m.name,src.name.replace(/^af_os_\d+_/,'af_os_'+n+'_'));assert.equal(m.path,n===46?'release/af-dec006/46-lifecycle-handoff-privacy-review.sql':src.path);assert.equal(m.kind,n===46?'privacy-review-derivative':'functional-addition');if(n!==46)assert.equal(m.sha256,m.source_sha256);}
 }
 let pending;if(history!==undefined){const rows=Array.isArray(history)?history:history?.migrations;assert.ok(Array.isArray(rows)&&rows.every(x=>typeof x?.name==='string'));const seen=rows.map(x=>x.name);assert.equal(new Set(seen).size,seen.length,'Duplicate journal name');const known=new Set(['stage_shared_website_leads',...plan.migrations.map(migrationName)]);for(const n of seen)assert.ok(known.has(n),'Unrecognized journal identity; reconcile: '+n);pending=pendingMigrations(plan,rows);}
 return {scope:'offline unified review only',project:plan.project_ref,productionAuthorized:false,databaseChanged:false,executionEntries:47,manifestVerified:true,derived:[6,23,46],...(pending?{pending}:{})};
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){const a=process.argv.slice(2);assert.ok(!a.length||(a.length===2&&a[0]==='--history'));console.log(JSON.stringify(inspectUnified(a.length?JSON.parse(readFileSync(a[1],'utf8')):undefined),null,2));}
