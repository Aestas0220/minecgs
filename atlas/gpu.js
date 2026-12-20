import {displays,drawDisplays} from './displays.js?v=13';
import {GPUClock} from './timing.js';
import {frame, visibility, clamp} from './camera.js?v=6';
import {materials,blockSheet} from './materials.js';

const dataRoot=new URL('./data/',import.meta.url);
export const liveRoot=location.origin==='https://minecgs.com'?'https://map.minecgs.com/atlas/data/':undefined;
const urlFor=(file,root=dataRoot)=>new URL(file,root).href;
const bytesPerQuad=16;
const validName=(s,ext)=>typeof s==='string'&&s.endsWith('.'+ext)&&/^[0-9a-f]{24}\.[a-z]+$/.test(s);
async function indexFile(name,revision,root) {
  // BlueMap 5.28's default CLI config also supplies a shared cache lifetime.
  // Only mutable index files need a fresh URL. Hashed tiles remain cacheable.
  const url=new URL(name,root);
  url.searchParams.set('check',String(Math.floor(Date.now()/15000)));
  if(revision)url.searchParams.set('v',revision);
  return fetch(url,{cache:'no-store',signal:AbortSignal.timeout(20000)});
}
export async function manifest(current,root=dataRoot) {
  // Initial display still needs only one request. An unchanged tab reads just 21 bytes.
  let revision;
  if(current){
    const check=await indexFile('revision.txt',null,root);
    if(check.ok){
      revision=(await check.text()).trim();
      if(!/^[0-9a-f]{20}$/.test(revision))throw Error('Invalid atlas revision');
      if(revision===current)return null;
    }else if(check.status!==404||root!==dataRoot)throw Error('Atlas revision '+check.status);
  }
  const res=await indexFile('atlas.json',revision,root);
  if(!res.ok)throw Error('Atlas manifest '+res.status);
  const m=await res.json();
  if(revision&&revision!==m.version)throw Error('Atlas publication in progress');
  if(m.pages&&Object.entries(m.pages).some(([k,v])=>!/^\d{1,3}$/.test(k)||Number(k)>=240||!validName(v,'uv')))
    throw Error('Invalid Atlas detail page');
  if(m.patterns&&(!validName(m.patterns,'mat')||!Number.isInteger(m.slots)||m.slots<2||m.slots>1024||
    !Number.isInteger(m.samples)||m.samples<1||m.samples>=m.slots))throw Error('Invalid Atlas block materials');
  if(m.format!==4&&m.format!==3&&m.format!==2 || !/^[0-9a-f]{20}$/.test(m.version) || String(m.origin)!=='480,-64,-2656' ||
    String(m.size)!=='1888,2016' || !Array.isArray(m.tiles) || m.tiles.length!==240 || !validName(m.base,'pack')
    || !validName(m.texture,'png') || !validName(m.light,'sun') || m.tiles.some((t,i)=>
       !Array.isArray(t)||t.length!==13||!validName(t[7],'mq')||!validName(t[10],'mq')||
       t[0]!==i%15*128||t[1]!==Math.floor(i/15)*128||
       t[2]!==Math.min(128,1888-t[0])||t[3]!==Math.min(128,2016-t[1])||
       !Number.isInteger(t[4])||t[4]<1||t[4]>265||
       [t[5],t[8],t[11]].some(n=>!Number.isInteger(n)||n<1||n>64000000)||
       [t[6],t[9],t[12]].some(n=>!Number.isInteger(n)||n<0||n>4000000)) ||
       m.tiles.reduce((sum,t)=>sum+t[6],0)>8000000) throw Error('Incompatible atlas');
  if(m.unlit&&(!Array.isArray(m.unlit)||m.unlit.some(id=>!Number.isInteger(id)||id<0||id>=240)))
    throw Error('Invalid Atlas lighting status');
  if(m.vanilla&&!validName(m.vanilla,'png'))throw Error('Invalid Vanilla surface');
  if(m.opening){
    const {base,texture,ids}=m.opening;
    if(!validName(base,'pack')||!validName(texture,'webp')||!Array.isArray(ids)||!ids.length||
      ids.some((n,i)=>!Number.isInteger(n)||n<0||n>=240||(i&&n<=ids[i-1])))throw Error('Invalid opening');
  }
  // Never accept a data origin supplied by a downloaded manifest.
  return {...m,root};
}
class Pool {
  constructor(count){
    this.pending=new Map();
    this.bundled=new Set();
    this.workers=Array.from({length:count},()=>{
      const w=new Worker(new URL('./decode.js?v=9',import.meta.url),{type:'module'});
      w.onmessage=({data:{id,error,buffer}})=>{
        const req=this.pending.get(id);
        if(!req)return;
        this.pending.delete(id);
        if(error)req.reject(Error(error));else req.resolve(buffer);
      };
      w.onerror=({message})=>{
        w.failed=true;
        for(const [id,req] of this.pending)if(req.worker===w){req.reject(Error(message));this.pending.delete(id);}
      };
      return w;
    });
    this.serial=0;
  }
  // Hash-identical tiles are already available from the static site,
  // even after the live server has published a newer revision.
  url(file,root){
    return urlFor(file,this.bundled.has(file)?dataRoot:root);
  }
  request(file,count,parts,order,root=this.root){
    const id=this.serial++;
    const worker=this.workers[id%this.workers.length];
    if(worker.failed)return Promise.reject(Error("Atlas worker unavailable"));
    return new Promise((resolve,reject)=>{
      this.pending.set(id,{resolve,reject,worker});
      worker.postMessage({id,url:this.url(file,root),count,parts,order});
    });
  }
}

const mips=`
@group(0) @binding(0) var tex:texture_2d<f32>;
@group(0) @binding(1) var taps:sampler;
@vertex fn vert(@builtin(vertex_index) id:u32) -> @builtin(position) vec4f {
 let v=array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.));
 return vec4f(v[id],0.,1.);
}
@fragment fn frag(@builtin(position) p:vec4f) -> @location(0) vec4f {
 return textureSampleLevel(tex,taps,2.*p.xy/vec2f(textureDimensions(tex)),0.);
}`;

export class Renderer {
  constructor(canvas,requestFrame,failed){
    this.canvas=canvas;
    this.requestFrame=requestFrame;
    this.failed=failed;
    this.pool=new Pool(3);
    this.frameID=0;
    this.flight=0;
    this.ready=[];
    this.cache=new Map();
    this.pages=new Map();
    this.pageFlight=0;
    this.pageBytes=0;
    this.pageLimit=72*1024**2;
    this.failures=new Map();
    this.drawList=[];
    this.retained=new Map();
    this.cacheBytes=0;
    this.maxBytes=104*1024**2;
    this.scale=1;
    this.mode='auto';
    this.sunlit=true;
    this.suspend=false;
    this.stats={};
  }
  async init(selected){
    const gpu=navigator.gpu;
    if(!gpu)throw Error('WebGPU unavailable');
    const adapter=selected||await gpu.requestAdapter({powerPreference:'high-performance'});
    if(!adapter||adapter.info?.isFallbackAdapter)throw Error('Hardware adapter unavailable');
    const info=adapter.info||{};
    this.adapter=[info.vendor,info.architecture,info.description].filter(Boolean).join(' ');
    const time=adapter.features.has('timestamp-query');
    let device;
    try{device=await adapter.requestDevice({requiredFeatures:time?['timestamp-query']:[]});}
    catch(e){if(!time)throw e;device=await (await gpu.requestAdapter()).requestDevice();}
    this.device=device;
    device.lost.then(info=>{if(info.reason!=='destroyed')this.failed(Error('Device lost '+info.message));});
    device.onuncapturederror=e=>this.failed(e.error);
    this.clock=new GPUClock(device);
    const context=this.canvas.getContext('webgpu');
    if(!context)throw Error('WebGPU canvas not available');
    const format=gpu.getPreferredCanvasFormat();
    context.configure({device,format,alphaMode:'opaque'});
    this.context=context;
    const [code,response]=await Promise.all([
      fetch(new URL('./terrain.wgsl?v=13',import.meta.url)).then(r=>r.text()),
      fetch(new URL('./seus-sky.webp',import.meta.url))
    ]);
    const shader=device.createShaderModule({code});
    this.terrainModule=shader;this.canvasFormat=format;
    const problems=(await shader.getCompilationInfo()).messages.filter(m=>m.type==='error');
    if(problems.length)throw Error(problems.map(m=>m.lineNum+' '+m.message).join('\n'));
    this.pipeline=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module:shader,entryPoint:'vs',buffers:[
        {arrayStride:bytesPerQuad,stepMode:'instance',attributes:[{shaderLocation:0,offset:0,format:'uint32x4'}]}
      ]},
      fragment:{module:shader,entryPoint:'fs',targets:[{format}]},
      primitive:{topology:'triangle-strip',cullMode:'back'},
      depthStencil:{format:'depth32float',depthWriteEnabled:true,depthCompare:'greater'},
    });
    this.constants=device.createBuffer({size:112,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    this.materials=materials(device);
    this.emptySheet=device.createTexture({size:[1,1],format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING});
    if(!response.ok)throw Error('Sky '+response.status);
    const image=await createImageBitmap(await response.blob(),{colorSpaceConversion:'none'});
    const dome=device.createTexture({size:[image.width,image.height],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    device.queue.copyExternalImageToTexture({source:image},{texture:dome},[image.width,image.height]);
    image.close();
    this.dome=dome.createView();
    this.sky=await device.createRenderPipelineAsync({
      layout:'auto',vertex:{module:shader,entryPoint:'skyVS'},
      fragment:{module:shader,entryPoint:'skyFS',targets:[{format}]},
      depthStencil:{format:'depth32float',depthWriteEnabled:false,depthCompare:'equal'},
    });
    this.skyBindings=device.createBindGroup({layout:this.sky.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.constants}},{binding:6,resource:this.materials.sky},
      {binding:7,resource:this.materials.cloudFilter},{binding:8,resource:this.dome}]});
    this.sampler=device.createSampler({magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'});
    this.emptyPage=this.pageBuffer(new Uint32Array(1).buffer,null);
    const module=device.createShaderModule({code:mips});
    this.mip=await device.createRenderPipelineAsync({layout:'auto',vertex:{module,entryPoint:'vert'},
      fragment:{module,entryPoint:'frag',targets:[{format:'rgba8unorm'}]}});
  }
  async texture(file,root=this.pool.root,keep=[]){
    const response=await fetch(this.pool.url(file,root),{cache:'force-cache',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('Texture '+response.status);
    const blob=await response.blob();
    const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    if(!file.startsWith(Array.from(new Uint8Array(hash).slice(0,12),n=>n.toString(16).padStart(2,'0')).join('')))
      throw Error('Surface checksum failed');
    const img=await createImageBitmap(blob,{colorSpaceConversion:'none'});
    if(img.width!==2048||img.height!==2048){img.close();throw Error('Unexpected texture size');}
    const d=this.device;
    const tex=d.createTexture({size:[2048,2048],format:'rgba8unorm',mipLevelCount:10,
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    d.queue.copyExternalImageToTexture({source:img},{texture:tex},[2048,2048]);
    img.close();
    const cmd=d.createCommandEncoder();
    // Keep measured roofs and overview pixels together with their original
    // geometry. Regenerate the mip chain only after stitching the full surface.
    for(const {x,z,w,d:depth} of keep){
      const origin=[x,z];
      cmd.copyTextureToTexture({texture:this.surface,origin},{texture:tex,origin},[w,depth]);
    }
    const view=i=>tex.createView({baseMipLevel:i,mipLevelCount:1});
    for(let i=1;i<10;i++){
      const bind=d.createBindGroup({layout:this.mip.getBindGroupLayout(0),entries:[
        {binding:0,resource:view(i-1)},{binding:1,resource:this.sampler}]});
      const pass=cmd.beginRenderPass({colorAttachments:[{view:view(i),loadOp:'clear',storeOp:'store'}]});
      pass.setPipeline(this.mip);pass.setBindGroup(0,bind);pass.draw(3);pass.end();
    }
    d.queue.submit([cmd.finish()]);
    return tex;
  }
  mesh(data,withPage){
    const raw=data.mesh||data;
    return {gpu:this.buffer(raw),ranges:data.ranges,order:withPage?data.order:null,bytes:raw.byteLength+(withPage&&data.order?data.order.byteLength:0)};
  }
  buffer(data,copy=false){
    const buffer=this.device.createBuffer({size:Math.max(bytesPerQuad,data.byteLength),usage:GPUBufferUsage.VERTEX|(copy?GPUBufferUsage.COPY_SRC:0),mappedAtCreation:true});
    new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data));
    buffer.unmap();
    return buffer;
  }
  pageBuffer(coords,image){
    const d=this.device;
    const width=image?.width||1,height=image?.height||1;
    const offsets=d.createBuffer({size:coords.byteLength,usage:GPUBufferUsage.STORAGE,mappedAtCreation:true});
    new Uint8Array(offsets.getMappedRange()).set(new Uint8Array(coords));
    offsets.unmap();
    const tex=d.createTexture({size:[width,height],format:'rgba8unorm',
      usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST|GPUTextureUsage.RENDER_ATTACHMENT});
    if(image)d.queue.copyExternalImageToTexture({source:image},{texture:tex},[width,height]);
    const group=d.createBindGroup({layout:this.pipeline.getBindGroupLayout(1),entries:[
      {binding:0,resource:{buffer:offsets}},{binding:1,resource:tex.createView()}]});
    return {group,bytes:coords.byteLength+4*width*height,destroy(){offsets.destroy();tex.destroy();}};
  }
  requestPage(tile,order){
    const key=tile.high+tile.page,slot={last:this.frameID};
    this.pages.set(key,slot);
    this.pageFlight++;
    this.pool.request(tile.page,tile.hn,null,order).then(({coords,image})=>{
      try{
        if(this.pages.get(key)!==slot)return;
        slot.page=this.pageBuffer(coords,image);
        this.pageBytes+=slot.page.bytes;
      }finally{image.close();}
    }).catch(e=>{
      console.warn('Skipping unavailable detail page',e);
      this.pages.delete(key);
      this.failures.set(key,performance.now()+30000);
      setTimeout(this.requestFrame,30500);
    }).finally(()=>{this.pageFlight--;this.requestFrame();});
  }
  // Only surfaces occupying enough pixels benefit from the additional imagery.
  // The ordinary LOD stays on screen throughout a page fetch.
  selectPages(list,f){
    if(!this.sunlit||this.mode==='base')return 0;
    const reach=this.mode==='detail'?300:184;
    const picks=[];
    for(const entry of list){
      const {tile:t}=entry;
      if(entry.lod!==2||!t.page)continue;
      const near=this.distance(f,t),key=t.high+t.page;
      if(near>reach||(this.failures.get(key)||0)>performance.now())continue;
      const dx=t.cx-f.eye[0],dz=t.cz-f.eye[2];
      const side=Math.abs(dx*f.right[0]+(t.h*.5-f.eye[1])*f.right[1]+dz*f.right[2]);
      picks.push({entry,key,score:near+.43*side});
    }
    picks.sort((a,b)=>a.score-b.score);
    let pending=0;
    for(const {entry,key} of picks.slice(0,this.mode==='detail'?6:4)){
      const item=this.pages.get(key);
      if(item){
        item.last=this.frameID;
        entry.page=item.page;
      }else if(!this.suspend&&entry.tile===this.bakedTiles[entry.tile.id]){
        pending++;
        if(this.pageFlight<2&&this.flight<5)this.requestPage(entry.tile,entry.order);
      }
    }
    if(this.pageBytes>this.pageLimit){
      const old=[...this.pages].filter(([,v])=>v.page&&v.last!==this.frameID).sort((a,b)=>a[1].last-b[1].last);
      for(const [k,v] of old){
        if(this.pageBytes<=this.pageLimit)break;
        this.pageBytes-=v.page.bytes;v.page.destroy();this.pages.delete(k);
      }
    }
    return pending;
  }
  async sun(file,root=this.pool.root) {
    const dim=2816;
    // Inflating this ~8 MB surface on the main thread interrupted the first fly-in.
    const data=await this.pool.request(file,dim*dim,null,null,root);
    const tex=this.device.createTexture({size:[dim,dim],format:'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
    this.device.queue.writeTexture({texture:tex},data,{bytesPerRow:dim},[dim,dim]);
    return tex;
  }
  bind(tex,sun,sheet=this.sheet) {
    return this.device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[
      {binding:0,resource:{buffer:this.constants}},{binding:1,resource:tex.createView()},{binding:2,resource:this.sampler},
      {binding:3,resource:sun.createView()},
      {binding:4,resource:this.materials.detail},{binding:5,resource:this.materials.pixels},
      {binding:6,resource:this.materials.sky},{binding:7,resource:this.materials.cloudFilter},{binding:8,resource:this.dome},
      {binding:9,resource:(sheet||this.emptySheet).createView()}]});
  }
  // Only Vanilla needs the neutral column texture. Cache it across time
  // switches, and retire it atomically when a new bake replaces the world.
  loadVanilla(){
    const file=this.vanillaFile;
    if(!file||this.vanilla||this.loadingVanilla||performance.now()<this.retryVanillaAt)return;
    this.loadingVanilla=file;
    this.texture(file).then(tex=>{
      if(this.vanillaFile!==file){tex.destroy();return;}
      this.vanilla=tex;
      this.vanillaBindings=this.bind(tex,this.shadow);
    }).catch(err=>{
      console.warn('Vanilla surface unavailable',err);
      this.retryVanillaAt=performance.now()+15000;
      setTimeout(this.requestFrame,15500);
    }).finally(()=>{
      if(this.loadingVanilla===file)this.loadingVanilla=null;
      this.requestFrame();
    });
  }
  installSheet(data){
    const sheet=blockSheet(this.device,data);
    this.bindings=this.bind(this.surface,this.shadow,sheet);
    this.sheet=sheet;
    if(this.vanilla)this.vanillaBindings=this.bind(this.vanilla,this.shadow);
    this.canvas.dataset.texels='16';
  }
  loadSheet(){
    const file=this.sheetFile;
    if(!file||this.sheet||this.loadingSheet||performance.now()<this.retrySheetAt)return;
    this.loadingSheet=file;
    this.pool.request(file,512*512*4).then(data=>{
      if(this.sheetFile!==file)return;
      this.installSheet(data);
    }).catch(err=>{
      if(this.sheetFile!==file)return;
      console.warn('Block materials unavailable',err);
      this.retrySheetAt=performance.now()+15000;
      setTimeout(this.requestFrame,15500);
    }).finally(()=>{
      if(this.loadingSheet===file)this.loadingSheet=null;
      this.requestFrame();
    });
  }
  loadSun() {
    if(this.sunReady||this.loadingSun||performance.now()<this.retrySunAt)return;
    const v=this.sunFile;
    this.loadingSun=v;
    this.sun(this.sunFile).then(tex=>{
      if(this.sunFile!==v){tex.destroy();return;}
      this.bindings=this.bind(this.surface,tex);
      if(this.vanilla)this.vanillaBindings=this.bind(this.vanilla,tex);
      this.shadow.destroy();this.shadow=tex;this.sunReady=true;
      this.requestFrame();
    }).catch(err=>{
      console.warn('Sun texture unavailable',err);
      this.retrySunAt=performance.now()+15000;
      setTimeout(this.requestFrame,15500);
    }).finally(()=>{if(this.loadingSun===v)this.loadingSun=null;});
  }
  syncDisplays(){return displays(this,indexFile,liveRoot||dataRoot);}
  async refresh(m,first=false,report=()=>{}){
    const opening=first&&m.opening;
    const expanding=this.partial&&m.version===this.version;
    if(m.version===this.version&&!expanding)return false;
    const ids=opening?new Set(opening.ids):null;
    let offset=0;
    const parts=[];
    const tiles=m.tiles.map(([x,z,w,d,h,bytes,n,mid,mb,mn,high,hb,hn],id)=>{
      if(ids&&!ids.has(id))n=0;
      else parts.push([bytes,n]);
      const tile={id,x,z,w,d,h,cx:x+w/2,cz:z+d/2,radius:Math.hypot(w,d,h+8)*.5,
        offset,n,mid,mb,mn,high,hb,hn,lod:this.tiles?.[id].lod||0,page:m.pages?.[id]};
      offset+=n;return tile;
    });
    // The first wide shot already has baked lighting. Avoid downloading the
    // additional occlusion texture until at least one closer LOD is in view.
    const source=opening||m;
    const changeSun=this.sunFile!==m.light;
    const needSun=this.sunReady||this.loadingSun;
    const changeVanilla=this.vanillaFile!==m.vanilla;
    const changeSheet=this.sheetFile!==m.patterns;
    // The provisional mesh is useful for Vanilla immediately. For the three
    // lit modes replace each complete tile only when its capture is ready.
    const pending=new Set(m.unlit);
    const keep=new Set();
    if(!opening&&!this.partial&&this.bakedTiles&&this.format>=3&&m.format>=3&&!changeSheet){
      for(const id of pending)if(this.bakedTiles[id].measured)keep.add(id);
    }
    for(const t of tiles)t.measured=!pending.has(t.id);
    let bakedCount=0;
    const bakedTiles=keep.size?tiles.map(t=>{
      const src=keep.has(t.id)?this.bakedTiles[t.id]:t;
      const offset=bakedCount;
      bakedCount+=src.n;
      return {...src,offset};
    }):tiles;
    const replaceSurface=this.textureFile!==source.texture||
      keep.size!==(this.kept?.size??0)||[...keep].some(id=>!this.kept.has(id));
    // Stage the focus first. Near-to-far draw order can put all six
    // requests at the bottom of the screen, well outside the subject.
    const near=[];
    if(this.version&&!expanding)for(const {tile,lod} of [...this.drawList].sort((a,b)=>a.score-b.score)){
      if(!lod)continue;
      const next=(this.sunlit?bakedTiles:tiles)[tile.id],fine=lod===2;
      const key=fine?next.high:next.mid;
      if(this.cache.has(key))continue;
      near.push(this.pool.request(key,fine?next.hn:next.mn,null,null,m.root)
        .then(data=>({key,fine,data})));
      if(near.length===6)break;
    }
    const results=await Promise.allSettled([
      this.baseFile===source.base?null:this.pool.request(source.base,offset,parts,null,m.root).then(data=>{report(22);return data;}),
      !replaceSurface?null:this.texture(source.texture,m.root,[...keep].map(id=>tiles[id])).then(tex=>{report(24);return tex;}),
      !changeSun?null:needSun?this.sun(m.light,m.root):this.device.createTexture({size:[1,1],format:'r8unorm',usage:GPUTextureUsage.TEXTURE_BINDING}),
      changeVanilla&&this.vanilla&&m.vanilla?this.texture(m.vanilla,m.root):null,
      changeSheet&&this.sheet&&m.patterns?this.pool.request(m.patterns,512*512*4,null,null,m.root):null,
      ...near]);
    const [geometry,surface,sun,vanilla,patterns,...meshes]=results;
    const failure=results.find(r=>r.status==='rejected');
    if(failure){
      surface.value?.destroy();sun.value?.destroy();vanilla.value?.destroy();
      throw failure.reason;
    }
    const tex=surface.value||this.surface;
    const base=geometry.value?this.buffer(geometry.value,true):this.base;
    let bakedBase=base;
    if(keep.size){
      bakedBase=this.device.createBuffer({size:Math.max(1,bakedCount)*bytesPerQuad,
        usage:GPUBufferUsage.VERTEX|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});
      const cmd=this.device.createCommandEncoder();
      for(const {id,offset,n} of bakedTiles){
        if(!n)continue;
        const old=keep.has(id);
        const src=(old?this.bakedTiles:tiles)[id];
        cmd.copyBufferToBuffer(old?this.bakedBase:base,src.offset*bytesPerQuad,bakedBase,offset*bytesPerQuad,n*bytesPerQuad);
      }
      this.device.queue.submit([cmd.finish()]);
    }
    for(const {value:{key,fine,data}} of meshes){
      if(this.cache.has(key))continue;
      const item=this.mesh(data,fine);
      this.cacheBytes+=item.bytes;
      this.cache.set(key,{...item,key,last:this.frameID});
    }
    if(changeSheet){
      this.sheet?.destroy();
      this.sheet=null;this.loadingSheet=null;this.retrySheetAt=0;
      this.sheetFile=m.patterns;
      delete this.canvas.dataset.texels;
    }
    // A first connection to the live world can replace hundreds of hashes.
    // Keep only the visible, resident LODs while their replacements stream.
    // Preserve the complete tile descriptor, including its own draw counts
    // and lighting page. Never attach an old UV table to the new geometry.
    // The camera may have moved while the new resources were downloading.
    // Carry over the latest LOD hysteresis, not the value at request time.
    if(this.tiles)for(const tile of tiles)tile.lod=bakedTiles[tile.id].lod=this.tiles[tile.id]?.lod||0;
    this.retained.clear();
    if(!expanding&&!changeSheet&&this.format===m.format&&this.lastSunlit===this.sunlit){
      for(const {tile,lod} of this.drawList){
        const next=(this.sunlit?bakedTiles:tiles)[tile.id];
        if(lod&&(lod===2?tile.high!==next.high:tile.mid!==next.mid))
          this.retained.set(tile.id,{tile,lod});
      }
    }
    // The near tiles, material sheet and shadow map remain live while the full
    // campus streams in. Swap only the distant geometry and colour texture.
    if(changeVanilla){
      this.vanilla?.destroy();
      this.vanilla=vanilla.value;this.vanillaFile=m.vanilla;this.retryVanillaAt=0;
      this.loadingVanilla=null;
    }
    if(tex!==this.surface)this.surface?.destroy();
    if(this.bakedBase!==this.base)this.bakedBase?.destroy();
    if(base!==this.base)this.base?.destroy();
    if(changeSun){
      this.shadow?.destroy();
      Object.assign(this,{shadow:sun.value,sunReady:!!needSun,loadingSun:null,sunFile:m.light,retrySunAt:0});
    }
    Object.assign(this,{surface:tex,base,tiles,bakedBase,bakedTiles,kept:keep,version:m.version,format:m.format,partial:!!opening,
      baseFile:source.base,textureFile:source.texture});
    this.bindings=this.bind(tex,this.shadow);
    this.vanillaBindings=this.vanilla?this.bind(this.vanilla,this.shadow):null;
    if(patterns.value)this.installSheet(patterns.value);
    this.pool.root=m.root;
    if(m.root===dataRoot&&m.edition){
      this.pool.bundled=new Set([m.base,m.texture,m.vanilla,m.patterns,m.light,...Object.values(m.pages||{}),
        ...tiles.flatMap(t=>[t.mid,t.high])]);
    }
    this.plains=m.plains===true&&m.slots<=512;
    this.highMeshes=new Set(tiles.map(t=>t.high));
    for(const id of keep)this.highMeshes.add(bakedTiles[id].high);
    this.failures.clear();
    this.canvas.dataset.version=m.version;
    this.requestFrame();
    return true;
  }
  resize() {
    const {canvas,device}=this;
    const dpr=(window.devicePixelRatio||1)*this.scale;
    const max=device.limits.maxTextureDimension2D;
    // At native density, render only the visible horizontal crop. Preserve
    // vertical overscan on extra-wide displays for the animated object-position.
    const w=clamp(Math.round(canvas.clientWidth*dpr),1,max);
    const height=Math.round(canvas.clientHeight*dpr);
    const h=clamp(this.filmAspect?Math.max(height,Math.round(w/this.filmAspect)):height,1,max);
    if(this.depth&&canvas.width===w&&canvas.height===h)return;
    canvas.width=w;canvas.height=h;
    this.depth?.destroy();
    this.depth=device.createTexture({size:[w,h],format:'depth32float',usage:GPUTextureUsage.RENDER_ATTACHMENT});
    this.depthView=this.depth.createView();
  }
  fetchTile(t){
    this.flight++;
    const item={last:this.frameID,key:t.key,bytes:t.count*bytesPerQuad};
    this.cache.set(t.key,item);
    this.pool.request(t.key,t.count).then(buffer=>{
      this.ready.push({item,buffer,key:t.key});
    },error=>{
      console.warn(t.key,error);
      this.cache.delete(t.key);
      this.failures.set(t.key,performance.now()+15000);
      setTimeout(this.requestFrame,15500);
    }).finally(()=>{this.flight--;this.requestFrame();});
  }
  // A preset flight can cross several LOD bands in 620 ms. Request the destination
  // before the intermediate scenery competes with it for network slots.
  focus(camera) {
    if(!this.tiles||this.mode==='base'||this.suspend||this.flight>=6)return;
    const tile=(this.sunlit?this.bakedTiles:this.tiles).find(t=>camera.x>=t.x&&camera.x<t.x+t.w&&camera.z>=t.z&&camera.z<t.z+t.d);
    if(!tile)return;
    const f=frame(camera,this.canvas.width,this.canvas.height);
    const dist=this.distance(f,tile);
    const level=this.detail(f,tile,dist);
    if(!level)return;
    const key=level===2?tile.high:tile.mid;
    if(!this.cache.has(key)&&(this.failures.get(key)||0)<performance.now())
      this.fetchTile({key,count:level===2?tile.hn:tile.mn});
  }
  distance(f,tile){
    const x=Math.max(0,Math.abs(f.eye[0]-tile.cx)-tile.w*.5);
    const z=Math.max(0,Math.abs(f.eye[2]-tile.cz)-tile.d*.5);
    return Math.hypot(x,z,Math.max(0,f.eye[1]-tile.h));
  }
  detail(f,tile,dist){
    if(this.mode==='base')return 0;
    if(this.filmAspect)return dist<(tile.lod===2?172:145)?2:dist<(tile.lod?422:380)?1:0;
    // A low-DPI embed still needs the same window bays as its fullscreen view.
    const pixels=Math.max(f.focal,1640)/Math.max(dist,1);
    const high=this.mode==='detail'?4.7:6.6;
    if(pixels>high*(tile.lod===2 ? .90 : 1)&&dist<520)return 2;
    return pixels>(tile.lod>0?2.25:2.55)&&dist<940?1:0;
  }
  priority(f,tile,dist){
    const dx=tile.cx-f.eye[0],dz=tile.cz-f.eye[2],dy=tile.h*.5-f.eye[1];
    const offAxis=Math.abs(dx*f.right[0]+dy*f.right[1]+dz*f.right[2])+
      Math.abs(dx*f.up[0]+dz*f.up[2]+dy*f.up[1]);
    return dist+1.4*offAxis;
  }
  prepare(f){
    const list=this.drawList;
    list.length=0;
    const wanted=[],lods=[0,0,0],id=++this.frameID;
    let uploads=0;
    while(this.ready.length&&uploads<2500000){
      const {item,buffer}=this.ready.shift();
      Object.assign(item,this.mesh(buffer,this.highMeshes.has(item.key)));
      uploads+=(buffer.mesh||buffer).byteLength;this.cacheBytes+=item.bytes;
    }
    if(this.lastSunlit!==this.sunlit)this.retained.clear();
    this.lastSunlit=this.sunlit;
    for(const tile of this.sunlit?this.bakedTiles:this.tiles){
      const depth=visibility(f,tile);
      if(!depth){
        if(this.retained.size)this.retained.delete(tile.id);
        continue;
      }
      const dist=this.distance(f,tile);
      let lod=this.detail(f,tile,dist);
      tile.lod=this.tiles[tile.id].lod=lod;
      const score=lod?this.priority(f,tile,dist):Infinity;
      let item=null,shown=tile;
      if(lod>0){
        const key=lod===2?tile.high:tile.mid;
        item=this.cache.get(key);
        if(item)item.last=id;
        else if((this.failures.get(key)||0)<performance.now()){
          wanted.push({key,count:lod===2?tile.hn:tile.mn,score});
        }
        if(!item?.gpu&&this.retained.size){
          const old=this.retained.get(tile.id);
          if(old&&old.lod<=lod){
            const cached=this.cache.get(old.lod===2?old.tile.high:old.tile.mid);
            if(cached?.gpu){item=cached;shown=old.tile;lod=old.lod;}
          }
        }
        if(!item?.gpu&&lod===2){item=this.cache.get(tile.mid);lod=1;}
        if(!item?.gpu)lod=0;
      }
      if(this.retained.size&&shown===tile)this.retained.delete(tile.id);
      if(item?.gpu)item.last=id;
      lods[lod]++;
      list.push({tile:shown,depth,lod,score,gpu:item?.gpu,ranges:item?.ranges,order:item?.order});
    }
    list.sort((a,b)=>a.depth-b.depth);
    if(!this.suspend&&(lods[2]||list.some(e=>e.tile.lod===2)))this.loadSheet();
    if(!this.suspend&&wanted.length>0){
      wanted.sort((a,b)=>a.score-b.score);
      for(const tile of wanted){
        if(this.flight+this.ready.length>=6)break;
        if(!this.cache.has(tile.key))this.fetchTile(tile);
      }
    }
    if(this.cacheBytes>this.maxBytes){
      const old=Array.from(this.cache.entries()).filter(([,v])=>v.gpu&&v.last!==id).sort((a,b)=>a[1].last-b[1].last);
      for(const [k,v] of old){
        if(this.cacheBytes<=this.maxBytes)break;
        this.cacheBytes-=v.bytes;v.gpu.destroy();this.cache.delete(k);
      }
    }
    if(!this.sunlit)this.loadVanilla();
    if(this.sunlit&&!this.suspend&&(lods[1]||lods[2]||wanted.length))this.loadSun();
    const pages=this.selectPages(list,f);
    this.pending=this.ready.length+this.flight+wanted.length+Number(!!this.loadingSun)+Number(!!this.loadingVanilla)+Number(!!this.loadingSheet)+this.pageFlight+pages;
    if(this.ready.length)this.requestFrame();
    return lods;
  }
  draw(camera,measure) {
    this.resize();
    const f=frame(camera,this.canvas.width,this.canvas.height);
    const lods=this.prepare(f);
    const d=this.device;
    const constants=new Float32Array(28);
    constants.set(f.matrix);constants.set(f.eye,16);
    constants[19]=this.sheet?(this.plains?2:1):0;
    constants.set([Number(this.sunlit),f.sx,f.sy,this.format],20);
    // Interpolate once per frame, including the sky and fog in the same exposure.
    const phase=this.skyTime||0;
    const ease=(a,b)=>{const v=clamp((phase-a)/(b-a),0,1);return v*v*(3-2*v);};
    constants.set([ease(0,.54),this.wind||0,ease(.54,1),phase],24);
    d.queue.writeBuffer(this.constants,0,constants);
    const encoder=d.createCommandEncoder();
    const desc={colorAttachments:[{view:this.context.getCurrentTexture().createView(),
      loadOp:'clear',storeOp:'store',clearValue:[.04,.07,.12,1]}],
      depthStencilAttachment:{view:this.depthView,depthLoadOp:'clear',depthClearValue:0,depthStoreOp:'discard'}};
    const slot=measure?this.clock.start(desc):null;
    const pass=encoder.beginRenderPass(desc);
    pass.setPipeline(this.pipeline);pass.setBindGroup(0,(!this.sunlit&&this.vanillaBindings)||this.bindings);
    let last,lastPage,quads=0,calls=0;
    for(const {tile:t,lod,gpu,page,ranges} of this.drawList){
      const count=lod===2?t.hn:lod===1?t.mn:t.n;
      if(!count)continue;
      const buffer=lod?gpu:this.sunlit?this.bakedBase:this.base;
      const group=page?.group||this.emptyPage.group;
      if(group!==lastPage){pass.setBindGroup(1,group);lastPage=group;}
      if(last!==buffer){pass.setVertexBuffer(0,buffer);last=buffer;}
      if(ranges){
        // All faces on one axis behind their own plane are back-facing.
        // Include the eye plane conservatively, using eighth-block units.
        for(let i=0;i<6;i++){
          const {first,end,planes}=ranges[i];
          const cut=f.eye[i<2?1:i<4?2:0]*(i&1?8:-8)-.01;
          let lo=0,hi=planes.length/2;
          while(lo<hi){
            const mid=(lo+hi)>>1;
            if(planes[mid*2]<cut)lo=mid+1;else hi=mid;
          }
          const start=lo?planes[lo*2-1]:first;
          if(start<end){pass.draw(4,end-start,0,start);quads+=end-start;calls++;}
        }
        continue;
      }
      pass.draw(4,count,0,lod?0:t.offset);
      quads+=count;calls++;
    }
    // Draw only the untouched depth samples. The sky never replaces a far tile.
    pass.setPipeline(this.sky);pass.setBindGroup(0,this.skyBindings);pass.draw(3);
    drawDisplays(this,pass);
    pass.end();
    this.clock.resolve(encoder,slot);
    d.queue.submit([encoder.finish()]);
    if(slot)this.clock.read(slot,measure).catch(this.failed);
    this.stats={quads,calls:calls+1,lods,pages:this.drawList.filter(t=>t.page).length,pending:this.pending,texels:this.sheet?16:0,
      uploads:this.cacheBytes+this.pageBytes,width:this.canvas.width,height:this.canvas.height};
    return this.stats;
  }
}
