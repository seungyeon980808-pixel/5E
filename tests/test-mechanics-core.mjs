import assert from "node:assert/strict";
import {createCanvasStore} from "../js/canvas-image-bounds.js";
import {defaults,point,project} from "../js/mechanics/flight.js";
const host={...defaults,kind:"mechanics_flight",type:"apparatus",id:"path",x:-48,y:-32,w:96,h:64};
const ball={id:"ball",type:"ellipse",x:-40,y:12,w:4,h:4};
const s=createCanvasStore({objects:[host,ball],selectedIds:["ball"],undoStack:[],redoStack:[]});
for(const t of [0,.02,.3,.5,.61,.99,1])assert.ok(Math.abs(project(host,point(host,t))-t)<1e-7);
const target=point(host,.36);
s.update(({objects:[,o]})=>{o.x=target.x-2;o.y=target.y-1.8;});
function check(){
 const [f,b]=s.get().objects;
 assert.equal(b.flightLink.id,f.id);
 const p=point(f,b.flightLink.t);
 assert.ok(Math.hypot(p.x-b.x-b.w/2,p.y-b.y-b.h/2)<1e-7);
}
check();
s.update(({objects:[f]})=>{f.height=31;f.x+=12;});check();
s.update(({objects:[,b]})=>{b.w=b.h=10;});check();
s.update(({objects:[,b]})=>{b.x+=14;b.y+=3;});check();
s.update(({objects:[f]})=>{f.snapCircles=false;});
assert.ok(!s.get().objects[1].flightLink);
console.log("flight snap, drag, resize, release OK");

import {settingsFor,displayHandles,handlePatch} from "../js/mechanics/models.js";
import {mark,normalizeMark} from "../js/mechanics/flight-marks.js";
import {draw,bounds} from "../js/mechanics/flight.js";

const fresh={...host,...settingsFor({...host,flightMarks:[]})};
assert.equal(settingsFor(host).flightMarks,undefined);
assert.deepEqual(fresh.flightMarks,[mark()]);
function rendered(o){
 const nodes=[];
 const g={ownerDocument:{createElementNS:(_,tag)=>({tag,setAttribute(k,v){this[k]=v;}})},appendChild:n=>nodes.push(n)};
 draw(g,o);
 return nodes;
}
const base=rendered(fresh);
assert.deepEqual(base.map(n=>n.tag),["path","circle"]);
assert.equal(base[1].fill,"#e5e5e5");
const multiple={...fresh,flightMarks:[mark(),mark("clear",1),mark("dot",.5),mark("center",.7),
 {...mark("dashed",.25),velocity:true},mark("white",.88)]};
const circles=rendered(multiple).filter(n=>n.tag==="circle");
assert.equal(circles[1].fill,"none");
assert.equal(circles[2].fill,"#000000");
assert.equal(circles[4].cx,circles[3].cx);
assert.ok(circles[5]["stroke-dasharray"]);
assert.equal(circles[6].fill,"#ffffff");
const move=(o,key,p)=>{
 const h=displayHandles(o).find(v=>v.key===key);
 return {...o,...handlePatch(o,key,h,p)};
};
const changed=move(multiple,"body:4",point(multiple,.4));
assert.ok(Math.abs(changed.flightMarks[4].t-.4)<1e-6);
assert.deepEqual(changed.flightMarks.slice(0,4),multiple.flightMarks.slice(0,4));
const raised=move(changed,"height",{x:0,y:-12});
assert.deepEqual(raised.flightMarks,changed.flightMarks);
const tip=displayHandles(raised).find(h=>h.key==="length:4");
const longer=move(raised,"length:4",{x:tip.x+5,y:tip.y});
assert.ok(longer.flightMarks[4].length>12);
assert.equal(longer.flightMarks[4].head,2.5);
const edge={...fresh,flightMarks:[{...mark("gray",1),velocity:true,length:32,gap:12}]};
const frame=bounds(edge),end=displayHandles(edge).find(h=>h.key==="length:0");
assert.ok(frame.x+frame.w>=end.x&&frame.y+frame.h>=end.y);
assert.equal(normalizeMark({radius:-100}).radius,.4);
assert.equal(normalizeMark({fill:"url(#bad)"}).fill,"#e5e5e5");
console.log("포물선 표시, 위치 유지, 속도 화살표 및 경계 검사 통과");

import {arcFrame,hit,riseOf,setRise} from "../js/mechanics/flight.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, a+" != "+b);
const samePoint=(a,b)=>{close(a.x,b.x);close(a.y,b.y);};
const from={x:36,y:15},to={x:-48,y:-7};
const arc={...fresh,...arcFrame(from,to,14)};
samePoint(point(arc,0),from);
samePoint(point(arc,1),to);
close(riseOf(arc),14);
for(const t of [0,.01,.23,.66,.95,1]){
  const p=point(arc,t);
  close(project(arc,p),t);
  assert(hit(arc,p,.1));
}
assert(!hit(arc,{x:-8,y:11},.2));
const extended=move(arc,"end",{x:190,y:90});
samePoint(point(extended,0),from);
samePoint(point(extended,1),{x:190,y:90});
close(rendered(extended).at(-1).r,rendered(arc).at(-1).r);
const low={...arc,...setRise(arc,0)};
samePoint(point(low,0),from);
samePoint(point(low,1),to);
close(riseOf(low),0);
const compact=bounds({...fresh,height:20});
assert(compact.w<84&&compact.h<24);
assert.equal(arc.lockAspect,false);
const tilted={...arc,rotation:53};
function world(o,p){
 const a=o.rotation*Math.PI/180,x=o.x+o.w/2,y=o.y+o.h/2;
 return {x:x+(p.x-x)*Math.cos(a)-(p.y-y)*Math.sin(a),y:y+(p.x-x)*Math.sin(a)+(p.y-y)*Math.cos(a)};
}
const tilted2=move(tilted,"start",{x:15,y:32});
samePoint(world(tilted,point(tilted,1)),world(tilted2,point(tilted2,1)));
console.log("두 점 작도, 역방향, 빈 영역, 고정 크기, 회전 기준점 통과");

import {flightPartAt, peakTime} from "../js/mechanics/flight.js";
assert.deepEqual(flightPartAt(multiple,point(multiple,.5),.1),{part:"body",index:2});
assert.deepEqual(flightPartAt(multiple,point(multiple,.15),.1),{part:"path",index:0});
const arrowHitTip=displayHandles(multiple).find(h=>h.key==="length:4");
assert.deepEqual(flightPartAt(multiple,arrowHitTip,.1),{part:"arrow",index:4});
assert.equal(peakTime(multiple),.5);
