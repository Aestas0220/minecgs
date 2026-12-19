// Publish only selected in-game renders. Never enumerate the photo archive.
const sharp=require('sharp'), path=require('node:path')
const root=path.resolve(__dirname,'../../.workbuddy/flight')
const shots=['lanterns/0125','master/0260','master/0470','master/0548','western/0830','western/1198','atrium/1560','runway/2042','runway/2196','runway/2244','returning/2410','dusk/hill','dusk/clock','dusk/inside','evening/portico','evening/night']
;(async()=>{
  for(const [i,shot] of shots.entries()){
    const img=sharp(path.join(root,shot+'.png'))
    const name=path.resolve(__dirname,'../../flight/media/plate-'+String(i+1).padStart(2,'0'))
    await img.clone().resize(840,null,{withoutEnlargement:true}).webp({quality:80}).toFile(name+'-sm.webp')
    const out=await img.webp({quality:90,effort:5}).toFile(name+'.webp')
    console.log(shot,out.width,out.height,out.size)
  }
})()
