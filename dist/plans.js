export const prices={monthly:'4,90',annual:'49,90'}
export async function loadCheckout(root=document){
  const buttons=[...root.querySelectorAll('[data-checkout]')]
  if(!buttons.length)return
  try {
    const response=await fetch('/.netlify/functions/account?action=payments',{cache:'no-store'})
    if(!response.ok)return
    const links=(await response.json()).payments
    for(const link of buttons){
      const address=links?.[link.dataset.checkout]
      if(address&&new URL(address).protocol==='https:'){
        link.href=address
        link.removeAttribute('aria-disabled')
        link.textContent='Assinar '+(link.dataset.checkout==='monthly'?'mensal':'anual')
      }
    }
  }catch{}
}
