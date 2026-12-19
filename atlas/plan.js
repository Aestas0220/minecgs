// Static overhead rendering from the same block columns as Atlas. CSS pixels per block.
import {origin,extent,clamp,presets,placeLabels} from './camera.js'
const $=s=>document.querySelector(s),plane=$('.plan'),image=$('.plan img')
const query=new URLSearchParams(location.search),selected=$('#place')
const names=Object.keys(presets),[W,H]=extent
let en=query.get('lang')==='en',place=names.includes(query.get('view'))?query.get('view'):'campus'
let width,height,scale,min,x,z,dirty=0
const send=type=>{if(window!==parent)parent.postMessage({type:'minecgs:'+type,place},location.origin)}
const t=(zh,eng)=>en?eng:zh
function language(){
  document.documentElement.lang=t('zh-CN','en')
  $('#edition').textContent=t('平面图存档','Plan snapshot')+' · 2026.12.19'
  const label=t('校园平面图','Campus plan')
  document.title='MineCGS Atlas · '+label
  plane.setAttribute('aria-label',label)
  selected.setAttribute('aria-label',t('地点','Location'))
  const titles=names.map(id=>t(...placeLabels[id]))
  selected.replaceChildren(...titles.map((name,i)=>new Option(name,names[i])))
  selected.value=place
  for(const [id,text] of Object.entries({home:t('回到校园全景','Reset view'),plus:t('放大','Zoom in'),minus:t('缩小','Zoom out'),help:t('操作指南','Map controls')})){
    $('#'+id).title=text
    $('#'+id).setAttribute('aria-label',text)
  }
  $('#fit').textContent=t('全图','Fit map')
  $('#guide').textContent=t('拖动或用方向键移动地图。滚轮、双指或加减键缩放，Home 键回到校园。\n北在上方。每两格约为一米。',
    'Drag or use the arrow keys to pan. Scroll, pinch or use + and − to zoom. Home returns to campus.\nNorth is up. Two blocks represent about one metre.')
}
language()
window.addEventListener('message',e=>{
  if(e.source!==parent||e.origin!==location.origin)return
  if(e.data?.type==='minecgs:visit'&&names.includes(e.data.place))go(e.data.place)
  if(e.data?.type==='minecgs:lang'&&['zh','en'].includes(e.data.lang)){
    en=e.data.lang==='en'
    language()
  }
})
function paint(){
  dirty=0
  const bound=(n,size,view)=>size*scale<=view?size*.5:clamp(n,view*.5/scale,size-view*.5/scale)
  x=bound(x,W,width);z=bound(z,H,height)
  image.style.transform='translate3d('+(width*.5-x*scale)+'px,'+(height*.5-z*scale)+'px,0) scale('+scale+')'
  plane.classList.toggle('near',scale>=1.5)
  const step=[500,200,100,50,25,10,5,2,1].find(n=>n*2*scale<111)||1
  $('#ruler i').style.width=step*2*scale+'px'
  $('#ruler span').textContent=step+' m'
}
function request(){if(!dirty)dirty=requestAnimationFrame(paint)}
function go(id,fit=false){
  place=id
  const [east,south,,distance]=presets[id]
  x=fit?W*.5:east-origin[0];z=fit?H*.5:south-origin[2]
  scale=fit?min:clamp(id==='campus'?Math.min(width/785,height/1330):Math.min(width,height)/distance,min,10)
  selected.value=id;send('place');request()
}
function size(){
  width=plane.clientWidth;height=plane.clientHeight
  min=Math.min(width/W,height/H)
  if(!scale)go(place)
  else{scale=Math.max(min,scale);request()}
}
size()
new ResizeObserver(size).observe(plane)
function zoom(delta,px=width/2,py=height/2){
  const next=clamp(scale*delta,min,10)
  x+=(px-width/2)*(1/scale-1/next);z+=(py-height/2)*(1/scale-1/next)
  scale=next;request()
}
const fingers=new Map()
function gesture(){
  const [a,b]=fingers.values()
  if(!a)return
  if(!b)return {...a,dist:0}
  return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.hypot(a.x-b.x,a.y-b.y)}
}
plane.onpointerdown=e=>{
  if(e.button!==0)return
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  plane.setPointerCapture(e.pointerId)
}
plane.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return
  const before=gesture()
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})
  const after=gesture()
  x-=(after.x-before.x)/scale;z-=(after.y-before.y)/scale
  if(before.dist>2&&after.dist>2)zoom(after.dist/before.dist,after.x,after.y)
  request()
}
plane.onlostpointercapture=plane.onpointercancel=plane.onpointerup=e=>fingers.delete(e.pointerId)
plane.addEventListener('wheel',e=>{
  e.preventDefault()
  zoom(Math.exp(clamp(-e.deltaY*(e.deltaMode?.05:e.ctrlKey?.009:.00165),-.6,.6)),e.clientX,e.clientY)
},{passive:false})
plane.ondblclick=e=>zoom(1.8,e.clientX,e.clientY)
$('#home').onclick=()=>go('campus')
$('#fit').onclick=()=>go('campus',true)
$('#plus').onclick=()=>zoom(1.47)
$('#minus').onclick=()=>zoom(1/1.47)
$('#help').onclick=()=>{
  const guide=$('#guide')
  guide.hidden=!guide.hidden
  $('#help').setAttribute('aria-expanded',String(!guide.hidden))
}
selected.onchange=()=>go(selected.value)
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){send('close-map');return}
  if(e.altKey||e.metaKey||e.ctrlKey||e.target===selected)return
  switch(e.key){
    case 'Home':go('campus');break
    case '+':case '=':zoom(1.35);break
    case '-':zoom(1/1.35);break
    case 'ArrowUp':z-=50/scale;break
    case 'ArrowDown':z+=50/scale;break
    case 'ArrowLeft':x-=50/scale;break
    case 'ArrowRight':x+=50/scale;break
    default:return
  }
  e.preventDefault();request()
})
image.decode().then(()=>send('map-ready'),()=>send('unsupported'))
