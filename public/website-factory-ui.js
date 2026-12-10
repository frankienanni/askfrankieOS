import {CATALOG,planWebsiteEffects} from './website-factory.js';
export function mountWebsiteFactory(root,client){
 root.replaceChildren();if(!client?.id)return ()=>root.replaceChildren();
 const title=document.createElement('h2');title.textContent='Advanced Website Factory — '+client.name;
 const intro=document.createElement('p');intro.textContent='Prepare a draft implementation brief. Select up to three effects. Use approved brand references only; no client personal data or secrets.';
 const form=document.createElement('form');
 const field=(label,max)=>{const l=document.createElement('label');l.textContent=label;const i=document.createElement('input');i.required=true;i.maxLength=max;l.append(i);form.append(l);return i};
 const brand=field('Approved brand/version reference',200),objective=field('Business objective',500);
 const profileLabel=document.createElement('label');profileLabel.textContent='Device profile';const profile=document.createElement('select');for(const v of ['balanced','lightweight','immersive']){const o=document.createElement('option');o.value=v;o.textContent=v;profile.append(o)}profileLabel.append(profile);form.append(profileLabel);
 const list=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent='Interaction studies (up to three)';list.append(legend);const boxes=[];
 for(const e of CATALOG){const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.value=e[0];l.append(i,document.createTextNode(' '+e[1]+' — '+e[2]));list.append(l);boxes.push(i)}form.append(list);
 const submit=document.createElement('button');submit.type='submit';submit.textContent='Prepare draft brief';form.append(submit);
 const result=document.createElement('textarea');result.rows=12;result.readOnly=true;result.setAttribute('aria-label','Generated website implementation brief');result.hidden=true;
 const status=document.createElement('p');status.setAttribute('role','status');
 form.addEventListener('submit',e=>{e.preventDefault();result.hidden=true;result.value='';try{const p=planWebsiteEffects({effectIds:boxes.filter(b=>b.checked).map(b=>b.value),brandReference:brand.value,objective:objective.value,deviceProfile:profile.value});result.value=JSON.stringify({...p,clientId:client.id},null,2);result.hidden=false;status.textContent='Draft ready. Copy into the developer work queue after verifying the selected client and brand.'}catch(err){status.textContent=err.message}});
 form.addEventListener('input',()=>{result.hidden=true;result.value='';status.textContent=''});

 root.append(title,intro,form,status,result);
 return ()=>{form.reset();result.value='';root.replaceChildren();};
}
