export function addValidationExam(workspace){
  if(workspace.validationExamV1)return
  const subject='demo-mvc'
  const examples=[
    ['MVC','Qual camada apresenta os dados ao usuário?',['Modelo','Visão','Controlador','DAO'],'B'],
    ['MVC','Qual camada recebe a ação do usuário e coordena a resposta?',['Controlador','Visão','Banco de dados','Classe de teste'],'A'],
    ['DAO','Qual é a responsabilidade típica de um DAO?',['Estilizar a tela','Criar janelas','Acessar e persistir dados','Receber cliques'],'C'],
    ['Encapsulamento','Qual prática ajuda a proteger o estado de um objeto?',['Expor todos os atributos','Retirar todos os métodos','Usar apenas atributos estáticos','Manter atributos privados e validar alterações'],'D'],
    ['Java','Uma classe Java pode implementar mais de uma interface.',['Verdadeiro','Falso'],'A']
  ]
  const questions=examples.map(([topic,prompt,alternatives,correct],i)=>({
    id:'demo-mvc-q'+(i+1),subject,topic,prompt,alternatives,correct,type:i===4?'boolean':'choice'
  }))
  questions.push({id:'demo-mvc-q6',subject,topic:'MVC',type:'open',prompt:'Explique como Visão, Controlador e Modelo colaboram no cadastro de um aluno.',reference:'A Visão coleta os dados. O Controlador recebe a ação e coordena o cadastro. O Modelo aplica as regras e representa os dados.',lines:4})
  if(!workspace.subjects.some(item=>item.id===subject))workspace.subjects.unshift({id:subject,name:'Java · Validação',group:'Turma de demonstração'})
  ;(workspace.questionBank??=[]).push(...questions)
  ;(workspace.exams??=[]).push({
    id:'demo-mvc-prova',subject,title:'Prova de validação · Java e MVC',
    instructions:'Para testar a correção, marque B, A, C, D e A nas questões 1 a 5. Elas valem 7 pontos no total. A questão 6 vale 3 pontos e é discursiva.',
    header:{institution:'Ambiente de demonstração'},sheetPlacement:'end',questions:structuredClone(questions)
  })
  workspace.exams.at(-1).questions.forEach((question,i)=>{question.points=[1,1,2,2,1,3][i]})
  workspace.validationExamV1=true
}
