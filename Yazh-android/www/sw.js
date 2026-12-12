const V="yazh-shell-1",FILES=["./","index.html","manifest.json","assets/css/styles.css","assets/js/app.js","assets/js/boot.js","assets/img/icon.svg","assets/img/icon-192.png"];
addEventListener("install",e=>e.waitUntil(caches.open(V).then(c=>c.addAll(FILES))));
addEventListener("activate",e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith("yazh-shell")&&x!==V).map(x=>caches.delete(x))))));
addEventListener("fetch",e=>{const u=new URL(e.request.url);if(e.request.method==="GET"&&u.origin===location.origin)e.respondWith(fetch(e.request).catch(()=>caches.match(e.request,{ignoreSearch:true})))});
