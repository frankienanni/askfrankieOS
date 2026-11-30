import {db} from './social.mjs';
import {collectCountryData} from '../../lib/country-intelligence.mjs';
export default async function(){try{return Response.json(await collectCountryData({db,env:process.env}))}catch{return Response.json({state:'failed'},{status:502})}}
export const config={schedule:'0 7 * * 1'};
