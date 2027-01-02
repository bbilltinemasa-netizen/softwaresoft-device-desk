'use strict';
const CACHE_NAME='softwaresoft-device-desk-v75';
const APP_SHELL=[
  './','./index.html','./download.html','./feedback.html','./client.html','./client.css?v=portal3','./client.js?v=portal9','./manifest.webmanifest',
  './brand-themes.css?v=2','./brand-themes.js?v=3','./brand-classic.svg','./brand-emerald.svg','./brand-cobalt.svg','./brand-amethyst.svg','./style.css?v=20261229-3','./desk-layout.css?v=71','./glass.css?v=50','./promotions.css?v=59','./promotions-ui.js?v=55','./promo-motion.js?v=58','./promotions.js?v=55','./promotions.html','./catalog.js','./portal-config.js?v=20261229-1','./workspace-sync.js?v=8','./app.js?v=20270104-32','./voice-assistant.js?v=2',
  './remote-desk.js?v=1','./remote.html','./remote.css','./remote.js',
  './heartbeat.css?v=1','./heartbeat.js?v=1','./logo-1024.png','./icon-192.png','./icon-512.png','./brand-mark.svg'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('softwaresoft-device-desk-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin)return;
  if(request.mode==='navigate'&&url.pathname.endsWith('/client.html')&&url.search){
    event.respondWith(fetch(request,{cache:'no-store'}));return;
  }
  if(url.pathname.endsWith('/firmware-feed.json')){
    event.respondWith((async()=>{
      try{const response=await fetch(request,{cache:'no-store'});if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone())}return response}
      catch{return (await caches.match(request))||Response.error()}
    })());
    return;
  }
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      try{const response=await fetch(request);if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone())}return response}
      catch{return (await caches.match(request))||(await caches.match('./index.html'))}
    })());
    return;
  }
  event.respondWith((async()=>{
    const cached=await caches.match(request);if(cached)return cached;
    try{const response=await fetch(request);if(response.ok){const cache=await caches.open(CACHE_NAME);await cache.put(request,response.clone())}return response}
    catch{return Response.error()}
  })());
});
