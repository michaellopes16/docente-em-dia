import { createHash, randomBytes, scrypt as derive, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { getStore } from '@netlify/blobs'
import {createNeonStore} from '../lib/neon-store.mjs'
import {accessRegistry,accessStatus,manageAccess,checkoutLinks} from '../lib/access.mjs'

const scrypt=promisify(derive)
const lifetime=7*24*60*60
const cookieName='__Host-docente'
const hash=text=>createHash('sha256').update(text).digest('hex')
const reply=(body,status=200,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}})
const cookie=(token,age)=>`${cookieName}=${token}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`
const tokenFor=request=>request.headers.get('cookie')?.match(/(?:^|;\s*)__Host-docente=([a-f0-9]{64})(?:;|$)/)?.[1]
function store(){
  if(process.env.DOCENTE_STORAGE!=='neon')return getStore({name:'docente-v1',consistency:'strong'})
  if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL ausente.')
  return createNeonStore(process.env.DATABASE_URL)
}

async function readBody(request, limit) {
  const reader=request.body?.getReader()
  if(!reader)throw new Error('empty')
  const chunks=[]
  let size=0
  while(true){
    const {done,value}=await reader.read()
    if(done)break
    size+=value.byteLength
    if(size>limit){await reader.cancel();throw new Error('limit')}
    chunks.push(value)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function throttle(blobs,ip) {
  const bucket=Math.floor(Date.now()/900000)
  const key='attempt/'+hash(ip)
  for(let retry=0;retry<5;retry++){
    const entry=await blobs.getWithMetadata(key,{type:'json'})
    const count=entry?.data.bucket===bucket?entry.data.count:0
    if(count>=25)return false
    const result=await blobs.setJSON(key,{bucket,count:count+1},entry?{onlyIfMatch:entry.etag}:{onlyIfNew:true})
    if(result.modified)return true
  }
  return false
}

async function authenticate(blobs,request,context,action) {
  if(!await throttle(blobs,context.ip??'unknown'))return reply({error:'Muitas tentativas. Aguarde alguns minutos.'},429)
  const {username,password,email,confirmPassword,code}=await readBody(request,8192)
  const login=typeof username==='string'?username.trim().toLowerCase():''
  if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(login)||typeof password!=='string'||password.length<8||password.length>128){
    return reply({error:'Use um usuário de 3 a 40 caracteres e uma senha de 8 a 128 caracteres.'},400)
  }
  const key='user/'+hash(login)
  if(action==='register'){
    const address=typeof email==='string'?email.trim().toLowerCase():''
    if(address.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(address)||address.split('@').length!==2){
      return reply({error:'Informe um e-mail válido.'},400)
    }
    if(password!==confirmPassword)return reply({error:'As senhas devem ser iguais.'},400)
    if(code!==undefined&&typeof code!=='string')return reply({error:'Código inválido.'},400)
    const accessCode=code?.trim()
    const salt=randomBytes(16).toString('hex')
    const digest=(await scrypt(password,salt,64)).toString('hex')
    const account={salt,digest,email:address,created:Date.now(),trialByDefault:!accessCode}
    const written=await blobs.setJSON(key,account,{onlyIfNew:true})
    if(!written.modified)return reply({error:'Este nome de usuário está indisponível.'},409)
    if(accessCode){
      const result=await manageAccess(blobs,'redeem',login,account,false,{code:accessCode})
      if(result.error){
        await blobs.delete(key)
        return reply(result,result.status)
      }
    }
  }else{
    const account=await blobs.get(key,{type:'json'})
    const digest=await scrypt(password,account?.salt??'unregistered-user',64)
    if(!account||!timingSafeEqual(Buffer.from(account.digest,'hex'),digest))return reply({error:'Usuário ou senha incorretos.'},401)
  }
  const member=await blobs.get(key,{type:'json'})
  await blobs.setJSON('member/'+login,{created:member.created??null,email:member.email??null,trialByDefault:!!member.trialByDefault},{onlyIfNew:true})
  const token=randomBytes(32).toString('hex')
  await blobs.setJSON('session/'+hash(token),{login,expires:Date.now()+lifetime*1000})
  return reply({user:login},200,{'Set-Cookie':cookie(token,lifetime)})
}

export default async function handler(request,context) {
  const url=new URL(request.url)
  const action=url.searchParams.get('action')
  if(request.method!=='GET'&&request.headers.get('origin')!==url.origin)return reply({error:'Origem não autorizada.'},403)
  if(process.env.DOCENTE_MAINTENANCE==='1')return reply({error:'Atualização em andamento. Tente novamente em alguns minutos.'},503,{'Retry-After':'120'})
  try {
    const blobs=store()
    if(request.method==='POST'&&['register','login'].includes(action))return await authenticate(blobs,request,context,action)
    if(request.method==='GET'&&action==='payments'){
      const {state}=await accessRegistry(blobs)
      return reply({payments:checkoutLinks(state)})
    }
    const token=tokenFor(request)
    if(!token)return reply({user:null},401)
    const sessionKey='session/'+hash(token)
    if(request.method==='POST'&&action==='logout'){
      await blobs.delete(sessionKey)
      return reply({user:null},200,{'Set-Cookie':cookie('',0)})
    }
    const session=await blobs.get(sessionKey,{type:'json'})
    if(!session||session.expires<=Date.now()){
      if(session)await blobs.delete(sessionKey)
      return reply({user:null},401,{'Set-Cookie':cookie('',0)})
    }
    const account=await blobs.get('user/'+hash(session.login),{type:'json'})
    if(!account)return reply({user:null},401)
    const admin=!!process.env.DOCENTE_ADMIN_USERNAME&&session.login===process.env.DOCENTE_ADMIN_USERNAME.trim().toLowerCase()
    if((request.method==='GET'&&action==='admin')||(request.method==='POST'&&['redeem','issue','revoke-code','set-block','save-payments'].includes(action))){
      const result=await manageAccess(blobs,action,session.login,account,admin,request.method==='POST'?await readBody(request,8192):{})
      return reply(result,result.status??200)
    }
    const {state}=await accessRegistry(blobs)
    const access=accessStatus(state,session.login,account,admin)
    const workspace='workspace/'+hash(session.login)
    if(request.method==='GET'){
      const entry=access.active?await blobs.getWithMetadata(workspace,{type:'json'}):null
      return reply({user:session.login,access,admin,data:entry?.data??null,revision:entry?.etag??null})
    }
    if(request.method==='PUT'){
      if(!access.active)return reply({error:'Ative um código de acesso para gravar alterações.'},403)
      const {data,revision}=await readBody(request,3_500_000)
      if(!data||!Array.isArray(data.subjects)||!Array.isArray(data.lessons)||!(revision===null||typeof revision==='string')){
        return reply({error:'Dados do espaço inválidos.'},400)
      }
      const result=await blobs.setJSON(workspace,data,revision?{onlyIfMatch:revision}:{onlyIfNew:true})
      if(!result.modified)return reply({error:'Outra sessão alterou o espaço. Recarregue a página antes de continuar.'},409)
      return reply({revision:result.etag})
    }
    return reply({error:'Operação indisponível.'},405)
  } catch (error) {
    if(error instanceof SyntaxError||['empty','limit'].includes(error.message))return reply({error:'Dados inválidos ou acima do limite permitido.'},400)
    console.error('Falha de autenticação ou armazenamento',error.name)
    return reply({error:'Serviço indisponível. Tente novamente.'},503)
  }
}
