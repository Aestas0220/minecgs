(() => {
  const plates=[
    ['正门 · 灯笼','Lanterns at the gate'],['行政楼 · 屋顶花园','Administration · Roof garden'],
    ['小学部 · 球场','Primary · The courts'],['小学部 · 钟楼','Primary · Clock tower'],
    ['少年宫 · 弧廊','Youth centre · The gallery'],['西区 · 鸟瞰','West campus · Aerial view'],
    ['高中部 · 天桥','High school · Skybridge'],['东操场 · 直道','East field · Home straight'],
    ['东操场 · 迎着夕阳','East field · Into the sun'],['星月山 · 日落','Xingyue Hill · Sunset'],
    ['星月山 · 暮色','Xingyue Hill · Twilight'],['少年宫 · 初灯','Youth centre · First lights'],
    ['小学部 · 晚钟','Primary · Evening bell'],['门廊 · 暖光','Portico · A warm glow'],
    ['正门 · 回望','Main gate · Looking back'],['正门 · 星夜','Main gate · Starlight']
  ]
  const $=s=>document.querySelector(s),dialog=$('dialog'),print=$('#print')
  const num=i=>String(i+1).padStart(2,'0'),url=i=>'media/plate-'+num(i)
  let en=document.documentElement.lang==='en',current=0,start
  const items=plates.map((_,i)=>{
    const node=document.createElement('figure')
    node.innerHTML='<button aria-haspopup="dialog"><img width="840" height="525" decoding="async" loading="'+(i<2?'eager':'lazy')+'" src="'+url(i)+'-sm.webp" alt=""></button><figcaption><span>'+num(i)+'</span><bdi></bdi></figcaption>'
    node.querySelector('button').onclick=()=>{show(i);dialog.showModal()}
    $('#plates').append(node)
    return node
  })
  function language(){
    document.documentElement.lang=en?'en':'zh-CN'
    const title=$('h1').textContent=en?'Gallery':'校园影集'
    document.title=title+' · MineCGS'
    $('#home').textContent=en?'Back to tour':'返回漫游'
    $('#language').textContent=en?'中文':'English'
    $('#top').textContent=en?'Back to top ↑':'回到顶部 ↑'
    for(const [id,zh,eng] of [['close','关闭','Close'],['next','下一张','Next'],['prev','上一张','Previous']])
      $('#'+id).setAttribute('aria-label',en?eng:zh)
    items.forEach((el,i)=>{
      const caption=plates[i][+en]
      el.querySelector('bdi').textContent=caption
      el.querySelector('img').alt=caption
    })
  }
  $('#language').onclick=()=>{
    en=!en
    try{localStorage.setItem('gcgs-language',en?'en':'zh')}catch{}
    language()
  }
  function show(i){
    current=(i+plates.length)%plates.length
    const name=plates[current][+en]
    $('#caption').textContent=num(current)+'　'+name
    const src=url(current)+'.webp',full=new Image()
    print.alt=name
    print.src=url(current)+'-sm.webp'
    full.onload=()=>{if(url(current)+'.webp'===src)print.src=src}
    full.src=src
  }
  $('#close').onclick=()=>dialog.close()
  $('#next').onclick=()=>show(current+1)
  $('#prev').onclick=()=>show(current-1)
  dialog.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(current+(e.key==='ArrowLeft'?-1:1))}
  }
  print.ontouchstart=e=>{start=e.touches.length===1?e.touches[0]:null}
  print.ontouchend=e=>{
    if(!start)return
    const dx=e.changedTouches[0].clientX-start.clientX,dy=e.changedTouches[0].clientY-start.clientY
    if(Math.abs(dx)>Math.max(50,Math.abs(dy)*1.4))show(current+(dx<0?1:-1))
    start=null
  }
  language()
})()
