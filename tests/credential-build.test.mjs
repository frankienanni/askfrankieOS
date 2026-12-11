import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {spawnSync} from 'node:child_process';
test('public build rejects modern secrets, legacy privileged JWTs and configured opaque credentials; leaves no dist',async()=>{
 const root=await mkdtemp(join(tmpdir(),'af-cred-build-'));
 try{await mkdir(join(root,'public'));await copyFile(new URL('../build.mjs',import.meta.url),join(root,'build.mjs'));
 const path=join(root,'public','index.html'),secret='sb_secret_synthetic_never_real_1234',opaque='legacy_synthetic_123456',jwt='eyJhbGciOiJIUzI1NiJ9.'+Buffer.from(JSON.stringify({role:'service_role'})).toString('base64url')+'.synthetic';
 const run=()=>spawnSync(process.execPath,['build.mjs'],{cwd:root,env:{...process.env,SUPABASE_SERVICE_ROLE_KEY:opaque},encoding:'utf8'});
 for(const value of [secret,opaque,jwt]){await writeFile(path,value);const r=run();assert.notEqual(r.status,0);assert.ok(!r.stderr.includes(value));await assert.rejects(access(join(root,'dist')),{code:'ENOENT'});}
 await writeFile(path,'clean public asset');const r=run();assert.equal(r.status,0,r.stderr);assert.equal(await readFile(join(root,'dist','index.html'),'utf8'),'clean public asset');
 }finally{await rm(root,{recursive:true,force:true})}
});
