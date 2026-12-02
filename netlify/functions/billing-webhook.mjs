import {createHmac,timingSafeEqual} from 'node:crypto'
import {accessRegistry,recordPayment,markPaymentEmailSent} from '../lib/access.mjs'
import {store} from '../lib/store.mjs'

const asaasBase='https://api-sandbox.asaas.com/v3'
const productionSite='dd2d263b-634f-483f-9229-883847d00068'
const plans={monthly:{cents:490,name:'Mensal'},annual:{cents:4990,name:'Anual'}}
const validId=(id,prefix)=>typeof id==='string'&&id.startsWith(prefix)&&/^[a-zA-Z0-9_-]{5,100}$/.test(id)
const safeEq=(given,expected)=>{
  const a=Buffer.from(given??''),b=Buffer.from(expected)
  return a.length===b.length&&timingSafeEqual(a,b)
}
const response=(status,message)=>Response.json({message},{status,headers:{'Cache-Control':'no-store'}})

export function createBillingHandler({env=process.env,fetcher=fetch,openStore=store}={}){
  const asaas=async path=>{
    const result=await fetcher(asaasBase+path,{headers:{access_token:env.ASAAS_SANDBOX_API_KEY},signal:AbortSignal.timeout(8000)})
    if(!result.ok)throw new Error('Asaas indisponível')
    return result.json()
  }
  return async function handler(request){
    if(env.DOCENTE_BILLING_MODE!=='sandbox'||env.SITE_ID!==env.BILLING_SANDBOX_SITE_ID||
      !env.SITE_ID||env.SITE_ID===productionSite||env.DOCENTE_STORAGE==='neon'){
      return response(404,'Integração de teste indisponível.')
    }
    if(request.method!=='POST')return response(405,'Use POST.')
    if(!env.ASAAS_SANDBOX_WEBHOOK_TOKEN||!env.ASAAS_SANDBOX_API_KEY||!env.RESEND_API_KEY||
      !env.BILLING_SANDBOX_RECIPIENT||!env.BILLING_EMAIL_FROM||!env.BILLING_CODE_SECRET||!env.BILLING_APP_URL){
      return response(503,'Configuração de teste incompleta.')
    }
    if(!safeEq(request.headers.get('asaas-access-token'),env.ASAAS_SANDBOX_WEBHOOK_TOKEN))return response(401,'Webhook não autorizado.')
    try{
      const event=await request.json()
      if(!['PAYMENT_CONFIRMED','PAYMENT_RECEIVED'].includes(event.event))return response(200,'Evento ignorado.')
      const paymentId=event.payment?.id
      if(!validId(paymentId,'pay_'))return response(400,'Cobrança inválida.')
      const payment=await asaas('/payments/'+paymentId)
      if(payment.id!==paymentId||!['CONFIRMED','RECEIVED'].includes(payment.status))return response(200,'Pagamento pendente.')
      if(!validId(payment.subscription,'sub_')||!validId(payment.customer,'cus_'))return response(200,'Cobrança fora dos planos.')
      const db=openStore()
      const {state}=await accessRegistry(db)
      const previous=state.billing?.subscriptions[payment.subscription]
      const plan=previous?.plan??(payment.paymentLink&&payment.paymentLink===env.ASAAS_SANDBOX_MONTHLY_LINK?'monthly':
        payment.paymentLink&&payment.paymentLink===env.ASAAS_SANDBOX_ANNUAL_LINK?'annual':null)
      if(!plan||typeof payment.value!=='number'||Math.round(payment.value*100)!==plans[plan].cents){
        return response(200,'Valor ou plano fora da configuração de teste.')
      }
      const customer=await asaas('/customers/'+payment.customer)
      const email=typeof customer.email==='string'?customer.email.trim().toLowerCase():''
      if(customer.id!==payment.customer||!email||email!==env.BILLING_SANDBOX_RECIPIENT.trim().toLowerCase()){
        return response(200,'Destinatário fora da configuração de teste.')
      }
      const code=createHmac('sha256',env.BILLING_CODE_SECRET).update(payment.subscription).digest('hex').slice(0,32).toUpperCase()
      const receipt=await recordPayment(db,{payment:paymentId,subscription:payment.subscription,plan,email,code,customer:payment.customer})
      if(receipt.error)return response(receipt.status,receipt.error)
      if(receipt.sent)return response(200,'Pagamento já processado.')
      const activation=new URL('/app.html',env.BILLING_APP_URL)
      activation.searchParams.set('cadastro','1')
      const name=String(customer.name??'').trim().split(/\s+/)[0]||'professor(a)'
      const emailResult=await fetcher('https://api.resend.com/emails',{
        method:'POST',
        headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'docente-sandbox-'+paymentId},
        body:JSON.stringify({
          from:env.BILLING_EMAIL_FROM,to:[email],
          subject:'[Teste] Docente em Dia · '+(receipt.renewed?'Renovação confirmada':'Seu código de acesso'),
          text:['Olá, '+name+'!', 'Seu pagamento de teste do plano '+plans[plan].name+' foi confirmado.',
            receipt.renewed?'Seu acesso foi prorrogado.': 'Código: '+code+'\nAtive seu acesso em '+activation.href,
            'Equipe Docente em Dia'].join('\n\n')
        }),signal:AbortSignal.timeout(8000)
      })
      if(!emailResult.ok)return response(503,'Envio pendente. Tente novamente.')
      const result=await markPaymentEmailSent(db,paymentId)
      if(result.error)return response(503,'Não foi possível registrar o envio.')
      return response(200,'Pagamento e e-mail de teste processados.')
    }catch{
      return response(503,'Processamento pendente. Tente novamente.')
    }
  }
}

export default createBillingHandler()
