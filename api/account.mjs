import account from '../netlify/functions/account.mjs'

import {createNeonStore} from '../netlify/lib/neon-store.mjs'

export default {
  fetch(request) {
    if (!process.env.DOCENTE_DEV_DATABASE_URL) {
      return Response.json({error: 'A base de contas de teste ainda não foi configurada.'}, {
        status: 503, headers: {'Cache-Control': 'no-store'}
      })
    }
    return account(request, {ip: request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()},
      () => createNeonStore(process.env.DOCENTE_DEV_DATABASE_URL))
  }
}
