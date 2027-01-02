import {scheduleBlock,teachingHours,reportModel,editable,printable} from './reports.js'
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
 let focus,mode,kind,draft
 function reset(){draft=null;focus=today();mode=matchMedia('(max-width:700px)').matches?'day':'week';kind=''}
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
 document.addEventListener('click',e=>{
  const menu=document.querySelector('.ag-more[open]')
  if(menu&&(!menu.contains(e.target)||e.target.closest('button')))menu.open=false
 })
 document.addEventListener('keydown',e=>{
  const menu=document.querySelector('.ag-more[open]')
  if(menu&&e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus()}
 })
 function page(){
  const views=[['day','Dia'],['week','Semana'],['list','Lista'],['boards','Disciplinas']]
  const tabs='<div class="ag-toolbar"><div class="ag-tabs">'+views.map(([k,label])=>'<button class="btn" data-action="agMode" data-id="'+k+'" aria-pressed="'+(mode===k)+'">'+label+'</button>').join('')+'</div>'+
    '<select id="agView" aria-label="Visualização da agenda">'+options(views,mode)+'</select>'+
    '<details class="ag-more"><summary class="btn">Mais ▾</summary><div>'+button('Lembretes','lessonReminderSettings')+button('PIT / RIT','agReport')+'</div></details></div>'
  if(mode==='boards')return tabs+boards()
  const start=mode==='day'?focus:monday(focus,shift)
  const days=Array.from({length:mode==='day'?1:7},(_,i)=>shift(start,i))
  const events=all().filter(x=>days.includes(x.date)&&(!kind||group(x)===Number(kind)))
  const total=events.filter(x=>x.status!=='cancel').reduce((n,x)=>n+duration(x),0)
  const pending=events.filter(x=>x.status==="pending").length, lessons=events.filter(x=>x.lesson&&x.status!=="cancel").length
  const next=events.length?null:all().find(x=>x.lesson&&x.date>days.at(-1)&&x.status!=='cancel'&&(!kind||group(x)===Number(kind)))
  const blank=events.length?'':'<div class="ag-empty"><b>'+(kind?'Sem resultados para este filtro.':'Nenhuma atividade '+(mode==='day'?'neste dia.':'nesta semana.'))+'</b>'+
    (kind?button('Limpar filtro','agClear'):next?button('Próxima aula · '+short(next.date)+' →','agDay','',next.date):button('Agendar aula','agLesson'))+'</div>'
  return '<div class="ag-head"><h1>Agenda</h1><div>'+button('+ Atividade','agNew')+button('+ Nova aula','agLesson','primary')+'</div></div>'+tabs+
   '<section class="panel ag-panel"><div class="ag-controls">'+button('Hoje','agToday')+'<button class="btn" aria-label="Anterior" data-action="agPrev">‹</button>'+input('','agDate',focus,'date','aria-label="Ir para data"')+'<button class="btn" aria-label="Próximo" data-action="agNext">›</button><strong>'+short(start)+(days.length>1?' – '+short(days.at(-1)):'')+'</strong><select aria-label="Filtrar atividades" id="agKind">'+options([['','Todas as atividades'],...groups.map(([name],i)=>[String(i+1),name])],kind)+'</select></div>'+
   events.filter(x=>!x.lesson&&x.googleId&&x.status!=='cancel').map(x=>
    '<div class="ag-controls" style="background:#f0f7f2;padding:10px;border-radius:12px"><b>'+esc(short(x.date)+' · '+x.start+' · '+x.title)+'</b>'+
    (meetLink(x)?meetActions(x,esc):button('Recuperar link do Meet','workEvent','',x.id))+'</div>').join('')+
   (events.length?'<div class="ag-key">'+(pending?'<span>'+pending+' para planejar</span> · ':'')+lessons+(lessons===1?' aula':' aulas')+' · '+'Carga horária de '+hours(total)+'</div>':'')+
   (blank||
   (mode==='list'?days.map(d=>{const xs=events.filter(x=>x.date===d);return xs.length?'<h3>'+fmt(d,{weekday:'long',day:'numeric',month:'long'})+'</h3>'+xs.map(x=>card(x)).join(''):''}).join('')||'<p>Nenhuma atividade nesta semana.</p>':grid(days,events)))+'</section>'
 }
 function report(){
  const data=read(),year=focus.slice(0,4),second=focus.slice(5,7)>'06'
  const cfg=draft??data.reportConfig??{}
  draft=null
  const profile=data.profile??{}
  const identity={suggestedRegime:!profile.regime,teacher:profile.name||'',institution:profile.institution||'',campus:profile.campus||'',department:profile.department||'',registration:profile.registration||'',email:profile.contactEmail||'',bond:profile.bond||'',regime:profile.regime||'40'}
  const info=[identity.teacher,identity.institution,identity.campus,identity.department,profile.regime?(profile.regime==='DE'?'40 h DE':profile.regime+' h'):'40 h sugeridas'].filter(Boolean)
  const credits={...cfg.credits}
  const autoCodes=['2.1','2.2','3.1']
  editor('PIT e RIT · semestre',
   select('Documento','doc',[['PIT','PIT · plano de trabalho'],['RIT','RIT · relatório de trabalho']],cfg.doc)+
   '<div class="ag-pair">'+input('De','from',cfg.from||year+(second?'-07-01':'-01-01'),'date','required')+
   input('Até','to',cfg.to||year+(second?'-12-31':'-06-30'),'date','required')+'</div>'+
   '<div class="ag-pair">'+input('Semestre','semester',cfg.semester||year+(second?'.2':'.1'),'text','required')+
   input('Semanas letivas','weeks',cfg.weeks||20,'number','min="1" max="53" required')+'</div>'+
   '<section id="loadReview" role="status" style="padding:14px;border-radius:12px;line-height:1.5"></section>'+
   '<section style="background:#eff6ef;padding:12px;border-radius:12px;overflow-wrap:anywhere"><strong>Meu perfil</strong><p>'+esc(info.join(' · '))+'</p>'+
   '<button type="button" class="btn" id="editReportProfile">'+(profile.name&&profile.institution&&profile.campus&&profile.department?'Editar':'Completar')+' perfil</button></section>'+
   '<details><summary>Observações e comprovantes</summary>'+area('Observações','remarks',cfg.remarks)+
   '<label style="display:flex;gap:8px"><input type="checkbox" name="includeDetails" '+(cfg.includeDetails?'checked':'')+' style="width:18px">Incluir descrições e referências da agenda</label></details>'+
   '<p class="muted">Planejamento, atendimento e reuniões são calculados pela carga semanal de aulas. Os horários agendados não são somados de novo.</p>'+
   '<section id="schedulePreview" aria-live="polite"></section><div id="agSummary"></div><p>O cálculo usa minutos da agenda. Confira pesos, limites e comprovantes na <a href="https://portal.ifce.edu.br/institucional/ensino/carga-horaria-docente/" target="_blank" rel="noopener">RAD do IFCE</a>. Salve para manter os ajustes ou imprima a versão atual.</p>',
   v=>{if(!refresh())return false;data.reportConfig={...v,credits};return true},null,button('Word (.docx)','agWord')+button('Imprimir / PDF','agPrint'))
  const form=document.querySelector('#editor'),summary=form.querySelector('#agSummary')
  const values=()=>({...Object.fromEntries(new FormData(form)),...identity})
  form.querySelector('#editReportProfile').onclick=()=>{
   draft={...Object.fromEntries(new FormData(form)),credits}
   document.querySelector('#dialog').close()
   location.hash='perfil'
  }
  const toEntries=(events,v)=>events.map(x=>{
   const course=x.lesson?subject(x.subject):null
   const label=x.lesson?[course?.name,course?.group].filter(Boolean).join(' · ')||x.title:x.title
   const slot=x.lesson?label:labels[code(x)]?.split(' · ').at(-1)||caption(x)
   return {key:code(x),date:x.date,start:x.start,end:x.end,
    slot:x.lesson||!label||slot===label?slot:slot+' · '+label,
    detail:label+(v.includeDetails&&x.evidence?' · '+x.evidence:'')}
  })
  const preview=form.querySelector('#schedulePreview')
  function refresh(){
   preview.replaceChildren()
   const review=form.querySelector('#loadReview')
   review.textContent=''
   const v=values(),rit=v.doc==='RIT'
   if(!v.from||!v.to||v.from>v.to||!(+v.weeks>0)){
    review.textContent=summary.textContent='Confira as datas e as semanas letivas.';return false
   }
   const events=all().filter(x=>x.date>=v.from&&x.date<=v.to&&(rit?x.status==='done':x.status!=='cancel'))
   const entries=toEntries(events,v)
   const noTime=entries.filter(x=>!x.start||!x.end)
   const pending=rit?all().filter(x=>x.date>=v.from&&x.date<=v.to&&!['done','cancel'].includes(x.status)).length:0
   preview.innerHTML='<h3>Quadro semanal da agenda</h3><p>'+ (entries.length-noTime.length)+' registro(s) com horário no '+v.doc+'.'+
    (pending?' '+pending+' não concluído(s) fora do RIT.':'')+'</p>'+
    (noTime.length?'<details><summary>Sem horário definido ('+noTime.length+')</summary><ul>'+noTime.map(x=>'<li>'+esc(short(x.date)+' · '+x.slot)+'</li>').join('')+'</ul></details>':'')+
    (entries.length>noTime.length?'<div class="ag-week-preview" tabindex="0" aria-label="Horários do semestre">'+printable([scheduleBlock(entries,rit)])+'</div>':'<p>Confira as datas do semestre e os horários registrados na agenda.</p>')
   const issues=[]
   const absent=[['teacher','nome'],['campus','campus'],['institution','instituição'],['department','departamento']].filter(([key])=>!v[key]).map(([,label])=>label)
   if(absent.length)issues.push('Complete o perfil ('+absent.join(', ')+').')
   if(v.suggestedRegime)issues.push('Regime ausente. Usamos 40 h provisoriamente.')
   if(!events.length)issues.push(rit?'Nenhuma atividade realizada no período.':'Agenda vazia no período.')
   if(noTime.length)issues.push('Sem horário definido: '+noTime.length+'. Confira o quadro semanal.')
   if(pending)issues.push('Fora do RIT por falta de conclusão: '+pending+'.')
   const unclassified=events.filter(x=>code(x)==='1').length
   if(unclassified)issues.push('Aulas sem modalidade: '+unclassified+'.')
   const timed=events.filter(x=>duration(x)>0)
   let latest='',day='',clashes=0
   for(const x of timed){
    if(x.date!==day){day=x.date;latest=''}
    if(x.start<latest)clashes++
    if(x.end>latest)latest=x.end
   }
   if(clashes)issues.push('Horários sobrepostos: '+clashes+'. Confira se há horas em duplicidade.')
   const grouped=new Map()
   for(const x of events){
    const k=code(x)
    if(!grouped.has(k))grouped.set(k,[])
    grouped.get(k).push(x)
   }
   for(const k of autoCodes)if(!grouped.has(k))grouped.set(k,[])
   if(![...grouped.keys()].some(k=>k==='1'||k.startsWith('1.')))grouped.set('1',[])
   const missing=events.filter(x=>!duration(x)).length
   const total=events.reduce((n,x)=>n+duration(x),0)
   const weekly=m=>(m/60/v.weeks).toFixed(2)
   const key=v.doc+'|'+v.from+'|'+v.to+'|'+v.regime
   let sum=0
   const rows=[...grouped.keys()].sort((a,b)=>a.localeCompare(b,'pt',{numeric:true})).map(k=>{
    const xs=grouped.get(k),minutes=xs.reduce((n,x)=>n+duration(x),0)
    const ref=key+'|'+k,title=(k==='1'?'Aulas · modalidade pendente':(k==='12.1'?'':k+' ')+labels[k])
    const value=credits[ref]??''
    return '<tr><td>'+esc(title)+'<small class="auto-tag"></small>'+'</td><td>'+hours(minutes)+'</td><td><input type="number" step="0.01" min="0" max="40" aria-label="Horas semanais de '+esc(title)+'" data-credit="'+esc(ref)+'" value="'+esc(value)+'" placeholder="'+weekly(minutes)+'"></td></tr>'
   }).join('')
   summary.innerHTML='<h3>'+v.doc+' · '+events.length+' registro(s) · '+hours(total)+'</h3><p>'+(rit?'Somente aulas ministradas e atividades realizadas.':'Agenda atual, incluindo atividades realizadas e excluindo cancelamentos.')+' '+missing+' sem horário. Horas semanais estimadas pela média. Ajuste conforme a RAD. Confira os créditos de aula no campo h/sem. Deixe em branco para usar o cálculo automático.</p><p id="autoNote"></p><table><thead><tr><th>Atividade</th><th>Agenda</th><th>h/sem.</th></tr></thead><tbody>'+rows+'</tbody></table><strong id="agSum"></strong>'
   summary.insertAdjacentHTML('beforeend','<button class="btn" id="restoreLoad" type="button">Restaurar planejamento, atendimento e reuniões</button>')
   function update(){
    const fields=[...summary.querySelectorAll('[data-credit]')]
    const codeOf=el=>el.dataset.credit.split('|').at(-1)
    const base=fields.filter(el=>/^1(\.|$)/.test(codeOf(el))).reduce((n,el)=>n+Math.round(100*Number(el.value||el.placeholder)),0)/100
    const auto=teachingHours(v.regime,base)
    summary.querySelector('#autoNote').textContent='Base de aulas: '+base.toLocaleString('pt-BR')+' h/sem. '+(base>20?'Acima de 20 h. Cálculo auxiliar limitado a 20 h. ':'')+
     (v.regime==='20'?'Atendimento: 20% sem a fração, até 2 h, conforme o exemplo do anexo II. Planejamento: 80%, até 4 h.':'Atendimento: 20% arredondados para cima, até 4 h. Planejamento: saldo após atendimento, até 14 h.')+(events.length?' Reuniões pedagógicas: 2 h.':' Sem registros, as estimativas ficam zeradas.')
    for(const el of fields){
     const k=codeOf(el)
     const automatic=autoCodes.includes(k)
     if(automatic)el.placeholder=(events.length?auto[k]:0).toFixed(2)
     el.dataset.origin=el.value!==''?'Ajuste manual':automatic?'Estimativa':'Média da agenda'
     el.closest('tr').querySelector('.auto-tag').textContent=el.dataset.origin
    }
    sum=0
    for(const el of summary.querySelectorAll('[data-credit]')){
     if(el.value!=='')credits[el.dataset.credit]=el.value
     else delete credits[el.dataset.credit]
     sum+=Number(el.value||el.placeholder)
    }
    const limit=v.regime==='20'?20:40
    const warnings=[...issues]
    if(Math.round(sum*100)>limit*100)warnings.push('Total acima do regime de '+limit+' h.')
    const estimated=fields.filter(el=>el.dataset.origin==='Estimativa'&&Number(el.placeholder)>0).length
    if(rit&&estimated)warnings.push('Confira as estimativas do RIT. Informe as horas realizadas, inclusive zero, se necessário.')
    review.style.background=warnings.length?'#fff3d7':'#e8f4e5'
    review.innerHTML='<strong>'+v.doc+' · '+sum.toFixed(2).replace('.',',')+' de '+limit+' h/semana</strong><br>'+hours(total)+' na agenda · '+estimated+' estimativa(s) · '+fields.filter(el=>el.value!=='').length+' ajuste(s)'+(warnings.length?'<ul>'+warnings.map(msg=>'<li>'+esc(msg)+'</li>').join('')+'</ul>':'')
    summary.querySelector('#agSum').textContent=sum.toFixed(2)+' h/semana'+(sum>(v.regime==='20'?20:40)?' · Acima do regime':'')
   }
   summary.querySelector('#restoreLoad').onclick=()=>{
    for(const el of summary.querySelectorAll('[data-credit]'))if(autoCodes.includes(el.dataset.credit.split('|').at(-1)))el.value=''
    update()
   }
   summary.oninput=update;update()
   return events
  }
  for(const el of form.querySelectorAll('select,[name=from],[name=to],[name=weeks]'))el.onchange=refresh
  refresh()
  for(const action of ['agPrint','agWord'])form.querySelector('[data-action='+action+']').onclick=e=>{
   e.stopPropagation()
   if(!form.checkValidity())form.querySelector('details').open=true
   if(!form.reportValidity())return
   const events=refresh()
   if(!events)return
   const v=values()
   const loads=new Map([...summary.querySelectorAll('[data-credit]')].map(el=>[el.dataset.credit.split('|').at(-1),Number(el.value||el.placeholder)]))
   const entries=toEntries(events,v)
   v.origins=new Map([...summary.querySelectorAll('[data-credit]')].map(el=>[el.dataset.credit.split('|').at(-1),el.dataset.origin]))
   const blocks=reportModel(v,entries,groups,loads)
   if(action==='agWord'){
    const link=document.createElement('a')
    link.download=v.doc+'-'+v.semester.replace(/[^0-9a-z.-]/gi,'-')+'.docx'
    link.href=URL.createObjectURL(editable(blocks))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    return
   }
   const paper=document.createElement('section')
   paper.className='ag-paper rad-report'
   paper.innerHTML=printable(blocks)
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
  if(el.id==='agView')show(el.value)
  if(el.name==='agDate'&&el.value){focus=el.value;render()}
  if(el.id==='agKind'){kind=el.value;render()}
 }
 return {page,reset,hasDraft:()=>!!draft,discardDraft:()=>{draft=null},change,lessonFields,valid,board:()=>{mode='boards'},actions:{
  agClear:()=>{kind='';render()},agMode:show,agToday:()=>{focus=today();render()},agNext:()=>step(1),agPrev:()=>step(-1),
  agDay:d=>{focus=d;show('day')},agLesson:()=>{kind='';editLesson('','',focus)},
  scheduleMeeting:source=>work('',source),agNew:()=>work(''),workEvent:key=>work(key),agReport:report
 }}
}
