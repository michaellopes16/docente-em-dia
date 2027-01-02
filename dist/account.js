import {professionalFields} from './profile.js'
const endpoint='/.netlify/functions/account'
export function createAccount({load,read,render,notify,esc}) {
  const enabled=!document.querySelector('meta[name=docente-validation]')&&!location.hostname.endsWith('.chatgpt.site')
  let user=null, access=null, admin=false, status='checking', mode=new URLSearchParams(location.search).has('cadastro')?'register':'login', revision=null
  let resetToken=new URLSearchParams(location.hash.slice(1)).get('redefinir')
  if(resetToken){
    mode='reset'
    history.replaceState(history.state,'',location.pathname+location.search)
  }
  let pending=Promise.resolve(), conflict=false, failed=false

  async function api(method='GET',action='',body) {
    const response=await fetch(endpoint+(action?'?action='+action:''),{
      method,cache:'no-store',
      ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)})
    })
    if(response.status===401&&method==='GET'&&!action)return {user:null}
    const result=await response.json().catch(()=>({}))
    if(!response.ok)throw Object.assign(new Error(result.error||'Serviço indisponível. Tente novamente.'),{status:response.status})
    return result
  }
  async function refresh(initialProfile){
    const account=await api()
    lastSaved=account.data?JSON.stringify(account.data):null
    syncNotice()
    user=account.user
    access=account.access??null
    admin=!!account.admin
    revision=account.revision??null
    conflict=false
    failed=false
    status=user?'ready':'signedOut'
    if(resetToken)status='signedOut'
    if(user)load(account.data)
    if(user&&initialProfile)read().profile={...initialProfile,...read().profile}
    render()
    if(user&&access?.active&&(!account.data||initialProfile))await save()
  }
  let queued=null,lastSaved=null,inFlight=0
  function syncNotice(message='',retry=false){
    document.querySelector('#syncNotice')?.remove()
    if(!message)return
    const bar=document.createElement('div')
    bar.id='syncNotice'
    bar.setAttribute('role','alert')
    bar.style.cssText='position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:9999;background:#fff3d7;color:#382c09;box-shadow:0 5px 30px #14291c33;padding:14px;border-radius:12px;width:min(540px,94vw);max-height:45vh;overflow:auto'
    bar.textContent=message+' '
    function action(label,handler){
      const btn=document.createElement('button')
      btn.className='btn';btn.type='button';btn.textContent=label;btn.onclick=handler
      bar.append(btn)
    }
    if(retry)action('Tentar novamente',async()=>{
      if(await save()){
        const grade=document.querySelector('#gradeStatus')
        if(grade)grade.textContent='Alterações salvas'
        notify('Sincronização concluída.')
      }
    })
    if(failed)action('Baixar cópia',()=>{
      if(!confirm('O arquivo contém dados privados, incluindo notas. Guarde-o em local seguro. Continuar?'))return
      const link=document.createElement('a')
      link.href=URL.createObjectURL(new Blob([JSON.stringify(read())],{type:'application/json'}))
      link.download='docente-copia-'+new Date().toISOString().slice(0,10)+'.json'
      link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    })
    action('Fechar',()=>bar.remove())
    document.body.append(bar)
  }
  window.addEventListener('beforeunload',event=>{
    if(user&&(failed||inFlight)){event.preventDefault();event.returnValue=''}
  })
  function save(){
    if(!enabled||!user||!access?.active)return false
    if(conflict){syncNotice('Há uma versão mais recente. Baixe uma cópia das alterações antes de recarregar.');return false}
    const data=JSON.stringify(read())
    if(queued){queued.data=data;return pending}
    const batch=queued={data,user}
    inFlight++
    pending=pending.then(async()=>{
      await new Promise(resolve=>setTimeout(resolve,180))
      queued=null
      try{
        if(user!==batch.user||conflict)return false
        if(batch.data===lastSaved&&!failed)return true
        const body='{"data":'+batch.data+',"revision":'+JSON.stringify(revision)+'}'
        const bytes=new Blob([body]).size
        if(bytes>3500000){
          failed=true
          syncNotice('Os dados excedem 3,5 MB. Baixe uma cópia e reduza as imagens antes de salvar novamente.')
          return false
        }
        const result=await api('PUT','',body)
        revision=result.revision
        lastSaved=batch.data
        failed=false
        syncNotice(bytes>=2450000?'Você já usa '+Math.floor(bytes/35000)+'% do limite de salvamento. Prefira imagens menores.':'')
        return true
      }catch(error){
        conflict=error.status===409
        failed=true
        syncNotice(conflict?'Outra aba ou dispositivo salvou alterações. Baixe uma cópia antes de recarregar. A versão do servidor foi preservada.':
          error.status===401?'Sessão expirada. Baixe uma cópia antes de entrar novamente.':
          'Falha ao sincronizar. Suas alterações estão nesta aba. Verifique a conexão e tente novamente.',!conflict&&error.status!==401)
        return false
      }finally{inFlight--}
    })
    return pending
  }
  function passwordField(name,label,autocomplete){
    return '<div><label for="'+name+'">'+label+'</label><div class="password-field">'+
      '<input id="'+name+'" name="'+name+'" type="password" required minlength="8" maxlength="128" autocomplete="'+autocomplete+'">'+
      '<button type="button" class="password-toggle" data-password="'+name+'" aria-controls="'+name+'" aria-label="Mostrar '+label.toLowerCase()+'">'+
      '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" width="20" height="20">'+
      '<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>'+
      '<path class="password-eye-slash" d="m4 4 16 16"/></svg></button></div></div>'
  }
  function gate(view){
    document.body.classList.toggle('auth-screen',enabled&&status!=='ready')
    if(!enabled||status==='ready')return false
    if(status==='checking'){
      view.innerHTML='<section class="login-card"><p role="status">Carregando seu espaço…</p></section>'
      return true
    }
    const register=mode==='register', recover=mode==='recover', reset=mode==='reset'
    const title=reset?'Redefina sua senha':recover?'Recupere sua senha':register?'Crie sua conta':'Entrar'
    const description=reset?'Escolha uma nova senha para sua conta.':recover?'Informe o usuário e o e-mail que você cadastrou neste site.':register?'Preencha seus dados para começar.':'Use seu usuário e senha para acessar sua conta.'
    view.innerHTML='<div class="auth-intro"><a class="auth-brand" href="./"><img width="46" height="46" src="brand-mark.svg" alt="">Docente em Dia</a>'+
      '<p class="auth-headline">Da primeira aula <br>à <span>última nota.<svg aria-hidden="true" viewBox="0 0 320 22"><path d="M4 17 Q138 -3 314 10 M95 19 Q194 9 280 15" stroke="currentColor" stroke-width="4" stroke-linecap="round" fill="none"/></svg></span></p>'+
      '<p class="auth-copy">Planeje suas aulas, corrija provas e acompanhe o progresso de cada turma em um só lugar.</p></div>'+
      '<section class="login-card"><h1>'+ title+'</h1>'+
      '<p>'+description+'</p><form id="accountForm">'+
      (reset?'':'<label>Usuário<input name="username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,39}" autocapitalize="none" autocomplete="username"></label>')+
      (register||recover?'<label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label>':'')+
      (recover?'':passwordField('password',reset?'Nova senha':'Senha',register||reset?'new-password':'current-password'))+
      (register||reset?passwordField('confirmPassword','Confirmação da senha','new-password'):'')+
      (register?
        '<label>Código de acesso (opcional)<input name="code" maxlength="48" autocomplete="off"></label>'+
        '<small>Se deixar o código em branco, seu teste grátis de 30 dias começa ao criar a conta.</small>'+
        '<details><summary>Dados profissionais (opcional)</summary><small>Preencha uma vez para gerar o PIT e o RIT. Você também pode completar depois em Meu perfil.</small>'+
        professionalFields({},(label,key,value,type,attrs)=>'<label>'+label+'<input name="'+key+'" '+attrs+'></label>',true)+'</details>':'')+
      '<button class="btn primary" type="submit">'+(reset?'Salvar nova senha':recover?'Enviar link':register?'Criar conta':'Entrar')+'</button>'+
      '<button class="btn" type="button" id="accountSwitch">'+(register?'Já tenho conta':recover||reset?'Voltar para entrar':'Criar uma conta')+'</button>'+
      '<div class="auth-links">'+(!recover&&!reset&&!register?'<button class="account-text-action" type="button" id="accountRecover">Esqueci minha senha</button>':'')+
      '<a href="./#planos">Ver planos</a></div><p id="accountMessage" role="status">'+(status==='error'?'Não foi possível acessar o serviço. Tente novamente.':'')+'</p></form></section>'+
      '<dialog id="accountError" aria-labelledby="accountErrorTitle" aria-describedby="accountErrorText"><h2 id="accountErrorTitle"></h2>'+
      '<p id="accountErrorText"></p><form method="dialog"><button class="btn primary" autofocus>Entendi</button></form></dialog>'
    const popup=view.querySelector('#accountError')
    const showMessage=(text,heading)=>{
      popup.querySelector('h2').textContent=heading||(reset?'Não foi possível redefinir a senha':recover?'Não foi possível solicitar o link':register?'Não foi possível criar a conta':'Não foi possível entrar')
      popup.querySelector('p').textContent=text
      popup.showModal()
    }
    for(const button of view.querySelectorAll('[data-password]')){
      const field=view.querySelector('#'+button.dataset.password)
      const label=button.getAttribute('aria-label').slice('Mostrar '.length)
      button.onclick=()=>{
        const reveal=field.type==='password'
        field.type=reveal?'text':'password'
        button.setAttribute('aria-label',(reveal?'Ocultar ':'Mostrar ')+label)
        button.classList.toggle('password-visible',reveal)
      }
    }
    view.querySelector('#accountSwitch').onclick=()=>{
      resetToken=null
      mode=register||recover||reset?'login':'register'
      if(user)status='ready'
      render()
    }
    const recoverButton=view.querySelector('#accountRecover')
    if(recoverButton)recoverButton.onclick=()=>{mode='recover';render()}
    view.querySelector('#accountForm').onsubmit=async event=>{
      event.preventDefault()
      const form=event.currentTarget, submit=form.querySelector('[type=submit]')
      const message=form.querySelector('#accountMessage')
      const credentials=Object.fromEntries(new FormData(form))
      if((register||reset)&&credentials.password!==credentials.confirmPassword){
        showMessage('As senhas estão diferentes. Confira os dois campos e tente novamente.')
        return
      }
      submit.disabled=true
      message.textContent='Aguarde…'
      try {
        if(recover){
          await api('POST','recover-password',credentials)
          message.textContent=''
          showMessage('Se o usuário e o e-mail corresponderem ao cadastro, você receberá um link válido por 30 minutos. Confira também a pasta de spam.','Confira seu e-mail')
          return
        }
        if(reset){
          await api('POST','reset-password',{...credentials,token:resetToken})
          resetToken=null
          user=null
          mode='login'
          render()
          notify('Senha atualizada. Entre com a nova senha.')
          return
        }
        const initialProfile=register?{contactEmail:credentials.email.trim()}:undefined
        if(register)for(const key of ['name','institution','campus','department','registration','bond','regime']){
          initialProfile[key]=(credentials[key]||'').trim()
          delete credentials[key]
        }
        await api('POST',register?'register':'login',credentials)
        await refresh(initialProfile)
      } catch(error){
        message.textContent=''
        if(recover&&error.status===503){
          showMessage('Não foi possível enviar o e-mail agora. '+error.message,'Recuperação de senha indisponível')
          return
        }
        showMessage(!register&&error.status===401
          ? 'O usuário ou a senha não conferem. Use o nome de usuário cadastrado neste site e confira a senha. Se esqueceu a senha, selecione “Esqueci minha senha”.'
          : error.message)
      }
      finally{submit.disabled=false}
    }
    return true
  }
  return {
    enabled,gate,save,
    get user(){return user},
    get access(){return access},
    get admin(){return admin},
    adminData:()=>api('GET','admin'),
    adminAction:(action,body)=>api('POST',action,body),
    async redeem(code){
      while(inFlight)await pending
      if(failed)throw new Error('Resolva a pendência de sincronização antes de ativar o código.')
      await api('POST','redeem',{code})
      await refresh()
    },
    start(){if(enabled)refresh().catch(()=>{status='error';render()})},
    profile(){
      return user?'<span class="avatar">P</span><div>'+esc(user)+'<small>Professor</small></div>':''
    },
    async logout(){
      while(inFlight)await pending
      if(failed&&!confirm('Há alterações sem sincronizar. Sair mesmo assim?'))return
      try {await api('POST','logout');user=null;access=null;admin=false;lastSaved=null;syncNotice();load(null);status='signedOut';mode='login';render()}
      catch(error){notify(error.message)}
    }
  }
}
