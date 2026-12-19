import {Renderer,manifest} from './atlas/gpu.js?v=6'
import {origin} from './atlas/camera.js?v=6'
import {route} from './route.js'

const rad=Math.PI/180
const screen=matchMedia('(max-aspect-ratio:1/1)')
const reduced=matchMedia('(prefers-reduced-motion:reduce)')
const clamp=n=>Math.max(0,Math.min(1,n))

export async function live(progress){
  const world=document.querySelector('.world')
  const canvas=document.createElement('canvas')
  canvas.id='live'
  world.insertBefore(canvas,world.querySelector('.film-shade'))
  let ready=false,failed=false,playing=true,visible=true,scheduled=0,windTimer=0
  let target=0,last=0,tall=screen.matches,notify=()=>{},error
  let sampledAt=0,slow=0,fast=0
  // Space out GPU timings. Changing the depth target every frame stalls mobile GPUs.
  function budget(ms){
    slow=ms>14?slow+1:0
    fast=ms<7?fast+1:0
    if(slow>=3||fast>=10){
      renderer.scale=Math.min(1,Math.max(.62,renderer.scale+(slow>=3?-.14:.07)))
      fast=slow=0
    }
  }
  const renderer=new Renderer(canvas,invalidate,fail)
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    if(visible)invalidate()
  })
  function dispose(){
    playing=false
    cancelAnimationFrame(scheduled)
    clearTimeout(windTimer)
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
    const now=performance.now()
    const sample=target!==last&&now-sampledAt>200
    if(sample)sampledAt=now
    renderer.draw({
      x:x-origin[0],y:y-origin[1],z:z-origin[2],distance:0,
      tilt:(90-down)*rad,yaw:(180-yaw)*rad,bank:bank*rad,
      fov:2*Math.atan(Math.tan(33.5*rad)/zoom)/rad
    },sample?budget:undefined)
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
  let timeout
  try{
    progress(5)
    const boot=async()=>{
      await renderer.init()
      if(failed){renderer.device.destroy();return}
      progress(22)
      const index=await manifest()
      if(failed)return
      progress(34)
      await renderer.refresh(index)
      if(failed)return
      progress(62)
      draw()
      const start=performance.now()
      while(renderer.pending&&performance.now()-start<6000){
        await new Promise(resolve=>setTimeout(resolve,55))
        if(failed)return
        draw()
        if(renderer.sunReady&&renderer.sheet&&renderer.drawList.some(({tile,lod})=>
          lod===2&&tile.x<=793.5&&tile.x+tile.w>793.5&&tile.z<=1476&&tile.z+tile.d>1476))break
      }
      progress(94)
      await renderer.device.queue.onSubmittedWorkDone()
      if(error)throw error
    }
    await Promise.race([boot(),new Promise((_,reject)=>{
      timeout=setTimeout(()=>reject(Error('Atlas load timeout')),30000)
    })])
  }catch(e){
    failed=true
    dispose()
    throw e
  }finally{clearTimeout(timeout)}
  ready=true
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
