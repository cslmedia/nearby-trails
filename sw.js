// 離線：程式與資料先抓新的，抓不到用存檔；地形、路線與圖磚看過就留著
const V='v2',CORE=['./','style.css','app.js','config.js','journal.js','data.js','leaflet.js','leaflet.css','map/roads.js','map/taiwan.webp','net/index.js','manifest.webmanifest','icon.png','icon-192.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open('core').then(c=>c.addAll(CORE.map(u=>new Request(u,{cache:'reload'})))))});
self.addEventListener('activate',e=>e.waitUntil((async()=>{const c=await caches.open('files'),m=await c.match('ver');if(!m||await m.text()!=V){await caches.delete('files');await(await caches.open('files')).put('ver',new Response(V))}await clients.claim()})()));
const MAX=2500;
self.addEventListener('fetch',e=>{
  const r=e.request,u=new URL(r.url);if(r.method!='GET')return;
  const own=u.origin==location.origin&&u.href.startsWith(registration.scope),p=own?u.href.slice(registration.scope.length).split(/[?#]/)[0]:'';
  const keep=own?/^(map|rt|net)\/|^places\.js/.test(p)&&p!='net/index.js'&&p!='map/roads.js'?'files':'core':u.host=='wmts.nlsc.gov.tw'?'tiles':/^fonts\.g/.test(u.host)?'fonts':null;
  if(!keep)return;
  e.respondWith((async()=>{
    const c=await caches.open(keep),k=keep=='core'&&r.mode=='navigate'?'./':r.url;
    if(keep!='core'){const h=await c.match(k);if(h)return h;const n=await fetch(r);if(n.ok)e.waitUntil(c.put(k,n.clone()).then(async()=>{if(keep=='tiles'&&Math.random()<.02){const a=await c.keys();for(const x of a.slice(0,Math.max(0,a.length-MAX)))await c.delete(x)}}));return n}
    try{const n=await fetch(r,{signal:AbortSignal.timeout(6000)});if(n.ok)e.waitUntil(c.put(k,n.clone()));return n}catch(x){const h=await c.match(k,{ignoreSearch:true});if(h)return h;throw x}
  })());
});
