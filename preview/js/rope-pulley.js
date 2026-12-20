// The box describes the wheel. Free ends and mounting pin are local vectors
// in wheel radii so move, rotation, duplication and uniform scaling stay rigid.
export const isGuide=o=>o?.kind==="pulley" && ["guideFixed","guideMoving","guideEdge"].includes(o.variant);
const isEdge=o=>["ropeEdge","guideEdge"].includes(o.variant);
export const isRopePulley=o=>isGuide(o)||o?.kind==="pulley" && ["ropeCeiling","ropeEdge"].includes(o.variant);
const finite=(v,f)=>Number.isFinite(v)?v:f;
export function wheelGeometry(o){
  return {cx:o.x+o.w/2,cy:o.y+o.h/2,r:Math.max(.001,Math.min(o.w,o.h)/2)};
}
function vector(o,key){
  const fallback=key==="pin"?(isEdge(o)?[-1.5,1]:[0,-1.14]):key==="left"?[-1,3]:[1,3];
  const v=o.rope?.[key];
  let x=finite(v?.x,fallback[0]),y=finite(v?.y,fallback[1]);
  if(key==="pin"&&o.variant==="guideMoving")return {x:0,y:Math.max(1.3,finite(v?.y,1.55))};
  if(key==="pin"&&["ropeCeiling","guideFixed"].includes(o.variant))return {x:0,y:Math.min(-1.03,y)};
  const len=Math.hypot(x,y),min=key==="pin"?1.12:1.005;
  if(len<1e-8)return {x:fallback[0],y:fallback[1]};
  const factor=Math.max(len,min)/len;
  return {x:x*factor,y:y*factor};
}
export function ropeLayout(o){
  const {cx,cy,r}=wheelGeometry(o);
  const world=({x,y})=>({x:cx+x*r,y:cy+y*r});
  function side(key,sign){
    const v=vector(o,key),d=v.x*v.x+v.y*v.y;
    // The radius to a tangent point is perpendicular to the outgoing string.
    const k=sign*Math.sqrt(Math.max(0,d-1));
    return {end:world(v),touch:world({x:(v.x-v.y*k)/d,y:(v.y+v.x*k)/d})};
  }
  return {cx,cy,r,left:side("left",1),right:side("right",-1),pin:world(vector(o,"pin"))};
}
export function moveRope(o,key,p,snap=false){
  const {cx,cy,r}=wheelGeometry(o),v={x:(p.x-cx)/r,y:(p.y-cy)/r};
  if(snap&&key!=="pin"){
    const tangent=key==="left"?1:-1;
    if(Math.abs(v.y)>Math.abs(v.x))v.x=-Math.sign(v.y)*tangent;
    else v.y=Math.sign(v.x)*tangent;
  }
  const rope={...o.rope,[key]:v};
  rope[key]=vector({...o,rope},key);
  return {rope};
}
function node(g,tag,attrs){
  const n=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  g.append(n);return n;
}
export function drawRopePulley(g,o,sw,color,{mountLine=true,bracket=true}={}){
  const {cx,cy,r,left,right,pin}=ropeLayout(o);
  const edge=isEdge(o),a={x:cx,y:cy};
  const style={stroke:color,"stroke-width":sw,"stroke-linecap":"round","stroke-linejoin":"round"};
  function line(p,q,w=sw,ink=color){
    return node(g,"line",{...style,x1:p.x,y1:p.y,x2:q.x,y2:q.y,stroke:ink,"stroke-width":w});
  }
  function disk(p,radius,fill){node(g,"circle",{...style,cx:p.x,cy:p.y,r:radius,fill});}
  disk(a,r,"#d3d3d3");disk(a,r*.765,"white");
  if(!isGuide(o))for(const {touch,end} of [left,right])line(touch,end);
  if(edge||o.variant==="guideMoving"){
    line(a,pin,r*.43+2*sw);line(a,pin,r*.43,"white");
    disk(pin,r*.21,"#eee");
  }else{
    const w=r*.28;
    if(bracket)node(g,"path",{...style,d:"M "+(cx-w)+" "+pin.y+" V "+cy+" a "+w+" "+w+" 0 0 0 "+(2*w)+" 0 V "+pin.y+" Z",fill:"white"});
    if(mountLine)line({x:cx-r,y:pin.y},{x:cx+r,y:pin.y},sw*1.45);
  }
  disk(a,r*.15,"#929292");
}
export function ropeHandles(o,g,zoom,transform=(_,p)=>p){
  const layout=ropeLayout(o);
  for(const [key,p] of [["left",layout.left.end],["right",layout.right.end],["pin",layout.pin]]){
    if(isGuide(o)&&key!=="pin")continue;
    const pos=transform(o,p);
    const handle=node(g,"circle",{cx:pos.x,cy:pos.y,r:5.5/zoom,fill:key==="pin"?"#bd6a13":o.ropeLinks?.[key]?"#168450":"#067f89",stroke:"white","stroke-width":1.4/zoom,cursor:"grab","pointer-events":"all","data-ui":"rope","data-id":o.id,"data-lab-handle":"rope-"+key,tabindex:0,"aria-label":key==="pin"?"고정점":key==="left"?"왼쪽 실 끝":"오른쪽 실 끝"});
    node(handle,"title",{}).textContent=handle.getAttribute("aria-label")+" · 끌어서 조절";
  }
}
