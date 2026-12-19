import {unpack} from './unpack.js';
// Transfer decoded rectangles to the renderer. The large per-tile streams never block pointer events.
async function inflate(bytes,count,light=false) {
  const body = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(body).arrayBuffer();
  if(light){
    if(data.byteLength!==count)throw Error('Wrong shadow size');
    return data;
  }
  return unpack(data,count);
}
// Sort full and medium meshes by outward normal, then near-to-far plane.
// Preserve order within a plane for overlapping faces. Original indices
// keep the independent light pages registered to the reordered rectangles.
function groupFaces(buffer,count){
  const words=new Uint32Array(buffer),sorted=new Uint32Array(words.length);
  const order=new Uint32Array(count), keys=new Uint32Array(count);
  const limits=[4096,4096,16384,16384,16384,16384];
  const starts=[0,4096,8192,24576,40960,57344];
  const cursor=new Uint32Array(73728);
  for(let i=0;i<count;i++){
    const a=words[i*4],b=words[i*4+1],face=(b>>>24)&15;
    const plane=face<2?b&4095:face<4?(a>>>14)&16383:a&16383;
    const key=starts[face]+(face&1?plane:limits[face]-1-plane);
    keys[i]=key;cursor[key]++;
  }
  const ranges=[];
  let offset=0;
  for(let f=0;f<6;f++){
    const planes=[],first=offset;
    for(let j=0;j<limits[f];j++){
      const key=starts[f]+j,n=cursor[key];
      if(!n)continue;
      cursor[key]=offset;
      offset+=n;
      planes.push(f&1?j:j+1-limits[f],offset);
    }
    ranges.push({first,end:offset,planes:new Int32Array(planes)});
  }
  for(let i=0;i<count;i++){
    const j=cursor[keys[i]]++;
    order[j]=i;
    for(let c=0;c<4;c++)sorted[4*j+c]=words[4*i+c];
  }
  return {mesh:sorted.buffer,order,ranges};
}

self.onmessage = async ({data:{id,url,count,parts,order}}) => {
  try {
    const response = await fetch(url,{cache:'force-cache',signal:AbortSignal.timeout(60000)});
    if (!response.ok) throw Error('Tile HTTP ' + response.status);
    const data = new Uint8Array(await response.arrayBuffer());
    const digest = await crypto.subtle.digest('SHA-256', data);
    const key = Array.from(new Uint8Array(digest).slice(0,12),n=>n.toString(16).padStart(2,'0')).join('');
    if(!url.split('/').pop().startsWith(key+'.')) throw Error('Tile checksum failed');
    let buffer;
    if (url.endsWith('.uv')) {
      const header=new DataView(data.buffer);
      const length=header.getUint32(4,true),w=header.getUint32(8,true),h=header.getUint32(12,true);
      if(header.getUint32(0,true)!==count||!length||length+32>data.length||w!==2048||h<1||h>2048)
        throw Error('Invalid detail page');
      // Cached survey pages use WebP. The Java plug-in encodes new
      // lighting pages in JPEG to keep native codecs out of the server.
      const payload=data.subarray(16+length);
      const type=payload[0]===0xff&&payload[1]===0xd8?'image/jpeg':'image/webp';
      const [coords,image]=await Promise.all([
        inflate(data.subarray(16,16+length),4*count,true),
        createImageBitmap(new Blob([payload],{type}),{colorSpaceConversion:'none'})
      ]);
      if(image.width!==w||image.height!==h){image.close();throw Error('Bad page extent');}
      const planes=new Uint8Array(coords),offsets=new Uint32Array(count);
      for(let i=0;i<count;i++){
        const packed=planes[i]|planes[i+count]<<8|planes[i+count*2]<<16|planes[i+count*3]<<24;
        if(packed&&((packed&2047)>=w||((packed>>>11)&2047)>=h||(packed>>>22)>24))throw Error('UV overflow');
        offsets[i]=packed;
      }
      const remapped=order?order.map(i=>offsets[i]).buffer:offsets.buffer;
      self.postMessage({id,buffer:{coords:remapped,image}},[remapped,image]);
      return;
    } else if (parts) {
      const output = new Uint8Array(count*16);
      let pos=0, dest=0;
      for(let i=0; i<parts.length; i+=12) {
        const batch = parts.slice(i,i+12).map(([len,n]) => {
          const chunk = data.subarray(pos,pos+len);
          pos+=len;
          return inflate(chunk,n);
        });
        for(const b of await Promise.all(batch)){output.set(new Uint8Array(b),dest);dest+=b.byteLength;}
      }
      if(pos!==data.length || dest!==output.length) throw Error('Wrong base length');
      buffer=output.buffer;
    } else buffer=await inflate(data,count,url.endsWith('.sun')||url.endsWith('.mat'));
    if(url.endsWith('.mq')&&count>=8192){
      const grouped=groupFaces(buffer,count);
      self.postMessage({id,buffer:grouped},[grouped.mesh,grouped.order.buffer]);
    }else self.postMessage({id,buffer},[buffer]);
  } catch(e) {self.postMessage({id,error:String(e)});}
};
