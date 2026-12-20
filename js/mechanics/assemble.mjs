// A scene is only a candidate until visually checked. Labels are handled upstream.
import {recognize as recognizeStack} from './recognize.mjs'
import {detect as shapes} from './detect/shapes.mjs'
import {detect as lines} from './detect/lines.mjs'
import {detect as wheel} from './detect/wheel.mjs'
import {detect as incline} from './detect/incline.mjs'
import {detect as spring} from './detect/spring.mjs'

const {hypot,abs,max,min,round,cos,sin,PI}=Math
const finite=(...xs)=>xs.every(Number.isFinite)
const length=l=>hypot(l.x1-l.x2,l.y1-l.y2)
const distance=(a,b)=>hypot(a.x-b.x,a.y-b.y)
function coords(b,x,y){
 const a=-(b.angle||0)*PI/180,dx=x-b.x-b.w/2,dy=y-b.y-b.h/2
 return [dx*cos(a)-dy*sin(a),dx*sin(a)+dy*cos(a)]
}
function onBox(b,x,y,eps){
 const [u,v]=coords(b,x,y)
 return abs(u)<=b.w/2+eps && abs(v)<=b.h/2+eps
}
function segmentContains(l,p,tol){
 const dx=l.x2-l.x1,dy=l.y2-l.y1,len=length(l)
 const along=((p.x-l.x1)*dx+(p.y-l.y1)*dy)/len
 return along>=-tol&&along<=len+tol&&abs((p.x-l.x1)*dy-(p.y-l.y1)*dx)<=len*tol
}
function contained(l,r,tol){
 return segmentContains(r,{x:l.x1,y:l.y1},tol)&&segmentContains(r,{x:l.x2,y:l.y2},tol)
}
function ropeSegments(b){
 const sides=[]
 for(const [end,k] of [[b.left,1],[b.right,-1]]){
  if(!end)continue
  const dx=end.x-b.cx,dy=end.y-b.cy,d=dx*dx+dy*dy
  if(d<=b.r*b.r)continue
  const a=b.r*b.r/d,t=k*b.r*Math.sqrt(d-b.r*b.r)/d
  sides.push({x1:b.cx+a*dx-t*dy,y1:b.cy+a*dy+t*dx,x2:end.x,y2:end.y})
 }
 return sides
}
export function parts(a,w,h){
 return {stack:recognizeStack(a,w,h),raw:[...shapes(a,w,h),...lines(a,w,h),...wheel(a,w,h),...incline(a,w,h),...spring(a,w,h)]}
}
export function assemble({stack,raw},w,h){
 if(stack)return {...stack,route:'stack'}
 const unit=min(w,h),tol=max(1.6,unit*.008)
 const sorted=raw.filter(v=>v&&finite(v.confidence)).sort((a,b)=>b.confidence-a.confidence)
 const by=(type,c)=>sorted.filter(o=>o.type===type&&o.confidence>=c)
 const pulleys=by('pulley',.5).filter(o=>finite(o.cx,o.cy,o.r)&&o.r>0)
 const springs=by('spring',.55).filter(o=>finite(o.radius,o.turns,o.x1,o.y1,o.x2,o.y2)&&o.radius>0&&o.turns>=2&&length(o)>0)
 const boxes=[]
 for(const b of by('rect',.51)){
  if(!finite(b.x,b.y,b.w,b.h)||min(b.w,b.h)<unit*.035)continue
  const x=b.x+b.w/2,y=b.y+b.h/2
  if(boxes.some(o=>onBox(o,x,y,tol)&&onBox(b,o.x+o.w/2,o.y+o.h/2,tol)))continue
  if(pulleys.some(p=>hypot(p.cx-x,p.cy-y)<p.r))continue
  boxes.push(b)
 }
 const balls=by('circle',.65).filter(b=>finite(b.cx,b.cy,b.r)&&b.r>0&&!boxes.some(q=>onBox(q,b.cx,b.cy,0))&&!pulleys.some(p=>hypot(p.cx-b.cx,p.cy-b.cy)<p.r+b.r))
 const ropes=pulleys.flatMap(ropeSegments)
 const strokes=[]
 for(const l of by('line',.48).sort((a,b)=>length(b)-length(a))){
  if(!finite(l.x1,l.x2,l.y1,l.y2)||length(l)<unit*.045)continue
  if(strokes.some(q=>contained(l,q,tol))||ropes.some(q=>contained(l,q,tol*1.6)))continue
  if(boxes.some(b=>onBox(b,l.x1,l.y1,tol)&&onBox(b,l.x2,l.y2,tol)))continue
  if(springs.some(q=>contained(l,q,q.radius*.7)))continue
  strokes.push(l)
 }
 const scale=min(138/w,74/h),X=x=>(x-w/2)*scale,Y=y=>(y-h/2)*scale
 const point=(x,y)=>({x:X(x),y:Y(y)})
 const objects=[],width=max(.15,min(.34,unit*.004*scale))
 const add=(type,name,o)=>objects.push({type,name,id:'obj_'+objects.length,order:objects.length,locked:false,positionLocked:false,layerId:1,strokeWidth:width,strokeLevel:35,rotation:0,...o})
 const line=({x1,y1,x2,y2,dashed})=>add('line','선',{p1:point(x1,y1),p2:point(x2,y2),lineMode:dashed?'dashed':'solid',lineStyle:dashed?'dashed':'solid',arrowHead:'none',dashLength:dashed?1:0,dashGap:dashed?.65:0})
 const fill=o=>({fillLevel:Number.isFinite(o.fill)?min(255,max(0,round(o.fill))):255,fillStyle:'solid',fillNone:false})
 for(const l of strokes)line(l)
 for(const p of pulleys){
  const {cx,cy,r}=p
  const rim={...point(cx-r,cy-r),w:2*r*scale,h:2*r*scale,lockAspect:true}
  const relative=v=>({x:(v.x-cx)/r,y:(v.y-cy)/r})
  const valid=v=>v&&finite(v.x,v.y)
  if(valid(p.left)&&valid(p.right)&&valid(p.pin)){
   add('apparatus','실 내장 도르래',{kind:'pulley',variant:p.mounted?'ropeCeiling':'ropeEdge',...rim,rope:{left:relative(p.left),right:relative(p.right),pin:relative(p.pin)}})
  }else{
   add('ellipse','바퀴 외곽',{...rim,...fill({fill:210})})
   add('ellipse','바퀴 안쪽',{...point(cx-r*.76,cy-r*.76),w:1.52*r*scale,h:1.52*r*scale,...fill({})})
   if(valid(p.pin))line({x1:cx,y1:cy,x2:p.pin.x,y2:p.pin.y})
   add('ellipse','중심축',{...point(cx-r*.16,cy-r*.16),w:.32*r*scale,h:.32*r*scale,...fill({fill:150})})
   for(const l of ropeSegments(p))line(l)
  }
 }
 for(const s of springs)add('spring','용수철',{p1:point(s.x1,s.y1),p2:point(s.x2,s.y2),turns:round(s.turns),radius:s.radius*scale,leadLength:(s.leadLength||0)*scale,springStyle:'helix',labelShow:false})
 for(const b of boxes)add('rect','물체',{...point(b.x,b.y),w:b.w*scale,h:b.h*scale,rotation:b.angle||0,...fill(b)})
 for(const b of balls)add('ellipse','원형 물체',{...point(b.cx-b.r,b.cy-b.r),w:b.r*2*scale,h:b.r*2*scale,...fill(b)})
 const evidence=[['물체',boxes],['원',balls],['도르래',pulleys],['용수철',springs],['선',strokes]].filter(([,v])=>v.length).map(([k,v])=>k+' '+v.length)
 return {objects,evidence,route:'parts'}
}
export function recognize(a,w,h){
 const result=assemble(parts(a,w,h),w,h)
 return result.objects.length?result:null
}
