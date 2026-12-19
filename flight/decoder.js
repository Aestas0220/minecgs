/* Decode in groups of ten. The network cache is bounded, raw frames never span the
   whole film and reverse playback does not have to rewind the entire stream. */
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
async function setup(name){
  file='media/'+name+'.mp4'
  if(typeof VideoDecoder!=='function')throw Error('No WebCodecs')
  const res=await fetch('media/'+name+'.json')
  if(!res.ok)throw Error('Index '+res.status)
  parts=res.headers.get('X-MineCGS-Parts')==='1'
  const config=await res.json()
  const settings={codec:config.codec,description:Uint8Array.from(atob(config.avcC),s=>s.charCodeAt(0)),
    codedWidth:config.width,codedHeight:config.height,optimizeForLatency:true}
  if(!(await VideoDecoder.isConfigSupported(settings)).supported)throw Error('Unsupported format')
  meta=config
  segment=meta.gop*3
  decoder=new VideoDecoder({
    output(frame){
      const n=Math.round(frame.timestamp*meta.fps/1e6)
      if(failed||paused){frame.close();return}
      decoded.get(n)?.close()
      decoded.set(n,frame)
      trim(decoded,meta.gop+3,v=>v.close())
      if(n===wanted)display(n)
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
    const res=clip
      ? await fetch('media/'+clip[0],{signal:controller.signal})
      : parts
      ? await fetch(file.slice(0,-4)+'-'+base+'.part',{signal:controller.signal})
      : await fetch(file,{headers:{Range:'bytes='+start+'-'+end},cache:'no-store',signal:controller.signal})
    if(res.status!==(clip||parts?200:206)){
      await res.body?.cancel()
      if(res.status>=500)throw new TypeError('Film '+res.status)
      throw Error('Byte ranges unavailable')
    }
    const data=await res.arrayBuffer()
    // A static clip contains exactly these 30 compressed samples after its
    // fast-start MP4 header. The frame index still uses master-file offsets.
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
async function pump(){
  if(active||paused||failed||!decoder||shown===wanted)return
  active=true
  try{
    while(!failed&&!paused&&shown!==wanted){
      if(decoded.has(wanted)){display(wanted);break}
      const first=group(wanted)
      waiting=Math.floor(first/segment)*segment
      let range
      try{range=await bytesFor(first)}
      catch(error){
        if(error.name==='AbortError'&&group(wanted)!==first)continue
        throw error
      }finally{waiting=-1}
      const {data,start}=range
      if(group(wanted)!==first||paused)continue
      const limit=Math.min(first+meta.gop,meta.offsets.length-1)
      for(let n=first;n<limit;n++){
        decoder.decode(new EncodedVideoChunk({type:n===first?'key':'delta',
          timestamp:Math.round(n*1e6/meta.fps),duration:Math.round(1e6/meta.fps),
          data:new Uint8Array(data,meta.offsets[n]-start,meta.offsets[n+1]-meta.offsets[n])}))
      }
      await decoder.flush()
      if(!failed&&!paused&&group(wanted)===first&&!decoded.has(wanted))throw Error('Frame unavailable')

    }
  }catch(e){if(!failed&&!paused)fail(e)}
  finally{active=false}
}
onmessage=({data})=>{
  if(data.init){wanted=data.frame;touring=data.touring;setup(data.init).catch(fail);return}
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
    paused=true
    decoded.forEach(f=>f.close());decoded.clear()
    return
  }
  if(data.frame!==undefined){
    seen=wanted
    if(data.frame!==wanted)direction=data.frame>wanted?1:-1
    wanted=data.frame;paused=false
    if(meta&&wanted!==seen){
      const base=Math.floor(wanted/segment)*segment
      // Don't let a far-away, slow request hold a chapter jump hostage.
      if(waiting>=0&&Math.abs(waiting-base)>segment)ranges.get(waiting)?.controller.abort()
      if(touring){
        if(Math.floor(seen/segment)*segment!==base)prefetch()
      }else if(Math.abs(seen-wanted)<meta.gop&&!ranges.has(base+direction*segment))prefetch()
    }
    if(decoded.has(wanted))display(wanted)
    else pump()
  }
}
