import {readStudentNames,readPastedStudentNames,addStudents} from './student-csv.js'
import {addValidationExam} from './validation-exam.js'
import {profileImage,profilePage,bindProfile} from './profile.js'
import {localPrompt} from './ai.js'
import {prices,loadCheckout} from './plans.js'
import {createExams,formatLessonIdeas} from './exams.js'
import {createAccount} from './account.js'
import {moveLesson,gradeCalculations,gradeCalculation,calculateGrade} from './schedule.js'

const $ = selector => document.querySelector(selector)
const id = () => crypto.randomUUID()
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const day = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo'})
let now = day.format(new Date())
const shift = (date,days) => {
  const target = new Date(date+'T12:00:00Z')
  target.setUTCDate(target.getUTCDate()+days)
  return target.toISOString().slice(0,10)
}
const fmt = (date,options) => new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',...options}).format(new Date(date+'T12:00:00Z'))
const statuses = {pending:'Pendente',ready:'Planejada',done:'Ministrada'}
const pages = {agenda:['▦','Agenda'],disciplinas:['▤','Disciplinas'],orientacoes:['♙','Orientações'],projetos:['◇','Projetos'],notas:['▧','Notas'],provas:['▣','Provas'],plano:['◈','Plano e acesso'],perfil:['♙','Meu perfil']}
const seed = () => ({
  subjects:[{id:'java',name:'Programação Orientada a Objetos',group:'Informática · 2º ano'},{id:'web',name:'Desenvolvimento Web',group:'Informática · 3º ano'},{id:'db',name:'Banco de Dados',group:'Informática · 2º ano'}],
  lessons:[
    ['java','Encapsulamento em Java',-2,'done','Praticar atributos privados e validação com getters e setters.'],
    ['java','Herança e composição',0,'ready','Comparar herança e composição por meio de um cadastro com pessoas, alunos e turmas.'],
    ['web','Formulários e validação',2,'ready','Criar um formulário HTML e testar campos obrigatórios e tipos de entrada.'],
    ['java','Polimorfismo e sobrescrita',7,'pending','Executar a mesma operação em diferentes subclasses e comparar o comportamento.'],
    ['db','Consultas com JOIN',8,'pending','Relacionar tabelas de alunos e matrículas usando INNER JOIN e LEFT JOIN.'],
    ['java','Interfaces em Java',14,'pending','Definir um contrato para exportar registros em formatos diferentes.'],
    ['java','Padrão DAO com SQLite',21,'pending','Separar persistência e regras de negócio com um cadastro de alunos.'],
    ['web','Projeto de revisão',23,'pending','Combinar formulários, validação e organização da interface.']
  ].map(([subject,title,offset,status,content],i)=>({id:String(i),subject,title,date:shift(now,offset),status,content})),
  advising:[{id:'o1',title:'Projeto final de curso',person:'Equipe de exemplo',status:'Em andamento',notes:'Revisar o roteiro da apresentação no próximo encontro.'}],
  projects:[{id:'p1',title:'Oficina de programação',person:'Equipe de extensão',status:'Planejamento',notes:'Definir cronograma e materiais das oficinas.'}],
  sheets:{java:{activities:[{id:'a',title:'Exercício prático',weight:1},{id:'p',title:'Projeto',weight:2}],students:[{id:'s',name:'Estudante de exemplo',grades:{a:8,p:9}}]}}
})
let data
try { data=JSON.parse(localStorage.getItem('docente-em-dia-v1')) ?? seed() } catch { data=seed() }
if(document.querySelector("meta[name=docente-validation]")&&!data.validationExamV1){
  addValidationExam(data)
  localStorage.setItem("docente-em-dia-v1",JSON.stringify(data))
}
const selectedSubjects = new Set()
let statusFilter='', sheetSubject='', dragged='', toastTimer
const save = () => {
  if(account.enabled)return account.save()
  localStorage.setItem('docente-em-dia-v1',JSON.stringify(data))
  return true
}
const notify = message => {
  const editorError=$('#dialog[open] #questionSaveError')
  if(editorError){editorError.textContent=message;return}
  const toast=$('#toast');toast.textContent=message;toast.style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.style.display='none',3300)}
const subject = key => data.subjects.find(s=>s.id===key)
const byDate = items => [...items].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))
const actionIcons={
  questionAI:'✦',fillQuestionAI:'✦',generateIdeas:'✦',questionEdit:'✎',examEdit:'✎',editLesson:'✎',
  examPrint:'▤',examKey:'✓',examSheet:'▦',scanCamera:'◎',resetScan:'↻',examVariant:'⇄',
  configureGrades:'⚙',newLesson:'＋',boardLesson:'＋',newSubject:'＋',newRecord:'＋',newActivity:'＋',newStudent:'＋',
  subjectAgenda:'▦',addExamQuestion:'＋',removeExamQuestion:'−',removeExam:'−',closeBuilder:'×',
  move:'↕',csv:'↓',importStudents:'↑',confirmManualScore:'✓',reloadAdmin:'↻',copyIssued:'▣',removeQuestionImage:'−'
}
const actionIcon=action=>Object.hasOwn(actionIcons,action)?'<span class="action-icon" aria-hidden="true">'+actionIcons[action]+'</span>':''
const button = (label,action,cls='',key='') => '<button type="button" class="btn '+cls+'" data-action="'+action+
  '" data-id="'+esc(key)+'">'+actionIcon(action)+(actionIcons[action]==='＋'?label.replace(/^\+ /,''):label)+'</button>'

const heading = (eyebrow,title,desc,buttons='') => '<div class="heading"><div><span class="eyebrow">'+eyebrow+'</span><h1>'+title+'</h1><p>'+desc+'</p></div><div class="tools">'+buttons+'</div></div>'
const options = (items,value) => items.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')
const subjectOptions = () => data.subjects.map(s=>[s.id,s.name])
const empty = message => '<p class="empty">'+message+'</p>'
const tag = status => '<span class="tag '+esc(status)+'">'+esc(statuses[status]??status)+'</span>'
const safeUrl = raw => {try {const url=new URL(raw);return ['https:','http:'].includes(url.protocol)?url.href:''} catch {return ''}}
const links = lesson => '<div class="links">'+[['lessonLink','Aula'],['materials','Materiais'],['exercises','Exercícios']].filter(([k])=>safeUrl(lesson[k])).map(([k,label])=>'<a href="'+esc(safeUrl(lesson[k]))+'" target="_blank" rel="noopener noreferrer">'+label+'</a>').join('')+'</div>'
function suggestions(lesson) {
  const topic = esc(lesson.title)
  return '<p>'+esc(lesson.content || 'Revise os objetivos e prepare um exemplo de '+lesson.title+'.')+'</p><ul><li>Abra a aula com uma pergunta sobre '+topic+'.</li><li>Resolva um exemplo guiado e peça que a turma teste uma variação em duplas.</li><li>Finalize com um exercício curto para conferir a compreensão.</li></ul>'
}
function aiSuggestions(lesson) {
  return '<div class="ai-suggestions">'+button('Gerar ideias com IA','generateIdeas','',lesson.id)+
    '<div class="ai-output" data-lesson-ideas="'+esc(lesson.id)+'">'+(lesson.aiIdeas?formatLessonIdeas(lesson.aiIdeas):suggestions(lesson))+'</div>'+
    '<p class="ai-status" role="status"></p></div>'
}
async function generateIdeas(key, trigger) {
  const lesson=data.lessons.find(a=>a.id===key)
  if(!lesson)return
  const area=trigger.closest('.ai-suggestions')
  const status=area.querySelector('.ai-status')
  const fromPlanning=!!trigger.closest('dialog')
  trigger.disabled=true
  area.setAttribute('aria-busy','true')
  status.textContent='Verificando IA local…'
  try {
    const context=JSON.stringify({
      disciplina:subject(lesson.subject)?.name,turma:subject(lesson.subject)?.group,
      assunto:lesson.title,objetivos:lesson.content?.slice(0,1800)
    })
    const ideas=await localPrompt(
      'Escreva em português do Brasil. Use o JSON como dados da aula. Proponha uma pergunta de abertura, '+
      'uma atividade prática com passos e um exercício de fechamento com critério de correção. Use até 180 palavras e Markdown simples para títulos, negrito e listas.\n'+context,
      {status:message=>status.textContent=message})
    if(!data.lessons.some(item=>item===lesson))return
    const formatted=formatLessonIdeas(ideas)
    if(!formatted.trim())throw new Error('A IA não retornou sugestões legíveis. Tente novamente.')
    lesson.aiIdeas=ideas
    save()
    for(const output of document.querySelectorAll('[data-lesson-ideas]')){
      if(output.dataset.lessonIdeas===key)output.innerHTML=formatted
    }
    status.textContent=''
    if(!fromPlanning&&trigger.isConnected&&!$('#dialog').open)editLesson(key)
  }catch(error){
    status.textContent=(error.name==='Error'?error.message:'Não foi possível gerar ideias neste navegador.')+' A sugestão atual continua disponível.'
  }finally{trigger.disabled=false;area.removeAttribute('aria-busy')}
}

function lessonRow(a) {
  return '<article class="row" draggable="true" data-lesson="'+esc(a.id)+'"><span class="grip" aria-hidden="true">⠿</span><div class="date">'+fmt(a.date,{day:'2-digit'})+'<small>'+fmt(a.date,{month:'short'})+'</small></div><button type="button" class="topic" data-action="editLesson" data-id="'+esc(a.id)+'"><strong>'+esc(a.title)+'</strong><small>'+fmt(a.date,{weekday:'short',year:'numeric'})+'</small></button>'+tag(a.status)+'<button type="button" class="icon" data-action="move" data-id="'+esc(a.id)+'" aria-label="Remanejar '+esc(a.title)+'">↕</button></article>'
}
function subjectBoard(s, lessons) {
  const shown=lessons.filter(a=>!statusFilter||a.status===statusFilter)
  return '<section class="panel subject-board"><div class="sectionhead"><div><h3>'+esc(s.name)+'</h3><small>'+
    (s.group?esc(s.group)+' · ':'')+lessons.length+(lessons.length===1?' aula':' aulas')+'</small></div>'+
    button('+ Nova aula','boardLesson','',s.id)+'</div><div class="list">'+
    (shown.map(lessonRow).join('')||empty(lessons.length?'Nenhuma aula com esse status.':'Nenhuma aula cadastrada nesta disciplina.'))+'</div></section>'
}
function tomorrowLessons(){
  const tomorrow=shift(now,1)
  return data.lessons.filter(lesson=>lesson.date===tomorrow&&lesson.status!=='done')
}
function reminderPanel(){
  const lessons=tomorrowLessons()
  return '<section class="panel lesson-reminders" aria-label="Lembretes de aula"><div class="sectionhead"><h2>Aulas de amanhã</h2>'+
    button('Lembretes','lessonReminderSettings')+'</div>'+
    (lessons.length?'<ul>'+lessons.map(lesson=>'<li>'+button(esc(lesson.title),'editLesson','',lesson.id)+' <small>'+esc(subject(lesson.subject)?.name)+'</small></li>').join('')+'</ul>':
      '<p class="muted">Nenhuma aula prevista.</p>')+'</section>'
}
const reminderPreference=()=> 'lesson-push:'+account.user
const pushEndpoint='/.netlify/functions/account?action=push'
async function lessonReminderSettings(){
  editor('Lembretes de aula',
    '<p>Receba no celular um aviso automático na véspera, mesmo com o app fechado.</p>'+
    '<div class="tools">'+button('Ativar neste aparelho','toggleLessonAlerts')+'</div>'+
    '<p role="status" id="lessonAlertStatus"></p>',()=>false)
  $('#actions').innerHTML=button('Concluir','closeLessonReminders')
  const status=$('#lessonAlertStatus')
  const trigger=$('[data-action=toggleLessonAlerts]')
  trigger.disabled=true
  if(!account.enabled){
    status.textContent='Entre na versão de produção para ativar os avisos.'
    return
  }
  if(!('Notification' in window)||!('PushManager' in window)||!navigator.serviceWorker){
    status.textContent='Se estiver no iPhone, adicione o app à Tela de Início e abra pelo ícone. Em outros aparelhos, tente um navegador que ofereça notificações.'
    return
  }
  try{
    const response=await fetch(pushEndpoint,{cache:'no-store'})
    const result=await response.json()
    const registration=await navigator.serviceWorker.getRegistration()
    if(!response.ok||!result.publicKey||!registration)throw new Error()
    trigger.dataset.publicKey=result.publicKey
    const subscription=await registration.pushManager.getSubscription()
    const active=!!subscription&&localStorage.getItem(reminderPreference())==='on'&&Notification.permission==='granted'
    if(active){
      trigger.textContent='Desativar neste aparelho'
      trigger.dataset.active='true'
      status.textContent='Avisos automáticos ativados.'
    }
    trigger.disabled=false
  }catch{status.textContent='Os avisos automáticos ainda estão indisponíveis. Tente novamente mais tarde.'}
}
async function toggleLessonAlerts(_,trigger){
  const status=$('#lessonAlertStatus')
  const preference=reminderPreference()
  const enabled=trigger.dataset.active!=='true'
  trigger.disabled=true
  try{
    if(enabled&&await Notification.requestPermission()!=='granted'){
      status.textContent='Permita notificações nas configurações do navegador para receber os avisos.'
      return
    }
    const registration=await navigator.serviceWorker.getRegistration()
    let subscription=await registration.pushManager.getSubscription()
    if(enabled){
      const key=Uint8Array.from(atob(trigger.dataset.publicKey.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0))
      subscription??=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key})
    }
    if(subscription){
      const response=await fetch(pushEndpoint,{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({enabled,subscription:subscription.toJSON()})})
      if(!response.ok)throw new Error()
      if(!enabled)await subscription.unsubscribe()
    }
    if(enabled)localStorage.setItem(preference,'on')
    else localStorage.removeItem(preference)
    trigger.dataset.active=String(enabled)
    trigger.textContent=enabled?'Desativar neste aparelho':'Ativar neste aparelho'
    status.textContent=enabled?'Avisos automáticos ativados.':'Avisos desativados neste aparelho.'
  }catch{status.textContent='Não foi possível salvar a configuração dos avisos. Tente novamente.'}
  finally{trigger.disabled=false}
}
function agenda() {
  const all=byDate(data.lessons)
  const visible=key=>!selectedSubjects.size||selectedSubjects.has(key)
  const boards=data.subjects.filter(s=>visible(s.id))
  const upcoming=all.find(a=>a.date>=now&&a.status!=='done'&&visible(a.subject))
  const metrics=[['Aulas no calendário',all.length],['Planejadas',all.filter(a=>a.status==='ready').length],['Pendentes',all.filter(a=>a.status==='pending').length],['Ministradas',all.filter(a=>a.status==='done').length]]
  const filter=(key,label,pressed)=>'<button type="button" class="btn board-filter" data-action="filterBoard" data-id="'+esc(key)+'" aria-pressed="'+pressed+'">'+esc(label)+'</button>'
  return heading('Planejamento docente','Agenda de aulas','Organize o semestre e ajuste a sequência dos conteúdos.',button('+ Nova aula','newLesson','primary'))+
    reminderPanel()+'<div class="metrics">'+metrics.map(([label,count])=>'<div class="metric"><span>'+label+'</span><strong>'+count+'</strong></div>').join('')+'</div>'+
    '<div class="layout"><section class="calendar"><div class="sectionhead"><h2>Calendário do semestre</h2><select id="statusFilter" aria-label="Filtrar status">'+options([['','Todos os status'],...Object.entries(statuses)],statusFilter)+'</select></div>'+
    (data.subjects.length?'<div class="board-filters" role="group" aria-label="Filtrar quadros por disciplina">'+filter('','Todas',!selectedSubjects.size)+
      data.subjects.map(s=>filter(s.id,s.name+(s.group?' · '+s.group:''),selectedSubjects.has(s.id))).join('')+'</div>'+
      '<p class="calendar-hint">Arraste uma aula dentro do quadro ou use ↕ para remanejar.</p>':'')+
    '<div class="boards">'+(boards.map(s=>subjectBoard(s,all.filter(a=>a.subject===s.id))).join('')||
      empty('Cadastre uma disciplina para criar o primeiro quadro.'))+'</div></section><section class="panel next"><span class="eyebrow">Próxima aula</span>'+
    (upcoming?'<h2>'+esc(upcoming.title)+'</h2><small>'+fmt(upcoming.date,{weekday:'long',day:'numeric',month:'long'})+' · '+esc(subject(upcoming.subject)?.name)+'</small>'+links(upcoming)+aiSuggestions(upcoming)+button('Abrir planejamento','editLesson','',upcoming.id):empty('Adicione uma aula futura para ver o planejamento aqui.'))+'</section></div>'
}
function subjectList() {
  return heading('Semestre','Disciplinas','Cadastre as disciplinas e turmas que você acompanha.',button('+ Nova disciplina','newSubject','primary'))+'<div class="grid">'+(data.subjects.map(s=>'<article class="listcard"><h2>'+esc(s.name)+'</h2><p>'+esc(s.group)+'</p><p>'+data.lessons.filter(a=>a.subject===s.id).length+' aulas cadastradas</p><div class="tools">'+button('Ver agenda','subjectAgenda','',s.id)+button('Editar','editSubject','',s.id)+'</div></article>').join('')||empty('Cadastre a primeira disciplina.'))+'</div>'
}
const recordConfig = {
  orientacoes:{key:'advising',single:'orientação',title:'Orientações',desc:'Registre orientandos, etapas e observações dos encontros.',person:'Orientando ou equipe',states:['A iniciar','Em andamento','Em revisão','Concluída']},
  projetos:{key:'projects',single:'projeto',title:'Projetos',desc:'Acompanhe equipes, estágios e informações dos projetos.',person:'Responsável ou equipe',states:['Planejamento','Em execução','Em revisão','Concluído']}
}
function records(route) {
  const c=recordConfig[route]
  return heading('Acompanhamento',c.title,c.desc,button('+ Adicionar','newRecord','primary'))+'<div class="grid">'+(data[c.key].map(x=>'<article class="listcard"><div class="sectionhead"><h2>'+esc(x.title)+'</h2>'+tag(x.status)+'</div><p>'+esc(x.person)+'</p>'+ (x.deadline?'<small>Prazo · '+fmt(x.deadline,{dateStyle:'short'})+'</small>':'')+'<p>'+esc(x.notes)+'</p>'+button('Editar','editRecord','',x.id)+'</article>').join('')||empty('Adicione o primeiro registro.'))+'</div>'
}
const getSheet = () => data.sheets[sheetSubject] ??= {activities:[],students:[]}
const gradeDisplay=(sheet,grades)=>calculateGrade(sheet,grades).replace('.',',')
const activityHeading=(activity,calculation)=>activity.title+(calculation.weighted?' · peso '+(activity.weight??1):'')
function notes() {
  sheetSubject=subject(sheetSubject)?.id ?? data.subjects[0]?.id ?? ''
  if(!sheetSubject) return heading('Avaliação','Notas e atividades','Cadastre uma disciplina para começar.')
  const s=getSheet()
  const calculation=gradeCalculations[gradeCalculation(s)]
  return heading('Avaliação','Notas e atividades','Registre notas de 0 a 10 e configure o cálculo do resultado por disciplina.',button('+ Atividade','newActivity')+button('+ Estudante','newStudent','primary'))+
    '<section class="panel sheet"><div class="sectionhead"><select id="sheetSubject" aria-label="Disciplina da planilha">'+options(subjectOptions(),sheetSubject)+'</select>'+button('Exportar CSV','csv')+button('Importar estudantes','importStudents')+button('Configurar cálculo','configureGrades')+'</div><table><thead><tr><th>Estudante</th>'+s.activities.map(a=>'<th>'+button(esc(activityHeading(a,calculation)),'editActivity','',a.id)+'</th>').join('')+'<th>'+calculation.label+'</th><th>Ações</th></tr></thead><tbody>'+
    s.students.map(student=>'<tr><th scope="row">'+esc(student.name)+'</th>'+s.activities.map(a=>'<td><input type="number" min="0" max="10" step="0.01" inputmode="decimal" aria-label="'+esc(student.name+' · '+a.title)+'" data-student="'+esc(student.id)+'" data-activity="'+esc(a.id)+'" value="'+esc(student.grades[a.id])+'"></td>').join('')+'<td class="average">'+(gradeDisplay(s,student.grades)||'—')+'</td><td>'+button('Editar','editStudent','',student.id)+'</td></tr>').join('')+'</tbody></table>'+
    (s.students.length?'':empty('Adicione estudantes para lançar notas.'))+'<p class="muted" style="margin-top:12px;font-size:12px">O cálculo considera apenas as atividades com nota lançada. Uma nota zero conta no cálculo.</p></section>'
}
const accessLabels={monthly:'Mensal',annual:'Anual',trial:'Teste de 30 dias',free:'Gratuidade integral',
  legacy:'Acesso existente',admin:'Administrador',pending:'Aguardando código',blocked:'Suspenso'}
const accessDate=value=>value?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeZone:'America/Sao_Paulo'}).format(value):''
function plan() {
  const access=account.access
  return heading('Conta','Planos e acesso','Ative o seu acesso com um código.')+
    '<div class="grid"><article class="listcard"><h2>Mensal</h2><p>R$ '+prices.monthly+' por mês · 30 dias de acesso.</p><a class="btn" data-checkout="monthly" aria-disabled="true">Pagamento ainda indisponível</a></article>'+
    '<article class="listcard"><h2>Anual</h2><p>R$ '+prices.annual+' por ano · 365 dias de acesso.</p><a class="btn" data-checkout="annual" aria-disabled="true">Pagamento ainda indisponível</a></article>'+
    '<article class="listcard"><h2>Teste grátis</h2><p>30 dias de acesso, uma vez por conta.</p></article></div>'+
    (account.enabled?'<section class="panel access-panel"><h2>Seu acesso</h2><p>'+esc(accessLabels[access?.plan]??'')+
      (access?.expires?' · '+(access.active?'Até ':'Expirou em ')+accessDate(access.expires):'')+'</p>'+
      (access?.plan==='blocked'?'<p>Procure a administração para reativar sua conta.</p>':
        '<form id="redeemCode"><label>Código de acesso<input required name="code" autocomplete="off" maxlength="48"></label><button class="btn primary">Ativar código</button></form>')+
      '</section>':'')
}
let adminState=null, issuedCode='', adminMessage=''
function administration(){
  return heading('Conta','Central de administração','Gerencie contas e emita códigos individuais.',button('Atualizar','reloadAdmin'))+
    '<section class="panel access-panel"><h2>Links de pagamento</h2><p>Use o endereço HTTPS do checkout de cada plano. Deixe em branco para remover o link.</p>'+
    (adminState?'<form id="paymentForm">'+input('Plano mensal','monthly',adminState.payments?.monthly,'url','maxlength="2048"')+
      input('Plano anual','annual',adminState.payments?.annual,'url','maxlength="2048"')+
      '<button class="btn primary">Salvar links</button></form>':'<p>Carregando links…</p>')+'</section>'+
    '<section class="panel access-panel"><h2>Gerar código</h2><form id="issueCode">'+
    select('Tipo de acesso','kind',['monthly','annual','trial','free'].map(k=>[k,accessLabels[k]]),'monthly')+
    '<button class="btn primary">Gerar código</button></form>'+
    (issuedCode?'<label>Código gerado<input readonly id="issuedCode" value="'+esc(issuedCode)+'"></label>'+button('Copiar','copyIssued')+'<p class="muted">Copie antes de sair. O código completo aparece uma única vez.</p>':'')+
    '<p role="status">'+esc(adminMessage)+'</p></section>'+
    '<div class="grid"><section class="panel access-panel"><h2>Contas</h2>'+
    (adminState?.accounts.map(a=>'<article class="listcard"><h3>'+esc(a.name)+'</h3><p>'+
      (a.email?esc(a.email)+' · ':'')+esc(accessLabels[a.plan])+(a.expires?' · '+accessDate(a.expires):'')+(a.active?'':' · Inativo')+'</p>'+
      (a.plan==='admin'?'':button(a.plan==='blocked'?'Reativar':'Suspender','blockMember','',a.name))+'</article>').join('')??'Carregando…')+
    '</section><section class="panel access-panel"><h2>Códigos</h2>'+
    (adminState?.codes.map(c=>'<article class="listcard"><h3>'+esc(accessLabels[c.plan])+' · '+esc(c.label)+'</h3><p>'+
      (c.usedBy?'Usado por '+esc(c.usedBy):c.revoked?'Revogado':'Disponível')+'</p>'+
      (!c.usedBy&&!c.revoked?button('Revogar','revokeCode','',c.label):'')+'</article>').join('')??'Carregando…')+'</section></div>'
}
async function loadAdmin(){
  try {adminState=await account.adminData()}
  catch(error){adminMessage=error.message}
  if(account.admin&&route()==='admin')render()
}
async function adminOperation(action,body){
  try {
    const result=await account.adminAction(action,body)
    if(result.code)issuedCode=result.code
    adminMessage=result.code?'Código gerado.':'Alteração concluída.'
    await loadAdmin()
  } catch(error){adminMessage=error.message;render()}
}
const route = () => {
  const hash=location.hash.slice(1)
  if(account.admin&&hash==='admin')return 'admin'
  if(account.enabled&&account.user&&!account.access?.active)return 'plano'
  return Object.hasOwn(pages,hash)?hash:'agenda'
}
function render() {
  now=day.format(new Date())
  $('.top-logout').hidden=!account.user
  const institutionBadge=$('#institutionBadge')
  if(account.gate($('#view'))){
    $('#nav').innerHTML=''; $('.profile').innerHTML=''; institutionBadge.hidden=true
    return
  }
  const profile=data.profile??{}
  const displayName=profile.name||account.user||'Professor'
  const photo=profileImage(profile.photo),logo=profileImage(profile.logo)
  $('.profile').innerHTML='<a class="profile-link" href="#perfil">'+
    (photo?'<img class="avatar profile-photo" src="'+photo+'" alt="">':'<span class="avatar">'+esc(displayName[0].toUpperCase())+'</span>')+
    '<span>'+esc(displayName)+'<small>Meu perfil</small></span></a>'
  institutionBadge.hidden=!logo&&!profile.institution
  institutionBadge.innerHTML=(logo?'<img src="'+logo+'" alt="'+esc(profile.institution?'':'Logo da instituição')+'">':'')+
    (profile.institution?'<span>'+esc(profile.institution)+'</span>':'')
  const current=route()
  const menu=account.admin?{...pages,admin:['⚙','Administração']}:
    account.enabled&&!account.access?.active?{plano:pages.plano}:pages
  $('#nav').innerHTML=Object.entries(menu).map(([key,[icon,label]])=>'<a href="#'+key+'" '+(key===current?'class="active" aria-current="page"':'')+'><span aria-hidden="true">'+icon+'</span>'+label+'</a>').join('')
  $('#crumb').textContent=menu[current][1]+(document.querySelector('meta[name=docente-validation]')?' · Ambiente de validação':'')
  $('#today').textContent=fmt(now,{day:'numeric',month:'long',year:'numeric'})
  $('#view').innerHTML=({agenda,disciplinas:subjectList,orientacoes:()=>records(current),projetos:()=>records(current),notas:notes,provas:examsFeature.renderPage,plano:plan,perfil:()=>profilePage({profile,heading,input,esc}),admin:administration})[current]()
  if(current==='perfil')bindProfile($('#profileForm'),profile,async next=>{
    const previous=data.profile
    const workspace=data
    data.profile=next
    if(await save()===false){
      if(data===workspace&&data.profile===next)data.profile=previous
      return false
    }
    if(data===workspace&&route()==='perfil'){
      render()
      notify('Perfil salvo.')
    }
    return true
  })
  if(current==='plano')void loadCheckout($('#view'))
  if($('#paymentForm'))$('#paymentForm').onsubmit=async event=>{
    event.preventDefault()
    const form=event.currentTarget
    const submit=form.querySelector('button')
    submit.disabled=true
    try{await adminOperation('save-payments',Object.fromEntries(new FormData(form)))}
    finally{submit.disabled=false}
  }
  if(current==='provas')examsFeature.afterRender(save,render)
  if(current==='admin'&&!adminState&&!adminMessage)void loadAdmin()
  if($('#redeemCode'))$('#redeemCode').onsubmit=async event=>{
    event.preventDefault()
    const form=event.currentTarget
    const submit=form.querySelector('button')
    submit.disabled=true
    try {await account.redeem(new FormData(form).get('code'));notify('Código ativado.')}
    catch(error){notify(error.message)}
    finally{submit.disabled=false}
  }
  if($('#issueCode'))$('#issueCode').onsubmit=async event=>{
    event.preventDefault()
    const form=event.currentTarget
    const submit=form.querySelector('button')
    submit.disabled=true
    try {await adminOperation('issue',{plan:new FormData(form).get('kind')})}
    finally{submit.disabled=false}
  }
}
const input = (label,name,value='',type='text',attrs='') => '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label>'
const area = (label,name,value='') => '<label>'+label+'<textarea name="'+name+'">'+esc(value)+'</textarea></label>'
const select = (label,name,items,value) => '<label>'+label+'<select name="'+name+'" required>'+options(items,value)+'</select></label>'
let editorTrigger
$('#dialog').addEventListener('close',()=>{
  const prior=editorTrigger
  editorTrigger=null
  if(!prior)return
  const current=prior.isConnected?prior:Array.from(document.querySelectorAll('[data-action]')).find(node=>
    node.dataset.action===prior.dataset.action&&node.dataset.id===prior.dataset.id)
  ;(current??$('#main-content')).focus()
})
function editor(title,fields,onSave,onDelete,extra='',layout='') {
  if(!$('#dialog').open)editorTrigger=document.activeElement
  $('#dialog').className=layout
  $('#dialogtitle').textContent=title
  $('#fields').innerHTML=fields
  const questionDialog=layout==='question-dialog'
  $('#editor').noValidate=questionDialog
  $('#actions').innerHTML=(questionDialog?'<p id="questionSaveError" role="alert"></p>':'')+(onDelete?'<button type="button" id="remove" class="btn danger" aria-label="Excluir registro"><span class="action-icon" aria-hidden="true">−</span>Excluir</button>':'')+extra+'<button class="btn primary" type="submit"><span class="action-icon" aria-hidden="true">✓</span>Salvar</button>'
  $('#editor').onsubmit=async event=>{
    event.preventDefault()
    if(!questionDialog){
      if(onSave(Object.fromEntries(new FormData(event.currentTarget)))===false)return
      $('#dialog').close();save();render()
      if(!account.enabled)notify('Alterações salvas.')
      return
    }
    const form=event.currentTarget
    const submit=$('#actions button[type=submit]')
    const error=$('#questionSaveError')
    if(submit.disabled)return
    error.textContent=''
    const snapshot=structuredClone(data)
    submit.disabled=true
    try{
      if(onSave(Object.fromEntries(new FormData(form)))===false)return
      if(await save()===false){
        data=snapshot
        if(!error.textContent)error.textContent='A questão não foi salva. Verifique seu acesso ou recarregue a página antes de tentar novamente.'
        return
      }
      $('#dialog').close()
      render()
      notify('Questão salva.')
    }catch{
      data=snapshot
      error.textContent='Não foi possível salvar a questão. Tente novamente.'
    }finally{submit.disabled=false}
  }
  if(onDelete) $('#remove').onclick=()=>{if(confirm('Excluir este registro?')&&onDelete()!==false){$('#dialog').close();save();render();if(!account.enabled)notify('Registro excluído.')}}
  if(!$('#dialog').open) $('#dialog').showModal()
}
function upsert(items,key,values) {
  const item=items.find(x=>x.id===key)
  if(item) Object.assign(item,values)
  else items.push({...values,id:id()})
}
function dropItem(items,key) {
  items.splice(items.findIndex(x=>x.id===key),1)
}
function editLesson(key, defaultSubject='') {
  if(!data.subjects.length){notify('Cadastre uma disciplina antes de criar a aula.');location.hash='disciplinas';return}
  const a=data.lessons.find(x=>x.id===key)??{}
  const dates = input('Data da aula','date',a.date??now,'date','required')
  editor(key?'Editar aula':'Nova aula',input('Assunto','title',a.title,'text','required maxlength="140"')+
    select('Disciplina','subject',subjectOptions(),a.subject??defaultSubject)+dates+select('Status','status',Object.entries(statuses),a.status)+
    area('Resumo e objetivos','content',a.content)+input('Link da aula','lessonLink',a.lessonLink,'url')+
    input('Link de materiais complementares','materials',a.materials,'url')+input('Link de exercícios','exercises',a.exercises,'url')+
    (key?links(a)+'<div class="next panel"><h3>Sugestões de aula</h3>'+aiSuggestions(a)+'</div>':''),
    values=>{if(['lessonLink','materials','exercises'].some(k=>values[k]&&!safeUrl(values[k]))){notify('Use links com https:// ou http://.');return false}upsert(data.lessons,key,values)},
    key?()=>dropItem(data.lessons,key):null,key?button('Remanejar','move','',key):'')
}
function assignMove(from,to) {
  const a=data.lessons.find(x=>x.id===from)
  const b=data.lessons.find(x=>x.id===to)
  if(!a||!b||a.subject!==b.subject||from===to)return false
  const subset=data.lessons.filter(x=>x.subject===a.subject&&x.status!=='done')
  if(!subset.includes(a)||!subset.includes(b)) {notify('Aulas ministradas mantêm a data registrada.');return false}
  const moved=moveLesson(subset,from,to)
  const dates=new Map(moved.map(x=>[x.id,x.date]))
  data.lessons.forEach(x=>{if(dates.has(x.id))x.date=dates.get(x.id)})
  save();render();return true
}
function moveDialog(key) {
  const a=data.lessons.find(x=>x.id===key)
  if(!a || a.status==='done'){notify('Aulas ministradas mantêm a data registrada.');return}
  const candidates=byDate(data.lessons.filter(x=>x.id!==key&&x.subject===a.subject&&x.status!=='done'))
  const next=candidates.find(x=>x.date>=shift(a.date,7))
  editor('Remanejar aula','<p class="muted">Ao escolher outra aula, os conteúdos intermediários mudam de posição e as datas das aulas ministradas são preservadas.</p>'+
    select('Mover para','target',[...candidates.map(x=>[x.id,fmt(x.date,{dateStyle:'short'})+' · '+x.title]),['__date','Adicionar nova data ao calendário']],next?.id??candidates[0]?.id??'__date')+
    input('Nova data (ao escolher adicionar)','newDate',shift(a.date,7),'date','required'),
    values=>{if(values.target==='__date'){if(data.lessons.some(x=>x.subject===a.subject&&x.date===values.newDate)){notify('Já há uma aula nessa data. Selecione-a na lista.');return false}a.date=values.newDate;return true}return assignMove(key,values.target)})
}
function editSubject(key) {
  const s=subject(key)??{}
  editor(key?'Editar disciplina':'Nova disciplina',input('Nome','name',s.name,'text','required')+input('Turma','group',s.group),v=>upsert(data.subjects,key,v),key?()=>{
    if(data.questionBank?.some(q=>q.subject===key)||data.exams?.some(e=>e.subject===key)||data.lessons.some(a=>a.subject===key)||data.sheets[key]?.activities.length||data.sheets[key]?.students.length){notify('Remova aulas, questões, provas, estudantes e atividades vinculados antes de excluir.');return false}
    dropItem(data.subjects,key);delete data.sheets[key];selectedSubjects.delete(key)
  }:null)
}
function editRecord(key) {
  const c=recordConfig[route()]
  const records=data[c.key],x=records.find(r=>r.id===key)??{}
  editor(key?'Editar '+c.single:'Cadastrar '+c.single,input('Título','title',x.title,'text','required')+
    input(c.person,'person',x.person)+select('Status','status',c.states.map(s=>[s,s]),x.status)+input('Prazo','deadline',x.deadline,'date')+
    area('Informações e observações','notes',x.notes),v=>upsert(records,key,v),key?()=>dropItem(records,key):null)
}
function configureGrades() {
  const sheet=getSheet()
  editor('Configurar cálculo · '+subject(sheetSubject).name,
    select('Como calcular o resultado','calculation',Object.entries(gradeCalculations).map(([value,{label}])=>[value,label]),gradeCalculation(sheet))+
    '<p class="muted">A média ponderada divide a soma dos produtos pelos pesos das notas lançadas. Na soma ponderada, cada nota é multiplicada pelo peso e os valores são somados. O resultado final fica limitado a 10 em todas as opções.</p>'+
    (sheet.activities.length?'<fieldset><legend>Pesos das atividades</legend><p class="muted">Usados na média e na soma ponderadas.</p>'+
      sheet.activities.map((activity,index)=>input(esc(activity.title),'weight'+index,activity.weight??1,'number','required min="0.01" max="1000" step="0.01"')).join('')+'</fieldset>':''),
    values=>{
      if(!Object.hasOwn(gradeCalculations,values.calculation))return false
      sheet.calculation=values.calculation
      sheet.activities.forEach((activity,index)=>{activity.weight=Number(values['weight'+index])})
    })
}
function editActivity(key) {
  const s=getSheet(),a=s.activities.find(x=>x.id===key)??{}
  editor(key?'Editar atividade':'Nova atividade',input('Nome','title',a.title,'text','required')+
    input('Peso','weight',a.weight??1,'number','required min="0.01" max="1000" step="0.01"')+input('Entrega','deadline',a.deadline,'date'),
    v=>upsert(s.activities,key,{...v,weight:Number(v.weight)}),key?()=>{dropItem(s.activities,key);s.students.forEach(student=>delete student.grades[key])}:null)
}
function editStudent(key) {
  const s=getSheet(),student=s.students.find(x=>x.id===key)??{}
  editor(key?'Editar estudante':'Novo estudante',input('Nome','name',student.name,'text','required'),
    v=>upsert(s.students,key,{...v,grades:student.grades??{}}),key?()=>dropItem(s.students,key):null)
}
function importStudents(){
  const selected=sheetSubject
  const workspace=data
  editor('Importar estudantes',
    '<p>Selecione um CSV com a coluna <strong>Nome</strong> ou <strong>Estudante</strong>, ou uma lista com um nome por linha. A importação mantém as notas atuais e ignora nomes repetidos.</p>'+
    '<label>Arquivo CSV<input id="studentCsvFile" type="file" accept=".csv,text/csv,text/plain"></label>'+
    '<label>Ou cole a lista de nomes<textarea id="studentNames" rows="5" placeholder="Ana Silva, João Santos, Maria Costa"></textarea></label>'+
    '<p id="studentCsvStatus" role="status"></p>',()=>false)
  const form=$('#editor'), status=$('#studentCsvStatus'), submit=form.querySelector('[type=submit]')
  submit.textContent='Importar estudantes'
  form.onsubmit=async event=>{
    event.preventDefault()
    const file=$('#studentCsvFile').files[0]
    const pasted=$('#studentNames').value.trim()
    if(submit.disabled)return
    submit.disabled=true
    try{
      if(!file&&!pasted)throw new Error('Selecione um CSV ou cole uma lista de nomes.')
      const names=[]
      if(file){
        if(file.size>1_000_000)throw new Error('Use um CSV de até 1 MB.')
        const bytes=await file.arrayBuffer()
        let text
        try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
        catch{text=new TextDecoder('windows-1252').decode(bytes)}
        names.push(...readStudentNames(text))
      }
      if(pasted)names.push(...readPastedStudentNames(pasted))
      if(names.length>2000)throw new Error('Importe até 2.000 nomes por vez.')
      if(!status.isConnected||!$('#dialog').open||data!==workspace)return
      const sheet=data.sheets[selected]
      if(!sheet)throw new Error('A planilha não está mais disponível.')
      const candidate=[...sheet.students]
      const result=addStudents(candidate,names,id)
      const incoming=candidate.slice(sheet.students.length)
      sheet.students.push(...incoming)
      if(incoming.length&&await save()===false){
        const ids=new Set(incoming.map(student=>student.id))
        sheet.students=sheet.students.filter(student=>!ids.has(student.id))
        throw new Error('Não foi possível salvar a importação.')
      }
      if(status.isConnected&&$('#dialog').open)$('#dialog').close()
      if(data===workspace)render()
      notify(result.added+' estudante(s) importado(s) · '+result.skipped+' repetido(s) ignorado(s).')
    }catch(error){status.textContent=error.message}
    finally{submit.disabled=false}
  }
}
function exportCsv() {
  const s=getSheet()
  const cell = value => {
    const str=String(value??'')
    return '"'+(/^[\s]*[=+@-]|^[\t\r\n]/.test(str)?"'":"")+str.replaceAll('"','""')+'"'
  }
  const calculation=gradeCalculations[gradeCalculation(s)]
  const rows=[['Estudante',...s.activities.map(a=>activityHeading(a,calculation)),calculation.label],
    ...s.students.map(t=>[t.name,...s.activities.map(a=>String(t.grades[a.id]??'').replace('.',',')),gradeDisplay(s,t.grades)])]
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='notas.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function filterBoard(key) {
  if(!key) selectedSubjects.clear()
  else if(selectedSubjects.has(key)) selectedSubjects.delete(key)
  else selectedSubjects.add(key)
  render()
  Array.from(document.querySelectorAll('.board-filter')).find(node=>node.dataset.id===key)?.focus()
}
const account=createAccount({
  load:value=>{
    data=value??{subjects:[],lessons:[],advising:[],projects:[],sheets:{}}
    selectedSubjects.clear();statusFilter='';sheetSubject='';examsFeature.reset();adminState=null;adminMessage='';issuedCode=''
  },
  read:()=>data, render, notify, esc
})
const examsFeature=createExams({state:()=>data,subject,esc,heading,button,empty,editor,input,area,select,options,subjectOptions,notify})
const actions={...examsFeature.actions(render,save),
  lessonReminderSettings,toggleLessonAlerts,closeLessonReminders:()=>$('#dialog').close(),
  reloadAdmin:loadAdmin,
  blockMember:name=>adminOperation('set-block',{name,blocked:adminState.accounts.find(a=>a.name===name)?.plan!=='blocked'}),
  revokeCode:label=>adminOperation('revoke-code',{label}),
  copyIssued:async()=>{try{await navigator.clipboard.writeText(issuedCode);notify('Código copiado.')}catch{$('#issuedCode').select()}},
  logout:()=>{examsFeature.stopCamera();return account.logout()},newLesson:()=>editLesson('',selectedSubjects.size===1?[...selectedSubjects][0]:''),boardLesson:key=>editLesson('',key),filterBoard,generateIdeas,editLesson:key=>editLesson(key),move:moveDialog,newSubject:()=>editSubject(''),editSubject,
  subjectAgenda:key=>{selectedSubjects.clear();selectedSubjects.add(key);statusFilter='';location.hash='agenda'},
  newRecord:()=>editRecord(''),editRecord,newActivity:()=>editActivity(''),editActivity,configureGrades,newStudent:()=>editStudent(''),editStudent,csv:exportCsv,importStudents}
document.addEventListener('click',e=>{const target=e.target.closest('[data-action]');if(target)actions[target.dataset.action]?.(target.dataset.id,target)})
$('.skip-link').addEventListener('click',event=>{event.preventDefault();$('#main-content').focus()})
$('#close').onclick=()=>$('#dialog').close()
document.addEventListener('change',e=>{
  const target=e.target
  if(route()==='provas')void examsFeature.change(target,render)
  if(target.id==='statusFilter'){statusFilter=target.value;render()}
  if(target.id==='sheetSubject'){sheetSubject=target.value;render()}
  if(target.dataset.student){
    const s=getSheet(),student=s.students.find(x=>x.id===target.dataset.student)
    if(!target.validity.valid){notify('Digite uma nota entre 0 e 10.');target.value=student.grades[target.dataset.activity]??'';return}
    student.grades[target.dataset.activity]=target.value
    target.closest('tr').querySelector('.average').textContent=gradeDisplay(s,student.grades)||'—'
    save()
  }
})
const canDrop = row => {
  if(!row || !dragged || row.dataset.lesson===dragged)return false
  const from=data.lessons.find(x=>x.id===dragged),to=data.lessons.find(x=>x.id===row.dataset.lesson)
  return from&&to&&from.subject===to.subject&&from.status!=='done'&&to.status!=='done'
}
document.addEventListener('dragstart',e=>{const row=e.target.closest('[data-lesson]');if(row){dragged=row.dataset.lesson;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',dragged)}})
document.addEventListener('dragover',e=>{const row=e.target.closest('[data-lesson]');if(canDrop(row)){e.preventDefault();row.classList.add('over')}})
document.addEventListener('dragleave',e=>e.target.closest('[data-lesson]')?.classList.remove('over'))
document.addEventListener('drop',e=>{const row=e.target.closest('[data-lesson]');if(canDrop(row)){e.preventDefault();if(assignMove(dragged,row.dataset.lesson))notify('Calendário atualizado.')}dragged=''})
document.addEventListener('dragend',()=>{dragged='';document.querySelectorAll('.over').forEach(node=>node.classList.remove('over'))})
document.addEventListener('input',e=>{if(route()==='provas')examsFeature.update(e.target)})
for(const type of ['dragstart','dragover','drop','dragend'])document.addEventListener(type,e=>{if(route()==='provas')examsFeature.dragEvent(e,render)})
window.addEventListener('hashchange',()=>{examsFeature.stopCamera();render()})
render()
account.start()
const mobileMenu=$('#mobileMenu')
const menuOpen=$('#menuOpen')
const menuClose=$('#menuClose')
const sidebar=$('.sidebar')
const mobileLayout=matchMedia('(max-width: 690px)')
function placeSidebar(){
  if(mobileLayout.matches)mobileMenu.append(sidebar)
  else {
    if(mobileMenu.open)mobileMenu.close()
    mobileMenu.after(sidebar)
  }
}
placeSidebar()
mobileLayout.addEventListener('change',placeSidebar)
menuOpen.onclick=()=>{mobileMenu.showModal();menuClose.focus()}
menuClose.onclick=()=>mobileMenu.close()
mobileMenu.addEventListener('click',event=>{
  if(event.target===mobileMenu||event.target.closest('a[href^="#"]'))mobileMenu.close()
})
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&day.format(new Date())!==now)render()
})
setInterval(()=>{
  if(day.format(new Date())!==now)render()
},60000)
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{})
