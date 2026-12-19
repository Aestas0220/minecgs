// Original 16 px/block material relief. Store relative multipliers, so a
// mipmapped texture can be shared across the different dyes, species and LODs.
// Unlike floating-point screen noise, every fleck stays on its block as we orbit.
function relief(x,y,k) {
  const u=x&15,v=y&15;
  function grain(i,j,s=0){
    let n=Math.imul(i,0x9e3779b9)^Math.imul(j,0x3497a457)^Math.imul(s+11,0x81da69c1);
    n=Math.imul(n^(n>>>16),0x7feb352d);
    return ((n^(n>>>15))&65535)/65535-.5;
  }
  const n=grain(x,y), g=grain(x>>1,y>>1,1), d=grain(x>>4,y>>4,2);
  let r=1,gain=1,b=1,a=0;
  const seam=(u===0||v===15)?1:(u===15||v===0)?-1:0;
  switch(k){
    case 0: // Fine-grain quartz, concrete, fired clay
      r=gain=b=1+.045*n+.028*g+.012*d;
      break;
    case 1: { // Irregular clusters, leaf tips, and a few dark gaps in the canopy
      const tips=grain((x+(y>>1))>>1,(y+(x>>2))>>1,3);
      const l=.27*g+.42*n+.28*tips+.13*d;
      const occluded=l<-.215;
      r=1+1.2*l-(occluded?.20:0);
      gain=1+.94*l-(occluded?.28:0);
      b=1+.75*l-(occluded?.04:0);
      a=l>.21?1:0;
      break;
    }
    case 2: // Grass block top and a ragged grass/dirt transition for vertical faces
      r=1+.25*n+.13*g;gain=1+.17*n+.10*g;b=1+.21*n+.14*g;
      a=v<12+Math.round(3*grain(x,y>>4,7))?1:0;
      break;
    case 3: { // Staggered courses of brick, mineral flecks and mortar
      const j=y>>2,i=x+((j&1)<<2);
      const body=1+.19*grain(i>>3,j,2)+.14*n+.05*g+((y&3)===3?.044:0);
      const line=1+.09*n;
      if((y&3)===0||(i&7)===0){r=line*.97;gain=line*1.47;b=line*1.67;}
      else{r=body*1.015;gain=body*.786;b=body*.694;}
      break;
    }
    case 4: // Narrow glazing seals and sparse diagonal highlights
      r=gain=b=seam?(.77+.14*seam):1.06;
      a=((u+16-v)%16<2&&(v>9||v<4))?.54:0;
      break;
    case 5: { // Boards
      const row=y>>2,join=(x+6*row)&15;
      const t=grain(x>>2,y,3);
      gain=1+.13*n+.18*t+.12*grain((x+6*row)>>4,row);
      if(!(y&3)||!join)gain*=.76;
      else gain*=1.085;
      r=gain;b=gain+.08*t;
      break;
    }
    case 6:
      r=gain=b=1+.045*grain(x>>2,y,4)+.021*n+.018*g;
      break;
    case 7: // A rolled edge on smooth stone and polished building blocks
      r=gain=b=1+.074*g+.066*n+.08*d+(seam>0?.054:seam<0?-.235:.027);
      break;
    case 8:
      r=gain=b=1+seam*.135+.018*n+((v-u)&8?.022:-.022);
      break;
    case 9:
      r=gain=b=seam?.67:1;
      break;
    case 10: {
      const t=grain(x>>2,(y+(x>>2))>>1,11);
      gain=1+.44*t+.23*n+.2*g;
      r=gain+.05*g;b=gain-.05*g;
      break;
    }
    case 11: // Soft sandstone bands
      r=gain=1+.068*n+.052*g+.068*grain(x>>3,y,1);
      b=r+.055*n;
      break;
    case 12:
      r=gain=b=1+.133*n+.118*g+.08*grain((x+1)>>1,y,7);
      break;
    case 13:
      r=gain=b=1+.13*n+.26*grain(x,y>>3)+.17*grain(x>>1,y>>2,9);
      break;
    case 14: { // Large masonry
      const row=y>>3,i=x+((row&1)<<3);
      const t=!(y&7)||!(i&15)?-.32:(y&7)===7?.112:.06;
      r=gain=b=1+t+.146*n+.104*g+.091*grain(i>>4,row,11);
      break;
    }
  }
  return [r*128,gain*128,b*128,a*255];
}

// Small periodic field with a sun-facing silver edge and denser cloud bases.
// Only the field moves in perspective. No timer, remote HDRIs or per-frame bake.
function clouds(size) {
  const out=new Uint8Array(size*size*4);
  const layers=[];
  let seed=47;
  for(let grid=4;grid<=128;grid*=2){
    const data=new Float32Array(grid*grid);
    for(let i=0;i<data.length;i++){
      seed=Math.imul(seed,1664525)+1013904223>>>0;
      data[i]=seed/4294967296;
    }
    layers.push((x,y)=>{
      const u=x*grid/size,v=y*grid/size,i=Math.floor(u),j=Math.floor(v),mask=grid-1;
      const a=(u-i)**2*(3-2*(u-i)),b=(v-j)**2*(3-2*(v-j));
      const row=k=>data[(k&mask)*grid+(i&mask)]*(1-a)+data[(k&mask)*grid+((i+1)&mask)]*a;
      return row(j)*(1-b)+row(j+1)*b;
    });
  }
  const f=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let sum=0,weight=.43;
    for(const sample of layers){sum+=weight*sample(x,y);weight*=.6;}
    f[y*size+x]=sum;
  }
  const tap=(x,y)=>f[((y+size)%size)*size+((x+size)%size)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,base=tap(x,y);
    const sun=(tap(x-3,y+2)+tap(x-10,y+6))*.5;
    const shade=Math.max(0,Math.min(1,.85+(base-sun)*1.7-Math.max(0,sun-.48)*.81));
    out[i]=Math.min(255,Math.floor(base*255));
    out[i+1]=Math.round(shade*255);
    out[i+2]=Math.floor(tap(x+73,y+115)*239);
    out[i+3]=255;
  }
  return out;
}

function mipped(device,pixels,size,layers,dimension,levels=Math.log2(size)+1){
  const tex=device.createTexture({size:[size,size,layers],format:'rgba8unorm',mipLevelCount:levels,
    usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST});
  for(let mipLevel=0;mipLevel<levels;mipLevel++){
    device.queue.writeTexture({texture:tex,mipLevel},pixels,{bytesPerRow:size*4,rowsPerImage:size},[size,size,layers]);
    const next=size>>1;
    if(mipLevel+1===levels)break;
    const data=new Uint8Array(next*next*layers*4);
    for(let y=0;y<next*layers;y++)for(let x=0;x<next;x++){
      const s=(y*size+x)*8,k=(y*next+x)*4;
      for(let j=s;j<s+4;j++)data[k+j-s]=(pixels[j]+pixels[j+4]+pixels[j+size*4]+pixels[j+4+size*4]+2)>>2;
    }
    size=next;pixels=data;
  }
  return dimension?tex.createView({dimension}):tex;
}

// One shared sheet for all detailed tiles. Stop at 1x1 *per block*:
// further reductions would mix the colors of adjacent, unrelated faces.
export function blockSheet(device,data){
  if(data.byteLength!==512*512*4)throw Error('Invalid material sheet size');
  return mipped(device,new Uint8Array(data),512,1,null,5);
}

export function materials(device){
  const side=64,count=15,texels=new Uint8ClampedArray(count*side*side*4);
  for(let k=0;k<count;k++)for(let y=0;y<side;y++)for(let x=0;x<side;x++)
    texels.set(relief(x,y,k),4*((k*side+y)*side+x));
  return {
    detail:mipped(device,texels,side,count,'2d-array'),
    sky:mipped(device,clouds(256),256,1,'2d'),
    pixels:device.createSampler({addressModeU:'repeat',addressModeV:'repeat',
      minFilter:'linear',magFilter:'nearest',mipmapFilter:'linear'}),
    cloudFilter:device.createSampler({addressModeU:'repeat',addressModeV:'repeat',
      minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'}),
  };
}
