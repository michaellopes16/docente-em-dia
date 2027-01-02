import {generate} from './ai.js'
const formats={
 'Apostila':'Explique um conceito por seção, com exemplo resolvido e uma atividade.',
 'Slides':'Crie seções com até três tópicos de uma linha cada.',
 'Exercícios':'Crie quatro exercícios graduais. Separe gabarito comentado na última seção.',
 'Mapa mental':'Faça um mapa textual com ramos principais como títulos e sub-ramos com setas →.',
 'Aula prática':'Inclua materiais, etapas com tempos, resultado esperado e rubrica.',
 'Adaptação':'Reescreva com frases curtas, vocabulário simples, passos numerados e exemplos concretos. Preserve os conceitos.'
}
const select=(id,label,values)=>'<label>'+label+'<select id="'+id+'">'+values.map(v=>'<option>'+v+'</option>').join('')+'</select></label>'
class Studio extends HTMLElement{
 connectedCallback(){
  if(this.shadowRoot)return
  const s=this.attachShadow({mode:'open'}),el=id=>s.getElementById(id)
  const root=this.closest('.material'),form=this.closest('form')
  const target=root.querySelector('[name=handout]')
  s.innerHTML=`<style>
 :host{display:block;margin:12px 0;color:#193c32}
 details{background:white;border:1px solid #abc9ba;border-radius:14px;overflow:hidden}
 summary{cursor:pointer;padding:15px;font-weight:750;background:#163f34;color:white}
 b{color:#193d31;background:#dcf2a8;padding:4px 9px;border-radius:12px;font-size:11px;margin-left:6px}
 section{padding:14px;display:grid;gap:12px}
 .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:12px}
 label{display:grid;gap:5px;font-weight:600;font-size:14px;min-width:0}
 textarea,input,select,button{border:1px solid #afc6ba;box-sizing:border-box;border-radius:9px;padding:10px;font:inherit;min-width:0;width:100%;background:white;color:inherit}
 textarea{font:16px/1.5 system-ui;resize:vertical}
 button{cursor:pointer;font-weight:600;min-height:44px}
 #make,#apply{background:#1a5844;color:white}
 button:disabled{opacity:.55;cursor:wait}
 small,output{font-size:14px;line-height:1.45}
 output{font-weight:600}
 [hidden],output:empty{display:none}
 :focus-visible{outline:3px solid #337eb3;outline-offset:1px}
 </style><details><summary>Estúdio de Materiais <b>BETA</b></summary>
 <section><small>Teste uma ideia antes de alterar sua aula. O rascunho é temporário.</small>
 <div class="grid">
 ${select('format','Material',Object.keys(formats))}
 ${select('level','Turma',['Ensino médio','Ensino técnico','Ensino superior','Linguagem simples'])}
 ${select('time','Duração',['50 min','100 min','30 min','60 min','90 min','120 min'])}
 ${select('depth','Nível',['Introdutório','Intermediário','Avançado'])}
 ${select('count','Slides de conteúdo',[5,6,7])}
 </div>
 <label>Foco ou capítulo (opcional)<input id="topic" maxlength="180" placeholder="Ex. Herança em Java"></label>
 <label>Importar texto de PDF ou Word (opcional)<input type="file" id="file" accept=".pdf,.docx"></label>
 <small>Até 8 MB. A leitura é local, até 20 páginas de PDF com texto. Selecione um trecho no campo abaixo ou reduza o texto a 2.200 caracteres.</small>
 <label>Texto de apoio<textarea id="source" rows="4"></textarea></label>
 <small id="limit"></small>
 <small>Ao gerar, a Groq recebe a disciplina, assunto, objetivos, opções e trecho escolhido. Remova dados pessoais antes de continuar.</small>
 <button id="make" type="button">✦ Gerar rascunho</button>
 <output aria-live="polite" id="note"></output>
 <div id="review" hidden><label>Revise o conteúdo antes de usar<textarea id="draft" rows="10" maxlength="18000"></textarea></label>
 <div class="grid"><button id="apply" type="button">Usar no material</button><button id="append" type="button">Adicionar ao final</button></div></div>
 </section></details>`
  const src=el('source'),draft=el('draft'),make=el('make'),file=el('file')
  const tell=t=>el('note').textContent=t
  const excerpt=()=>src.selectionEnd>src.selectionStart?src.value.slice(src.selectionStart,src.selectionEnd):src.value
  const measure=()=>el('limit').textContent=excerpt().length+' / 2.200 caracteres para envio'
  src.oninput=src.onselect=src.onselectionchange=measure
  measure()
  el('format').onchange=()=>el('count').parentElement.hidden=el('format').value!=='Slides'
  el('format').onchange()
  file.onchange=async()=>{
   const chosen=file.files[0]
   if(!chosen)return
   file.value=''
   if(src.value&& !confirm('Substituir o texto de apoio pelo texto do arquivo?'))return
   make.disabled=file.disabled=src.readOnly=true
   tell('Extraindo o texto neste dispositivo…')
   try{
    const text=await (await import('./studio-import.js')).extract(chosen)
    if(!text)return tell('Nenhum texto encontrado. Cole o texto manualmente.')
    src.value=text.slice(0,60000)
    src.setSelectionRange(0,0)
    measure()
    tell('Texto extraído. Confira o início do documento e selecione o trecho desejado.')
   }catch{tell('Não foi possível ler o arquivo. Use PDF com texto ou DOCX de até 8 MB ou cole o conteúdo.')}
   finally{make.disabled=file.disabled=src.readOnly=false}
  }
  make.onclick=async()=>{
   const field=id=>form.elements.namedItem(id)
   const assunto=field('title').value.trim(),formato=el('format').value,trecho=excerpt()
   if(!assunto)return tell('Preencha o assunto da aula primeiro.')
   if(trecho.length>2200)return tell('Selecione um trecho menor ou reduza o texto de apoio.')
   if(formato==='Adaptação'&&!trecho.trim())return tell('Insira o texto a adaptar.')
   if(draft.value&&!confirm('Substituir o rascunho se a geração for concluída?'))return
   const before=draft.value
   const objetivos=[formats[formato],formato==='Slides'?'Exatamente '+el('count').value+' seções.':'',el('depth').value,el('time').value,el('topic').value,field('content').value.slice(0,1100)].join(' ')
   make.disabled=file.disabled=true
   tell('Preparando '+formato.toLowerCase()+'…')
   try{
    const result=await generate('material',{assunto,disciplina:field('subject').selectedOptions[0]?.textContent,formato,objetivos,publico:el('level').value,trecho})
    if(draft.value!==before)return tell('Sua edição foi preservada. Gere novamente se necessário.')
    draft.value=result
    el('review').hidden=false
    tell('Rascunho pronto. Confira fatos, exemplos e respostas.')
   }catch(e){tell(e.message)}
   finally{make.disabled=file.disabled=false}
  }
  function apply(append){
   if(!draft.value.trim())return tell('O rascunho está vazio.')
   const text=append&&target.value?target.value+'\n\n'+draft.value:draft.value
   if(text.length>target.maxLength)return tell('O material ultrapassa 18 mil caracteres. Reduza o texto.')
   if(!append&&target.value&&!confirm('Substituir o material atual?'))return
   target.value=text
   target.dispatchEvent(new Event('input',{bubbles:true}))
   tell('Material atualizado. Salve a aula para manter a alteração.')
   target.focus()
  }
  el('apply').onclick=()=>apply(false)
  el('append').onclick=()=>apply(true)
 }
}
customElements.define('studio-beta',Studio)
