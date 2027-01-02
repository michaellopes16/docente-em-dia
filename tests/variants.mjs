import assert from 'node:assert/strict'
import {createVersions,saveVersions,currentVersions,versionExam,letters,objective} from '../src/exam-model.js'
const questions=[...Array.from({length:4},(_,id)=>({id,type:'boolean',alternatives:['V','F'],correct:letters[id%2],points:id+1})),{id:4,type:'open',points:2}]
for(const [q,a] of [[true,false],[false,true],[true,true]]){
 const base={id:'test',title:'Teste',questions:structuredClone(questions)}
 const versions=createVersions(base,[],5,q,a)
 assert.equal(versions.length,5)
 saveVersions(base,versions)
 assert.deepEqual(base.questions,questions)
 assert.equal(currentVersions(base).length,5)
 assert.equal(new Set(versions.map(s=>JSON.stringify(s.order))).size,5)
 for(const spec of versions){
  const exam=versionExam(base,spec)
  assert.equal(exam.questions.some((item,i)=>item.id!==i),q)
  assert.equal(exam.questions.some(item=>item.alternatives?.[0]==='F'),a)
  const rows=base.previousCards.find(c=>c.sheetVersion===spec.version).questions
  exam.questions.filter(objective).forEach((item,i)=>{
   const original=questions[item.id]
   assert.equal(item.alternatives[letters.indexOf(rows[i].correct)],original.alternatives[letters.indexOf(original.correct)])
   assert.equal(rows[i].points,original.points)
  })
 }
 base.questions.reverse()
 assert.equal(currentVersions(base).length,0)
 assert.equal(base.previousCards.length,5)
}
assert.equal(createVersions({title:'Teste',questions:questions.slice(0,1)},[],2,false,true),null)
