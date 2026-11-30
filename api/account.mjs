const backend = 'https://docente-em-dia.netlify.app'
const origin = 'https://docente-em-dia.vercel.app'

export default async function handler(req,res) {
  if(!['GET','POST','PUT'].includes(req.method))return res.status(405).end()
  res.setHeader('Cache-Control','no-store')
  if(req.method!=='GET'&&req.headers.origin!==origin){
    return res.status(403).json({error:'Origem não autorizada.'})
  }
  const headers=new Headers({origin:backend})
  for(const name of ['content-type','cookie']){
    const value=req.headers[name]
    if(typeof value==='string')headers.set(name,value)
  }
  try{
    const query=new URL(req.url,origin).search
    const body=req.body===undefined?undefined:typeof req.body==='string'?req.body:JSON.stringify(req.body)
    const upstream=await fetch(backend+'/.netlify/functions/account'+query,{
      method:req.method,headers,body,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)
    })
    const cookies=upstream.headers.getSetCookie()
    if(cookies.length)res.setHeader('Set-Cookie',cookies)
    res.setHeader('Content-Type','application/json')
    return res.status(upstream.status).send(await upstream.text())
  }catch{
    return res.status(502).json({error:'Serviço de conta temporariamente indisponível.'})
  }
}
