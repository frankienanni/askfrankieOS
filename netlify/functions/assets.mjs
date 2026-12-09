import {assertAssetStorage} from '../../lib/asset-storage-guard.mjs';
import {founder} from '../../lib/founder-auth.mjs';
import {createHash,randomUUID} from 'node:crypto';
import {configured,db} from './social.mjs';
import {activeClient,scope} from '../../lib/tenant.mjs';
import {clientId} from '../../lib/director.mjs';
const E=process.env, bucket='af-client-assets';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export const MAX_BYTES=2*1024*1024;
export function assetInput(id,b){id=clientId(id);if(typeof b.filename!=='string'||!b.filename.trim()||b.filename.length>180||/[\\/\x00-\x1f]/.test(b.filename))throw Error('Invalid filename');if(typeof b.base64!=='string'||b.base64.length>Math.ceil(MAX_BYTES/3)*4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(b.base64)||b.base64.length%4!==0)throw Error('Invalid file');const bytes=Buffer.from(b.base64,'base64');if(!bytes.length||bytes.length>MAX_BYTES||bytes.toString('base64')!==b.base64)throw Error('Invalid file');const assetId=randomUUID();return {bytes,row:{id:assetId,client_id:id,filename:b.filename,mime:'application/octet-stream',byte_length:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),object_path:id+'/'+assetId}}}
async function owner(req){return founder(req,E)}
async function storage(path,method,bytes){await assertAssetStorage(db,E);const r=await fetch(E.SUPABASE_URL+'/storage/v1/object/'+bucket+'/'+path,{method,headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/octet-stream','x-upsert':'false'},body:bytes,redirect:'error',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error('Storage operation failed');return r}
export default async function(req){try{
 if(!configured())return reply({error:'Server configuration missing'},503);
 if(!['GET','POST'].includes(req.method))return reply({error:'Method not allowed'},405);
 if(!await owner(req))return reply({error:'Unauthorized'},401);
 try{await assertAssetStorage(db,E)}catch{return reply({error:'Asset storage unavailable'},503)}
 let b={};if(req.method==='POST'){const raw=await req.text();if(raw.length>3000000)return reply({error:'File too large'},413);b=JSON.parse(raw)}
 const params=new URL(req.url).searchParams;const c=await activeClient(db,req.method==='GET'?params.get('client_id'):b.client_id,{allowInactive:req.method==='GET'});const tenant=scope(c.id);
 if(req.method==='GET'&&!params.has('asset_id'))return reply({assets:await db('af_client_assets?'+tenant+'&order=created_at.desc&limit=200')});
 if(req.method==='GET'){const id=clientId(params.get('asset_id'));const row=(await db('af_client_assets?'+tenant+'&id=eq.'+id+'&state=eq.stored&limit=1'))[0];if(!row||row.client_id!==c.id||row.id!==id||row.object_path!==c.id+'/'+id)return reply({error:'Asset not found'},404);const data=Buffer.from(await (await storage(row.object_path,'GET')).arrayBuffer());if(data.length!==Number(row.byte_length)||createHash('sha256').update(data).digest('hex')!==row.sha256)return reply({error:'Asset integrity failure'},409);await assertAssetStorage(db,E);return reply({filename:row.filename,base64:data.toString('base64')})}
 if(b.action!=='upload')return reply({error:'Unknown action'},400);
 const {bytes,row}=assetInput(c.id,b);await db('af_client_assets','POST',row);
 const filter='af_client_assets?'+tenant+'&id=eq.'+row.id+'&state=eq.pending';
 try{await storage(row.object_path,'POST',bytes);const check=Buffer.from(await (await storage(row.object_path,'GET')).arrayBuffer());if(check.length!==bytes.length||createHash('sha256').update(check).digest('hex')!==row.sha256)throw Error('Integrity check failed');await assertAssetStorage(db,E);const saved=await db(filter,'PATCH',{state:'stored'});if(saved.length!==1)throw Error('Asset state changed');return reply(saved[0],201)}catch{await db(filter,'PATCH',{state:'failed'});return reply({error:'Asset upload failed; reconcile object before retry'},502)}
 }catch{return reply({error:'Asset request failed'},400)}}
