import {readFile} from 'node:fs/promises'
import {isDeepStrictEqual} from 'node:util'
import {getStore} from '@netlify/blobs'
import {neon} from '@neondatabase/serverless'
import {createPostgresStore} from '../netlify/lib/neon-store.mjs'

const {DATABASE_URL,NETLIFY_AUTH_TOKEN,NETLIFY_SITE_ID,NETLIFY_SITE_URL}=process.env
const prefixes=['user/','member/','workspace/','lesson-push/']
const shouldCopy=key=>key==='access/v1'||prefixes.some(prefix=>key.startsWith(prefix))
function validateConfig(){
  if(!DATABASE_URL||!NETLIFY_AUTH_TOKEN||!NETLIFY_SITE_ID||!NETLIFY_SITE_URL){
    throw new Error('Configure DATABASE_URL, NETLIFY_AUTH_TOKEN, NETLIFY_SITE_ID e NETLIFY_SITE_URL.')
  }
  const site=new URL(NETLIFY_SITE_URL)
  if(site.protocol!=='https:'||site.username||site.password||!site.hostname.endsWith('.netlify.app')){
    throw new Error('Informe a URL HTTPS original do site na Netlify.')
  }
  return site
}

async function inventory(source){
  const entries=new Map()
  for await(const page of source.list({paginate:true})){
    for(const item of page.blobs){
      if(shouldCopy(item.key))entries.set(item.key,item.etag)
    }
  }
  return entries
}

async function run(){
  const site=validateConfig()
  const response=await fetch(new URL('/.netlify/functions/account',site),{cache:'no-store',redirect:'error'})
  if(response.status!==503||response.headers.get('retry-after')!=='120'){
    throw new Error('Ative e publique DOCENTE_MAINTENANCE=1 antes da cópia.')
  }
  const source=getStore({name:'docente-v1',consistency:'strong',siteID:NETLIFY_SITE_ID,token:NETLIFY_AUTH_TOKEN})
  const sql=neon(DATABASE_URL)
  await sql.query(await readFile(new URL('../database/001-docente-store.sql',import.meta.url),'utf8'))
  const target=createPostgresStore(sql)
  const before=await inventory(source)
  let checked=0
  for(const key of before.keys()){
    const entry=await source.getWithMetadata(key,{type:'json'})
    if(!entry)throw new Error('Registro de origem indisponível durante a leitura.')
    await target.setJSON(key,entry.data,{onlyIfNew:true})
    const copy=await target.get(key)
    if(!isDeepStrictEqual(entry.data,copy)){
      throw new Error('Divergência no destino. Mantenha a manutenção ativa e verifique o banco.')
    }
    checked++
  }
  const after=await inventory(source)
  if(!isDeepStrictEqual(after,before))throw new Error('A origem mudou durante a cópia.')
  const {blobs}=await target.list()
  if(blobs.length!==before.size||blobs.some(({key})=>!before.has(key))){
    throw new Error('O banco de destino contém registros fora desta cópia.')
  }
  console.log(`${checked} registros copiados e conferidos. Sessões serão recriadas no próximo login.`)
}

run().catch(error=>{
  const safe=error.message.startsWith('Configure ')||error.message.startsWith('Informe ')||
    error.message.startsWith('Ative ')||error.message.startsWith('Registro ')||
    error.message.startsWith('Divergência ')||error.message.startsWith('A origem ')||
    error.message.startsWith('O banco ')
  console.error(safe?error.message:'A migração falhou. Confira as permissões, a conectividade e a configuração sem compartilhar credenciais.')
  process.exitCode=1
})
