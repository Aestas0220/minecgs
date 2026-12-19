/* Each clip starts with a keyframe. Keep compressed data in a small LRU and
   decode only the neighbourhood of the current scroll position. */
'use strict'
const ranges=new Map(),decoded=new Map()
let decoder,meta,file,segment,wanted=0,shown=-1,active=false,failed=false,paused=false
let direction=1,seen=0,parts=false,waiting=-1,touring=false
const group=frame=>Math.floor(frame/meta.gop)*meta.gop
const trim=(entries,max,release)=>{
  while(entries.size>max){
    const first=entries.keys().next().value
    release?.(entries.get(first))
    entries.delete(first)
  }
}
function clear(){
  decoded.forEach(f=>f.close());decoded.clear()
  for(const {controller} of ranges.values())controller.abort()
  ranges.clear()
  if(decoder&&decoder.state!=='closed')decoder.close()
}
function fail(error){
  if(failed)return
  failed=true;clear();postMessage({error:String(error)})
}
let blobs,streaming=false
async function setup(name,loaded){
  file='media/'+name+'.mp4'
  if(typeof VideoDecoder!=='function')throw Error('No WebCodecs')
  let config=loaded?.meta
  blobs=loaded?.blobs
  streaming=!!loaded?.stream
  if(!config){
    const res=await fetch('media/'+name+'.json?v=5')
    if(!res.ok)throw Error('Index '+res.status)
    parts=res.headers.get('X-MineCGS-Parts')==='1'
    config=await res.json()
  }
  settings={codec:config.codec,codedWidth:config.width,codedHeight:config.height,optimizeForLatency:true}
  // AV1 carries its sequence header in every keyframe. Only AVC uses avcC.
  if(config.avcC)settings.description=Uint8Array.from(atob(config.avcC),s=>s.charCodeAt(0))
  if(!(await VideoDecoder.isConfigSupported(settings)).supported)throw Error('Unsupported format')
  meta=config
  segment=meta.span||meta.gop*3
  decoder=new VideoDecoder({
    output(frame){
      const n=Math.round(frame.timestamp*meta.fps/1e6)
      if(failed||paused){frame.close();return}
      // A fling can cross a whole GOP before a phone returns its first frame.
      // Publish the in-flight keyframe even if a newer request has arrived.
      if(n===preview){
        shown=n
        postMessage({frame:n,view:frame},[frame])
        return
      }
      if(n<wanted-16||n>wanted+12){frame.close();return}
      decoded.get(n)?.close()
      decoded.set(n,frame)
      trim(decoded,Math.min(20,meta.gop+3),v=>v.close())
      if(n===wanted)display(n)
      else if(!touring&&n<wanted&&n>shown&&direction>0&&wanted-n<=12&&n-shown>=3)display(n)
    },error:fail
  })
  decoder.configure(settings)
  postMessage({ready:true})
  pump()
  if(touring)prefetch()
}
function bytesFor(frame){
  const base=Math.floor(frame/segment)*segment
  const found=ranges.get(base)
  if(found){
    ranges.delete(base);ranges.set(base,found)
    return found.request
  }
  const start=meta.offsets[base],end=meta.offsets[Math.min(base+segment,meta.offsets.length-1)]-1
  const controller=new AbortController()
  async function read(){
    // Range entries are managed here. Mixing an interrupted portrait response
    // with a fresh landscape request in the HTTP cache can abort a rotation.
    const clip=meta.clips?.[base/segment]
    if(blobs?.[base/segment])return {data:await blobs[base/segment].arrayBuffer(),start:start-clip[1]}
    const res=clip
      ? await fetch('media/'+clip[0],{signal:controller.signal,cache:'force-cache'})
      : parts
      ? await fetch(file.slice(0,-4)+'-'+base+'.part',{signal:controller.signal})
      : await fetch(file,{headers:{Range:'bytes='+start+'-'+end},cache:'no-store',signal:controller.signal})
    if(res.status!==(clip||parts?200:206)){
      await res.body?.cancel()
      if(res.status>=500)throw new TypeError('Film '+res.status)
      throw Error('Byte ranges unavailable')
    }
    const data=await res.arrayBuffer()
    // The index refers to master-file offsets, excluding each clip's header.
    const head=clip?.[1]??0
    if(data.byteLength!==head+end-start+1)throw new TypeError('Incomplete range')
    return {data,start:start-head}
  }
  const request=read().catch(e=>{
    if(e instanceof TypeError&&!controller.signal.aborted&&!failed)return read()
    throw e
  }).catch(e=>{
    if(ranges.get(base)?.controller===controller)ranges.delete(base)
    throw e
  })
  ranges.set(base,{request,controller})
  trim(ranges,6,item=>item.controller.abort())
  return request
}
// Only the automatic tour has a predictable direction. Keep a short runway
// of compressed samples within the same six-entry cache, even at cold start.
function prefetch(){
  const base=Math.floor(wanted/segment)*segment
  const step=touring?segment:direction*segment
  const ahead=touring&&!navigator.connection?.saveData?4:1
  for(let i=0;i<=ahead;i++){
    const next=base+i*step
    if(next<0||next>=meta.offsets.length-1)break
    bytesFor(next).catch(()=>{})
  }
}
function display(frame) {
  if(shown===frame||!decoded.has(frame)||paused)return
  const view=decoded.get(frame).clone()
  shown=frame
  postMessage({frame,view},[view])
}
let cursor=-1,origin=-1,drain,settings,preview=-1,fast=false,settle
function decode(n,first,{data,start}){
  decoder.decode(new EncodedVideoChunk({type:n===first?'key':'delta',
    timestamp:Math.round(n*1e6/meta.fps),duration:Math.round(1e6/meta.fps),
    data:new Uint8Array(data,meta.offsets[n]-start,meta.offsets[n+1]-meta.offsets[n])}))
}
async function pump(){
  if(active||paused||failed||!decoder||shown===wanted)return
  clearTimeout(drain)
  active=true
  try{
    while(!failed&&!paused&&shown!==wanted){
      if(decoded.has(wanted)){display(wanted);break}
      if(fast&&blobs&&!streaming&&!touring){
        const key=Math.min(group(meta.offsets.length-2),group(wanted+meta.gop/2))
        if(key===shown||Math.abs(key-wanted)>=Math.abs(shown-wanted))break
        const range=await bytesFor(key)
        if(paused||!fast)continue
        // Complete one short decode at a time, coalescing newer scroll events.
        if(origin!==-1){decoder.reset();decoder.configure(settings);origin=-1}
        preview=key
        decode(key,key,range)
        await decoder.flush()
        preview=-1
        continue
      }
      const first=group(wanted)
      waiting=Math.floor(first/segment)*segment
      let range
      try{range=await bytesFor(first)}
      catch(error){
        if(error.name==='AbortError'&&group(wanted)!==first)continue
        throw error
      }finally{waiting=-1}
      if(group(wanted)!==first||paused)continue
      const limit=Math.min(first+meta.gop,meta.offsets.length-1)
      if(origin!==first||wanted<cursor-12){
        origin=first;cursor=first
        decoder.reset()
        decoder.configure(settings)
      }
      const until=Math.min(limit,Math.max(wanted+(direction>0?10:3),cursor+1))
      while(cursor<until)decode(cursor++,first,range)
      if(cursor===limit){
        await decoder.flush()
        origin=-1
      }else{
        // A decoder may buffer an extra frame. Advance it if the user stops.
        drain=setTimeout(pump,60)
        break
      }

    }
  }catch(e){if(!failed&&!paused)fail(e)}
  finally{active=false}
}
onmessage=({data})=>{
  if(data.init){wanted=data.frame;touring=data.touring;setup(data.init,data.loaded).catch(fail);return}
  if(data.touring!==undefined){
    touring=data.touring
    if(touring&&meta&&!failed&&!paused)prefetch()
    return
  }
  if(data.discard!==undefined){
    if(shown===data.discard){
      shown=-1
      if(!paused)pump()
    }
    return
  }
  if(data.pause){
    paused=true;origin=-1;fast=false;clearTimeout(drain);clearTimeout(settle)
    decoded.forEach(f=>f.close());decoded.clear()
    return
  }
  if(data.frame!==undefined){
    seen=wanted
    if(data.frame!==wanted)direction=data.frame>wanted?1:-1
    wanted=data.frame;paused=false
    if(blobs&&!streaming&&!touring&&wanted!==seen){
      clearTimeout(settle)
      const step=Math.abs(wanted-seen)
      fast=step>=4||(step>=2&&(fast||Math.abs(wanted-shown)>meta.gop/2))
      if(fast)settle=setTimeout(()=>{fast=false;pump()},70)
    }
    if(meta&&wanted!==seen){
      const base=Math.floor(wanted/segment)*segment
      // Don't let a far-away, slow request hold a chapter jump hostage.
      if(waiting>=0&&Math.abs(waiting-base)>segment)ranges.get(waiting)?.controller.abort()
      if(touring){
        if(Math.floor(seen/segment)*segment!==base)prefetch()
      }else if(Math.abs(seen-wanted)<10&&!ranges.has(base+direction*segment))prefetch()
    }
    if(decoded.has(wanted))display(wanted)
    else pump()
  }
}
