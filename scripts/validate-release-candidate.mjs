// AF-DEC-004: isolated native PG17 synthetic candidate, not hosted Supabase.
// Never connects to a DB URL, mounts data or opens network/host ports.
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {inspectRelease} from './release-review.mjs';
import {inspectExperimentalRelease} from './storage-review.mjs';
const root=new URL('../',import.meta.url),read=p=>readFileSync(new URL(p,root),'utf8');
assert.ok(process.argv.length===2||(process.argv.length===3&&process.argv[2]==='--experimental-default-deny'),'Only explicit offline experiment allowed');
const experimental=process.argv[2]==='--experimental-default-deny';
const inspect=experimental?inspectExperimentalRelease:inspectRelease;
const review=inspect([{name:'stage_shared_website_leads'}]);
assert.equal(review.productionAuthorized,false);assert.equal(review.pending.length,44);
assert.ok(!process.env.DOCKER_HOST&&!process.env.DOCKER_CONTEXT,'Use local Docker only');
const name='af-dec004-'+randomUUID().slice(0,12),db='af_release_fixture',restored='af_release_restore';
let started=false;
function docker(args,input){const r=spawnSync('docker',args,{input,encoding:'utf8',timeout:120000,maxBuffer:16*1024*1024});if(r.error||r.status!==0)throw Error('Isolated command failed: '+(r.error?.message||r.stderr||r.stdout));return r.stdout.trim()}
function sql(s,asOperator=false,target=db){assert.ok([db,restored].includes(target));return docker(['exec','-i',name,'psql','-X','-w','-h','/var/run/postgresql','-U','postgres','-d',target,'-v','ON_ERROR_STOP=1','-qAt','-f','-'],(asOperator?'SET ROLE migration_operator;\n':'')+s)}
try{
 const context=docker(['context','show']);
 assert.match(docker(['context','inspect',context,'--format','{{.Endpoints.docker.Host}}']),/^(unix|npipe):\/\//,'Require a local Docker socket');
 const image=docker(['image','inspect','--format','{{.Id}}','postgres:17']);assert.match(image,/^sha256:[a-f0-9]{64}$/);
 docker(['run','--pull=never','--network=none','--rm','--name',name,'-e','POSTGRES_PASSWORD=fixture_only','-e','POSTGRES_DB='+db,'-d',image]);started=true;
 assert.equal(docker(['inspect','--format','{{.HostConfig.NetworkMode}}',name]),'none');
 let ready=false;for(let i=0;i<60;i++){try{docker(['exec',name,'sh','-c','test "$(cat /proc/1/comm)" = postgres && pg_isready -h /var/run/postgresql -U postgres -d '+db]);ready=true;break}catch{await delay(1000)}}assert.ok(ready);
 assert.equal(sql("select current_setting('server_version_num')::int/10000;"),'17');
 sql(read('tests/sql/supabase-fixture.sql'));
 sql(`create role migration_operator nologin;
 grant usage,create on schema public to migration_operator;
 grant create on database af_release_fixture to migration_operator;
 grant usage on schema auth,storage to migration_operator;
 grant usage on schema auth to service_role;
 grant references(id) on auth.users to migration_operator;
 grant select(id,user_id) on auth.sessions to migration_operator with grant option;
 grant select on storage.buckets to migration_operator;
 create schema supabase_migrations;
 create table supabase_migrations.schema_migrations(version text primary key,name text not null);
 insert into supabase_migrations.schema_migrations values('20261130204245','stage_shared_website_leads');
 create table public.leads(id bigint primary key, source text not null);
 insert into public.leads values(1,'synthetic-sentinel');
 alter table public.leads enable row level security;
 revoke all on public.leads from public,anon,authenticated,service_role;
 insert into auth.users values('22222222-2222-4222-8222-222222222222');
 `);
 if(experimental)sql('alter role migration_operator bypassrls; alter table storage.buckets enable row level security; grant select on storage.buckets to service_role;');
 const leadBefore=sql('select id,source from public.leads;');
 sql(read('supabase/001_os.sql'),true);
 sql('grant truncate,references,trigger,maintain on public.af_os_jobs,public.af_os_ledger,public.af_os_daily,public.af_os_metrics to service_role;',true);
 assert.equal(sql("select pg_has_role('migration_operator',pg_get_userbyid(relowner),'USAGE') from pg_class where oid='storage.objects'::regclass;"),'f');
 for(const m of review.pending){
  if(m.number===6){
   assert.throws(()=>sql(read(m.path),true),experimental?/unsafe or nonempty policy configuration/:/private asset bucket prerequisite absent/);
   assert.equal(sql("select to_regclass('public.af_legacy_client_map') is null;"),'t');
   // Fixture substitutes for separately authorized managed Storage API/policy setup.
   sql("insert into storage.buckets values('af-client-assets','af-client-assets',false);");
   assert.throws(()=>sql(read(m.path),true),experimental?/unsafe or nonempty policy configuration/:/restrictive Storage policy prerequisite absent/);
   assert.equal(sql("select to_regclass('public.af_legacy_client_map') is null;"),'t');
   if(experimental)sql("drop policy intentionally_broad_fixture on storage.objects;");
   else sql("create policy af_assets_no_direct_user on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'af-client-assets') with check(bucket_id<>'af-client-assets');");
  }
  sql(read(m.path),true);
  sql("insert into supabase_migrations.schema_migrations values('fixture_"+String(m.number).padStart(2,'0')+"','"+m.name+"');");
  console.log('PASS candidate '+String(m.number).padStart(2,'0')+' '+m.path);
 }
 const history=JSON.parse(sql('select json_agg(json_build_object(\'name\',name)) from supabase_migrations.schema_migrations;'));
 assert.equal(inspect(history).pending.length,0);
 const safety=`do $$ declare t record; f record; begin
  if not exists(select 1 from public.af_clients where client_no=0 and id='00000000-0000-4000-8000-000000000000' and name='AskFrankie') then raise exception 'Founder binding missing';end if;
  if not exists(select 1 from public.af_client_governance where client_id='00000000-0000-4000-8000-000000000000' and monthly_budget_eur=0) then raise exception 'Budget gate missing';end if;
  for t in select c.oid,c.relname,c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('r','p') and c.relname like 'af#_%' escape '#' loop
   if not t.relrowsecurity or has_table_privilege('anon',t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') or has_table_privilege('authenticated',t.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN') then raise exception 'Unsafe access: %',t.relname;end if;
  end loop;
  for f in select p.oid,p.proname,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname like 'af#_%' escape '#' loop
   if f.prosecdef or has_function_privilege('anon',f.oid,'EXECUTE') or has_function_privilege('authenticated',f.oid,'EXECUTE') then raise exception 'Unsafe function: %',f.proname;end if;
  end loop;
  if has_function_privilege('service_role','public.af_social_claim()','EXECUTE') then raise exception 'Legacy publication claim re-enabled';end if;
  if not (has_column_privilege('service_role','auth.sessions','id','SELECT') and has_column_privilege('service_role','auth.sessions','user_id','SELECT')) then raise exception 'Narrow session grants missing';end if;
 end $$;`;
 sql(safety);sql(read('tests/sql/website-lifecycle-checks.sql'));console.log('PASS isolated OS lifecycle correction/removal/replay');assert.equal(sql('select id,source from public.leads;'),leadBefore);
 assert.equal(sql("select count(*) from pg_tables where schemaname='public' and tablename like 'af#_%' escape '#';"),'96');
 assert.equal(sql("select count(*) from pg_class c where c.oid in ('public.af_os_jobs'::regclass,'public.af_os_ledger'::regclass,'public.af_os_daily'::regclass,'public.af_os_metrics'::regclass) and has_table_privilege('service_role',c.oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN');"),'0');
 sql("insert into storage.objects(bucket_id,name) values('af-client-assets','synthetic');");
 assert.equal(sql("set role authenticated; select count(*) from storage.objects where bucket_id='af-client-assets';"),'0');
 assert.throws(()=>sql("set role authenticated; insert into storage.objects(bucket_id,name) values('af-client-assets','denied');"),/row-level security/);
 if(experimental){
  const mode=()=>sql("set role service_role; select public.af_asset_storage_mode();");
  assert.equal(mode(),'default-deny');
  assert.throws(()=>sql("set role authenticated; select public.af_asset_storage_mode();"),/permission denied/);
  assert.throws(()=>sql("set role anon; select public.af_asset_storage_mode();"),/permission denied/);
  // Deliberate unsafe drift in synthetic fixture only; direct read demonstrates residual risk.
  sql("create policy fixture_drift on storage.objects for select to authenticated using(true);");
  assert.equal(mode(),'unsafe');
  assert.equal(sql("set role authenticated; select count(*) from storage.objects where bucket_id='af-client-assets';"),'1');
  sql("drop policy fixture_drift on storage.objects;");assert.equal(mode(),'default-deny');
  sql("update storage.buckets set public=true where id='af-client-assets';");assert.equal(mode(),'unsafe');
  sql("update storage.buckets set public=false where id='af-client-assets';");
  sql("alter table storage.objects disable row level security;");assert.equal(mode(),'unsafe');
  sql("alter table storage.objects enable row level security;");
  sql("grant truncate on storage.objects to anon;");assert.equal(mode(),'unsafe');
  sql("revoke truncate on storage.objects from anon;");
  sql("create policy af_assets_no_direct_user on storage.objects as restrictive for all to anon,authenticated using(bucket_id<>'af-client-assets') with check(bucket_id<>'af-client-assets');");assert.equal(mode(),'restrictive');
  sql("drop policy af_assets_no_direct_user on storage.objects;");assert.equal(mode(),'default-deny');
  console.log('PASS experimental guard, ACL, policy drift, public bucket, RLS drift, direct read residual-risk proof');
 }
 docker(['exec',name,'pg_dump','-U','postgres','-d',db,'--format=custom','-f','/tmp/release-fixture.dump']);
 docker(['exec',name,'createdb','-U','postgres',restored]);docker(['exec',name,'pg_restore','-U','postgres','--exit-on-error','-d',restored,'/tmp/release-fixture.dump']);
 sql(safety,false,restored);assert.equal(sql('select id,source from public.leads;',false,restored),leadBefore);
 assert.equal(sql('select count(*) from supabase_migrations.schema_migrations;',false,restored),'45');
 if(experimental)assert.equal(sql("set role service_role; select public.af_asset_storage_mode();",false,restored),'default-deny');
 console.log(JSON.stringify({experimental,synthetic:true,applied:44,osTables:96,lifecycleChecks:true,managedStorageGuard:true,sourceLeadPreserved:true,restorePassed:true,historyPending:0,productionAuthorized:false}));
}finally{if(started)docker(['rm','-f',name])}
