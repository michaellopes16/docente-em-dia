export {formatLessonIdeas} from './question-format.js'
import {generateQuestion} from '../dist/ai.js'
import QRCode from 'qrcode'
import jsQR from 'jsqr'
import {formatQuestion,editableQuestion,cleanRich,validQuestionImage,compressQuestionImage} from './question-format.js'
import {drawAnswerSheet,readAnswerSheet} from './answer-sheet.js'
import {letters,encodeKey,decodeKey,gradeExam,pointsOf,validPoints,manualRows,sumPoints,syncExamQuestions,keepPreviousCard,versionExam,currentVersions,createVersions,saveVersions,questionTypes,objective,objectiveRows,matchingChoices} from './exam-model.js'

export function createExams({state,subject,esc,heading,button,empty,editor,input,area,select,options,subjectOptions,notify}) {
  let subjectId='', tab='bank', key=null, answers=[]
  let draft=null, drag=null, draftSearch='', uploadedImage='', formatRange=null
  let camera=null, cameraRequest=0, frame=0
  const banks=()=>state().questionBank??=[]
  const exams=()=>state().exams??=[]
  const currentSubject=()=>subject(subjectId)??state().subjects[0]
  const choices=()=>Array.from(letters,l=>[l,l])
  let syncPending=false
  function refreshQuestions(includeDraft=true){
    const bank=new Map(banks().map(q=>[q.id,q]))
    for(const exam of exams())if(syncExamQuestions(exam,bank))syncPending=true
    if(includeDraft&&draft)syncExamQuestions(draft,bank)
  }
  function renderPage(){
    refreshQuestions()
    const s=currentSubject()
    const tabs='<div class="exam-tabs" aria-label="Área de avaliações">'+
      [['bank','Banco de questões'],['list','Provas'],['scan','Corrigir com QR']].map(([id,label])=>
      '<button class="btn" data-action="examTab" data-id="'+id+'" aria-pressed="'+(id===tab)+'">'+label+'</button>').join('')+'</div>'
    const title=heading('AVALIAÇÕES','Provas','Crie questões, monte provas e confira respostas com o gabarito.', '')
    if(draft&&tab==='list')return builderPage()
    if(tab==='scan')return title+tabs+scanner()
    if(!s)return title+tabs+empty('Cadastre uma disciplina para começar.')
    subjectId=s.id
    const selector='<label class="exam-subject">Disciplina<select id="examSubject">'+options(subjectOptions(),s.id)+'</select></label>'
    const create=tab==='bank'?button('Gerar questão com IA','questionAI')+button('+ Nova questão','questionEdit','primary'):button('+ Nova prova','examEdit','primary')
    const list=tab==='bank'?banks().filter(q=>q.subject===s.id).map(q=>
      questionCard(q,button('Editar','questionEdit','',q.id)+button('Excluir do banco','questionDelete','danger',q.id))):
      exams().filter(e=>e.subject===s.id&&!exams().some(parent=>parent.id===e.variantOf&&parent.subject===e.subject)).map(e=>'<article class="listcard"><h3>'+esc(e.title)+'</h3><p>'+e.questions.length+' questões · '+(currentVersions(e).length+exams().filter(v=>v.variantOf===e.id).length)+' variações</p><div class="tools">'+
      button('Imprimir / PDF','examPrint','primary',e.id)+(objectiveRows(e.questions).length?button('Cartão-resposta','examSheet','',e.id):'')+button('Gabarito','examKey','',e.id)+button('Editar','examEdit','',e.id)+'</div></article>')
    return title+tabs+'<div class="exam-controls">'+selector+create+'</div><div class="grid">'+
      (list.join('')||empty(tab==='bank'?'Adicione a primeira questão desta disciplina.':'Monte uma prova usando as questões desta disciplina.'))+'</div>'
  }
  function questionBody(q,showCorrect){
    const image=validQuestionImage(q.image??'')
    const format=text=>formatQuestion(text,q.rich)
    const content='<div class="question-text">'+format(q.prompt)+'</div>'+
      (image?'<figure class="question-image"><img src="'+esc(image)+'" alt="'+esc(q.imageAlt||'Imagem da questão')+'" referrerpolicy="no-referrer"></figure>':'')
    const choiceOptions=()=>'<ol class="question-options" type="A">'+q.alternatives.map((text,i)=>
      '<li'+(showCorrect&&letters[i]===q.correct?' class="correct-option"':'')+'>'+format(text)+'</li>').join('')+'</ol>'
    if(objective(q)&&q.type!=='matching')return content+choiceOptions()
    if(q.type==='open')return content+(showCorrect?'<p class="question-reference">'+esc(q.reference||'Correção manual')+'</p>':
      q.lines===0?'':'<div class="response-lines" aria-label="Espaço para resposta">'+Array.from({length:q.lines??4},()=>'<div></div>').join('')+'</div>')
    const items=q.type==='matching'?q.pairs.map(pair=>pair[1]):q.items
    const displayed=items.length>1?[...items.slice(1),items[0]]:items
    if(q.type==='ordering')return content+'<p>Numere os itens na ordem correta.</p><ol class="manual-options">'+
      (showCorrect?items:displayed).map(text=>'<li>'+(showCorrect?'':'<span aria-hidden="true">____ </span>')+esc(text)+'</li>').join('')+'</ol>'
    const multipleChoice=objective(q)
    const sequence=multipleChoice&&q.matchingFormat==='sequence'
    return content+'<p>Associe os itens da coluna esquerda aos da direita.'+(multipleChoice&&!sequence?' Marque a alternativa com a sequência correta.':'')+'</p>'+
      '<table class="matching-options"><thead><tr><th>Coluna 1</th><th>Coluna 2</th></tr></thead><tbody>'+
      q.pairs.map(([left,right],i)=>'<tr><td>'+(i+1)+'. '+esc(left)+'</td><td>'+
        (showCorrect&&!multipleChoice?esc(right):(sequence?'( ) ':String.fromCharCode(65+i)+'. ')+esc(displayed[i]))+'</td></tr>').join('')+'</tbody></table>'+
      (multipleChoice?(sequence?'<p class="matching-sequence-prompt">Qual é a sequência correta, de cima para baixo?</p>':'')+choiceOptions():showCorrect?'':'<p class="match-blanks">'+q.pairs.map((_,i)=>(i+1)+' → ____').join('   ')+'</p>')
  }
  const linesOf=text=>String(text??'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
  function questionData(values,text){
    const type=Object.hasOwn(questionTypes,values.questionType)?values.questionType:'choice'
    const alternatives=type==='boolean'?['Verdadeiro','Falso']:Array.from(letters,(_,i)=>text['alt'+i])
    const correct=type==='boolean'?values.booleanCorrect:values.correct
    const pairs=linesOf(values.pairs).map(line=>line.split('|').map(value=>value.trim()))
    const generated=type==='matching'&&values.matchingMode==='choice'?matchingChoices(pairs):null
    const matchingOverrides=generated?.alternatives.map((_,i)=>values['matchingAlt'+i]?.trim()??'')
    const matchingCorrect=generated&&generated.alternatives[letters.indexOf(values.matchingCorrect)]?values.matchingCorrect:''
    const answers=generated?{alternatives:generated.alternatives.map((value,i)=>matchingOverrides[i]||value),
      correct:matchingCorrect||generated.correct}:type==='matching'?{alternatives:[],correct:''}:{alternatives,correct}
    return {type,...answers,
      reference:values.reference?.trim()??'',lines:values.responseSpace==='no'?0:Number(values.responseLines),
      matchingFormat:answers.alternatives.length&&type==='matching'?'sequence':undefined,
      matchingOverrides,matchingCorrect,generated,pairs,
      items:linesOf(values.sequence)}
  }
  function selectQuestionFields(form){
    const type=form.elements.questionType.value
    const picker=form.querySelector('#richField')
    picker.innerHTML=options(type==='choice'?textFields:textFields.slice(0,1),'prompt')
    for(const field of editables(form))field.hidden=field.dataset.richField!=='prompt'
    for(const block of form.querySelectorAll('[data-type-fields]')){
      block.hidden=block.dataset.typeFields!==type
    }
    updateResponseLines(form)
    formatRange=null
  }
  function updateResponseLines(form){
    const count=form.elements.responseLines
    const enabled=form.elements.questionType.value==='open'&&form.elements.responseSpace.value==='yes'
    count.disabled=!enabled
    count.closest('label').hidden=!enabled
  }
  function questionCard(q,actions,number){
    const inExam=number>0
    const type=questionTypes[q.type??'choice']
    const header=inExam?'<span class="eyebrow">Questão '+number+' · '+esc(type)+(q.topic?' · '+esc(q.topic):'')+'</span>':
      '<h3 class="bank-question-heading">'+esc(q.topic||type)+'</h3>'+(q.topic?'<small>'+esc(type)+'</small>':'')
    const content=inExam?questionBody({...q,rich:q.rich??false},true):''
    const details=inExam?'':button('Ver mais','questionView','',q.id)
    return '<article class="listcard question-card'+(inExam?'':' bank-question-card')+'"'+
      (number!==undefined?' draggable="true" data-question="'+esc(q.id)+'" data-position="'+number+'"':'')+'>'+
      header+content+'<div class="tools">'+details+actions+'</div></article>'
  }
  function viewQuestion(id){
    const question=banks().find(q=>q.id===id)
    if(!question)return
    const dialog=document.createElement('dialog')
    dialog.className='bank-question-dialog'
    dialog.setAttribute('aria-labelledby','bankQuestionTitle')
    const type=questionTypes[question.type??'choice']
    dialog.innerHTML='<header class="dialoghead"><h2 id="bankQuestionTitle">'+esc(question.topic||type)+'</h2>'+
      '<form method="dialog"><button type="submit" class="btn" autofocus>Fechar</button></form></header>'+
      (question.topic?'<p class="muted">'+esc(type)+'</p>':'')+
      questionBody({...question,rich:question.rich??false},true)
    dialog.addEventListener('close',()=>dialog.remove(),{once:true})
    document.body.append(dialog)
    dialog.showModal()
  }
  const formatTools=[
    ['Negrito','bold','<b>B</b>'],['Itálico','italic','<i>I</i>'],
    ['Sublinhado','underline','<u>U</u>'],['Tachado','strikeThrough','<s>S</s>'],
    ['Subscrito','subscript','x<sub>2</sub>'],['Sobrescrito','superscript','x<sup>2</sup>'],
    ['Lista','insertUnorderedList','•≡'],['Lista numerada','insertOrderedList','1≡'],
    ['Título','heading','H'],['Código','code','&lt;/&gt;'],['Equação','equation','∑'],
    ['Desfazer','undo','↶'],['Refazer','redo','↷'],['Limpar estilo','removeFormat','T×']
  ]
  const textFields=[['prompt','Enunciado'],...Array.from(letters,(letter,i)=>['alt'+i,'Alternativa '+letter])]
  const editables=form=>Array.from(form.querySelectorAll('[data-rich-field]'))
  function editorValues(form){
    return Object.fromEntries(editables(form).map(field=>[
      field.dataset.richField,field.textContent.trim()?cleanRich(field.innerHTML):''
    ]))
  }
  function previewQuestion(form){
    const values=Object.fromEntries(new FormData(form))
    const text=editorValues(form)
    const details=questionData(values,text)
    const generated=details.generated
    const matchingFields=form.querySelector('#matchingChoicesEditor')
    matchingFields.hidden=!generated
    for(const [i,field] of [...matchingFields.querySelectorAll('input')].entries()){
      const suggestion=generated?.alternatives[i]
      field.closest('label').hidden=!suggestion
      field.placeholder=suggestion??''
    }
    const correct=form.elements.matchingCorrect
    for(const option of correct.options)option.disabled=!!option.value&&!generated?.alternatives[letters.indexOf(option.value)]
    correct.options[0].textContent=generated?.correct?'Automática ('+generated.correct+')':'Automática'
    form.querySelector('#questionPreview').innerHTML=questionBody({
      rich:'html',prompt:text.prompt,image:values.image.trim()||uploadedImage,imageAlt:values.imageAlt,
      ...details
    },details.type!=='open')
  }
  function formatSelection(action){
    const form=document.querySelector('#editor')
    const field=editables(form).find(field=>!field.hidden)
    field.focus()
    const selection=window.getSelection()
    if(formatRange&&field.contains(formatRange.commonAncestorContainer)){
      selection.removeAllRanges()
      selection.addRange(formatRange)
    }
    if(action==='code'||action==='equation'){
      const selected=selection.toString()
      if(action==='code'){
        document.execCommand('insertHTML',false,'<pre><code>'+esc(selected||'// Digite o código aqui')+'</code></pre><p><br></p>')
      }else{
        const formula=window.prompt('Digite a equação em LaTeX',selected||'x^2')
        if(!formula?.trim())return
        field.focus()
        if(formatRange&&field.contains(formatRange.commonAncestorContainer)){
          selection.removeAllRanges()
          selection.addRange(formatRange)
        }
        document.execCommand('insertHTML',false,'<span data-equation="inline">'+esc(formula.trim())+'</span>&nbsp;')
      }
    }else if(action==='heading')document.execCommand('formatBlock',false,'h3')
    else document.execCommand(action)
    previewQuestion(form)
  }
  async function fillQuestionWithAI(_,trigger){
    const form=trigger.closest('form')
    const status=form.querySelector('#questionAIStatus')
    const topic=form.elements.topic.value.trim()
    if(!topic){
      status.textContent='Digite o assunto para gerar a questão.'
      form.elements.topic.focus()
      return
    }
    if(form.elements.questionType.value!=='choice'){
      status.textContent='Selecione Múltipla escolha para gerar com IA.'
      return
    }
    const current=()=>JSON.stringify([form.elements.topic.value,form.elements.questionType.value,form.elements.correct.value,editorValues(form)])
    if(Object.values(editorValues(form)).some(Boolean)&&!window.confirm('Substituir o enunciado, as alternativas e a resposta correta pelo conteúdo gerado?'))return
    const before=current()
    trigger.disabled=true
    status.textContent='Gerando questão…'
    try{
      const result=await generateQuestion({assunto:topic,dificuldade:form.elements.difficulty.value,
        disciplina:subject(subjectId)?.name})
      if(!status.isConnected||!form.closest('dialog')?.open)return
      if(current()!==before){
        status.textContent='Os campos mudaram durante a geração. Gere novamente para preencher a questão.'
        return
      }
      for(const field of editables(form)){
        const name=field.dataset.richField
        field.innerHTML=editableQuestion(name==='prompt'?result.prompt:result.alternatives[Number(name.slice(3))]??'',false)
      }
      form.elements.correct.value=result.correct
      selectQuestionFields(form)
      previewQuestion(form)
      status.textContent='Questão preenchida. Revise antes de salvar.'
    }catch(error){
      status.textContent=(error.name==='Error'?error.message:'Não foi possível gerar a questão.')+' Você pode preencher os campos manualmente.'
    }finally{trigger.disabled=false}
  }
  function editQuestion(id){
    const q=banks().find(x=>x.id===id)
    const initial=q??draft?.questions.find(item=>item.id===id)
    uploadedImage=initial?.image?.startsWith('data:')?initial.image:''
    formatRange=null
    const fieldPicker='<label>Editar campo<select id="richField">'+options(textFields,'prompt')+'</select></label>'
    const fields=textFields.map(([name,label],i)=>'<div class="rich-input" contenteditable="true" role="textbox" aria-multiline="true" aria-label="'+label+
      '" data-rich-field="'+name+'"'+(i?' hidden':'')+'>'+editableQuestion(i?initial?.alternatives?.[i-1]:initial?.prompt,initial?.rich)+'</div>').join('')
    editor(initial?'Editar questão':'Nova questão',
      '<div class="question-workspace"><section class="question-compose">'+
      input('Assunto','topic',initial?.topic,'text','maxlength="80"')+
      select('Tipo de questão','questionType',Object.entries(questionTypes),initial?.type??'choice')+
      '<div class="question-ai-controls" data-type-fields="choice">'+
      select('Dificuldade para IA','difficulty',[['básica','Básica'],['intermediária','Intermediária'],['avançada','Avançada']],'intermediária')+
      button('Gerar questão com IA','fillQuestionAI')+'<p id="questionAIStatus" role="status"></p></div>'+
      '<div class="question-field-picker">'+fieldPicker+
      '<div data-type-fields="choice">'+select('Resposta correta','correct',choices(),initial?.correct??'A')+'</div>'+
      '<div data-type-fields="boolean">'+select('Resposta correta','booleanCorrect',[['A','Verdadeiro'],['B','Falso']],initial?.correct==='B'?'B':'A')+'</div></div>'+
      '<div data-type-fields="open">'+area('Resposta esperada ou critérios de correção','reference',initial?.reference)+
        select('Deixar linhas para a resposta?','responseSpace',[['yes','Sim'],['no','Não']],initial?.lines===0?'no':'yes')+
        input('Quantidade de linhas','responseLines',initial?.lines||4,'number','required min="1" max="15"')+'</div>'+
      '<div data-type-fields="matching">'+area('Pares (um por linha, no formato termo | resposta)','pairs',initial?.pairs?.map(pair=>pair.join(' | ')).join('\n'))+
        select('Forma de resposta','matchingMode',[['choice','Múltipla escolha (cartão-resposta)'],['manual','Ligação de pares (correção manual)']],initial?.type==='matching'&&!objective(initial)?'manual':'choice')+
        '<fieldset id="matchingChoicesEditor"><legend>Alternativas da associação</legend>'+
        '<p class="muted">Edite uma sequência ou deixe o campo vazio para usar a sugestão. Exemplo: 2 – 3 – 1.</p>'+
        '<div class="matching-answer-fields">'+Array.from(letters.slice(0,4),(letter,i)=>
          input('Alternativa '+letter,'matchingAlt'+i,initial?.matchingOverrides?.[i],'text','maxlength="100"')).join('')+'</div>'+
        select('Resposta correta','matchingCorrect',[['','Automática'],...choices().slice(0,4)],initial?.matchingCorrect??'')+
        '</fieldset></div>'+
      '<div data-type-fields="ordering">'+area('Itens em ordem correta (um por linha)','sequence',initial?.items?.join('\n'))+'</div>'+
      '<div class="rich-editor"><div class="format-tools" role="toolbar" aria-label="Formatação">'+
      formatTools.map(([label,cmd,icon])=>button('<span class="format-icon" aria-hidden="true">'+icon+'</span>'+label,'formatQuestion','',cmd)).join('')+'</div>'+fields+'</div>'+
      '<details class="question-media"><summary>Imagem da questão</summary>'+
      input('Link HTTPS da imagem','image',initial?.image?.startsWith('https:')?initial.image:'','url','maxlength="2000"')+
      '<label>Imagem do dispositivo<input id="questionImage" type="file" accept="image/*"></label>'+
      '<div class="tools">'+button('Remover imagem','removeQuestionImage')+'<small id="questionImageStatus" role="status"></small></div>'+
      input('Descrição da imagem','imageAlt',initial?.imageAlt,'text','maxlength="240"')+
      '</details></section><section class="panel question-live"><h3>Prévia da questão</h3><div id="questionPreview"></div></section></div>',
      values=>{
        const {prompt,...text}=editorValues(document.querySelector('#editor'))
        const details=questionData(values,text)
        const {type,alternatives,correct,pairs,items,reference,lines}=details
        const last=alternatives.findLastIndex(Boolean)
        const fail=message=>{notify(message);return false}
        const validItems=entries=>entries.length>=2&&entries.length<=10&&
          new Set(entries).size===entries.length&&entries.every(item=>item&&item.length<=240)
        if(!prompt)return fail('Preencha o enunciado da questão.')
        if(prompt.length>20000)return fail('Reduza o enunciado para até 20.000 caracteres.')
        if(values.topic.trim().length>80)return fail('O assunto pode ter até 80 caracteres.')
        if(type==='choice'){
          if(!alternatives[0]||!alternatives[1])return fail('Preencha as alternativas A e B. Use “Editar campo” para alternar entre elas.')
          const gap=alternatives.slice(0,last+1).findIndex(value=>!value)
          if(gap!==-1)return fail('Preencha a alternativa '+letters[gap]+' ou remova as alternativas que vêm depois dela.')
          const tooLong=alternatives.findIndex(value=>value.length>8000)
          if(tooLong!==-1)return fail('Reduza a alternativa '+letters[tooLong]+' para até 8.000 caracteres.')
          if(!alternatives[letters.indexOf(correct)])return fail('Em “Resposta correta”, selecione uma alternativa preenchida.')
        }
        if(type==='open'){
          if(values.responseSpace!=='no'&&(!Number.isInteger(lines)||lines<1||lines>15)){
            return fail('Informe uma quantidade inteira de linhas entre 1 e 15 ou selecione “Não”.')
          }
          if(reference.length>3000)return fail('Reduza a resposta esperada para até 3.000 caracteres.')
        }
        if(type==='matching'){
          if(pairs.length<2||pairs.length>10)return fail('Informe de 2 a 10 pares, um por linha.')
          const invalid=pairs.findIndex(pair=>pair.length!==2||pair.some(item=>!item))
          if(invalid!==-1)return fail('Confira o par '+(invalid+1)+'. Use o formato “termo | resposta”.')
          if(!validItems(pairs.map(pair=>pair[0]))||!validItems(pairs.map(pair=>pair[1]))){
            return fail('Os termos e as respostas devem ser distintos em cada coluna e ter até 240 caracteres.')
          }
        }
        if(type==='ordering'&&!validItems(items))return fail('Informe de 2 a 10 itens distintos, um por linha, com até 240 caracteres cada.')
        if(details.generated){
          const normalized=alternatives.map(value=>value.trim().split(/[\s,–—-]+/).map(Number))
          const invalid=normalized.findIndex(sequence=>sequence.length!==pairs.length||new Set(sequence).size!==pairs.length||
            sequence.some(number=>!Number.isInteger(number)||number<1||number>pairs.length))
          if(invalid!==-1)return fail('Na alternativa '+letters[invalid]+', use cada número de 1 a '+pairs.length+' uma vez.')
          if(new Set(normalized.map(sequence=>sequence.join(','))).size!==normalized.length){
            return fail('Há alternativas com a mesma sequência. Edite as alternativas repetidas antes de salvar.')
          }
          alternatives.splice(0,alternatives.length,...normalized.map(sequence=>sequence.join(' – ')))
        }
        const image=values.image.trim()||uploadedImage
        if(image&&!validQuestionImage(image))return fail('Informe um link HTTPS válido para a imagem ou deixe o campo vazio.')
        if(values.imageAlt.trim().length>240)return fail('A descrição da imagem pode ter até 240 caracteres.')
        const next={rich:'html',image,imageAlt:values.imageAlt.trim(),id:initial?.id??crypto.randomUUID(),subject:initial?.subject??subjectId,
          topic:values.topic.trim(),prompt,type}
        if(objective(details))Object.assign(next,{alternatives:alternatives.slice(0,last+1),correct})
        if(type==='open')Object.assign(next,{reference,lines})
        if(type==='matching'){
          next.pairs=pairs
          if(details.matchingFormat)Object.assign(next,{matchingFormat:details.matchingFormat,
            matchingOverrides:details.matchingOverrides,matchingCorrect:details.matchingCorrect})
        }
        if(type==='ordering')next.items=items
        if(q)banks()[banks().indexOf(q)]=next
        else banks().push(next)
        refreshQuestions(false)
        syncPending=false
      },null,'','question-dialog')
    const form=document.querySelector('#editor')
    form.querySelector('.format-tools').onmousedown=event=>{if(event.target.closest('button'))event.preventDefault()}
    for(const field of editables(form)){
      const remember=()=>{
        const selection=window.getSelection()
        if(selection.rangeCount&&field.contains(selection.anchorNode))formatRange=selection.getRangeAt(0).cloneRange()
      }
      field.onkeyup=remember
      field.onpointerup=remember
      field.onblur=remember
      field.onpaste=event=>{
        event.preventDefault()
        document.execCommand('insertText',false,event.clipboardData.getData('text/plain'))
        previewQuestion(form)
      }
    }
    selectQuestionFields(form)
    previewQuestion(form)
  }
  function editExam(id,render){
    const exam=exams().find(item=>item.id===id)
    draft={
      id:exam?.id, title:exam?.title??'', institution:exam?.header?.institution??'', logo:exam?.header?.logo??'',
      teacher:exam?.header?.teacher??'', group:exam?.header?.group??subject(subjectId)?.group??'',
      date:exam?.header?.date??'', headerText:exam?.header?.text??'', instructions:exam?.instructions??'',
      sheetPlacement:exam?.sheetPlacement??'end', printColumns:exam?.printColumns==='2'?'2':'1', questions:structuredClone(exam?.questions??[])
    }
    draftSearch=''
    render()
  }
  function bankCards(){
    const query=draftSearch.trim().toLocaleLowerCase('pt-BR')
    return banks().filter(q=>q.subject===subjectId&&
      !draft.questions.some(item=>item.id===q.id)&&
      (!query||[q.topic,q.prompt,...(q.alternatives??[]),...(q.items??[]),...(q.pairs??[]).flat()].join(' ').toLocaleLowerCase('pt-BR').includes(query)))
      .map(q=>questionCard(q,button('+ Adicionar','addExamQuestion','',q.id)+button('Editar','questionEdit','',q.id)+button('Excluir do banco','questionDelete','danger',q.id),0)).join('')||empty('Nenhuma questão disponível. Crie uma questão ou ajuste a busca.')
  }
  function logoMarkup(source){
    const image=validQuestionImage(source??'')
    return image?'<img class="institution-logo" src="'+esc(image)+'" alt="Logo da instituição">':''
  }
  function updateLogoPreview(){
    const container=document.querySelector('#examLogoPreview')
    if(!container||!draft)return
    container.innerHTML=logoMarkup(draft.logo)
    container.hidden=!container.firstElementChild
    document.querySelector('#removeExamLogo').hidden=container.hidden
  }
  const formatPoints=value=>new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2}).format(value)
  const draftTotal=()=>sumPoints(draft.questions.map(pointsOf))
  function builderPage(){
    return heading('AVALIAÇÕES',draft.id?'Editar prova':'Montar prova','',button('Cancelar','closeBuilder')+
      (draft.id?button('Excluir prova','removeExam','danger'):'')+'<button form="examBuilder" class="btn primary">Salvar prova</button>')+
      '<form id="examBuilder"><details class="panel builder-header" open><summary>Cabeçalho e instruções</summary><div class="builder-fields">'+
      input('Título da prova','title',draft.title,'text','required maxlength="100"')+
      input('Instituição','institution',draft.institution,'text','maxlength="120"')+
      '<div class="exam-logo-field"><label>Logo da instituição<input id="examLogoFile" type="file" accept="image/png,image/jpeg,image/webp"></label>'+
      '<small id="examLogoStatus" role="status"></small><div id="examLogoPreview" aria-label="Prévia da logo"></div>'+
      '<button type="button" id="removeExamLogo" class="btn" data-action="removeExamLogo">Remover logo</button></div>'+
      input('Professor(a)','teacher',draft.teacher,'text','maxlength="100"')+
      input('Turma','group',draft.group,'text','maxlength="100"')+input('Data da prova','date',draft.date,'date')+
      area('Texto adicional do cabeçalho','headerText',draft.headerText)+area('Instruções para a turma','instructions',draft.instructions)+
      select('Posição do cartão-resposta','sheetPlacement',[['end','Final da prova'],['header','Após o cabeçalho']],draft.sheetPlacement)+
      select('Colunas na impressão','printColumns',[['1','Uma coluna'],['2','Duas colunas']],draft.printColumns)+
      '</div></details></form><div class="builder-columns"><section class="panel builder-panel"><div class="sectionhead"><h2>Banco de questões</h2>'+
      button('+ Nova questão','questionEdit','')+'</div><label>Buscar questões<input id="draftSearch" type="search" value="'+esc(draftSearch)+'"></label>'+
      '<div id="builderBank" class="builder-cards">'+bankCards()+'</div></section>'+
      '<section class="panel builder-panel" data-exam-drop><div class="sectionhead"><h2>Sua prova</h2><small>'+draft.questions.length+' / 60 questões · <span id="draftPoints">'+formatPoints(draftTotal())+'</span> pts</small></div>'+
      '<p class="muted">Arraste questões para cá ou use Adicionar. Reordene com as setas ou arrastando os cartões.</p>'+
      '<div class="builder-cards">'+(draft.questions.map((q,i)=>questionCard(q,
        (i>0?button('↑ Subir','raiseQuestion','',q.id):'')+(i<draft.questions.length-1?button('↓ Descer','lowerQuestion','',q.id):'')+
        button('Editar questão','questionEdit','',q.id)+button('Remover da prova','removeExamQuestion','',q.id)+
        '<label class="question-points">Pontos da questão '+(i+1)+'<input form="examBuilder" type="number" required min="0" max="100" step="0.01" inputmode="decimal" data-question-points="'+esc(q.id)+'" value="'+pointsOf(q)+'"></label>',i+1)).join('')||empty('Arraste sua primeira questão para cá.'))+'</div></section></div>'
  }
  function changeDraft(render,operation,id,target){
    if(!draft)return
    const index=draft.questions.findIndex(q=>q.id===id)
    if(operation==='add'){
      const q=banks().find(q=>q.id===id&&q.subject===subjectId)
      if(!q||index!==-1)return
      if(draft.questions.length>=60){notify('A prova aceita até 60 questões.');return}
      draft.questions.splice(target??draft.questions.length,0,structuredClone(q))
    }else if(index!==-1){
      if(operation==='remove')draft.questions.splice(index,1)
      if(operation==='move'&&target>=0&&target<=draft.questions.length&&target!==index){
        const [question]=draft.questions.splice(index,1)
        draft.questions.splice(target,0,question)
      }
    }
    const header=document.querySelector('.builder-header')
    const wasOpen=header?.open
    const active=document.activeElement?.dataset?.action
    render()
    if(header)document.querySelector('.builder-header').open=wasOpen
    if(active)Array.from(document.querySelectorAll('.builder-columns [data-action]')).find(el=>el.dataset.action===active&&el.dataset.id===id)?.focus()
  }
  function saveDraft(save,render){
    if(draftTotal()<=0){notify('A prova deve valer mais de zero pontos.');return}
    if(draft.logoLoading){notify('Aguarde o carregamento da logo.');return}
    if(!draft.title.trim()||!draft.questions.length||draft.instructions.length>2000||draft.headerText.length>600){
      notify('Informe um título, adicione questões e limite as instruções a 2.000 caracteres e o cabeçalho a 600.')
      return
    }
    const exam=exams().find(e=>e.id===draft.id)
    if(exam)keepPreviousCard(exam,draft.questions)
    const next={id:draft.id??crypto.randomUUID(),subject:subjectId,title:draft.title.trim(),instructions:draft.instructions.trim(),
      header:{logo:draft.logo,institution:draft.institution.trim(),teacher:draft.teacher.trim(),group:draft.group.trim(),date:draft.date,text:draft.headerText.trim()},
      sheetPlacement:draft.sheetPlacement,printColumns:draft.printColumns==='2'?'2':'1',sheetVersion:exam?exam.sheetVersion:crypto.randomUUID(),questions:draft.questions}
    if(exam)Object.assign(exam,next)
    else exams().push(next)
    draft=null
    save()
    render()
  }
  function printOptions(id,teacher,render,persist){
    const base=exams().find(e=>e.id===id)
    if(!base)return
    const legacy=exams().filter(e=>e.variantOf===id)
    const saved=currentVersions(base)
    const available=[base,...saved.map(spec=>versionExam(base,spec)),...legacy]
    const dialog=document.createElement('dialog')
    dialog.className='version-dialog'
    dialog.setAttribute('aria-labelledby','printTitle')
    const canMix=base.questions.length>1
    const canAnswers=base.questions.some(q=>objective(q)&&q.alternatives.length>1)
    const row=(label,attr,checked=false)=>'<label class="ver-row"><input type="checkbox" '+attr+(checked?' checked':'')+'>'+esc(label)+'</label>'
    dialog.innerHTML='<form><div class="dialoghead"><h2 id="printTitle">Imprimir ou salvar em PDF</h2><button type="button" class="icon" aria-label="Fechar">×</button></div>'+
      '<strong>'+esc(base.title)+'</strong><label>Documento<select name="documentType">'+options([['exam','Prova'],['key','Gabarito do professor'],...(objectiveRows(base.questions).length?[['sheet','Cartão-resposta']]:[])],teacher==='sheet'?'sheet':teacher?'key':'exam')+'</select></label>'+
      '<label>Versões<select name="mode">'+options([['original','Somente a original'],['new','Gerar variações'],...(available.length>1?[['saved','Escolher versões já salvas']]:[])],'original')+'</select></label>'+
      (base.versions?.length&&!saved.length?'<small>A estrutura da prova mudou. Gere novas variações para imprimir. Os cartões anteriores continuam válidos para correção.</small>':'')+
      '<fieldset data-new hidden><legend>O que embaralhar?</legend>'+
      row('Ordem das questões','name="mixQ"'+(canMix?'':' disabled'),canMix)+
      row('Ordem das alternativas','name="mixA"'+(canAnswers?'':' disabled'),canAnswers)+
      '<label>Quantidade de novas versões<input type="number" name="amount" min="1" max="20" value="1" required></label>'+
      row('Incluir também a original','name="include"',true)+
      '<small>As variações ficam salvas nesta prova para reimpressão e correção.</small></fieldset>'+
      '<fieldset data-saved hidden><legend>Incluir no PDF</legend>'+available.map((e,i)=>row(i===0?'Original':i<=saved.length?'Versão '+saved[i-1].number+' · '+[saved[i-1].mixQuestions?'questões':'',saved[i-1].mixAnswers?'alternativas':''].filter(Boolean).join(' e '):e.title+' (anterior)','data-index="'+i+'"',true)).join('')+'</fieldset>'+
      '<p role="status"></p><p role="alert"></p><button type="submit" class="btn primary">Imprimir / Salvar PDF</button></form>'
    document.body.append(dialog)
    const form=dialog.querySelector('form'),f=form.elements,alert=form.querySelector('[role=alert]'),submit=form.querySelector('[type=submit]')
    const update=()=>{
      const fresh=f.mode.value==='new',choose=f.mode.value==='saved'
      form.querySelector('[data-new]').hidden=!fresh
      form.querySelector('[data-saved]').hidden=!choose
      f.amount.disabled=!fresh
      const count=fresh?Number(f.amount.value)+Number(f.include.checked):choose?form.querySelectorAll('[data-index]:checked').length:1
      form.querySelector('[role=status]').textContent=count===1?'1 versão selecionada':count+' versões no mesmo arquivo, cada uma em nova página.'
      alert.textContent=''
    }
    form.oninput=update
    form.onchange=update
    update()
    form.querySelector('.icon').onclick=()=>dialog.close()
    dialog.onclose=()=>dialog.remove()
    form.onsubmit=async event=>{
      event.preventDefault()
      if(submit.disabled)return
      const type={exam:false,key:true,sheet:'sheet'}[f.documentType.value]
      let selected=[base]
      if(f.mode.value==='saved')selected=[...form.querySelectorAll('[data-index]:checked')].map(el=>available[el.dataset.index])
      if(!selected.length){alert.textContent='Selecione pelo menos uma versão.';return}
      if(type==='sheet'&&selected.some(e=>!objectiveRows(e.questions).length)){alert.textContent='Selecione apenas provas com questões objetivas.';return}
      submit.disabled=true
      form.inert=true
      dialog.oncancel=e=>e.preventDefault()
      try{
        if(f.mode.value==='new'){
          if(!f.mixQ.checked&&!f.mixA.checked){alert.textContent='Escolha o que embaralhar ou selecione somente a original.';return}
          const created=createVersions(base,legacy,f.amount.valueAsNumber,f.mixQ.checked,f.mixA.checked)
          if(!created){alert.textContent='Não há combinações suficientes. Reduza a quantidade ou escolha versões já salvas.';return}
          selected=[...(f.include.checked?[base]:[]),...created.map(v=>versionExam(base,v))]
          const backup={versions:base.versions,versionCounter:base.versionCounter,versionShape:base.versionShape,previousCards:base.previousCards?.slice()}
          saveVersions(base,created)
          submit.textContent='Salvando versões…'
          let ok=false
          try{ok=await persist()}finally{if(!ok)Object.assign(base,backup)}
          if(!ok){alert.textContent='Falha ao salvar as versões. Confira a conexão antes de imprimir.';return}
          render()
        }
        submit.textContent='Preparando impressão…'
        const pages=[]
        for(const exam of selected)pages.push(await printPage(exam,type))
        if(!dialog.open)return
        dialog.close()
        document.querySelectorAll('.exam-paper').forEach(el=>el.remove())
        document.body.append(...pages)
        window.addEventListener('afterprint',()=>pages.forEach(el=>el.remove()),{once:true})
        window.print()
      }catch{alert.textContent='Não foi possível preparar a impressão. Confira as versões salvas antes de tentar novamente.'}
      finally{form.inert=false;dialog.oncancel=null;submit.disabled=false;submit.textContent='Imprimir / Salvar PDF'}
    }
    dialog.showModal()
  }
  async function printPage(exam,teacher){
    const rows=objectiveRows(exam.questions)
    const header=exam.header??{}
    const date=header.date?.trim()
    const dateBadge=date?'<time class="exam-date" datetime="'+esc(date)+'">Data: '+esc(date.split('-').reverse().join('/'))+'</time>':''
    const details='<div class="exam-header">'+logoMarkup(header.logo)+'<div>'+[header.institution,subject(exam.subject)?.name,header.teacher&&'Professor(a): '+header.teacher,
      header.group&&'Turma: '+header.group,header.text]
      .filter(Boolean).map(value=>'<p>'+esc(value)+'</p>').join('')+dateBadge+'</div></div>'
    const print=document.createElement('article')
    print.className='exam-paper'
    const questionListClass='exam-questions'+(exam.printColumns==='2'?' exam-print-two-columns':'')
    const title='<p class="eyebrow">Docente em Dia · '+(teacher==='sheet'?'Cartão-resposta':teacher?'Gabarito do professor':'Avaliação')+'</p><h1>'+esc(exam.title)+'</h1>'
    print.innerHTML=(teacher?title:'<div class="exam-print-heading"><div>'+title+'</div><div class="exam-grade-box">Nota</div></div>')+details+
      (teacher==='sheet'?'<p class="student-line">Estudante __________________________________</p><p>Preencha totalmente uma bolha por questão com caneta preta ou azul escura. Mantenha os quatro quadrados visíveis na foto.</p>':teacher?'<p>Confira as respostas objetivas e as referências para correção manual.</p><ol>'+
        exam.questions.map(q=>'<li>'+(objective(q)?'<strong>'+esc(q.correct)+'</strong>':questionBody(q,true))+'</li>').join('')+'</ol>':
      '<p class="student-line exam-student-fields"><span class="exam-student-name">Estudante<span></span></span>'+
      (date?'':'<span class="exam-student-date">Data ____ / ____ / ______</span>')+'</p><p class="exam-instructions">'+esc(exam.instructions)+'</p><ol class="'+questionListClass+'">'+
      exam.questions.map(q=>'<li><small class="exam-question-points">'+formatPoints(pointsOf(q))+' pts</small>'+questionBody({...q,rich:q.rich??false},false)+'</li>').join('')+'</ol>')
    if(rows.length&&(!teacher||teacher==='sheet')){
      const card=document.createElement('section')
      card.className='exam-answer-card'
      if(!teacher)card.innerHTML='<h2>Cartão-resposta</h2><p>Preencha as bolhas apenas das questões objetivas, com caneta preta ou azul escura.</p>'
      const canvas=document.createElement('canvas')
      canvas.setAttribute('aria-label','Cartão-resposta de '+rows.length+' questões objetivas')
      drawAnswerSheet(canvas,exam)
      canvas.style.width=Math.round(Math.max(480,canvas.width)/960*100)+"%"
      card.append(canvas)
      if(!teacher&&exam.sheetPlacement==='header')print.querySelector('.exam-instructions').after(card)
      else print.append(card)
    } else if(teacher===true){
      const image=new Image()
      image.alt='QR Code do gabarito'
      image.className='exam-key-qr'
      try {
        image.src=await QRCode.toDataURL(encodeKey(exam),{width:420,errorCorrectionLevel:'M'})
        await image.decode()
      } catch {throw new Error('QR')}
      print.prepend(image)
    }
    await Promise.all(Array.from(print.querySelectorAll('img'),img=>img.decode()))
    return print
  }
  let manualScores={}
  function scanner(){
    if(!key)return '<section class="panel scanner"><h2>Corrigir cartão-resposta</h2><p>Use a câmera ou envie uma foto do cartão inteiro, com os quatro quadrados visíveis. Você também pode ler o QR do gabarito do professor para corrigir manualmente.</p><div class="tools">'+
      button('Abrir câmera','scanCamera','primary')+'<label class="btn file-button">Enviar foto<input id="scanFile" type="file" accept="image/*"></label></div>'+
      '<dialog id="scanDialog" aria-labelledby="scanTitle"><div class="scan-camera-full">'+
      '<header><h2 id="scanTitle">Ler cartão-resposta</h2><button type="button" id="scanCancel" class="btn">Cancelar</button></header>'+
      '<div id="scanCameraView" class="scan-camera-view"><video id="examVideo" playsinline muted></video>'+
      '<canvas id="scanSnapshot" aria-label="Imagem do cartão-resposta capturado" role="img" hidden></canvas>'+
      '<svg id="scanOverlay" aria-hidden="true" preserveAspectRatio="xMidYMid meet"></svg></div>'+
      '<footer><p id="scanLiveStatus" role="status"></p></footer></div></dialog>'+
      '<p id="scanStatus" role="status"></p></section>'
    return '<section class="panel scanner scan-result"><div class="scan-result-header"><h2>'+esc(key.title)+'</h2>'+
      '<details class="scan-help"><summary aria-label="Como revisar a correção">ⓘ</summary><p>Confira as respostas lidas. Use <strong>-</strong> para questão em branco e <strong>?</strong> para marcação duvidosa. Confirme os pontos das questões manuais antes de lançar a nota. A planilha usa a escala de 0 a 10.</p></details></div>'+
      '<div class="scan-score"><p id="scoreSummary" role="status"></p><p id="scorePending"></p></div>'+
      '<details class="scan-fold" id="reviewAnswers"><summary>Conferir respostas</summary><div class="scan-fold-body">'+
      '<label>Respostas do estudante<input id="markedAnswers" placeholder="A B C D" autocomplete="off" maxlength="180" value="'+esc(answers.join(' '))+'"></label>'+
      '<div id="scoreTable"></div></div></details>'+
      (key.manual?.length?'<section class="scan-manual"><h3>Correção manual</h3>'+
        key.manual.map(row=>'<div class="tools"><label>Questão '+row.number+' · até '+formatPoints(row.points)+' pts<input type="number" min="0" max="'+row.points+'" step="0.01" inputmode="decimal" data-manual-score="'+row.number+'" value="'+(manualScores[row.number]??'')+'"></label>'+
          button('Confirmar pontos','confirmManualScore','',row.number)+'<span id="manual-status-'+row.number+'" role="status"></span></div>').join('')+'</section>':'')+
      '<details class="scan-fold" id="gradeDestination"><summary>Lançar nota em uma atividade</summary><form id="postExamGrade" class="scan-fold-body">'+
      '<label>Disciplina<select name="subject">'+options([['','Selecione a disciplina'],...subjectOptions()],key.subject??'')+'</select></label>'+
      '<label>Atividade<select name="activity" required></select></label><label>Estudante<select name="student" required></select></label>'+
      '<button type="submit" class="btn primary" disabled>Lançar nota</button><p role="status"></p></form></details>'+
      '<div class="scan-next">'+button('Corrigir outra prova','resetScan')+'</div>'+
      '</section>'
  }
  function bindGradeForm(save){
    const form=document.querySelector('#postExamGrade')
    const subjectField=form.elements.namedItem('subject')
    const activityField=form.elements.namedItem('activity')
    const studentField=form.elements.namedItem('student')
    const status=form.querySelector('[role=status]')
    const sheet=()=>state().sheets[subjectField.value]
    const refresh=()=>{
      const current=sheet()
      activityField.innerHTML=options([['','Selecione a atividade'],...(current?.activities??[]).map(item=>{
        const period=current.periods?.find(p=>p.id===(item.periodId??'initial'))
        return [item.id,(period?.title??'N1')+' · '+item.title]
      })],'')
      studentField.innerHTML=options([['','Selecione o estudante'],...(current?.students??[]).map(item=>[item.id,item.name])],'')
      status.textContent=subjectField.value&&(!current?.activities.length||!current?.students.length)?
        'Cadastre uma atividade e um estudante em Notas para lançar o resultado.':''
      renderScore()
    }
    subjectField.onchange=refresh
    form.onchange=event=>{if(event.target!==subjectField){status.textContent='';renderScore()}}
    form.onsubmit=async event=>{
      event.preventDefault()
      if(form.dataset.saving)return
      const result=gradeExam(key,answers,manualScores)
      const activity=sheet()?.activities.find(item=>item.id===activityField.value)
      const student=sheet()?.students.find(item=>item.id===studentField.value)
      if(!result.complete){
        status.textContent='Confira as respostas pendentes e confirme os pontos manuais antes de lançar a nota.'
        return
      }
      if(!result.maximum||!activity||!student)return
      const grade=Math.round(result.earned/result.maximum*1000)/100
      const grades=student.grades??={}
      const previous=grades[activity.id]
      if(previous!=null&&previous!==''&&Number(previous)!==grade&&
        !window.confirm('Substituir a nota de '+student.name+' em '+activity.title+' por '+formatPoints(grade)+'?'))return
      form.dataset.saving='true'
      renderScore()
      try{
        grades[activity.id]=grade
        if(await save()===false)throw new Error()
        status.textContent='Nota '+formatPoints(grade)+' lançada para '+student.name+' em '+activity.title+'.'
      }catch{
        if(grades[activity.id]===grade){
          if(previous===undefined)delete grades[activity.id]
          else grades[activity.id]=previous
        }
        status.textContent='Não foi possível lançar a nota. Tente novamente.'
      }finally{
        delete form.dataset.saving
        if(form.isConnected)renderScore()
      }
    }
    refresh()
    const result=gradeExam(key,answers,manualScores)
    document.querySelector('#reviewAnswers').open=!!result.pending.length||answers.length<result.rows.length
  }
  function renderScore(){
    const {rows,pending,manualPending,earned,maximum,complete}=gradeExam(key,answers,manualScores)
    const form=document.querySelector('#postExamGrade')
    form.querySelector('[type=submit]').disabled=!!form.dataset.saving||!complete||!maximum||
      !form.elements.namedItem('activity').value||!form.elements.namedItem('student').value
    for(const row of key.manual??[]){
      const confirmed=Object.hasOwn(manualScores,row.number)
      document.querySelector('#manual-status-'+row.number).textContent=confirmed?'Pontuação confirmada':'Aguardando confirmação'
    }
    const total=rows.filter(row=>row.right).length
    const missing=rows.length-answers.length
    const blank=answers.filter(answer=>answer==='-').length
    document.querySelector('#scoreSummary').textContent=(complete?'Nota final · ':'Nota provisória · ')+formatPoints(earned)+' / '+formatPoints(maximum)+' pts'
    const notes=[total+' de '+rows.length+' corretas']
    if(blank)notes.push(blank+' em branco')
    if(pending.length)notes.push('Revise as marcações das questões '+pending.join(', ')+' antes de lançar a nota.')
    if(missing)notes.push(missing+' sem resposta informada')
    if(manualPending.length)notes.push(manualPending.length+' a confirmar')
    document.querySelector('#scorePending').textContent=notes.join(' · ')
    document.querySelector('#scoreTable').innerHTML='<table><thead><tr><th>Questão</th><th>Correta</th><th>Resposta lida</th><th>Pontos</th></tr></thead><tbody>'+
      rows.map((row,i)=>'<tr'+(row.marked==='?'?' class="score-review"':'')+'><td>'+row.number+'</td><td>'+row.correct+'</td><td>'+
        (row.marked==='?'?'⚠ Marcação não identificada':row.marked?esc(row.marked)+(row.right?' ✓':' ×'):answers[i]==='-'?'Em branco':'Não informada')+
        '</td><td>'+(row.marked==='?'?'—':formatPoints(row.right?row.points:0))+' / '+formatPoints(row.points)+'</td></tr>').join('')+'</tbody></table>'
  }

  function stopCamera(){
    cameraRequest++
    cancelAnimationFrame(frame)
    camera?.getTracks().forEach(track=>track.stop())
    camera=null
    const dialog=document.querySelector('#scanDialog')
    if(dialog?.open)dialog.close()
  }
  function readImage(image,limit=1800,canvas=document.createElement('canvas')){
    const scale=Math.min(1,limit/Math.max(image.videoWidth??image.width,image.videoHeight??image.height))
    canvas.width=Math.max(1,(image.videoWidth??image.width)*scale)
    canvas.height=Math.max(1,(image.videoHeight??image.height)*scale)
    const context=canvas.getContext('2d',{willReadFrequently:true})
    context.drawImage(image,0,0,canvas.width,canvas.height)
    const pixels=context.getImageData(0,0,canvas.width,canvas.height)
    const code=jsQR(pixels.data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})
    if(!code)return null
    if(/^DOCENTE-SHEET[12]:/.test(code.data)){
      const result=readAnswerSheet(pixels,code,exams())
      return {...result,canvas,width:canvas.width,height:canvas.height}
    }
    const decoded=decodeKey(code.data)
    return decoded?{decoded,width:canvas.width,height:canvas.height,corners:[code.location.topLeftCorner,code.location.topRightCorner,code.location.bottomRightCorner,code.location.bottomLeftCorner].map(({x,y})=>[x,y])}:null
  }
  function accept(result,render){
    if(!result||result.error)return false
    stopCamera()
    key=result.decoded??{title:result.exam.title,answers:result.rows.map(({q})=>q.correct).join(''),numbers:result.rows.map(row=>row.number),points:result.rows.map(({q})=>pointsOf(q)),manual:result.exam.manual??manualRows(result.exam.questions)}
    key.subject=result.exam?.subject
    answers=result.marks??[]
    manualScores={}
    render()
    return true
  }
  async function startCamera(render){
    const dialog=document.querySelector('#scanDialog')
    const video=document.querySelector('#examVideo')
    const overlay=document.querySelector('#scanOverlay')
    const snapshot=document.querySelector('#scanSnapshot')
    const status=document.querySelector('#scanLiveStatus')
    const pageStatus=document.querySelector('#scanStatus')
    const cancel=document.querySelector('#scanCancel')
    const canvas=document.createElement('canvas')
    const request=++cameraRequest
    let captureTimer,returnTimer,candidate=null
    const close=()=>{
      clearTimeout(captureTimer)
      clearTimeout(returnTimer)
      stopCamera()
      video.srcObject=null
    }
    cancel.onclick=close
    dialog.oncancel=event=>{event.preventDefault();close()}
    dialog.classList.remove('scan-ready','scan-captured')
    dialog.showModal()
    overlay.replaceChildren()
    snapshot.hidden=true
    status.textContent='Abrindo a câmera…'
    pageStatus.textContent=''
    try {
      const stream=await navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false
      })
      if(request!==cameraRequest||!video.isConnected){stream.getTracks().forEach(track=>track.stop());return}
      camera=stream
      const [track]=stream.getVideoTracks()
      if(track.getCapabilities?.().focusMode?.includes('continuous')){
        void track.applyConstraints({advanced:[{focusMode:'continuous'}]}).catch(()=>{})
      }
      track.addEventListener('ended',()=>{
        if(request===cameraRequest&&!dialog.classList.contains('scan-captured')){
          if(candidate){finishCapture();return}
          close()
          pageStatus.textContent='A câmera foi interrompida. Abra novamente ou envie uma foto.'
        }
      })
      video.srcObject=stream
      await video.play()
      if(request!==cameraRequest)return
      function drawOverlay(result,marks){
        const corners=result?.corners
        const markByNumber=new Map(marks&&result.rows?.map(({number},i)=>[number,marks[i]]))
        overlay.setAttribute('viewBox',result?.corners?'0 0 '+result.width+' '+result.height:'0 0 1 1')
        overlay.innerHTML=corners?'<polygon points="'+corners.map(point=>point.join(',')).join(' ')+'"/>'+
          (result.bubbles??[]).map(({center:[x,y],radius,state,letter,number})=>{
            const mark=markByNumber.get(number)
            if(mark)state=mark===letter?'marked':mark==='?'&&state!=='empty'?'uncertain':'empty'
            return '<circle class="bubble-'+state+'" cx="'+x+'" cy="'+y+'" r="'+radius+'"/>'
          }).join(''):''
      }
      const guide='Mostre o QR e os quatro quadrados pretos. Mantenha a câmera de frente.'
      status.textContent=guide
      function finishCapture(){
        if(request!==cameraRequest||!dialog.open||!video.isConnected)return
        clearTimeout(captureTimer)
        cancelAnimationFrame(frame)
        const {result,readings}=candidate
        if(result.marks&&readings.length>1){
          result.marks=result.marks.map((_,i)=>{
            const [a,b,c]=readings.map(marks=>marks[i])
            return a===b||a===c?a:b===c?b:'?'
          })
        }
        drawOverlay(result,result.marks)
        snapshot.hidden=false
        dialog.classList.add('scan-captured')
        video.pause()
        stream.getTracks().forEach(track=>track.stop())
        status.textContent=result.marks?.includes('?')?
          'Cartão capturado. Confira as marcações duvidosas no resultado.':
          result.marks?'Cartão capturado. Abrindo a pontuação…':'QR lido. Abrindo a correção…'
        returnTimer=setTimeout(()=>{
          if(request===cameraRequest&&dialog.open&&video.isConnected)accept(result,render)
        },3000)
      }
      let last=0
      const scan=time=>{
        if(!video.isConnected||request!==cameraRequest){if(request===cameraRequest)close();return}
        if(video.readyState>=2&&time-last>=175){
          last=time
          const result=readImage(video,1440,canvas)
          const corners=result?.corners
          const scale=corners&&Math.hypot(corners[0][0]-corners[1][0],corners[0][1]-corners[1][1])
          const ready=scale>0&&(result.bubbles?.length?
            result.bubbles.every(bubble=>Number.isFinite(bubble.radius)&&bubble.radius>=2.5):
            scale>=result.width*.12)
          if(ready){
            const signature=JSON.stringify([result.exam?.id,result.exam?.sheetVersion,result.decoded])
            if(!candidate||signature===candidate.signature){
              if(!candidate){
                candidate={signature,readings:[]}
                captureTimer=setTimeout(finishCapture,210)
              }
              candidate.result=result
              candidate.readings.push(result.marks??[])
              snapshot.width=canvas.width
              snapshot.height=canvas.height
              snapshot.getContext('2d').drawImage(canvas,0,0)
              const [first,second]=candidate.readings
              if((second&&first.every((mark,i)=>mark===second[i]))||candidate.readings.length===3){
                finishCapture()
                return
              }
            }
          }
          drawOverlay(result)
          dialog.classList.toggle('scan-ready',!!ready||!!candidate)
          const message=candidate?'Cartão reconhecido. Capturando…':
            result?.error??(corners?'Aproxime um pouco a câmera.':guide)
          if(status.textContent!==message)status.textContent=message
        }
        frame=requestAnimationFrame(scan)
      }
      frame=requestAnimationFrame(scan)
    } catch {
      if(request!==cameraRequest)return
      close()
      pageStatus.textContent='Câmera indisponível. Você pode enviar uma foto do cartão.'
    }
  }
  return {
    renderPage,
    afterRender(save,render){
      if(syncPending){syncPending=false;save()}
      if(tab==='scan'&&key&&document.querySelector('#scoreTable'))bindGradeForm(save)
      const form=document.querySelector('#examBuilder')
      if(form){
        updateLogoPreview()
        form.onsubmit=event=>{event.preventDefault();Object.assign(draft,Object.fromEntries(new FormData(form)));saveDraft(save,render)}
      }
    },
    dragEvent(event,render){
      if(!draft)return
      if(event.type==='dragstart'){
        const card=event.target.closest('[data-question]')
        if(!card)return
        drag={id:card.dataset.question,from:Number(card.dataset.position)-1}
        event.dataTransfer.setData('text/plain',drag.id)
        event.dataTransfer.effectAllowed=drag.from<0?'copy':'move'
      }
      if(event.type==='dragend'){drag=null;document.querySelector('[data-exam-drop]')?.classList.remove('drop-active')}
      const drop=event.target.closest('[data-exam-drop]')
      if(!drop||!drag)return
      if(event.type==='dragover'){event.preventDefault();drop.classList.add('drop-active');event.dataTransfer.dropEffect=drag.from<0?'copy':'move'}
      if(event.type==='drop'){
        event.preventDefault()
        drop.classList.remove('drop-active')
        const card=event.target.closest('[data-position]')
        const target=card?Number(card.dataset.position)-1:draft.questions.length
        const {from,id}=drag
        drag=null
        changeDraft(render,from<0?'add':'move',id,target)
      }
    },
    stopCamera,
    reset(){stopCamera();subjectId='';tab='bank';key=null;answers=[];draft=null;drag=null;formatRange=null;uploadedImage=''},
    actions:(render,persist)=>({
      questionView:viewQuestion,
      examTab:id=>{stopCamera();tab=id;render()},
      questionAI:()=>{editQuestion('');document.querySelector('#editor').elements.topic.focus()},fillQuestionAI:fillQuestionWithAI,questionEdit:id=>editQuestion(id),examEdit:id=>editExam(id,render),closeBuilder:()=>{draft=null;render()},
      removeExam:()=>{if(confirm('Excluir esta prova e suas variações? Os cartões associados deixarão de funcionar.')){
        const exam=exams().findIndex(e=>e.id===draft.id)
        if(exam>=0)state().exams=exams().filter(e=>e.id!==draft.id&&e.variantOf!==draft.id)
        draft=null
        persist()
        render()
      }},
      addExamQuestion:id=>changeDraft(render,'add',id),
      removeExamQuestion:id=>changeDraft(render,'remove',id),
      questionDelete:id=>{
        const index=banks().findIndex(q=>q.id===id)
        if(index<0||!confirm('Excluir esta questão do banco? As provas que já a incluem mantêm uma cópia.'))return
        banks().splice(index,1)
        persist()
        render()
      },
      raiseQuestion:id=>changeDraft(render,'move',id,draft.questions.findIndex(q=>q.id===id)-1),
      lowerQuestion:id=>changeDraft(render,'move',id,draft.questions.findIndex(q=>q.id===id)+1),
      formatQuestion:formatSelection,
      removeExamLogo:()=>{
        draft.logo=''
        draft.logoRequest=null
        draft.logoLoading=false
        document.querySelector('#examLogoStatus').textContent=''
        updateLogoPreview()
      },
      removeQuestionImage:()=>{
        const form=document.querySelector('#editor')
        uploadedImage=''
        form.elements.namedItem('image').value=''
        form.querySelector('#questionImage').value=''
        form.querySelector('#questionImageStatus').textContent=''
        previewQuestion(form)
      },examPrint:id=>printOptions(id,false,render,persist),examKey:id=>printOptions(id,true,render,persist),examSheet:id=>printOptions(id,'sheet',render,persist),
      confirmManualScore:number=>{
        const field=document.querySelector('[data-manual-score="'+Number(number)+'"]')
        if(!field)return
        if(!field.value||!field.validity.valid||!validPoints(field.valueAsNumber)){
          field.focus()
          notify('Informe uma pontuação válida para a questão.')
          return
        }
        manualScores[number]=field.valueAsNumber
        renderScore()
      },
      resetScan:()=>{key=null;answers=[];render()},scanCamera:()=>startCamera(render),
    }),
    async change(target,render){
      if(target.name==='questionType'&&target.form?.id==='editor'){
        selectQuestionFields(target.form)
        previewQuestion(target.form)
        return
      }
      if(target.name==='responseSpace'&&target.form?.id==='editor'){
        updateResponseLines(target.form)
        previewQuestion(target.form)
        return
      }
      if(target.id==='examLogoFile'){
        const file=target.files[0]
        if(!file||!draft)return
        target.value=''
        const pending=draft
        const request=Symbol()
        pending.logoRequest=request
        pending.logoLoading=true
        const status=message=>{
          const node=document.querySelector('#examLogoStatus')
          if(node)node.textContent=message
        }
        status('Preparando a logo…')
        try {
          const image=await compressQuestionImage(file,{transparent:true})
          if(draft!==pending||pending.logoRequest!==request)return
          pending.logo=image
          updateLogoPreview()
          status('Prévia da logo atualizada.')
        }catch(error){
          if(draft===pending&&pending.logoRequest===request)status(error.message)
        }finally{
          if(pending.logoRequest===request)pending.logoLoading=false
        }
        return
      }
      if(target.id==='richField'){
        const form=target.form
        for(const field of editables(form))field.hidden=field.dataset.richField!==target.value
        formatRange=null
        editables(form).find(field=>!field.hidden)?.focus()
        return
      }
      if(target.id==='questionImage'&&target.files[0]){
        const form=target.form, status=form.querySelector('#questionImageStatus')
        const submit=form.querySelector('[type=submit]')
        submit.disabled=true
        status.textContent='Preparando imagem…'
        try {
          const image=await compressQuestionImage(target.files[0])
          if(!target.isConnected)return
          uploadedImage=image
          form.elements.namedItem('image').value=''
          status.textContent='Imagem pronta.'
          previewQuestion(form)
        } catch(error){if(target.isConnected)status.textContent=error.message}
        finally {if(target.isConnected){target.value='';submit.disabled=false}}
        return
      }
      if(target.id==='examSubject'){subjectId=target.value;render()}
      if(target.id!=='scanFile'||!target.files[0])return
      stopCamera()
      const status=document.querySelector('#scanStatus')
      try {
        const image=await createImageBitmap(target.files[0])
        try {
          const result=readImage(image)
          if(status.isConnected&&!accept(result,render))status.textContent=result?.error??'QR Code do Docente em Dia não encontrado na foto.'
        } finally {image.close()}
      } catch {status.textContent='Não foi possível abrir a foto.'}
      target.value=''
    },
    update(target){
      if(target.dataset.questionPoints&&draft){
        const question=draft.questions.find(q=>q.id===target.dataset.questionPoints)
        if(question&&target.value!==''&&validPoints(target.valueAsNumber))question.points=target.valueAsNumber
        document.querySelector('#draftPoints').textContent=formatPoints(draftTotal())
        return
      }
      if(target.dataset.manualScore&&key){
        delete manualScores[target.dataset.manualScore]
        renderScore()
        return
      }
      if(target.matches('[data-rich-field]')){
        previewQuestion(target.closest('form'))
        return
      }
      if(target.form?.id==='examBuilder'){if(target.name)draft[target.name]=target.value;return}
      if(target.id==='draftSearch'){draftSearch=target.value;document.querySelector('#builderBank').innerHTML=bankCards();return}
      if(target.form?.id==='editor'&&target.form.querySelector('#questionPreview')&&target.id!=='questionImage'){
        previewQuestion(target.form)
      }
      if(target.id!=='markedAnswers'||!key)return
      answers=target.value.toUpperCase().replace(/[^A-E?-]/g,'').slice(0,key.answers.length).split('')
      renderScore()
    }
  }
}
