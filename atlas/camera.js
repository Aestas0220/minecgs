// Local coordinates keep single-precision vertex math stable. +X east, +Z south.
export const origin = [480, -64, -2656];
export const extent = [1888, 2016];
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = v => Math.atan2(Math.sin(v), Math.cos(v));
export const presets = {
  campus: [1230, -1628, -41, 1380, .52, .18],
  gate: [1272, -1230, -49, 222, .99, .20],
  entrance: [1273.5, -1189, -46.7, 59, 1.553, 0],
  primary: [1270, -1447, -39, 253, .82, -.32],
  west: [936, -1511, -23, 360, 0, -.576],
  ap: [821, -1578, -34, 185, .83, .79],
  middle: [1031, -1481, -34, 263, .73, -.48],
  senior: [1454, -1657, -36, 285, .91, -1.42],
  arts: [1252, -1555, -36, 215, .81, .12],
  hill: [1281, -1865, -6, 257, 1.02, .41],
  sports: [1503, -2141, -52, 485, .59, -.28],
  river: [1860, -2150, -48, 787, .96, .38],
  windows: [1356.5, -1467, -36, 15, .78, .43],
  admin: [1255.5, -1308, -36, 50, .28, .26],
  gym: [1257, -2169, -25, 248, .8, .14],
};

export const placeLabels={
  campus:['校园全景','Campus'],gate:['正门与行政楼','Main gate'],primary:['小学部','Primary'],
  entrance:['校门正面','Gate front'],windows:['小学部窗边','Primary windows'],admin:['行政楼屋顶','Administration roof'],
  west:['初中楼与 AP 楼','Middle school & AP'],ap:['AP 楼','AP building'],
  middle:['初中楼','Middle school'],senior:['高中楼','High school'],
  arts:['少年宫','Youth centre'],hill:['星月山','Xingyue Hill'],sports:['东操场 · 400 米','East field · 400 m'],
  river:['沿河街区','Riverside'],gym:['体育馆','Sports hall']
};

export function pose([x, z, y, distance, tilt, yaw], fov = 50) {
  return { x: x - origin[0], z: z - origin[2], y: y - origin[1], distance, tilt, yaw, fov };
}

export function frame(camera, width, height) {
  const {x, y, z, tilt, yaw, distance, fov} = camera;
  const a = Math.cos(yaw), b = Math.sin(yaw), c = Math.cos(tilt), s = Math.sin(tilt);
  const roll = camera.bank || 0, co = Math.cos(roll), si = Math.sin(roll);
  const right = [a*co-b*c*si,s*si,-b*co-a*c*si];
  const up = [-b*c*co-a*si,s*co,-a*c*co+b*si];
  const back = [b*s,c,a*s];
  const eye = [x + back[0]*distance, y + back[1]*distance, z + back[2]*distance];
  const offset = v => -(x*v[0]+y*v[1]+z*v[2]);
  const dx = offset(right), dy = offset(up);
  const dz = distance + x*back[0]+y*back[1]+z*back[2];
  const sy = 1/Math.tan(fov*Math.PI/360), sx = sy*height/width;
  const near = clamp(distance*.002, .25, 2);
  // Reversed infinite-Z projection (near maps to 1). With 32f depth this also
  // resolves thin railings on opposite ends of the campus in a single pass.
  const matrix = new Float32Array([
    sx*right[0], sy*up[0],0,-back[0],
    sx*right[1],sy*up[1],0,-c,
    sx*right[2],sy*up[2],0,-back[2],
    sx*dx,sy*dy,near,dz,
  ]);
  return {matrix,eye,right,up,back,dz,sx,sy,focal:sy*height*.5};
}

export function visibility(f,tile) {
  // Sphere tested against four frustum planes, conservative at screen edges.
  const dx=tile.cx-f.eye[0], dy=tile.h*.5-f.eye[1], dz=tile.cz-f.eye[2];
  const depth=-(f.back[0]*dx+f.back[1]*dy+f.back[2]*dz), r=tile.radius;
  if(depth+r<=0 || Math.abs(f.right[0]*dx+f.right[1]*dy+f.right[2]*dz)*f.sx>depth+r*Math.hypot(1,f.sx)
      || Math.abs(f.up[0]*dx+f.up[1]*dy+f.up[2]*dz)*f.sy>depth+r*Math.hypot(1,f.sy))return 0;
  return Math.max(1,depth);
}

export function ground(camera, width, height, x, y) {
  const {eye,right,up,back,focal}=frame(camera,width,height);
  const a=(x-width*.5)/focal, b=(height*.5-y)/focal;
  const t=(eye[1]-camera.y)/Math.max(.12, back[1]-b*up[1]);
  return [eye[0]+(right[0]*a+up[0]*b-back[0])*t,eye[2]+(right[2]*a+up[2]*b-back[2])*t];
}
