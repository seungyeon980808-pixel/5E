import { drawRopePulley } from "../rope-pulley.js?v=1.7.0-four-session-integration";

export const defaults = {
  angle: 45, length: 52, position: 40, pulley: false, force: true, showAngle: true,
  bodyScale: 100, hangingMass: false, drop: 50
};
export const fields = [
  {key:"angle", label:"경사각 (°)", min:15, max:75, step:1},
  {key:"length", label:"빗면 길이 (기준 mm)", min:36, max:52, step:1},
  {key:"position", label:"물체 위치 (%)", min:0, max:100, step:1},
  {key:"bodyScale", label:"물체 배율 (%)", min:60, max:150, step:1},
  {key:"hangingMass", label:"도르래 추"},
  {key:"drop", label:"추 위치 (%)", min:0, max:100, step:1},
  {key:"pulley", label:"도르래 부착"},
  {key:"force", label:"수평 힘"},
  {key:"showAngle", label:"각도 표시"}
];

const clamp = (v,min,max) => Math.max(min, Math.min(max,v));
const rad = Math.PI / 180;

// Work in the 96 × 64 reference frame. u runs uphill, v away from the plane.
function layout(o) {
  o = {...defaults,...o};
  const k = Math.min(o.w/96, o.h/64);
  const angle = clamp(o.angle,15,75);
  const length = clamp(o.length,36,52);
  const c = Math.cos(angle*rad), s = Math.sin(angle*rad);
  const half = 3*clamp(o.bodyScale,60,150)/100;
  const radius = Math.max(2.4,half);
  const axle = length+3.84;
  const base = o.pulley ? Math.max(57,axle*s+radius+1) : 57;
  const origin = {x:o.x+24*k, y:o.y+base*k};
  const at = (u,v=0) => ({x:origin.x+k*(u*c-v*s), y:origin.y-k*(u*s+v*c)});
  const low = 16, high = length-half-1.5;
  const u = low+(high-low)*clamp(o.position,0,100)/100;
  // A radius at least as large as half the block keeps the vertical strand clear.
  const center = at(axle,half-radius);
  const massHeight = Math.min(2*radius,6)*k;
  const minY = center.y+(radius+1)*k;
  const maxY = origin.y-massHeight-k;
  const end = {x:center.x+radius*k,y:minY+(maxY-minY)*clamp(o.drop,0,100)/100};
  return {k,angle,length,c,s,origin,at,half,low,high,u,center,radius,end,minY,maxY,massHeight};
}

export function geometry(o) {
  const {origin,at,length,u,half,center,end} = layout(o);
  return {origin,top:at(length),body:at(u,half),contact:at(u),attach:at(u+half,half),
    ...(o.pulley ? {center,end} : {})};
}

export function handles(o) {
  const {at,u,half,length,end} = layout(o);
  return [
    {key:"body",label:"물체 이동",...at(u,half)},
    {key:"angle",label:"경사각",...at(8)},
    {key:"length",label:"빗면 길이",...at(length)},
    {key:"bodyScale",label:"물체 배율",...at(u,2*half)},
    ...(o.pulley ? [{key:"drop",label:"수직 실 끝",...end}] : [])
  ];
}

export function drag(o,key,p) {
  const {origin,k,c,s,low,high,minY,maxY} = layout(o);
  const x = (p.x-origin.x)/k, y = (origin.y-p.y)/k;
  const along = x*c+y*s;
  switch (key) {
    case "bodyScale": return {bodyScale:clamp(Math.round((y*c-x*s)*100/6),60,150)};
    case "drop": return {drop:clamp(Math.round(100*(p.y-minY)/(maxY-minY)),0,100)};
    case "angle": return {angle:clamp(Math.round(Math.atan2(y,x)/rad),15,75)};
    case "length": return {length:clamp(Math.round(along),36,52)};
    case "body": return {position:clamp(Math.round(100*(along-low)/(high-low)),0,100)};
    default: return {};
  }
}

export function draw(g,o) {
  o = {...defaults,...o};
  const {k,angle,length,origin,at,half,u,center,radius,end,massHeight} = layout(o);
  const tone=clamp(Math.round(o.strokeLevel??0),0,255);
  const ink = 'rgb('+tone+','+tone+','+tone+')', sw = o.strokeWidth || .3*k;
  function add(tag,attrs,parent=g) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    parent.append(el);
    return el;
  }
  const layer = add("g",{stroke:ink,"stroke-width":sw*1.08,"stroke-linejoin":"round",
    "stroke-linecap":"round",fill:"none"});
  const xy = p => p.x+","+p.y;
  const top = at(length);
  const right = origin.x+k*Math.max(44,(top.x-origin.x)/k+7);
  // Fade the ground without shared gradient IDs when copying the object.
  for(let i=0;i<12;i++){
    const tone=Math.round(191+64*i/12);
    add("rect",{x:origin.x,y:origin.y+i*.18*k,width:right-origin.x,height:.39*k,
      fill:"rgb("+tone+","+tone+","+tone+")",stroke:"none"},layer);
  }
  add("path",{d:`M${xy(top)} L${xy(origin)} H${right}`},layer);

  function label(x,y,value,italic=false) {
    add("text",{x,y,fill:ink,stroke:"none","text-anchor":"middle",
      "font-family":"Times New Roman, serif","font-size":3.6*k,
      "font-style":italic?"italic":"normal"},layer).textContent=value;
  }
  if (o.showAngle) {
    const r = 8*k;
    add("path",{d:`M${origin.x+r},${origin.y} A${r},${r} 0 0 0 ${xy(at(8))}`,
      "stroke-width":sw*.75},layer);
    const a = angle*rad/2;
    // Leave enough vertical clearance for the digits at shallow angles.
    const distance = Math.max(13, 2.5/Math.sin(a));
    label(origin.x+distance*k*Math.cos(a),origin.y-distance*k*Math.sin(a)+1.1*k,angle+"°");
  }

  const corner = at(u-half,2*half);
  const corners = [at(u-half),at(u+half),at(u+half,2*half),corner];
  add("polygon",{points:corners.map(xy).join(" "),fill:"#e6e6e6",
    "stroke-width":sw*1.25},layer);

  if (o.force) {
    const {x,y} = corner;
    add("path",{d:`M${x-10*k},${y} H${x-k}`},layer);
    add("path",{d:`M${x},${y} l${-2.8*k},${-.95*k} l${.55*k},${.95*k} l${-.55*k},${.95*k} Z`,
      fill:ink,stroke:"none"},layer);
    label(x-5.6*k,y-1.3*k,"F",true);
  }

  if (o.pulley) {
    // Offset the axle one radius below the line through the block centre.
    const r = radius*k;
    const local = p => ({x:(p.x-center.x)/r,y:(p.y-center.y)/r});
    drawRopePulley(layer,{
      variant:"ropeEdge", x:center.x-r,y:center.y-r,w:2*r,h:2*r,
      rope:{pin:local(top),left:local(at(u+half,half)),right:local(end)}
    },sw,ink);
    if (o.hangingMass) {
      const width = 1.6*r;
      add("rect",{x:end.x-width/2,y:end.y,width,height:massHeight,
        fill:"#e6e6e6","stroke-width":sw*1.25},layer);
    }
  }
}
