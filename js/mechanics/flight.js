import {markGeometry, markHandles, drawMarks} from "./flight-marks.js?v=1.7.0-four-session-integration";
// Local distances use a 96 × 64 frame. t is elapsed time / flight time.
export const defaults = {
  startX: 8, startY: 52, endX: 88, endY: 52, height: 20,
  t: 0, intervals: 6, ghosts: false, velocity: true, components: false, ground: true, snapCircles: true, peakMark: true, launchAngle: true, ballRadius: 2
};

export const fields = [
  { key: 'startX', label: '시작 가로', min: 3, max: 44, step: .5 },
  { key: 'startY', label: '시작 세로', min: 12, max: 60, step: .5 },
  { key: 'endX', label: '끝 가로', min: 52, max: 93, step: .5 },
  { key: 'endY', label: '끝 세로', min: 12, max: 60, step: .5 },
  { key: 'height', label: '높은 쪽 기준 최고 높이', min: 1, max: 57, step: .5 },
  { key: 't', label: '비행 시간 비율', min: 0, max: 1, step: .01 },
  { key: 'intervals', label: '시간 분할 수', min: 2, max: 12, step: 1 },
  { key: 'ghosts', label: '등시간 잔상' },
  { key: 'velocity', label: '속도' },
  { key: 'components', label: '속도 성분' },
  { key: 'ballRadius', label: '물체 반지름', min: .7, max: 3.5, step: .1 },
  { key: 'snapCircles', label: '외부 원 중심 붙이기' },
  { key: 'peakMark', label: '최고점 표식' },
  { key: 'launchAngle', label: '발사각 표시' },
  { key: 'ground', label: '수평면' }
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, hi));

// Free paths use the visible arc as their frame. The normalized endpoint
// drops survive generic W/H edits. Marker size stays in drawing units.
export function arcFrame(start, end, rise, unit=1, original=null) {
  const w=Math.max(.01,Math.abs(end.x-start.x));
  const h=Math.max(.3, Math.abs(start.y-end.y)+Math.max(0,rise));
  const top=Math.max(start.y,end.y)-h;
  let x=Math.min(start.x,end.x), y=top;
  if(original?.rotation){
    // Changing the pivot must not move the fixed endpoint in world space.
    const angle=original.rotation*Math.PI/180, co=Math.cos(angle), si=Math.sin(angle);
    const dx=x+w/2-original.x-original.w/2, dy=y+h/2-original.y-original.h/2;
    x+=(co-1)*dx-si*dy;
    y+=si*dx+(co-1)*dy;
  }
  return {x,y,w,h,lockAspect:false,flightArc:{
    backward:end.x<start.x, from:(start.y-top)/h, to:(end.y-top)/h, unit
  }};
}

function curve(o) {
  if(o.flightArc){
    const {backward,from,to,unit}=o.flightArc;
    const l=Math.sqrt(Math.max(0,from)), r=Math.sqrt(Math.max(0,to));
    const u=l/(l+r), a=o.h*(l+r)**2;
    const x=backward?o.x+o.w:o.x, dx=backward?-o.w:o.w;
    const at=t=>({x:x+dx*t,y:o.y+a*(t-u)**2});
    return {sx:unit,sy:unit,dx,u,a,at};
  }
  const sx = o.w / 96, sy = o.h / 64;
  const x = o.x + sx * o.startX, dx = sx * (o.endX - o.startX);
  const top = Math.max(3, Math.min(o.startY, o.endY) - o.height);
  const y = o.y + sy * top;
  // y = y_min + a(t-u)^2. Solve the two endpoint conditions.
  const l = Math.sqrt(o.startY - top), r = Math.sqrt(o.endY - top);
  const u = l / (l + r), a = sy * (l + r) ** 2;
  const at = t => ({ x: x + dx * t, y: y + a * (t - u) ** 2 });
  return { sx, sy, dx, u, a, at };
}

export function point(o, t) {
  return curve(o).at(clamp(t, 0, 1));
}

// Closest time on the finite arc. Split the cubic distance derivative
// at its extrema so both arms are considered even below a steep arc.
export function project(o, p) {
  const { dx, u, a, at } = curve(o);
  const peak = at(u);
  const b = dx ** 2 + 2 * a * (peak.y - p.y);
  const slope = t => dx * (peak.x - p.x) + (t - u) * (b + 2 * a ** 2 * (t - u) ** 2);
  const d = Math.sqrt(Math.max(0, -b / (6 * a ** 2)));
  const cuts = [0, clamp(u - d, 0, 1), clamp(u + d, 0, 1), 1];
  const candidates = [0, 1];
  for (let i = 1; i < cuts.length; i++) {
    let lo = cuts[i - 1], hi = cuts[i];
    if (slope(lo) > 0 || slope(hi) < 0 || hi <= lo) continue;
    for (let j = 0; j < 48; j++) {
      const mid = (lo + hi) / 2;
      if (slope(mid) < 0) lo = mid;
      else hi = mid;
    }
    candidates.push((lo + hi) / 2);
  }
  const distance = t => Math.hypot(at(t).x - p.x, at(t).y - p.y);
  return candidates.reduce((best, t) => distance(t) < distance(best) ? t : best);
}

export function handles(o) {
  const c = curve(o), { at, u } = c;
  return [
    { key: 'start', label: '시작점', ...at(0) },
    { key: 'end', label: '끝점', ...at(1) },
    { key: 'height', label: '최고점', ...at(u) },
    ...(o.flightMarks ? markHandles(o, c) : [{ key: 'body', label: '물체 중심', ...at(o.t) }])
  ];
}

export function editArc(o,key,p,shift=false) {
  const {at,u,sx,sy}=curve(o);
  const start=at(0), end=at(1), peak=at(u);
  const rise=Math.min(start.y,end.y)-peak.y;
  if(key==="start"||key==="end"){
    const moving=key==="start"?start:end, fixed=key==="start"?end:start;
    moving.x=p.x;
    moving.y=shift?fixed.y:p.y;
    if(Math.abs(moving.x-fixed.x)<.01) moving.x=fixed.x+(moving.x<fixed.x?-.01:.01);
  }
  return arcFrame(start,end,key==="height"?Math.min(start.y,end.y)-p.y:rise,Math.min(sx,sy),o);
}

export function riseOf(o){
  const {at,u}=curve(o);
  return Math.min(at(0).y,at(1).y)-at(u).y;
}

export function setRise(o,height){
  const {at}=curve(o);
  return editArc(o,"height",{y:Math.min(at(0).y,at(1).y)-height});
}

export function peakTime(o) {
  return curve(o).u;
}

// Use the same local geometry for picking and for the first click on a part.
export function flightPartAt(o, p, margin) {
  const c = curve(o);
  for (let index = o.flightMarks.length - 1; index >= 0; --index) {
    const m = o.flightMarks[index], g = markGeometry(c,m);
    if (Math.hypot(p.x-g.p.x,p.y-g.p.y) <= g.radius + margin) return {part:"body",index};
    if (!m.velocity) continue;
    const dx=p.x-g.tail.x, dy=p.y-g.tail.y;
    const along=(dx*g.x+dy*g.y)/g.unit, side=Math.abs(dx*g.y-dy*g.x)/g.unit;
    const head=Math.max(0,Math.min(m.head,m.length-along/g.unit));
    if (along>=-margin && along<=m.length*g.unit+margin &&
        side<=margin+g.unit*(along>=(m.length-m.head)*g.unit?head*.32:m.weight/2))
      return {part:"arrow",index};
  }
  const nearest=c.at(project(o,p));
  return Math.hypot(p.x-nearest.x,p.y-nearest.y)<=margin ? {part:"path",index:0} : null;
}

export function hit(o,p,margin) {
  return !!flightPartAt(o,p,margin);
}

export function bounds(o) {
  const c=curve(o);
  let x=Infinity, y=Infinity, right=-Infinity, bottom=-Infinity;
  function include(p,r) {
    x=Math.min(x,p.x-r); y=Math.min(y,p.y-r);
    right=Math.max(right,p.x+r); bottom=Math.max(bottom,p.y+r);
  }
  for(const t of [0,c.u,1]) include(c.at(t),(o.strokeWidth??.25)*.46);
  for (const m of o.flightMarks) {
    const g=markGeometry(c,m);
    include(g.p,g.radius+(o.strokeWidth??.25)/2);
    if (m.velocity) for (const pt of [g.tip,g.left,g.right,g.tail]) include(pt,g.unit*m.weight/2);
  }
  return {x,y,w:right-x,h:bottom-y};
}

export function drag(o, key, p) {
  const [field, index="0"] = key.split(":");
  if (o.flightMarks && ["body","shaft","length"].includes(field)) {
    const m=o.flightMarks[index];
    if (!m) return {};
    const g=markGeometry(curve(o),m);
    // Preserve where the shaft was grabbed. Only the tip resizes a vector.
    const target=field==="shaft" ? {x:g.p.x+(p.x-g.middle.x),y:g.p.y+(p.y-g.middle.y)} : p;
    const update=field==="length"
      ? {length:m.length+((p.x-g.tip.x)*g.x+(p.y-g.tip.y)*g.y)/(g.unit*g.unit)}
      : {t:project(o,target)};
    return {flightMarks:o.flightMarks.map(v=>v===m ? {...v,...update} : v)};
  }
  const { sx, sy } = curve(o);
  const patch = {};
  function set(k, v) {
    const { min, max } = fields.find(f => f.key === k);
    const next = clamp(v, min, max);
    if (Math.abs(next - o[k]) > 1e-10) patch[k] = next;
  }
  const y = (p.y - o.y) / sy;
  if (key === 'body') set('t', project(o, p));
  if (key === 'height' && Math.abs(y - Math.max(3, Math.min(o.startY, o.endY) - o.height)) > 1e-10) set('height', Math.min(o.startY, o.endY) - Math.max(3, y));
  if (key === 'start' || key === 'end') {
    set(key + 'X', (p.x - o.x) / sx);
    set(key + 'Y', y);
    if (key + 'Y' in patch) set('height', Math.min(o.height, Math.min(patch.startY ?? o.startY, patch.endY ?? o.endY) - 3));
  }
  return patch;
}

export function draw(g, o) {
  const { at, dx, a, u, sx, sy } = curve(o);
  const s = Math.min(sx, sy), width = o.strokeWidth ?? .3;
  const gray = clamp(Math.round(o.strokeLevel ?? 0), 0, 255);
  const ink = 'rgb(' + [gray, gray, gray].join(',') + ')';
  function add(tag, attrs) {
    const node = g.ownerDocument.createElementNS('http://www.w3.org/2000/svg', tag);
    const style = { fill: 'none', stroke: ink, 'stroke-width': width, 'stroke-linecap': 'round' };
    for (const [k, v] of Object.entries({ ...style, ...attrs })) node.setAttribute(k, v);
    g.appendChild(node);
  }
  const xy = p => p.x + ' ' + p.y;
  const line = (p, q, attrs) => add('path', { d: 'M' + xy(p) + ' L' + xy(q), ...attrs });
  const start = at(0), end = at(1), body = at(o.t);
  const radius = (o.ballRadius??2) * s;
  if (o.ground) {
    const y = Math.max(start.y, end.y) + radius;
    line({ x: o.x, y }, { x: o.x + o.w, y });
  }
  if(o.launchAngle){
    const theta=Math.atan2(2*a*u,dx),r=Math.min(7*s,dx*.25);
    const q={x:start.x+r*Math.cos(theta),y:start.y-r*Math.sin(theta)};
    line(start,{x:start.x+r*1.4,y:start.y},{'stroke-width':width*.7});
    add('path',{d:'M'+xy(q)+' A'+r+' '+r+' 0 0 1 '+xy({x:start.x+r,y:start.y}),'stroke-width':width*.75});
    const text=g.ownerDocument.createElementNS('http://www.w3.org/2000/svg','text');
    text.setAttribute('x',start.x+r*1.25);text.setAttribute('y',start.y-s*.65);
    text.setAttribute('font-family','Times New Roman, serif');
    text.setAttribute('font-size',4.5*s);text.setAttribute('fill',ink);
    text.textContent=Math.round(theta*180/Math.PI)+'°';g.append(text);
  }
  const control = { x: start.x + dx / 2, y: start.y - a * u };
  add('path', { d: 'M' + xy(start) + ' Q' + xy(control) + ' ' + xy(end),
    'stroke-width': width * .92, 'stroke-dasharray': [1.15 * s, .85 * s].join(' ') });

  if (o.flightMarks) {
    drawMarks(o, curve(o), add, line, xy, ink);
    return;
  }
  // Preserve the original single-body drawing for documents saved before markers.
  const count = Math.round(o.intervals);
  const gap = Math.min(radius, .42 * dx / count);
  for (let i = 0; i <= count; i++) {
    if (!o.ghosts && i !== 0 && i !== count) continue;
    const p = at(i / count), r = o.ghosts ? gap : radius;
    if (Math.hypot(p.x - body.x, p.y - body.y) < radius + r + width) continue;
    add('circle', { cx: p.x, cy: p.y, r, fill: 'white', 'stroke-width': width * .8 });
  }

  // A single time scale preserves constant horizontal speed throughout flight.
  const peak=at(u);
  if(o.peakMark && Math.hypot(peak.x-body.x,peak.y-body.y)>radius+1.2*s)
    add('circle',{cx:peak.x,cy:peak.y,r:1.16*s,fill:ink,stroke:'none'});
  // Keep the velocity direction when its tip approaches the canvas edge.
  const dy=2*a*(o.t-u);
  const scale = Math.min(10*s / Math.max(dx,2*a*Math.max(u,1-u)),
    (o.x+o.w-body.x-s)/dx,
    dy>0?(o.y+o.h-body.y-s)/dy:dy<0?(body.y-o.y-s)/-dy:Infinity);
  const vx = scale * dx, vy = scale * 2 * a * (o.t - u);
  function arrow(x, y, weight) {
    const len = Math.hypot(x, y);
    if (len <= radius + width * 2) return;
    const tip = { x: body.x + x, y: body.y + y };
    const k = Math.min(2.5 * s, (len - radius) * .55) / len;
    const wing = sign => ({ x: tip.x - k * (x + sign * y * .32),
      y: tip.y - k * (y - sign * x * .32) });
    line(body, { x: tip.x - k * x * .8, y: tip.y - k * y * .8 }, { 'stroke-width': weight });
    add('path', { d: 'M' + xy(wing(1)) + ' L' + xy(tip) + ' L' + xy(wing(-1)) + ' Z',
      fill: ink, stroke: 'none' });
  }
  if (o.components) {
    if (!o.velocity || Math.abs(vy) > radius) arrow(vx, 0, width);
    arrow(0, vy, width);
  }
  if (o.velocity) arrow(vx, vy, width * 1.55);
  const launching=o.t===0 && o.ground && start.y>=end.y;
  add('circle', { cx: body.x, cy: body.y, r: radius, fill: launching?'white':ink,
    ...(launching?{'stroke-dasharray':s+' '+.7*s}:{}) });
  if(launching)add('circle',{cx:start.x,cy:start.y+radius,r:radius*.52,fill:ink,stroke:'none'});
}
