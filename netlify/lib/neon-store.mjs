import { randomUUID } from 'node:crypto'
import { neon } from '@neondatabase/serverless'

export function createNeonStore(url) {
  return createPostgresStore(neon(url))
}

export function createPostgresStore(sql) {
  const getWithMetadata=async key=>{
    const [row]=await sql`SELECT data, etag FROM docente_store WHERE key = ${key}`
    return row??null
  }

  return {
    getWithMetadata,
    async get(key){return (await getWithMetadata(key))?.data??null},
    async setJSON(key,data,{onlyIfMatch,onlyIfNew}={}){
      const json=JSON.stringify(data)
      const etag=randomUUID()
      let rows
      if(onlyIfMatch!==undefined){
        rows=await sql`UPDATE docente_store SET data = ${json}::jsonb, etag = ${etag}
          WHERE key = ${key} AND etag = ${onlyIfMatch} RETURNING etag`
      }else if(onlyIfNew){
        rows=await sql`INSERT INTO docente_store (key,data,etag) VALUES (${key},${json}::jsonb,${etag})
          ON CONFLICT (key) DO NOTHING RETURNING etag`
      }else{
        rows=await sql`INSERT INTO docente_store (key,data,etag) VALUES (${key},${json}::jsonb,${etag})
          ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, etag = EXCLUDED.etag RETURNING etag`
      }
      return rows.length?{modified:true,etag:rows[0].etag}:{modified:false}
    },
    async delete(key){await sql`DELETE FROM docente_store WHERE key = ${key}`},
    async list({prefix=''}={}){
      const blobs=await sql`SELECT key, etag FROM docente_store WHERE starts_with(key,${prefix}) ORDER BY key`
      return {blobs}
    }
  }
}
