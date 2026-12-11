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
  const {qr,anchors,positions,bubble}=version===1?legacy:layout(rows,QRCode.create(code.data,{errorCorrectionLevel:'M'}).modules.size)
  let project=projector(code.location,qr)
  if(!project)return {error:'Não foi possível alinhar o cartão-resposta.'}
  function luminance(x,y){
    const [px,py]=project(x,y).map(Math.round)
    if(!(px>=0&&py>=0&&px<image.width&&py<image.height))return NaN
    const offset=(py*image.width+px)*4
    return image.data[offset]*.299+image.data[offset+1]*.587+image.data[offset+2]*.114
  }
  function disk(x,y,radius){
    const samples=[]
    for(let dy=-radius;dy<=radius;dy+=2){
      for(let dx=-radius;dx<=radius;dx+=2){
        if(dx*dx+dy*dy<=radius*radius)samples.push(luminance(x+dx,y+dy))
      }
    }
    return samples
  }
  function contrast(x,y,radius,backgroundRadius){
    const core=disk(x,y,radius)
    const paper=Array.from({length:12},(_,i)=>{
      const angle=i*Math.PI/6
      return luminance(x+backgroundRadius*Math.cos(angle),y+backgroundRadius*Math.sin(angle))
    }).filter(Number.isFinite).sort((a,b)=>a-b)
    if(core.some(value=>!Number.isFinite(value))||paper.length<5)return null
    const background=paper[Math.floor(paper.length*.65)]
    return core.filter(value=>background-value>=Math.max(18,background*.20)).length/core.length
  }
  // The QR provides a coarse projection. Refine it with the printed squares
  // so small errors at the QR do not move the sampling area off distant bubbles.
  function findAnchor(x,y){
    const offsets=[0,-3,3,-6,6,-9,9,-12,12,-15,15]
    let best=null
    for(const dx of offsets){
      for(const dy of offsets){
        const fill=contrast(x+dx,y+dy,4,9)??0
        if(fill<.8)continue
        const edge=contrast(x+dx,y+dy,6,10)??0
        const score=fill+edge*.35-Math.hypot(dx,dy)*.012
        if(!best||score>best.score)best={x:x+dx,y:y+dy,score}
      }
    }
    return best?project(best.x,best.y):null
  }
  const corners=anchors.map(([x,y])=>findAnchor(x,y))
  if(corners.some(point=>!point)){
    return {error:'Mostre os quatro quadrados pretos e mantenha a folha plana.'}
  }
  const [topLeftCorner,topRightCorner,bottomLeftCorner,bottomRightCorner]=corners.map(([x,y])=>({x,y}))
  const [left,top]=anchors[0]
  const [right,bottom]=anchors[3]
  const align=projector({topLeftCorner,topRightCorner,bottomRightCorner,bottomLeftCorner},{x:0,y:0,size:1})
  if(!align)return {error:'Não foi possível alinhar o cartão-resposta.'}
  project=(x,y)=>align((x-left)/(right-left),(y-top)/(bottom-top))
  const bubbles=[]
  const marks=rows.map(({q,number},i)=>{
    const options=q.alternatives.map((_,j)=>{
      const [x,y]=positions(i,j)
      const center=project(x,y)
      const edge=project(x+bubble,y)
      const radius=Math.hypot(edge[0]-center[0],edge[1]-center[1])
      return {center,radius,letter:letters[j],number,ink:contrast(x,y,bubble-3,bubble+3)}
    })
    const filled=options.filter(option=>option.ink>=.57)
    const uncertain=options.some(option=>option.ink===null||(option.ink>=.23&&option.ink<.57))
    const mark=uncertain||filled.length>1?'?':filled[0]?.letter??'-'
    for(const option of options){
      const state=option.letter===mark?'marked':mark==='?'&&(option.ink===null||option.ink>=.23)?'uncertain':'empty'
      bubbles.push({...option,state})
    }
    return mark
  })
  return {exam,marks,rows,bubbles,corners:[corners[0],corners[1],corners[3],corners[2]]}
}
