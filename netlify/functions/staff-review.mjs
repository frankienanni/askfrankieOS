import {serverKeyHeaders,validServerKey} from '../../lib/supabase-server-key.mjs';
import {staffAction} from '../../lib/staff-operations.mjs';
import {sessionAllowed} from '../../lib/session-controls.mjs';
import {reviewerAction} from '../../lib/release.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default async function(req){try{const E=process.env;if(E.AF_STAFF_REVIEW_ENABLED!=='true'||!E.OWNER_USER_ID||!E.SUPABASE_URL||!E.SUPABASE_ANON_KEY||!validServerKey(E.SUPABASE_SERVICE_ROLE_KEY))return reply({error:'Unavailable'},503);if(req.method!=='POST')return reply({error:'Method not allowed'},405);
const raw=await req.text();if(raw.length>15000)return reply({error:'Too large'},413);const b=JSON.parse(raw);
const db=async(path,method='GET',body)=>{const r=await fetch(E.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{...serverKeyHeaders(E.SUPABASE_SERVICE_ROLE_KEY),'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Refused');return r.status===204?null:r.json()};
let token=req.headers.get('authorization');
if(b.action==='login'){if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>1024)return reply({error:'Sign-in failed'},401);const sign=await fetch(E.SUPABASE_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:E.SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:b.email,password:b.password}),signal:AbortSignal.timeout(8000)});if(!sign.ok)return reply({error:'Sign-in failed'},401);const data=await sign.json();token='Bearer '+data.access_token}
if(!token?.startsWith('Bearer '))return reply({error:'Unauthorized'},401);
const a=await fetch(E.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:E.SUPABASE_ANON_KEY,Authorization:token},signal:AbortSignal.timeout(6000)});if(!a.ok)return reply({error:'Unauthorized'},401);const user=await a.json();if(!user.email_confirmed_at||user.is_anonymous||!user.id||user.id===E.OWNER_USER_ID)return reply({error:'Unauthorized'},401);
if(!await sessionAllowed(token,user,E,fetch,{privileged:true}))return reply({error:'Session unavailable or additional authentication required'},401);
const m=(await db('af_staff_members?user_id=eq.'+encodeURIComponent(user.id)+'&enabled=eq.true'))[0];if(!m)return reply({error:'Unauthorized'},401);
if(!await db('rpc/af_portal_admit','POST',{p_user:user.id}))return reply({error:'Too many requests'},429);
if(['login','session_info'].includes(b.action)){const assignments=await db('af_staff_clients?user_id=eq.'+encodeURIComponent(user.id)+'&select=client_id&limit=100');return reply({token:token.slice(7),clients:assignments.map(x=>x.client_id),role:m.role})}
return m.role==='quality_reviewer'?await reviewerAction(b,{db,respond:reply,user,env:E}):await staffAction(b,{db,respond:reply,user})}catch{return reply({error:'Request refused'},400)}}
