export const defaults = {
  equalBoxes:true, massCircle: false, massStack: true, massWidth: 20, massHeight: 12,
  massAngle: 0, massScale: 100, massPosition: 50, massFloor: true
};

export const fields = [
  {key:"equalBoxes",label:"같은 크기의 상자"},
  {key:"massCircle", label:"원형 물체"},
  {key:"massStack", label:"두 물체 쌓기"},
  {key:"massWidth", label:"너비 / 지름", min:8, max:24, step:1},
  {key:"massHeight", label:"사각형 높이", min:6, max:16, step:1},
  {key:"massAngle", label:"회전각 (°)", min:-180, max:180, step:1},
  {key:"massScale", label:"배율 (%)", min:50, max:140, step:1},
  {key:"massPosition", label:"좌우 위치 (%)", min:0, max:100, step:1},
  {key:"massFloor", label:"바닥 표시"}
];

const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
const rad = Math.PI/180;

// Coordinates precede the editor's outer transform. Both boxes share a local axis.
export function geometry(o) {
  const a = {...defaults,...o};
  for (const {key,min,max} of fields) {
    if (min != null) a[key] = clamp(a[key],min,max);
  }
  const k = Math.min(o.w/96,o.h/64);
  const mid = o.x+o.w/2, floorY = o.y+o.h/2+26*k;
  const t = a.massAngle*rad, c = Math.cos(t), s = Math.sin(t);
  const unit = k*a.massScale/100;
  const r = a.massWidth*unit/2, h = a.massHeight*unit/2;
  const bodies = [];
  function body(u,v,rx,ry) {
    if (a.massCircle) {
      bodies.push({center:{x:0,y:-v},radius:rx, bottom:{x:0,y:rx-v}, top:{x:0,y:-rx-v}});
      return;
    }
    const at = (x,y) => ({x:x*c-y*s,y:-x*s-y*c});
    // On an axis-aligned face the support point is its midpoint.
    const sign = n => Math.abs(n)<1e-10 ? 0 : Math.sign(n);
    const dx = sign(s)*rx, dy = sign(c)*ry;
    bodies.push({center:at(u,v), bottom:at(u-dx,v-dy), top:at(u+dx,v+dy),
      corners:[at(u-rx,v-ry),at(u+rx,v-ry),at(u+rx,v+ry),at(u-rx,v+ry)]});
  }
  body(0,0,r,h);
  const jointHeight = a.massCircle ? r : h;
  if (a.massStack && !a.massCircle && a.equalBoxes) body(0,2*h,r,h);
  else if (a.massStack) body(0,a.massCircle ? 1.65*r : 1.75*h,.65*r,.75*h);
  const support = bodies.reduce((p,b) => b.bottom.y>p.y ? b.bottom : p,bodies[0].bottom);
  const highest = Math.min(...bodies.map(b=>b.top.y));
  const travel = 44*k-Math.max(...bodies.flatMap(b=>b.corners?.map(p=>Math.abs(p.x)) ?? [b.radius]));
  const x = mid+travel*(a.massPosition/50-1), y = floorY-support.y;
  for (const b of bodies) {
    for (const p of [b.center,b.bottom,b.top,...(b.corners??[])]) {
      p.x+=x;
      p.y+=y;
    }
  }
  const joint = a.massStack ? {x:x-(a.massCircle?0:s*jointHeight),
    y:y-(a.massCircle?jointHeight:c*jointHeight)} : null;
  return {k,mid,travel,floorY,bodies,center:bodies[0].center,contact:support,joint,
    centers:bodies.map(b=>b.center),contacts:joint?[support,joint]:[support],
    anglePoint:{x:x+r*c,y:y-r*s},scalePoint:{x,y:y+highest},scale:a.massScale};
}

export function handles(o) {
  const g = geometry(o);
  return [
    {key:"body",label:"물체 이동",...g.center},
    {key:"massAngle",label:"회전각",...g.anglePoint},
    {key:"massScale",label:"배율",...g.scalePoint}
  ];
}

export function drag(o,key,p) {
  const g = geometry(o);
  switch (key) {
    case "body": return {massPosition:clamp(Math.round(50+50*(p.x-g.mid)/g.travel),0,100)};
    case "massAngle": return {massAngle:Math.round(Math.atan2(g.center.y-p.y,p.x-g.center.x)/rad)};
    case "massScale": return {massScale:clamp(Math.round(g.scale*(g.floorY-p.y)/(g.floorY-g.scalePoint.y)),50,140)};
    default: return {};
  }
}

export function draw(g,o) {
  const {k,mid,floorY,bodies,anglePoint} = geometry(o);
  const tone = clamp(Math.round(o.strokeLevel??0),0,255);
  const ink = 'rgb('+tone+','+tone+','+tone+')';
  const sw = o.strokeWidth || .3*k;
  function add(tag,attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries({stroke:ink,"stroke-width":sw,"stroke-linejoin":"round",...attrs}))
      el.setAttribute(key,value);
    g.appendChild(el);
  }
  if (o.massFloor??defaults.massFloor) {
    const left = mid-46*k;
    for (let i=0;i<10;i++) {
      const gray = 195+6*i;
      add("rect",{x:left,y:floorY+i*.2*k,width:92*k,height:.3*k,
        fill:"rgb("+gray+","+gray+","+gray+")",stroke:"none"});
    }
    add("line",{x1:left,y1:floorY,x2:mid+46*k,y2:floorY});
  }
  bodies.forEach(({center,radius,corners},i)=>{
    const fill = corners && (o.equalBoxes??true) ? "white" : i ? "#f5f5f5" : "#dedede";
    if (corners) add("polygon",{points:corners.map(p=>p.x+","+p.y).join(" "),fill});
    else {
      add("circle",{cx:center.x,cy:center.y,r:radius,fill});
      if (!i) add("line",{x1:center.x,y1:center.y,x2:anglePoint.x,y2:anglePoint.y,"stroke-width":sw*.75});
    }
  });
}
