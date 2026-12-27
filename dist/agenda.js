import {replyPanel,meetingProgress,inviteSummary,meetingFields,bindMeeting,invite,meetActions,meetLink} from './meet.js'
// Categorias da RAD do IFCE, anexos da Resolução 171/2024.
const groups=[
 ['Aulas','Técnico ou licenciatura','Tecnologia, bacharelado ou pós','FIC de ensino'],
 ['Manutenção do ensino','Planejamento e preparação','Atendimento ao estudante','Criação de matriz EaD','Revisão de matriz EaD'],
 ['Apoio ao ensino','Encontro pedagógico ou reunião de gestão'],
 ['Orientação','TCC de graduação','Estágio supervisionado','Estágio com regra profissional específica','Monitoria','Coordenação de PIBID ou permanência'],
 ['Ensino extracurricular','Responsabilidade por laboratório','Projeto complementar'],
 ['Material EaD regular','Videoaulas','Livros'],
 ['Pesquisa e inovação','Coordenação com recursos internos ou sem fomento','Coordenação com fomento público externo','Participação em projeto','Orientação ou coorientação na pós','Bolsa de produtividade','Docente colaborador na pós','Docente permanente na pós','Parceria privada','Liderança de grupo','Editor-chefe','Revisão científica','Coordenação de comitê de ética','Relatoria em comitê de ética'],
 ['Extensão','Coordenação interna ou sem fomento','Coordenação com recursos externos','Participação em projeto','Coordenação de incubadora','Coordenação NAPNE ou NEABI','Participação NAPNE ou NEABI','Curso FIC','Planejamento FIC','Organização de evento'],
 ['Material FIC EaD','Videoaulas FIC','Livros FIC'],
 ['Gestão','Coordenação de curso','Coordenação de setor','Chefia de departamento','Direção','Assessoria da Reitoria','Implantação de campus','Assistência de pró-reitoria ou chefia de gabinete','Programa institucional','Coordenação NTEAD','Desenho pedagógico NTEAD','Administração do AVA'],
 ['Comissões e fiscalização','Conselho ou comissão permanente','CPA ou CPPD central','CPA ou CPPD local','Conselho externo','Colegiado','NDE','Processo disciplinar','Direção sindical','Fiscalização contratual'],
 ['Outras','Atividade administrativa ou personalizada']
]
const items=groups.flatMap(([group,...names],i)=>names.map((name,j)=>[(i+1)+'.'+(j+1),group+' · '+name]))
const labels=Object.fromEntries(items)
const palette=['#11604c','#87520a','#3b618c','#703e99','#086976','#813957','#264dad','#9d4722','#704572','#476126','#8b4050','#485e6c']
const mins=t=>t?Number(t.slice(0,2))*60+Number(t.slice(3)):0
const hours=m=>Math.floor(m/60)+'h'+(m%60?String(m%60).padStart(2,'0'):'')
const duration=x=>x.start&&x.end?mins(x.end)-mins(x.start):0
const monday=(date,shift)=>shift(date,-((new Date(date+'T12:00Z').getUTCDay()+6)%7))
export function planner({save,notify,read,today,shift,fmt,esc,button,input,area,select,options,editor,render,subject,id,dropItem,heading,boards,editLesson}){
 let focus,mode,kind
 function reset(){focus=today();mode=matchMedia('(max-width:700px)').matches?'day':'week';kind=''}
 reset()
 const all=()=>[...read().lessons.map(x=>({...x,lesson:true})),...(read().workEvents??[]).map(x=>({...x,lesson:false}))].sort((a,b)=>(a.date+(a.start||'')).localeCompare(b.date+(b.start||'')))
 const code=x=>x.rad||(x.lesson?'1':'12.1')
 const group=x=>Number(code(x).split('.')[0])
 const caption=x=>x.lesson?subject(x.subject)?.name:groups[group(x)-1][0]
 const timing=(x,required=false)=>'<div class="ag-pair">'+input('Início','start',x.start,'time',required?'required':'')+input('Fim','end',x.end,'time',required?'required':'')+'</div>'
 function valid(v){
  if((v.start||v.end)&&(!v.start||!v.end||v.end<=v.start)){
   const el=document.querySelector('#fields [name=end]')
   el.setCustomValidity('Informe início e fim no mesmo dia, com o fim após o início.')
   for(const n of ['start','end'])document.querySelector('#fields [name='+n+']').oninput=()=>el.setCustomValidity('')
   el.reportValidity();return false
  }
  focus=v.date
  return true
 }
 function lessonFields(x){
  return timing(x)+'<label>Modalidade da aula<select name="rad">'+options([['','A classificar'],...items.slice(0,3)],x.rad)+'</select></label>'
 }
 function work(key,source=""){
  const data=read(),a=data.workEvents?.find(x=>x.id===key)??{source}
  let meeting
  const form=document.querySelector('#editor')
  editor(key?'Editar atividade':'Nova atividade',
   '<div id="meetAccess">'+meetActions(a,esc)+replyPanel(a,esc)+(a.googleId?'<button type="button" class="btn" id="lookupMeet">'+(meetLink(a)?'Atualizar respostas':'Recuperar link do Meet')+'</button><small> Use a conta que criou a reunião. Nenhum convite será enviado.</small>':'')+'<div role="status" id="lookupInfo"></div></div>'+
   input('Atividade','title',a.title,'text','required maxlength="140" pattern=".*\\S.*"')+
   select('Categoria do PIT / RIT','rad',items.slice(3).map(([k,v])=>[k,(k==='12.1'?'':k+' · ')+v]),a.rad)+
   input('Data','date',a.date??focus,'date','required')+timing(a,true)+
   select('Situação','status',[['ready','Prevista'],['done','Realizada'],['cancel','Cancelada']],a.status)+
   (key?'':input('Repetir semanalmente até (opcional)','until','','date'))+
   meetingFields(data,a,esc,options,area)+
   area('Descrição ou referência do comprovante','evidence',a.evidence),async v=>{
    if(!valid(v)||!meeting.validate())return false
    if(meeting.enabled()){
     const dialog=document.querySelector('#dialog')
     const buttons=[...form.querySelectorAll('button,input,select,textarea')].filter(el=>!el.disabled)
     const lock=e=>e.preventDefault()
     dialog.addEventListener('cancel',lock)
     buttons.forEach(el=>el.disabled=true)
     let entry
     const existing=!!a.googleId,ui=meetingProgress()
     try{
      meeting.status.textContent='Autorize o Google Agenda…'
      const token=await meeting.authorize()
      if(read()!==data)return false
      entry=key?a:{id:id()}
      Object.assign(entry,v)
      entry.googleId??=id().replaceAll('-','')
      if(!key)(data.workEvents??=[]).push(entry)
      ui.progress('Salvando a atividade…')
      if(await save()===false)throw Error('Falha ao salvar. Nenhum convite solicitado.')
      meeting.status.textContent='Criando Meet e solicitando os convites…'
      Object.assign(entry,await invite(entry,token,{existing,progress:ui.progress,onLink:async info=>{
       Object.assign(entry,info)
       if(await save()===false)throw Error('Link disponível, mas não sincronizado. Salve a atividade novamente.')
      }}))
      if(await save()===false)throw Error('Convites solicitados, mas o link não foi sincronizado. Confira o Google Agenda.')
      await ui.finish(entry.invitePending?'Convites pendentes':'Reunião no Google Agenda',inviteSummary(entry),!entry.invitePending)
     }catch(err){
      await ui.finish('Confira a reunião',err.message)
      if(entry){
       render()
       work(entry.id)
       document.querySelector('#meetStatus').textContent=err.message
      }else meeting.status.textContent=err.message
      return false
     }finally{
      ui.close()
      buttons.forEach(el=>el.disabled=false)
      dialog.removeEventListener('cancel',lock)
     }
    }else if(key)Object.assign(a,v)
    else{
     const {until,...entry}=v
     if(until&&(until<v.date||until>shift(v.date,366))){
      const end=document.querySelector('[name=until]')
      end.setCustomValidity('Escolha uma data entre o início e os próximos 366 dias.')
      end.oninput=()=>end.setCustomValidity('');end.reportValidity();return false
     }
     for(let date=v.date;date<=(until||v.date);date=shift(date,7))
      (data.workEvents??=[]).push({...entry,date,id:id(),status:date===v.date?v.status:'ready'})
    }
    kind=''
    if(mode==='boards')mode='week'
    if(source)location.hash='agenda'
   },key?()=>dropItem(data.workEvents,key):null)
   meeting=bindMeeting(data,a,form)
   const lookup=form.querySelector('#lookupMeet')
   if(lookup)lookup.onclick=async()=>{
    const feedback=form.querySelector('#lookupInfo')
    const submit=form.querySelector('[type=submit]')
    const remove=form.querySelector('#remove')
    lookup.disabled=submit.disabled=remove.disabled=true
    const ui=meetingProgress()
    try{
     const token=await meeting.authorize()
     const result=await invite(a,token,{lookup:true,progress:ui.progress})
     if(read()!==data||!data.workEvents.includes(a))return
     Object.assign(a,result)
     const saved=await save()
     const message=inviteSummary(a)+(saved===false?' Falha ao sincronizar. Salve a atividade novamente.':'')
     await ui.finish(a.invitePending?'Convidados ausentes':'Consulta concluída',message,!a.invitePending&&saved!==false)
     if(lookup.isConnected){
      const current=new FormData(form)
      work(a.id)
      for(const [key,val] of current)if(form.elements.namedItem(key))form.elements.namedItem(key).value=val
      form.querySelector('#lookupInfo').textContent=message
     }
     render()
    }catch(err){await ui.finish('Não foi possível consultar',err.message);feedback.textContent=err.message}
    finally{ui.close();lookup.disabled=submit.disabled=remove.disabled=false}
   }
 }
 const short=d=>fmt(d,{day:'2-digit',month:'short'})
 function card(x,style=''){
  const state=x.status==='pending'?'Planejamento pendente':x.status==='done'?'✓ Realizada':x.status==='cancel'?'Cancelada':x.lesson?'Planejada':'Prevista'
  const time=x.start?x.start+'–'+x.end:'Sem horário'
  return '<button type="button" data-action="'+(x.lesson?'editLesson':'workEvent')+'" data-id="'+esc(x.id)+'" class="ag-card '+(x.status==='pending'?'ag-pending':x.status==='cancel'?'ag-cancel':'')+'" style="--tone:'+palette[group(x)-1]+';'+style+'" title="'+esc([time,x.title,caption(x),state].join(' · '))+'"><small>'+esc(time)+'</small><b>'+esc(x.title)+(x.meetUrl?' · Meet':x.googleId?' · Conferir envio':'')+'</b><small>'+esc(caption(x))+' · '+state+'</small></button>'
 }
 function column(events,first){
  let until=-1,cluster=[]
  const blocks=[]
  for(const x of events){
   if(mins(x.start)>=until){cluster=[];blocks.push(cluster)}
   cluster.push(x);until=Math.max(until,mins(x.end))
  }
  return blocks.map(list=>{
   const lanes=[]
   const assigned=list.map(x=>{
    let i=lanes.findIndex(end=>end<=mins(x.start))
    if(i<0)i=lanes.length
    lanes[i]=mins(x.end);return i
   })
   return list.map((x,i)=>card(x,'top:'+(mins(x.start)-first*60)*1.4+'px;height:'+duration(x)*1.4+'px;left:'+100*assigned[i]/lanes.length+'%;width:'+100/lanes.length+'%')).join('')
  }).join('')
 }
 function grid(days,events){
  const timed=events.filter(x=>duration(x)>0)
  const first=Math.floor(Math.min(420,...timed.map(x=>mins(x.start)))/60)
  const last=Math.ceil(Math.max(1080,...timed.map(x=>mins(x.end)))/60)
  const cells=f=>days.map(d=>'<div class="'+(d===today()?'ag-now':'')+'">'+f(d,events.filter(x=>x.date===d))+'</div>').join('')
  return '<div class="ag-scroll"><div class="ag-grid" style="--days:'+days.length+';--height:'+(last-first)*84+'px"><strong>Hora</strong>'+
   cells(d=>button(fmt(d,{weekday:'short',day:'numeric'}),'agDay','',d))+
   (events.some(x=>!duration(x))?'<small>Sem hora</small>'+cells((d,xs)=>xs.filter(x=>!duration(x)).map(x=>card(x)).join('')):'')+
   '<div class="ag-scale">'+Array.from({length:last-first},(_,i)=>'<small>'+String(first+i).padStart(2,'0')+':00</small>').join('')+'</div>'+
   cells((d,xs)=>'<div class="ag-track">'+column(xs.filter(x=>duration(x)>0),first)+'</div>')+'</div></div>'
 }
 function page(){
  const tabs='<div class="ag-tabs">'+[['day','Dia'],['week','Semana'],['list','Lista'],['boards','Disciplinas']].map(([k,label])=>'<button class="btn" data-action="agMode" data-id="'+k+'" aria-pressed="'+(mode===k)+'">'+label+'</button>').join('')+(mode==='boards'?'':button('Lembretes','lessonReminderSettings'))+button('PIT / RIT','agReport')+'</div>'
  if(mode==='boards')return tabs+boards()
  const start=mode==='day'?focus:monday(focus,shift)
  const days=Array.from({length:mode==='day'?1:7},(_,i)=>shift(start,i))
  const events=all().filter(x=>days.includes(x.date)&&(!kind||group(x)===Number(kind)))
  const total=events.filter(x=>x.status!=='cancel').reduce((n,x)=>n+duration(x),0)
  return heading('Planejamento docente','Agenda','',button('+ Atividade','agNew')+button('+ Nova aula','agLesson','primary'))+tabs+
   '<section class="panel ag-panel"><div class="ag-controls">'+button('Hoje','agToday')+'<button class="btn" aria-label="Anterior" data-action="agPrev">‹</button>'+input('','agDate',focus,'date','aria-label="Ir para data"')+'<button class="btn" aria-label="Próximo" data-action="agNext">›</button><strong>'+short(start)+(days.length>1?' – '+short(days.at(-1)):'')+'</strong><select aria-label="Filtrar atividades" id="agKind">'+options([['','Todas as atividades'],...groups.map(([name],i)=>[String(i+1),name])],kind)+'</select></div>'+
   events.filter(x=>!x.lesson&&x.googleId&&x.status!=='cancel').map(x=>
    '<div class="ag-controls" style="background:#f0f7f2;padding:10px;border-radius:12px"><b>'+esc(short(x.date)+' · '+x.start+' · '+x.title)+'</b>'+
    (meetLink(x)?meetActions(x,esc):button('Recuperar link do Meet','workEvent','',x.id))+'</div>').join('')+
   '<div class="ag-key"><span>Planejamento pendente</span> · '+events.filter(x=>x.lesson).length+' aula(s) · '+hours(total)+' com horário</div>'+
   (mode==='list'?days.map(d=>{const xs=events.filter(x=>x.date===d);return xs.length?'<h3>'+fmt(d,{weekday:'long',day:'numeric',month:'long'})+'</h3>'+xs.map(x=>card(x)).join(''):''}).join('')||'<p>Nenhuma atividade nesta semana.</p>':grid(days,events))+'</section>'
 }
 function report(){
  const data=read(),year=focus.slice(0,4),second=focus.slice(5,7)>'06'
  const cfg={...data.reportConfig}
  const credits={...cfg.credits}
  editor('PIT e RIT · semestre',
   select('Documento','doc',[['PIT','PIT · plano de trabalho'],['RIT','RIT · relatório de trabalho']],cfg.doc)+
   '<div class="ag-pair">'+input('De','from',cfg.from||year+(second?'-07-01':'-01-01'),'date','required')+
   input('Até','to',cfg.to||year+(second?'-12-31':'-06-30'),'date','required')+'</div>'+
   input('Semestre','semester',cfg.semester||year+(second?'.2':'.1'),'text','required')+
   '<div class="ag-pair">'+select('Regime','regime',[['40','40 h'],['DE','40 h DE'],['20','20 h']],cfg.regime)+
   input('Semanas letivas','weeks',cfg.weeks||20,'number','min="1" max="53" required')+'</div>'+
   input('Campus / setor','campus',cfg.campus)+input('Matrícula','registration',cfg.registration)+
   '<div id="agSummary"></div><p>O cálculo usa minutos da agenda. Confira pesos, limites e comprovantes na <a href="https://portal.ifce.edu.br/institucional/ensino/carga-horaria-docente/" target="_blank" rel="noopener">RAD do IFCE</a>. Salve para manter os ajustes ou imprima a versão atual.</p>',
   v=>{if(!refresh())return false;data.reportConfig={...v,credits};return true},null,button('Imprimir / PDF','agPrint'))
  const form=document.querySelector('#editor'),summary=form.querySelector('#agSummary')
  const values=()=>Object.fromEntries(new FormData(form))
  function refresh(){
   const v=values(),rit=v.doc==='RIT'
   if(!v.from||!v.to||v.from>v.to||!(+v.weeks>0)){
    summary.textContent='Confira as datas e as semanas letivas.';return false
   }
   const events=all().filter(x=>x.date>=v.from&&x.date<=v.to&&(rit?x.status==='done':x.status!=='cancel'))
   const grouped=new Map()
   for(const x of events){
    const k=code(x)
    if(!grouped.has(k))grouped.set(k,[])
    grouped.get(k).push(x)
   }
   const missing=events.filter(x=>!duration(x)).length
   const total=events.reduce((n,x)=>n+duration(x),0)
   const weekly=m=>(m/60/v.weeks).toFixed(2)
   const key=v.doc+'|'+v.from+'|'+v.to+'|'+v.regime
   let sum=0
   const rows=[...grouped.keys()].sort((a,b)=>a.localeCompare(b,'pt',{numeric:true})).map(k=>{
    const xs=grouped.get(k),minutes=xs.reduce((n,x)=>n+duration(x),0)
    const ref=key+'|'+k,title=(k==='1'?'Aulas · modalidade pendente':(k==='12.1'?'':k+' ')+labels[k])
    const value=credits[ref]??(k==='3.1'?'2':'')
    return '<tr><td>'+esc(title)+'</td><td>'+hours(minutes)+'</td><td><input type="number" step="0.01" min="0" max="40" aria-label="Horas semanais de '+esc(title)+'" data-credit="'+esc(ref)+'" value="'+esc(value)+'" placeholder="'+weekly(minutes)+'"></td></tr>'
   }).join('')
   summary.innerHTML='<h3>'+v.doc+' · '+events.length+' registro(s) · '+hours(total)+'</h3><p>'+(rit?'Somente aulas ministradas e atividades realizadas.':'Agenda atual, incluindo atividades realizadas e excluindo cancelamentos.')+' '+missing+' sem horário. Horas semanais estimadas pela média. Ajuste conforme a RAD. Apoio ao ensino usa 2 h quando registrado.</p><table><thead><tr><th>Atividade</th><th>Total</th><th>h/sem.</th></tr></thead><tbody>'+rows+'</tbody></table><strong id="agSum"></strong>'
   function update(){
    sum=0
    for(const el of summary.querySelectorAll('[data-credit]')){
     if(el.value!=='')credits[el.dataset.credit]=el.value
     else if(el.dataset.credit.endsWith('|3.1'))credits[el.dataset.credit]=''
     else delete credits[el.dataset.credit]
     sum+=Number(el.value||el.placeholder)
    }
    summary.querySelector('#agSum').textContent=sum.toFixed(2)+' h/semana'+(sum>(v.regime==='20'?20:40)?' · Acima do regime':'')
   }
   summary.oninput=update;update()
   return events
  }
  for(const el of form.querySelectorAll('select,[name=from],[name=to],[name=weeks]'))el.onchange=refresh
  refresh()
  form.querySelector('[data-action=agPrint]').onclick=e=>{
   e.stopPropagation()
   if(!form.reportValidity())return
   const events=refresh()
   if(!events)return
   const v=values(),paper=document.createElement('section')
   paper.className='ag-paper'
   const date=d=>d.split('-').reverse().join('/')
   paper.innerHTML='<h1>'+v.doc+' · '+(v.doc==='PIT'?'Plano':'Relatório')+' Individual de Trabalho</h1><p>'+[data.profile?.name||data.profile?.fullName||'Docente',v.registration,data.profile?.institution,v.campus,v.semester,v.regime==='DE'?'40 h DE':v.regime+' h'].filter(Boolean).map(esc).join(' · ')+'</p><p>'+date(v.from)+' a '+date(v.to)+' · '+v.weeks+' semanas letivas · Minuta para conferência</p>'
   const copy=summary.cloneNode(true)
   copy.querySelectorAll('input').forEach(el=>el.replaceWith(el.value||el.placeholder))
   paper.append(copy)
   paper.insertAdjacentHTML('beforeend','<h2>Registros da agenda</h2>'+events.map(x=>'<p>'+date(x.date)+' · '+esc(x.start?x.start+'–'+x.end:'Sem horário')+' · '+esc(caption(x))+' · '+esc(x.title)+' · '+esc(labels[code(x)]||'Aula')+' '+esc(x.evidence)+'</p>').join('')+'<p>Conferir limites e anexar comprovantes conforme a RAD.</p>')
   document.querySelector('.ag-paper')?.remove()
   document.body.append(paper)
   const cleanup=()=>paper.remove()
   window.addEventListener('afterprint',cleanup,{once:true})
   window.print()
  }

 }
 function show(next){mode=next;render()}
 const step=n=>{focus=shift(focus,n*(mode==='day'?1:7));render()}
 function change(el){
  if(el.name==='agDate'&&el.value){focus=el.value;render()}
  if(el.id==='agKind'){kind=el.value;render()}
 }
 return {page,reset,change,lessonFields,valid,board:()=>{mode='boards'},actions:{
  agMode:show,agToday:()=>{focus=today();render()},agNext:()=>step(1),agPrev:()=>step(-1),
  agDay:d=>{focus=d;show('day')},agLesson:()=>{kind='';editLesson('','',focus)},
  scheduleMeeting:source=>work('',source),agNew:()=>work(''),workEvent:key=>work(key),agReport:report
 }}
}
