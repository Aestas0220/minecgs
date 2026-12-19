(()=> {
  const root=document.documentElement
  let read=k=>{try{return localStorage.getItem(k)}catch{return null}}
  const lang=read('gcgs-language')
  root.lang=(lang?lang==='zh':/^zh/i.test(navigator.languages?.[0]||navigator.language||'zh'))?'zh-CN':'en'
  root.dataset.tone=read('campus-tone')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light')
  const less=matchMedia('(prefers-reduced-motion:reduce)')
  const prefer=read('campus-mode')
  root.dataset.mode=prefer==='still'||(!prefer&&(less.matches||navigator.connection?.saveData))?'still':'film'
  root.classList.add('js')
})()
