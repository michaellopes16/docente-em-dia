import {getStore} from '@netlify/blobs'
import {createNeonStore} from './neon-store.mjs'

export function store(){
  if(process.env.DOCENTE_STORAGE!=='neon')return getStore({name:'docente-v1',consistency:'strong'})
  if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL ausente.')
  return createNeonStore(process.env.DATABASE_URL)
}
