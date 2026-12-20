// Display geometry is independent of terrain revisions. Keep the world
// coordinates fractional until they reach the GPU (especially glass panes).
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const sub=(a,b)=>a.map((v,i)=>v-b[i]);
const mul=(a,s)=>a.map(v=>v*s);
const rot=([x,y,z],[i,j,k,w])=>{
  const a=2*(j*z-k*y),b=2*(k*x-i*z),c=2*(i*y-j*x);
  return [x+w*a+j*c-k*b,y+w*b+k*a-i*c,z+w*c+i*b-j*a];
};
const rad=Math.PI/360;
function model([,pos,[yaw,pitch],m,billboard]){
  const transform=m.length===16?
    ([x,y,z])=>[0,4,8].map(i=>m[i]*x+m[i+1]*y+m[i+2]*z+m[i+3]):
    p=>add(m[0],rot(rot(p,m[3]).map((v,i)=>v*m[2][i]),m[1]));
  const a=billboard==='vertical'||billboard==='center'?0:-yaw*rad;
  const b=billboard==='horizontal'||billboard==='center'?0:pitch*rad;
  return p=>rot(rot(transform(p),[Math.sin(b),0,0,Math.cos(b)]),[0,Math.sin(a),0,Math.cos(a)]);
}
const colors={black:'000000',dark_blue:'0000aa',dark_green:'00aa00',dark_aqua:'00aaaa',
  dark_red:'aa0000',dark_purple:'aa00aa',gold:'ffaa00',gray:'aaaaaa',dark_gray:'555555',
  blue:'5555ff',green:'55ff55',aqua:'55ffff',red:'ff5555',light_purple:'ff55ff',yellow:'ffff55',white:'ffffff'};
// Compact 5x7 lettering for Latin display signs, one bit per pixel.
const letters={
  A:[14,17,17,31,17,17,17],B:[30,17,17,30,17,17,30],C:[14,17,16,16,16,17,14],
  D:[30,17,17,17,17,17,30],E:[31,16,16,30,16,16,31],F:[31,16,16,30,16,16,16],
  G:[14,17,16,23,17,17,15],H:[17,17,17,31,17,17,17],I:[7,2,2,2,2,2,7],
  J:[7,2,2,2,2,18,12],K:[17,18,20,24,20,18,17],L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17],N:[17,25,25,21,19,19,17],O:[14,17,17,17,17,17,14],
  P:[30,17,17,30,16,16,16],Q:[14,17,17,17,21,18,13],R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30],T:[31,4,4,4,4,4,4],U:[17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,4],W:[17,17,17,21,21,27,17],X:[17,17,10,4,10,17,17],
  Y:[17,17,10,4,4,4,4],Z:[31,1,2,4,8,16,31]
};
function label(ctx,row,cursor){
  const [,,,,,,runs,bg,alpha,limit,align,shadow]=row;
  const lines=[[]],widths=[0];
  let n=0,total=0;
  for(const [text,color,bold,italic] of runs){
    const font=(italic?'italic ':'')+(bold?'bold ':'')+'32px monospace';
    ctx.font=font;
    for(const c of text){
      if(++total>2048)break;
      const w=(c===' '?4:/[il!.,'|]/.test(c)?2:c==='I'?4:c.charCodeAt(0)<128?6:9)+(bold?1:0);
      if(c==='\n'||widths[n]+w>Math.min(500,Math.max(6,limit))){
        lines.push([]);widths.push(0);n++;
        if(c==='\n')continue;
      }
      lines[n].push([c,font,color,w]);widths[n]+=w;
    }
  }
  const width=Math.max(...widths),w=(width+2)*4,h=(lines.length*10+1)*4;
  if(cursor.x+w>ctx.canvas.width){cursor.x=0;cursor.y+=cursor.h+2;cursor.h=0;}
  if(cursor.y+h>ctx.canvas.height)return null;
  const {x,y}=cursor;
  cursor.x+=w+2;cursor.h=Math.max(cursor.h,h);
  ctx.fillStyle='rgba('+[bg>>16&255,bg>>8&255,bg&255,(bg>>>24)/255]+')';
  ctx.fillRect(x,y,w,h);
  ctx.textBaseline='top';ctx.globalAlpha=alpha/255;
  lines.forEach((line,i)=>{
    let left=x+4+(width-widths[i])*(align==='left'?0:align==='right'?4:2);
    for(const [c,font,color,advance] of line){
      ctx.font=font;
      for(let shift=shadow?4:0;shift>=0;shift-=4){
        ctx.fillStyle=shift?'#333':/^#[a-f0-9]{6}$/i.test(color)?color:'#'+(colors[color]||'ffffff');
        const x0=left+shift,y0=y+4+i*40+shift;
        if(letters[c]){
          const cols=c==='I'?3:5;
          letters[c].forEach((bits,j)=>{
            for(let k=0;k<cols;k++)if(bits&(1<<(cols-1-k)))
              ctx.fillRect(x0+k*4+(font.includes('italic')?3-j:0),y0+4*j,font.includes('bold')?8:4,4);
          });
        }else ctx.fillText(c,x0,y0,advance*4);
      }
      left+=advance*4;
    }
  });
  ctx.globalAlpha=1;
  return [w/160,h/160,[x,y,w,h].map(v=>v/ctx.canvas.width)];
}
const shapes=[null,[0,0,0,1,.5,1],[0,.5,0,1,.5,1],[.375,0,.375,.25,1,.25],
  [.125,0,.125,.75,1,.75],[0,0,.4375,1,1,.125],[.4375,0,0,.125,1,1],
  [0,.875,0,1,.125,1],null,null,null,null,[.25,0,.25,.5,.5,.5],[0,0,0,1,.125,1]];
function build(rows,ctx){
  const cursor={x:0,y:0,h:0},data=[],transparent=[];
  for(const row of rows){
    const [type,pos,,,mode,bright,name,mat,slots]=row,point=model(row);
    const billboard=['fixed','vertical','horizontal','center'].indexOf(mode);
    function face(p,u,v,style,color,uv=[0,0,1,1],blend=false){
      const a=point(p),b=sub(point(add(p,u)),a),c=sub(point(add(p,v)),a);
      (blend?transparent:data).push(...pos,billboard,...a,style,...b,color,...c,bright,...uv);
    }
    if(type==='t'){
      const rect=label(ctx,row,cursor);
      if(rect){
        const [w,h,uv]=rect;
        face([.025-w/2,h-.025,0],[w,0,0],[0,-h,0],-1,0,uv,true);
      }
      continue;
    }
    const color=mat&0xffffff,kind=mat>>>24&15,shape=mat>>>28;
    function box([x,y,z,w,h,d]){
      if(type==='i'){x-=.5;y-=.5;z-=.5;}
      const X=[w,0,0],Y=[0,h,0],Z=[0,0,d];
      const side=(i,p,u,v)=>face(p,u,v,slots[i]&32767,color,[0,0,1,1],kind===4);
      side(0,[x,y+h,z],X,Z);side(1,[x,y,z+d],X,mul(Z,-1));
      side(2,[x,y+h,z+d],X,mul(Y,-1));side(3,[x+w,y+h,z],mul(X,-1),mul(Y,-1));
      side(4,[x+w,y+h,z+d],mul(Z,-1),mul(Y,-1));side(5,[x,y+h,z],Z,mul(Y,-1));
    }
    if(type==='i'&&/(_pane|_bars|_door|_sword|_axe|_pickaxe|_shovel|_hoe|_ingot|_dye|_sign|_rod|_flower|^stick|^paper)$/.test(name)){
      // Generated items use a centered, one-pixel-thick sprite. The glass
      // pane item uses the glass face, not the edge of a placed pane.
      box([0,0,.46875,1,1,.0625]);
    }else if(shape===14){box(shapes[5]);box(shapes[6]);}
    else if(shape>=8&&shape<=11){
      box(shapes[1]);box(shape<10?[0,.5,shape===9?.5:0,1,.5,.5]:[shape===11?.5:0,.5,0,.5,.5,1]);
    }else box(shapes[shape]||[0,0,0,1,1,1]);
  }
  const floats=new Float32Array(data.length+transparent.length);
  floats.set(data);floats.set(transparent,data.length);
  if(!floats.every(Number.isFinite))throw Error('Invalid display geometry');
  return floats;
}
export async function displays(r,indexFile,root){
  if(r.displayPending)return;
  r.displayPending=true;
  try{
    const res=await indexFile('displays.json',null,root);
    if(!res.ok)return;
    const source=await res.text();
    if(source===r.displaySource||source.length>12*1024**2)return;
    const rows=JSON.parse(source);
    if(!Array.isArray(rows)||rows.length>50000)return;
    const d=r.device;
    let next=null;
    if(rows.length){
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=2048;
      const data=build(rows,canvas.getContext('2d'));
      if(!r.displayPipeline){
        const module=r.terrainModule;
        r.displayPipeline=await d.createRenderPipelineAsync({
          layout:'auto',vertex:{module,entryPoint:'displayVS',buffers:[{arrayStride:80,stepMode:'instance',
            attributes:Array.from({length:5},(_,i)=>({shaderLocation:i,offset:i*16,format:'float32x4'}))}]},
          fragment:{module,entryPoint:'displayFS',targets:[{format:r.canvasFormat,blend:{
            color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]},
          primitive:{topology:'triangle-strip'},depthStencil:{format:'depth32float',depthCompare:'greater',depthWriteEnabled:true}
        });
      }
      const tex=d.createTexture({size:[canvas.width,canvas.height],format:'rgba8unorm',
        usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
      d.queue.copyExternalImageToTexture({source:canvas},{texture:tex},[canvas.width,canvas.height]);
      next={tex,buffer:r.buffer(data.buffer),count:data.length/20};
    }
    r.displays?.tex.destroy();r.displays?.buffer.destroy();
    r.displays=next;r.displaySource=source;
    r.canvas.dataset.displays=String(rows.length);
    r.requestFrame();
  }catch(e){console.warn('Keeping previous Atlas displays',e);}
  finally{r.displayPending=false;}
}
export function drawDisplays(r,pass){
  const layer=r.displays;
  if(!layer?.count)return;
  const sheet=r.sheet||r.emptySheet;
  if(layer.sheet!==sheet){
    layer.group=r.device.createBindGroup({layout:r.displayPipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:r.constants}},{binding:5,resource:r.materials.pixels},
      {binding:9,resource:sheet.createView()},{binding:10,resource:layer.tex.createView()}]});
    layer.sheet=sheet;
  }
  pass.setPipeline(r.displayPipeline);pass.setBindGroup(0,layer.group);
  pass.setVertexBuffer(0,layer.buffer);pass.draw(4,layer.count);
}
