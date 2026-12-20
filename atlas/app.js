import {Renderer,manifest,liveRoot} from './gpu.js?v=13';
import {presets,placeLabels,pose,ground,extent,clamp,wrap} from './camera.js?v=6';

const $=id=>document.getElementById(id);
const canvas=document.querySelector('canvas');
const params=new URLSearchParams(location.search);
const embedded=window!==window.top;
const test=params.has('bench');
let en=(params.get('lang')||navigator.language||'zh').toLowerCase().slice(0,2)!=='zh';
const t=(cn,eng)=>en?eng:cn;
const choices=Object.keys(presets);
const hosts=[location.origin,'https://minecgs.com','https://www.minecgs.com'];
const referrer=document.referrer&&new URL(document.referrer).origin;
let host=hosts.includes(referrer)?referrer:null;
let snapshot='';
let bake,showUntil=0,hideTimer;
// The current server publishes pending IDs. Count actual completions, not
// just changes in queue length (edits can add work between two polls).
function recordBake(m){
  const missing=new Set(m.unlit||[]),now=Date.now();
  if(!missing.size){bake=null;showBake();return;}
  if(!bake)bake={start:now,last:now,done:0,missing};
  for(const id of bake.missing)if(!missing.has(id)){bake.done++;bake.last=now;}
  bake.missing=missing;
  bake.eta=m.bakeSeconds;
  showBake();
}
function showBake(ms=0){
  const el=$('bake'),now=Date.now();
  if(ms)showUntil=now+ms;
  el.hidden=!bake||now>=showUntil||!$('guide').hidden;
  if(el.hidden)return;
  const n=bake.missing.size;
  // Before observing enough batches, use the legacy worker's measured
  // single-GPU throughput. A server estimate takes precedence when present.
  const observed=(now-bake.start)/1000;
  const seconds=Number.isFinite(bake.eta)&&bake.eta>0?bake.eta:
    n*(bake.done>=3&&observed>=90?observed/bake.done:Math.min(105,65+80/n));
  const minutes=Math.ceil(seconds/60);
  const duration=minutes>=60?(Math.ceil(minutes/30)/2)+t(' 小时',' h'):minutes+t(' 分钟',' min');
  $('bake-time').textContent=now-bake.last>600000?t('等待进度更新','Awaiting progress'):
    t('预计还需 ','About ')+duration+t('',' left');
  $('bake-progress').value=240-n;
  $('bake-count').textContent=t('已烘焙 ','Baked ')+(240-n)+' / 240';
  $('bake-mode').textContent=$('lighting').value==='vanilla'?t('Vanilla 无需等待','Vanilla is live'):
    t('待更新区保留上次光影','Previous bake in pending areas');
  clearTimeout(hideTimer);
  hideTimer=setTimeout(()=>{el.hidden=true;},showUntil-now);
}
function send(type){
  if(embedded&&host&&!test)parent.postMessage({type:'minecgs:'+type,place:$('place').value||initial},host);
}
if(embedded)window.addEventListener('keydown',e=>{
  if(e.key==='Escape')send('close-map');
});
function language(){
const selection=$('place').value,mode=$('quality').value,lighting=$('lighting').value;
$('place').replaceChildren();$('quality').replaceChildren();$('lighting').replaceChildren();
document.documentElement.lang=t('zh-CN','en');
document.title=t('MineCGS Atlas · 校园地图','MineCGS Atlas · Campus map');
$('edition').hidden=!snapshot;
if(snapshot)$('edition').textContent=t('地图快照','Snapshot')+' · '+snapshot;
const tips={home:t('回到校园全景','Reset view'),north:t('正北朝上','Face north'),top:t('切换俯视与倾斜','Toggle overhead view'),
 plus:t('放大','Zoom in'),minus:t('缩小','Zoom out'),full:t('切换全屏','Toggle full screen'),help:t('操作指南','Map controls')};
for(const el of document.querySelectorAll('[data-tip]')){
  el.title=tips[el.dataset.tip];el.setAttribute('aria-label',el.title);
}
$('guide').textContent=t('拖动平移，滚轮或双指缩放。\n按住 Alt 或右键拖动旋转和倾斜，触屏用双指旋转、上下拖动。\n方向键平移，Q / E 旋转，Home 复位。\n比例尺为视图中心附近的估算值。',
  'Drag to pan. Scroll or pinch to zoom.\nAlt-drag or right-drag to orbit. Twist or slide two fingers to rotate or tilt.\nArrow keys pan, Q / E rotate, Home resets.\nScale is approximate at the view centre.');
$('place').setAttribute('aria-label',t('地点','Location'));
$('quality').setAttribute('aria-label',t('渲染精度','Detail'));
$('lighting').setAttribute('aria-label',t('地图类型','Map type'));
$('lighting').add(new Option(t('白天','Day'),'day'));
$('lighting').add(new Option(t('黄昏','Sunset'),'sunset'));
$('lighting').add(new Option(t('夜晚','Night'),'night'));
$('lighting').add(new Option('Vanilla','vanilla'));
canvas.setAttribute('aria-label',t('校园三维地图','3D campus map'));
for(const k of choices)$('place').add(new Option(t(...placeLabels[k]),k));
for(const [value,name] of [['auto',t('均衡','Balanced')],['detail',t('精细','Detailed')],['base',t('轻量','Light')]])
  $('quality').add(new Option(name,value));
$('text').textContent=t('正在载入校园','Loading campus');
if(selection)$('place').value=selection;
if(mode)$('quality').value=mode;
if(lighting)$('lighting').value=lighting;
showBake();
}
language();
if(embedded)window.addEventListener('message',e=>{
  if(e.source!==parent||!hosts.includes(e.origin)||(host&&e.origin!==host))return;
  host=e.origin;
  if(e.data?.type==='minecgs:connect'){
    if(stopped)send('unsupported');
    else if(ready)send('map-ready');
  }
  if(e.data?.type==='minecgs:visit'&&ready&&choices.includes(e.data.place))visit(e.data.place);
  if(e.data?.type==='minecgs:lang'&&['zh','en'].includes(e.data.lang)){
    en=e.data.lang==='en';language();
  }
});
$('full').hidden=embedded||!document.documentElement.requestFullscreen;
if(test)for(const el of document.querySelectorAll('header,nav,footer,#ruler'))el.hidden=true;

let ready=false,stopped=false,visible=true,scheduled=0,anim=null,refreshing=false;
let camera=pose(presets.campus),goal={...camera},currentPreset='campus';
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const initial=choices.includes(params.get('view'))?params.get('view'):'campus';
const pointer=new Map();
function fail(err){
  if(stopped)return;
  console.error(err);stopped=true;
  $('loading').hidden=true;
  $('text').textContent=t('暂时无法显示三维地图。','3D unavailable.');
  $('fallback').textContent=t('查看校园平面图','Open 2D map');
  $('fallback').href='./plan.html?view='+initial+'&lang='+t('zh','en');
  $('message').hidden=false;$('fallback').hidden=false;
  send('unsupported');
}
const renderer=new Renderer(canvas,invalidate,fail);
if(['auto','base','detail'].includes(params.get('quality')))$('quality').value=params.get('quality');
renderer.mode=$('quality').value;
$('quality').onchange=()=>{renderer.mode=$('quality').value;invalidate();};
let choice=params.get('lighting');
if(!choice&&!test)try{choice=localStorage.getItem('minecgs:atlas:lighting');}catch{}
if(choice==='classic')choice='vanilla';
if(choice==='sunlit')choice='day';
if(['day','vanilla','sunset','night'].includes(choice))$('lighting').value=choice;
function lighting(){
  const value=$('lighting').value;
  renderer.sunlit=value!=='vanilla';
  renderer.skyTime=value==='night'?1:value==='sunset' ? .54 : 0;
}
lighting();
$('lighting').onchange=()=>{
  lighting();
  showBake(7000);
  try{localStorage.setItem('minecgs:atlas:lighting',$('lighting').value);}catch{}
  invalidate();
};
for(const event of ['pointerdown','focus','pointerenter','click','keydown'])
  $('lighting').addEventListener(event,()=>showBake(7000));
canvas.addEventListener('pointerdown',()=>{showUntil=0;showBake();});
function invalidate(){
  if(!stopped&&ready&&!scheduled&&visible&&!document.hidden)scheduled=requestAnimationFrame(render);
}
function bounds(c){
  c.x=clamp(c.x,0,extent[0]);c.z=clamp(c.z,0,extent[1]);
  c.tilt=clamp(c.tilt,0,Math.PI*.5);c.distance=clamp(c.distance,5,3150);
  c.y=clamp(c.y,0,210);
  return c;
}
function move(to,ms=340){
  goal=bounds({...to});
  goal.yaw=camera.yaw+wrap(goal.yaw-camera.yaw);
  if(!ms||reduced.matches){camera={...goal};anim=null;}
  else anim={from:{...camera},start:performance.now(),duration:ms};
  invalidate();
}
function visit(name,ms=620){
  currentPreset=name;
  $('place').value=name;
  const c=pose(presets[name]);
  const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
  if(name==='west'&&aspect<=1){
    c.yaw=Math.PI/3;
    c.distance=Math.max(406,212/Math.max(aspect,.1));
  }else if(aspect<1)c.distance*=Math.min(1.9,1/Math.pow(aspect,.7));
  if(!test&&ms)renderer.focus(c);
  move(c,ms);
  send('place');
}
// Idle sky ticks only for views near the horizon. No redraw for overhead maps.
setInterval(()=>{
  if(!test&&!reduced.matches&&renderer.sunlit&&camera.tilt>1.08&&!anim)invalidate();
},160);
function render(time){
  scheduled=0;
  if(!ready||stopped||!visible||document.hidden)return;
  if(anim){
    const p=clamp((time-anim.start)/anim.duration,0,1),s=p*p*(3-2*p);
    for(const k in goal)camera[k]=anim.from[k]*(1-s)+goal[k]*s;
    if(p>=1)anim=null;else invalidate();
  }
  try{
    if(!test&&!reduced.matches)renderer.wind=time*.000002;
    const s=renderer.draw(camera);
    $('north').firstElementChild.style.transform='rotate('+camera.yaw+'rad)';
    const ratio=canvas.clientHeight/Math.tan(camera.fov*Math.PI/360)/camera.distance;
    const metres=[.1,.2,.5,1,2,5,10,20,50,100,200,500,1000].find(v=>v*ratio>=45)||1000;
    $('ruler').firstElementChild.textContent=metres<1?metres*100+' cm':metres+' m';
    $('ruler').lastElementChild.style.width=Math.round(ratio*metres)+'px';
    if(params.has('stats')){
      $('hud').hidden=false;
      $('hud').dataset.orbit=[camera.yaw,camera.tilt].map(x=>x.toFixed(6)).join(',');
      const focus=renderer.drawList.find(({tile:t})=>camera.x>=t.x&&camera.x<t.x+t.w&&camera.z>=t.z&&camera.z<t.z+t.d);
      $('hud').dataset.focus=focus?.lod===2 ? focus.tile.high : focus?.lod===1 ? focus.tile.mid : '';
      $('hud').textContent=s.width+' × '+s.height+'  ·  '+Math.round(s.quads/1000)+'k  ·  '+s.lods.join('/')+'  ·  '+s.pending;
    }
  }catch(e){fail(e);}
}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){
  currentPreset=null;
  const c={...goal},p=ground(c,canvas.clientWidth,canvas.clientHeight,x,y);
  c.distance=clamp(c.distance*factor,5,3150);
  const q=ground(c,canvas.clientWidth,canvas.clientHeight,x,y);
  c.x+=p[0]-q[0];c.z+=p[1]-q[1];
  move(c,155);
}
function pan(dx,dy,c){
  const s=2*Math.tan(c.fov*Math.PI/360)*c.distance/canvas.clientHeight;
  const sx=dx*s,sy=dy*s/Math.max(.36,Math.cos(c.tilt)),a=Math.cos(c.yaw),b=Math.sin(c.yaw);
  c.x-=sx*a+sy*b;c.z-=sy*a-sx*b;
}
function pair(){
  const [p,q]=pointer.values();
  return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,dist:Math.max(4,Math.hypot(q.x-p.x,q.y-p.y)),angle:Math.atan2(q.y-p.y,q.x-p.x)};
}
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0&&e.button!==2)return;
  canvas.setPointerCapture(e.pointerId);
  pointer.set(e.pointerId,{x:e.clientX,y:e.clientY});
  anim=null;goal={...camera};
});
canvas.addEventListener('pointermove',e=>{
  const p=pointer.get(e.pointerId);
  if(!p)return;
  const old=pointer.size===2?pair():null;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  p.x=e.clientX;p.y=e.clientY;
  const c={...camera};currentPreset=null;
  if(old){
    const now=pair();
    c.yaw+=wrap(now.angle-old.angle);
    c.distance*=old.dist/now.dist;
    c.tilt+=(old.y-now.y)*.005;
    pan(now.x-old.x,0,c);
  }else if(e.buttons&2){
      // Right drag reverses horizontal orbit only. Vertical movement shares
      // the same pitch direction as Alt-drag and the two-finger gesture.
      c.yaw-=dx*.006;c.tilt-=dy*.005;
  }else if(e.altKey||e.ctrlKey||e.shiftKey){
    c.yaw+=dx*.006;c.tilt-=dy*.005;
  }else pan(dx,dy,c);
  move(c,0);
});
for(const evt of ['pointerup','pointercancel','lostpointercapture'])
  canvas.addEventListener(evt,e=>pointer.delete(e.pointerId));
canvas.addEventListener('wheel',e=>{
  e.preventDefault();
  zoom(Math.exp(clamp(e.deltaY*(e.deltaMode===1 ? .038 : .00135),-.56,.56)),e.clientX,e.clientY);
},{passive:false});
canvas.addEventListener('dblclick',e=>zoom(.48,e.clientX,e.clientY));
canvas.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  const key=e.key.toLowerCase(),c={...goal};
  if(key==='home'){visit('campus');return;}
  if(key==='+'||key==='='){zoom(.72);return;}
  if(key==='-'){zoom(1.38);return;}
  if(key==='q')c.yaw-=.18;
  else if(key==='e')c.yaw+=.18;
  else if(key==='arrowleft')pan(46,0,c);
  else if(key==='arrowright')pan(-46,0,c);
  else if(key==='arrowup')pan(0,46,c);
  else if(key==='arrowdown')pan(0,-46,c);
  else return;
  e.preventDefault();currentPreset=null;move(c,120);
});
$('help').onclick=()=>{
  $('guide').hidden=!$('guide').hidden;
  showBake();
  $('help').setAttribute('aria-expanded',String(!$('guide').hidden));
};
$('home').onclick=()=>visit('campus');
$('plus').onclick=()=>zoom(.67);
$('minus').onclick=()=>zoom(1.5);
$('north').onclick=()=>{currentPreset=null;move({...goal,yaw:0});};
$('top').onclick=()=>{currentPreset=null;move({...goal,tilt:goal.tilt>.05?0:.78});};
$('place').onchange=()=>visit($('place').value);
$('full').onclick=()=>document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen();
document.addEventListener('visibilitychange',()=>{if(!document.hidden){invalidate();check();}});
new ResizeObserver(()=>{if(ready&&currentPreset&&!test&&!pointer.size&& !anim)visit(currentPreset,0);else invalidate();}).observe(canvas);
new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;if(visible){invalidate();check();}}).observe(canvas);
// Pages always ships the latest viewer. Live bakes replace only the data,
// after the full candidate passes validation. This works outside the iframe too.
async function check(){
  if((snapshot&&!liveRoot)||!visible||document.hidden||!ready||stopped||test||refreshing)return;
  refreshing=true;
  renderer.syncDisplays();
  try{
    const next=await manifest(renderer.version,liveRoot);
    if(next){
      recordBake(next);
      await renderer.refresh(next);
    }
    if(snapshot){snapshot='';language();}
  }
  catch(err){console.warn('Keeping previous map',err);}
  finally{refreshing=false;}
}
async function main(){
  const [m]=await Promise.all([manifest(),renderer.init()]);
  renderer.syncDisplays();
  await renderer.refresh(m);
  recordBake(m);
  snapshot=/^\d{4}\.\d{2}\.\d{2}$/.test(m.edition)?m.edition:'';
  if(snapshot)language();
  ready=true;
  visit(initial,0);
  $('message').hidden=true;
  send('map-ready');
  if(!test&&(!snapshot||liveRoot)){
    if(snapshot)check();
    setInterval(check,15000);
  }
  if(test){
    const {attach}=await import('./bench.js');
    attach(renderer,invalidate,c=>{currentPreset=null;move(c,0);});
  }
}
main().catch(fail);
