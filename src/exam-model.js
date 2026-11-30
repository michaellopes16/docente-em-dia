export const letters='ABCDE'
export const questionTypes={choice:'Múltipla escolha',boolean:'Verdadeiro ou falso',open:'Aberta',matching:'Associação de pares',ordering:'Ordenação'}
export const objective=q=>!q.type||q.type==='choice'||q.type==='boolean'
export const objectiveRows=questions=>questions.flatMap((q,index)=>objective(q)?[{q,number:q.number??index+1}]:[])
export function encodeKey(exam){
  const rows=objectiveRows(exam.questions)
  return 'DOCENTE1:'+JSON.stringify({t:exam.title,k:rows.map(({q})=>q.correct).join(''),n:rows.map(r=>r.number)})
}
export function decodeKey(raw){
  if(typeof raw!=='string'||raw.length>1800||!raw.startsWith('DOCENTE1:'))return null
  try {
    const {t,k,n}=JSON.parse(raw.slice(9))
    if(typeof t==='string'&&t.length>0&&t.length<=100&&typeof k==='string'&&/^[A-E]{1,60}$/.test(k))return {title:t,answers:k,numbers:Array.isArray(n)&&n.length===k.length&&n.every((i,j)=>Number.isInteger(i)&&i>=1&&i<=60&&(j===0||n[j-1]<i))?n:undefined}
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
    return q.alternativeOrder&&objective(original)?reorderAlternatives(original,q.alternativeOrder):original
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
    return number===old.number&&q.id===old.q.id&&q.correct===old.q.correct&&q.alternatives.length===old.q.alternatives.length
  }))return
  if(previousRows.length)(exam.previousCards??=[]).push({
    sheetVersion:exam.sheetVersion,
    questions:previousRows.map(({q,number})=>({number,correct:q.correct,alternatives:Array(q.alternatives.length).fill('')}))
  })
  exam.sheetVersion=crypto.randomUUID()
}


function shuffledIndexes(length){
  const indexes=Array.from({length},(_,i)=>i)
  for(let i=length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1))
    ;[indexes[i],indexes[j]]=[indexes[j],indexes[i]]
  }
  if(length>1&&indexes.every((value,i)=>value===i))indexes.push(indexes.shift())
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

export function generateVariant(original,related){
  const used=new Set([original,...related].map(exam=>arrangement(exam.questions)))
  for(let attempt=0;attempt<80;attempt++){
    const questions=shuffledIndexes(original.questions.length).map(index=>{
      const q=original.questions[index]
      return objective(q)?reorderAlternatives(q,shuffledIndexes(q.alternatives.length)):q
    })
    if(used.has(arrangement(questions)))continue
    const {previousCards, ...copy}=structuredClone(original)
    return {...copy,id:crypto.randomUUID(),sheetVersion:crypto.randomUUID(),variantOf:original.id,questions}
  }
  return null
}
