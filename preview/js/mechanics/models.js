import {mark, normalizeMark} from "./flight-marks.js?v=1.7.0-four-session-integration";
import * as wheelset from "./wheelset.js?v=1.7.0-four-session-integration";
import * as cord from "./cord.js?v=1.7.0-four-session-integration";
import * as mass from "./mass.js?v=1.7.0-four-session-integration";
import * as flight from "./flight.js?v=1.7.0-four-session-integration";
import * as pend from "./pend.js?v=1.7.0-four-session-integration";
import * as orbit from "./orbit.js?v=1.7.0-four-session-integration";
import * as slope from "./slope.js?v=1.7.0-four-session-integration";
import * as coil from "./coil.js?v=1.7.0-four-session-integration";

const models = {flight,pend,orbit,slope,coil,wheelset,cord,mass};
const labels = {
  wheelset:"고정·이동 도르래",cord:"실 · 두 도르래",mass:"물체 · 바닥과 쌓기",
  flight:"포물선 운동 · 궤도",pend:"단진자 · 원호",orbit:"원운동 · 궤도",
  slope:"빗면 · 물체",coil:"용수철 · 연결"
};
export const mechanicsDefinitions = Object.fromEntries(Object.entries(models).map(([id,m])=>[
  "mechanics_"+id,{label:labels[id],box:[96,64],fields:m.fields.map(f=>({
    ...f,value:m.defaults[f.key],type:typeof m.defaults[f.key]==="boolean"?"checkbox":"number",step:f.step??1
  }))}
]));
export function modelFor(o){
  if(!Object.hasOwn(mechanicsDefinitions,o?.kind))return null;
  return models[o.kind.slice(10)];
}
export function settingsFor(o){
  const m=modelFor(o),values={...m.defaults};
  for(const k of Object.keys(values)){
    if(typeof o[k]===typeof values[k] && (typeof o[k]==="boolean"||Number.isFinite(o[k])))values[k]=o[k];
  }
  for(const f of m.fields){
    if(typeof values[f.key]!=="number")continue;
    let v=Math.max(f.min,Math.min(f.max,values[f.key]));
    if(f.step===1)v=Math.round(v);
    values[f.key]=v;
  }
  if(o.kind==="mechanics_flight"){
    values.height=Math.min(values.height,values.startY-3,values.endY-3);
    // Only newly placed paths opt into markers. Keep sparse old files intact.
    if(Array.isArray(o.flightMarks)){
      values.flightMarks=o.flightMarks.length ? o.flightMarks.map(normalizeMark) : [mark()];
      values.ground=values.launchAngle=values.peakMark=values.velocity=values.components=values.ghosts=false;
    }
  }
  if(o.kind==="mechanics_pend")values.angle=Math.max(-values.amplitude,Math.min(values.angle,values.amplitude));
  return values;
}
export function handlePatch(o,key,start,p,shift){
  const m=modelFor(o),obj={...o,...settingsFor(o)};
  const h=m.handles(obj).find(v=>v.key===key);
  if(!h)return {};
  const target={x:h.x+p.x-start.x,y:h.y+p.y-start.y};
  if(o.kind==="mechanics_flight" && obj.flightMarks && ["start","end","height"].includes(key))
    return flight.editArc(obj,key,target,shift);
  const patch=m.drag(obj,key,target,shift);
  if(o.kind==="mechanics_wheelset")return patch;
  return settingsFor({...obj,...patch});
}
export function keyboardPatch(o,key,code,shift){
  const m=modelFor(o),h=m.handles({...o,...settingsFor(o)}).find(v=>v.key===key);
  if(!h||!code.startsWith("Arrow"))return {};
  const step=Math.min(o.w,o.h)*(shift?.06:.015);
  return handlePatch(o,key,h,{x:h.x+step*((code==="ArrowRight")-(code==="ArrowLeft")),
    y:h.y+step*((code==="ArrowDown")-(code==="ArrowUp"))},false);
}

export function displayHandles(o){
  const m=modelFor(o),items=m.handles({...o,...settingsFor(o)});
  if(o.kind!=="mechanics_flight")return items;
  const balls=items.filter(h=>h.key.startsWith("body")),unit=o.flightArc?.unit??Math.min(o.w/96,o.h/64);
  const ends=items.filter(h=>h.key==="start"||h.key==="end");
  return items.map(h=>{
    if(h.index!=null||balls.includes(h))return h;
    const near=balls.filter(b=>Math.hypot(h.x-b.x,h.y-b.y)<=Math.max(5*unit,(b.radius||0)+2*unit));
    if(h.key==="height" && ends.some(e=>Math.hypot(e.x-h.x,e.y-h.y)<5*unit))
      return {...h,y:h.y+Math.max(6*unit,...near.map(b=>(b.radius||0)+3*unit)),anchorY:h.y};
    if(!near.length)return h;
    const offset=Math.max(6*unit,...near.map(b=>(b.radius||0)+3*unit));
    return {...h,y:h.y+(h.key==="height"?offset:-offset),anchorY:h.y};
  });
}
