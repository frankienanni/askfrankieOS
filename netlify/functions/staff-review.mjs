import {reviewerAction} from '../../lib/release.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default async function(req){try{const E=process.env;if(E.AF_STAFF_REVIEW_ENABLED!=='true'||!E.OWNER_USER_ID)return reply({error:'Unavailable'},503);if(req.method!=='POST')return reply({error:'Method not allowed'},405);
const token=req.headers.get('authorization');if(!token?.startsWith('Bearer '))return reply({error:'Unauthorized'},401);
const a=await fetch(E.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:E.SUPABASE_ANON_KEY,Authorization:token},signal:AbortSignal.timeout(6000)});if(!a.ok)return reply({error:'Unauthorized'},401);const user=await a.json();if(!user.email_confirmed_at||user.is_anonymous)return reply({error:'Unauthorized'},401);
const raw=await req.text();if(raw.length>15000)return reply({error:'Too large'},413);
const db=async(path,method='GET',body)=>{const r=await fetch(E.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Refused');return r.status===204?null:r.json()};
return await reviewerAction(JSON.parse(raw),{db,respond:reply,user,env:E})}catch{return reply({error:'Request refused'},400)}}
