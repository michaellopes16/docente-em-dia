export async function generate(kind,context){
  let response
  try{
    response=await fetch('/.netlify/functions/account?action=generate-ai',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({kind,context})
    })
  }catch{
    throw new Error('Sem conexão com o serviço de IA. Tente novamente.')
  }
  const result=await response.json().catch(()=>null)
  if(!response.ok||!result?.output){
    throw new Error(result?.error??(response.status===401?
      'Entre na sua conta para usar a IA.':'Não foi possível gerar conteúdo agora. Tente novamente.'))
  }
  return result.output
}

export function generateLessonIdeas({disciplina,assunto,objetivos}){
  return generate('lesson',{disciplina,assunto,objetivos:objetivos?.slice(0,1800)})
}

export function generateQuestion({assunto,dificuldade,disciplina}){
  return generate('question',{assunto,dificuldade,disciplina})
}
