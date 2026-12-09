// Review candidate: no fallback on missing RPC, unknown mode, unsafe state or error.
export async function assertAssetStorage(db,env=process.env){
 const mode=env.AF_STORAGE_POLICY_MODE;
 if(env.AF_ASSET_ACCESS_ENABLED!=='true'||!['restrictive','default-deny'].includes(mode))throw Error('Asset storage disabled');
 const result=await db('rpc/af_asset_storage_mode','POST',{});
 if(result!==mode)throw Error('Unsafe asset storage configuration');
}
