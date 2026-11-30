const nameKey=name=>name.trim().normalize('NFC').toLocaleLowerCase('pt-BR')

function rowsOf(text,separator){
  const rows=[]
  let row=[],cell='',quoted=false
  text=text.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n')
  function next(){row.push(cell);cell=''}
  function line(){next();if(row.some(value=>value.trim()))rows.push(row);row=[]}
  for(let i=0;i<text.length;i++){
    const char=text[i]
    if(char==='"'){
      if(quoted&&text[i+1]==='"'){cell+='"';i++}
      else if(quoted||!cell)quoted=!quoted
      else cell+=char
    }else if(!quoted&&char===separator)next()
    else if(!quoted&&char==='\n')line()
    else cell+=char
  }
  if(quoted)throw new Error('O CSV contém um campo com aspas sem fechamento.')
  line()
  return rows
}

export function readStudentNames(text){
  // Pick the delimiter using the first logical record, respecting quoted names.
  const parsed=[';',',','\t'].map(separator=>rowsOf(text,separator))
  const rows=parsed.reduce((best,next)=>(next[0]?.length??0)>(best[0]?.length??0)?next:best)
  if(!rows.length)throw new Error('O CSV está vazio.')
  const header=rows[0].map(nameKey)
  const column=header.findIndex(value=>['nome','nome do aluno','nome do estudante','nome completo','estudante','aluno','name','student'].includes(value))
  if(column<0&&rows.some(row=>row.length>1))throw new Error('Inclua uma coluna Nome ou Estudante no CSV.')
  const names=(column>=0?rows.slice(1):rows).map(row=>row[Math.max(column,0)]?.trim()).filter(Boolean)
  return validateNames(names)
}

export function readPastedStudentNames(text){
  return validateNames(rowsOf(text,',').flat().map(name=>name.trim()).filter(Boolean))
}

function validateNames(names){
  if(!names.length)throw new Error('Nenhum nome encontrado.')
  if(names.length>2000||names.some(name=>name.length>150||/[\r\n]/.test(name)))throw new Error('Use até 2.000 nomes, com até 150 caracteres por nome.')
  return names
}

export function addStudents(students,names,makeId){
  const seen=new Set(students.map(student=>nameKey(student.name)))
  let added=0
  for(const name of names){
    const key=nameKey(name)
    if(seen.has(key))continue
    seen.add(key)
    students.push({id:makeId(),name,grades:{}})
    added++
  }
  return {added,skipped:names.length-added}
}
