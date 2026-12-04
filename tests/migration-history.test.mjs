import test from 'node:test';
import assert from 'node:assert/strict';
import {migrationName,pendingMigrations} from '../scripts/migration-history.mjs';
const plan={migrations:[{name:'af_os_01_foundation',path:'foundation.sql',sha256:'a'.repeat(64)},{name:'af_os_02_tenants',path:'tenants.sql',sha256:'b'.repeat(64)}]};
test('resume omits completed migrations after an interrupted deployment',()=>{
 const history=[{name:migrationName(plan.migrations[0])},{name:'existing_unrelated_migration'}];
 assert.deepEqual(pendingMigrations(plan,history).map(m=>m.path),['tenants.sql']);
 assert.deepEqual(pendingMigrations(plan,plan.migrations.map(m=>({name:migrationName(m)}))),[]);
});
test('changed applied SQL and gaps in migration history fail closed',()=>{
 assert.throws(()=>pendingMigrations(plan,[{name:plan.migrations[0].name+'_h'+'c'.repeat(64)}]),/hash differs/);
 assert.throws(()=>pendingMigrations(plan,[{name:migrationName(plan.migrations[1])}]),/out of order/);
 assert.throws(()=>pendingMigrations(plan,{}),/history/);
});
