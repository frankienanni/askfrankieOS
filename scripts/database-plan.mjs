import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pendingMigrations,migrationName} from './migration-history.mjs';
const root=new URL('../',import.meta.url),plan=JSON.parse(await readFile(new URL('database-plan.json',root),'utf8'));
const paths=new Set();
for(const m of plan.migrations){
 if(!/^(?:supabase\/[a-z0-9_.-]+\.sql|supabase[a-z0-9_.-]*\.sql)$/.test(m.path)||paths.has(m.path))throw Error('Invalid or duplicate migration path');
 paths.add(m.path);const data=await readFile(new URL(m.path,root));
 migrationName(m);
 if(createHash('sha256').update(data).digest('hex')!==m.sha256)throw Error('Migration changed: '+m.path+'; review and update its recorded hash');
}
if(plan.project_ref!=='cvkoygnpswtqljgjafgz'||plan.postgres_major!==17||!plan.requires_backup||!plan.requires_coordinated_release)throw Error('Release prerequisites or OS database binding missing');
const historyIndex=process.argv.indexOf('--history');
const pending=historyIndex<0?undefined:pendingMigrations(plan,JSON.parse(await readFile(process.argv[historyIndex+1],'utf8')));
console.log(JSON.stringify({project_ref:plan.project_ref,postgres_major:plan.postgres_major,migrations:paths.size,manifest_verified:true,database_changed:false,...(pending?{pending}: {})}));
