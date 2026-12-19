(() => {
  const $=s=>document.querySelector(s)
  const links=Array.from(document.querySelectorAll('.contents a'))
  const steps=links.map(a=>$(a.hash))
  const list=$('.contents nav'),head=$('.header'),art=$('.guide-cover'),cover=$('.cover-shot img')
  let last=-1,raf=0
  function active(){
    raf=0
    const h=head.offsetHeight
    const offset=h+Math.max(Math.min(innerHeight*.19,166),88)
    let index=0
    steps.forEach((el,n)=>{if(el.getBoundingClientRect().top<offset)index=n})
    if(index!==last){
      last=index
      links.forEach((a,n)=>n===index?a.setAttribute('aria-current','step'):a.removeAttribute('aria-current'))
      const here=links[index]
      const x=here.offsetLeft+(here.offsetWidth-list.clientWidth)/2
      if(list.scrollWidth>list.clientWidth)list.scrollTo({left:x,behavior:document.documentElement.dataset.mode==='still'?'instant':'smooth'})
    }
    const bottom=art.getBoundingClientRect().bottom
    head.classList.toggle('ink',bottom<=h)
    if(bottom>0&&document.documentElement.dataset.mode!=='still')cover.style.setProperty('--glide',(Math.min(1,scrollY/art.offsetHeight)*5)+'%')
  }
  const measure=()=>{if(!raf)raf=requestAnimationFrame(active)}
  for(const ev of ['pageshow','scroll','resize','hashchange'])window.addEventListener(ev,measure,{passive:true})
  document.addEventListener('minecgs:languagechange',()=>{last=-1;measure()})
  for(const [i,link] of links.entries()){
    link.addEventListener('click',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey||e.shiftKey)return
      e.preventDefault()
      if(location.hash!==link.hash)history.pushState(null,'',link.hash)
      steps[i].scrollIntoView({block:'start',behavior:'instant'})
      last=-1;measure()
    })
  }
  new ResizeObserver(measure).observe($('#guide-content'))
  document.fonts.ready.then(()=>{
    const target=steps.find(el=>location.hash==='#'+el.id)
    if(target)target.scrollIntoView({block:'start',behavior:'instant'})
    measure()
  })
  active()
})()
