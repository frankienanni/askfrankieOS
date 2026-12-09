// Consume the real Supabase list_migrations result. Never replay a completed
// one-time migration, and never hide a changed file behind an existing name.
export function migrationName(migration){
 if(!/^[a-z][a-z0-9_]+$/.test(migration.name)||!/^[a-f0-9]{64}$/.test(migration.sha256))throw Error('Invalid migration identity');
 return migration.name+'_h'+migration.sha256;
}
export function pendingMigrations(plan,history){
 const records=Array.isArray(history)?history:history?.migrations;
 if(!Array.isArray(records)||records.some(row=>typeof row?.name!=='string'))throw Error('Expected Supabase migration history');
 const names=new Set(records.map(row=>row.name)),pending=[];
 let missing=false;
 for(const migration of plan.migrations){
  const name=migrationName(migration),prefix=migration.name+'_h';
  if([...names].some(applied=>applied.startsWith(prefix)&&applied!==name))throw Error('Applied migration hash differs: '+migration.path);
  if(names.has(name)){
   if(missing)throw Error('Migration history is out of order: '+migration.path);
  }else{missing=true;pending.push({...migration,name});}
 }
 return pending;
}
