/* Keep the compressed clips as immutable Blobs. The decoder only expands its
   current neighbourhood, and native seeks use these same bytes via blob URLs. */
(() => {
  'use strict'
  const film=window.Film,gate=document.querySelector('#arrival')
  const bar=gate.querySelector('.arrival-line'),fill=bar.firstElementChild
  const label=gate.querySelector('#arrival-status'),value=gate.querySelector('#arrival-value')
  const actions=gate.querySelector('.arrival-actions'),retry=gate.querySelector('#arrival-retry')
  const read=gate.querySelector('#arrival-read')
  const root=document.documentElement,aspect=matchMedia('(max-aspect-ratio:1/1)')
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  const text=(zh,en)=>root.lang==='en'?en:zh
  function progress(percent){
    fill.style.transform='scaleX('+percent/100+')'
    value.textContent=percent+'%'
    bar.setAttribute('aria-valuenow',percent)
  }

  // Abort stalled transfers, but allow slow connections that keep making progress.
  async function fetchFile(path,signal,size,report,reload=false){
    const attempt=new AbortController()
    const cancel=()=>attempt.abort()
    let timer
    const touch=()=>{clearTimeout(timer);timer=setTimeout(cancel,25000)}
    signal.addEventListener('abort',cancel,{once:true})
    try{
      touch()
      const response=await fetch('media/'+path,{signal:attempt.signal,cache:reload?'reload':size?'force-cache':'default'})
      if(!response.ok)throw Error('Film '+response.status)
      if(!size)return await response.json()
      if(!response.body?.getReader){
        const blob=await response.blob()
        if(blob.size!==size)throw Error('Incomplete clip')
        report(blob.size)
        return blob
      }
      const reader=response.body.getReader()
      const chunks=[]
      let received=0
      while(true){
        const part=await reader.read()
        if(part.done)break
        touch()
        chunks.push(part.value)
        received+=part.value.byteLength
        report(received)
      }
      if(received!==size)throw Error('Incomplete clip')
      return new Blob(chunks,{type:'video/mp4'})
    }finally{
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
    }
  }

  film.arrive=async()=>{
    if(root.dataset.render==='atlas'){
      try{
        const adapter=await window.atlasAdapter
        if(adapter&&typeof DecompressionStream==='function'){
          label.textContent=text('正在加载正门','Loading the main gate')
          const {live}=await Promise.race([
            import('./live.js?v=10'),
            new Promise((_,reject)=>setTimeout(()=>reject(Error('Atlas module timeout')),10000))
          ])
          window.Film=await live(progress,adapter)
          gate.close()
          return
        }
      }catch(e){
        console.warn('Atlas startup',e)
      }
      delete root.dataset.render
      root.dataset.atlasFallback='true'
    }
    if(!navigator.gpu||root.dataset.atlasFallback)
      document.querySelectorAll('[data-switch]').forEach(el=>el.hidden=true)
    // Explicit film mode still preloads the complete film. The compatibility
    // player needs one playable segment, then follows the scroll position.
    return loadFilm(new URLSearchParams(location.search).get('render')!=='film')
  }
  const loadFilm=stream=>new Promise(resolve=>{
    let av1=film.preferAV1
    // A WebView may stall even on its first small clip. Never trap readers in the gate.
    const limit=stream?setTimeout(()=>finish(true),18000):null
    const nameForScreen=()=>film.variant()+(av1?'-av':'')
    let active,pending,done=false
    function finish(still){
      if(done)return
      done=true
      clearTimeout(limit)
      active?.abort()
      aspect.removeEventListener('change',begin)
      reduced.removeEventListener('change',motion)
      retry.onclick=read.onclick=null
      if(still)root.dataset.mode='still'
      gate.close()
      resolve()
    }
    function motion(){if(reduced.matches)finish(true)}
    async function begin(){
      if(done)return
      active?.abort()
      const controller=active=new AbortController()
      const {signal}=controller
      const name=nameForScreen()
      if(pending?.name!==name)pending={name,blobs:[],stream}
      const bundle=pending
      const blobs=bundle.blobs
      actions.hidden=true
      label.textContent=stream?text('正在准备漫游首段','Loading the opening scene'):text('正在加载校园漫游','Loading campus tour')
      progress(0)
      try{
        const meta=bundle.meta??=await fetchFile(name+'.json?v=5',signal)
        if(signal.aborted)return
        const span=meta.span||meta.gop*3
        const sizes=meta.clips.map(([,head],i)=>head+meta.offsets[Math.min((i+1)*span,2550)]-meta.offsets[i*span])
        if(meta.offsets.length!==2551||sizes.length!==Math.ceil(2550/span))throw Error('Invalid timeline')
        if(stream)sizes.length=1
        const total=sizes.reduce((a,b)=>a+b,0)
        if(!total)throw Error('Empty film')
        const counts=sizes.map((size,i)=>blobs[i]?size:0)
        let bytes=counts.reduce((a,b)=>a+b,0),next=0
        function report(i,n){
          if(signal.aborted)return
          bytes+=n-counts[i]
          counts[i]=n
          progress(Math.floor((stream?88:99)*bytes/total))
        }
        report(0,counts[0])
        async function load(){
          while(!signal.aborted&&next<sizes.length){
            const i=next++
            if(blobs[i])continue
            const file=meta.clips[i][0]
            for(let attempt=0;attempt<2&&!signal.aborted;attempt++){
              try{
                blobs[i]=await fetchFile(file,signal,sizes[i],n=>report(i,n),attempt>0)
                break
              }catch(e){
                if(signal.aborted)return
                report(i,0)
                if(attempt)throw e
              }
            }
          }
        }
        await Promise.all(Array.from({length:6},load))
        if(signal.aborted)return
        if(nameForScreen()!==name)return begin()
        label.textContent=text('正在准备画面','Preparing playback')
        const ready=await film.prepare(bundle,signal)
        if(signal.aborted)return
        if(!ready){
          if(av1){av1=false;return begin()}
          throw Error('No usable decoder')
        }
        progress(100)
        requestAnimationFrame(()=>requestAnimationFrame(()=>{
          if(signal.aborted)return
          finish(false)
        }))
      }catch(error){
        if(signal.aborted)return
        controller.abort()
        console.warn('Tour download',error)
        if(stream){
          if(av1){av1=false;return begin()}
          finish(true)
          return
        }
        label.textContent=text('漫游加载失败','Could not load the tour')
        retry.textContent=text('重新加载','Retry')
        read.textContent=text('静态阅读','Read without video')
        actions.hidden=false
        retry.focus({preventScroll:true})
      }
    }
    retry.onclick=begin
    read.onclick=()=>finish(true)
    aspect.addEventListener('change',begin)
    reduced.addEventListener('change',motion)
    begin()
  })
})()
