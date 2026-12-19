// Timestamp pairs bracket the render pass. Resolve to a small ring of staging buffers;
// never stall the render loop waiting for measurements.
export class GPUClock {
  constructor(device) {
    this.device=device;
    this.supported=device.features.has('timestamp-query');
    if(!this.supported)return;
    this.slots=Array.from({length:12},()=>({
      busy:false,
      queries:device.createQuerySet({type:'timestamp',count:2}),
      resolve:device.createBuffer({size:256,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC}),
      read:device.createBuffer({size:16,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST}),
    }));
  }
  start(pass) {
    const slot=this.slots?.find(s=>!s.busy);
    if(!slot)return;
    slot.busy=true;
    pass.timestampWrites={querySet:slot.queries,beginningOfPassWriteIndex:0,endOfPassWriteIndex:1};
    return slot;
  }
  resolve(encoder,slot) {
    if(!slot)return;
    encoder.resolveQuerySet(slot.queries,0,2,slot.resolve,0);
    encoder.copyBufferToBuffer(slot.resolve,0,slot.read,0,16);
  }
  async read(slot,consumer) {
    if(!slot)return;
    try {
      await slot.read.mapAsync(GPUMapMode.READ);
      const t=new BigUint64Array(slot.read.getMappedRange());
      const ms=Number(t[1]-t[0])/1e6;
      slot.read.unmap();
      if(ms>=0 && ms<60000)consumer(ms);
    } finally { slot.busy=false; }
  }
}
