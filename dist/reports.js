// A numeração dos formulários não altera os códigos da agenda.
const sections=[
 ['Ensino',1,2,3,4,5],['Pesquisa aplicada',7],['Extensão',8],
 ['Gestão institucional e acadêmica',10],['Comissões e fiscalização',11],
 ['Atividades complementares',6,9,12]
]
const number={1:1,2:2,3:3,4:4,5:5,7:6,8:7,10:8,11:9}
const decimal=n=>n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})
const br=d=>d.split('-').reverse().join('/')
const unique=items=>[...new Set(items.filter(Boolean))].join('; ')
const escape=s=>String(s??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const row=(cells,type='normal')=>({cells,type})
export function scheduleBlock(entries,rit){
 const days=['Segunda','Terça','Quarta','Quinta','Sexta']
 const slots=new Map()
 for(const x of entries){
  if(!x.start||!x.end)continue
  const d=(new Date(x.date+'T12:00Z').getUTCDay()+6)%7
  if(!slots.has(x.start+'–'+x.end))slots.set(x.start+'–'+x.end,Array.from({length:7},()=>new Set()))
  slots.get(x.start+'–'+x.end)[d].add(x.slot)
 }
 if(rit||[...slots.values()].some(a=>a[5].size||a[6].size))days.push('Sábado')
 if([...slots.values()].some(a=>a[6].size))days.push('Domingo')
 const schedule=[row(['Horário',...days],'head')]
 for(const [label,start,end] of [['MANHÃ','00','12'],['TARDE','12','18'],['NOITE','18','24']]){
  const times=[...slots.keys()].sort().filter(t=>t>=start&&t<end)
  schedule.push(row([label],'band'))
  for(const time of times)schedule.push(row([time,...slots.get(time).slice(0,days.length).map(s=>[...s].join('\n'))]))
  if(!times.length)schedule.push(row(['—',...days.map(()=>'')]))
 }
 return {widths:[16,...days.map(()=>84/days.length)],rows:schedule,header:true}
}
export function reportModel(v,entries,groups,loads){
 const rit=v.doc==='RIT',blocks=[]
 const line=(text,type='text')=>blocks.push({text,type})
 const grid=(widths,rows,header=false)=>blocks.push({widths,rows,header})
 const title=(rit?'Relatório':'Plano')+' Individual de Trabalho ('+v.doc+')'
 line(v.institution||'Instituição de ensino','institution')
 line(title.toUpperCase(),'title')
 line('Semestre letivo '+v.semester+'   •   '+br(v.from)+' a '+br(v.to)+'   •   Minuta para conferência','center')
 line('IDENTIFICAÇÃO DO SERVIDOR','section')
 const field=x=>x||'________________________________'
 grid([32,68],[
  row(['Nome',field(v.teacher)]),row(['Campus',field(v.campus)]),row(['Curso ou departamento',field(v.department)]),
  row(['Matrícula SIAPE',field(v.registration)]),row(['E-mail',field(v.email)]),
  row(['Tipo de vínculo',['Efetivo','Substituto','Temporário'].map(x=>(x===v.bond?'[X] ':'[  ] ')+x).join('     ')]),
  row(['Regime de trabalho',v.suggestedRegime?'Não informado · estimativa com 40 h':v.regime==='DE'?'40 h com dedicação exclusiva':v.regime+' h semanais'])
 ],false)
 line(rit?'ATIVIDADES DESENVOLVIDAS NO SEMESTRE LETIVO':'ATIVIDADES DOCENTES','section')
 let total=0
 for(const [heading,...ids] of sections){
  const rows=[]
  let sub=0
  for(const id of ids){
   const [group,...names]=groups[id-1]
   const codes=names.map((_,i)=>id+'.'+(i+1))
   if(id===1)codes.push('1')
   for(const k of codes){
    const list=entries.filter(x=>x.key===k)
    const idx=Number(k.split('.')[1])
    const extra=!number[id]||!idx||(id===2&&idx>2)||(id===10&&idx>8)
    if(!list.length&&!loads.has(k)&&(rit||extra))continue
    const num=extra?'—':number[id]+'.'+idx
    const label=idx?names[idx-1]:'Modalidade a classificar'
    const load=loads.get(k)||0
    sub+=Math.round(load*100)
    const details=unique(list.map(x=>x.detail))
    const origin=v.origins?.get(k)
    const description=group+' · '+label+(origin?' ('+origin+')':'')+(details?'\n'+details:'')
    rows.push(row([num,description,loads.has(k)?decimal(load):'']))
   }
  }
  if(!rows.length&&ids.includes(12))continue
  total+=sub
  if(!rows.length)rows.push(row(['—','Sem atividades registradas','0,00']))
  grid([10,76,14],[row(['Item',heading.toUpperCase(),'CH/sem.'],'head'),...rows,row(['','Subtotal de '+heading.toLowerCase(),decimal(sub/100)],'sum')],true)
 }
 grid([86,14],[row(['CARGA HORÁRIA SEMANAL TOTAL',decimal(total/100)],'head')])
 const missing=entries.filter(x=>!x.start||!x.end).length
 line('Carga horária em horas semanais, considerando '+v.weeks+' semanas e os ajustes do docente.'+(missing?' Registros sem horário: '+missing+'.':'')+(total>(v.regime==='20'?2000:4000)?' Atenção: a soma supera o regime informado.':''),'note')
 if(v.origins?.size)line('Média da agenda = horas registradas divididas pelas semanas letivas. Estimativas de planejamento, atendimento e reuniões precisam de conferência.'+(rit?' O cálculo estimado não comprova a realização da atividade.':''),'note')
 line('QUADRO SEMANAL · '+v.semester,rit?'break':'section')
 line('Distribuição por turno dos horários '+(rit?'realizados':'previstos')+' no período. Cada intervalo aparece uma vez.','note')
 blocks.push(scheduleBlock(entries,rit))
 const unscheduled=entries.filter(x=>!x.start||!x.end)
 if(unscheduled.length)line('Sem horário definido: '+unique(unscheduled.map(x=>br(x.date)+' · '+x.slot)),'note')
 line('OBSERVAÇÕES E COMPROVANTES','section')
 line(v.remarks||'__________________________________________________________________')
 line('Confira a carga horária e reúna os comprovantes aplicáveis antes de registrar o documento no SEI.','note')
 return blocks
}
export function printable(blocks){
 return blocks.map(b=>b.rows?'<table><colgroup>'+b.widths.map(w=>'<col style="width:'+w+'%">').join('')+'</colgroup>'+b.rows.map(({cells,type},i)=>{
  const part=i===0&&b.header?'thead':'tbody'
  return (i===0||i===1&&b.header?'<'+part+'>':'')+'<tr class="'+type+'">'+cells.map(c=>'<td colspan="'+(type==='band'?b.widths.length:1)+'">'+escape(c)+'</td>').join('')+'</tr>'+(i===0&&b.header||i===b.rows.length-1?'</'+part+'>':'')
 }).join('')+'</table>':'<p class="'+b.type+'">'+escape(b.text)+'</p>').join('')
}
// ZIP sem compressão para gerar o DOCX localmente.
function zip(files){
 const encode=s=>new TextEncoder().encode(s),parts=[],index=[]
 const u16=n=>[n&255,n>>>8&255],u32=n=>[...u16(n),...u16(n>>>16)]
 let offset=0
 for(const [name,xml] of Object.entries(files)){
  const path=encode(name),bytes=encode(xml)
  let crc=-1
  for(const byte of bytes){crc^=byte;for(let i=0;i<8;i++)crc=crc>>>1^((crc&1)?0xedb88320:0)}
  const common=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(bytes.length),...u32(bytes.length),...u16(path.length),0,0]
  const header=new Uint8Array([80,75,3,4,...common,...path])
  parts.push(header,bytes)
  index.push(...[80,75,1,2,20,0,...common,...Array(10).fill(0),...u32(offset),...path])
  offset+=header.length+bytes.length
 }
 const size=u16(parts.length/2)
 return new Blob([...parts,new Uint8Array(index),new Uint8Array([80,75,5,6,0,0,0,0,...size,...size,...u32(index.length),...u32(offset),0,0])],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})
}
export function editable(blocks){
 const ns='http://schemas.openxmlformats.org/'
 function para(text,bold=false,center=false,size=21,style=''){
  const runs=String(text).split('\n').map(x=>'<w:t xml:space="preserve">'+escape(x)+'</w:t>').join('<w:br/>')
  return '<w:p><w:pPr>'+style+'<w:spacing w:after="0"/><w:jc w:val="'+(center?'center':'left')+'"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/>'+(bold?'<w:b/>':'')+'<w:sz w:val="'+size+'"/></w:rPr>'+runs+'</w:r></w:p>'
 }
 function block(b){
  if(!b.rows){
   const section=['title','section','break','institution'].includes(b.type)
   return para(b.text,section,section||b.type==='center',b.type==='title'?26:b.type==='note'?18:22,(section?'<w:keepNext/>':'')+(b.type==='break'?'<w:pageBreakBefore/>':''))
  }
  const widths=b.widths.map(w=>Math.round(9900*w/100))
  const borders=['top','bottom','left','right','insideH','insideV'].map(x=>'<w:'+x+' w:val="single" w:sz="5" w:color="444444"/>').join('')
  const margins=['top','left','bottom','right'].map(x=>'<w:'+x+' w:w="65" w:type="dxa"/>').join('')
  return '<w:tbl><w:tblPr><w:tblW w:w="9900" w:type="dxa"/><w:tblBorders>'+borders+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar>'+margins+'</w:tblCellMar></w:tblPr><w:tblGrid>'+widths.map(w=>'<w:gridCol w:w="'+w+'"/>').join('')+'</w:tblGrid>'+
  b.rows.map(({type,cells},i)=>'<w:tr><w:trPr><w:cantSplit/>'+(b.header&&!i?'<w:tblHeader/>':'')+'</w:trPr>'+cells.map((c,j)=>{
   const band=type==='band',dark=type!=='normal'||(!b.header&&j===0)
   return '<w:tc><w:tcPr><w:tcW w:type="dxa" w:w="'+(band?9900:widths[j])+'"/>'+(band?'<w:gridSpan w:val="'+widths.length+'"/>':'')+(dark?'<w:shd w:fill="'+(type==='head'?'D5D5D5':'EFEFEF')+'"/>':'')+'</w:tcPr>'+para(c,dark,band||type==='head'||widths.length>3||widths[j]<1600,widths.length>3?17:20,type==='head'||band?'<w:keepNext/>':'')+'</w:tc>'
  }).join('')+'</w:tr>').join('')+'</w:tbl>'+para('',false,false,8)
 }
 return zip({
  '[Content_Types].xml':'<Types xmlns="'+ns+'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  '_rels/.rels':'<Relationships xmlns="'+ns+'package/2006/relationships"><Relationship Id="rId1" Type="'+ns+'officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml':'<w:document xmlns:w="'+ns+'wordprocessingml/2006/main"><w:body>'+blocks.map(block).join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="900" w:bottom="900" w:left="1000" w:right="1000"/></w:sectPr></w:body></w:document>'
 })
}

// A planilha do IFCE de 40h usa ROUNDUP. Para 20h adotamos a parte
// inteira do exemplo do anexo II, ajustável na conferência do docente.
export function teachingHours(regime,base){
 const part=regime==='20'
 const weekly=Math.min(20,Math.max(0,base))
 const support=part?Math.min(2,Math.floor(weekly/5)):Math.ceil(weekly/5)
 return {'2.1':part?Math.min(4,weekly*.8):Math.max(0,Math.min(14,weekly-support)),'2.2':support,'3.1':2}
}
