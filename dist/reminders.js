const encoder=new TextEncoder()
const escapeValue=value=>String(value??'').replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[;,]/g,'\\$&')

function fold(line){
  const parts=[]
  let part='',bytes=0
  for(const char of line){
    const size=encoder.encode(char).length
    if(bytes+size>75){parts.push(part);part=' ';bytes=1}
    part+=char
    bytes+=size
  }
  return [...parts,part].join('\r\n')
}

export function lessonCalendar(lessons,subjectName,scope,now=new Date()){
  const stamp=now.toISOString().replace(/[-:]|\.\d{3}/g,'')
  const events=lessons.flatMap(lesson=>[
    'BEGIN:VEVENT','UID:'+escapeValue(scope+'-'+lesson.id)+'@docente-em-dia',
    'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+lesson.date.replaceAll('-',''),
    'SUMMARY:'+escapeValue(lesson.title),'DESCRIPTION:'+escapeValue(subjectName(lesson.subject)),
    'BEGIN:VALARM','ACTION:DISPLAY','TRIGGER:-PT15H',
    'DESCRIPTION:'+escapeValue('Amanhã: '+lesson.title),'END:VALARM','END:VEVENT'
  ])
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Docente em Dia//Lembretes//PT-BR',...events,'END:VCALENDAR',''].map(fold).join('\r\n')
}
