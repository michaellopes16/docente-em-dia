import {mkdir,writeFile} from 'node:fs/promises'
import {dirname} from 'node:path'

const [output,fingerprint]=process.argv.slice(2)
if(!output||!/^([\dA-F]{2}:){31}[\dA-F]{2}$/i.test(fingerprint??'')){
  console.error('Uso: node digital-asset-links.mjs <arquivo> <SHA-256 do certificado do Google Play>')
  process.exit(1)
}
await mkdir(dirname(output),{recursive:true})
await writeFile(output,JSON.stringify([{
  relation:['delegate_permission/common.handle_all_urls'],
  target:{namespace:'android_app',package_name:'br.com.docenteemdia.app',sha256_cert_fingerprints:[fingerprint.toUpperCase()]}
}],null,2)+'\n')
