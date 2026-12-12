// Founder-only status diagnostics. Never return environment values, lengths, hashes or URLs.
function urlChecks(value,path,requireDot){
 let u;try{u=new URL(value)}catch{return {url_valid:false,url_https:false,url_path:false,url_no_extra_components:false,url_hostname:false}}
 return {url_valid:true,url_https:u.protocol==='https:',url_path:u.pathname===path,url_no_extra_components:!u.username&&!u.password&&!u.port&&!u.search&&!u.hash,url_hostname:!requireDot||u.hostname.includes('.')};
}
export function websiteBridgeChecks(e){
 return {import_enabled:e.AF_WEBSITE_IMPORT_ENABLED==='true',lifecycle_enabled:e.AF_WEBSITE_LIFECYCLE_ENABLED==='true',secret_present:typeof e.AF_WEBSITE_BRIDGE_SECRET==='string'&&e.AF_WEBSITE_BRIDGE_SECRET.length>0,secret_minimum_length:typeof e.AF_WEBSITE_BRIDGE_SECRET==='string'&&e.AF_WEBSITE_BRIDGE_SECRET.length>=43,...urlChecks(e.AF_WEBSITE_EXPORT_URL,'/.netlify/functions/os-leads',true)};
}
export function articleBridgeChecks(e){
 return {bridge_enabled:e.AF_ARTICLE_BRIDGE_ENABLED==='true',secret_present:typeof e.AF_ARTICLE_BRIDGE_SECRET==='string'&&e.AF_ARTICLE_BRIDGE_SECRET.length>0,secret_minimum_length:typeof e.AF_ARTICLE_BRIDGE_SECRET==='string'&&e.AF_ARTICLE_BRIDGE_SECRET.length>=43,...urlChecks(e.AF_ARTICLE_STAGE_URL,'/.netlify/functions/os-article-stage',false)};
}
