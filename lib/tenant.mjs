import {clientId,cleanProfile} from './director.mjs';
export const FOUNDER_ID='00000000-0000-4000-8000-000000000000';
export const scope=id=>'client_id=eq.'+clientId(id);
export async function activeClient(db,id,{allowInactive=false}={}){id=clientId(id);const c=(await db('af_clients?id=eq.'+id+'&limit=1'))[0];if(!c||c.id!==id||(!allowInactive&&c.status!=='active'))throw Error('Client unavailable');return c}
export async function currentProfile(db,id){const p=(await db('af_director_profiles?'+scope(id)+'&order=version.desc&limit=1'))[0];if(!p||p.client_id!==id)throw Error('Client profile unavailable');return p}
export async function profileSnapshot(db,id,version){if(!Number.isInteger(version)||version<1)throw Error('Historical job has no approved profile; create a new job');const p=(await db('af_director_profiles?'+scope(id)+'&version=eq.'+version+'&limit=1'))[0];if(!p||p.client_id!==id||p.version!==version)throw Error('Profile mismatch');return cleanProfile(p.profile)}
export function jobInput(job,profile){return JSON.stringify({client_id:clientId(job.client_id),approved_profile_version:job.profile_version,approved_profile:profile,brief:job.brief})}
export function attachClient(row,client){return {...row,client:client.name,client_id:clientId(client.id)}}
