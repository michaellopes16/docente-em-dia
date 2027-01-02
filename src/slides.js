import pptxgen from 'pptxgenjs'
export async function slides(title,blocks){
 const deck=new pptxgen()
 deck.layout='LAYOUT_WIDE'
 deck.author='Docente em Dia'
 deck.title=title
 let count=0;function page(heading,body,cover=false){
  const slide=deck.addSlide(),ink=cover?'FFFFFF':'163D32'
  slide.background={color:cover?'123C30':'F7F8F2'}
  const text=(str,y,h,fontSize,bold=false,color=ink)=>slide.addText(str,{x:.88,y,w:11.5,h,fontFace:'Aptos',fontSize,bold,color,fit:'shrink',margin:0,breakLine:false,valign:'middle'})
  text(cover?'DOCENTE EM DIA':title,.45,.5,15,true,cover?'DAEEA9':'427257')
  text(heading,cover?2:1.1,cover?3.2:1.4,cover?42:32,true)
  if(body)text(body,2.65,3.9,23)
  slide.addShape(deck.ShapeType.rect,{x:.88,y:6.93,w:1.4,h:.09,fill:{color:'9ACA61'},line:{transparency:100}})
  slide.addText(String(++count),{x:11.7,y:6.72,w:.7,h:.4,fontSize:12,color:ink,align:'right'})
 }
 page(title,'',true)
 let heading='Introdução',lines=[]
 function flush(){if(lines.length)page(heading,lines.join('\n\n'));lines=[]}
 for(const b of blocks){
  if(b.type==='section'){flush();heading=b.text;continue}
  for(const chunk of b.text.match(/.{1,230}(?:\s|$)|.{1,230}/gu)||[]){
   if(lines.length>=4||lines.join('').length+chunk.length>470)flush()
   lines.push(chunk.trim())
  }
 }
 flush()
 return deck.write({outputType:'blob'})
}
