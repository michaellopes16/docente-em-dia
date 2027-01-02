const CACHE = 'docente-em-dia-61'
const assets = ['./','./index.html','./app.html','./landing.js','./landing.css','./hero-watermark.webp','./plans.js','./ai.js','./sala.svg','./style.css','./app.js','./material.js','./agenda.js','./reports.js','./meet.js','./schedule.js','./reminders.js','./exams.js','./account.js','./profile.js','./student-csv.js','./validation-exam.js','./app.webmanifest','./brand-mark.svg','./icon.png','./icon-512.png']
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(assets))))
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('docente-em-dia-')&&key!==CACHE).map(key=>caches.delete(key))))))
self.addEventListener('fetch', event => {
  const url=new URL(event.request.url)
  if(event.request.method!=='GET'||url.origin!==self.location.origin||(url.pathname.startsWith('/.netlify/')||url.pathname.startsWith('/api/')))return
  event.respondWith(fetch(event.request).catch(async()=>await caches.match(event.request)??Response.error()))
})

self.addEventListener('notificationclick',event=>{
  event.notification.close()
  event.waitUntil(self.clients.openWindow('./app.html#agenda'))
})

self.addEventListener('push',event=>{
  let message
  try{message=event.data?.json()}catch{return}
  if(message?.type!=='lesson-reminder')return
  event.waitUntil(self.registration.showNotification('Você tem aula amanhã',{
    body:'Abra o Docente em Dia para ver os detalhes.',
    icon:'./icon.png',tag:'docente-amanha'
  }))
})
