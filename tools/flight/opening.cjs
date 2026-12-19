// Build a small temporary colour map for the first camera, from the verified Atlas export.
// Keep the gate at source resolution. The normal texture replaces this after entry.
const fs=require('node:fs'),path=require('node:path'),sharp=require('sharp')
const edition=path.resolve(__dirname,'../../atlas/edition')
const index=JSON.parse(fs.readFileSync(path.join(edition,'atlas.json')))
const {texture,base,tiles}=index
if(!/^[a-f0-9]{24}\.png$/.test(texture)||!/^[a-f0-9]{24}\.pack$/.test(base))throw Error('Bad Atlas surface')
const source=path.join(edition,texture)
;(async()=>{
  const gate=await sharp(source).extract({left:640,top:1280,width:256,height:256}).png().toBuffer()
  const distant=await sharp(source).resize(384).png().toBuffer()
  const preview=await sharp(distant).resize(2048).composite([{input:gate,left:640,top:1280}])
    .webp({quality:83,effort:5}).toBuffer()
  const crypto=require('node:crypto')
  function save(data,ext){
    const name=crypto.createHash('sha256').update(data).digest('hex').slice(0,24)+ext
    fs.writeFileSync(path.join(edition,name),data)
    return name
  }
  const bytes=fs.readFileSync(path.join(edition,base)),ids=[],chunks=[]
  let offset=0
  tiles.forEach(([x,z,,,,length],id)=>{
    if(z>=1024&&z<1536&&x>=384&&x<1152){
      ids.push(id)
      chunks.push(bytes.subarray(offset,offset+length))
    }
    offset+=length
  })
  if(offset!==bytes.length)throw Error('Invalid base pack')
  index.opening={texture:save(preview,'.webp'),base:save(Buffer.concat(chunks),'.pack'),ids}
  fs.writeFileSync(path.join(edition,'atlas.json'),JSON.stringify(index))
  console.log(index.opening)
})()
