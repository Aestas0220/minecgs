import {Renderer,manifest,liveRoot} from './atlas/gpu.js?v=13'
import {origin} from './atlas/camera.js?v=6'
import {route} from './route.js'

const rad=Math.PI/180
const screen=matchMedia('(max-aspect-ratio:1/1)')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const clamp=n=>Math.max(0,Math.min(1,n))

export async function live(progress,adapter){
  const world=document.querySelector('.world')
  const canvas=document.createElement('canvas')
  canvas.id='live'
  let ready=false,failed=false,playing=true,visible=true,scheduled=0,windTimer=0
  let target=0,last=0,tall=screen.matches,notify=()=>{},error
  const renderer=new Renderer(canvas,invalidate,fail)
  world.insertBefore(canvas,world.querySelector('.film-shade'))
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    if(visible)invalidate()
  })
  function dispose(){
    playing=false
    cancelAnimationFrame(scheduled)
    clearTimeout(windTimer)
    clearInterval(syncTimer)
    document.removeEventListener('visibilitychange',sync)
    observer.disconnect()
    document.removeEventListener('visibilitychange',invalidate)
    document.removeEventListener('close',invalidate,true)
    for(const w of renderer.pool.workers)w.terminate()
    renderer.device?.destroy()
    canvas.remove()
    delete world.dataset.paint
  }
  function fail(e){
    error=e
    if(!ready||failed)return
    failed=true
    dispose()
    console.warn('Atlas',e)
    window.tour?.mode('still',false)
    document.querySelectorAll('[data-switch]').forEach(link=>link.href='?render=film')
  }
  function invalidate(){
    if(!ready||!playing||!visible||scheduled||document.hidden)return
    scheduled=requestAnimationFrame(()=>{
      scheduled=0
      if(!playing||!visible||document.hidden)return
      try{draw()}catch(e){fail(e)}
    })
  }
  function draw(){
    tall=screen.matches
    const [,x,y,z,yaw,down,bank,zoom]=route(target,tall)
    renderer.filmAspect=tall?1:1.6
    renderer.skyTime=.54*clamp((target-2020)/176)+.46*clamp((target-2196)/353)
    renderer.wind=.000044*target+(reduced.matches?0:performance.now()*.000002)
    renderer.draw({
      x:x-origin[0],y:y-origin[1],z:z-origin[2],distance:0,
      tilt:(90-down)*rad,yaw:(180-yaw)*rad,bank:bank*rad,
      fov:2*Math.atan(Math.tan(33.5*rad)/zoom)/rad
    })
    if(error)throw error
    world.dataset.paint='atlas'
    const changed=last!==target
    last=target
    if(changed)notify(Math.round(last))
    clearTimeout(windTimer)
    if(ready&&down<30&&!reduced.matches&&!document.querySelector('dialog[open]')){
      windTimer=setTimeout(invalidate,160)
    }
  }
  let timeout,index,syncTimer,syncing=false,percent=0
  const advance=n=>{
    if(failed)return
    percent+=n
    progress(Math.min(95,percent))
  }
  async function boot(){
    advance(5)
    // The central gate spans two 128-block cells. Queue its actual mesh
    // and the block sheet before the distant campus or lighting pages.
    const gpu=renderer.init(adapter).then(()=>{
      if(failed)renderer.device.destroy()
      else advance(13)
    })
    const meta=manifest().then(m=>{
      index=m
      advance(8)
      return m
    })
    const near=meta.then(m=>{
      if(failed)return
      const gateTiles=m.tiles.filter(([x,z])=>z===1408&&(x===640||x===768))
      return Promise.all(gateTiles.map(async tile=>{
        const data=await renderer.pool.request(tile[10],tile[12])
        advance(8)
        return [tile[10],data]
      }))
    })
    const sheet=meta.then(async m=>{
      if(failed)return
      const data=m.patterns?await renderer.pool.request(m.patterns,512*512*4):null
      advance(7)
      return data
    })
    const scene=Promise.all([gpu,meta]).then(()=>!failed&&renderer.refresh(index,true,advance))
    const [meshes,pixels]=await Promise.all([near,sheet,scene])
    if(failed)return
    if(pixels)renderer.installSheet(pixels)
    for(const [key,data] of meshes){
      const mesh=renderer.mesh(data,true)
      renderer.cache.set(key,{...mesh,last:0})
      renderer.cacheBytes+=mesh.bytes
    }
    renderer.suspend=true
    draw()
    renderer.suspend=false
    await renderer.device.queue.onSubmittedWorkDone()
    if(error)throw error
  }
  try{
    await Promise.race([boot(),new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Atlas load timeout')),15000)
    })])
  }catch(e){
    failed=true
    dispose()
    throw e
  }finally{clearTimeout(timeout)}
  ready=true
  // Never block entry on the map host. The film keeps the complete gate
  // from the last edition until both gate cells have their new lighting.
  async function sync(){
    if(!liveRoot||failed||syncing||!playing||!visible||document.hidden||renderer.partial)return
    syncing=true
    renderer.syncDisplays()
    try{
      const next=await manifest(renderer.version,liveRoot)
      if(!next||failed||!playing||!visible||document.hidden)return
      if(next.unlit?.some(id=>id===170||id===171))return
      await renderer.refresh(next)
    }catch(e){console.warn('Atlas keeping previous tour',e)}
    finally{syncing=false}
  }
  async function expand(tries=0){
    if(failed)return
    try{
      if(renderer.partial)await renderer.refresh(index)
      if(liveRoot&&!failed){
        document.addEventListener('visibilitychange',sync)
        syncTimer=setInterval(sync,15000)
        sync()
      }
    }
    catch(e){
      console.warn('Atlas background load',e)
      if(!failed&&tries<3)setTimeout(()=>expand(tries+1),5000*(tries+1))
    }
  }
  // Let the opening draw reach the screen before scheduling the full pack.
  requestAnimationFrame(()=>expand())
  observer.observe(world)
  document.addEventListener('visibilitychange',invalidate)
  document.addEventListener('close',invalidate,true)
  progress(100)
  invalidate()
  return {
    continuous:true,
    want(f){
      if(failed)return
      const changed=!playing||f!==target
      playing=true
      target=f
      if(changed&&visible&&!document.hidden){
        // Already inside the scroll RAF. Avoid a second frame of input latency.
        cancelAnimationFrame(scheduled)
        scheduled=0
        try{draw()}catch(e){fail(e)}
      }
    },
    resize:invalidate,listen:fn=>notify=fn,tour(){},
    stop(){playing=false;delete world.dataset.paint},
    status:()=>({last:Math.round(last),target,source:tall?'tall':'wide',
      renderer:failed?'still':'Atlas',...renderer.stats})
  }
}
