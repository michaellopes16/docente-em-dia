import {unzipSync,strFromU8} from 'fflate'
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist'
GlobalWorkerOptions.workerSrc=new URL('./studio-worker.mjs',import.meta.url).href
export async function extract(file){
 if(file.size>8*1024*1024)throw Error('Escolha um arquivo de até 8 MB.')
 const data=new Uint8Array(await file.arrayBuffer())
 if(/\.docx$/i.test(file.name)){
  const path='word/document.xml'
  const bytes=unzipSync(data,{filter:f=>f.name===path&&f.originalSize<5000000})[path]
  if(!bytes)throw Error('DOCX inválido ou muito extenso.')
  const xml=new DOMParser().parseFromString(strFromU8(bytes),'application/xml')
  return Array.from(xml.getElementsByTagNameNS('*','p'),p=>p.textContent).join('\n').trim()
 }
 if(!/\.pdf$/i.test(file.name))throw Error('Use PDF ou DOCX.')
 const task=getDocument({data,isEvalSupported:false,useWasm:false})
 try{
  const pdf=await task.promise
  let out=''
  for(let i=1;i<=Math.min(20,pdf.numPages)&&out.length<60000;i++){
   const page=await pdf.getPage(i)
   out+=(await page.getTextContent()).items.map(v=>v.str).join(' ')+'\n'
   page.cleanup()
  }
  return out.trim()
 }finally{await task.destroy()}
}
