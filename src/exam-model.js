export const letters='ABCDE'
export const questionTypes={choice:'Múltipla escolha',boolean:'Verdadeiro ou falso',open:'Aberta',matching:'Associação de pares',ordering:'Ordenação'}
export const objective=q=>!q.type||q.type==='choice'||q.type==='boolean'||(q.type==='matching'&&Array.isArray(q.alternatives)&&q.alternatives.length>=2&&/^[A-E]$/.test(q.correct??''))
export function matchingChoices(pairs){
  if(pairs.length<2)return {alternatives:[],correct:''}
  const indexes=pairs.map((_,i)=>i)
  const rightOrder=[...indexes.slice(1),indexes[0]]
  const key=rightOrder
  const orders=[key,...indexes.slice(1).map(i=>[...key.slice(i),...key.slice(0,i)])]
  for(let i=1;i<key.length;i++){
    const swap=[...key]
    ;[swap[0],swap[i]]=[swap[i],swap[0]]
    if(!orders.some(order=>order.every((value,j)=>value===swap[j])))orders.push(swap)
  }
  const selected=orders.slice(0,4)
  const correctIndex=pairs.flat().join('|').split('').reduce((sum,char)=>sum+char.charCodeAt(0),0)%selected.length
  selected.splice(correctIndex,0,selected.shift())
  return {correct:letters[correctIndex],alternatives:selected.map(order=>order.map(index=>index+1).join(' – '))}
}

export const objectiveRows=questions=>questions.flatMap((q,index)=>objective(q)?[{q,number:q.number??index+1}]:[])
export const validPoints=value=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=100&&Math.abs(value*100-Math.round(value*100))<1e-8
export const pointsOf=q=>validPoints(q.points)?q.points:1
export const manualRows=questions=>questions.flatMap((q,i)=>objective(q)?[]:[{number:i+1,points:pointsOf(q)}])
export const sumPoints=values=>values.reduce((sum,value)=>sum+Math.round(value*100),0)/100
export function gradeExam(key,answers,manual){
  const rows=scoreAnswer(key.answers,answers).map((row,i)=>({
    ...row,number:key.numbers?.[i]??i+1,points:key.points?.[i]??1
  }))
  const pending=rows.filter(row=>row.marked==='?').map(row=>row.number)
  const manualPending=(key.manual??[]).filter(row=>!Object.hasOwn(manual,row.number))
  return {rows,pending,manualPending,
    earned:sumPoints([...rows.filter(row=>row.right).map(row=>row.points),...Object.values(manual)]),
    maximum:sumPoints([...rows.map(row=>row.points),...(key.manual??[]).map(row=>row.points)]),
    complete:answers.length===rows.length&&!pending.length&&!manualPending.length}
}

export function encodeKey(exam){
  const rows=objectiveRows(exam.questions)
  return 'DOCENTE1:'+JSON.stringify({t:exam.title,k:rows.map(({q})=>q.correct).join(''),n:rows.map(r=>r.number),p:rows.map(({q})=>pointsOf(q)),m:manualRows(exam.questions).map(r=>[r.number,r.points])})
}
export function decodeKey(raw){
  if(typeof raw!=='string'||raw.length>1800||!raw.startsWith('DOCENTE1:'))return null
  try {
    const {t,k,n,p,m}=JSON.parse(raw.slice(9))
    if(typeof t==='string'&&t.length>0&&t.length<=100&&typeof k==='string'&&/^[A-E]{0,60}$/.test(k)&&(k.length>0||(Array.isArray(m)&&m.length>0)))return {title:t,answers:k,numbers:Array.isArray(n)&&n.length===k.length&&n.every((i,j)=>Number.isInteger(i)&&i>=1&&i<=60&&(j===0||n[j-1]<i))?n:undefined,
      points:Array.isArray(p)&&p.length===k.length&&p.every(validPoints)?p:undefined,
      manual:Array.isArray(m)&&m.length<=60&&m.every(row=>Array.isArray(row)&&Number.isInteger(row[0])&&row[0]>=1&&row[0]<=60&&validPoints(row[1]))?
        m.map(([number,points])=>({number,points})):undefined}
  } catch {}
  return null
}
export function scoreAnswer(key,answers){
  return Array.from(key,(correct,i)=>({correct,marked:answers[i]==='-'?'':answers[i]||'',right:answers[i]===correct}))
}

export function syncExamQuestions(exam,bank){
  const current=exam.questions.map(q=>{
    const original=bank.get(q.id)
    if(!original)return q
    const question=q.alternativeOrder&&objective(original)?reorderAlternatives(original,q.alternativeOrder):original
    return q.points===undefined?question:{...question,points:q.points}
  })
  if(current.every((q,i)=>JSON.stringify(q)===JSON.stringify(exam.questions[i])))return false
  keepPreviousCard(exam,current)
  exam.questions=structuredClone(current)
  return true
}

export function keepPreviousCard(exam,next){
  const previousRows=objectiveRows(exam.questions)
  const nextRows=objectiveRows(next)
  if(previousRows.length===nextRows.length&&nextRows.every(({q,number},i)=>{
    const old=previousRows[i]
    return number===old.number&&q.id===old.q.id&&q.correct===old.q.correct&&q.alternatives.length===old.q.alternatives.length&&pointsOf(q)===pointsOf(old.q)
  })&&JSON.stringify(manualRows(exam.questions))===JSON.stringify(manualRows(next)))return
  if(previousRows.length)(exam.previousCards??=[]).push({
    sheetVersion:exam.sheetVersion,manual:manualRows(exam.questions),
    questions:previousRows.map(({q,number})=>({number,correct:q.correct,points:pointsOf(q),alternatives:Array(q.alternatives.length).fill('')}))
  })
  exam.sheetVersion=crypto.randomUUID()
}


function shuffledIndexes(length,force=true){
  const indexes=Array.from({length},(_,i)=>i)
  for(let i=length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[indexes[i],indexes[j]]=[indexes[j],indexes[i]]
  }
  if(force&&length>1&&indexes.every((value,i)=>value===i))indexes.push(indexes.shift())
  return indexes
}

function reorderAlternatives(question,order){
  const available=order.filter(i=>i<question.alternatives.length)
  for(const i of question.alternatives.keys())if(!available.includes(i))available.push(i)
  return {...question,alternativeOrder:available,alternatives:available.map(i=>question.alternatives[i]),
    correct:letters[available.indexOf(letters.indexOf(question.correct))]}
}

const arrangement=questions=>JSON.stringify(questions.map(q=>[
  q.id,q.alternativeOrder??(q.alternatives??[]).map((_,i)=>i)
]))

// A forma da prova identifica mudanças que exigem novo cartão.
export const examShape=exam=>JSON.stringify(exam.questions.map(q=>[
 q.id,q.type,pointsOf(q),objective(q)?q.correct:null,q.alternatives?.length,q.alternativeOrder
]))
export function versionExam(base,spec){
 const questions=spec.order.map(([i,order])=>order?reorderAlternatives(base.questions[i],order):base.questions[i])
 return {...base,questions,sheetVersion:spec.version,title:base.title.slice(0,80)+' · Versão '+spec.number}
}
export function currentVersions(base){
 return base.versionShape===examShape(base)?base.versions??[]:[]
}
export function createVersions(base,legacy,count,mixQuestions,mixAnswers){
 const saved=currentVersions(base)
 const used=new Set([base,...legacy,...saved.map(v=>versionExam(base,v))].map(e=>arrangement(e.questions)))
 const result=[]
 const indexes=base.questions.map((_,i)=>i)
 if(!Number.isInteger(count)||count<1||count>20)return null
 for(let attempt=0;attempt<Math.max(120,count*50)&&result.length<count;attempt++){
  const order=(mixQuestions?shuffledIndexes(indexes.length):indexes).map(i=>{
   const q=base.questions[i]
   return mixAnswers&&objective(q)&&q.alternatives.length>1?[i,shuffledIndexes(q.alternatives.length,false)]:[i]
  })
  if(mixAnswers&&!order.some(([,a])=>a?.some((v,i)=>v!==i)))continue
  const spec={number:(base.versionCounter||0)+result.length+1,order,version:crypto.randomUUID(),mixQuestions,mixAnswers}
  const exam=versionExam(base,spec)
  const signature=arrangement(exam.questions)
  if(used.has(signature))continue
  used.add(signature)
  result.push(spec)
 }
 return result.length===count?result:null
}
export function saveVersions(base,created){
 const saved=currentVersions(base)
 base.versions=[...saved,...created]
 base.versionShape=examShape(base)
 base.versionCounter=created.at(-1).number
 // O leitor reconhece cartões históricos pelo par id da prova + versão.
 for(const spec of created){
  const exam=versionExam(base,spec),rows=objectiveRows(exam.questions)
  if(rows.length)(base.previousCards??=[]).push({
   title:exam.title,sheetVersion:spec.version,manual:manualRows(exam.questions),
   questions:rows.map(({q,number})=>({number,correct:q.correct,points:pointsOf(q),alternatives:Array(q.alternatives.length).fill('')}))
  })
 }
}
