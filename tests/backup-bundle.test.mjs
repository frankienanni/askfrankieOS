import test from 'node:test';
import assert from 'node:assert/strict';
import {packFiles,verifyBundle} from '../lib/backup-bundle.mjs';
const p='fixture-passphrase-only-not-a-real-secret';
test('encrypted backup roundtrip, tampering and traversal rejected',()=>{const files=[{path:'reports/example.md',bytes:Buffer.from('fixture')},{path:'assets/a.bin',bytes:Buffer.from([1,2,3])}];const b=packFiles(files,p);assert.equal(JSON.stringify(b).includes('example.md'),false);assert.deepEqual(verifyBundle(b,p).map(x=>x.bytes),files.map(x=>x.bytes));assert.throws(()=>verifyBundle({...b,tag:'0'.repeat(32)},p));assert.throws(()=>verifyBundle(b,'incorrect'));assert.throws(()=>packFiles([{path:'../unsafe',bytes:Buffer.from('x')}],p))});
