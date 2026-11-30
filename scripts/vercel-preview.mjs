import {cp,readFile,rm,writeFile} from 'node:fs/promises'

const output='.vercel-preview'
await rm(output,{recursive:true,force:true})
await cp('dist',output,{recursive:true})
const page=output+'/app.html'
const html=await readFile(page,'utf8')
if(!html.includes('<head>'))throw new Error('Cabeçalho do aplicativo não encontrado.')
await writeFile(page,html.replace('<head>','<head><meta name="docente-validation" content="local">'))
