// South elevation. Each grid square stands for a block. The two stair profiles
// span 63 and 37 blocks. The centre bay is 25 blocks wide, on axis with five lights.
(() => {
  const host=document.getElementById('facade')
  if(!host)return
  const g=14,x=a=>a*g,y=a=>a*g
  const box=(a,b,c,d)=>'<rect x="'+x(a)+'" y="'+y(b)+'" width="'+x(c)+'" height="'+y(d)+'"/>'
  const path=(d,extra='')=>'<path d="'+d+'" '+extra+'/>'
  const row=(y,x0,x1)=>'M'+x(x0)+' '+y*g+'H'+x(x1)
  const col=(x,y0,y1)=>'M'+x*g+' '+y(y0)+'V'+y(y1)
  let frame=box(0,1,63,.55)+box(13,0,37,.55)+box(13.5,.55,36,.45)
  let cut=box(19,2,25,6)+box(19,8,25,.5)
  // Explicit courses and joints keep this plate vector-sharp without asking
  // the browser to tile two sub-pixel patterns as the drawing changes scale.
  let grid='',hatch=''
  for(let i=-2;i<=65;i++)grid+=col(i,-3,29)
  for(let i=-3;i<=29;i++)grid+=row(i,-2,65)
  function bricks(a,b,c,d){
    const left=x(a),right=x(a+c),top=y(b),bottom=y(b+d)
    for(let i=Math.floor(top/5);i*5<bottom;i++){
      const y0=Math.max(top,i*5),y1=Math.min(bottom,i*5+5)
      if(i*5>=top)hatch+='M'+left+' '+y0+'H'+right
      const shift=(i%2)*10.5
      for(let j=Math.ceil((left-shift)/21)*21+shift;j<right;j+=21)
        hatch+='M'+j+' '+y0+'V'+y1
    }
  }
  let lamps=''
  let rail=''
  for(const u of [0,1]){
    const start=u?49:1
    const pillar=u?44:14
    const p=u?57:4
    frame+=box(start,1.55,13,6.95)+box(start,8,13,.5)+box(pillar,1,5,25)
    frame+=box(p,8.5,2,17.5)+box(p+.21,8.5,1.58,17.5)
    cut+=box(pillar+1,2,1,23.6)+box(pillar+3,2,1,23.6)
    for(let i=0;i<10;i++)cut+=path(row(1.67+i*.64,p,p+2))
    for(const offset of [0,2,4])bricks(pillar+offset,1,1,25)
    bricks(start,1.55,13,6.45)
    for(const i of [1.4,1.68,23.65,25.7])cut+=path(row(i,pillar,pillar+5))
    for(let j=0;j<3;j++)cut+=path(col(p+.5+j*.5,8.5,26))
  }
  for(const i of [21,25,29,33,37]){
    const a=i+2
    lamps+=path(col(a,8.5,11.8))+box(a-1.32,12,2.64,1.95)+box(a-1,11.7,2,.3)+box(a-1,13.95,2,.37)+box(a-.4,14.35,.8,1.25)
    for(const q of [-.8,-.3,.3,.8])lamps+=path(col(a+q,12,13.95))
  }
  rail+=box(19,23,25,.27)+box(19,23.27,25,2.73)+box(30.6,23.27,1.8,2.73)
  for(let i=0;i<48;i++)rail+=path(col(19.5+i*.5,23.27,26))
  let letters=''
  // Occupied cells of the four warped-wood rows on z = -1181.
  const sign=['1110110101011011101110111','1110110111011010001000110','1010110111010010001010011','1010110101011011101110111']
  for(const [j,s] of sign.entries())for(const [i,k]of Array.from(s).entries())if(k==='1')letters+=box(19+i,3+j,1,1)
  const dim=(a,b,c)=>path(row(c,a,b)+col(a,c-1.1,c+.8)+col(b,c-1.1,c+.8)+[a,b].map(u=>'M'+x(u-.48)+' '+y(c+.48)+'l13.44 -13.44').join(''))
  const mark=(u,v)=>path(row(v,u-.6,u+.6)+col(u,v-.6,v+.6))
  host.innerHTML=`<svg viewBox="-80 -130 1042 610" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
    <path opacity=".28" stroke="#c3e9ff" stroke-width=".6" d="${grid}"/>
    <g stroke="#c6e5ff" stroke-width=".9" opacity=".54" stroke-dasharray="13 7 2 7">
      ${path([-1.8,8.5,23,26,30].map(v=>row(v,-4,67)).join(''))}${path([1,5,14,19,31.5,44,49,58,62].map(u=>col(u,-6,32)).join(''))}
    </g>
    <path opacity=".53" stroke="#ade1ff" stroke-width=".65" d="${hatch}"/>
    <g id="line-work">
      <g stroke-width="2.1">${frame}${path(row(26,-3,66))}</g>
      ${cut}
      <g stroke-width=".8" opacity=".8">${rail}${letters}</g>
      <g stroke="#ffe6bb" stroke-width="1.8">${lamps}</g>
    </g>
    <g class="dimension">
      ${dim(19,44,-3.7)}${dim(0,63,29)}${mark(-1.5,-2)}${mark(64.5,-2)}
      <g fill="currentColor" stroke="none" text-anchor="middle" font-family="Consolas,monospace" font-size="20">
        <text x="441" y="-66">25</text><text x="441" y="436">63</text>
      </g>
    </g>
  </svg>`
})()
