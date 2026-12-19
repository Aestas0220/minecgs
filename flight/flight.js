(async () => {
  'use strict'
  if(document.querySelector('#arrival').open)await window.Film.arrive()
  const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s))
  const doc=document.documentElement, pin=$('.pin'),story=$('.journey'),header=$('#topbar'),join=$('#join')
  const opening=$('.opening'),sky=$('.sky'),lock=$('.lockup'),openingNav=$('.opening-nav')
  const intro=$('.intro'),blue=$('.measure'),compare=$('.compare'),memory=$('.memory'),progress=$('.progress')
  const dial=$('#reality'), marker=$('.split-line'),photo=$('.photograph'),matchLabel=$('.match-title'),photos=$$('.print')
  const hud=$('.hud'),steps=$('.steps'),tourButton=$('#tour'),locationLabel=$('.chapter-name')
  const tourRing=$('.play-ring'),labelPlay=$('.play-name'),labelPause=$('.pause-name')
  const world=$('.world'),shade=$('.film-shade'),drawing=$('.drawing')
  const meter=$('.track'),item=$('#percentage'),wave=$('#wave'),night=$('.night')
  const endTitle=$('.closing .mark-type')
  const topLinks=$$('.primary a'),ticks=$$('.steps a'),film=window.Film
  const reel=$$('.reel a')
  const photoSets=[
    {from:300,to:870,images:$$('.compare img[data-src]')},
    {from:614,to:1250,images:$$('.memory img[data-src]')}
  ]
  function prime(s){
    for(const set of photoSets){
      if(!set.images.length||(filmMode&&(s<set.from||s>set.to)))continue
      for(const img of set.images){
        if(!filmMode)img.loading='lazy'
        img.src=img.dataset.src
        if(filmMode)img.decode?.().catch(()=>{})
      }
      set.images.length=0
    }
  }
  const {t}=window.MineCGSI18n
  const max=2730, stops={hero:0,intro:260,measure:470,compare:745,memory:1020,west:1370,senior:1670,track:1920,progress:2680}
  for(const link of $$('[data-switch]')){
    if(doc.dataset.atlasFallback||!navigator.gpu)link.hidden=true
    link.addEventListener('click',()=>{
      const chapter=selected===sections.length?'join':sections[selected]||'hero'
      link.hash=chapter
    })
  }
  const places=$$('.landmarks button')
  const sections=Object.keys(stops), labels=['正门','行政楼','测绘与建模','小学部钟楼','少年宫','初中楼与 AP 楼','高中楼','400 米操场','建造进度']
  const keys=[
    [0,0],[68,60],[140,143],[195,188],[256,206],[306,216],[348,267],
    [394,318],[453,344],[514,365],[569,414],[650,517],[678,548],[813,548],
    [878,638],[914,701],[969,794],[1024,812],[1070,828],[1140,924],
    [1202,1008],[1272,1118],[1313,1166],[1370,1198],[1428,1234],[1472,1280],
    [1540,1393],[1600,1511],[1670,1560],[1730,1606],[1794,1714],[1858,1791],
    [1920,1822],[1975,1860],[2022,1910],[2123,2031],[2208,2126],[2280,2208],
    [2354,2290],[2450,2401],[2540,2500],[2590,2549],[2730,2549]
  ]
  const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n)),mix=(a,b,t)=>a+(b-a)*t
  const rate=(x,a,b)=>clamp((x-a)/(b-a)),smooth=p=>p*p*(3-2*p)
  const ease=(x,a,b)=>smooth(rate(x,a,b)),range=(x,a,b,c,d)=>ease(x,a,b)*(1-ease(x,c,d))
  const round=n=>Math.round(n*100)/100
  const move=(el,x,y,scale=1)=>el.style.transform='translate3d('+round(x)+'px,'+round(y)+'px,0) scale('+scale+')'
  const alpha=(el,n)=>el.style.opacity=String(Math.round(n*1000)/1000)
  function velocity(i){
    if(i===0)return .55
    if(i===keys.length-1)return 0
    const [s,n]=keys[i],[prev,l]=keys[i-1],[next,r]=keys[i+1]
    const a=(n-l)/(s-prev),b=(r-n)/(next-s)
    return a*b===0?0:2*a*b/(a+b)
  }
  function frame(s){
    const k=keys.findIndex(([v])=>s<=v)
    if(k<=0)return k===0?0:keys.at(-1)[1]
    const [a,l]=keys[k-1],[b,r]=keys[k],p=rate(s,a,b)
    const f=mix(l,r,smooth(p))+(b-a)*p*(1-p)*((1-p)*velocity(k-1)-p*velocity(k))
    return film.continuous?f:Math.round(f)
  }
  let filmMode=doc.dataset.mode==='film',w,h,unit,height,small,compact,topbarH,joinTop,endTop,bottom
  let target=0,current=0,raf=0,drawn=-1,pending=true,lastStamp=0,selected=-1
  let auto=false,autoPos=0,manual=null,runTo=null,painting=false
  let joinShade=false
  const visible=new Map()
  function show(el,opacity,interactive=opacity>.6){
    const on=opacity>.001
    const v=visible.get(el)
    if(v!==on){
      visible.set(el,on)
      el.style.visibility=on?'visible':'hidden'
    }
    if(el.inert===interactive)el.inert=!interactive
    if(on)alpha(el,opacity)
    return on
  }
  // Project the three roof heights into the same crop as the video. The title
  // can pass behind both pediments; no background removal or per-frame canvas read.
  function roof(f){
    if(!filmMode||f>100||!w)return
    const [y,z,,pitch,zoom]=window.roof[f]
    const a=-pitch*Math.PI/180,co=Math.cos(a),sn=Math.sin(a)
    const H=Math.max(height,w/(compact?1:1.6)),focal=zoom*.5*H/Math.tan(67*Math.PI/360)
    const point=(x,vertical,depth)=>{
      const v=vertical-y,d=z-depth
      const scale=focal/(v*sn+d*co)
      return [round(w*.5+x*scale),round(height*.5-(v*co-d*sn)*scale-.7)]
    }
    const e=point(-31.5,-34,-1180),l=point(-18.5,-33,-1178),r=point(-11.5,-33,-1178)
    const mid=point(-11.5,-33,-1179)
    const A=[[e[0],e[1]],[l[0],e[1]],[l[0],l[1]],[r[0],r[1]],[r[0],mid[1]]]
    const positions=A.concat([...A].reverse().map(([x,v])=>[w-x,v]))
    const pts=positions.map(pt=>pt.map(v=>v+'px').join(' ')).join(',')
    sky.style.clipPath='polygon(0 0,100% 0,100% '+e[1]+'px,'+pts.split(',').reverse().join(',')+',0 '+e[1]+'px)'
  }
  function paintTitle(s){
    if(!show(opening,1-ease(s,59,86),s<36))return
    const p=rate(s,0,82)
    move(lock,0,h*(p*.37+p*p*.13),1-.135*ease(s,0,21))
    alpha($('.project'),1-ease(s,0,36))
    alpha(openingNav,1-ease(s,4,41))
    move(openingNav,0,h*ease(s,4,41)*.045)
    roof(film.status().last)
  }
  function raise(el,value){el.style.transform='translate3d(0,'+round((1-value)*112)+'%,0)'}
  function paintIntro(s){
    const o=range(s,151,217,302,365)
    if(!show(intro,o))return
    const a=ease(s,151,225),b=ease(s,302,365)
    move($('.intro-inner'),-w*.032*(1-a)-w*.035*b,h*((1-a)*.048-b*.085))
    raise($('.intro .rise>span'),ease(s,154,214))
    const body=$('.intro-inner .body-copy')
    alpha(body,ease(s,194,236))
    move(body,0,22*(1-ease(s,194,236)))
    alpha($('.intro-inner .under'),ease(s,203,244))
  }
  const ink=$('#line-work')
  for (const v of $$('#line-work path,#line-work rect'))v.setAttribute('pathLength','1')
  function paintBlue(s){
    const enter=ease(s,341,427),leave=ease(s,515,604)
    if(!show(blue,s>341&&s<604?1:0,enter>.86&&leave<.2))return
    const offset=(1-enter-leave)*100
    const slope=8*Math.sin(Math.abs(offset)*Math.PI/100)
    blue.style.clipPath='polygon(0 '+round(offset+slope)+'%,100% '+round(offset-slope)+'%,100% '+round(100+offset-slope)+'%,0 '+round(100+offset+slope)+'%)'
    const built=ease(s,355,464)
    move(drawing,-w*.18*(1-built)-w*.07*leave,h*(.22*(1-enter)-.14*leave),.87+.13*built)
    const profile=round(1-built)
    if(profile!==painting){painting=profile;ink.style.strokeDashoffset=profile}
    alpha($('.dimension'),ease(s,407,465))
    alpha($('.plate-key'),ease(s,407,465))
    move($('.specimen'),0,h*(.26*(1-enter)-.31*leave))
    const spans=$$('.specimen .rise>span')
    raise(spans[0],ease(s,372,435));raise(spans[1],ease(s,391,452))
    alpha($('.specimen .body-copy'),ease(s,408,456))
    alpha($('.specimen .under'),ease(s,411,462))
  }
  function split(value){
    const pct=clamp(value,0,100),label=Math.round(pct)
    // Keep the line in its own layer. Animating left forced a layout and
    // re-rasterised its shadow every time the split crossed another pixel.
    photo.style.clipPath='inset(0 '+round(100-pct)+'% 0 0)'
    marker.style.transform='translate3d('+round((w||compare.clientWidth)*pct/100-.5)+'px,0,0)'
    if(+dial.value!==label)dial.value=label
    const description=label+'% '+t('校园实景')
    if(dial.getAttribute('aria-valuetext')!==description)dial.setAttribute('aria-valuetext',description)
    marker.style.opacity=pct<.5||pct>99.5?'0':'1'
  }
  function paintPhoto(s){
    if(!show(compare,range(s,648,679,808,839),s>685&&s<810))return
    const entrance=ease(s,681,719),park=ease(s,758,790),exit=ease(s,790,812)
    const center=50+1.6*Math.max(1,1.6*height/w)
    const value=center*entrance+(100-center)*park-100*exit
    if(manual&&Math.abs(s-manual.at)>33)manual=null
    split(manual?mix(manual.value,value,ease(Math.abs(s-manual.at),2,33)):value)
    const caption=ease(s,667,704)
    move(matchLabel,0,h*(1-caption)*.055)
    matchLabel.style.transform+=' translateY(-40%)'
    alpha(matchLabel,caption*(1-ease(s,787,823)))
    alpha($('.compare-labels'),range(s,668,706,790,819))
  }
  function photoAction(value){
    stop()
    manual={value:clamp(value,0,100),at:current}
    split(manual.value)
  }
  dial.addEventListener('input',()=>photoAction(+dial.value))
  dial.addEventListener('pointerdown',()=>{stop();lastStamp=0})
  for(const el of $$('.compare-labels button'))el.onclick=()=>photoAction(+el.dataset.real)
  function paintPhotos(s){
    if(!show(memory,range(s,913,981,1064,1130)))return
    const [l,r]=photos
    const le=1-ease(s,910,996),re=1-ease(s,934,1009),lo=ease(s,1055,1125),ro=ease(s,1070,1138)
    // On a phone the prints frame the caption above and below. Slide them
    // outwards, keeping both the type and the corner controls clear.
    const stacked=w<=h
    l.style.transform='translate3d('+round(stacked?-122*le-109*lo:-le*34+lo*5)+'%,'+round(stacked?7*le-3*lo:95*le-118*lo-(s-1020)*.08)+'%,0) rotate('+round(-6-le*9+lo*11)+'deg)'
    r.style.transform='translate3d('+round(stacked?119*re+125*ro:45*re-ro*6)+'%,'+round(stacked?-6*re+2*ro:-102*re+91*ro+(s-1020)*.09)+'%,0) rotate('+round(5+re*9-ro*8)+'deg)'
    const copy=$('.memory-copy')
    alpha(copy,range(s,960,1005,1063,1116))
    move(copy,0,h*.065*(re-lo))
  }
  const western=$('.west'),senior=$('.senior'),trackScene=$('.stadium')
  const westKey=$('.west-key'),bridge=$('.bridge-copy'),bridgeTitle=$('.bridge-copy .rise>span')
  const scallops=$('.bridge-sketch'),bridgeMap=$('.bridge-copy button')
  const trackCopy=$('.track-copy'),digits=$$('.distance>span'),metres=$('#track-title em')
  const westRoad=$('.west .overhead path'),eastRoad=$('.stadium .overhead path')
  const pins=$$('.west-places button'),pos=window.campusPositions
  const upright=matchMedia('(max-aspect-ratio:1/1)')
  const projections=new Map()
  function trace(series,f,road,amount){
    road.style.strokeDashoffset=(1-amount).toFixed(4)
    // Several scroll samples can share one decoded image. Only update
    // projected positions on a new frame or a change of camera.
    const prev=projections.get(road)
    if(prev?.series===series&&prev.f===f)return
    projections.set(road,{series,f})
    const {xy,from,step}=series,u=clamp((f-from)/step,0,xy.length-1)
    const a=xy[Math.floor(u)],b=xy[Math.ceil(u)],t=u%1
    const at=i=>round(mix(a[i],b[i],t)/10)
    let d=''
    for(let j=0;j<52;j+=2){
      if(!j)d='M'
      else if(j===26)d+='L'
      else if(j%26===2)d+='C'
      d+=at(j)+' '+at(j+1)+' '
    }
    road.setAttribute('d',d+'Z')
    if(road===westRoad){
      for(const [i,el] of pins.entries()){
        el.style.left=(50+at(52+i*2)/16)+'%'
        el.style.top=(50+at(53+i*2)/10)+'%'
      }
    }
  }
  // Bind the two outlines to the image actually on screen. If a direct seek
  // is pending, keep labels off the previous scene until the right image lands.
  function paintPlaces(s,f){
    const west=range(s,1286,1340,1416,1474)*range(f,1134,1153,1256,1272)
    if(show(western,west)){
      const enter=ease(s,1290,1360),exit=ease(s,1416,1462)
      trace(upright.matches?pos.tall:pos.wide,f,westRoad,enter-exit)
      pins.forEach((el,i)=>{
        const fade=ease(s,1299+i*15,1345+i*15)
        el.style.setProperty('--appear',round(fade))
        alpha(el,fade)
      })
      alpha(westKey,enter)
      move(westKey,0,(1-enter-exit)*h*.03)
    }
    if(show(senior,range(s,1568,1628,1710,1764)*range(f,1465,1500,1620,1663))){
      const intro=ease(s,1570,1632),out=ease(s,1710,1760)
      move(bridge,w*.035*(1-intro+out),h*.02*(1-intro-out))
      raise(bridgeTitle,ease(s,1587,1640))
      scallops.style.strokeDashoffset=(1-ease(s,1600,1674)).toFixed(4)
      alpha(bridgeMap,ease(s,1620,1665))
    }
    const field=range(s,1821,1883,1966,2027)*range(f,1760,1779,1893,1910)
    if(show(trackScene,field)){
      const arrive=ease(s,1828,1894),leave=ease(s,1968,2026)
      const drawn=ease(s,1832,1920)-ease(s,1968,2024)
      trace(pos.field,f,eastRoad,drawn)
      move(trackCopy,-w*.04*(1-arrive+leave),0)
      digits.forEach((el,i)=>raise(el,ease(s,1834+i*9,1882+i*9)))
      alpha(metres,ease(s,1870,1910))
    }
  }
  function stillPlaces(){
    trace(upright.matches?pos.tall:pos.wide,1198,westRoad,1)
    trace(pos.field,1822,eastRoad,1)
  }
  // Update once per percentage point. Reuse a narrow, high-DPI strip rather
  // than asking the full-screen layer to tessellate new SVG paths.
  let progressValue=-1
  const pen=wave.getContext('2d'),verified=Number($('.meter').getAttribute('aria-valuenow'))
  if(pen){
    pen.scale(3,3)
    pen.strokeStyle=getComputedStyle(meter).color
    pen.lineWidth=1.5
  }else wave.classList.add('unavailable')
  function progressBar(k){
    const pct=Math.round(verified*k)
    if(progressValue===pct)return
    progressValue=pct
    if(item.textContent!==String(pct))item.textContent=String(pct)
    meter.style.setProperty('--fill',pct+'%')
    if(!pen)return
    const n=pct*6
    pen.clearRect(0,0,600,18)
    pen.beginPath()
    pen.moveTo(0,9)
    for(let i=1;i<=n;i+=2){
      const amp=Math.min(5,(n-i)*.25,i*.25)
      pen.lineTo(i,9+amp*Math.sin((i-n)*Math.PI/20))
    }
    pen.lineTo(n,9)
    pen.stroke()
  }
  function paintStats(s){
    if(!show(progress,ease(s,2464,2570)))return
    const k=ease(s,2464,2570),p=ease(s,2495,2624)
    move($('.stats'),0,h*.12*(1-k))
    progressBar(p)
    alpha($('.stats-actions'),ease(s,2524,2579))
    places.forEach((el,i)=>{
      const n=ease(s,2586+i*14,2622+i*14)
      show(el,n)
      el.style.setProperty('--trace',n)
    })
  }
  function updateNav(index,inEnd,forced=false){
    if(selected===index&&!forced)return
    selected=index
    const name=inEnd?'join':sections[index]
    if(!inEnd)locationLabel.textContent=t(labels[index])
    ticks.forEach((el,i)=>{
      el.classList.toggle('current',index===i)
      for(const link of [el,reel[i]]){
        if(index===i)link.setAttribute('aria-current','location')
        else link.removeAttribute('aria-current')
      }
    })
    for(const el of topLinks){
      const cur=el.hash==='#'+name
      el.classList.toggle('current',cur)
      if(cur)el.setAttribute('aria-current','location')
      else el.removeAttribute('aria-current')
    }
  }
  const getIndex=s=>s<150?0:s<359?1:s<603?2:s<908?3:s<1198?4:s<1504?5:s<1794?6:s<2360?7:8
  // A disappearing address bar cannot move the anchors. For the overheads,
  // ease the content into the always-visible area and feather spare edges.
  let fitted=-1
  function fitOverheads(s){
    const fit=(height>h+1||w>2.3*h)?range(s,1130,1272,2028,2150):0
    if(fit===fitted)return
    fitted=fit
    if(!fit){
      world.removeAttribute('data-fit')
      world.style.removeProperty('--shot-height')
      world.style.removeProperty('--shot-width')
      world.style.removeProperty('--matte')
      return
    }
    world.dataset.fit=w>h*2.3?'wide':'tall'
    world.style.setProperty('--matte',round(fit))
    world.style.setProperty('--shot-height',round(mix(height,h,fit))+'px')
    world.style.setProperty('--shot-width',round(mix(w,Math.min(w,h*2.3),fit))+'px')
  }
  function paint(s,y){
    prime(s)
    const intoJoin=y>joinTop-h*.36
    const showDark=y>=joinTop-topbarH*.62&&y<endTop-topbarH*.62
    if(joinShade!==showDark){joinShade=showDark;header.classList.toggle('ink',showDark)}
    if(!filmMode){
      let i=0
      for(const [n,key]of sections.entries())if(document.getElementById(key).offsetTop<=y+h*.4)i=n
      updateNav(intoJoin?sections.length:i,intoJoin)
      return
    }
    const fade=ease(y,joinTop-height,joinTop-height+h*.16)
    show(hud,1-fade,fade<.5)
    updateNav(intoJoin?sections.length:getIndex(s),intoJoin)
    if(y>=joinTop-height-1){
      const close=ease(y,endTop-height,bottom)
      night.style.setProperty('--afterglow',round(5*(1-close))+'%')
      endTitle.style.transform='translateY(calc('+round(-.1-.4*close)+'em - var(--breath,0px)))'
      endTitle.style.opacity=round(.96*ease(close,.1,.85))
      window.Score?.move(s+100*rate(y,joinTop-height,joinTop)+110*close)
    }
    if(s===drawn&&!pending)return
    drawn=s;pending=false
    if(y<joinTop-height-1)window.Score?.move(s)
    const next=frame(s)
    film.want(next)
    fitOverheads(s)
    // Match the photo's top edge at the clock tower, then give the track's
    // southern bend clearance above the controls on wide screens.
    if(w>1.6*h)world.style.setProperty('--framing',round(50*(1-range(s,546,647,839,928))+21*range(s,1740,1820,2028,2110))+'%')
    else world.style.removeProperty('--framing')
    paintTitle(s);paintIntro(s);paintBlue(s);paintPhoto(s);paintPhotos(s);paintPlaces(s,film.status().last);paintStats(s)
    const o=Math.max(range(s,140,216,303,364)*.92,range(s,914,983,1070,1148)*.97,ease(s,2434,2547)*.84)
    if(s>906&&s<1154)shade.style.background='rgba(4,16,32,.69)'
    else shade.style.removeProperty('background')
    alpha(shade,o)
    const b=ease(s,43,90)
    hud.classList.toggle('in-story',s>37)
    show(steps,b,b>.84)
    show(locationLabel,b)
    tourRing.style.setProperty('--remaining',1-s/max)
  }
  function sync(now){
    raf=0
    if(document.hidden)return
    const dt=lastStamp?clamp(now-lastStamp,1,54):16.667
    lastStamp=now
    if(auto||runTo){
      if(auto){
        // Slow down at the reading stops, let the camera fly between them.
        const read=Math.max(range(autoPos,176,221,294,320),range(autoPos,406,441,509,555),
          range(autoPos,675,717,773,812),range(autoPos,972,995,1056,1100),
          range(autoPos,1304,1344,1405,1438),range(autoPos,1614,1649,1697,1732),
          range(autoPos,1864,1900,1950,1984),ease(autoPos,2491,2576))
        // Advance score, titles and camera together. During a network stall,
        // wait at the current shot and discard elapsed time, never skip ahead.
        if(Math.abs(frame(autoPos)-film.status().last)<3)autoPos+=dt*mix(.053,.018,read)
        if(autoPos>=max){autoPos=max;stop()}
        current=target=autoPos
        window.scrollTo(0,autoPos*unit)
      }else if(runTo){
        const k=rate(now,runTo.time,runTo.time+runTo.duration)
        const dest=mix(runTo.from,runTo.to,k<.5?4*k*k*k:1-4*(1-k)**3)
        window.scrollTo(0,dest)
        current=target=clamp(dest/unit,0,max)
        if(k>=1){
          const focus=runTo.focus
          runTo=null
          if(focus){paint(current,scrollY);focus.focus({preventScroll:true})}
        }
      }
    }else{
      target=clamp(scrollY/unit,0,max)
      const delta=target-current
      if(Math.abs(delta)<.07||Math.abs(delta)>300||scrollY>joinTop-height)current=target
      else current+=delta*(1-Math.exp(-dt/(small?38:57)))
    }
    paint(current,scrollY)
    if(auto||runTo||Math.abs(current-target)>.001)request()
    else lastStamp=0
  }
  function request(){if(!raf)raf=requestAnimationFrame(sync)}
  function stop(){
    if(auto)film.tour(false)
    auto=false;runTo=null
    tourButton.setAttribute('aria-pressed','false')
    tourButton.setAttribute('aria-label',labelPlay.textContent)
  }
  function measure(){
    const wasUnit=unit,wasJoin=joinTop
    w=pin.clientWidth;h=opening.offsetHeight;height=filmMode?pin.offsetHeight:h
    fitted=-1
    small=w<760;compact=upright.matches
    if(filmMode)film.resize()
    else{split(+dial.value);stillPlaces()}
    topbarH=header.offsetHeight
    joinTop=join.offsetTop
    endTop=$('#end').offsetTop
    bottom=doc.scrollHeight-h
    unit=Math.max(1,(story.offsetHeight-height)/max)
    if(filmMode&&wasUnit&&Math.abs(unit-wasUnit)>.001){
      const prior=auto?autoPos:target
      // Preserve the point on the flight path on device rotation. A phone's
      // sliding URL bar normally leaves both svh and lvh untouched.
      if(runTo)stop()
      if(prior<max||scrollY<Math.min(wasJoin,joinTop))window.scrollTo(0,prior*unit)
    }
    pending=true;selected=-1;request()
  }
  function jump(name,fromLink=false,focus=false){
    if(!name)name='hero'
    if(['map','list','about','download','credits','directory'].includes(name)){window.Campus.open(name);return}
    const el=document.getElementById(name)
    if(!el)return
    stop()
    manual=null
    const to=filmMode&&name in stops?stops[name]*unit:el.getBoundingClientRect().top+scrollY
    if(filmMode&&fromLink&&Math.abs(scrollY-to)<unit*405&&Math.abs(scrollY-to)>h*.55&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
      runTo={from:scrollY,to,time:performance.now(),duration:clamp(Math.abs(scrollY-to)/unit*10,900,2900)}
    }else{
      window.scrollTo(0,to)
      target=current=clamp(scrollY/unit,0,max)
    }
    if(focus){
      const dest=el.querySelector('h1,h2')||el
      dest.tabIndex=-1
      if(runTo)runTo.focus=dest
      else{paint(current,scrollY);dest.focus({preventScroll:true})}
    }
    pending=true;request()
  }
  function mode(next,remember=true){
    if(next==='film'&&film.status().renderer==='still'&&film.continuous){
      location.assign('?render=film#'+(sections[selected]||'hero'))
      return
    }
    if((next==='film')===filmMode)return
    stop()
    const prior=selected<0?'hero':selected===sections.length?'join':sections[selected]
    filmMode=next==='film'
    if(remember)try{localStorage.setItem('campus-mode',next)}catch{}
    doc.dataset.mode=next
    fitOverheads(0)
    projections.clear();visible.clear();selected=-1;manual=null;drawn=-1;progressValue=-1;unit=0
    endTitle.removeAttribute('style')
    for(const el of $$('.scene,.scene *,.hud,.hud *,#facade svg path,#facade svg rect,.film-shade,.night')){
      el.removeAttribute('style');el.inert=false
    }
    if(filmMode)painting=false
    else{window.Score?.stop();film.stop();progressBar(1);split(50)}
    measure();jump(prior)
  }
  if(!filmMode){progressBar(1);split(50)}
  film.listen(f=>{
    if(!filmMode)return
    if(f<=100&&current<90)roof(f)
    if(current>1285&&current<2030)paintPlaces(current,f)
  })
  tourButton.onclick=()=>{
    if(auto){stop();return}
    stop()
    if(current>=max-1)jump('hero')
    autoPos=current;auto=true;manual=null
    film.tour(true)
    tourButton.setAttribute('aria-pressed','true')
    tourButton.setAttribute('aria-label',labelPause.textContent)
    request()
  }
  function interrupt(){if(auto||runTo)stop()}
  for(const name of ['wheel','touchstart','pointerdown'])window.addEventListener(name,e=>{
    if(!tourButton.contains(e.target)&&!e.target.closest?.('#sound'))interrupt()
    else if(name==='wheel')interrupt()
  },{passive:true})
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'||['PageDown','PageUp','ArrowDown','ArrowUp','Home','End','Tab'].includes(e.key)||e.code==='Space'&&!e.target.closest?.('#tour,#sound'))interrupt()
  })
  window.addEventListener('scroll',request,{passive:true})
  window.addEventListener('resize',measure,{passive:true})
  const layout=new ResizeObserver(measure)
  for(const el of [story,join,$('#end')])layout.observe(el)
  document.addEventListener('minecgs:languagechange',()=>{
    measure()
    tourButton.setAttribute('aria-label',(auto?labelPause:labelPlay).textContent)
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else{measure();request()}})
  matchMedia('(prefers-reduced-motion:reduce)').addEventListener('change',e=>{
    if(e.matches&&filmMode)mode('still',false)
  })
  window.addEventListener('pageshow',measure)
  window.addEventListener('hashchange',()=>jump(location.hash.slice(1)))
  window.tour={jump,stop,mode,position:()=>({current,targetS:target,unit,index:selected,auto,frame:frame(current),...film.status()})}
  measure()
  if(location.hash)jump(location.hash.slice(1))
  current=target=clamp(scrollY/unit,0,max)
  paint(current,scrollY)
  if(filmMode&&!location.hash&&!scrollY&&lock.animate&&!matchMedia('(prefers-reduced-motion:reduce)').matches){
    const timing={duration:960,easing:'cubic-bezier(.21,.79,.19,1)'}
    const rise=$('#main-title .mark-type').animate([{transform:'translateY(.98em)'},{transform:'translateY(0)'}],timing)
    const line=$('.project').animate([{opacity:0,transform:'translateY(.65em)'},{opacity:1,transform:'none'}],
      {...timing,delay:240,duration:740,fill:'backwards'})
    const finish=()=>{rise.cancel();line.cancel()}
    window.addEventListener('scroll',finish,{once:true,passive:true})
    line.onfinish=()=>window.removeEventListener('scroll',finish)
  }
})()
