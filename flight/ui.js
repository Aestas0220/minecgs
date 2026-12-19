(() => {
  'use strict'
  const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
  const root=document.documentElement, {getLanguage,t}=window.MineCGSI18n
  const onHome=!!$('.journey')
  const title=onHome?'MineCGS · 重见校园':'安装指南 · MineCGS'
  let alertTimer,timer=null,release=0,mapTimer
  function notice(text) {
    const feedback=$('#feedback')
    clearTimeout(alertTimer)
    feedback.textContent=text
    feedback.hidden=false
    alertTimer=setTimeout(()=>feedback.hidden=true,3000)
  }
  function countdown(){
    const seconds=Math.ceil((release-Date.now())/1000)
    const link=$('#confirm')
    if(seconds<=0){
      link.setAttribute('href','minecgs-modpack.mrpack')
      link.removeAttribute('aria-disabled')
      $('.timer').textContent=t('倒计时结束，现在可以确认下载')
      clearInterval(timer);timer=null
    }else{
      const text=t('请阅读以上须知，{seconds} 秒后可确认',{seconds})
      if($('.timer').textContent!==text)$('.timer').textContent=text
    }
  }
  function dl(){
    clearInterval(timer)
    $('#confirm').removeAttribute('href')
    $('#confirm').setAttribute('aria-disabled','true')
    release=Date.now()+3000
    countdown()
    timer=setInterval(countdown,160)
  }
  function lang(){
    document.title=t(title)
    for(const el of $$('.locate')){
      el.setAttribute('aria-label',t('在地图中查看')+' · '+el.querySelector('span').textContent)
      el.title=t('在地图中查看')
    }
    for(const el of $$('[data-copy]')){
      el.setAttribute('aria-label',t('复制微信号')+' '+el.dataset.copy)
      el.title=t('复制微信号')
    }
    if($('dialog#download[open]'))countdown()
    if($('#map iframe')){
      $('#map iframe').title=t('MineCGS 校园地图预览')
      tellMap('lang')
    }
  }
  lang()
  document.addEventListener('minecgs:languagechange',lang)
  const mapHost='https://map.minecgs.com'
  const official=['https://minecgs.com','https://www.minecgs.com'].includes(location.origin)
  const sites=new Set('campus gate entrance primary west ap middle senior arts hill sports river windows admin gym'.split(' '))
  const chapters={hero:'gate',intro:'admin',measure:'entrance',compare:'primary',memory:'arts',
    west:'west',senior:'senior',track:'sports',progress:'campus',join:'campus'}
  const chapterPlace=()=>chapters[$('.steps [aria-current]')?.hash.slice(1)]||'campus'
  let mapMode,mapPlace,canRender=!!navigator.gpu,mapRun=0,probe,probeUntil=0
  const currentPlace=()=>mapPlace||'campus'
  function tellMap(type){
    const frame=$('#map iframe')
    if(!frame)return
    frame.contentWindow.postMessage({type:'minecgs:'+type,lang:getLanguage()},new URL(frame.src).origin)
  }
  // Ask only when a visitor wants 3D. Local review runs without any external
  // map dependency. BlueMap publishes this 2 x 1 marker after the first bake.
  function published(){
    if(!official)return false
    if(Date.now()<probeUntil)return probe
    probeUntil=Date.now()+60000
    probe=new Promise(resolve=>{
      const image=new Image()
      const finish=result=>{
        clearTimeout(timeout)
        image.onload=image.onerror=null
        resolve(result)
      }
      const timeout=setTimeout(()=>finish(false),1800)
      image.onload=()=>finish(image.naturalWidth===2&&image.naturalHeight===1)
      image.onerror=()=>finish(false)
      image.referrerPolicy='no-referrer'
      image.src=mapHost+'/atlas/data/ready-v1.png?check='+Math.floor(Date.now()/60000)
    })
    return probe
  }
  function mapFailure(){
    clearTimeout(mapTimer)
    if(mapMode==='atlas'){
      if($('#map iframe')?.dataset.source==='server'){
        // A stale marker, an older host or an interrupted update should not
        // prevent using the complete, dated WebGPU edition from Pages.
        probe=false
        return showMap(currentPlace(),'atlas',true)
      }
      canRender=false
      return showMap(currentPlace(),'plan')
    }
    $('.map-stage').classList.remove('live')
    $('#map iframe')?.remove()
    $('.map-preview p').textContent=t('本地地图暂时无法打开，可通过 BlueMap 在线查看。')
  }
  async function showMap(place='campus',mode=canRender?'atlas':'plan',local=false){
    clearTimeout(mapTimer)
    const run=++mapRun
    mapPlace=sites.has(place)?place:'campus'
    mapMode=mode
    for(const el of $$('#map-switch button')){
      el.setAttribute('aria-pressed',String(el.dataset.mode===mode))
      el.disabled=el.dataset.mode==='atlas'&&!canRender
      if(el.disabled)el.title=t('此浏览器暂不支持三维地图，已打开平面图。')
    }
    const container=$('.map-stage')
    container.classList.remove('live')
    container.querySelector('iframe')?.remove()
    if(location.protocol==='file:')return mapFailure()
    $('.map-preview p').textContent=t('正在加载校园地图…')
    const remote=mode==='atlas'&&!local&&await published()
    if(run!==mapRun||!$('#map').open)return
    const frame=document.createElement('iframe')
    const url=new URL(mode==='atlas'?'atlas/':'atlas/plan.html',remote?mapHost:document.baseURI)
    url.searchParams.set('lang',getLanguage())
    url.searchParams.set('view',mapPlace)
    frame.title=t('MineCGS 校园地图预览')
    frame.dataset.source=remote?'server':mode==='atlas'?'snapshot':'plan'
    frame.allow='fullscreen'
    frame.referrerPolicy='origin'
    frame.src=url.href
    frame.onload=()=>{if(run===mapRun)tellMap('connect')}
    frame.onerror=()=>{if(run===mapRun)mapFailure()}
    container.append(frame)
    mapTimer=setTimeout(mapFailure,mode==='atlas'?(remote?15000:30000):12000)
  }
  for(const el of $$('#map-switch button'))el.onclick=()=>{
    if(mapMode!==el.dataset.mode)showMap(currentPlace(),el.dataset.mode)
  }
  if(onHome)window.addEventListener('message',event=>{
    const frame=$('#map iframe')
    if(!frame||event.source!==frame.contentWindow||event.origin!==new URL(frame.src).origin)return
    const {type,place}=event.data||{}
    if((type==='minecgs:place'||type==='minecgs:map-ready')&&sites.has(place))mapPlace=place
    if(type==='minecgs:map-ready'){
      clearTimeout(mapTimer)
      $('.map-stage').classList.add('live')
      tellMap('lang')
    }
    if(type==='minecgs:unsupported')mapFailure()
    if(type==='minecgs:close-map')$('#map').close()
  })
  function open(id,trigger){
    const dialog=document.getElementById(id)
    if(!dialog||dialog.open)return
    window.tour?.stop()
    for(const d of $$('dialog[open]')){
      if(d.id==='list'&&id==='map'&&d.contains(trigger))continue
      d.close()
    }
    if(id==='download')dl()
    if(id==='lightbox'){
      $('#lightbox img').src=trigger.querySelector('img').src
      $('#lightbox figcaption').textContent=trigger.querySelector('b').textContent
    }
    dialog.showModal()
    dialog.scrollTop=0
    dialog.querySelector('.dismiss')?.focus({preventScroll:true})
    if(id==='map')showMap(trigger?.dataset.place||(trigger?chapterPlace():'campus'))
  }
  for(const dialog of $$('dialog')){
    dialog.addEventListener('click',e=>{
      if(e.target!==dialog)return
      const b=dialog.getBoundingClientRect()
      if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dialog.close()
    })
    dialog.addEventListener('close',()=>{
      if(dialog.open)return
      if(location.hash==='#'+dialog.id)history.replaceState(null,'',location.pathname+location.search)
      if(dialog.id==='download'){
        clearInterval(timer);timer=null
        $('#confirm').removeAttribute('href')
      }
      if(dialog.id==='map'){
        mapRun++
        clearTimeout(mapTimer)
        $('#map iframe')?.remove()
        $('.map-stage').classList.remove('live')
      }
    })
  }
  $('#confirm').addEventListener('click',e=>{
    if(Date.now()<release||!e.currentTarget.hasAttribute('href')){e.preventDefault();return}
    setTimeout(()=>$('#download').close(),180)
  })
  $('#lightbox figure')?.addEventListener('click',e=>{if(e.target.nodeName!=='IMG')$('#lightbox').close()})
  if(onHome)for(const button of $$('.filters button')){
    button.onclick=()=>{
      for(const el of $$('.filters button'))el.setAttribute('aria-pressed',String(el===button))
      const pick=button.dataset.filter
      for(const li of $$('#work-list li'))li.hidden=pick!=='all'&&li.dataset.state!==pick
    }
  }
  const updateTone=()=>{
    const theme=root.dataset.tone=root.dataset.tone==='dark'?'light':'dark'
    try{localStorage.setItem('campus-tone',theme)}catch{}
  }
  const copyId=async button=>{
    try{
      await navigator.clipboard.writeText(button.dataset.copy)
      notice(t('微信号已复制')+' · '+button.dataset.copy)
    }catch{
      const r=document.createRange()
      r.selectNodeContents(button.firstChild)
      const s=getSelection()
      s.removeAllRanges();s.addRange(r)
      notice(t('请手动复制')+' · '+button.dataset.copy)
    }
  }
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||e.button!==0)return
    const el=e.target.closest('button,a')
    if(!el)return
    if(el.matches('[data-close]'))return el.closest('dialog')?.close()
    if(el.matches('[data-home-map]')){location.href='./#map';return}
    if(el.matches('[data-open]')){e.preventDefault();return open(el.dataset.open,el)}
    if(el.matches('[data-photo]'))return open('lightbox',el)
    if(el.matches('.tone'))return updateTone()
    if(el.matches('.mode')){
      $('#directory').close()
      return window.tour?.mode(root.dataset.mode==='still'?'film':'still')
    }
    if(el.matches('[data-copy]'))return copyId(el)
    if(el.matches('a[href^="#"]')&&el.getAttribute('href')!=='#'){
      el.closest('dialog')?.close()
      if(onHome&&window.tour){
        e.preventDefault()
        const name=el.hash.slice(1)
        if(location.hash!==el.hash)history.pushState(null,'',el.hash)
        window.tour.jump(name,true,e.detail===0)
      }
    }else if(el.matches('dialog a:not([target]):not([download])'))el.closest('dialog')?.close()
  })
  window.Campus={open,notice}
})()
