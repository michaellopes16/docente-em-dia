const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
})[char])

export function billingEmail({name,plan,code,renewed,appUrl}){
  const url=new URL('/app.html',appUrl)
  if(url.protocol!=='https:')throw new Error('URL do aplicativo inválida.')
  const appLink=url.href
  if(!renewed)url.searchParams.set('cadastro','1')
  const logo=escapeHtml(new URL('/icon.png',url).href)
  const title=renewed?'Renovação confirmada':'Seu código de acesso'
  const action=renewed?'Abrir o Docente em Dia':'Ativar meu acesso'
  const intro='O pagamento de teste do plano '+plan+' foi confirmado.'
  const details=renewed?'Seu acesso foi prorrogado. Entre na sua conta para continuar.':
    'Use este código com o mesmo e-mail informado no pagamento. Se você já tem uma conta, entre em '+appLink+' e use a opção de resgatar código.'
  const accessBlock=renewed?'':`<div style="margin:22px 0;padding:16px;background:#eef4dc;border:1px solid #d8e1d5;border-radius:8px">
    <div style="font-size:13px;font-weight:bold">Código de acesso</div>
    <div style="margin-top:6px;font:700 17px/1.55 Consolas,monospace;overflow-wrap:anywhere;word-break:break-all">${escapeHtml(code)}</div>
  </div>`
  return {
    subject:'[Teste] Docente em Dia · '+title,
    text:['Olá, '+name+'!',intro,...(renewed?[]:['Código: '+code]),details,action+': '+url.href,'Equipe Docente em Dia'].join('\n\n'),
    html:`<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
<body style="margin:0;background:#f8f8f0;color:#18362d;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f8f8f0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background:#fff;border:1px solid #d8e1d5">
<tr><td style="background:#18362d;padding:16px 24px;color:#fff">
<table role="presentation" cellspacing="0" cellpadding="0"><tr>
<td style="padding-right:12px"><img src="${logo}" width="40" height="40" alt="" style="display:block;border-radius:8px"></td>
<td style="font-size:20px;font-weight:bold;color:#fff">Docente em Dia</td></tr></table>
</td></tr>
<tr><td style="padding:24px;font-size:16px;line-height:1.55">
<p style="margin:0;color:#365c4b;font-size:13px;font-weight:bold">AMBIENTE DE TESTE</p>
<h1 style="font-size:26px;line-height:1.2;margin:8px 0 20px">${title}</h1>
<p>Olá, ${escapeHtml(name)}!</p>
<p>${escapeHtml(intro)}</p>
${accessBlock}
<p>${escapeHtml(details).replace(escapeHtml(appLink),`<a href="${escapeHtml(appLink)}" style="color:#18362d">Docente em Dia</a>`)}</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin-top:20px"><tr><td bgcolor="#d9ef94" style="border-radius:8px">
<a href="${escapeHtml(url.href)}" style="display:inline-block;color:#18362d;padding:14px 20px;font-weight:bold;text-decoration:none">${action}</a>
</td></tr></table>
</td></tr>
<tr><td style="border-top:1px solid #d8e1d5;padding:16px 24px;font-size:13px;color:#365c4b">Equipe Docente em Dia · Da primeira aula à última nota.</td></tr>
</table>
</td></tr></table>
</body></html>`
  }
}
