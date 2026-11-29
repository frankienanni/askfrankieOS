import {portalClientAction} from '../../lib/portal.mjs';
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export default async function(req){try{
 const E=process.env;if(E.AF_CLIENT_PORTAL_ENABLED!=='true'||!E.SUPABASE_URL||!E.SUPABASE_ANON_KEY||!E.SUPABASE_SERVICE_ROLE_KEY)return reply({error:'Client portal unavailable'},503);
 if(req.method!=='POST')return reply({error:'Method not allowed'},405);
 const raw=await req.text();if(raw.length>15000)return reply({error:'Request too large'},413);const b=JSON.parse(raw);
 const db=async(path,method='GET',body)=>{const r=await fetch(E.SUPABASE_URL+'/rest/v1/'+path,{method,headers:{apikey:E.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+E.SUPABASE_SERVICE_ROLE_KEY,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('Request refused');return r.json()};
 const authenticate=async token=>{if(!token?.startsWith('Bearer '))return null;const res=await fetch(E.SUPABASE_URL+'/auth/v1/user',{headers:{apikey:E.SUPABASE_ANON_KEY,Authorization:token},signal:AbortSignal.timeout(8000)});if(!res.ok)return null;const u=await res.json();return u.id&&u.email_confirmed_at&&!u.is_anonymous?u:null};
 if(b.action==='login'){if(typeof b.email!=='string'||typeof b.password!=='string'||b.email.length>254||b.password.length>1024)return reply({error:'Sign-in failed'},401);const res=await fetch(E.SUPABASE_URL+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:E.SUPABASE_ANON_KEY,'Content-Type':'application/json'},body:JSON.stringify({email:b.email,password:b.password}),signal:AbortSignal.timeout(8000)});if(!res.ok)return reply({error:'Sign-in failed'},401);const session=await res.json(),user=await authenticate('Bearer '+session.access_token);if(!user)return reply({error:'Sign-in failed'},401);const rows=await db('af_portal_members?user_id=eq.'+encodeURIComponent(user.id)+'&enabled=eq.true&limit=1');return rows.length?reply({token:session.access_token}):reply({error:'Sign-in failed'},401)}
 const user=await authenticate(req.headers.get('authorization'));if(!user)return reply({error:'Unauthorized'},401);
 return await portalClientAction(b,{db,respond:reply,user});
 }catch{return reply({error:'Request refused; check access or contact AskFrankie'},400)}}
