import {assertAssetStorage} from '../lib/asset-storage-guard.mjs';
// Run from a controlled backup host, never from a browser or unapproved production session.
import {execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {packFiles,verifyBundle} from '../lib/backup-bundle.mjs';
const E=process.env,output=process.argv[2],hash=b=>createHash('sha256').update(b).digest('hex');
const max=100*1024*1024;
async function main(){
 if(E.AF_BACKUP_EXPORT_ENABLED!=='true'||E.AF_BACKUP_QUIESCED!=='true'||!E.PGHOST||!E.PGDATABASE||!E.PGUSER||!E.SUPABASE_URL||!E.SUPABASE_SERVICE_ROLE_KEY||!E.AF_BACKUP_PASSPHRASE||!output)throw Error('Explicit backup configuration and maintenance window required');
 const u=new URL(E.SUPABASE_URL);if(u.protocol!=='https:'||!u.hostname.endsWith('.supabase.co')||u.username||u.password||u.pathname!=='/'||u.search||u.hash)throw Error('Invalid configured Supabase origin');
 const tmp=await mkdtemp(join(tmpdir(),'af-export-'));
 const sql="select coalesce(jsonb_agg(to_jsonb(a) order by a.id),'[]'::jsonb) from (select id,client_id,object_path,byte_length,sha256,filename from public.af_client_assets where state='stored') a";
 const readManifest=()=>JSON.parse(execFileSync('psql',['-X','-v','ON_ERROR_STOP=1','-Atc',sql],{encoding:'utf8',maxBuffer:10*1024*1024,stdio:['ignore','pipe','pipe']}));
 try{
 const before=readManifest();const dump=join(tmp,'database.dump');
 execFileSync('pg_dump',['--format=custom','--file',dump],{stdio:['ignore','ignore','pipe']});
 if((await stat(dump)).size>max)throw Error('Database exceeds bounded backup size');
 const files=[{path:'database.dump',bytes:await readFile(dump)}];let total=files[0].bytes.length;
 for(const a of before){if(a.object_path!==a.client_id+'/'+a.id||!/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/i.test(a.object_path)||!Number.isSafeInteger(Number(a.byte_length))||Number(a.byte_length)<1||Number(a.byte_length)>max-total)throw Error('Asset manifest invalid or backup exceeds size');
 await assertAssetStorage(async(path,method,body)=>{const check=await fetch(u.origin+'/rest/v1/'+path,{method,headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(6000)});if(!check.ok)throw Error('Storage guard unavailable');return check.json()},E);
 const r=await fetch(u.origin+'/storage/v1/object/af-client-assets/'+a.object_path,{headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error('Asset readback failed');const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length!==Number(a.byte_length)||hash(bytes)!==a.sha256)throw Error('Asset integrity failure');total+=bytes.length;files.push({path:'storage/'+a.object_path,bytes})}
 if(JSON.stringify(readManifest())!==JSON.stringify(before))throw Error('Asset manifest changed during backup; repeat in controlled maintenance window');
 files.push({path:'inventory.json',bytes:Buffer.from(JSON.stringify({version:1,scope:'accessible PostgreSQL database and registered stored af-client-assets only',created_at:new Date().toISOString(),assets:before,limitations:['External accounts, Drive-native files, other storage buckets, secrets, Git and provider-managed recovery are separate.','Maintenance quiescence is operator-attested; this script does not stop writers.']}))});
 const archive=packFiles(files,E.AF_BACKUP_PASSPHRASE);await writeFile(resolve(output),JSON.stringify(archive),{flag:'wx',mode:0o600});const restored=verifyBundle(JSON.parse(await readFile(resolve(output),'utf8')),E.AF_BACKUP_PASSPHRASE);if(restored.length!==files.length)throw Error('Local archive incomplete');
 console.log('Verified encrypted export:',restored.length,'files. Restore to staging and test before claiming recovery.');
 }finally{await rm(tmp,{recursive:true,force:true})}
}
main().catch(()=>{console.error('Export failed; verify configuration, size and integrity without exposing secrets. No recovery guarantee.');process.exitCode=1});
