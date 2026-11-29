import {scope,activeClient,attachClient,FOUNDER_ID} from '../../lib/tenant.mjs';
import {publication,eventRow,leadRow,leadPatch,uuid,summarize} from '../../lib/social.mjs';
const E=process.env;
export function configured(){return !!(E.SUPABASE_URL&&E.SUPABASE_ANON_KEY&&E.SUPABASE_SERVICE_ROLE_KEY&&E.OWNER_EMAIL)}
export async function db(path,method='GET',body){const r=await fetch(E.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000)});if(!r.ok)throw Error('Database operation failed');return r.status===204?null:r.json()}
async function owner(req){const token=req.headers.get('authorization');if(!token?.startsWith('Bearer '))return false;const r=await fetch(E.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:E.SUPABASE_ANON_KEY,Authorization:token},signal:AbortSignal.timeout(6000)});return r.ok&&(await r.json()).email?.toLowerCase()===E.OWNER_EMAIL.toLowerCase()}
const response=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
// Fail closed until independent QA and verified Drive backup are enforced.
export function instagramReady(){return false}
export default async function(req){try{
 if(!configured())return response({error:'Server configuration missing'},503);
 if(!['GET','POST'].includes(req.method))return response({error:'Method not allowed'},405);
 if(!await owner(req))return response({error:'Unauthorized'},401);
 if(req.method==='GET'){const client=await activeClient(db,new URL(req.url).searchParams.get('client_id'),{allowInactive:true}),tenant=scope(client.id);const [work,leads,events]=await Promise.all([db('af_social_work?'+tenant+'&order=created_at.desc&limit=200'),db('af_social_leads?'+tenant+'&order=created_at.desc&limit=200'),db('af_social_events?'+tenant+'&order=observed_at.desc&limit=1000')]);return response({work,leads,summary:summarize(events),instagramReady:instagramReady(),eventCount:events.length})}
 const raw=await req.text();if(raw.length>15000)return response({error:'Request too large'},413);const b=JSON.parse(raw);const client=await activeClient(db,b.client_id),tenant=scope(client.id);b.client=client.name;
 if(b.action==='publication'){if(client.id!==FOUNDER_ID)return response({error:'Only Client 000 has a publication adapter'},409);return response((await db('af_social_work','POST',attachClient(publication({...b,client:'AskFrankie'}),client)))[0],201)}
 if(b.action==='lead')return response((await db('af_social_leads','POST',attachClient(leadRow(b),client)))[0],201);
 if(b.action==='lead_status'){const rows=await db('af_social_leads?id=eq.'+uuid(b.id)+'&'+tenant,'PATCH',leadPatch(b));return rows.length?response(rows[0]):response({error:'Lead not found'},404)}
 if(b.action==='event')return response((await db('af_social_events','POST',attachClient(eventRow(b),client)))[0],201);
 if(b.action==='approve'||b.action==='cancel'){
 const id=uuid(b.id);if(b.action==='approve'&&(!instagramReady()||b.confirm!==true))return response({error:'Instagram must be enabled and approval confirmed'},409);
 const filter='af_social_work?id=eq.'+id+'&'+tenant+(b.action==='approve'?'&state=eq.draft&kind=eq.publish&client=eq.AskFrankie':'&state=in.(draft,queued,waiting)');
 const patch=b.action==='approve'?{state:'queued',approved_at:new Date().toISOString()}:{state:'cancelled'};
 const rows=await db(filter,'PATCH',{...patch,updated_at:new Date().toISOString()});return rows.length?response(rows[0]):response({error:'Task changed or unavailable'},409)}
 return response({error:'Unknown action'},400)
 }catch{return response({error:'Request failed; check inputs, migration or configuration'},400)}}
