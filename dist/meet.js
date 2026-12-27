// O ID OAuth Web é público. Nunca coloque o segredo do cliente no navegador.
const clientId='333746365144-h4a70fg70al4hgmfj7d3hfm21pvn7beb.apps.googleusercontent.com'
const scope='https://www.googleapis.com/auth/calendar.events.owned'
const base='https://www.googleapis.com/calendar/v3/calendars/primary/events'
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms))
export function contacts(value=''){
 return [...new Set(value.split(/[\s,;]+/).filter(Boolean).map(s=>s.toLowerCase()))]
}
export function validateContacts(el,required=false){
 const emails=contacts(el.value)
 const bad=emails.find(s=>!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(s)||s.length>254)
 el.setCustomValidity(bad?'Confira o e-mail '+bad:required&&!emails.length?'Informe pelo menos um convidado.':emails.length>200?'Use até 200 convidados.':'')
 el.oninput=()=>el.setCustomValidity('')
 return el.reportValidity()
}
function loadGoogle(){
 if(!clientId||window.google?.accounts?.oauth2||document.getElementById('meet-auth'))return
 const script=document.createElement('script')
 script.src='https://accounts.google.com/gsi/client'
 script.id='meet-auth'
 script.onerror=()=>script.remove()
 document.head.append(script)
}
function authorize(){
 return new Promise((resolve,reject)=>{
  const fail=()=>reject(Error('Autorização não concluída. Permita pop-ups e autorize o Google Agenda.'))
  if(!window.google?.accounts?.oauth2){loadGoogle();reject(Error('Aguarde o Google carregar e tente novamente.'));return}
  const timer=setTimeout(fail,120000)
  window.google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
   callback:r=>{clearTimeout(timer);r.access_token?resolve(r.access_token):fail()},error_callback:()=>{clearTimeout(timer);fail()}}).requestAccessToken()
 })
}
export function meetLink(event){
 const links=[event.meetUrl,event.hangoutLink,...(event.conferenceData?.entryPoints??[]).filter(x=>x.entryPointType==='video').map(x=>x.uri)]
 return links.find(url=>typeof url==='string'&&/^https:\/\/meet\.google\.com\/[a-z0-9-]+(?:[?#][^\s]*)?$/i.test(url))||''
}
export async function invite(entry,token,{lookup=false,onLink,progress=()=>{},existing=false}={}){

 const uid=entry.googleId
 if(!/^[0-9a-f]{32}$/.test(uid))throw Error('Identificador inválido.')
 async function api(path,method='GET',body,etag){
  const res=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
  if(res.status===409&&method==='POST')return api('/'+uid)
  if(res.status===404)throw Error('Evento não encontrado. Use a conta Google que criou a reunião.')
  if(!res.ok)throw Error(res.status===403?'O Google recusou o acesso. Confira as permissões do Agenda e do Meet.':'Não foi possível confirmar a operação no Google. Reabra a atividade para consultar o envio.')
  return res.json()
 }
 const instant=t=>({dateTime:entry.date+'T'+t+':00',timeZone:'America/Sao_Paulo'})
 const request=()=>({createRequest:{requestId:crypto.randomUUID(),conferenceSolutionKey:{type:'hangoutsMeet'}}})
 const attendees=contacts(entry.guests).map(email=>({email}))
 const creating=!lookup&&!existing&&!entry.meetUrl
 progress(creating?'Criando a sala e solicitando os convites…':'Consultando a reunião…')
 let event=!creating?await api('/'+uid):await api('?conferenceDataVersion=1&sendUpdates=all','POST',{attendees,id:uid,summary:entry.title,start:instant(entry.start),end:instant(entry.end),conferenceData:request(),guestsCanInviteOthers:false,guestsCanSeeOtherGuests:false})
 if(event.status==='cancelled')throw Error('Evento cancelado no Google Agenda.')
 if(!lookup&&event.conferenceData?.createRequest?.status?.statusCode==='failure')
  event=await api('/'+uid+'?conferenceDataVersion=1','PATCH',{conferenceData:request()},event.etag)
 for(let i=0;i<10&&!meetLink(event);i++){
  if(event.conferenceData?.createRequest?.status?.statusCode==='failure')break
  progress('Aguardando o link do Meet…')
  await sleep(1000)
  event=await api('/'+uid)
 }
 const url=meetLink(event)
 if(!url||event.status==='cancelled')throw Error('O link ainda não está disponível. Consulte a reunião antes de tentar enviar novamente.')
 const info={meetUrl:url,calendarUrl:event.htmlLink||'',invitePending:true,replies:null,missingGuests:[]}
 if(onLink)await onLink(info)
 progress('Conferindo os convidados no Google Agenda…')
 const missingFrom=event=>attendees.filter(a=>!event.attendees?.some(x=>x.email?.toLowerCase()===a.email))
 if(creating)event=await api('/'+uid)
 if(event.status==='cancelled')throw Error('Evento cancelado no Google Agenda.')
 const missing=missingFrom(event)
 if(!creating&&!lookup&&missing.length){
  if(event.attendeesOmitted)throw Error('Lista incompleta no Google. Confira o evento antes de atualizar.')
  progress('Adicionando os participantes ausentes…')
  await api('/'+uid+'?sendUpdates=all&conferenceDataVersion=1','PATCH',{attendees:[...(event.attendees||[]),...missing]},event.etag)
  event=await api('/'+uid)
 }
 const absent=missingFrom(event).map(a=>a.email)
 const replies=attendees.map(({email})=>{
  const guest=event.attendees?.find(x=>x.email?.toLowerCase()===email)
  return {email,state:guest?(guest.organizer?'organizer':guest.responseStatus||'needsAction'):'missing'}
 })
 return {...info,invitePending:absent.length>0,missingGuests:absent,replies,checkedAt:new Date().toISOString()}
}
const states=new Map([['accepted','Aceitou'],['declined','Recusou'],['tentative','Talvez'],['needsAction','Sem resposta'],['missing','Fora da lista'],['organizer','Organizador']])
export function replyPanel(a,esc){
 if(!a.googleId)return ''
 if(!Array.isArray(a.replies))return '<p>Consulte o Google Agenda para ver as respostas dos convidados.</p>'
 const stamp=new Date(a.checkedAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'})
 return '<section class="meet-replies"><h3>Respostas dos convidados</h3>'+
  a.replies.map(r=>'<div><span>'+esc(r.email)+'</span><b data-state="'+esc(r.state)+'">'+(states.get(r.state)||'Não informado')+'</b></div>').join('')+
  '<small>Consulta em '+esc(stamp)+'. Sem resposta não confirma a entrega do e-mail.</small></section>'
}
export function meetingProgress(){
 const panel=document.createElement('dialog')
 panel.className='meet-feedback'
 panel.setAttribute('aria-labelledby','meetHeading')
 panel.innerHTML='<div class="meet-symbol" aria-hidden="true"></div><h2 id="meetHeading">Google Meet</h2><p role="status"></p><button type="button" class="btn primary" hidden>Entendi</button>'
 document.body.append(panel)
 const text=panel.querySelector('p'),btn=panel.querySelector('button')
 const progress=message=>{text.textContent=message}
 progress('Autorize o acesso na janela do Google…')
 panel.oncancel=e=>e.preventDefault()
 panel.showModal()
 return {progress,close:()=>panel.remove(),finish(title,message,ok=false){
  panel.dataset.result=ok?'success':'warning'
  panel.querySelector('h2').textContent=title
  panel.querySelector('.meet-symbol').textContent=ok?'✓':'!'
  progress(message)
  btn.hidden=false
  btn.focus()
  return new Promise(resolve=>{
   panel.oncancel=null
   panel.onclose=()=>{panel.remove();resolve()}
   btn.onclick=()=>panel.close()
  })
 }}
}
export function inviteSummary(entry){
 const emails=contacts(entry.guests)
 const missing=entry.missingGuests||[]
 return (emails.length-missing.length)+' de '+emails.length+' endereços na lista do Google Agenda.'+
  (missing.length?' Ausentes: '+missing.join(', ')+'. Use a opção de enviar convites pendentes.':' A entrega na caixa de entrada não é confirmada pelo Google Agenda.')
}
export function meetActions(a,esc){
 const url=meetLink(a)
 return url?'<div class="tools"><a class="btn primary" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">Entrar no Meet</a><button type="button" class="btn" data-copy-meet="'+esc(url)+'">Copiar link</button></div>':''
}
document.addEventListener('click',async e=>{
 const btn=e.target.closest('[data-copy-meet]')
 if(!btn)return
 const url=meetLink({meetUrl:btn.dataset.copyMeet})
 if(!url)return
 try{await navigator.clipboard.writeText(url);btn.textContent='Link copiado';setTimeout(()=>btn.textContent='Copiar link',2200)}
 catch{window.prompt('Copie o link da reunião',url)}
})
export function meetingFields(data,a,esc,options,area){
 const choices=[['','Convidados avulsos'],...['advising','projects'].flatMap(k=>data[k].map(x=>[k+'/'+x.id,(k==='advising'?'Orientação':'Projeto')+' · '+x.title]))]
 const url=meetLink(a)
 return '<fieldset style="min-width:0;border:1px solid var(--line);border-radius:12px;padding:14px"><legend>Participantes e Google Meet</legend>'+
 '<label>Vincular a<select name="source">'+options(choices,a.source)+'</select></label>'+
 area('E-mails dos convidados (separe por vírgula ou linha)','guests',a.guests)+
 (url?'<p style="overflow-wrap:anywhere"><a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" style="color:var(--green);text-decoration:underline;text-underline-offset:3px">'+esc(url)+'</a></p>'+(/^https:\/\/(calendar|www)\.google\.com\//.test(a.calendarUrl)?'<a target="_blank" rel="noopener" href="'+esc(a.calendarUrl)+'">Google Agenda</a>':'')+'<p>Alterações locais não atualizam o evento no Google.</p>':'')+
 (url&&!a.invitePending?'': '<label style="display:flex;gap:8px;align-items:center"><input id="withMeet" style="width:20px;height:20px" type="checkbox" ' +(!clientId?'disabled':'')+'> '+(a.googleId?'Verificar e enviar convites pendentes':'Criar Meet e enviar convites ao salvar')+'</label><small>'+(clientId?'Horário de Brasília. O Google enviará título, horário e link aos e-mails acima.':'O administrador precisa configurar o Google Agenda. Você já pode salvar os participantes.')+'</small>')+
 '<p id="meetStatus" role="status"></p></fieldset>'
}
export function bindMeeting(data,a,form){
 const fields=form.elements
 const choice=fields.source,guests=fields.guests,check=form.querySelector('#withMeet'),status=form.querySelector('#meetStatus')
 function fill(){
  const [key,ref]=choice.value.split('/')
  const record=data[key]?.find(x=>x.id===ref)
  if(record){
   guests.value=record.emails||''
   if(!fields.title.value)fields.title.value=record.title
   fields.rad.value=key==='projects'?'7.3':'4.1'
  }
  guests.setCustomValidity('')
 }
 choice.onchange=fill
 if(!a.id&&a.source)fill()
 if(a.googleId){choice.disabled=true;guests.readOnly=true;loadGoogle()}
 if(check){
  check.onchange=()=>{
   if(check.checked)loadGoogle()
   form.querySelector('[type=submit]').textContent=check.checked?'Salvar e convidar':'Salvar'
  }
  check.onchange()
 }
 return {validate(){
  if(!validateContacts(guests,check?.checked))return false
  if(check?.checked&&(fields.until?.value||fields.status.value!=='ready')){
   status.textContent='Use uma atividade prevista sem repetição. Para uma série, salve primeiro e abra uma ocorrência para convidar.'
   return false
  }
  return true
 },enabled:()=>!!check?.checked,authorize,status}
}
