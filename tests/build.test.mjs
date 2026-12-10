import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,access,rm,copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';

test('rebuilding removes obsolete output while publishing current assets',async()=>{
 const root=await mkdtemp(join(tmpdir(),'af-build-'));
 try{
  await mkdir(join(root,'public'));
  await mkdir(join(root,'dist'));
  await writeFile(join(root,'public','index.html'),'current');
  await writeFile(join(root,'dist','obsolete.html'),'removed content');
  await copyFile(new URL('../build.mjs',import.meta.url),join(root,'build.mjs'));
  execFileSync(process.execPath,['build.mjs'],{cwd:root});
  assert.equal(await readFile(join(root,'dist','index.html'),'utf8'),'current');
  await assert.rejects(access(join(root,'dist','obsolete.html')),{code:'ENOENT'});
 }finally{await rm(root,{recursive:true,force:true})}
});
