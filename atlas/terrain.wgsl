struct View {
  proj: mat4x4<f32>,
  eye: vec4f,
  // Sunlit mode, horizontal and vertical focal scales, mesh format.
  light: vec4f,
  atmosphere: vec4f, // dusk weight, wind, night weight, solar phase
};
@group(0) @binding(0) var<uniform> view: View;
@group(0) @binding(1) var surface: texture_2d<f32>;
@group(0) @binding(2) var smoothSampler: sampler;
@group(0) @binding(3) var sunlight: texture_2d<f32>;
@group(0) @binding(4) var details: texture_2d_array<f32>;
@group(0) @binding(5) var blockSampler: sampler;
@group(0) @binding(6) var weather: texture_2d<f32>;
@group(0) @binding(7) var cloudSampler: sampler;
@group(0) @binding(8) var daylight: texture_2d<f32>;
@group(0) @binding(9) var blockSheet: texture_2d<f32>;
@group(0) @binding(10) var labels: texture_2d<f32>;
@group(1) @binding(0) var<storage,read> patchOffsets: array<u32>;
@group(1) @binding(1) var patches: texture_2d<f32>;

struct SkyVertex {
  @builtin(position) position: vec4f,
  @location(0) direction: vec3f,
}

@vertex fn skyVS(@builtin(vertex_index) index:u32)-> SkyVertex {
  // Reconstruct the infinite view ray from the projection basis. No sky geometry
  // in world space and no parallax when the map target is moved.
  let clip=array<vec2f,3>(vec2f(-1.,-1.),vec2f(3.,-1.),vec2f(-1.,3.))[index];
  let basis=transpose(view.proj);
  let k=clip/(view.light.yz*view.light.yz);
  return SkyVertex(vec4f(clip,0.,1.),basis[3].xyz+k.x*basis[0].xyz+k.y*basis[1].xyz);
}

const SUN=vec3f(-.7000,.6300,.4375);
const HORIZON=vec3f(.755,.845,.929);

fn horizon()->vec3f{
  return mix(mix(vec3f(.759,.803,.827),vec3f(.925,.759,.584),view.atmosphere.x),
    vec3f(.145,.142,.184),view.atmosphere.z);
}
fn sky(dir:vec3f)->vec3f{
  let h=clamp(dir.y,0.,1.);
  let uv=dir.xz/(max(h,.018)*8.)+vec2f(.87,.131);
  if(view.light.x<.5){
    let rim=vec3f(.725,.834,1.);
    let bright=mix(rim,vec3f(.466,.649,1.),smoothstep(.0,.31,h));
    let white=textureSampleLevel(weather,cloudSampler,(floor(uv*100.)+.5)/100.,1.5).r;
    let clouds=smoothstep(.51,.519,white)*smoothstep(.045,.17,h);
    let blue=mix(bright,vec3f(.985,.993,1.),clouds*.9);
    let below=mix(vec3f(.029,.047,.096),rim,smoothstep(-.50,-.015,dir.y));
    return select(below,blue,dir.y>0.);
  }
  let dusk=view.atmosphere.x;
  let wind=view.atmosphere.y;
  let dark=view.atmosphere.z;
  let rim=horizon();
  let below=mix(vec3f(.018,.026,.047),rim,smoothstep(-.45,.0,dir.y));
  if(dir.y<=0.){return below;}
  // Keep the photographed daylight sun stationary. Advect two cloud layers
  // over a sphere, fading to the same haze as distant terrain at the horizon.
  let lon=atan2(dir.x,-dir.z)*.15915494309+.5;
  let lat=.5-asin(h)*.31830988618;
  let mask=1.-smoothstep(.73,.989,dot(dir,SUN));
  let drift=textureSampleLevel(weather,cloudSampler,dir.xz*.57+vec2f(wind,-wind*.4),1.).rb-.5;
  let offset=vec2f(.045*sin(wind*12.),0.)+drift*.013;
  let real=textureSampleLevel(daylight,cloudSampler,vec2f(lon,lat)+offset*mask*(1.-h*h),0.).rgb;
  let day=mix(rim,real,smoothstep(.0,.16,h));
  if(dusk<=0.){return day;}
  let setting=normalize(vec3f(-1.,.265-view.atmosphere.w*.26,.045));
  let sun=max(0.,dot(dir,setting));
  let cover=textureSampleLevel(weather,cloudSampler,uv*.62+vec2f(wind*.44,wind*.11)+drift*.05,1.).r;
  let veil=smoothstep(.38,.7,cover)*smoothstep(.018,.18,h);
  let dome=mix(rim,mix(vec3f(.219,.32,.478),vec3f(.022,.043,.087),dark),sqrt(h));
  let cloud=mix(vec3f(.83,.718,.643),vec3f(.115,.128,.16),dark);
  // Preserve the fine daylight cirrus, excluding the baked solar disc.
  let wisps=smoothstep(.58,.94,dot(real,vec3f(.36,.53,.11)))*mask*smoothstep(.08,.27,h);
  let haze=mix(dome,cloud,clamp(.55*veil+.78*wisps,0.,1.));
  let halo=vec3f(.44,.332,.174)*pow(sun,7.)+vec3f(.82,.76,.56)*pow(sun,240.);
  let disc=1.7*smoothstep(.99978,.99994,sun);
  let cell=floor(dir.xz/(1.+h)*640.);
  let sparkle=fract(52.982*fract(dot(cell,vec2f(.06711,.005838))));
  let stars=smoothstep(.9975,1.,sparkle)*dark*smoothstep(.08,.42,h)*(1.-veil)*.62;
  return mix(day,haze+stars+(disc+halo)*(1.-dark)*(1.-.66*veil)*smoothstep(.0,.08,h),dusk);
}

@fragment fn skyFS(in:SkyVertex) -> @location(0) vec4f {
  return vec4f(sky(normalize(in.direction)),1.);
}

struct Out {
  @builtin(position) position: vec4f,
  @location(0) local: vec3f,
  @location(1) @interpolate(flat) color: vec3f,
  @location(2) @interpolate(flat) kind: u32,
  @location(3) @interpolate(flat) face: u32,
  @location(4) light: f32,
  @location(5) @interpolate(flat) camera: u32,
  @location(6) lightUV: vec2f,
  @location(7) @interpolate(flat) style: u32,
  @location(8) @interpolate(flat) limits: vec4f,
}

@vertex fn vs(@builtin(vertex_index) vertex:u32, @builtin(instance_index) id:u32, @location(0) quad:vec4u) -> Out {
  let face = (quad.y >> 24u)&15u;
  let kind = quad.x>>28u;
  let start = vec3u(quad.x&16383u,quad.y&4095u,(quad.x>>14u)&16383u);
  let size = vec2u((quad.y>>12u)&4095u,(quad.z>>24u)|((quad.y>>28u)<<8u));
  let flip = face==0u || face==3u || face==4u;
  let corner = vertex ^ select(0u,1u,flip);
  let uv=vec2u(corner&1u,corner>>1u)*size;
  let offset = select(select(vec3u(0u,uv.y,uv.x),vec3u(uv,0u),face<4u),
                      vec3u(uv.x,0u,uv.y),face<2u);
  let pos=vec3f(start+offset)*.125;
  var out: Out;
  out.position=view.proj*vec4f(pos,1.);
  out.local=pos;
  out.kind=kind;
  out.camera=select(0u,quad.w&65535u,view.light.x>.5);
  out.lightUV=vec2f(-1.);
  // A four-byte placeholder gives non-detailed draws a valid empty table.
  if(arrayLength(&patchOffsets)>1u){
    let code=patchOffsets[id];
    if(code!=0u){
      let origin=vec2f(vec2u(code&2047u,(code>>11u)&2047u));
      let extent=max(vec2f(1.),floor(vec2f(size)*(.125*f32(code>>22u))+.5));
      let dim=vec2f(textureDimensions(patches));
      out.lightUV=(origin+vec2f(vec2u(corner&1u,corner>>1u))*extent)/dim;
      out.limits=vec4f((origin+.5)/dim,(origin+extent-.5)/dim);
    }
  }
  let rail=select(0u,32768u,kind==8u && (quad.z&65535u)==0x8c51u);
  out.style=rail|select(0u,quad.w>>16u,view.eye.w>.5);
  out.face=face;
  out.light=1.;
  if(view.light.w>2.5){
    out.color=vec3f(vec3u((quad.z>>11u)&31u,(quad.z>>5u)&63u,quad.z&31u))/vec3f(31.,63.,31.);
    out.light=1.-.098*f32((quad.z>>(16u+2u*corner))&3u);
  }else{
    out.color=vec3f(vec3u((quad.z>>16u)&255u,(quad.z>>8u)&255u,quad.z&255u))/255.;
  }
  return out;
}

fn noise(p:vec2f) -> f32 {
  var h=vec3f(fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973)));
  h+=dot(h,h.yzx+33.33);
  return fract((h.x+h.y)*h.z);
}

fn shadowAt(pos:vec3f)->f32{
  // Each component is a depth sample, so compare before interpolation (PCF).
  let shadowUV=(pos.xz+vec2f(0.,196.)+pos.y*vec2f(1.,-.625)/.9)*1.25;
  let s=textureGather(0,sunlight,smoothSampler,shadowUV/2816.)*255.;
  let delta=fract(shadowUV-.5);
  let weights=smoothstep(vec4f(pos.y+.68),vec4f(pos.y+2.42),s);
  return mix(mix(weights.w,weights.z,delta.x),mix(weights.x,weights.y,delta.x),delta.y);
}

fn distanceFog(col:vec3f,depth:f32)->vec3f{
  let span=max(0.,depth-max(50.,view.eye.y*.94));
  if(view.light.x<.5){
    return col;
  }
  let dusk=view.atmosphere.x;
  let dark=view.atmosphere.z;
  let grey=dot(col,vec3f(.2126,.7152,.0722));
  let base=mix(col,vec3f(grey),.075);
  let day=base*vec3f(.986,.983,.974)+vec3f(.005,.007,.012);
  let evening=base*vec3f(.865,.726,.605)+vec3f(.044,.04,.063);
  let night=base*vec3f(.193,.211,.285)+vec3f(.012,.017,.036);
  let lit=mix(mix(day,evening,dusk),night,dark);
  // Saturating optical depth keeps the high-altitude end shot legible.
  let optical=span*(.00046+.00031*dusk);
  return mix(lit,horizon(),optical/(1.+optical));
}

// Use world-space UVs, not one pair of UVs stretched over a merged wall.
// Correct winding on opposing walls and keep the pitch on partial blocks.
fn blockUV(uv:vec2f,face:u32,style:u32)->vec2f {
  var coord=vec2f(select(uv.x,-uv.x,face==3u||face==4u),select(-uv.y,uv.y,face==0u));
  if((style&16384u)!=0u){coord.y=-coord.y;}
  if((style&4096u)!=0u){coord=vec2f(-coord.y,coord.x);}
  if((style&8192u)!=0u){coord=-coord;}
  return fract(coord);
}

fn blockSample(cell:vec2i,coord:vec2f,scale:f32)->vec4f{
  // Explicit integer loads are essential. Even a high-res photo or a linear
  // magnification filter blurs the individual 16x16 Minecraft texels.
  if(scale<=.0625){
    return textureLoad(blockSheet,cell*16+vec2i(floor(coord*16.)),0);
  }
  let mip=clamp(log2(scale*16.),0.,4.);
  let edge=exp2(ceil(mip))*.03125;
  let st=(vec2f(cell)+clamp(coord,vec2f(edge),vec2f(1.-edge)))/32.;
  return textureSampleLevel(blockSheet,blockSampler,st,mip);
}

struct DisplayOut {
  @builtin(position) position:vec4f,
  @location(0) uv:vec2f,
  @location(1) @interpolate(flat) material:vec3f,
}
@vertex fn displayVS(@builtin(vertex_index) i:u32,@location(0) base:vec4f,
  @location(1) start:vec4f,@location(2) u:vec4f,@location(3) v:vec4f,@location(4) rect:vec4f)->DisplayOut{
  let corner=vec2f(f32(i&1u),f32(i>>1u));
  var offset=start.xyz+u.xyz*corner.x+v.xyz*corner.y;
  if(base.w>.5){
    let look=normalize(transpose(view.proj)[3].xyz);
    let right=normalize(vec3f(look.z,0.,-look.x)+vec3f(.00001,0.,0.));
    let up=cross(look,right);
    if(base.w>2.5){offset=mat3x3f(right,up,look)*offset;}
    else if(base.w<1.5){offset=mat3x3f(right,vec3f(0.,1.,0.),cross(right,vec3f(0.,1.,0.)))*offset;}
    else{offset=vec3f(offset.x,offset.y*up.y+offset.z*look.y,offset.z*up.y-offset.y*look.y);}
  }
  return DisplayOut(view.proj*vec4f(base.xyz+offset,1.),rect.xy+corner*rect.zw,vec3f(start.w,u.w,v.w));
}
@fragment fn displayFS(in:DisplayOut)->@location(0) vec4f{
  let span=max(length(dpdx(in.uv)),length(dpdy(in.uv)));
  let rgb=u32(in.material.y);
  var col=vec4f(vec3f(vec3u(rgb>>16u,(rgb>>8u)&255u,rgb&255u))/255.,1.);
  if(in.material.x<0.){
    col=textureSampleLevel(labels,blockSampler,in.uv,0.);
  }else if(view.eye.w>.5){
    let style=u32(in.material.x);
    let id=style&511u;
    if(id!=0u){
      let cell=vec2i(i32(id%32u),i32(id/32u));
      col=blockSample(cell,clamp(in.uv,vec2f(0.),vec2f(.99999)),max(span,.0001));
    }
  }
  if(col.a<.035){discard;}
  let shaded=distanceFog(col.rgb,1./in.position.w);
  return vec4f(mix(shaded,col.rgb,clamp(in.material.z/15.,0.,1.)),col.a);
}

fn lightAt(p:vec2f,box:vec4f)->vec3f {
  return textureSampleLevel(patches,smoothSampler,clamp(p,box.xy,box.zw),0.).rgb;
}

fn lightPatch(p:vec2f,box:vec4f)->vec3f {
  // Keep the large-scale SEUS shadows, not a second copy of downsampled
  // mortar or wood grain. Every tap is restricted to the current rectangle.
  let d=vec2f(.86)/vec2f(textureDimensions(patches));
  let e=vec2f(d.x,-d.y);
  return (lightAt(p+d,box)+lightAt(p-d,box)+lightAt(p+e,box)+lightAt(p-e,box))*.25;
}

@fragment fn fs(in:Out) -> @location(0) vec4f {
  let pos=in.local;
  let kind=in.kind;
  let face=in.face;
  let top=face==0u;
  let uv=select(select(pos.zy,pos.xy,face<4u),pos.xz,face<2u);
  let scale=max(length(dpdx(uv)),length(dpdy(uv)));
  let depth=1./max(in.position.w,.00001);
  let sunlit=view.light.x>.5;
  let source=in.style&1023u;
  // The second half of the same sheet is pre-tinted using the campus biome.
  // Keep older editions and photographed materials on their original slots.
  let plant=!sunlit&&view.eye.w>1.5&&source!=0u&&(kind==1u||kind==2u);
  let slot=select(source,source+512u,plant);
  if((in.style&32768u)!=0u&&slot==0u&&face>=2u&&scale<.15){
    let cell=abs(fract(uv)-.5);
    let bars=abs(fract(uv.x*2.+.5)-.5);
    if(bars>.15 && cell.y<.408 && cell.y>.05 && cell.x<.43){discard;}
  }
  if(kind==15u){
    let tex=textureSampleLevel(surface,smoothSampler,pos.xz/2048.,clamp(log2(scale)-.40,0.,9.));
    if(tex.a<.5){discard;}
    let color=tex.rgb/max(tex.a,.5);
    return vec4f(distanceFog(color,depth),1.);
  }
  var col=in.color;
  if(sunlit&&top&&kind==6u&&pos.x>1130.&&abs(pos.y-5.)<.01){
    let dir=normalize(pos-view.eye.xyz);
    let warp=textureSampleLevel(weather,cloudSampler,pos.xz*.011,clamp(log2(scale*4.),0.,5.)).rb-.5;
    let ray=normalize(vec3f(dir.x,-dir.y,dir.z)+vec3f(warp.x,0.,warp.y)*.18);
    let blend=.06+.69*pow(max(0.,1.+dir.y),3.);
    let water=vec3f(.357,.398,.397)+warp.x*.073;
    let glint=pow(max(0.,dot(ray,SUN)),208.);
    return vec4f(distanceFog(mix(water,sky(ray),blend)+glint*vec3f(.83,.79,.67)*(1.-view.atmosphere.x),depth),1.);
  }
  var native=0.;
  var albedo=vec3f(1.);
  var relative=vec3f(1.);
  var mean=vec3f(1.);
  if(slot!=0u&&(!sunlit||scale<.44)){
    let cell=vec2i(vec2u(slot&31u,slot>>5u));
    let avg=textureLoad(blockSheet,cell,4);
    if(avg.a>0.){
      var sample=avg;
      if(scale<.44){sample=blockSample(cell,blockUV(uv,face,in.style),scale);}
      if((in.style&1024u)!=0u&&sample.a<.5&&scale<.14){discard;}
      native=select(1.,1.-smoothstep(.13,.44,scale),sunlit);
      mean=max(avg.rgb,vec3f(.025));
      relative=sample.rgb/mean;
      if(kind==1u){relative*=.63+.37*sample.a;}
      let dyed=(in.style&2048u)!=0u&&!plant;
      albedo=select(sample.rgb,col*relative,dyed);
      if(!sunlit){
        // Transition to the final mip, preserving biome tint on distant leaves.
        albedo=mix(albedo,select(avg.rgb,col,dyed),smoothstep(.13,.44,scale));
      }
    }
  }
  let amount=1.-smoothstep(.21,.78,scale);
  var tex=vec4f(1.,1.,1.,0.);
  if(sunlit&&scale<.78&&native<1.){
    let detail=textureSampleLevel(details,blockSampler,uv*.25,i32(kind),clamp(log2(scale*16.)-.35,0.,6.));
    tex=vec4f(mix(vec3f(1.),detail.rgb*(255./128.),amount),detail.a*amount);
  }
  // Keep the camera's cast shadows, exposure, bounce and emissive light.
  // Divide out the DC color of the face before restoring its native pixels.
  if(in.camera!=0u) {
    var rgb=vec3f(vec3u((in.camera>>11u)&31u,(in.camera>>5u)&63u,in.camera&31u))/vec3f(31.,63.,31.);
    if(in.camera==65535u){
      let cell=clamp(vec2i(floor(pos.xz)),vec2i(0),vec2i(2047));
      rgb=textureLoad(surface,cell,0).rgb;
    }
    var result=rgb*mix(vec3f(1.),tex.rgb,.56);
    var light=rgb;
    if(in.lightUV.x>0.){
      if(native<1.&&scale<.46){
        let exposure=textureSampleLevel(patches,smoothSampler,in.lightUV,0.).rgb;
        result=mix(result,exposure,1.-smoothstep(.11,.46,scale));
      }
      // Large horizontal rectangles may straddle a tree shadow or an eave.
      // The measured patch already contains its illumination at each point.
      if(native>0.){light=mix(rgb,lightPatch(in.lightUV,in.limits),select(.84,1.,top));}
    }
    if(native>0.){
      let weighted=vec3f(.2126,.7152,.0722);
      let lum=dot(light,weighted)/max(.045,dot(mean,weighted));
      let bias=select(.32,0.,(in.style&2048u)!=0u);
      let base=mix(light,mean*lum,bias);
      result=mix(result,base*relative,native);
    }
    if(kind==9u){return vec4f(mix(result,vec3f(1.,.743,.403),view.atmosphere.z*.55),1.);}
    return vec4f(distanceFog(result,depth),1.);
  }
  col*=tex.rgb;
  if(sunlit&&kind==1u&&native<1.){
    col*=.895+.21*noise(floor(uv)+floor(pos.y)*.013);
  }else if(kind==2u&&!top&&native<1.){
    let dirt=mix(select(0.,1.,fract(pos.y)<.75),tex.a,amount);
    col=mix(col,vec3f(.522,.377,.263)*tex.rgb,dirt);
  }
  col=mix(col,albedo,native);
  if(kind==9u){return vec4f(mix(col,vec3f(1.,.743,.403),view.atmosphere.z*.55),1.);}
  let f=min(face,5u);
  // Vanilla daylight uses axis shading and per-corner AO only.
  if(!sunlit){
    // BlueMap shades vertical normals against the normalized (1, .5)
    // direction, gradually losing the effect at overview distances.
    let dim=select(select(.357771,.178885,f<4u),select(.6,0.,top),f<2u);
    let daylightFace=1.-dim*(1.-smoothstep(50.,1000.,depth));
    return vec4f(col*daylightFace*in.light,1.);
  }
  let shade=shadowAt(pos);
  var color:vec3f;
  {
    // Warm sunlight and cool diffuse sky are separate. A face turned away
    // from the sun receives no second darkening from the shadow map.
    let diffuse=array<f32,6>(.51,.32,.42,.445,.42,.44);
    let solar=array<f32,6>(.40,0.,.32,0.,0.,.34);
    let skylight=vec3f(.905,.977,1.123)*diffuse[f]*in.light;
    let direct=vec3f(1.14,1.03,.851)*solar[f]*(1.-shade);
    let muted=mix(col,vec3f(dot(col,vec3f(.2126,.7152,.0722))),.19);
    color=muted*(skylight+direct*(.8+.2*in.light));
    if(kind==4u || (kind==6u&&top)){
      let incident=normalize(pos-view.eye.xyz);
      let n=select(select(vec3f(1.,0.,0.),vec3f(0.,0.,1.),face<4u),vec3f(0.,1.,0.),face<2u);
      let reflected=reflect(incident,n);
      let slope=1.-abs(dot(incident,n));
      let fresnel=slope*slope*slope*slope;
      if(kind==6u){
        let ripple=textureSampleLevel(weather,cloudSampler,pos.xz*.011,clamp(log2(scale*3.),0.,5.)).rb-.5;
        let ray=normalize(reflected+vec3f(ripple.x,0.,ripple.y)*.19);
        let spec=pow(max(0.,dot(ray,SUN)),148.);
        color=mix(color*vec3f(.66,.85,.93),sky(ray),.082+.73*fresnel)+vec3f(1.,.94,.77)*spec*.55*(1.-shade)*(1.-view.atmosphere.x);
      }else{
        let panes=vec3f(.155,.222,.306)+vec3f(.078,.11,.145)*clamp(reflected.y*4.,0.,1.);
        color=mix(color,panes,.21+.40*fresnel)+tex.a*.095;
      }
    }
  }
  return vec4f(distanceFog(color,depth),1.);
}
