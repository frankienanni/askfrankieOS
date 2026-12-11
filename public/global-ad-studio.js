import {CHANNELS,DISCOVERY_GROUPS,DISCOVERY_COUNT,cleanMarketBrief} from './global-advertising.js';
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
export function mountGlobalAds(host,client,api,refresh){let alive=true;host.replaceChildren(el('h2','Global digital advertising & acquisition'),el('p',DISCOVERY_COUNT+' discovery entries; not verified integrations. Plan for any market and native locale. No spending or publication.'));
 const f=el('form'),status=el('p'),inputs={},channel=el('select'),group=el('select'),candidate=el('select');
 for(const k of Object.keys(CHANNELS)){const o=el('option',k);o.value=k;channel.append(o)}
 for(const g of DISCOVERY_GROUPS){const o=el('option',g.id.replaceAll('_',' '));o.value=g.id;group.append(o)}
 const label=(title,input)=>{const l=el('label',title);l.append(input);f.append(l)};
 label('Channel',channel);label('Discovery region / ecosystem',group);label('Candidate (not verified)',candidate);
 for(const [k,title,v,max] of [['platform','Platform or new local provider','',160],['country','Target country / territory (ISO code)','',2],['advertiserCountry','Advertiser jurisdiction (ISO code)','',2],['locale','Audience language / locale (BCP 47)','',64],['currency','Billing or planning currency','',3],['objective','Commercial objective','',1200],['audience','Audience and cultural context','',1200],['constraints','Budget, device, OS, browser, legal constraints','',1200],['evidence','Official sources, evidence date, or unknowns','Research required',1200]]){const i=el(max>160?'textarea':'input');i.required=true;i.maxLength=max;i.value=v;inputs[k]=i;label(title,i)}
 function updateCandidates(){candidate.replaceChildren();for(const n of DISCOVERY_GROUPS.find(g=>g.id===group.value).providers){const o=el('option',n);o.value=n;candidate.append(o)}inputs.platform.value=candidate.value}
 group.onchange=updateCandidates;candidate.onchange=()=>{inputs.platform.value=candidate.value};updateCandidates();
 const metrics=el('p',CHANNELS[channel.value]);channel.onchange=()=>{metrics.textContent=CHANNELS[channel.value]};
 const submit=el('button','Create research & campaign planning task');f.append(metrics,submit);host.append(f,status);
 f.onsubmit=async e=>{e.preventDefault();submit.disabled=true;try{const brief=cleanMarketBrief({schema:'af-global-ad-v1',channel:channel.value,...Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]))});await api({action:'job',role:'advertising',brief:JSON.stringify(brief)});if(alive){status.textContent='Client-specific planning task created. No external actions taken.';await refresh()}}catch(e){if(alive)status.textContent=e.message}finally{submit.disabled=false}};
 return ()=>{alive=false;host.replaceChildren()}
}
