'use strict';
{
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const today=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fmtD=s=>s?s.split('-').reverse().join('.'):'';
const safeUrl=u=>/^https?:\/\//i.test(u||'')?u:'';
const rid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const STAT=[['aktiv','In Arbeit'],['geplant','Geplant'],['pausiert','Pausiert'],['fertig','Fertig']];
const FILT=[['alle','Alle'],['aktiv','In Arbeit'],['geplant','Geplant'],['idee','Ideen'],['fertig','Fertig'],['anleitung','Anleitungen']];
const GROUPS=[['aktiv','In Arbeit'],['geplant','Geplant'],['pausiert','Pausiert'],['idee','Ideen'],['fertig','Fertig'],['anleitung','Anleitungen']];
const YARN='<svg width="70" height="70" viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="24" fill="#f2b134"/><path d="M12 26c12-6 28-6 40 4M10 38c14-8 30-6 44 6M22 12c-2 14 2 30 14 44" stroke="#6b1f45" stroke-width="2.5" fill="none"/></svg>';
const BOOK='<svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true"><path d="M8 14c8-3 17-3 24 3v36c-7-6-16-6-24-3z" fill="#f2b134"/><path d="M56 14c-8-3-17-3-24 3v36c7-6 16-6 24-3z" fill="#e39a12"/><path d="M14 24h12M14 31h12M14 38h9M38 24h12M38 31h12" stroke="#6b1f45" stroke-width="2.5" stroke-linecap="round"/></svg>';

/* ================= IndexedDB ================= */
const idb=(()=>{
 let p;
 const open=()=>p??=new Promise((res,rej)=>{const r=indexedDB.open('haekeltagebuch',1);
  r.onupgradeneeded=()=>{const d=r.result;for(const s of ['eintraege','fotos','meta'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s)};
  r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)});
 const run=async(store,mode,fn)=>{const d=await open();return new Promise((res,rej)=>{const t=d.transaction(store,mode);const r=fn(t.objectStore(store));let out;if(r)r.onsuccess=()=>out=r.result;t.oncomplete=()=>res(out);t.onerror=t.onabort=()=>rej(t.error)})};
 return{
  get:(s,k)=>run(s,'readonly',o=>o.get(k)),
  put:(s,k,v)=>run(s,'readwrite',o=>o.put(v,k)),
  del:(s,k)=>run(s,'readwrite',o=>o.delete(k)),
  all:(s)=>run(s,'readonly',o=>o.getAll()),
  keys:(s)=>run(s,'readonly',o=>o.getAllKeys()),
 };
})();
const meta={get:k=>idb.get('meta',k),set:(k,v)=>idb.put('meta',k,v)};

/* ================= Daten ================= */
function norm(d){
 d=JSON.parse(JSON.stringify(d||{}));
 d.typ=['idee','anleitung'].includes(d.typ)?d.typ:'projekt';d.anleitungId??='';
 d.name??='';d.status??=(d.typ==='idee'?'':'geplant');
 d.start??='';d.ende??='';d.nadel??='';d.nadelTyp??='Häkelnadel';
 d.garne=Array.isArray(d.garne)?d.garne:[];d.links=Array.isArray(d.links)?d.links:[];
 d.zaehler=(Array.isArray(d.zaehler)?d.zaehler:[]).map(z=>({name:z.name??'',wert:+z.wert||0,ziel:z.ziel??''}));
 d.fotos=Array.isArray(d.fotos)?d.fotos:[];
 d.anleitung=d.anleitung||{};d.anleitung.text??='';d.anleitung.bilder??=[];d.anleitung.struktur??=null;d.anleitung.erledigt??=[];d.anleitung.erledigtIds??=[];
 if(d.anleitung.struktur)d.anleitung.struktur=normS(d.anleitung.struktur);
 d.notizen??='';d.erstellt??=Date.now();d.geaendert??=d.erstellt;
 delete d.icon;
 return d;
}
function normS(S){
 const arr=x=>Array.isArray(x)?x:[];
 return{titel:String(S.titel||''),kurz:String(S.kurz||''),schwierigkeit:String(S.schwierigkeit||''),groesse:String(S.groesse||''),
  material:arr(S.material).map(String),hinweise:arr(S.hinweise).map(String),
  maschen:arr(S.maschen).map(m=>({abk:String(m.abk||''),name:String(m.name||''),erklaerung:String(m.erklaerung||'')})),
  schritte:arr(S.schritte).map((m,i)=>({id:String(m.id||('s'+i)),titel:String(m.titel||''),text:String(m.text||'')}))};
}
function doneSet(A,S){ // erledigte Schritte eines Projekts (nach Schritt-ID)
 const d=new Set(A.erledigtIds||[]);
 if(!d.size&&(A.erledigt||[]).some(Boolean))(S.schritte||[]).forEach((s,i)=>{if(A.erledigt[i])d.add(s.id||('s'+i))});
 return d;
}
function blank(typ){const P=typ==='projekt';return norm({typ,status:P?'geplant':'',start:P?today():'',zaehler:P?[{name:'Reihe',wert:0,ziel:''}]:[]})}
let items=new Map();           // id -> Eintrag (inkl. gelöschter, mit geloescht:true)
let loaded=false;
const live=()=>[...items.values()].filter(d=>!d.geloescht);
const gkey=d=>d.typ==='projekt'?(d.status||'geplant'):d.typ;
const anl=id=>{const a=id&&items.get(id);return a&&!a.geloescht&&a.typ==='anleitung'?a:null};
const usedBy=aid=>live().filter(d=>d.typ!=='anleitung'&&d.anleitungId===aid);
const fotoIds=d=>[...(d.fotos||[]),...(d.anleitung?.bilder||[])].map(f=>f.id);

async function putItem(id,d){items.set(id,{...d,_id:id});await idb.put('eintraege',id,{...d,_id:id})}

/* ================= Fotos ================= */
const urls=new Map();
async function storeFoto(blob,synced){const id=rid('f');await idb.put('fotos',id,{blob,sync:!!synced});return id}
const inflight=new Map();
function fotoURL(id){
 if(urls.has(id))return Promise.resolve(urls.get(id));
 if(!inflight.has(id))inflight.set(id,loadFoto(id).finally(()=>inflight.delete(id)));
 return inflight.get(id);
}
async function loadFoto(id){
 let r=await idb.get('fotos',id);
 if(!r&&dbx.connected()){
  try{const res=await dbx.content('files/download',{path:'/fotos/'+id+'.jpg'});const blob=await res.blob();r={blob,sync:true};await idb.put('fotos',id,r)}catch{return ''}
 }
 if(!r)return '';
 const u=URL.createObjectURL(r.blob);urls.set(id,u);return u;
}
function fillFotos(root){
 for(const img of root.querySelectorAll('img[data-foto]:not([src])'))fotoURL(img.dataset.foto).then(u=>{if(u)img.src=u});
}
const fimg=(id,attrs='')=>`<img data-foto="${esc(id)}" alt="" ${attrs}>`;
async function dropFoto(id){
 await idb.del('fotos',id);const u=urls.get(id);if(u){URL.revokeObjectURL(u);urls.delete(id)}
 const del=(await meta.get('fotoDel'))||[];del.push(id);await meta.set('fotoDel',del);
}
function resize(file,max=1600){
 return new Promise(res=>{
  const url=URL.createObjectURL(file);const img=new Image();
  img.onload=()=>{const s=Math.min(1,max/Math.max(img.width,img.height));const c=document.createElement('canvas');c.width=Math.round(img.width*s);c.height=Math.round(img.height*s);c.getContext('2d').drawImage(img,0,0,c.width,c.height);URL.revokeObjectURL(url);c.toBlob(b=>res(b||file),'image/jpeg',.85)};
  img.onerror=()=>{URL.revokeObjectURL(url);res(file)};img.src=url;
 });
}

/* ================= Dropbox ================= */
const dbx=(()=>{
 const API='https://api.dropboxapi.com/2/',CONTENT='https://content.dropboxapi.com/2/';
 const key=()=>(window.HT_CONFIG?.dropboxAppKey||localStorage.getItem('ht.appKey')||'').trim();
 const redirect=()=>location.origin+location.pathname.replace(/index\.html$/,'');
 let tok={a:'',exp:0};
 const b64u=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 const argHdr=o=>JSON.stringify(o).replace(/[\u007f-\uffff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
 async function connect(){
  const v=b64u(crypto.getRandomValues(new Uint8Array(48)));
  const ch=b64u(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
  const st=b64u(crypto.getRandomValues(new Uint8Array(12)));
  localStorage.setItem('ht.pkce',JSON.stringify({v,st}));
  location.href='https://www.dropbox.com/oauth2/authorize?'+new URLSearchParams({client_id:key(),response_type:'code',code_challenge:ch,code_challenge_method:'S256',token_access_type:'offline',redirect_uri:redirect(),state:st});
 }
 async function finish(){
  const p=new URLSearchParams(location.search);if(!p.has('code')&&!p.has('error'))return null;
  history.replaceState(null,'',redirect());
  if(p.has('error'))return 'Die Verbindung mit Dropbox wurde abgebrochen.';
  const s=JSON.parse(localStorage.getItem('ht.pkce')||'{}');localStorage.removeItem('ht.pkce');
  if(!s.v||s.st!==p.get('state'))return 'Die Antwort von Dropbox passt nicht. Bitte noch einmal verbinden.';
  const r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({code:p.get('code'),grant_type:'authorization_code',code_verifier:s.v,client_id:key(),redirect_uri:redirect()})});
  if(!r.ok)return 'Dropbox hat die Anmeldung nicht angenommen. Bitte noch einmal verbinden.';
  const j=await r.json();localStorage.setItem('ht.refresh',j.refresh_token);tok={a:j.access_token,exp:Date.now()+j.expires_in*1000};
  return 'ok';
 }
 async function token(){
  if(tok.a&&Date.now()<tok.exp-60000)return tok.a;
  const rt=localStorage.getItem('ht.refresh');if(!rt)throw Object.assign(new Error('Nicht verbunden'),{auth:true});
  const r=await fetch('https://api.dropboxapi.com/oauth2/token',{method:'POST',body:new URLSearchParams({grant_type:'refresh_token',refresh_token:rt,client_id:key()})});
  if(!r.ok){const j=await r.json().catch(()=>({}));if(j.error==='invalid_grant'){localStorage.removeItem('ht.refresh');throw Object.assign(new Error('abgemeldet'),{auth:true})}throw new Error('Token '+r.status)}
  const j=await r.json();tok={a:j.access_token,exp:Date.now()+j.expires_in*1000};return tok.a;
 }
 async function call(url,init,retry=true){
  const t=await token();init.headers={...init.headers,Authorization:'Bearer '+t};
  const r=await fetch(url,{method:'POST',...init});
  if(r.status===401&&retry){tok.a='';return call(url,init,false)}
  if(r.status===409){const j=await r.json().catch(()=>({}));throw Object.assign(new Error(j.error_summary||'409'),{dbx:j.error_summary||''})}
  if(r.status===429){throw new Error('Dropbox bittet um eine Pause')}
  if(!r.ok)throw new Error('Dropbox '+r.status);
  return r;
 }
 return{
  key,redirect,connect,finish,
  connected:()=>!!localStorage.getItem('ht.refresh')&&!!key(),
  disconnect(){localStorage.removeItem('ht.refresh');tok={a:'',exp:0}},
  rpc:(ep,body)=>call(API+ep,{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json()),
  content:(ep,arg,blob)=>call(CONTENT+ep,{headers:{'Dropbox-API-Arg':argHdr(arg),...(blob?{'Content-Type':'application/octet-stream'}:{})},body:blob}),
 };
})();

/* ================= Synchronisieren ================= */
let syncing=null,again=false,syncT=0,lastSync=+localStorage.getItem('ht.lastSync')||0,syncErr='';
function syncLine(state,text){const e=$('#sync');e.dataset.s=state;e.querySelector('span').textContent=text}
function showSyncState(){
 if(!dbx.connected())return syncLine('off','Nur auf diesem Gerät gespeichert. Verbinde Dropbox in den Einstellungen.');
 if(syncing)return syncLine('busy','Synchronisiert mit Dropbox …');
 if(syncErr)return syncLine('err',syncErr);
 if(!lastSync)return syncLine('busy','Noch nicht synchronisiert');
 const m=Math.round((Date.now()-lastSync)/60000);
 syncLine('ok','Mit Dropbox synchronisiert '+(m<1?'gerade eben':m<60?`vor ${m} Min.`:'um '+new Date(lastSync).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})));
}
function syncSoon(ms=2000){clearTimeout(syncT);syncT=setTimeout(sync,ms)}
function sync(){
 if(!dbx.connected())return Promise.resolve();
 if(syncing){again=true;return syncing}
 if(Object.values(timers).some(Boolean)){syncSoon(1500);return Promise.resolve()}
 syncing=(async()=>{
  showSyncState();
  try{
   let ok=false;for(let i=0;i<4&&!ok;i++)ok=await syncOnce();
   syncErr='';lastSync=Date.now();localStorage.setItem('ht.lastSync',lastSync);
   prefetch();
  }catch(e){
   syncErr=e.auth?'Dropbox ist nicht mehr verbunden. Bitte in den Einstellungen neu verbinden.':!navigator.onLine?'Offline. Änderungen werden später synchronisiert.':'Synchronisieren hat nicht geklappt. Neuer Versuch folgt.';
   if(!e.auth)syncSoon(60000);
  }finally{syncing=null;showSyncState();if(settingsOpen)renderSettings();if(again){again=false;syncSoon(300)}}
 })();
 return syncing;
}
async function syncOnce(){
 let rev=null,remote=[];
 try{const m=await dbx.rpc('files/get_metadata',{path:'/tagebuch.json'});rev=m.rev;
  const r=await dbx.content('files/download',{path:'rev:'+rev});remote=(JSON.parse(await r.text()).eintraege)||[];}
 catch(e){if(!/not_found/.test(e.dbx||''))throw e}
 let changed=false,up=!rev;
 const rmap=new Map(remote.filter(x=>x&&x._id).map(x=>[x._id,x]));
 for(const [id,r] of rmap){
  const l=items.get(id);
  if(!l||(r.geaendert||0)>(l.geaendert||0)){
   if(r.geloescht&&l&&!l.geloescht)for(const f of fotoIds(l))await idb.del('fotos',f).catch(()=>{});
   await putItem(id,r.geloescht?r:norm(r));changed=true;
  }else if((l.geaendert||0)>(r.geaendert||0))up=true;
 }
 for(const id of items.keys())if(!rmap.has(id))up=true;
 if(changed)remoteChanged();
 // Fotos hochladen, die noch fehlen
 const keys=await idb.keys('fotos');
 for(const k of keys){const f=await idb.get('fotos',k);if(f&&!f.sync){await dbx.content('files/upload',{path:'/fotos/'+k+'.jpg',mode:'overwrite',mute:true},f.blob);f.sync=true;await idb.put('fotos',k,f)}}
 // gelöschte Fotos entfernen
 const del=(await meta.get('fotoDel'))||[];
 for(const k of [...del]){try{await dbx.rpc('files/delete_v2',{path:'/fotos/'+k+'.jpg'})}catch(e){if(!/not_found/.test(e.dbx||''))throw e}del.splice(del.indexOf(k),1);await meta.set('fotoDel',del)}
 if(!up)return true;
 const body=new Blob([JSON.stringify({app:'haekeltagebuch',version:2,geaendert:Date.now(),eintraege:[...items.values()]})],{type:'application/json'});
 try{await dbx.content('files/upload',{path:'/tagebuch.json',mode:rev?{'.tag':'update',update:rev}:{'.tag':'add'},autorename:false,mute:true},body)}
 catch(e){if(/conflict/.test(e.dbx||''))return false;throw e}
 // eine Sicherung pro Tag
 if((await meta.get('backupTag'))!==today()){
  try{await dbx.content('files/upload',{path:'/sicherungen/tagebuch-'+today()+'.json',mode:'overwrite',mute:true},body);await meta.set('backupTag',today())}catch{}
 }
 return true;
}
let prefetching=false;
async function prefetch(){
 if(prefetching)return;prefetching=true;
 try{const have=new Set(await idb.keys('fotos'));for(const d of live())for(const id of fotoIds(d))if(!have.has(id))await fotoURL(id)}
 finally{prefetching=false}
}
function remoteChanged(){
 renderList();
 if(openId&&!timers[openId]&&!$('#pan').contains(document.activeElement)){const v=items.get(openId);
  if(!v||v.geloescht){stack=[];openId=null;draft=null;$('#ed').classList.remove('on');document.body.style.overflow='';return}
  if(v.geaendert>draft.geaendert){draft=norm(v);delete draft._id;renderEd(true)}}
}

/* ================= Liste ================= */
let sEdit=false;
let filter='alle',q='',openId=null,draft=null,stack=[],settingsOpen=false;
const timers={};
let noteT=0;
function note(t,ms){$('#note').textContent=t||'';clearTimeout(noteT);if(t&&ms)noteT=setTimeout(()=>note(''),ms)}
function renderChips(){$('#chips').innerHTML=FILT.map(([k,l])=>`<button data-f="${k}" aria-pressed="${filter===k}">${l}</button>`).join('')}
function cover(d){
 let f=d.fotos[0]?.id;
 if(d.typ==='anleitung'){f=f||usedBy(d._id).map(p=>p.fotos[0]?.id).find(Boolean);if(!f)return `<div class="cov">${BOOK}</div>`}
 return `<div class="cov">${f?fimg(f,'loading="lazy"'):YARN}</div>`;
}
function cardMeta(d){
 if(d.typ==='anleitung'){const u=usedBy(d._id);const gs=[...new Set(u.flatMap(p=>p.garne.map(g=>[g.marke,g.garn].filter(Boolean).join(' '))).filter(Boolean))];
  return esc((u.length?u.length+(u.length>1?' Projekte':' Projekt'):'Noch kein Projekt')+(gs.length?' · '+gs.slice(0,3).join(', '):''))}
 const g=d.garne[0];const parts=[];const a=anl(d.anleitungId);if(a)parts.push('Anleitung: '+(a.name||'ohne Namen'));
 if(g)parts.push([g.marke,g.garn].filter(Boolean).join(' ')+(g.farbnr?' · '+g.farbnr:''));
 if(d.nadel)parts.push(d.nadel+' mm');
 if(d.typ==='idee'&&d.links.length)parts.push(d.links.length+(d.links.length>1?' Links':' Link'));
 return parts.map(esc).join(' · ');
}
function listCnt(d){
 if(d.typ!=='projekt'||d.status!=='aktiv'||!d.zaehler.length)return '';
 return `<div class="lc">${d.zaehler.map((z,i)=>`<div class="lcr"><button class="pm" data-lc="-1" data-id="${esc(d._id)}" data-i="${i}" aria-label="${esc(z.name)} minus">−</button><span><small>${esc(z.name)}</small><b id="lc-${esc(d._id)}-${i}">${cntOut(z)}</b></span><button class="pm" data-lc="1" data-id="${esc(d._id)}" data-i="${i}" aria-label="${esc(z.name)} plus">+</button></div>`).join('')}</div>`;
}
const lcT={};
function listCount(id,i,step){
 const v=items.get(id);if(!v||v.geloescht)return;
 const d=norm(v);const z=d.zaehler[i];if(!z)return;
 z.wert=Math.max(0,(+z.wert||0)+step);d.geaendert=Date.now();
 items.set(id,{...d,_id:id});
 const e=document.getElementById(`lc-${id}-${i}`);if(e)e.innerHTML=cntOut(z);
 if(navigator.vibrate)navigator.vibrate(15);
 clearTimeout(lcT[id]);lcT[id]=setTimeout(()=>{const x=items.get(id);putItem(id,x).then(()=>syncSoon())},500);
}
function renderList(){
 const all=live();
 const nA=all.filter(d=>d.typ==='projekt'&&d.status==='aktiv').length,nI=all.filter(d=>d.typ==='idee').length,nF=all.filter(d=>d.typ==='projekt'&&d.status==='fertig').length,nL=all.filter(d=>d.typ==='anleitung').length;
 $('#sum').textContent=loaded?`${nA} in Arbeit · ${nI} ${nI===1?'Idee':'Ideen'} · ${nF} fertig · ${nL} ${nL===1?'Anleitung':'Anleitungen'}`:'Lade deine Projekte …';
 if(!loaded)return;
 const ql=q.trim().toLowerCase();
 const hit=d=>!ql||[d.name,d.notizen,d.anleitung.text,...d.garne.flatMap(g=>[g.marke,g.garn,g.farbnr,g.farbe]),...d.links.flatMap(l=>[l.titel,l.url])].join(' ').toLowerCase().includes(ql);
 const vis=all.filter(hit).filter(d=>filter==='alle'||gkey(d)===filter);
 if(!all.length){$('#list').innerHTML=`<div class="empty"><p>Noch nichts eingetragen.</p><p>Leg ein Projekt an oder merk dir eine Idee. Unter „Einstellungen“ kannst du Dropbox verbinden oder ein Backup importieren.</p></div>`;return}
 if(!vis.length){$('#list').innerHTML=`<p class="empty">Nichts gefunden.</p>`;return}
 $('#list').innerHTML=GROUPS.map(([k,l])=>{
  const g=vis.filter(d=>gkey(d)===k).sort((a,b)=>b.geaendert-a.geaendert);
  if(!g.length)return '';
  return `<section class="grp"><h2>${l} <small>${g.length}</small></h2><div class="grid">${g.map(d=>`<div class="card"><button class="co" data-open="${esc(d._id)}">${cover(d)}<div class="cb"><h3>${esc(d.name)||'Ohne Namen'}</h3>${d.typ==='projekt'?`<span class="tag ${esc(d.status)}">${esc((STAT.find(s=>s[0]===d.status)||['',''])[1])}</span>`:''}<span class="meta">${cardMeta(d)}</span>${d.start&&d.typ==='projekt'?`<span class="meta">Begonnen ${fmtD(d.start)}${d.ende?' · fertig '+fmtD(d.ende):''}</span>`:''}</div></button>${listCnt(d)}</div>`).join('')}</div></section>`;
 }).join('');
 fillFotos($('#list'));
}

/* ================= Editor ================= */
function strukHTML(S,done,check){
 return S?`<div class="res">
   ${S.kurz?`<div class="box"><h4>${esc(S.titel||'Überblick')}</h4><p style="margin:0">${esc(S.kurz)}</p>${S.schwierigkeit?`<p class="hint">Schwierigkeit: ${esc(S.schwierigkeit)}</p>`:''}${S.groesse?`<p class="hint">Größe: ${esc(S.groesse)}</p>`:''}</div>`:''}
   ${(S.material||[]).length?`<div class="box"><h4>Material</h4><ul>${S.material.map(m=>`<li>${esc(m)}</li>`).join('')}</ul></div>`:''}
   ${(S.maschen||[]).length?`<div class="box"><h4>Maschen und Abkürzungen</h4><table class="mt">${S.maschen.map(m=>`<tr><td>${esc(m.abk)}</td><td><b>${esc(m.name)}</b>${m.erklaerung?'<br>'+esc(m.erklaerung):''}</td></tr>`).join('')}</table></div>`:''}
   ${(S.schritte||[]).length?`<div><h4>Schritte ${check?`<small class="hint">${S.schritte.filter((s,i)=>done.has(s.id||('s'+i))).length} von ${S.schritte.length} erledigt</small>`:''}</h4><div class="steps">${S.schritte.map((s,i)=>{const sid=s.id||('s'+i);return check?`<label class="${done.has(sid)?'done':''}"><input type="checkbox" data-step="${esc(sid)}" ${done.has(sid)?'checked':''}><span><b>${esc(s.titel||('Schritt '+(i+1)))}</b>${esc(s.text)}</span></label>`:`<div class="box"><b>${esc(s.titel||('Schritt '+(i+1)))}</b><span>${esc(s.text)}</span></div>`}).join('')}</div></div>`:''}
   ${(S.hinweise||[]).length?`<div class="box"><h4>Hinweise</h4><ul>${S.hinweise.map(m=>`<li>${esc(m)}</li>`).join('')}</ul></div>`:''}
  </div>`:'';
}
const LISTS={material:['Material','+ Material','z. B. Häkelnadel 5,5 mm'],maschen:['Maschen und Abkürzungen','+ Masche'],schritte:['Schritte','+ Schritt'],hinweise:['Hinweise und eigene Änderungen','+ Hinweis','z. B. statt Popcornmasche 2 Stb zusammen']};
function ctl(l,i,n){return `<div class="btns ctl"><button class="x" data-act="sUp" data-l="${l}" data-i="${i}" ${i===0?'disabled':''} aria-label="Nach oben">↑</button><button class="x" data-act="sDown" data-l="${l}" data-i="${i}" ${i===n-1?'disabled':''} aria-label="Nach unten">↓</button>${l==='schritte'?`<button class="x" data-act="sIns" data-l="${l}" data-i="${i}">+ Schritt danach</button>`:''}<button class="x" data-act="sDel" data-l="${l}" data-i="${i}" aria-label="Entfernen">✕</button></div>`}
function strukEdit(S){
 if(!S)return `<div class="box"><p class="hint">Du kannst die Anleitung gliedern: Material, Maschen, Schritte zum Abhaken und eigene Hinweise. Jedes Projekt mit dieser Anleitung kann die Schritte dann abhaken.</p><button class="ai" data-act="sNew">Gliederung anlegen</button></div>`;
 const k=(p,v,ph='',ta=false,rows=3)=>ta?`<textarea data-k="anleitung.struktur.${p}" rows="${rows}" placeholder="${esc(ph)}">${esc(v)}</textarea>`:`<input data-k="anleitung.struktur.${p}" value="${esc(v)}" placeholder="${esc(ph)}">`;
 const simple=l=>`<div class="sub"><h4>${LISTS[l][0]}</h4>${S[l].map((m,i)=>`<div class="li">${k(l+'.'+i,m,LISTS[l][2],true,2)}${ctl(l,i,S[l].length)}</div>`).join('')}<button data-act="sAdd" data-l="${l}">${LISTS[l][1]}</button></div>`;
 return `<div class="res sedit">
  <div class="box"><h4>Überblick</h4><label>Kurzbeschreibung${k('kurz',S.kurz,'Was entsteht, wie ist es aufgebaut?',true,3)}</label>
   <div class="row"><label>Schwierigkeit${k('schwierigkeit',S.schwierigkeit,'z. B. Anfänger')}</label><label>Größe${k('groesse',S.groesse,'z. B. nach Maß')}</label></div></div>
  ${simple('material')}
  <div class="sub"><h4>${LISTS.maschen[0]}</h4>${S.maschen.map((m,i)=>`<div class="box"><div class="row"><label>Abkürzung${k('maschen.'+i+'.abk',m.abk,'z. B. Stb')}</label><label>Name${k('maschen.'+i+'.name',m.name,'z. B. Stäbchen')}</label></div><label>Erklärung${k('maschen.'+i+'.erklaerung',m.erklaerung,'Wie man sie häkelt',true,2)}</label>${ctl('maschen',i,S.maschen.length)}</div>`).join('')}<button data-act="sAdd" data-l="maschen">${LISTS.maschen[1]}</button></div>
  <div class="sub"><h4>${LISTS.schritte[0]}</h4>${S.schritte.map((m,i)=>`<div class="box"><label>Schritt ${i+1}${k('schritte.'+i+'.titel',m.titel,'z. B. Runde 3')}</label>${k('schritte.'+i+'.text',m.text,'Was genau zu tun ist',true,Math.min(10,Math.max(3,Math.ceil(m.text.length/45))))}${ctl('schritte',i,S.schritte.length)}</div>`).join('')}<button data-act="sAdd" data-l="schritte">${LISTS.schritte[1]}</button></div>
  ${simple('hinweise')}
  <div class="btns"><button class="ai" data-act="sDone">Fertig mit Bearbeiten</button><button class="danger" data-act="sRm">Gliederung entfernen</button></div>
 </div>`;
}
function cntOut(z){return `${esc(z.wert)}${z.ziel?`<small> / ${esc(z.ziel)}</small>`:''}`}
function progHTML(z){const t=parseFloat(String(z.ziel).replace(',','.'));return t>0?`<div class="prog" aria-hidden="true"><i style="width:${Math.min(100,z.wert/t*100)}%"></i></div>`:''}
function edHTML(d){
 const P=d.typ==='projekt',L=d.typ==='anleitung';const A=d.anleitung,S=A.struktur;
 const kind=P?'Projekt':L?'Anleitung':'Idee';
 const garne=d.garne.map((g,i)=>`<div class="box"><div class="row">
   <label>Marke<input data-k="garne.${i}.marke" value="${esc(g.marke)}" placeholder="z. B. Wollbiene"></label>
   <label>Garn<input data-k="garne.${i}.garn" value="${esc(g.garn)}" placeholder="z. B. Moonlight Batik"></label>
   <label>Farbnummer<input data-k="garne.${i}.farbnr" value="${esc(g.farbnr)}" placeholder="z. B. 3070"></label>
   <label>Farbe<input data-k="garne.${i}.farbe" value="${esc(g.farbe)}" placeholder="z. B. gelb/grün/blau"></label>
   <label>Menge<input data-k="garne.${i}.menge" value="${esc(g.menge)}" placeholder="z. B. 4 Knäuel"></label>
  </div><div class="btns" style="justify-content:flex-end"><button class="x" data-act="mvGarn" data-i="${i}">In anderes Projekt verschieben</button><button class="x" data-act="delGarn" data-i="${i}">Garn entfernen</button></div></div>`).join('');
 const links=d.links.map((l,i)=>`<div class="box"><div class="lk">${safeUrl(l.url)?`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titel||l.url)}</a>`:`<span>${esc(l.titel||l.url)}</span>`}<button class="x" data-act="delLink" data-i="${i}">Entfernen</button></div>
   <div class="row"><label>Titel<input data-k="links.${i}.titel" value="${esc(l.titel)}" placeholder="Wie heißt die Anleitung?"></label><label>Link<input data-k="links.${i}.url" value="${esc(l.url)}" inputmode="url" placeholder="https://…"></label></div></div>`).join('');
 const zz=d.zaehler.map((z,i)=>`<div class="box">
   <div class="cnt"><button class="pm" data-act="dec" data-i="${i}" aria-label="Minus">−</button><output id="z${i}">${cntOut(z)}</output><button class="pm" data-act="inc" data-i="${i}" aria-label="Plus">+</button></div>
   <span id="p${i}">${progHTML(z)}</span>
   <div class="cset"><label>Name<input data-k="zaehler.${i}.name" value="${esc(z.name)}"></label><label>Ziel<input data-k="zaehler.${i}.ziel" data-z="${i}" value="${esc(z.ziel)}" inputmode="numeric" placeholder="z. B. 40"></label><button class="x" data-act="delZ" data-i="${i}" aria-label="Zähler entfernen">✕</button></div>
  </div>`).join('');
 const fotos=d.fotos.map((f,i)=>`<figure>${fimg(f.id,`data-act="view" data-i="${i}"`)}<button class="x" data-act="delFoto" data-i="${i}" aria-label="Foto entfernen">✕</button><button class="x mv" data-act="mvFoto" data-i="${i}">Verschieben</button></figure>`).join('');
 const abild=A.bilder.map((f,i)=>`<figure>${fimg(f.id,`data-act="viewA" data-i="${i}"`)}<button class="x" data-act="delABild" data-i="${i}" aria-label="Bild entfernen">✕</button></figure>`).join('');
 const head=`<div class="eh"><button data-act="close">← Zurück</button><span id="sv">Gespeichert</span></div>`;
 const name=`<label>${P?'Projektname':L?'Name der Anleitung':'Idee'}<input class="big" data-k="name" value="${esc(d.name)}" placeholder="${P?'z. B. Granny-Square-Tasche':L?'z. B. Einfacher Stäbchenschal':'z. B. Kissen mit Blumenmuster'}"></label>`;
 const fotoSec=`<section class="sec"><h3>${L?'Beispielfotos':'Fotos'} <span class="up">+ Fotos<input type="file" accept="image/*" multiple data-up="fotos" aria-label="Fotos hinzufügen"></span></h3>
   ${fotos?`<div class="ph">${fotos}</div>`:'<p class="hint">Am Handy kannst du hier direkt ein Foto machen oder aus der Galerie wählen.</p>'}<p class="hint" id="upS"></p></section>`;
 const linkSec=`<section class="sec"><h3>Links <button data-act="addLink">+ Link</button></h3>${links||`<p class="hint">${L?'Link zur Original-Anleitung oder zum Video.':'Füge Links zu Anleitungen, Videos oder Inspiration hinzu.'}</p>`}</section>`;
 const noteSec=`<section class="sec"><h3>Notizen</h3><textarea data-k="notizen" rows="5" placeholder="${L?'Was du an der Anleitung änderst, Tipps für das nächste Mal …':'Maschenzahl, Änderungen, Gedanken …'}">${esc(d.notizen)}</textarea></section>`;
 const del=`<button class="danger" data-act="del">${kind} löschen</button>`;
 if(L){
  const u=usedBy(openId).sort((a,b)=>(b.start||'').localeCompare(a.start||''));
  const rows=u.map(p=>{const g=p.garne.map(g=>[g.marke,g.garn,g.farbnr,g.farbe].filter(Boolean).join(' ')).filter(Boolean).join(' + ');
   return `<button class="pr" data-act="openP" data-id="${esc(p._id)}">${p.fotos[0]?fimg(p.fotos[0].id):`<span class="pi">${YARN.replace(/70/g,'40')}</span>`}<span><b>${esc(p.name)||'Ohne Namen'}</b><small>${esc([p.typ==='idee'?'Idee':(STAT.find(s=>s[0]===p.status)||['',''])[1],g,p.nadel?p.nadel+' mm':'',p.start?fmtD(p.start):''].filter(Boolean).join(' · '))}</small></span></button>`}).join('');
  if(d.gesperrt){
   const ro=t=>esc(t).replace(/\n/g,'<br>');
   const lk=d.links.filter(l=>l.url||l.titel).map(l=>`<li>${safeUrl(l.url)?`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.titel||l.url)}</a>`:esc(l.titel||l.url)}</li>`).join('');
   const fl=(list,act)=>list.map((f,i)=>`<figure>${fimg(f.id,`data-act="${act}" data-i="${i}"`)}</figure>`).join('');
   return `${head}<div class="eb">
  <section class="sec"><h2 style="font-size:28px">${esc(d.name)||'Ohne Namen'}</h2>
   <div class="box"><p class="hint">🔒 Diese Anleitung ist gesperrt und kann nicht verändert werden.</p><div class="btns"><button data-act="unlock">Entsperren</button><button data-act="dupA">Kopie für eigene Version anlegen</button></div></div></section>
  <section class="sec"><h3>Projekte mit dieser Anleitung <button data-act="newPfromA">+ Projekt</button></h3>${rows||'<p class="hint">Noch kein Projekt.</p>'}</section>
  <section class="sec"><h3>Anleitung</h3>${A.text?`<div class="box">${ro(A.text)}</div>`:''}
   ${A.bilder.length?`<div class="ph">${fl(A.bilder,'viewA')}</div>`:''}
   ${S?strukHTML(S,new Set(),false):''}</section>
  ${lk?`<section class="sec"><h3>Links</h3><ul>${lk}</ul></section>`:''}
  ${d.fotos.length?`<section class="sec"><h3>Beispielfotos</h3><div class="ph">${fl(d.fotos,'view')}</div></section>`:''}
  ${d.notizen?`<section class="sec"><h3>Notizen</h3><div class="box">${ro(d.notizen)}</div></section>`:''}
 </div>`;
  }
  return `${head}<div class="eb">
  <section class="sec">${name}<div class="btns"><button data-act="lock">🔒 Bearbeitung sperren</button><button data-act="dupA">Kopie für eigene Version anlegen</button></div><p class="hint">Die Kopie bekommt Text, Gliederung, Bilder und Links. Dort kannst du deine Abwandlungen eintragen, das Original bleibt unverändert.</p></section>
  <section class="sec"><h3>Projekte mit dieser Anleitung <button data-act="newPfromA">+ Projekt</button></h3>${rows||'<p class="hint">Noch kein Projekt. Leg eins an, zum Beispiel für jedes Garn, mit dem du die Anleitung häkelst.</p>'}</section>
  <section class="sec"><h3>Anleitung</h3>
   <label>Anleitungstext<textarea data-k="anleitung.text" rows="8" placeholder="Kopiere den Text der Anleitung hier hinein.">${esc(A.text)}</textarea></label>
   <div class="btns"><span class="up">+ Bilder der Anleitung<input type="file" accept="image/*" multiple data-up="abild" aria-label="Bilder der Anleitung hinzufügen"></span></div>
   ${abild?`<div class="ph">${abild}</div>`:''}
   <div class="box"><h4 style="margin:0;font:600 17px Fredoka,sans-serif">Mit Claude gliedern</h4>
    <p class="hint">1. „In Claude öffnen“ kopiert deinen Auftrag samt Anleitungstext und öffnet Claude. Steht der Text dort nicht schon drin, einfach einfügen und abschicken. 2. Claudes Antwort (den Block am Ende) kopieren und hier mit „Antwort einfügen“ übernehmen.</p>
    <div class="btns"><button class="ai" data-act="cOpen">In Claude öffnen</button><button data-act="cPaste">Antwort einfügen</button></div></div>
   ${S&&!sEdit?`<div class="btns"><button class="ai" data-act="sEdit">Gliederung bearbeiten (Material, Maschen, Schritte)</button></div>${strukHTML(S,new Set(),false)}<div class="btns"><button data-act="sEdit">Gliederung bearbeiten</button></div>`:(S?'<div class="btns"><button class="ai" data-act="sDone">Fertig mit Bearbeiten</button></div>':'')+strukEdit(S)}
  </section>
  ${linkSec}${fotoSec}${noteSec}${del}</div>`;
 }
 const a=anl(d.anleitungId);const alle=live().filter(x=>x.typ==='anleitung').sort((x,y)=>(x.name||'').localeCompare(y.name||''));
 const others=a?usedBy(a._id).filter(p=>p._id!==openId):[];
 const legacy=!a&&(A.text||A.bilder.length||S);
 const anlSec=`<section class="sec"><h3>Anleitung</h3>
   <label>Verknüpfte Anleitung<select data-sel="anl"><option value="">Keine Anleitung</option>${alle.map(x=>`<option value="${esc(x._id)}" ${x._id===d.anleitungId?'selected':''}>${esc(x.name||'Ohne Namen')}</option>`).join('')}<option value="__new">+ Neue Anleitung anlegen</option></select></label>
   ${a?`<div class="btns"><button data-act="openA">Anleitung öffnen</button>${others.length?`<span class="hint">Auch genutzt in: ${others.map(p=>esc(p.name||'ohne Namen')).join(', ')}</span>`:''}</div>
    ${a.anleitung.struktur?strukHTML(normS(a.anleitung.struktur),doneSet(A,normS(a.anleitung.struktur)),P):''}`:''}
   ${legacy?`<div class="box"><p class="hint">Dieses ${kind} hat eine eigene Anleitung gespeichert. Mach daraus eine eigene Anleitung, dann kannst du sie mit weiteren Projekten teilen.</p><button class="ai" data-act="convA">Als eigene Anleitung speichern</button></div>${(S?strukHTML(S,doneSet(A,S),P):'')}`:''}
   ${!a&&!legacy?`<p class="hint">Wähle eine gespeicherte Anleitung oder leg eine neue an. Mehrere Projekte können dieselbe Anleitung nutzen, jedes mit eigenem Garn und eigenem Fortschritt.</p>
   <div class="box"><h4 style="margin:0;font:600 17px Fredoka,sans-serif">Mit Claude eine Anleitung schreiben</h4>
    <p class="hint">„In Claude öffnen“ schickt Name, Notizen, Garn, Nadel, Zähler und Links mit. Erzähl Claude dort, was du vorhast. Den Block am Ende von Claudes Antwort kopierst du und übernimmst ihn mit „Antwort einfügen“. Daraus wird eine neue Anleitung, die mit diesem ${kind} verknüpft ist.</p>
    <div class="btns"><button class="ai" data-act="cOpen">In Claude öffnen</button><button data-act="cPaste">Antwort einfügen</button></div></div>`:''}
  </section>`;
 return `${head}<div class="eb">
  <section class="sec">${name}
   ${P?`<div class="st">${STAT.map(([k,l])=>`<button data-act="stat" data-v="${k}" aria-pressed="${d.status===k}">${l}</button>`).join('')}</div>
   <div class="row"><label>Begonnen<input type="date" data-k="start" value="${esc(d.start)}"></label><label>Fertig<input type="date" data-k="ende" value="${esc(d.ende)}"></label><label>Nadel (mm)<input data-k="nadel" value="${esc(d.nadel)}" inputmode="decimal" placeholder="3,5"></label></div>`
   :`<button class="ai" data-act="toP">Daraus ein Projekt machen</button>`}
  </section>
  ${P?`<section class="sec"><h3>Zähler <button data-act="addZ">+ Zähler</button></h3>${zz||'<p class="hint">Kein Zähler.</p>'}</section>`:''}
  ${anlSec}
  ${P?`<section class="sec"><h3>Garn <button data-act="addGarn">+ Garn</button></h3>${garne||'<p class="hint">Noch kein Garn eingetragen.</p>'}</section>`:''}
  ${fotoSec}${linkSec}${noteSec}${del}
 </div>`;
}
function renderEd(keepScroll){
 const pan=$('#pan');const st=pan.scrollTop;
 pan.innerHTML=edHTML(draft);
 if(keepScroll)pan.scrollTop=st;
 fillFotos(pan);
}
function showPanel(){$('#ed').classList.add('on');document.body.style.overflow='hidden';if(history.state?.ht!=='ed')history.pushState({ht:'ed'},'')}
function hidePanel(){$('#ed').classList.remove('on');document.body.style.overflow=''}
function go(id,focusName){if(openId){saveNow();stack.push(openId)}openEd(id,focusName)}
function openEd(id,focusName){
 const d=items.get(id);if(!d||d.geloescht)return;
 if(openId&&openId!==id&&timers[openId])saveNow();
 settingsOpen=false;if(openId!==id)sEdit=false;openId=id;draft=norm(d);delete draft._id;
 showPanel();$('#pan').scrollTop=0;renderEd();
 if(focusName)$('#pan [data-k=name]')?.focus();
}
function closeEd(fromHistory){
 if(settingsOpen){settingsOpen=false;hidePanel();if(!fromHistory&&history.state?.ht==='ed')history.back();return}
 if(openId&&timers[openId])saveNow();
 const back=stack.pop();if(back&&items.has(back)&&!items.get(back).geloescht){openEd(back);return}
 stack=[];openId=null;draft=null;hidePanel();renderList();
 if(!fromHistory&&history.state?.ht==='ed')history.back();
}
function setPath(o,path,v){const ks=path.split('.');let c=o;for(let i=0;i<ks.length-1;i++)c=c[ks[i]];c[ks.at(-1)]=v}
function sv(t){const e=$('#sv');if(e)e.textContent=t}

/* ---------- Speichern ---------- */
function queue(){if(!openId)return;sv('Speichert …');clearTimeout(timers[openId]);const id=openId;timers[id]=setTimeout(()=>{timers[id]=0;flush(id)},600)}
function flush(id){
 if(id!==openId||!draft)return;
 const data=JSON.parse(JSON.stringify(draft));data.geaendert=Date.now();draft.geaendert=data.geaendert;
 putItem(id,data).then(()=>{if(openId===id&&!timers[id])sv('Gespeichert');syncSoon()},()=>{sv('Nicht gespeichert');note('Speichern hat nicht geklappt. Ist der Speicher des Geräts voll?')});
}
function saveNow(){if(!openId)return;clearTimeout(timers[openId]);timers[openId]=0;flush(openId)}
function create(typ,extra,nested){
 const id=rid('e');const d=norm({...blank(typ),...(extra||{})});
 putItem(id,d).then(()=>syncSoon());
 if(nested)go(id,true);else{stack=[];openEd(id,true)}
 return id;
}
async function removeItem(id){
 const d=items.get(id);if(!d)return;
 for(const f of fotoIds(d))await dropFoto(f);
 await putItem(id,{geloescht:true,geaendert:Date.now()});syncSoon(300);
}

/* ---------- Claude (ohne API-Schlüssel) ---------- */
const CPROMPT=`Du bist eine erfahrene Häkellehrerin. Lies die folgende Häkelanleitung (eventuell auf Englisch oder mit US-Abkürzungen) und gliedere sie auf DEUTSCH. Fasse gleiche Runden zusammen (z. B. "Runde 5 bis 12"), erfinde nichts, nutze deutsche Abkürzungen (Lm, Km, fM, hStb, Stb, DStb, M, Rd, R). Wenn ich dir Bilder oder einen Link gebe, nutze sie mit.
Antworte zuerst kurz in normalem Text, und gib GANZ AM ENDE einen einzigen Codeblock mit JSON in genau diesem Format aus (ich kopiere ihn in meine Häkeltagebuch-App):
{"titel":"kurzer Name","kurz":"2-3 Sätze, was entsteht und wie es aufgebaut ist","schwierigkeit":"Anfänger|Mittel|Fortgeschritten oder leer","groesse":"Maße oder leer","material":["Garn mit Menge","Nadelstärke","Sonstiges"],"maschen":[{"abk":"fM","name":"feste Masche","erklaerung":"kurz, wie man sie häkelt; bei US/UK-Abkürzungen die Entsprechung nennen"}],"schritte":[{"titel":"Runde 1 oder Abschnitt","text":"klare Anweisung"}],"hinweise":["Tipps, Maschenprobe, Varianten"]}
Wenn ich später Änderungen möchte, gib wieder den vollständigen Codeblock aus.`;
async function claudeOpen(){
 saveNow();const d=draft;
 const lk=d.links.filter(l=>l.url).map(l=>'- '+[l.titel,l.url].filter(Boolean).join(': ')).join('\n');
 const S=d.anleitung.struktur;let txt;
 if(d.typ==='anleitung')txt=CPROMPT+`\n\nName: ${d.name||''}\n${lk?'Links:\n'+lk+'\n':''}${d.notizen?'Meine Notizen:\n'+d.notizen+'\n':''}\nANLEITUNG:\n${d.anleitung.text||'(noch kein Text – ich beschreibe sie dir gleich oder schicke Bilder)'}${S?'\n\nBISHERIGE GLIEDERUNG (bitte als Grundlage nehmen):\n'+JSON.stringify(S):''}`;
 else{
  const g=d.garne.map(g=>'- '+[g.marke,g.garn,g.farbnr&&('Farbe '+g.farbnr),g.farbe,g.menge].filter(Boolean).join(', ')).join('\n');
  const z=d.zaehler.map(z=>'- '+z.name+': '+z.wert+(z.ziel?' von '+z.ziel:'')).join('\n');
  txt=CPROMPT.replace('Lies die folgende Häkelanleitung (eventuell auf Englisch oder mit US-Abkürzungen) und gliedere sie auf DEUTSCH.','Hilf mir, für mein Projekt eine Häkelanleitung auf DEUTSCH zu schreiben. Frag nach, wenn dir etwas fehlt, und gib die Anleitung dann gegliedert aus.')
   +`\n\nPROJEKT: ${d.name||'(ohne Namen)'}${d.typ==='idee'?' (Idee)':''}\n${d.nadel?'Nadel: '+d.nadel+' mm\n':''}${g?'Garn:\n'+g+'\n':''}${z?'Zähler:\n'+z+'\n':''}${lk?'Links:\n'+lk+'\n':''}${d.notizen?'Meine Notizen:\n'+d.notizen+'\n':''}`;
 }
 let copied=false;try{await navigator.clipboard.writeText(txt);copied=true}catch{}
 const url='https://claude.ai/new'+(txt.length<6000?'?q='+encodeURIComponent(txt):'');
 window.open(url,'_blank','noopener');
 note(copied?'Auftrag kopiert. Falls er in Claude nicht schon drinsteht: ins Eingabefeld tippen, Einfügen, abschicken.':'Claude wird geöffnet.',9000);
}
function parseClaude(t){
 const m=String(t).match(/```(?:json)?\s*([\s\S]*?)```/g);let raw=m?m[m.length-1].replace(/```(?:json)?/g,''):t;
 raw=raw.slice(raw.indexOf('{'),raw.lastIndexOf('}')+1);
 const v=JSON.parse(raw);if(!v||typeof v!=='object'||!(v.schritte||v.material||v.kurz))throw new Error('kein Format');
 return normS({...v,schritte:(Array.isArray(v.schritte)?v.schritte:[]).map(x=>({...x,id:rid('s')}))});
}
function claudePaste(){
 const id=openId;
 $('#dlb').innerHTML=`<h3>Antwort von Claude einfügen</h3><p class="hint">Kopiere in Claude den Codeblock am Ende der Antwort (oder die ganze Antwort) und füge ihn hier ein.</p><textarea id="cIn" rows="8" placeholder="Hier einfügen"></textarea><p class="hint" id="cErr"></p><div><button id="dN">Abbrechen</button>${navigator.clipboard?.readText?'<button id="cClip">Aus Zwischenablage</button>':''}<button id="dY" class="ai">Übernehmen</button></div>`;
 $('#dlg').classList.add('on');$('#dN').onclick=()=>$('#dlg').classList.remove('on');
 const cc=$('#cClip');if(cc)cc.onclick=async()=>{try{$('#cIn').value=await navigator.clipboard.readText()}catch{$('#cErr').textContent='Zwischenablage nicht lesbar. Bitte lang ins Feld tippen und „Einfügen“ wählen.'}};
 $('#dY').onclick=()=>{
  let S;try{S=parseClaude($('#cIn').value)}catch{$('#cErr').textContent='Darin habe ich keine Gliederung gefunden. Kopiere bitte den Codeblock am Ende von Claudes Antwort.';return}
  $('#dlg').classList.remove('on');if(openId!==id||!draft)return;
  if(draft.typ!=='anleitung'){
   saveNow();const pid=openId;const nid=rid('e');
   putItem(nid,norm({...blank('anleitung'),name:S.titel||('Anleitung für '+(draft.name||'mein Projekt')),anleitung:{text:'',bilder:[],struktur:S,erledigt:[],erledigtIds:[]}})).then(()=>{
    if(openId!==pid||!draft)return;draft.anleitungId=nid;draft.anleitung.erledigtIds=[];renderEd(true);saveNow();note('Neue Anleitung angelegt und verknüpft.',5000)});
   return;
  }
  const apply=()=>{draft.anleitung.struktur=S;if(!draft.name&&S.titel)draft.name=S.titel;sEdit=false;renderEd(true);saveNow();note('Gliederung übernommen.',4000)};
  if(draft.anleitung.struktur)ask('<h3>Gliederung ersetzen?</h3><p>Die bisherige Gliederung wird durch Claudes neue Fassung ersetzt. Abgehakte Schritte in Projekten werden dabei zurückgesetzt.</p>','Ersetzen',apply);else apply();
 };
 $('#cIn').focus();
}

/* ---------- Anleitung kopieren ---------- */
async function copyFotos(list){
 const out=[];
 for(const f of list){await fotoURL(f.id);const r=await idb.get('fotos',f.id);if(r)out.push({id:await storeFoto(r.blob,false)})}
 return out;
}
async function dupAnleitung(){
 saveNow();const src=JSON.parse(JSON.stringify(draft));
 note('Kopie wird angelegt …');
 const S=src.anleitung.struktur;
 if(S)S.schritte=S.schritte.map(x=>({...x,id:rid('s')}));
 const d=norm({...src,gesperrt:false,name:(src.name||'Anleitung')+' (meine Version)',fotos:await copyFotos(src.fotos),
  anleitung:{text:src.anleitung.text,bilder:await copyFotos(src.anleitung.bilder),struktur:S,erledigt:[],erledigtIds:[]},
  notizen:src.notizen,erstellt:Date.now(),geaendert:Date.now()});
 const id=rid('e');await putItem(id,d);syncSoon();
 note('Kopie angelegt. Du bearbeitest jetzt deine eigene Version.',5000);
 stack=[];openEd(id,true);
}

/* ---------- Fotos hinzufügen ---------- */
async function addFotos(files,where){
 const id=openId;const arr=[...files];let n=0;const s=$('#upS');
 for(const f of arr){
  if(s)s.textContent=`Speichere Bild ${++n} von ${arr.length} …`;
  try{const b=await resize(f);const fid=await storeFoto(b,false);if(openId!==id)return;(where==='abild'?draft.anleitung.bilder:draft.fotos).push({id:fid});renderEd(true);saveNow()}
  catch{const s2=$('#upS');if(s2)s2.textContent='Das Bild konnte nicht gespeichert werden.'}
 }
}

/* ================= Dialoge ================= */
function ask(html,okL,fn){
 $('#dlb').innerHTML=html+`<div><button id="dN">Abbrechen</button><button id="dY" class="ai">${okL}</button></div>`;
 $('#dlg').classList.add('on');$('#dN').onclick=()=>$('#dlg').classList.remove('on');
 $('#dY').onclick=()=>{$('#dlg').classList.remove('on');fn()};$('#dY').focus();
}
let lbCtx=null; // {list,i} wenn das Foto bearbeitet werden darf
async function show(id,ctx){const u=await fotoURL(id);if(!u)return note('Dieses Foto ist auf diesem Gerät noch nicht verfügbar.',4000);lbCtx=ctx||null;$('#lbCrop').hidden=!lbCtx;$('#lb img').src=u;$('#lb').classList.add('on')}

/* ================= Zuschneiden ================= */
const crop=(()=>{
 const ASP=[['frei','Frei',0],['q','Quadrat',1],['43','4:3 quer',4/3],['34','3:4 hoch',3/4]];
 let src=null,img=null,rot=0,asp=0,r={x:0,y:0,w:0,h:0},sc=1,ox=0,oy=0,done=null,drag=null;
 const can=$('#cCan'),box=$('#cBox'),stage=$('#cStage');
 function build(){ // gedrehtes Bild in Arbeitsfläche
  const w=img.naturalWidth,h=img.naturalHeight,sw=rot%180?h:w,sh=rot%180?w:h;
  src=document.createElement('canvas');src.width=sw;src.height=sh;const c=src.getContext('2d');
  c.translate(sw/2,sh/2);c.rotate(rot*Math.PI/180);c.drawImage(img,-w/2,-h/2);
  can.width=sw;can.height=sh;can.getContext('2d').drawImage(src,0,0);
  setAsp(asp);
 }
 function layout(){
  const W=stage.clientWidth,H=stage.clientHeight;sc=Math.min(W/src.width,H/src.height);
  const cw=src.width*sc,ch=src.height*sc;ox=(W-cw)/2;oy=(H-ch)/2;
  Object.assign(can.style,{width:cw+'px',height:ch+'px',left:ox+'px',top:oy+'px'});draw();
 }
 function draw(){Object.assign(box.style,{left:ox+r.x*sc+'px',top:oy+r.y*sc+'px',width:r.w*sc+'px',height:r.h*sc+'px'})}
 function setAsp(a){
  asp=a;const W=src.width,H=src.height;
  if(!a)r={x:0,y:0,w:W,h:H};else{let w=W,h=w/a;if(h>H){h=H;w=h*a}r={x:(W-w)/2,y:(H-h)/2,w,h}}
  $('#cAsp').innerHTML=ASP.map(([k,l,v])=>`<button data-a="${v}" aria-pressed="${v===asp}">${l}</button>`).join('');
  layout();
 }
 function move(e){
  if(!drag)return;e.preventDefault();
  const dx=(e.clientX-drag.x)/sc,dy=(e.clientY-drag.y)/sc,s=drag.r,W=src.width,H=src.height,M=Math.max(40,Math.min(W,H)*.06);
  if(drag.h==='move'){r={...s,x:Math.min(Math.max(0,s.x+dx),W-s.w),y:Math.min(Math.max(0,s.y+dy),H-s.h)};return draw()}
  const L=drag.h.includes('w'),T=drag.h.includes('n');
  const ax=L?s.x+s.w:s.x,ay=T?s.y+s.h:s.y; // fester Gegenpunkt
  let w=Math.max(M,(L?-1:1)*((L?s.x:s.x+s.w)+dx-ax)),h=Math.max(M,(T?-1:1)*((T?s.y:s.y+s.h)+dy-ay));
  const maxW=L?ax:W-ax,maxH=T?ay:H-ay;
  if(asp){if(Math.abs(dx)>Math.abs(dy))h=w/asp;else w=h*asp;if(w>maxW){w=maxW;h=w/asp}if(h>maxH){h=maxH;w=h*asp}}
  else{w=Math.min(w,maxW);h=Math.min(h,maxH)}
  r={x:L?ax-w:ax,y:T?ay-h:ay,w,h};draw();
 }
 box.addEventListener('pointerdown',e=>{e.preventDefault();box.setPointerCapture(e.pointerId);drag={h:e.target.dataset.h||'move',x:e.clientX,y:e.clientY,r:{...r}}});
 box.addEventListener('pointermove',move);
 box.addEventListener('pointerup',()=>drag=null);box.addEventListener('pointercancel',()=>drag=null);
 $('#cAsp').addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b)setAsp(+b.dataset.a)});
 $('#cR').onclick=()=>{rot=(rot+90)%360;build()};
 $('#cX').onclick=()=>close(null);
 $('#cOk').onclick=()=>{
  const o=document.createElement('canvas');o.width=Math.round(r.w);o.height=Math.round(r.h);
  o.getContext('2d').drawImage(src,r.x,r.y,r.w,r.h,0,0,o.width,o.height);
  o.toBlob(b=>close(b),'image/jpeg',.88);
 };
 addEventListener('resize',()=>{if($('#crop').classList.contains('on'))layout()});
 function close(b){$('#crop').classList.remove('on');const d=done;done=null;img=null;src=null;d?.(b)}
 return{open(url){return new Promise(res=>{done=res;rot=0;asp=0;img=new Image();img.onload=()=>{$('#crop').classList.add('on');requestAnimationFrame(build)};img.src=url})}};
})();
$('#lbCrop').onclick=async e=>{
 e.stopPropagation();const ctx=lbCtx;if(!ctx||!draft)return;const f=ctx.list[ctx.i];$('#lb').classList.remove('on');
 const b=await crop.open(await fotoURL(f.id));if(!b||!draft||ctx.id!==openId)return;
 const nid=await storeFoto(b,false);ctx.list[ctx.i]={id:nid};renderEd(true);saveNow();dropFoto(f.id);note('Foto zugeschnitten.',3000);
};

/* ================= Einstellungen ================= */
function renderSettings(){
 const c=dbx.connected(),k=dbx.key();
 $('#pan').innerHTML=`<div class="eh"><button data-act="close">← Zurück</button><span></span></div><div class="eb">
  <h2>Einstellungen</h2>
  <section class="sec"><h3>Dropbox</h3>
   ${c?`<p class="hint">Verbunden. Deine Einträge liegen in deiner Dropbox im Ordner <b>Apps › ${'Häkeltagebuch'}</b> (bzw. wie du die Dropbox-App genannt hast). Jedes Gerät, das du verbindest, sieht dieselben Daten.</p>
    <p class="hint">${esc($('#sync span').textContent)}</p>
    <div class="btns"><button class="ai" data-set="sync" ${syncing?'disabled':''}>Jetzt synchronisieren</button><button data-set="disc">Dropbox trennen</button></div>`
   :`<p class="hint">Verbinde Dropbox, damit deine Einträge und Fotos auf allen Geräten gleich sind und gesichert werden. Ohne Dropbox bleibt alles nur auf diesem Gerät.</p>
    ${window.HT_CONFIG?.dropboxAppKey?'':`<label>App-Schlüssel (App key) deiner Dropbox-App<input id="akey" value="${esc(k)}" autocomplete="off" spellcheck="false" placeholder="z. B. abcd1234efgh567"></label>`}
    <div class="btns"><button class="ai" data-set="conn">Mit Dropbox verbinden</button></div>
    <details><summary class="hint">Dropbox-App einrichten (einmalig)</summary>
     <ol class="steps-s hint"><li>Öffne <a href="https://www.dropbox.com/developers/apps/create" target="_blank" rel="noopener">dropbox.com/developers/apps</a> und wähle „Scoped access“ und „App folder“. Gib einen Namen ein, z. B. „Miras Häkeltagebuch“.</li>
     <li>Unter „Permissions“: <b>files.content.write</b> und <b>files.content.read</b> anhaken, „Submit“.</li>
     <li>Unter „Settings“ bei „Redirect URIs“ diese Adresse eintragen: <code>${esc(dbx.redirect())}</code></li>
     <li>Den „App key“ kopieren und oben einfügen.</li></ol></details>`}
  </section>
  <section class="sec"><h3>Sicherung</h3>
   <p class="hint">Ein Backup ist eine Datei mit allen Einträgen und Fotos. Damit kannst du auch Daten aus dem alten Tagebuch übernehmen.</p>
   <div class="btns"><button data-set="exp">Backup herunterladen</button><button data-set="imp">Backup importieren</button></div>
   <p class="hint" id="bkS"></p>
  </section>
  <section class="sec"><h3>Auf den Startbildschirm</h3>
   <p class="hint">In Firefox am Handy: Menü (⋮) › „Zum Startbildschirm hinzufügen“ bzw. „Installieren“. Dann öffnet sich das Tagebuch wie eine App, auch ohne Internet.</p>
  </section>
 </div>`;
}
function openSettings(){if(openId)closeEd();settingsOpen=true;showPanel();$('#pan').scrollTop=0;renderSettings()}

/* ================= Backup ================= */
const blobToData=b=>new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b)});
function dataToBlob(u){const [h,b]=u.split(',');const t=(h.match(/data:([^;]+)/)||[])[1]||'image/jpeg';const bin=atob(b);const a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type:t})}
async function exportBackup(){
 const s=$('#bkS');if(s)s.textContent='Backup wird erstellt …';
 const es=live();const fotos={};let miss=0;
 for(const d of es)for(const id of fotoIds(d)){await fotoURL(id);const r=await idb.get('fotos',id);if(r)fotos[id]=await blobToData(r.blob);else miss++}
 const blob=new Blob([JSON.stringify({app:'haekeltagebuch',version:2,datum:today(),eintraege:es,fotos})],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`haekeltagebuch-backup-${today()}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),20000);
 if(s)s.textContent=`Backup mit ${es.length} Einträgen erstellt.`+(miss?` ${miss} Fotos waren nicht verfügbar.`:'');
}
async function importFile(file){
 let j;try{j=JSON.parse(await file.text())}catch{note('Die Datei ist kein gültiges Backup.',6000);return}
 const ps=Array.isArray(j?.eintraege)?j.eintraege:Array.isArray(j?.projekte)?j.projekte:null;
 if(!ps){note('In der Datei wurden keine Einträge gefunden.',6000);return}
 let n=0,neu=0;
 for(const p of ps){
  n++;note(`Importiere ${n} von ${ps.length} …`);
  if(p.typ||p.garne){ // neues Format (auch aus der Claude-Version)
   const id=String(p._id||rid('e'));const d=norm(p);delete d._id;
   for(const f of fotoIds(d)){const u=j.fotos?.[f];if(u&&!(await idb.get('fotos',f)))await idb.put('fotos',f,{blob:dataToBlob(u),sync:false})}
   const l=items.get(id);if(l&&!l.geloescht&&(l.geaendert||0)>=(d.geaendert||0))continue;
   await putItem(id,d);neu++;continue;
  }
  // altes Stricktagebuch-Format
  const id='imp'+String(p.id||Date.now()+n).replace(/[^\w-]/g,'');
  if(items.has(id)&&!items.get(id).geloescht)continue;
  const fm=String(p.farbe||'').match(/^\s*(\d[\w-]*)\s*(.*)$/);
  const lks=(String(p.notizen||'').match(/https?:\/\/[^\s]+/g)||[]);
  const fotos=[];
  for(const ph of (p.photos||[]))if(typeof ph==='string'&&ph.startsWith('data:'))fotos.push({id:await storeFoto(dataToBlob(ph),false)});
  const st=['aktiv','geplant','pausiert','fertig'].includes(p.status)?p.status:'geplant';
  const d=norm({typ:'projekt',name:p.name||'',status:st,start:p.startDatum||'',nadel:String(p.nadelGroesse||''),nadelTyp:p.nadelTyp||'Häkelnadel',
   garne:p.garn||p.farbe?[{marke:'',garn:p.garn||'',farbnr:fm?fm[1]:'',farbe:(fm?fm[2]:String(p.farbe||'')).replace(/[\/\s]+$/,''),menge:''}]:[],
   links:lks.map(u=>({titel:/youtu/.test(u)?'YouTube-Video':'',url:u})),fotos,notizen:p.notizen||'',zaehler:st==='fertig'?[]:[{name:'Reihe',wert:0}]});
  await putItem(id,d);neu++;
 }
 note(neu?`${neu} ${neu===1?'Eintrag':'Einträge'} importiert.`:'Alles aus dem Backup war schon vorhanden.',6000);
 renderList();if(settingsOpen)closeEd();syncSoon(300);
}

/* ================= Ereignisse ================= */
$('#chips').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;filter=b.dataset.f;renderChips();renderList()});
$('#q').addEventListener('input',e=>{q=e.target.value;renderList()});
$('#list').addEventListener('click',e=>{const c=e.target.closest('[data-lc]');if(c){listCount(c.dataset.id,+c.dataset.i,+c.dataset.lc);return}const b=e.target.closest('[data-open]');if(b){stack=[];openEd(b.dataset.open)}});
$('#addP').onclick=()=>create('projekt');$('#addI').onclick=()=>create('idee');
$('#setB').onclick=openSettings;
$('#impF').onchange=e=>{const f=e.target.files[0];e.target.value='';if(f)importFile(f)};
$('#lb').addEventListener('click',e=>{if(e.target.id!=='lbCrop')$('#lb').classList.remove('on')});
$('#ed').addEventListener('click',e=>{if(e.target.id==='ed')closeEd()});
addEventListener('keydown',e=>{if(e.key!=='Escape')return;if($('#crop').classList.contains('on'))$('#cX').click();else if($('#lb').classList.contains('on'))$('#lb').classList.remove('on');else if($('#dlg').classList.contains('on'))$('#dlg').classList.remove('on');else if(openId||settingsOpen)closeEd()});
addEventListener('popstate',()=>{if($('#lb').classList.contains('on')){$('#lb').classList.remove('on')}if(openId||settingsOpen){stack=[];closeEd(true)}});

$('#pan').addEventListener('input',e=>{
 const t=e.target;if(!draft||!t.dataset.k)return;
 setPath(draft,t.dataset.k,t.value);
 if(t.dataset.z!=null){const i=+t.dataset.z,z=draft.zaehler[i];$('#z'+i).innerHTML=cntOut(z);$('#p'+i).innerHTML=progHTML(z)}
 queue();
});
$('#pan').addEventListener('change',e=>{
 const t=e.target;if(!draft)return;
 if(t.dataset.step!=null){const A=draft.anleitung;const S=anl(draft.anleitungId)?normS(anl(draft.anleitungId).anleitung.struktur||{}):A.struktur;
  const d=doneSet(A,S||{schritte:[]});t.checked?d.add(t.dataset.step):d.delete(t.dataset.step);A.erledigtIds=[...d];A.erledigt=[];renderEd(true);saveNow()}
 if(t.dataset.up){const f=t.files;if(f?.length)addFotos(f,t.dataset.up);t.value=''}
 if(t.dataset.k&&t.dataset.k.startsWith('links.'))renderEd(true);
 if(t.dataset.sel==='anl'){
  if(t.value==='__new'){saveNow();const pid=openId;const nid=create('anleitung',{name:draft.name?'Anleitung für '+draft.name:''},true);
   const p=items.get(pid);if(p){const d=norm(p);d.anleitungId=nid;d.geaendert=Date.now();delete d._id;putItem(pid,d)}}
  else{draft.anleitungId=t.value;draft.anleitung.erledigt=[];draft.anleitung.erledigtIds=[];renderEd(true);saveNow()}
 }
});
$('#pan').addEventListener('click',async e=>{
 const s=e.target.closest('[data-set]');
 if(s){
  const a=s.dataset.set;
  if(a==='conn'){const k=$('#akey');if(k){const v=k.value.trim();if(!v)return note('Bitte zuerst den App-Schlüssel einfügen.',5000);localStorage.setItem('ht.appKey',v)}dbx.connect()}
  else if(a==='disc')ask('<h3>Dropbox trennen?</h3><p>Deine Einträge bleiben auf diesem Gerät und in deiner Dropbox. Es wird nur nicht mehr synchronisiert.</p>','Trennen',()=>{dbx.disconnect();showSyncState();renderSettings()});
  else if(a==='sync'){s.disabled=true;await sync();renderSettings()}
  else if(a==='exp')exportBackup();
  else if(a==='imp')$('#impF').click();
  return;
 }
 const b=e.target.closest('[data-act]');if(!b)return;
 const a=b.dataset.act,i=+b.dataset.i;
 if(a==='close')return closeEd();
 if(!draft)return;
 const re=()=>{renderEd(true);saveNow()};
 if(a==='stat'){draft.status=b.dataset.v;if(draft.status==='fertig'&&!draft.ende)draft.ende=today();if(draft.status==='aktiv'&&!draft.start)draft.start=today();re()}
 else if(a==='toP'){draft.typ='projekt';draft.status='geplant';draft.start=draft.start||today();if(!draft.zaehler.length)draft.zaehler=[{name:'Reihe',wert:0,ziel:''}];re()}
 else if(a==='addGarn'){draft.garne.push({marke:'',garn:'',farbnr:'',farbe:'',menge:''});re()}
 else if(a==='delGarn'){draft.garne.splice(i,1);re()}
 else if(a==='sEdit'){sEdit=true;renderEd(true)}
 else if(a==='sDone'){sEdit=false;re()}
 else if(a==='dupA')dupAnleitung();
 else if(a==='cOpen')claudeOpen();
 else if(a==='cPaste')claudePaste();
 else if(a==='lock'){draft.gesperrt=true;sEdit=false;$('#pan').scrollTop=0;re()}
 else if(a==='unlock'){draft.gesperrt=false;re()}
 else if(a==='sNew'){sEdit=true;draft.anleitung.struktur=normS({titel:draft.name,schritte:[{id:rid('s'),titel:'',text:''}]});re()}
 else if(a==='sRm')ask('<h3>Gliederung entfernen?</h3><p>Material, Maschen, Schritte und Hinweise dieser Anleitung werden gelöscht. Der Anleitungstext bleibt.</p>','Entfernen',()=>{draft.anleitung.struktur=null;re()});
 else if(/^s(Add|Del|Up|Down|Ins)$/.test(a)){
  const S=draft.anleitung.struktur,l=b.dataset.l,L=S[l];
  const neu=()=>l==='maschen'?{abk:'',name:'',erklaerung:''}:l==='schritte'?{id:rid('s'),titel:'',text:''}:'';
  if(a==='sAdd')L.push(neu());
  else if(a==='sIns')L.splice(i+1,0,neu());
  else if(a==='sUp'&&i>0)[L[i-1],L[i]]=[L[i],L[i-1]];
  else if(a==='sDown'&&i<L.length-1)[L[i+1],L[i]]=[L[i],L[i+1]];
  else if(a==='sDel'){const v=L[i];const leer=typeof v==='string'?!v.trim():!Object.entries(v).some(([k,x])=>k!=='id'&&String(x).trim());
   if(leer){L.splice(i,1);re()}else ask('<h3>Eintrag entfernen?</h3>','Entfernen',()=>{L.splice(i,1);re()});return}
  re();
  if(a==='sAdd'||a==='sIns'){const idx=a==='sAdd'?L.length-1:i+1;const f=$(`#pan [data-k^="anleitung.struktur.${l}.${idx}"]`);f?.focus()}
 }
 else if(a==='mvFoto'||a==='mvGarn'){
  const foto=a==='mvFoto';const ziele=live().filter(x=>x._id!==openId&&(foto||x.typ==='projekt')).sort((x,y)=>(x.name||'').localeCompare(y.name||''));
  if(!ziele.length)return note('Es gibt noch keinen anderen Eintrag.',4000);
  const art=x=>x.typ==='projekt'?(STAT.find(s=>s[0]===x.status)||['',''])[1]:x.typ==='idee'?'Idee':'Anleitung';
  ask(`<h3>${foto?'Foto':'Garn'} verschieben</h3><label>Wohin?<select id="mvZ">${ziele.map(x=>`<option value="${esc(x._id)}">${esc(x.name||'Ohne Namen')} (${esc(art(x))})</option>`).join('')}</select></label>`,'Verschieben',async()=>{
   const zid=$('#mvZ').value;const z=items.get(zid);if(!z||!draft)return;
   const t=norm(z);delete t._id;
   if(foto)t.fotos.push(draft.fotos.splice(i,1)[0]);else t.garne.push(draft.garne.splice(i,1)[0]);
   t.geaendert=Date.now();await putItem(zid,t);re();
   note(`${foto?'Foto':'Garn'} ist jetzt bei „${t.name||'Ohne Namen'}“.`,5000);
  });
 }
 else if(a==='addLink'){draft.links.push({titel:'',url:''});re()}
 else if(a==='delLink'){draft.links.splice(i,1);re()}
 else if(a==='addZ'){draft.zaehler.push({name:'Runde',wert:0,ziel:''});re()}
 else if(a==='delZ'){draft.zaehler.splice(i,1);re()}
 else if(a==='inc'||a==='dec'){const z=draft.zaehler[i];z.wert=Math.max(0,(+z.wert||0)+(a==='inc'?1:-1));$('#z'+i).innerHTML=cntOut(z);$('#p'+i).innerHTML=progHTML(z);if(navigator.vibrate)navigator.vibrate(15);queue()}
 else if(a==='view')show(draft.fotos[i].id,draft.gesperrt?null:{list:draft.fotos,i,id:openId});
 else if(a==='viewA')show(draft.anleitung.bilder[i].id,draft.gesperrt?null:{list:draft.anleitung.bilder,i,id:openId});
 else if(a==='delFoto'||a==='delABild'){
  const list=a==='delFoto'?draft.fotos:draft.anleitung.bilder;const f=list[i];
  ask('<h3>Foto entfernen?</h3><p>Das Foto wird endgültig gelöscht.</p>','Löschen',()=>{list.splice(i,1);re();dropFoto(f.id)});
 }
 else if(a==='openA'){if(draft.anleitungId)go(draft.anleitungId)}
 else if(a==='openP')go(b.dataset.id);
 else if(a==='newPfromA'){saveNow();create('projekt',{anleitungId:openId,name:draft.name},true)}
 else if(a==='convA'){
  saveNow();const pid=openId,A=draft.anleitung;
  const nid=rid('e');const ad=norm({...blank('anleitung'),name:draft.name?'Anleitung für '+draft.name:'',anleitung:{text:A.text,bilder:A.bilder,struktur:A.struktur,erledigt:[],erledigtIds:[]},links:draft.links});
  await putItem(nid,ad);
  draft.anleitungId=nid;draft.anleitung={text:'',bilder:[],struktur:null,erledigt:A.erledigt,erledigtIds:A.erledigtIds};re();
  note('Anleitung gespeichert.',4000);
 }
 else if(a==='del'){
  const id=openId,d=draft;
  ask(`<h3>„${esc(d.name)||'Ohne Namen'}“ löschen?</h3><p>Der Eintrag und seine Fotos werden endgültig gelöscht.</p>`,'Löschen',async()=>{
   clearTimeout(timers[id]);timers[id]=0;stack=[];openId=null;draft=null;hidePanel();if(history.state?.ht==='ed')history.back();
   await removeItem(id);renderList();
  });
 }
});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')sync();else if(openId)saveNow()});
addEventListener('online',()=>sync());
setInterval(()=>{if(document.visibilityState==='visible'){showSyncState();if(Date.now()-lastSync>120000)sync()}},30000);

/* ================= Start ================= */
renderChips();
(async()=>{
 if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
 navigator.storage?.persist?.().catch(()=>{});
 try{for(const d of await idb.all('eintraege'))items.set(d._id,d)}
 catch{note('Der Speicher dieses Browsers ist nicht verfügbar. Im privaten Modus funktioniert das Tagebuch nicht.')}
 loaded=true;renderList();showSyncState();
 const fin=await dbx.finish().catch(()=>'Die Verbindung mit Dropbox hat nicht geklappt.');
 if(fin==='ok')note('Dropbox ist verbunden.',5000);else if(fin)note(fin,8000);
 sync();
})();
}
