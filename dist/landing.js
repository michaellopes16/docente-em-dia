import {prices,loadCheckout} from './plans.js'

const priorRoutes=['agenda','disciplinas','orientacoes','projetos','notas','provas','plano','perfil','admin']
if(priorRoutes.includes(location.hash.slice(1)))location.replace('app.html'+location.search+location.hash)
else{
  for(const price of document.querySelectorAll('[data-price]'))price.textContent=prices[price.dataset.price]
  loadCheckout()
}

const hero=document.querySelector('.hero-backdrop')
const motion=matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
let frame=0
hero?.addEventListener('pointermove',event=>{
  if(!motion.matches||event.pointerType==='touch')return
  cancelAnimationFrame(frame)
  frame=requestAnimationFrame(()=>{
    const bounds=hero.getBoundingClientRect()
    hero.style.setProperty('--pointer-x',event.clientX-bounds.left+'px')
    hero.style.setProperty('--pointer-y',event.clientY-bounds.top+'px')
    hero.classList.add('pointer-active')
  })
},{passive:true})
function clearPointer(){
  cancelAnimationFrame(frame)
  hero?.classList.remove('pointer-active')
}
hero?.addEventListener('pointerleave',clearPointer)
motion.addEventListener('change',clearPointer)
