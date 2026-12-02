import { createHash, randomBytes } from 'node:crypto'

const plans={monthly:30,annual:365,trial:30,free:null}
const day=86400000
const registry='access/v1'
const digest=value=>createHash('sha256').update(value).digest('hex')
const failure=(error,status)=>({error,status})

export function accessStatus(state,login,account,admin,now=Date.now()){
  if(admin)return {active:true,plan:'admin',expires:null}
  const record=state.members[login]
  if(record?.blocked)return {active:false,plan:'blocked',expires:null}
  if(record?.plan)return {active:record.expires===null||record.expires>now,plan:record.plan,expires:record.expires}
  if(account?.trialByDefault&&account.created){
    const expires=account.created+30*day
    return {active:expires>now,plan:'trial',expires}
  }
  return {active:!account?.created,plan:account?.created?'pending':'legacy',expires:null}
}

export async function accessRegistry(blobs){
  const entry=await blobs.getWithMetadata(registry,{type:'json'})
  return {state:entry?.data??{codes:{},members:{}},etag:entry?.etag}
}

async function mutate(blobs,operation){
  for(let attempt=0;attempt<7;attempt++){
    const {state,etag}=await accessRegistry(blobs)
    const outcome=operation(state)
    if(outcome.error)return outcome
    const result=await blobs.setJSON(registry,state,etag?{onlyIfMatch:etag}:{onlyIfNew:true})
    if(result.modified)return outcome
  }
  return failure('O registro mudou durante a operação. Tente novamente.',409)
}

function checkoutUrl(text){
  if(typeof text!=='string'||text.length>2048)return null
  if(!text.trim())return ''
  try {
    const url=new URL(text.trim())
    return url.protocol==='https:'&&url.hostname&&!url.username&&!url.password?url.href:null
  } catch {return null}
}
export function checkoutLinks(state){
  return {monthly:checkoutUrl(state.payments?.monthly)??'',annual:checkoutUrl(state.payments?.annual)??''}
}

export async function manageAccess(blobs,action,login,account,admin,body){
  if(action!=='redeem'&&!admin)return failure('Área exclusiva da administração.',403)
  if(action==='admin'){
    const {state}=await accessRegistry(blobs)
    const listing=await blobs.list({prefix:'member/'})
    return {
      payments:checkoutLinks(state),
      accounts:await Promise.all(listing.blobs.map(blob=>blob.key).sort().map(async key=>{
        const name=key.slice(7)
        const member=await blobs.get(key,{type:'json'})
        return {name,email:member?.email??null,...accessStatus(state,name,member,name===login)}
      })),
      codes:Object.values(state.codes).sort((a,b)=>b.created-a.created).map(({plan,created,label,usedBy,revoked})=>({plan,created,label,usedBy,revoked}))
    }
  }
  if(action==='save-payments'){
    const monthly=checkoutUrl(body.monthly), annual=checkoutUrl(body.annual)
    if(monthly===null||annual===null)return failure('Use links HTTPS válidos, sem usuário ou senha na URL.',400)
    return mutate(blobs,state=>{
      state.payments={monthly,annual}
      return {ok:true}
    })
  }
  if(action==='issue'){
    if(!Object.hasOwn(plans,body.plan))return failure('Tipo de código inválido.',400)
    const code=randomBytes(16).toString('hex').toUpperCase()
    return mutate(blobs,state=>{
      state.codes[digest(code)]={plan:body.plan,created:Date.now(),label:code.slice(-12)}
      return {code}
    })
  }
  if(action==='revoke-code'){
    return mutate(blobs,state=>{
      const found=Object.values(state.codes).find(code=>code.label===body.label)
      if(!found||found.usedBy)return failure('Este código não está disponível para revogação.',409)
      found.revoked=true
      return {ok:true}
    })
  }
  if(action==='set-block'){
    if(typeof body.name!=='string'||body.name===login||!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(body.name)||
      typeof body.blocked!=='boolean'||!await blobs.get('member/'+body.name,{type:'json'}))return failure('Conta inválida para esta operação.',400)
    return mutate(blobs,state=>{
      state.members[body.name]={...state.members[body.name],blocked:body.blocked}
      return {ok:true}
    })
  }
  if(action==='redeem'){
    const code=typeof body.code==='string'?body.code.replace(/[\s-]/g,'').toUpperCase():''
    if(!/^[0-9A-F]{32}$/.test(code))return failure('Código inválido.',400)
    return mutate(blobs,state=>{
      const entry=state.codes[digest(code)]
      if(!entry||entry.revoked||entry.usedBy)return failure('Código inválido, revogado ou já utilizado.',409)
      if(entry.email&&entry.email!==account?.email)return failure('Use o e-mail informado no pagamento.',403)
      const current=state.members[login]
      if(current?.blocked)return failure('Esta conta está suspensa.',403)
      if(current?.plan==='free')return failure('Sua conta já tem gratuidade integral.',409)
      if(entry.plan==='trial'&&(account?.trialByDefault||current?.trialUsed||(current?.plan&&current.expires>Date.now()))){
        return failure('O teste é válido uma vez por conta e antes de um plano ativo.',409)
      }
      const expires=entry.plan==='free'?null:Math.max(Date.now(),accessStatus(state,login,account,admin).expires??0)+plans[entry.plan]*day*(entry.periods??1)
      state.members[login]={plan:entry.plan,expires,trialUsed:entry.plan==='trial'||!!current?.trialUsed}
      entry.usedBy=login
      return {access:accessStatus(state,login,account,admin)}
    })
  }
  return failure('Operação indisponível.',405)
}

export function recordPayment(blobs,{payment,subscription,plan,email,code,customer}){
  return mutate(blobs,state=>{
    state.billing??={payments:{},subscriptions:{}}
    const {payments,subscriptions}=state.billing
    const previous=payments[payment]
    if(previous)return {...previous,replay:true}
    const original=subscriptions[subscription]
    if(original&&(original.plan!==plan||original.customer!==customer||original.email!==email)){
      return failure('A cobrança não corresponde à assinatura original.',409)
    }
    const codeHash=original?.codeHash??digest(code)
    const entry=state.codes[codeHash]??={plan,email,created:Date.now(),label:code.slice(-12),periods:0}
    const login=entry.usedBy
    const member=login&&state.members[login]
    const renewed=!!login
    if(member&&member.plan!=='free'){
      state.members[login]={...member,plan,expires:Math.max(Date.now(),member.expires??0)+plans[plan]*day}
    }else if(!renewed)entry.periods++
    subscriptions[subscription]??={plan,customer,email,codeHash}
    return payments[payment]={plan,email,renewed,sent:false}
  })
}

export function markPaymentEmailSent(blobs,payment){
  return mutate(blobs,state=>{
    const entry=state.billing?.payments[payment]
    if(!entry)return failure('Cobrança não encontrada.',404)
    entry.sent=true
    return {ok:true}
  })
}
