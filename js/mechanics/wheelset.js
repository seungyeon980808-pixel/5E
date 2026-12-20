import { drawRopePulley, ropeLayout } from "../rope-pulley.js?v=1.7.0-four-session-integration";

export const defaults = {
  movable:false, support:true, radius:8, leftLength:21, rightLength:29,
  leftMass:true, rightMass:true, angle:0, magnification:100
};
export const fields = [
  {key:"movable",label:"이동 도르래 (아래 하중)"},
  {key:"support",label:"천장 지지대"},
  {key:"radius",label:"도르래 반경",min:5,max:14,step:0.1},
  {key:"leftLength",label:"왼쪽 실 길이",min:0.01,max:10000,step:0.1},
  {key:"rightLength",label:"오른쪽 실 길이",min:0.01,max:10000,step:0.1},
  {key:"leftMass",label:"왼쪽 추"},
  {key:"rightMass",label:"오른쪽 추"},
  {key:"angle",label:"각도 (°)",min:-180,max:180,step:1},
  {key:"magnification",label:"배율 (%)",min:40,max:150,step:1}
];

const clamp = (v,f) => Math.max(f.min,Math.min(f.max,v));
function layout(o) {
  const a = {...defaults,...o};
  for (const f of fields) if (f.min != null) a[f.key] = clamp(a[f.key],f);
  const r = a.radius, pin = r*1.17, dir = a.movable ? -1 : 1;
  if (a.movable && a.support) a.leftMass=false;
  // Reflect the entire local drawing so the original tangent convention still holds.
  // Rotate each tangent and its endpoint together, in wheel coordinates.
  function end(side, sign) {
    const angle = a.ropeAngles?.[side] || 0;
    const length = a[side+"Length"]/r;
    return {x:sign*Math.cos(angle)-length*Math.sin(angle),
            y:sign*Math.sin(angle)+length*Math.cos(angle)};
  }
  const wheel = {variant:"ropeCeiling",x:-r,y:-r,w:2*r,h:2*r,rope:{
    left:end("left",-1),right:end("right",1),pin:{x:0,y:-pin/r}
  }};
  const {left,right} = ropeLayout(wheel);
  const boxes = [];
  if (a.leftMass) boxes.push({x:left.end.x-4,y:left.end.y,width:8,height:7});
  if (a.rightMass) boxes.push({x:right.end.x-4,y:right.end.y,width:8,height:7});
  if (a.movable) boxes.push({x:-6,y:-pin-8,width:12,height:8});

  const lo = a.movable ? -pin-8 : a.support ? -pin : -r;
  const hi = Math.max(r,left.end.y+(a.leftMass?7:0),right.end.y+(a.rightMass?7:0));
  const half = r+(a.support?9:4), mid = (lo+hi)/2;
  const t = a.angle*Math.PI/180, c = Math.cos(t), s = Math.sin(t);
  const width = 2*half*Math.abs(c)+(hi-lo)*Math.abs(s);
  const height = 2*half*Math.abs(s)+(hi-lo)*Math.abs(c);
  const base = Math.min(o.w/96,o.h/64);
  // Keep the original fit of old drawings. Once a rope is pulled, the
  // axis and scale must no longer depend on the free ends.
  const fit=Math.min(1,92/width*100/a.magnification,60/height*100/a.magnification);
  const k = base*a.magnification/100*(o.ropeFrame?.fit ?? fit);
  const cx = o.x+o.w/2, cy = o.y+o.h/2;
  const frame=o.ropeFrame ?? {fit,dx:k*s*dir*mid/base,dy:-k*c*dir*mid/base};
  const axis={x:cx+base*frame.dx,y:cy+base*frame.dy};
  const at = (x,y) => ({x:axis.x+k*(c*x-s*dir*y),y:axis.y+k*(s*x+c*dir*y)});
  return {a,r,pin,dir,wheel,left,right,boxes,half,mid,c,s,k,cx,cy,at,frame,axis};
}

export function geometry(o) {
  const {at,r,left,right,pin,a,boxes,k} = layout(o);
  const side = v => ({touch:at(v.touch.x,v.touch.y),end:at(v.end.x,v.end.y)});
  return {center:at(0,0),radius:k*r,left:side(left),right:side(right),
    pin:at(0,-pin),support:a.support?(a.movable?at(left.end.x,left.end.y+(a.leftMass?7:0)):at(0,-pin)):null,
    masses:boxes.map(b=>at(b.x+b.width/2,b.y+b.height/2))};
}

export function handles(o) {
  const {at,r,left,right,a} = layout(o);
  return [
    {key:"body",label:"왼쪽 실 끝",...at(left.end.x,left.end.y)},
    {key:"right",label:"오른쪽 실 끝",...at(right.end.x,right.end.y)},
    {key:"radius",label:"반경",...at(r,0)},
    {key:"angle",label:"각도",...at(-r-7,0)}
  ];
}

export function adjust(o,key,value) {
  const field=fields.find(f=>f.key===key);
  const patch={ropeFrame:layout(o).frame,[key]:field.min==null?value:clamp(value,field)};
  const side = key.match(/^(left|right)(Length|Mass)$/)?.[1];
  if (side && o.ropeLinks?.[side]) return {[key]:o[key]};
  return patch;
}

export function pull(o,side,p,snap=false) {
  const {axis,c,s,k,dir,r,frame}=layout(o);
  const dx=p.x-axis.x,dy=p.y-axis.y,sign=side==="left"?-1:1;
  let x=(c*dx+s*dy)/k,y=dir*(c*dy-s*dx)/k;
  if(snap){
    if(Math.abs(y)>Math.abs(x))x=Math.sign(y)*sign*r;
    else y=-Math.sign(x)*sign*r;
  }
  const length=Math.sqrt(Math.max((.101*r)**2,x*x+y*y-r*r));
  const angle=Math.atan2(y,x)-Math.atan2(length,sign*r);
  return {ropeFrame:frame,ropeAngles:{...o.ropeAngles,[side]:angle},[side+"Length"]:length};
}

export function drag(o,key,p,snap=false) {
  const {c,s,k,at} = layout(o);
  const origin = at(0,0), dx = p.x-origin.x, dy = p.y-origin.y;
  const patch = (name,v) => {
    const f = fields.find(f=>f.key===name);
    return adjust(o,name,Number((Math.round(v/f.step)*f.step).toFixed(1)));
  };
  switch(key) {
    case "body": return pull(o,"left",p,snap);
    case "right": return pull(o,"right",p,snap);
    case "radius": return patch("radius",(dx*c+dy*s)/k);
    case "angle": return patch("angle",Math.atan2(-dy,-dx)*180/Math.PI);
    default: return {};
  }
}

export function draw(g,o) {
  const {a,r,pin,dir,wheel,left,boxes,half,k,axis} = layout(o);
  const tone = Math.max(0,Math.min(255,Math.round(o.strokeLevel??0)));
  const ink = `rgb(${tone},${tone},${tone})`, sw = (o.strokeWidth??0.3)/k;
  function add(parent,tag,attrs) {
    const el = document.createElementNS("http://www.w3.org/2000/svg",tag);
    for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,value);
    parent.append(el);
    return el;
  }
  const root = add(g,"g",{
    transform:`translate(${axis.x} ${axis.y}) rotate(${a.angle}) scale(${k} ${dir*k})`,
    stroke:ink,"stroke-width":sw,fill:"white","stroke-linejoin":"round"
  });
  const layer = add(root,"g",{});
  drawRopePulley(layer,wheel,sw,ink,{mountLine:false,bracket:a.support||a.movable});
  if (a.support) {
    const y = a.movable ? left.end.y+(a.leftMass?7:0) : -pin;
    const x = a.movable ? left.end.x : 0, span = a.movable ? 9 : half;
    add(root,"line",{x1:x-span,x2:x+span,y1:y,y2:y,"stroke-width":sw*1.45});
  }
  for (const box of boxes) add(root,"rect",box);
}

// Drawing bounds include extended strands, but the empty area between them
// must stay clickable for a separate box attached to a strand.
export function bounds(o) {
 const {axis,at,r,k,left,right,boxes,a,half,pin}=layout(o);
 const pts=[{x:axis.x-r*k,y:axis.y-r*k},{x:axis.x+r*k,y:axis.y+r*k}];
 for(const v of [left,right])pts.push(at(v.end.x,v.end.y));
 for(const b of boxes)for(const x of [b.x,b.x+b.width])for(const y of [b.y,b.y+b.height])pts.push(at(x,y));
 if(a.support){
  const {x,y}=a.movable?left.end:{x:0,y:-pin};
  const w=a.movable?9:half;
  pts.push(at(x-w,y),at(x+w,y));
 }
 const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y);
 const x=Math.min(...xs),y=Math.min(...ys);
 return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
}
export function hit(o,p,margin) {
 const {axis,k,c,s,dir,r,left,right,boxes,a,pin,half}=layout(o);
 const dx=p.x-axis.x,dy=p.y-axis.y;
 const x=(c*dx+s*dy)/k,y=dir*(c*dy-s*dx)/k,tol=margin/k;
 if(Math.hypot(x,y)<=r+tol)return true;
 if(boxes.some(b=>x>=b.x-tol&&x<=b.x+b.width+tol&&y>=b.y-tol&&y<=b.y+b.height+tol))return true;
 if(a.support&&(a.movable?Math.abs(y-left.end.y)<=tol&&Math.abs(x-left.end.x)<=9+tol:Math.abs(y+pin)<=tol&&Math.abs(x)<=half+tol))return true;
 if((a.support||a.movable)&&y>=-pin-tol&&y<=0&&Math.abs(x)<=r*.28+tol)return true;
 return [left,right].some(({touch,end})=>{
  const vx=end.x-touch.x,vy=end.y-touch.y;
  const u=Math.max(0,Math.min(1,((x-touch.x)*vx+(y-touch.y)*vy)/(vx*vx+vy*vy)));
  return Math.hypot(x-touch.x-u*vx,y-touch.y-u*vy)<=tol;
 });
}
