const endpoint='/.netlify/functions/account'
export function createAccount({load,read,render,notify,esc}) {
  const enabled=!document.querySelector('meta[name=docente-validation]')&&!location.hostname.endsWith('.chatgpt.site')
  let user=null, access=null, admin=false, status='checking', mode=new URLSearchParams(location.search).has('cadastro')?'register':'login', revision=null
  let pending=Promise.resolve(), conflict=false, failed=false

  async function api(method='GET',action='',body) {
    const response=await fetch(endpoint+(action?'?action='+action:''),{
      method,cache:'no-store',
      ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
    })
    if(response.status===401&&method==='GET'&&!action)return {user:null}
    const result=await response.json().catch(()=>({}))
    if(!response.ok)throw Object.assign(new Error(result.error||'Serviço indisponível. Tente novamente.'),{status:response.status})
    return result
  }
  async function refresh(){
    const account=await api()
    user=account.user
    access=account.access??null
    admin=!!account.admin
    revision=account.revision??null
    conflict=false
    failed=false
    status=user?'ready':'signedOut'
    if(user)load(account.data)
    render()
    if(user&&access?.active&&!account.data)save()
  }
  function save(){
    if(!enabled||!user||conflict||!access?.active)return false
    const snapshot=structuredClone(read())
    const currentUser=user
    pending=pending.then(async()=>{
      if(user!==currentUser||conflict)return false
      try {
        const result=await api('PUT','',{data:snapshot,revision})
        revision=result.revision
        failed=false
        return true
      } catch(error){
        conflict=error.status===409
        failed=true
        notify(error.status===401?'Sua sessão expirou. As últimas alterações não foram sincronizadas.':error.message)
        return false
      }
    })
    return pending
  }
  function passwordField(name,label,autocomplete){
    return '<div><label for="'+name+'">'+label+'</label>'+
      '<input id="'+name+'" name="'+name+'" type="password" required minlength="8" maxlength="128" autocomplete="'+autocomplete+'">'+
      '<button type="button" class="btn" data-password="'+name+'" aria-controls="'+name+'">Mostrar '+label.toLowerCase()+'</button></div>'
  }
  function gate(view){
    if(!enabled||status==='ready')return false
    if(status==='checking'){
      view.innerHTML='<section class="login-card"><p role="status">Carregando seu espaço…</p></section>'
      return true
    }
    const register=mode==='register'
    view.innerHTML='<section class="login-card"><span class="eyebrow">DOCENTE EM DIA</span><h1>'+ (register?'Crie sua conta':'Acesse seu espaço')+'</h1>'+
      '<p>Organize seu semestre, prepare aulas e monte avaliações em um só lugar.</p><form id="accountForm">'+
      '<label>Usuário<input name="username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._\\-]{2,39}" autocapitalize="none" autocomplete="username"></label>'+
      (register?'<label>E-mail<input name="email" type="email" required maxlength="254" autocomplete="email"></label>':'')+
      passwordField('password','Senha',register?'new-password':'current-password')+
      (register?passwordField('confirmPassword','Confirmação da senha','new-password')+
        '<label>Código de acesso (opcional)<input name="code" maxlength="48" autocomplete="off"></label>'+
        '<small>Se deixar o código em branco, seu teste grátis de 30 dias começa ao criar a conta.</small>':'')+
      '<button class="btn primary" type="submit">'+(register?'Criar conta':'Entrar')+'</button>'+
      '<button class="btn" type="button" id="accountSwitch">'+(register?'Já tenho conta':'Criar uma conta')+'</button>'+
      '<p><a href="./#planos">Ver planos</a></p><p id="accountMessage" role="status">'+(status==='error'?'Não foi possível acessar o serviço. Tente novamente.':'')+'</p></form></section>'+
      '<dialog id="accountError" aria-labelledby="accountErrorTitle" aria-describedby="accountErrorText"><h2 id="accountErrorTitle"></h2>'+
      '<p id="accountErrorText"></p><form method="dialog"><button class="btn primary" autofocus>Entendi</button></form></dialog>'
    const popup=view.querySelector('#accountError')
    const showError=text=>{
      popup.querySelector('h2').textContent=register?'Não foi possível criar a conta':'Não foi possível entrar'
      popup.querySelector('p').textContent=text
      popup.showModal()
    }
    for(const button of view.querySelectorAll('[data-password]')){
      const field=view.querySelector('#'+button.dataset.password)
      const label=button.textContent.slice('Mostrar '.length)
      button.onclick=()=>{
        const reveal=field.type==='password'
        field.type=reveal?'text':'password'
        button.textContent=(reveal?'Ocultar ':'Mostrar ')+label
      }
    }
    view.querySelector('#accountSwitch').onclick=()=>{mode=register?'login':'register';render()}
    view.querySelector('#accountForm').onsubmit=async event=>{
      event.preventDefault()
      const form=event.currentTarget, submit=form.querySelector('[type=submit]')
      const message=form.querySelector('#accountMessage')
      const credentials=Object.fromEntries(new FormData(form))
      if(register&&credentials.password!==credentials.confirmPassword){
        showError('As senhas estão diferentes. Confira os dois campos e tente novamente.')
        return
      }
      submit.disabled=true
      message.textContent='Aguarde…'
      try {
        await api('POST',register?'register':'login',credentials)
        await refresh()
      } catch(error){
        message.textContent=''
        showError(!register&&error.status===401
          ? 'O usuário ou a senha não conferem. Use o nome de usuário cadastrado neste site e confira a senha. Se ainda não tem uma conta aqui, clique em “Criar uma conta”.'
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
      await pending
      await api('POST','redeem',{code})
      await refresh()
    },
    start(){if(enabled)refresh().catch(()=>{status='error';render()})},
    profile(){
      return user?'<span class="avatar">P</span><div>'+esc(user)+'<small>Professor</small></div>':''
    },
    async logout(){
      await pending
      if(failed&&!confirm('Há alterações sem sincronizar. Sair mesmo assim?'))return
      try {await api('POST','logout');user=null;access=null;admin=false;load(null);status='signedOut';mode='login';render()}
      catch(error){notify(error.message)}
    }
  }
}
