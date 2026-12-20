import assert from 'node:assert/strict';
import {moveRope,ropeLayout,isRopePulley} from '../js/rope-pulley.js';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7);
for(const variant of ['ropeCeiling','ropeEdge']){
 const o={kind:'pulley',variant,x:-5,y:-5,w:10,h:10};
 assert.ok(isRopePulley(o));
 for(const side of ['left','right']){
  for(let deg=0;deg<360;deg+=5){
   const t=deg*Math.PI/180;
   for(const distance of [0,2,5,18,150]){
    const p={x:distance*Math.cos(t),y:distance*Math.sin(t)};
    const edited={...o,...moveRope(o,side,p)};
    const {touch,end}=ropeLayout(JSON.parse(JSON.stringify(edited)))[side];
    near(Math.hypot(touch.x,touch.y),5);
    near(touch.x*(end.x-touch.x)+touch.y*(end.y-touch.y),0);
    assert.ok(Math.hypot(end.x,end.y)>5);
    if(distance>5)near(Math.hypot(end.x-p.x,end.y-p.y),0);
    const scaled=ropeLayout({...edited,x:-10,y:-10,w:20,h:20})[side];
    near(scaled.end.x,2*end.x);near(scaled.end.y,2*end.y);
   }
  }
  for(const p of [{x:35,y:2},{x:1,y:35},{x:-35,y:2},{x:1,y:-35}]){
   const {end,touch}=ropeLayout({...o,...moveRope(o,side,p,true)})[side];
   near((end.x-touch.x)*(end.y-touch.y),0);
  }
 }
}
assert.ok(!isRopePulley({kind:'pulley',variant:'ceiling'}));
console.log('rope geometry OK');

import * as massModel from "../js/mechanics/mass.js";
import * as wheelModel from "../js/mechanics/wheelset.js";
import {dragRopeEnd, followEndpoints} from "../js/mechanics/endpoint-links.js";

for(const movable of [true,false]){
  const wheel={kind:"mechanics_wheelset",x:-48,y:-32,w:96,h:64,movable,angle:23};
  const box={id:"mass",kind:"mechanics_mass",x:38,y:0,w:72,h:48,massAngle:18};
  const scene={objects:[wheel,box]};
  const point=()=>massModel.geometry(box).bodies[1].corners[2];
  const center=wheelModel.geometry(wheel).center;
  Object.assign(wheel,dragRopeEnd(scene,wheel,"left",point(),.1,false));
  if(wheel.ropeLinks.left?.id!=="mass")throw Error("상자 연결 실패");
  Object.assign(box,{massAngle:47,rotation:90,w:84,x:50});
  followEndpoints(scene);
  const {left,center:axis}=wheelModel.geometry(wheel);
  const x=box.x+box.w/2,y=box.y+box.h/2,p=point();
  if(Math.hypot(left.end.x-x+p.y-y,left.end.y-y-p.x+x)>1e-7)throw Error("회전 연결점 오류");
  if(Math.hypot(center.x-axis.x,center.y-axis.y)>1e-7)throw Error("도르래 축 이동");
  scene.objects.pop();
  followEndpoints(scene);
  if(wheel.ropeLinks)throw Error("삭제한 상자 연결 잔존");
}
console.log("쌓은 상자 회전·크기 변경·삭제 통과");
