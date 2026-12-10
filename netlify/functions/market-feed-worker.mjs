import {collectMarketFeed} from '../../lib/market-feed.mjs';
import {db} from './social.mjs';
export default async function(){try{return Response.json(await collectMarketFeed({db,env:process.env}))}catch{return Response.json({state:'failed',message:'Public source unavailable or format changed; no commercial claim made.'},{status:502})}}
export const config={schedule:'0 6 * * *'};
