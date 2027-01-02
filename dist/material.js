import {generate} from './ai.js'
import {editable,printable} from './reports.js'
// Desative o estúdio sem alterar as aulas ou o gerador tradicional.
const studioBeta=true
if(studioBeta)import('./studio.js').catch(()=>console.warn('Estúdio indisponível'))
export function materialPanel(a,esc){
 return '<details class="material"><summary>✦ Material didático com IA</summary>'+
 (studioBeta?'<studio-beta></studio-beta>':'')+
 '<p>Crie ou adapte um texto. Confira o resultado antes de usar. Salve a aula para guardar a versão editada.</p>'+
 '<div class="ag-pair"><label>Formato<select data-format><option>Apostila</option><option>Slides</option></select></label>'+
 '<label>Público<select data-level><option>Ensino médio</option><option>Ensino técnico</option><option>Ensino superior</option><option>Linguagem simples</option></select></label></div>'+
 '<label>Trecho para adaptar (opcional)<textarea data-source maxlength="2200"></textarea></label>'+
 '<small>O assunto, a disciplina, os objetivos e o trecho serão enviados à Groq. Não inclua dados pessoais.</small>'+
 '<button type="button" class="btn" data-action="makeMaterial">✦ Gerar material</button><p role="status"></p>'+
 '<label>Material editável<textarea rows="10" name="handout" maxlength="18000" placeholder="Use ## antes de cada título de seção.">'+esc(a.handout??'')+'</textarea></label>'+
 '<div class="tools">'+['Word','PDF','PowerPoint'].map(f=>'<button class="btn" type="button" data-action="exportMaterial" data-id="'+f+'">'+f+'</button>').join('')+'</div></details>'
}
export async function material(action,trigger){
 const root=trigger.closest('.material'),form=trigger.form
 const field=root.querySelector('[name=handout]'),status=root.querySelector('[role=status]')
 const assunto=form.elements.namedItem('title').value.trim()
 if(!assunto){status.textContent='Preencha o assunto da aula.';return}
 status.textContent=''
 trigger.disabled=true
 try{
  if(!action){
   if(field.value.trim()&&!confirm('Substituir o material atual por uma nova versão se a geração for concluída?'))return
   const original=field.value
   status.textContent='Preparando material…'
   const output=await generate('material',{assunto,disciplina:form.elements.namedItem('subject').selectedOptions[0]?.textContent,
    objetivos:form.elements.namedItem('content').value.slice(0,1100),publico:root.querySelector('[data-level]').value,
    formato:root.querySelector('[data-format]').value,trecho:root.querySelector('[data-source]').value.slice(0,2200)})
   if(!root.isConnected)return
   if(field.value!==original){status.textContent='Você editou o texto durante a geração. Sua edição foi preservada.';return}
   field.value=output
   status.textContent='Rascunho pronto. Revise e salve a aula para guardar.'
   return
  }
  if(!field.value.trim()){status.textContent='Escreva ou gere o material primeiro.';return}
  const blocks=field.value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>({type:/^#+\s/.test(line)?'section':'text',text:line.replace(/^#+\s+/,'')}))
  const doc=[{type:'title',text:assunto},...blocks]
  if(action==='PDF'){
   const paper=document.createElement('section')
   paper.className='ag-paper rad-report'
   paper.innerHTML=printable(doc)
   document.querySelector('.ag-paper')?.remove()
   document.body.append(paper)
   window.addEventListener('afterprint',()=>paper.remove(),{once:true})
   window.print();return
  }
  const word=action==='Word'
  const blob=word?editable(doc):await (await import('./slides.js')).slides(assunto,blocks)
  const a=document.createElement('a')
  a.href=URL.createObjectURL(blob)
  a.download=assunto.replace(/[^a-zA-Z0-9À-ÿ -]/g,'_')+(word?'.docx':'.pptx')
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000)
 }catch(e){status.textContent=action?'Não foi possível exportar. Confira a conexão e tente novamente.':e.message}
 finally{trigger.disabled=false}
}
