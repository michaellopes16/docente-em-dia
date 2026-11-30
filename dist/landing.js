import {prices,loadCheckout} from './plans.js'

const priorRoutes=['agenda','disciplinas','orientacoes','projetos','notas','provas','plano','admin']
if(priorRoutes.includes(location.hash.slice(1)))location.replace('app.html'+location.search+location.hash)
else{
  for(const price of document.querySelectorAll('[data-price]'))price.textContent=prices[price.dataset.price]
  loadCheckout()
}
