// Instance word 4 shares the baked RGB565 light (low half) and the
// original block face / orientation (high half). Older layers omit either.
export function unpack(buffer,n) {
  const d=new DataView(buffer);
  const size=d.getUint16(2,true);
  const header=d.getUint16(0,true),styles=!!(header&0x4000);
  const tag=header&~0x4000, ao=tag===0x3342||tag===0x3442;
  const photo=tag===0x3441||tag===0x3442;
  const planes=size>256?11:10;
  if((tag!==0x3241&&tag!==0x3341&&!ao&&!photo) || size>n || 4+4*size+n*(planes+Number(ao)+2*Number(photo)+2*Number(styles))!==buffer.byteLength)
    throw Error('Bad Atlas geometry header');
  const palette=new Uint32Array(buffer,4,size);
  const a=new Uint8Array(buffer,4+size*4);
  const out=new Uint32Array(n*4), offset=n*(planes+Number(ao));
  const styleOffset=offset+(photo?n*2:0);
  let px=0,py=0,pz=0;
  for(let i=0,j=0;i<n;i++,j+=4){
    px=(px+a[i])&255;pz=(pz+a[n+i])&255;py=(py+a[2*n+i])&255;
    const f=a[5*n+i],g=a[6*n+i],h=a[7*n+i],l=a[8*n+i];
    const k=a[9*n+i]|(size>256 ? a[10*n+i]<<8 : 0);
    if(k>=size || (f&7)>5 || l>7)throw Error('Invalid rectangle');
    const mat=palette[k];
    const x=(px<<3)|((f>>4)&7)|((h&56)<<8);
    const z=(pz<<3)|(g&7)|(l<<11);
    const y=(py<<3)|((g>>3)&7)|((f&8)<<8);
    const u=(a[3*n+i]<<3)|(h&7)|((h&64)<<5);
    const v=(a[4*n+i]<<3)|(f>>7)|((g&192)>>5)|((h&128)<<4);
    out[j]=x|(z<<14)|((mat>>>24)<<28);
    out[j+1]=y|(u<<12)|((f&7)<<24)|((v>>>8)<<28);
    out[j+2]=(mat&0xffffff)|(v<<24)|(ao?a[planes*n+i]<<16:0);
    if(photo)out[j+3]=a[offset+i]|(a[offset+n+i]<<8);
    if(styles)out[j+3]|=(a[styleOffset+i]<<16)|(a[styleOffset+n+i]<<24);
  }
  return out.buffer;
}
