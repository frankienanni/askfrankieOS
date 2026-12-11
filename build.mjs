import {cp,mkdir,rm,readdir,readFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';
// Static site only. No interpolation or import of server-side environment values.
const known=['SUPABASE_SERVICE_ROLE_KEY','WEBSITE_SUPABASE_SERVICE_ROLE_KEY','OPENAI_API_KEY','AF_WEBSITE_BRIDGE_SECRET','AF_ARTICLE_BRIDGE_SECRET','AF_ARTICLE_PUBLICATION_SECRET'].map(n=>process.env[n]).filter(v=>typeof v==='string'&&v.length>=8).map(v=>Buffer.from(v));
async function inspect(dir){
 for(const name of await readdir(dir)){
  const path=join(dir,name),s=await lstat(path);
  if(s.isSymbolicLink()||/^\.env(?:\.|$)/i.test(name))throw Error('Unsafe public build input');
  if(s.isDirectory()){await inspect(path);continue;}
  if(!s.isFile())throw Error('Unsafe public build input');
  const bytes=await readFile(path),str=bytes.toString('utf8');
  if(known.some(v=>bytes.includes(v))||/sb_secret_[A-Za-z0-9_-]{8,}/.test(str))throw Error('Server credential detected in public build');
  for(const jwt of str.matchAll(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g)){
   let claims;try{claims=JSON.parse(Buffer.from(jwt[0].split('.')[1],'base64url').toString('utf8'));}catch{continue;}
   if(claims?.role==='service_role')throw Error('Privileged token detected in public build');
  }
 }
}
await rm('dist',{recursive:true,force:true});
try{await inspect('public');await mkdir('dist',{recursive:true});await cp('public','dist',{recursive:true});await inspect('dist');}catch(e){await rm('dist',{recursive:true,force:true});throw e;}
