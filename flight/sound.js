// An original five-note motif. AudioContext is created only by the sound button.
// The scroll position plays phrases rather than scrubbing or reversing an audio file.
(() => {
  const button=document.getElementById('sound')
  const Engine=window.AudioContext||window.webkitAudioContext
  if(!button||!Engine)return
  const phrases=[
    [0,   [62,69,76],      43],
    [103, [69,74,78,83],   47],
    [174, [64,69,71,78],   42],
    [337, [62,66,73],      38],
    [436, [71,74,76,81],   43],
    [585, [66,69,76],      47],
    [686, [62,69,74,78],   38],
    [825, [71,76,78],      40],
    [952, [64,71,74,78],   43],
    [1093,[66,69,73],      45],
    [1197,[59,66,71,74],   35],
    [1320,[64,69,71],      43],
    [1406,[69,74,78],      42],
    [1498,[66,71,76],      40],
    [1620,[59,66,71,74],   35],
    [1695,[62,69,74,78],   38],
    [1770,[69,74,81],      43],
    [1876,[64,71,76],      40],
    [1947,[66,69,73,76],   45],
    [2032,[71,74,78,81],   47],
    [2125,[66,73,76],      42],
    [2211,[69,74,78],      38],
    [2310,[71,76,78,83],   40],
    [2425,[64,69,71],      43],
    [2534,[57,64,71,76],   45],
    [2626,[62,69,76,78,81],38],
    [2785,[59,66,71,74],   43],
    [2895,[69,74,78,81,86],38]
  ]
  let ctx,bus,room,wind,cutoff,enabled=false,position=0,previous=-1,lastChange=-1
  let idleTimer=0,resuming=false,lastMotion=0
  function rest(){
    idleTimer=0
    if(!ctx||!enabled)return
    const remaining=9700-(performance.now()-lastMotion)
    if(remaining>0){idleTimer=setTimeout(rest,remaining);return}
    ctx.suspend().catch(()=>{})
  }
  const freq=n=>440*2**((n-69)/12)
  function connect(){
    ctx=new Engine()
    bus=ctx.createGain()
    bus.gain.value=0
    const limit=ctx.createDynamicsCompressor()
    limit.threshold.value=-14;limit.ratio.value=4;limit.attack.value=.012
    bus.connect(limit).connect(ctx.destination)
    // Short stereo reflections with a diffuse tail.
    const reflections=ctx.createConvolver()
    const b=ctx.createBuffer(2,Math.ceil(ctx.sampleRate*2.5),ctx.sampleRate)
    for(let c=0;c<2;c++){
      const samples=b.getChannelData(c)
      for(let i=0;i<samples.length;i++){
        samples[i]=(Math.random()*2-1)*Math.pow(1-i/samples.length,3.1)
      }
    }
    reflections.buffer=b
    room=ctx.createGain();room.gain.value=.42
    room.connect(reflections).connect(bus)
    // A low filtered air sound tracks speed and dies away after scrolling.
    const sample=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
    const noise=sample.getChannelData(0)
    for(let i=0;i<noise.length;i++)noise[i]=Math.random()*2-1
    const air=ctx.createBufferSource()
    air.buffer=sample;air.loop=true
    cutoff=ctx.createBiquadFilter()
    cutoff.type='bandpass';cutoff.Q.value=.5;cutoff.frequency.value=270
    wind=ctx.createGain();wind.gain.value=0
    air.connect(cutoff).connect(wind).connect(bus);air.start()
  }
  function voice(n,time,attack,duration,level,spread,harmonic=1){
    const source=ctx.createOscillator(),env=ctx.createGain()
    const pan=ctx.createStereoPanner()
    pan.pan.value=spread
    source.frequency.value=freq(n)*harmonic
    env.gain.setValueAtTime(0,time)
    env.gain.linearRampToValueAtTime(level,time+attack)
    env.gain.exponentialRampToValueAtTime(.00012,time+duration)
    env.gain.linearRampToValueAtTime(0,time+duration+.04)
    source.connect(env).connect(pan)
    pan.connect(bus);pan.connect(room)
    source.start(time);source.stop(time+duration+.06)
  }
  function play(index){
    const now=ctx.currentTime
    const [,notes,root]=phrases[index]
    const tower=index===6
    voice(root,now,.52,7,.097,-.06)
    voice(root+7,now,.7,6,.056,.21)
    voice(root+12,now+.15,.9,5.5,.04,-.24,1.0018)
    notes.forEach((note,i)=>{
      const start=now+.04+i*(tower?.51:.28)
      voice(note,start,.018,3.6,i===0?.066:.043,i%2?-.27:.27)
      voice(note,start,.012,1.35,.009,i%2?.21:-.21,2.006)
    })
    if(tower){
      voice(50,now,.02,6.3,.105,0)
      voice(50,now,.016,4.1,.027,-.16,2.76)
      voice(50,now,.024,3.6,.018,.16,5.41)
    }
    lastChange=now
    previous=index
  }
  function move(next,force=false){
    const delta=Math.abs(next-position)
    position=next
    if(!enabled)return
    lastMotion=performance.now()
    if(!idleTimer)idleTimer=setTimeout(rest,9700)
    if(ctx.state!=='running'){
      if(!resuming&&ctx.state==='suspended'){
        resuming=true
        const waking=ctx
        waking.resume().then(()=>{
          if(ctx!==waking)return
          resuming=false
          if(ctx.state==='running')move(position,true)
        }).catch(()=>{if(ctx===waking)stop()})
      }
      return
    }
    const now=ctx.currentTime
    const index=phrases.findLastIndex(([at])=>position>=at)
    if(index!==previous&&(force||now-lastChange>1.25))play(index)
    if(delta>0&&delta<24&&next<2730){
      const speed=Math.min(1,delta/1.7)
      cutoff.frequency.setTargetAtTime(245+290*speed,now,.16)
      wind.gain.cancelScheduledValues(now)
      wind.gain.setTargetAtTime(.105*speed,now,.14)
      wind.gain.setTargetAtTime(0,now+.08,.18)
    }
  }
  function stop(){
    enabled=false
    clearTimeout(idleTimer);idleTimer=0;resuming=false
    previous=-1
    button.setAttribute('aria-pressed','false')
    if(!ctx)return
    const old=ctx
    ctx=null
    bus.gain.setTargetAtTime(0,old.currentTime,.032)
    setTimeout(()=>old.close().catch(()=>{}),250)
  }
  button.addEventListener('click',async()=>{
    if(enabled){stop();return}
    try{
      connect()
      enabled=true
      const audio=ctx
      await audio.resume()
      if(!enabled||ctx!==audio)return
      button.setAttribute('aria-pressed','true')
      bus.gain.setTargetAtTime(.84,ctx.currentTime,.055)
      move(position,true)
    }catch{
      stop()
      window.Campus.notice(window.MineCGSI18n.t('此设备暂时无法播放配乐。'))
    }
  })
  // No background playback. A return visit is always silent.
  window.addEventListener('pagehide',stop)
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  button.hidden=false
  window.Score={move,stop}
})()
