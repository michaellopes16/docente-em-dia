import QRCode from 'qrcode'
import {letters,objectiveRows} from './exam-model.js'

const legacy={
  width:960,height:670,qr:{x:28,y:226,size:215},
  anchors:[[16,16],[944,16],[16,654],[944,654]],
  positions:(index,column)=>[288+Math.floor(index/20)*222+column*30,99+index%20*27],
  columns:20,bubble:9
}
const payload=(exam,version)=>'DOCENTE-SHEET'+version+':'+exam.id+':'+(exam.sheetVersion??'original')

function layout(rows,moduleCount){
  const columns=Math.ceil(rows.length/20)||1
  const rowCount=Math.min(rows.length,20)
  const alternatives=Math.max(2,...rows.map(({q})=>q.alternatives.length))
  const gap=alternatives*24+42
  const width=222+columns*gap
  const height=Math.max(210,70+rowCount*21)
  const size=moduleCount*Math.max(1,Math.floor(152/moduleCount))
  return {
    width,height,qr:{x:22,y:Math.round((height-size)/2),size},
    anchors:[[12,12],[width-12,12],[12,height-12],[width-12,height-12]],
    positions:(index,column)=>[224+Math.floor(index/20)*gap+column*24,52+index%20*21],
    columns:20,bubble:8
  }
}

export function drawAnswerSheet(canvas,exam){
  const rows=objectiveRows(exam.questions)
  const modules=QRCode.create(payload(exam,2),{errorCorrectionLevel:'M'}).modules
  const {width,height,qr,anchors,positions,columns,bubble}=layout(rows,modules.size)
  canvas.width=width
  canvas.height=height
  const c=canvas.getContext('2d')
  c.fillStyle='#fff'; c.fillRect(0,0,width,height)
  c.fillStyle='#000'
  for(const [x,y] of anchors)c.fillRect(x-6,y-6,12,12)
  const step=qr.size/modules.size
  for(let y=0;y<modules.size;y++){
    for(let x=0;x<modules.size;x++)if(modules.get(y,x)){
      const left=Math.round(x*step), top=Math.round(y*step)
      c.fillRect(qr.x+left,qr.y+top,Math.round((x+1)*step)-left,Math.round((y+1)*step)-top)
    }
  }
  c.font='14px sans-serif'; c.textAlign='center'; c.textBaseline='middle'
  rows.forEach(({q:question,number},i)=>{
    const [x,y]=positions(i,0)
    c.fillText(String(number),x-27,y)
    question.alternatives.forEach((_,j)=>{
      const [cx,cy]=positions(i,j)
      c.beginPath();c.arc(cx,cy,bubble,0,2*Math.PI);c.stroke()
      if(i%columns===0)c.fillText(letters[j],cx,cy-25)
    })
  })
}

function projector(location,qr){
  const a=location.topLeftCorner, b=location.topRightCorner
  const c=location.bottomRightCorner, d=location.bottomLeftCorner
  const dx1=b.x-c.x, dx2=d.x-c.x, dx3=a.x-b.x+c.x-d.x
  const dy1=b.y-c.y, dy2=d.y-c.y, dy3=a.y-b.y+c.y-d.y
  const det=dx1*dy2-dx2*dy1
  if(!det)return null
  const g=(dx3*dy2-dx2*dy3)/det, h=(dx1*dy3-dx3*dy1)/det
  return (x,y)=>{
    const u=(x-qr.x)/qr.size, v=(y-qr.y)/qr.size
    const w=1+g*u+h*v
    return [(a.x+(b.x-a.x+g*b.x)*u+(d.x-a.x+h*d.x)*v)/w,
      (a.y+(b.y-a.y+g*b.y)*u+(d.y-a.y+h*d.y)*v)/w]
  }
}

export function readAnswerSheet(image,code,exams){
  const version=code.data.startsWith('DOCENTE-SHEET2:')?2:1
  const current=exams.find(exam=>code.data.startsWith('DOCENTE-SHEET'+version+':'+exam.id+':'))
  const old=current?.previousCards?.find(card=>payload({...card,id:current.id},version)===code.data)
  const exam=current&&(payload(current,version)===code.data?current:old&&{...current,...old,manual:old.manual??[]})
  if(!exam)return {error:'Este cartão pertence a uma prova indisponível ou a uma versão anterior. Confira a prova antes de corrigir.'}
  const rows=objectiveRows(exam.questions)
  const {qr,anchors,positions}=version===1?legacy:layout(rows,QRCode.create(code.data,{errorCorrectionLevel:'M'}).modules.size)
  const project=projector(code.location,qr)
  if(!project)return {error:'Não foi possível alinhar o cartão-resposta.'}
  function ink(x,y,radius){
    let dark=0,total=0
    for(let dy=-radius;dy<=radius;dy+=2){
      for(let dx=-radius;dx<=radius;dx+=2){
        if(dx*dx+dy*dy>radius*radius)continue
        const [px,py]=project(x+dx,y+dy).map(Math.round)
        if(!Number.isFinite(px)||!Number.isFinite(py)||px<0||py<0||px>=image.width||py>=image.height)return null
        const offset=(py*image.width+px)*4
        if(image.data[offset]*.299+image.data[offset+1]*.587+image.data[offset+2]*.114<135)dark++
        total++
      }
    }
    return dark/total
  }
  if(anchors.some(([x,y])=>(ink(x,y,4)??0)<.5)){
    return {error:'Enquadre todo o cartão, incluindo os quatro quadrados pretos. Mantenha a folha plana e a câmera de frente.'}
  }
  const corners=anchors.map(([x,y])=>project(x,y))
  const marks=rows.map(({q},i)=>{
    const ratios=q.alternatives.map((_,j)=>ink(...positions(i,j),version===1?6:5))
    const filled=ratios.map((level,j)=>level>=.65?letters[j]:'').filter(Boolean)
    if(ratios.some(level=>level===null||(level>=.24&&level<.65))||filled.length>1)return '?'
    return filled[0]??'-'
  })
  return {exam,marks,rows,corners:[corners[0],corners[1],corners[3],corners[2]]}
}
