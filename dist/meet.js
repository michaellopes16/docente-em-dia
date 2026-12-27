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
  window.google.accounts.oauth2.initTokenClient({client_id:clientId,scope,include_granted_scopes:false,
   callback:r=>r.access_token?resolve(r.access_token):fail(),error_callback:fail}).requestAccessToken()
 })
}
export async function invite(entry,token){
 const uid=entry.googleId
 if(!/^[0-9a-f]{32}$/.test(uid))throw Error('Identificador inválido.')
 async function api(path,method='GET',body,etag){
  const res=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...(etag?{'If-Match':etag}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(15000)})
  if(res.status===409&&method==='POST')return api('/'+uid)
  if(!res.ok)throw Error(res.status===403?'O Google recusou o acesso. Confira as permissões do Agenda e do Meet.':'Não foi possível confirmar a operação no Google. Reabra a atividade para consultar o envio.')
  return res.json()
 }
 const instant=t=>({dateTime:entry.date+'T'+t+':00',timeZone:'America/Sao_Paulo'})
 const request=()=>({createRequest:{requestId:crypto.randomUUID(),conferenceSolutionKey:{type:'hangoutsMeet'}}})
 let event=await api('?conferenceDataVersion=1','POST',{id:uid,summary:entry.title,start:instant(entry.start),end:instant(entry.end),conferenceData:request(),guestsCanInviteOthers:false,guestsCanSeeOtherGuests:false})
 if(event.status==='cancelled')throw Error('Evento cancelado no Google Agenda.')
 if(event.conferenceData?.createRequest?.status?.statusCode==='failure')
  event=await api('/'+uid+'?conferenceDataVersion=1','PATCH',{conferenceData:request()},event.etag)
 for(let i=0;i<10&&!event.hangoutLink;i++){
  if(event.conferenceData?.createRequest?.status?.statusCode==='failure')break
  await sleep(1000)
  event=await api('/'+uid)
 }
 if(!/^https:\/\/meet\.google\.com\//.test(event.hangoutLink))throw Error('Meet ainda indisponível. Nenhum novo convite enviado. Tente novamente na atividade.')
 const attendees=contacts(entry.guests).map(email=>({email}))
 if(!attendees.every(a=>event.attendees?.some(x=>x.email.toLowerCase()===a.email)))
  await api('/'+uid+'?sendUpdates=all&conferenceDataVersion=1','PATCH',{attendees},event.etag)
 return {meetUrl:event.hangoutLink,calendarUrl:event.htmlLink||''}
}
export function meetingFields(data,a,esc,options,area){
 const choices=[['','Convidados avulsos'],...['advising','projects'].flatMap(k=>data[k].map(x=>[k+'/'+x.id,(k==='advising'?'Orientação':'Projeto')+' · '+x.title]))]
 const sent=/^https:\/\/meet\.google\.com\//.test(a.meetUrl)
 return '<fieldset style="min-width:0;border:1px solid var(--line);border-radius:12px;padding:14px"><legend>Participantes e Google Meet</legend>'+
 '<label>Vincular a<select name="source">'+options(choices,a.source)+'</select></label>'+
 area('E-mails dos convidados (separe por vírgula ou linha)','guests',a.guests)+
 (sent?'<p><a class="btn primary" target="_blank" rel="noopener" href="'+esc(a.meetUrl)+'">Entrar no Meet</a> '+(/^https:\/\/(calendar|www)\.google\.com\//.test(a.calendarUrl)?'<a target="_blank" rel="noopener" href="'+esc(a.calendarUrl)+'">Google Agenda</a>':'')+'</p><p>Convites solicitados. Mudanças e exclusões locais não alteram o evento no Google.</p>':
 '<label style="display:flex;gap:8px;align-items:center"><input id="withMeet" style="width:20px;height:20px" type="checkbox" '+(a.googleId?'checked ':'')+(!clientId?'disabled':'')+'> Criar Meet e enviar convites ao salvar</label><small>'+(clientId?'Horário de Brasília. O Google enviará título, horário e link aos e-mails acima.':'O administrador precisa configurar o Google Agenda. Você já pode salvar os participantes.')+'</small>')+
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
 if(a.googleId){choice.disabled=true;guests.readOnly=true}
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
