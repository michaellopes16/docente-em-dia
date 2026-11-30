const CACHE = 'docente-em-dia-11'
const assets = ['./','./index.html','./style.css','./app.js','./schedule.js','./exams.js','./account.js','./app.webmanifest','./icon.png','./icon-512.png']
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(assets))))
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('docente-em-dia-')&&key!==CACHE).map(key=>caches.delete(key))))))
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/.netlify/'))return
  event.respondWith(fetch(event.request).catch(async()=>await caches.match(event.request)??Response.error()))
})
