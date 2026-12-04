import {clientId} from './director.mjs';
export async function staffAction(b,{db,respond,user}){
 const uid=clientId(user.id),cid=clientId(b.client_id);
 if(b.action==='load'){const p=await db('rpc/af_staff_snapshot','POST',{p_user:uid,p_client:cid});return p?respond(p):respond({error:'Workspace unavailable'},404)}
 if(b.action!=='operate'||b.confirm!==true||!['reply_service','pause_workflow','finance_review'].includes(b.operation)||typeof b.note!=='string'||!b.note.trim()||b.note.length>2000)return respond({error:'Invalid staff operation'},400);
 const ok=await db('rpc/af_staff_operate','POST',{p_user:uid,p_client:cid,p_action:b.operation,p_target:clientId(b.target_id),p_note:b.note.trim()});
 return ok?respond({recorded:true,external_execution:false}):respond({error:'Operation unavailable'},409)
}
