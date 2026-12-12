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
    return [{grade,weight:Number.isFinite(factor)&&factor>0?factor:1}]
  })
  if(!entries.length)return ''
  const weighted=gradeCalculations[mode].weighted
  const sum=entries.reduce((total,{grade,weight})=>total+grade*(weighted?weight:1),0)
  switch(mode){
    case 'weightedAverage': return (sum/entries.reduce((total,{weight})=>total+weight,0)).toFixed(2)
    case 'average': return (sum/entries.length).toFixed(2)
    case 'highest': return Math.max(...entries.map(({grade})=>grade)).toFixed(2)
    case 'lowest': return Math.min(...entries.map(({grade})=>grade)).toFixed(2)
    default: return sum.toFixed(2)
  }
}

export function average(activities, grades) {
  return calculateGrade({activities}, grades)
}
