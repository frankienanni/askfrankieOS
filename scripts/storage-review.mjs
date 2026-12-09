// Offline identity check. The approved restrictive plan is always validated first.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {inspectRelease} from './release-review.mjs';
import {migrationName,pendingMigrations} from './migration-history.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
export function inspectExperimentalRelease(history){
 inspectRelease();
 const base=JSON.parse(read('release/af-dec004/execution-plan.json'));
 const plan=JSON.parse(read('release/storage-review/experimental-execution-plan.json'));
 const candidate=plan.migrations[5];
 assert.equal(candidate.path,'release/storage-review/06-default-deny-review.sql');
 assert.equal(candidate.sha256,hash(read(candidate.path)));
 assert.deepEqual(plan,{...base,schema:'af-dec004-default-deny-experiment-v1',storage_mode:'default-deny',migrations:base.migrations.map((m,i)=>i===5?{...m,path:candidate.path,sha256:candidate.sha256,kind:'default-deny-experimental-derivative'}:m)});
 assert.notEqual(candidate.sha256,base.migrations[5].sha256);
 assert.ok(read(candidate.path).includes(read('release/storage-review/asset-storage-guard.sql')));
 const records=history??[{name:'stage_shared_website_leads'}];
 assert.ok(Array.isArray(records));
 const allowed=new Set(['stage_shared_website_leads',...plan.migrations.map(migrationName)]);
 const names=records.map(r=>r.name);assert.equal(new Set(names).size,names.length);
 for(const name of names)assert.ok(allowed.has(name),'Unrecognized migration identity: '+name);
 return {productionAuthorized:false,mode:'default-deny-experiment',pending:pendingMigrations(plan,records).map(({number,name,path,sha256})=>({number,name,path,sha256})),sourceMigrations:42,executionEntries:44};
}
