// Offline-Unterstützung: App-Dateien werden zwischengespeichert.
// Online wird immer die neueste Version geladen, offline die gespeicherte.
const CACHE='haekeltagebuch-v10';
const SHELL=['./','index.html','app.js','config.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  const own=u.origin===location.origin;
  const font=u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com';
  if(!own&&!font)return; // Dropbox usw. nie abfangen
  if(own&&u.search.includes('code='))return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    if(font){const hit=await c.match(r);if(hit)return hit;const res=await fetch(r);if(res.ok||res.type==='opaque')c.put(r,res.clone());return res}
    try{const res=await fetch(r,{cache:'no-cache'});if(res.ok)c.put(r,res.clone());return res}
    catch{return (await c.match(r,{ignoreSearch:true}))||(r.mode==='navigate'?c.match('index.html'):Response.error())}
  })());
});
