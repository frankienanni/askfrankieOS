// Tokens and enrollment secrets are held only in the current page; never persisted or logged.
const el=(tag,t)=>{const e=document.createElement(tag);if(t!==undefined)e.textContent=t;return e};
export async function advancedLogin({workspace,credentials,host,setup=false,legacy}){
 const call=async(body,token)=>{const r=await fetch('/.netlify/functions/privileged-auth',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({workspace,...body})});const d=await r.json();if(r.status===503&&body.action==='login'&&!setup)return null;if(!r.ok)throw Error(d.error||'Authentication failed');return d};
 const first=await call({action:'login',...credentials});if(!first)return legacy(credentials);
 if(first.aal==='aal2'||(!first.required&&!setup&&!first.factors.length))return first;
 return await new Promise((resolve,reject)=>{
 const panel=el('section'),message=el('p'),selection=el('select'),code=el('input'),form=el('form'),cancel=el('button','Cancel sign-in'),add=el('button','Set up authenticator'),submit=el('button','Verify code');let busy=false,closed=false,secretBox=null;
 code.type='text';code.inputMode='numeric';code.autocomplete='one-time-code';code.pattern='[0-9]{6}';code.required=true;code.maxLength=6;cancel.type=add.type='button';
 for(const f of first.factors){const o=el('option',f.label);o.value=f.id;selection.append(o)}
 const label=el('label','Six-digit authenticator code');label.append(code);form.append(selection,label,submit);form.hidden=!first.factors.length;add.hidden=first.factors.length>0;
 panel.append(el('h3','Authenticator verification'),el('p','Use your own authenticator. Never share setup keys or codes in chat.'),add,form,cancel,message);host.append(panel);
 const clean=()=>{closed=true;if(secretBox)secretBox.textContent='';code.value='';panel.remove()};
 cancel.onclick=()=>{if(closed)return;clean();reject(Error('Sign-in cancelled'))};
 add.onclick=async()=>{if(busy||closed||!confirm('Enroll a TOTP factor for this account?'))return;busy=true;add.disabled=true;try{const f=await call({action:'enroll',confirm:true},first.token);if(closed)return;secretBox=el('p','Enter this setup key in your authenticator (time-based): '+f.secret);panel.insertBefore(secretBox,form);const o=el('option','New authenticator');o.value=f.id;selection.replaceChildren(o);form.hidden=false;add.hidden=true;message.textContent='Save a secure backup of your authenticator before continuing.'}catch(e){if(!closed)message.textContent=e.message}finally{busy=false;add.disabled=false}};
 form.onsubmit=async e=>{e.preventDefault();if(busy||closed)return;busy=true;submit.disabled=true;try{const d=await call({action:'verify',factor_id:selection.value,code:code.value},first.token);if(closed)return;clean();resolve(d)}catch(e){if(!closed){code.value='';message.textContent=e.message}}finally{busy=false;submit.disabled=false}};
 });
}
