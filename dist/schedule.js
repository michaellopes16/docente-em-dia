export function moveLesson(lessons, from, to) {
  const ordered = [...lessons].sort((a,b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
  const first = ordered.findIndex(lesson => lesson.id === from)
  const last = ordered.findIndex(lesson => lesson.id === to)
  if (first < 0 || last < 0 || first === last) return ordered
  const dates = ordered.map(lesson => lesson.date)
  ordered.splice(last, 0, ordered.splice(first, 1)[0])
  return ordered.map((lesson,i) => ({...lesson,date:dates[i]}))
}

export function average(activities, grades) {
  let points = 0
  let weights = 0
  for (const {id,weight} of activities) {
    const grade = grades[id]
    if (grade === '' || grade === undefined || grade === null) continue
    points += Number(grade) * weight
    weights += weight
  }
  return weights ? (points / weights).toFixed(2) : ''
}
