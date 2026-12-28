export const profileImage = source => typeof source==='string'&&source.length<=110000&&
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(source)?source:''

async function readProfileImage(file,transparent){
  const allowed=transparent?['image/png','image/svg+xml']:['image/png','image/jpeg','image/webp']
  if(!allowed.includes(file.type))throw new Error(transparent?'Escolha uma logo em PNG ou SVG.':'Escolha uma foto em PNG, JPG ou WebP.')
  if(file.size>5_000_000)throw new Error('Escolha um arquivo de até 5 MB.')
  const url=URL.createObjectURL(file)
  try{
    const image=new Image()
    image.src=url
    await image.decode()
    if(!image.naturalWidth||!image.naturalHeight)throw new Error('A imagem está vazia.')
    const scale=Math.min(1,512/Math.max(image.naturalWidth,image.naturalHeight))
    const canvas=document.createElement('canvas')
    canvas.width=Math.max(1,Math.round(image.naturalWidth*scale))
    canvas.height=Math.max(1,Math.round(image.naturalHeight*scale))
    const context=canvas.getContext('2d')
    if(!context)throw new Error('Não foi possível preparar a imagem.')
    context.drawImage(image,0,0,canvas.width,canvas.height)
    for(const [type,quality] of transparent?[['image/png'],['image/webp',.82],['image/webp',.6]]:[['image/webp',.82],['image/jpeg',.66]]){
      const source=profileImage(canvas.toDataURL(type,quality))
      if(source)return source
    }
    throw new Error('A imagem é complexa demais. Tente uma versão menor.')
  }finally{URL.revokeObjectURL(url)}
}

export function professionalFields(profile,input,signup=false){
  const fields=[
    ['Nome de exibição','name',100],['Instituição de ensino','institution',140],['Campus ou unidade','campus',100],
    ['Curso ou departamento','department',140],['Matrícula SIAPE','registration',32],['Área de atuação','area',100],['E-mail profissional','contactEmail',254]
  ]
  const selector=(title,key,choices)=>'<label>'+title+'<select name="'+key+'"><option value="">Não informado</option>'+
    choices.map(([k,label])=>'<option value="'+k+'" '+(profile[key]===k?'selected':'')+'>'+label+'</option>').join('')+'</select></label>'
  return fields.filter(([,key])=>!signup||!['area','contactEmail'].includes(key)).map(([label,key,max])=>input(label,key,profile[key],key==='contactEmail'?'email':'text','maxlength="'+max+'"')).join('')+
    selector('Vínculo','bond',['Efetivo','Substituto','Temporário'].map(x=>[x,x]))+
    selector('Regime de trabalho','regime',[['20','20 h'],['40','40 h'],['DE','40 h com dedicação exclusiva']])
}
export function profilePage({profile,heading,input,esc}){
  return heading('Conta','Meu perfil','Os dados profissionais também preenchem o PIT e o RIT automaticamente.')+
    '<form id="profileForm" class="panel access-panel"><div class="profile-fields">'+
    professionalFields(profile,input)+
    '</div><div class="profile-fields">'+
    [['photo','Foto do professor','PNG, JPG ou WebP.','image/png,image/jpeg,image/webp'],['logo','Logo da instituição',
      'Prefira SVG ou PNG com fundo transparente.','image/png,image/svg+xml']].map(([key,label,hint,types])=>
      '<section class="profile-media"><label>'+label+'<input type="file" data-profile-image="'+key+'" accept="'+types+'" aria-describedby="profile-hint-'+key+'"></label>'+
      '<small id="profile-hint-'+key+'">'+hint+' Até 5 MB.</small>'+
      '<img class="profile-preview" data-profile-preview="'+key+'" alt="'+label+'"'+
      (profileImage(profile[key])?' src="'+esc(profileImage(profile[key]))+'"':' hidden')+'>'+
      '<button type="button" class="btn" data-profile-remove="'+key+'"'+(profileImage(profile[key])?'':' hidden')+'>Remover '+(key==='photo'?'foto':'logo')+'</button></section>').join('')+
    '</div><p id="profileStatus" role="status"></p><button type="submit" class="btn primary">Salvar perfil</button></form>'
}

export function bindProfile(form,profile,onSave){
  const images={photo:profileImage(profile.photo),logo:profileImage(profile.logo)}
  const versions={photo:0,logo:0}
  const pending=new Set()
  const status=form.querySelector('#profileStatus')
  const submit=form.querySelector('[type=submit]')
  function preview(key){
    const img=form.querySelector('[data-profile-preview="'+key+'"]')
    if(images[key])img.src=images[key]
    else img.removeAttribute('src')
    img.hidden=!images[key]
    form.querySelector('[data-profile-remove="'+key+'"]').hidden=img.hidden
  }
  for(const field of form.querySelectorAll('[data-profile-image]')){
    const key=field.dataset.profileImage
    field.addEventListener('change',async()=>{
      const file=field.files[0]
      if(!file)return
      const version=++versions[key]
      pending.add(key)
      submit.disabled=true
      status.textContent='Preparando imagem…'
      try{
        const image=await readProfileImage(file,key==='logo')
        if(versions[key]!==version||!form.isConnected)return
        images[key]=image
        preview(key)
        status.textContent='Imagem pronta. Salve o perfil para aplicar.'
      }catch(error){
        if(versions[key]===version)status.textContent=error.message
      }finally{
        if(versions[key]===version){
          field.value=''
          pending.delete(key)
          submit.disabled=pending.size>0
        }
      }
    })
  }
  for(const button of form.querySelectorAll('[data-profile-remove]')){
    button.onclick=()=>{
      const key=button.dataset.profileRemove
      versions[key]++
      pending.delete(key)
      submit.disabled=pending.size>0
      images[key]=''
      preview(key)
      status.textContent='Salve o perfil para aplicar a remoção.'
    }
  }
  form.onsubmit=async event=>{
    event.preventDefault()
    if(pending.size||submit.disabled)return
    const values=Object.fromEntries([...new FormData(form)].map(([key,value])=>[key,value.trim()]))
    submit.disabled=true
    status.textContent='Salvando perfil…'
    try{
      if(await onSave({...values,...images})===false)status.textContent='Não foi possível sincronizar. Tente novamente.'
    }catch{status.textContent='Não foi possível salvar o perfil.'}
    finally{submit.disabled=false}
  }
}
