import {db} from './social.mjs';
export default async function(){try{if(process.env.AF_CDP_RETENTION_ENABLED!=='true')return Response.json({state:'disabled'});return Response.json({state:'expired',removed:await db('rpc/af_cdp_expire','POST',{})})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'0 3 * * *'};
