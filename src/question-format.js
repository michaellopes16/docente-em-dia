import {Marked} from 'marked'
import DOMPurify from 'dompurify'
import katex from 'katex'

const markdown=new Marked({gfm:true,breaks:true})
markdown.use({extensions:[{
  name:'equation',level:'inline',
  start:source=>source.indexOf('$'),
  tokenizer(source){
    const match=/^\$\$([^$]+)\$\$|^\$([^$\n]+)\$/.exec(source)
    if(match)return {type:'equation',raw:match[0],text:match[1]??match[2],display:!!match[1]}
  },
  renderer(token){
    const marker=document.createElement('span')
    marker.dataset.equation=token.display?'block':'inline'
    marker.textContent=token.text
    return marker.outerHTML
  }
}]})

export function cleanRich(html){
  return DOMPurify.sanitize(html,{
    ALLOWED_TAGS:['p','div','br','b','strong','i','em','u','s','strike','ul','ol','li','blockquote','h2','h3','span','pre','code','sub','sup'],
    ALLOWED_ATTR:['data-equation'],ALLOW_DATA_ATTR:false
  })
}

export function editableQuestion(text,rich){
  if(rich==='html')return cleanRich(text??'')
  if(rich)return cleanRich(markdown.parse(text??''))
  const plain=document.createElement('div')
  plain.textContent=text??''
  return plain.innerHTML.replace(/\n/g,'<br>')
}

export function formatQuestion(text,rich){
  const view=document.createElement('template')
  view.innerHTML=editableQuestion(text,rich)
  for(const equation of view.content.querySelectorAll('[data-equation]')){
    const result=katex.renderToString(equation.textContent,{
      output:'mathml',displayMode:equation.dataset.equation==='block',throwOnError:false,trust:false,maxSize:10,maxExpand:100
    })
    equation.innerHTML=DOMPurify.sanitize(result,{USE_PROFILES:{mathMl:true}})
  }
  return view.innerHTML
}

export function validQuestionImage(source){
  if(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(source)&&source.length<=110000)return source
  try {const url=new URL(source);return url.protocol==='https:'?url.href:''}
  catch{return ''}
}

export async function compressQuestionImage(file,{transparent=false}={}){
  if(file.size>15_000_000)throw new Error('Escolha uma imagem de até 15 MB.')
  const image=await createImageBitmap(file)
  try {
    const canvas=document.createElement('canvas')
    const scale=Math.min(1,1000/Math.max(image.width,image.height))
    canvas.width=Math.max(1,Math.round(image.width*scale))
    canvas.height=Math.max(1,Math.round(image.height*scale))
    const context=canvas.getContext('2d')
    if(!transparent){
      context.fillStyle='#fff'
      context.fillRect(0,0,canvas.width,canvas.height)
    }
    context.drawImage(image,0,0,canvas.width,canvas.height)
    if(transparent){
      const png=validQuestionImage(canvas.toDataURL('image/png'))
      if(png)return png
    }
    for(const quality of [.83,.66,.48,.32]){
      const source=validQuestionImage(canvas.toDataURL(transparent?'image/webp':'image/jpeg',quality))
      if(source)return source
    }
    throw new Error('A imagem ficou grande demais. Tente uma imagem menor ou use um link HTTPS.')
  } finally {image.close()}
}

export function formatLessonIdeas(text){
  const html=markdown.parse(text)
  return DOMPurify.sanitize(html,{
    ALLOWED_TAGS:['h1','h2','h3','h4','h5','h6','p','br','strong','em','b','i','s','ol','ul','li','blockquote','pre','code','hr'],
    ALLOWED_ATTR:['start'],ALLOW_DATA_ATTR:false,ALLOW_ARIA_ATTR:false
  })
}
