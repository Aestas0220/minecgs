(() => {
  'use strict'
  const guide=document.body.classList.contains('guide')
  const home=guide?'./':''
  const svg=(id)=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>'
  const brand=`<a class="home" href="${home}#hero" aria-label="MineCGS 首页">
    <svg viewBox="0 0 52 43" fill="currentColor" stroke="none" aria-hidden="true">
      <path d="M1 12 25 1l24 11-7.7 3.5-16.3-7.4-16.3 7.4Z"/>
      <path d="M1 15l7 3.2V36l-7-3.4Zm10 4.5 7 3.2v17.7l-7-3.2ZM49 15l-7 3.2v17.7l7-3.3Zm-10 4.5-7 3.2v17.7l7-3.2ZM12 17l13-6 13 6-6.3 2.9L25 17l-6.7 2.9Z"/>
      <path d="m21 23.2 4-1.8 4 1.8v8.2l-4 1.9-4-1.9Z"/>
    </svg>
    <span>MineCGS</span></a>`
  document.body.insertAdjacentHTML('afterbegin',`<svg width="0" height="0" style="position:absolute;pointer-events:none" aria-hidden="true" class="symbols"><defs>
    <symbol id="arrow" viewBox="0 0 24 24"><path d="M2 12h19m-7-7 7 7-7 7"/></symbol>
    <symbol id="out" viewBox="0 0 24 24"><path d="M4 20 20 4M6 4h14v14"/></symbol>
    <symbol id="up" viewBox="0 0 24 24"><path d="M12 22V2M4 10l8-8 8 8"/></symbol>
    <symbol id="get" viewBox="0 0 24 24"><path d="M12 2v14m-6-6 6 6 6-6M3 16v5h18v-5"/></symbol>
    <symbol id="close" viewBox="0 0 24 24"><path d="M4 4l16 16M4 20 20 4"/></symbol>
    <symbol id="plus" viewBox="0 0 24 24"><path d="M12 2v20M2 12h20"/></symbol>
    <symbol id="play" viewBox="0 0 24 24"><path d="M6 3.5 21 12 6 20.5Z" stroke="none" fill="currentColor"/></symbol>
    <symbol id="pause" viewBox="0 0 24 24"><path d="M8 4v16M16 4v16" stroke-width="3"/></symbol>
    <symbol id="expand" viewBox="0 0 24 24"><path d="M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6"/></symbol>
    <symbol id="copy" viewBox="0 0 24 24"><path d="M3 15V3h12v3M8 8h13v13H8z"/></symbol>
    <symbol id="split" viewBox="0 0 24 24"><path d="m8 7-5 5 5 5m8-10 5 5-5 5"/></symbol>
    <symbol id="sun" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M12 2.5a9.5 9.5 0 0 1 0 19Z" fill="currentColor"/></symbol>
    <symbol id="check" viewBox="0 0 24 24"><path d="M3 12l6 6L21 6" stroke-width="1.8"/></symbol>
  </defs></svg>`)
  const photos='<a href="gallery.html">校园影集</a>'
  const live=document.documentElement.dataset.render==='atlas'
  const nav=`<a href="${home}#intro">项目简介</a><button ${guide?'data-home-map':'data-open="map"'}>校园地图</button>${photos}<a href="${home}#progress">建造进度</a><a href="${home}#join">加入我们</a>`
  const sound=guide?'':`<button id="sound" aria-pressed="false" aria-label="漫游配乐" title="漫游配乐" hidden>
    <svg viewBox="0 0 32 25" aria-hidden="true"><path d="M2 10v5M9 6v13M16 2v21M23 6v13M30 10v5"/><path d="M4 24 28 1"/></svg>
  </button>`
  document.querySelector('#topbar').innerHTML=brand+(guide?
    `<a class="back-home" href="./">${svg('arrow')}<span>返回首页</span></a>`:`<nav class="primary" aria-label="主导航">${nav}</nav>`)+
    `<div class="right">
      ${sound}
      <div class="language-switch" role="radiogroup" aria-label="语言">
        <button class="language-switch__choice" role="radio" data-language="zh" lang="zh-CN">中文</button><i></i>
        <button class="language-switch__choice" role="radio" data-language="en" lang="en">English</button>
      </div>
      <button type="button" class="menu-trigger" data-open="directory" aria-label="打开目录" aria-haspopup="dialog"><i></i><i></i></button>
    </div>`
  const scenes=[
    ['hero','正门','gate'],['intro','行政楼','court'],['measure','测绘与建模','portico'],
    ['compare','小学部钟楼','clock'],['memory','少年宫','gallery'],['west','初中楼与 AP 楼','west'],
    ['senior','高中楼','senior'],['track','400 米操场','track'],['progress','建造进度','aerial'],['join','加入我们','doorway']
  ]
  const stops=scenes.map(([id,label,image],i)=>
    `<a href="#${id}"><img width="118" height="62" alt="" decoding="async" loading="lazy" src="media/thumb-${image}.webp"><span>${i===1?'项目简介':label}</span>${svg('arrow')}</a>`).join('')
  const openings=guide?`<a href="${home}#hero">首屏</a>${nav}
    <button data-open="download">下载进服包</button><a href="install.html">查看安装教程</a>`:stops
  const quick=guide?'':`<div class="quick-links">
    ${photos}
    ${live?'<a data-switch href="?render=film">影片漫游</a>':'<a data-switch href="?render=atlas">Atlas 实时漫游</a>'}
    <button data-open="map">校园地图</button>
    <button data-open="download">下载进服包</button>
    <a href="install.html">查看安装教程</a>
  </div>`
  const openMode=guide?'':`<button class="mode"><span class="film-text">静态阅读</span><span class="still-text">切换至滚动漫游</span></button>`
  document.body.insertAdjacentHTML('beforeend',`
    <dialog id="directory" class="sheet paper" aria-labelledby="directory-title">
      <div class="sheet-inner">
        <div class="hair"><i></i><h2 id="directory-title">目录</h2></div>
        ${quick}
        <nav class="menu${guide?'':' reel'}">${openings}</nav>
        <div class="menu-bottom">
          ${openMode}
          <button class="tone">${svg('sun')}<span class="to-dark">切换为深色模式</span><span class="to-light">切换为浅色模式</span></button>
        </div>
      </div>
    </dialog>
    <dialog id="download" class="panel paper" aria-labelledby="download-title">
      <div class="hair"><i></i><span lang="en">MineCGS &nbsp; / &nbsp; .mrpack</span></div>
      <h2 id="download-title">下载前须知</h2>
      <p class="article">本进服包仅供课余时间游玩。因上课时间游玩、在校园内违规使用电子产品等行为所导致的一切后果，概不负责。</p>
      <p class="minor">Minecraft 26.2 &nbsp; / &nbsp; Fabric 0.19.5 &nbsp; / &nbsp; 324 KB</p>
      <p class="timer" role="status"></p>
      <div class="confirm-group">
        <button data-close>取消</button>
        <a class="action" id="confirm" aria-disabled="true" download="MineCGS-进服包-MC26.2-Fabric0.19.5.mrpack"><span>我已知晓，下载mrpack</span>${svg('get')}</a>
      </div>
      <a class="guide-to" href="install.html#pack"><span>我不知道如何安装 mrpack</span>${svg('arrow')}</a>
    </dialog>
    <dialog id="credits" class="panel paper" aria-labelledby="credits-title">
      <div class="hair"><i></i><span>重见校园</span></div>
      <h2 id="credits-title">制作与致谢</h2>
      <p class="article">校园模型由 MineCGS 团队建造。漫游画面来自本地存档，现场照片由项目成员拍摄。</p>
      <dl class="credits">
        <div><dt>校园模型</dt><dd>MineCGS</dd></div>
        <div><dt>光影</dt><dd><a href="https://www.sonicether.com/seus/" target="_blank" rel="noopener">SEUS Renewed · Sonic Ether ↗</a></dd></div>
        <div><dt>地图预览</dt><dd>MineCGS Atlas · BlueMap</dd></div>
        <div><dt>字体</dt><dd><a href="fonts/Chill-JinshuSong-OFL.txt" target="_blank" rel="noopener">寒蝉锦书宋</a> · <a href="fonts/OFL-Bodoni-Moda.txt" target="_blank" rel="noopener">Bodoni Moda</a> · <a href="fonts/Source-Serif-4-OFL.txt" target="_blank" rel="noopener">Source Serif 4</a></dd></div>
      </dl>
      <p class="minor">本项目由学生自发发起，与学校官方无关。</p>
    </dialog>
    <output id="feedback" role="status" hidden></output>`)
  const contacts=guide?'<a href="./#join">联系我们</a>':''
  document.querySelector('#end').innerHTML=`
    <div class="closing" aria-hidden="true"><div class="night"></div><span class="mark-type">MineCGS</span></div>
    <div class="colophon">
      <div class="copyright"><span>© 2024–2026 MineCGS</span> <span>by Aestatis &amp; LED</span></div>
      <div class="footer-nav">${photos}${contacts}<a href="https://gexzh.com/" target="_blank" rel="noopener"><span>鸽小站</span> · <span>GCGS 校园论坛</span> ${svg('out')}</a>
      <button data-open="credits">制作与致谢</button></div>
      <a class="up" href="#${guide?'top':'hero'}"><span>回到顶部</span>${svg('up')}</a>
    </div>`
  for(const el of document.querySelectorAll('dialog:not(#arrival)')) el.insertAdjacentHTML('afterbegin',`<button class="dismiss" aria-label="关闭" data-close>${svg('close')}</button>`)
  document.querySelectorAll('svg:not([aria-hidden])').forEach(el=>el.setAttribute('aria-hidden','true'))
  document.querySelectorAll('.menu>a,.menu>button').forEach((el,i)=>el.dataset.number=String(i+1).padStart(2,'0'))
  if(guide)return
  // Only verified items count. The list, fraction, ring and accessible value
  // all use the same dated snapshot, including after a language change.
  const total=window.records.length
  const done=window.records.filter(([,status])=>status==='已完成').length
  const value=Math.round(100*done/total)
  const stamp=document.querySelector('.stats time')
  stamp.dateTime=window.recordsDate
  stamp.textContent=window.recordsDate.replaceAll('-','.')
  document.querySelector('.meter').setAttribute('aria-valuenow',value)
  document.querySelector('.fraction').textContent=done+' / '+total
  const summary='已完成 '+done+' / '+total+' 项'
  document.querySelector('#list .hair span').textContent=summary
  window.MineCGSPageTranslations=Object.assign(window.MineCGSPageTranslations||{},{[summary]:done+' of '+total+' complete'})
  for(const [filter,n] of Object.entries({all:total,done,left:total-done})){
    document.querySelector('[data-filter="'+filter+'"] small').textContent=n
  }
  // A preset represents a real photographed area. Leave ambiguous, compound
  // locations as text until a matching camera exists.
  const areas=[[/^正门/,'gate'],[/^行政楼 ·/,'admin'],[/^小学部/,'primary'],[/^初中部/,'middle'],
    [/^AP 楼/,'ap'],[/^国际高中楼/,'senior'],[/^东操场 400 米/,'sports'],
    [/^少年宫/,'arts'],[/^星月山 ·/,'hill'],[/^体育馆/,'gym'],[/^校外街巷/,'river']]
  document.querySelector('#work-list').innerHTML=window.records.map(([label,status],i)=>{
    const place=areas.find(([pattern])=>pattern.test(label))?.[1]
    const name=place?`<button class="locate" data-open="map" data-place="${place}"><span>${label}</span>${svg('out')}</button>`:`<span>${label}</span>`
    return `<li data-state="${status==='已完成'?'done':'left'}"><span class="item-number">${String(i+1).padStart(2,'0')}</span>${name}<span class="item-status">${status==='已完成'?svg('check'):''}<span>${status}</span></span></li>`
  }).join('')
  document.querySelector('.steps').innerHTML=scenes.map(([id,label])=>`<a href="#${id}" aria-label="${label}"><span>${label}</span><i></i></a>`).join('')
})()
