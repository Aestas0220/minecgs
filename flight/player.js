/* Keep one poster, one chosen rendition and a native fallback. */
(() => {
  'use strict'
  const params=new URLSearchParams(location.search)
  const world=document.querySelector('.world')
  const canvas=document.querySelector('#screen'),native=document.querySelector('#native')
  const buffer=document.querySelector('#buffering')
  const ctx=canvas.getContext('2d',{alpha:false})
  const end=2549,fps=60
  let worker=null,last=-1,target=0,watchdog,bufferWait,playing=false,ready=false
  let source='',nativeOnly=params.get('player')==='video'||!ctx||!window.Worker||location.protocol==='file:'
  let receive=()=>{},forced=false,touring=false
  let preferAV1=params.get('codec')!=='h264'&&!!native.canPlayType('video/mp4; codecs="av01.0.09M.08"')
  let loaded,warming
  const prepared=()=>loaded?.name===rendition()?loaded:null
  let av1=preferAV1
  const rendition=()=>source+(av1?'-av':'')
  const variant=()=>matchMedia('(max-aspect-ratio: 1/1)').matches?'tall':'wide'
  function finish(n){
    if(n<0||!playing)return
    last=n
    idle()
    if(n!==target)guard()
    if(warming){
      if(n!==target)return
      if(n!==0){want(0);return}
      warming(true)
      return
    }
    if(n===0&&target===0)world.removeAttribute('data-paint')
    else world.dataset.paint=ctx?'canvas':'video'
    receive(n)
  }
  function idle(){
    clearTimeout(watchdog);clearTimeout(bufferWait)
    watchdog=bufferWait=null
    buffer.hidden=true
  }
  function guard(){
    if(watchdog||last===target)return
    bufferWait=setTimeout(()=>{if(playing&&target!==last&&target>0)buffer.hidden=false},480)
    watchdog=setTimeout(()=>{
      if(!playing||last===target)return idle()
      if(worker)fallback()
      else failure()
    },warming?4000:prepared()&&!prepared().stream?2200:last<0?14000:10000)
  }
  function accept(e){
    const {error,view,frame}=e.data
    if(error&&e.target===worker){console.warn('Scrub decoder',error);fallback();return}
    if(!view)return
    try{
      if(!playing||e.target!==worker)return
      const near=Math.abs(frame-target)
      if(last!==-1&&near>12&&near>=Math.abs(last-target)){
        worker.postMessage({discard:frame})
        return
      }
      if(canvas.width!==view.displayWidth||canvas.height!==view.displayHeight){
        canvas.width=view.displayWidth;canvas.height=view.displayHeight
      }
      ctx.drawImage(view,0,0)
      finish(frame)
    }catch{fallback()}finally{view.close()}
  }
  // Preloaded films use one persistent video source. Short MP4s remain for
  // on-demand playback after a change of orientation.
  const videos=new Map()
  let localLoad=null,clips,span,base=-1,loading=-1,seeking=-1,direction=1
  function releaseLocalVideo(){
    localLoad?.abort()
    localLoad=null
    for(const item of videos.values())drop(item)
    videos.clear()
    clips=null;base=loading=seeking=-1
  }
  function drop(item){
    item.controller.abort()
    if(item.url)URL.revokeObjectURL(item.url)
  }
  function clipAt(start){
    const found=videos.get(start)
    if(found){
      videos.delete(start);videos.set(start,found)
      return found.request
    }
    const item={controller:new AbortController()}
    const blob=prepared()?.blobs[start/span]
    const [name,head]=clips.files[start/span]
    const length=clips.offsets[Math.min(start+span,end+1)]-clips.offsets[start]+head
    async function load(){
      if(blob)return item.url=URL.createObjectURL(blob)
      const response=await fetch('media/'+name,{signal:item.controller.signal,cache:'force-cache'})
      if(response.status>=500)throw new TypeError('Film '+response.status)
      if(!response.ok)throw Error('Film '+response.status)
      const data=await response.arrayBuffer()
      if(data.byteLength!==length)throw new TypeError('Incomplete film')
      if(!item.controller.signal.aborted){
        item.url=URL.createObjectURL(new Blob([data],{type:'video/mp4'}))
        return item.url
      }
    }
    item.request=load().catch(error=>{
      if(!item.controller.signal.aborted&&error instanceof TypeError)return load()
      throw error
    }).catch(error=>{
      if(videos.get(start)===item)videos.delete(start)
      throw error
    })
    videos.set(start,item)
    for(const [key,value] of videos){
      if(videos.size<=5)break
      if(key!==base&&key!==loading&&key!==start){drop(value);videos.delete(key)}
    }
    return item.request
  }
  function nativePaint(frame){
    try{
      if(ctx){
        if(canvas.width!==native.videoWidth||canvas.height!==native.videoHeight){
          canvas.width=native.videoWidth;canvas.height=native.videoHeight
        }
        ctx.drawImage(native,0,0)
      }
      finish(frame)
    }catch{failure()}
  }
  function lookAhead(start){
    const step=touring?span:direction*span
    const ahead=touring&&!navigator.connection?.saveData?3:1
    for(let i=1;i<=ahead;i++){
      const next=start+step*i
      if(next<0||next>end)break
      if(!videos.has(next))clipAt(next).catch(()=>{})
    }
  }
  function nativeSeek(){
    if(!playing||worker||!clips)return
    const start=Math.floor(target/span)*span
    if(start!==base){
      if(loading===start)return
      const session=localLoad
      loading=start
      clipAt(start).then(url=>{
        if(!url||session!==localLoad||loading!==start)return
        base=start;loading=seeking=-1;ready=false
        native.src=url
      }).catch(()=>{if(session===localLoad&&loading===start)failure()})
      if(touring)lookAhead(start)
      return
    }
    loading=-1
    if(!ready||native.seeking||seeking!==-1||last===target)return
    lookAhead(base)
    const local=target-base
    if(Math.abs(native.currentTime*fps-local)<.1&&native.readyState>=2){nativePaint(target);return}
    seeking=target;native.currentTime=(local+.05)/fps
  }
  native.addEventListener('loadedmetadata',()=>{ready=true;nativeSeek()})
  native.addEventListener('loadeddata',nativeSeek)
  native.addEventListener('seeked',()=>{
    if(!playing||worker||!ready||seeking<0||native.seeking)return
    const just=seeking
    seeking=-1
    if(native.readyState>=2&&(last<0||Math.abs(just-target)<Math.abs(last-target)))nativePaint(just)
    if(last!==target)nativeSeek()
  })
  native.addEventListener('error',()=>{if(playing&&!worker&&native.getAttribute('src')&&native.error)failure()})
  async function fallback(){
    if(!playing||localLoad)return
    if(worker){
      worker.terminate();worker=null
      if(av1&&!prepared()){
        av1=false
        idle();guard();openWorker()
        return
      }
    }
    nativeOnly=true
    idle()
    ready=false
    native.preload='auto'
    const session=localLoad=new AbortController()
    guard()
    try{
      const bundle=prepared()
      let meta=bundle?.meta
      if(bundle&&!bundle.stream&&meta.header){
        // Reassemble the exact fast-start MP4 from Blob slices without
        // copying decoded frames or changing src on each chapter boundary.
        const header=Uint8Array.from(atob(meta.header),s=>s.charCodeAt(0))
        const parts=bundle.blobs.map((blob,i)=>blob.slice(meta.clips[i][1]))
        const movie=new Blob([header,...parts],{type:'video/mp4'})
        if(movie.size!==meta.offsets.at(-1))throw Error('Invalid movie size')
        span=end+1;base=0;clips={files:[]}
        const url=URL.createObjectURL(movie)
        videos.set(0,{controller:session,url})
        native.src=url
        return
      }
      if(!meta){
        const res=await fetch('media/'+rendition()+'.json?v=5',{signal:session.signal})
        if(!res.ok)throw Error('Film index '+res.status)
        meta=await res.json()
      }
      if(session!==localLoad)return
      // Portable unsegmented masters can still be viewed during authoring.
      if(!meta.clips){
        span=end+1
        clips={files:[[source+'.mp4',meta.offsets[0]]],offsets:meta.offsets}
      }else{
        span=meta.span||meta.gop*3
        clips={files:meta.clips,offsets:meta.offsets}
      }
      nativeSeek()
    }catch{if(session===localLoad)failure()}
  }
  function failure(){
    if(!playing)return
    if(warming){warming(false);return}
    if(av1){
      av1=false
      releaseLocalVideo()
      native.removeAttribute('src');native.load()
      idle();fallback()
      return
    }
    stop()
    forced=true
    window.tour.mode('still',false)
    window.Campus.notice(window.MineCGSI18n.t('无法播放漫游，已切换为静态阅读。'))
  }
  function start(frame){
    if(playing)return
    playing=true;source=variant();target=frame;av1=preferAV1
    guard()
    if(nativeOnly){fallback();return}
    openWorker()
  }
  function openWorker(){
    try{
      worker=new Worker('decoder.js?v=8')
      worker.onmessage=accept
      worker.onerror=e=>{if(e.target===worker)fallback()}
      worker.postMessage({init:rendition(),frame:target,touring,loaded:prepared()})
    }catch{fallback()}
  }
  function stop(){
    idle()
    playing=false;last=-1;seeking=-1;ready=false
    if(worker){worker.terminate();worker=null}
    if(native.getAttribute('src')){native.pause();native.removeAttribute('src');native.load()}
    releaseLocalVideo()
    world.removeAttribute('data-paint')
  }
  // Exercise an actual nonzero seek and its return to the poster before
  // releasing the scroll lock. Keep that same decoder alive for the tour.
  function prepare(film,signal){
    stop()
    loaded=film
    preferAV1=av1=film.name.endsWith('-av')
    return new Promise(resolve=>{
      const cancel=()=>warming?.(false)
      warming=ok=>{
        signal.removeEventListener('abort',cancel)
        warming=null
        if(!ok){stop();loaded=null}
        resolve(ok)
      }
      signal.addEventListener('abort',cancel,{once:true})
      start(2)
    })
  }
  function want(n){
    if(n===0&&!playing)return
    const next=Math.min(end,Math.max(0,Math.round(n)))
    if(!playing){start(next);return}
    if(next===target)return
    direction=next>target?1:-1
    target=next
    if(target===last)idle()
    else guard()
    if(next===0){world.removeAttribute('data-paint');receive(0)}
    if(worker)worker.postMessage({frame:next})
    else nativeSeek()
  }
  function resize(){
    if(!playing||source===variant())return
    const to=target
    stop()
    if(to>0)start(to)
  }
  document.addEventListener('visibilitychange',()=>{
    if(!playing||!worker)return
    if(document.hidden){worker.postMessage({pause:true});idle()}
    else{worker.postMessage({frame:target});guard()}
  })
  function tour(active){
    touring=active
    if(worker)worker.postMessage({touring})
    else if(touring&&clips&&base>=0)lookAhead(base)
  }
  window.Film={want,stop,resize,tour,listen:callback=>receive=callback,
    variant,preferAV1,prepare,
    status:()=>({last:Math.max(0,last),target,source,codec:av1?'av1':'h264',renderer:forced?'still':!playing?'poster':worker?'WebCodecs':'video'})}
})()
