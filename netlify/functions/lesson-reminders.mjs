import {sendNotification} from 'web-push'
import {createHash} from 'node:crypto'
import {store} from '../lib/store.mjs'
import {accessRegistry,accessStatus} from '../lib/access.mjs'
import {pushPrefix,pushReady,validSubscription,workspaceKey} from '../lib/lesson-push.mjs'

const localDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
const hash=value=>createHash('sha256').update(value).digest('hex')

async function deliver(db,state,key,today,tomorrow){
  const entry=await db.getWithMetadata(key,{type:'json'})
  const record=entry?.data
  if(!record?.login||record.sentDay===today||!validSubscription(record.subscription))return
  const account=await db.get('user/'+hash(record.login),{type:'json'})
  const admin=record.login===process.env.DOCENTE_ADMIN_USERNAME?.trim().toLowerCase()
  if(!account||!accessStatus(state,record.login,account,admin).active)return
  const workspace=await db.get(workspaceKey(record.login),{type:'json'})
  if(!workspace?.lessons?.some(lesson=>lesson.date===tomorrow&&lesson.status!=='done'))return
  const claimed=await db.setJSON(key,{...record,sentDay:today},{onlyIfMatch:entry.etag})
  if(!claimed.modified)return
  try{
    await sendNotification(record.subscription,JSON.stringify({type:'lesson-reminder'}),{
      TTL:21600,timeout:5000,topic:'docente-aulas-amanha',
      vapidDetails:{subject:process.env.VAPID_SUBJECT,publicKey:process.env.VAPID_PUBLIC_KEY,privateKey:process.env.VAPID_PRIVATE_KEY}
    })
  }catch(error){
    const inactive=[404,410].includes(error.statusCode)
    await db.setJSON(key,inactive?{disabled:true}:record,{onlyIfMatch:claimed.etag})
    if(!inactive)console.error('Falha no envio de lembrete push',error.statusCode??error.name)
  }
}

export default async function handler(){
  if(process.env.DOCENTE_MAINTENANCE==='1'||!pushReady())return new Response(null,{status:204})
  const today=localDate.format(new Date())
  const tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10)
  const db=store()
  const {state}=await accessRegistry(db)
  const {blobs}=await db.list({prefix:pushPrefix})
  for(let offset=0;offset<blobs.length;offset+=12){
    const results=await Promise.allSettled(blobs.slice(offset,offset+12).map(({key})=>deliver(db,state,key,today,tomorrow)))
    if(results.some(result=>result.status==='rejected'))console.error('Falha no processamento de lembretes push')
  }
  return new Response(null,{status:204})
}

export const config={schedule:'0 12-19 * * *'}
