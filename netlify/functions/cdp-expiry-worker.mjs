import {db} from './social.mjs';
export default async function(){try{if(process.env.AF_CDP_EXPIRY_ENABLED!=='true')return Response.json({state:'disabled'});return Response.json({state:'expired',removed:await db('rpc/af_cdp_expire','POST',{}),removed_needs:await db('rpc/af_cdp_expire_needs','POST',{})})}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'15 3 * * *'};
