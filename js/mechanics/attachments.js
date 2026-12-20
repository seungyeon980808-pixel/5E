import {point,project,defaults} from "./flight.js?v=1.7.0-four-session-integration";

const center=o=>({x:o.x+o.w/2,y:o.y+o.h/2});
function rotate(o,p,sign){
  const c=center(o),t=sign*(o.rotation||0)*Math.PI/180,x=p.x-c.x,y=p.y-c.y;
  return {x:c.x+x*Math.cos(t)-y*Math.sin(t),y:c.y+x*Math.sin(t)+y*Math.cos(t)};
}
export function flightSnapshot(s){
  if(!s.objects?.some(o=>o.kind==="mechanics_flight"||o.flightLink))return null;
  return new Map(s.objects.filter(o=>o.type==="ellipse").map(o=>[o.id,{...center(o),w:o.w,h:o.h}]));
}
export function constrainCircles(s,prior){
  if(!prior)return;
  const flights=s.objects.filter(o=>o.kind==="mechanics_flight"&&o.w>0&&o.h>0).map(o=>({...defaults,...o}));
  const visible=o=>!s.layers?.some(l=>l.id===o.layerId&&l.visible===false);
  for(const o of s.objects){
    if(o.anchorMount||o.type!=="ellipse"||!prior.has(o.id))continue;
    const prev=prior.get(o.id),c=center(o);
    const moved=Math.hypot(prev.x-c.x,prev.y-c.y)>1e-7;
    const resized=prev.w!==o.w||prev.h!==o.h;
    let host=flights.find(f=>f.id===o.flightLink?.id);
    if(o.flightLink&&(!host?.snapCircles||!Number.isFinite(o.flightLink.t))){
      delete o.flightLink;continue;
    }
    if(o.locked||o.positionLocked||!visible(o))continue;
    if(!host){
      if(!moved||resized||!s.selectedIds?.includes(o.id)||s.selectedIds.length!==1||
         Math.abs(o.w-o.h)>.03*Math.max(o.w,o.h))continue;
      let best=1.5;
      for(const f of flights){
        if(!f.snapCircles||!visible(f))continue;
        const p=rotate(f,c,-1),t=project(f,p),q=point(f,t),d=Math.hypot(p.x-q.x,p.y-q.y);
        if(d<best){host=f;best=d;o.flightLink={id:f.id,t};}
      }
    }
    if(!host)continue;
    if(moved&&!resized&&!s.selectedIds?.includes(host.id)){
      o.flightLink={id:host.id,t:project(host,rotate(host,c,-1))};
    }
    const pos=rotate(host,point(host,o.flightLink.t),1);
    o.x=pos.x-o.w/2;o.y=pos.y-o.h/2;
  }
}
