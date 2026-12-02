import {createHash} from 'node:crypto'

const fingerprint=value=>createHash('sha256').update(value).digest('hex')
export const pushPrefix='lesson-push/'
export const workspaceKey=login=>'workspace/'+fingerprint(login)
export const pushReady=()=>!!(process.env.VAPID_PUBLIC_KEY&&process.env.VAPID_PRIVATE_KEY&&process.env.VAPID_SUBJECT)

export function validSubscription(value){
  if(typeof value?.endpoint!=='string'||value.endpoint.length>2048)return false
  try{
    const url=new URL(value.endpoint)
    return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&
      (url.hostname==='fcm.googleapis.com'||url.hostname==='updates.push.services.mozilla.com'||url.hostname.endsWith('.push.apple.com'))&&
      typeof value.keys?.p256dh==='string'&&/^[\w-]{87}$/.test(value.keys.p256dh)&&
      typeof value.keys?.auth==='string'&&/^[\w-]{22}$/.test(value.keys.auth)
  }catch{return false}
}

export async function managePush(store,request,login,access,reply,readBody){
  if(request.method==='GET')return reply({publicKey:pushReady()?process.env.VAPID_PUBLIC_KEY:null})
  if(request.method!=='POST')return reply({error:'Operação indisponível.'},405)
  const {subscription,enabled}=await readBody(request,4096)
  if(typeof enabled!=='boolean'||!validSubscription(subscription))return reply({error:'Inscrição inválida.'},400)
  const key=pushPrefix+fingerprint(subscription.endpoint)
  if(enabled){
    if(!access.active||!pushReady())return reply({error:'Avisos indisponíveis para esta conta.'},403)
    const previous=await store.get(key,{type:'json'})
    await store.setJSON(key,{
      login,subscription:{endpoint:subscription.endpoint,keys:subscription.keys},
      sentDay:previous?.login===login?previous.sentDay:null
    })
  }else{
    const entry=await store.getWithMetadata(key,{type:'json'})
    if(entry?.data.login===login)await store.setJSON(key,{disabled:true},{onlyIfMatch:entry.etag})
  }
  return reply({enabled})
}
