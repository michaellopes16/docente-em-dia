export function moveLesson(lessons, from, to) {
  const ordered = [...lessons].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const first = ordered.findIndex(lesson => lesson.id === from)
  const last = ordered.findIndex(lesson => lesson.id === to)
  if (first < 0 || last < 0 || first === last) return ordered
  const dates = ordered.map(lesson => lesson.date)
  ordered.splice(last, 0, ordered.splice(first, 1)[0])
  return ordered.map((lesson,i) => ({...lesson,date:dates[i]}))
}

export const gradeCalculations = {
  weightedAverage: {label:'Média ponderada', weighted:true},
  average: {label:'Média simples'},
  sum: {label:'Soma'},
  weightedSum: {label:'Soma ponderada', weighted:true},
  highest: {label:'Maior nota'},
  lowest: {label:'Menor nota'}
}

export function gradeCalculation(sheet) {
  return Object.hasOwn(gradeCalculations,sheet.calculation)?sheet.calculation:'weightedAverage'
}

export function calculateGrade(sheet, grades) {
  const mode=gradeCalculation(sheet)
  const entries=sheet.activities.flatMap(({id,weight})=>{
    const value=grades[id]
    if((typeof value!=='number'&&typeof value!=='string')||String(value).trim()==='')return []
    const grade=Number(value)
    if(!Number.isFinite(grade))return []
    const factor=Number(weight)
    return [{grade:Math.max(0,Math.min(10,grade)),weight:Number.isFinite(factor)&&factor>0?Math.min(1000,factor):1}]
  })
  if(!entries.length)return ''
  const weighted=gradeCalculations[mode].weighted
  const sum=entries.reduce((total,{grade,weight})=>total+grade*(weighted?weight:1),0)
  const format=value=>Math.min(10,value).toFixed(2)
  switch(mode){
    case 'weightedAverage': return format(sum/entries.reduce((total,{weight})=>total+weight,0))
    case 'average': return format(sum/entries.length)
    case 'highest': return format(Math.max(...entries.map(({grade})=>grade)))
    case 'lowest': return format(Math.min(...entries.map(({grade})=>grade)))
    default: return format(sum)
  }
}

export function average(activities, grades) {
  return calculateGrade({activities}, grades)
}
