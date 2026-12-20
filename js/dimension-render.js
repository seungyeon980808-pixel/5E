import { dimensionDash, extensionDash } from './mark-stroke.js?v=1.7.0-four-session-integration';
// 신형 M 치수선 전용. 측정점과 모든 길이는 mm, 각도는 도 단위다.
import { SVG_NS, grayHex, makeArrowHead, markHeadOptions } from './render/core.js?v=1.7.0-four-session-integration';
import { dimensionLabel } from './dimension-label.js?v=1.7.0-four-session-integration';

const num = (v, fallback) => Number.isFinite(v) ? v : fallback;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const node = (tag, attrs = {}) => {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
};
const plus = (a, b, k = 1) => ({ x: a.x + k * b.x, y: a.y + k * b.y });
const unit = p => { const l = Math.hypot(p.x, p.y); return l ? { x: p.x / l, y: p.y / l } : { x: 1, y: 0 }; };
const dot = (a, b) => a.x * b.x + a.y * b.y;

function layout(obj) {
  const g = node('g', { 'data-dimension-version': 2 });
  if (obj.id) g.dataset.id = obj.id;
  const bounds = [];
  const extensionPoints = [];
  const p1 = { x: num(obj.p1?.x, 0), y: num(obj.p1?.y, 0) };
  const p2 = { x: num(obj.p2?.x, p1.x), y: num(obj.p2?.y, p1.y) };
  const delta = plus(p2, p1, -1), length = Math.hypot(delta.x, delta.y);
  const u = unit(delta), n = { x: -u.y, y: u.x };
  const sw = Math.max(0, num(obj.strokeWidth, .15)), color = grayHex(obj.strokeLevel);
  const kind = obj.dimKind || 'auto';
  const offset = num(obj.dimOffset, 0), bend = num(obj.dimBend, 0);
  const a = plus(p1, n, offset), b = plus(p2, n, offset);
  // Quadratic control displacement is twice the actual midpoint displacement.
  const c = plus(plus(a, delta, .5), n, 2 * bend);
  const at = t => ({ x: (1-t)**2*a.x + 2*t*(1-t)*c.x + t*t*b.x,
    y: (1-t)**2*a.y + 2*t*(1-t)*c.y + t*t*b.y });
  const derivative = t => ({ x: 2*((1-t)*(c.x-a.x)+t*(b.x-c.x)), y: 2*((1-t)*(c.y-a.y)+t*(b.y-c.y)) });
  const include = (p, margin = 0) => {
    bounds.push({ x: p.x-margin, y: p.y-margin }, { x: p.x+margin, y: p.y+margin });
  };
  include(p1); include(p2);
  const line = (from, to, width = sw, dash = false, role = 'shaft') => {
    const el = node('line', { x1: from.x, y1: from.y, x2: to.x, y2: to.y,
      stroke: color, 'stroke-width': width, 'data-dimension-part': role });
    if (dash) el.setAttribute('stroke-dasharray', dash === true ? '1 .6' : dash);
    g.appendChild(el); include(from, width/2); include(to, width/2);
    if (role === 'extension') extensionPoints.push(from, to);
  };
  const dashed = dimensionDash(obj);
  const path = (lo, hi) => {
    if (hi-lo < 1e-9) return;
    const start = at(lo), end = at(hi), control = plus(start, derivative(lo), (hi-lo)/2);
    const el = node('path', { d: `M ${start.x} ${start.y} Q ${control.x} ${control.y} ${end.x} ${end.y}`,
      fill: 'none', stroke: color, 'stroke-width': sw, 'data-dimension-part': 'shaft' });
    if (dashed) el.setAttribute('stroke-dasharray', dashed);
    g.appendChild(el);
    // The control hull contains the full curve, including unsampled extrema.
    for (const p of [start, control, end]) include(p, sw/2);
  };
  // Keep the inner heads separate even when the gap is narrower than two heads.
  const innerShort = kind === 'tinyInside';
  const requested = sw * Math.max(0, num(obj.arrowLenMul, 10.68));
  const headLength = innerShort ? Math.min(requested, length * .45) : requested;
  const headRatio = sw > 0 ? headLength / sw : 0;
  const opts = markHeadOptions({arrowShape:'exam',dimNotch:.13,...obj,arrowLenMul:headRatio});
  const heads = obj.dimHeads ?? (kind === 'curve' ? 'none' : kind === 'radius' ? 'end' : 'both');
  const head = (tip, direction) => {
    const el = makeArrowHead(tip.x, tip.y, direction.x, direction.y, sw, color, opts);
    const world = el.getAttribute('points').trim().split(/\s+/).map(pair => {
      const [x,y] = pair.split(',').map(Number);
      return {x,y};
    });
    el.setAttribute('data-dimension-part', 'head');
    g.appendChild(el); world.forEach(p => include(p));
  };
  const cap = (t, settings) => {
    const s = settings || {}, center = at(t), angle = num(s.angle, 0)*Math.PI/180;
    const direction = { x: n.x*Math.cos(angle)-n.y*Math.sin(angle), y: n.x*Math.sin(angle)+n.y*Math.cos(angle) };
    const before = Math.max(0, num(s.before, 2.2)), after = Math.max(0, num(s.after, 2.2));
    const width = Math.max(0, num(s.width, .15));
    const style = s.style ?? (kind === 'tiny' ? 'dash' : 'solid');
    const dash = extensionDash({...s, style});
    if (style === 'mixed') {
      line(plus(center,direction,-before), center, width, false, 'extension');
      line(center, plus(center,direction,after), width, dash, 'extension');
    } else line(plus(center,direction,-before), plus(center,direction,after), width, dash, 'extension');
  };
  const variant = obj.dimensionVariant ?? 'bothBars';
  const endSettings = obj.dimSync === false ? obj.dimEnd : obj.dimStart;
  if (variant === 'bothBars' || variant === 'leftBar') cap(0, obj.dimStart);
  if (variant === 'bothBars' || variant === 'rightBar') cap(1, endSettings);
  const split = clamp(num(obj.dimSplit,.65), .001, .999);
  if (kind === 'chain' && variant !== 'basic') cap(split, obj.dimStart);
  const intervals = kind === 'chain' ? [[0,split],[split,1]] : [[0,1]];
  const labels = [];
  const gap = Math.max(0, num(obj.dimGap,.9));
  intervals.forEach(([lo,hi], index) => {
    const start = at(lo), end = at(hi), segLength = length*(hi-lo);
    let text = index ? (obj.dimLabel2 ?? 'L') : (obj.dimensionLabel ?? 'L');
    if (obj.dimMeasure) text = String(Math.round(segLength*100)/100);
    if (kind === 'radius') text = `R${text}`;
    if (kind === 'diameter') text = `Ø${text}`;
    const label = dimensionLabel(obj, String(text));
    const t = lo+(hi-lo)*clamp(num(obj.dimTextAt,.5),0,1);
    const tangent = unit(derivative(t));
    let angle = obj.dimTextRotate ? Math.atan2(tangent.y,tangent.x) : 0;
    if (angle > Math.PI/2) angle -= Math.PI;
    if (angle < -Math.PI/2) angle += Math.PI;
    const lx = { x: Math.cos(angle), y: Math.sin(angle) }, ly = { x: -lx.y, y: lx.x };
    const along = Math.abs(dot(u,lx))*label.w/2 + Math.abs(dot(u,ly))*label.h/2;
    const across = Math.abs(dot(n,lx))*label.w/2 + Math.abs(dot(n,ly))*label.h/2;
    const count = (heads === 'both' ? 2 : heads === 'none' ? 0 : 1);
    const short = innerShort || segLength < along*2+gap*2+count*headLength || kind === 'tiny';
    const outside = !innerShort && (short || kind === 'outsideHeads');
    const externalText = short || kind === 'outsideText';
    const tail = Math.max(num(obj.dimTail,3), headLength);
    // 짧은 치수의 수치는 끝 너머가 아닌 두 보조선 중앙의 옆에 둔다.
    // -n 방향은 위→아래로 그린 수직 치수에서 오른쪽이다.
    let center = short ? at(t) : externalText ? plus(end,u,(outside ? tail : 0)+gap+along) : at(t);
    const pos = obj.dimTextPos ?? 'auto';
    const autoBelow = innerShort && (Math.abs(u.x) >= Math.abs(u.y) ? u.x > 0 : u.y < 0);
    const side = pos === 'below' || (pos === 'auto' && autoBelow) ? 1 : -1;
    const capClearance = short ? Math.max(0,...extensionPoints.map(p => side*dot(plus(p,center,-1),n))) : 0;
    center = plus(center,n,num(obj.dimTextShift,0)+(short ? side*(across+gap+capClearance) : pos === 'above' ? -across-gap : pos === 'below' ? across+gap : 0));
    const box = { center, lx, ly, hw: label.w/2+gap, hh: label.h/2+gap };
    const wrapper = node('g', { transform: `translate(${center.x} ${center.y}) rotate(${angle*180/Math.PI})`, 'data-dimension-part': 'label' });
    wrapper.appendChild(label.el); labels.push(wrapper);
    for (const x of [-label.w/2,label.w/2]) for (const y of [-label.h/2,label.h/2]) include(plus(plus(center,lx,x),ly,y));
    if (innerShort) path(lo,hi);
    else if (!short) {
      // Intersect the exact quadratic with the padded, rotated label rectangle.
      const cuts = [lo,hi];
      for (const [axis,half] of [[box.lx,box.hw],[box.ly,box.hh]]) {
        const A = dot(plus(plus(a,c,-2),b),axis), B = 2*dot(plus(c,a,-1),axis);
        for (const sign of [-1,1]) {
          const C = dot(plus(a,box.center,-1),axis)-sign*half;
          if (Math.abs(A)<1e-12) { if (Math.abs(B)>1e-12) cuts.push(-C/B); }
          else { const d = B*B-4*A*C; if (d>=0) cuts.push((-B-Math.sqrt(d))/(2*A),(-B+Math.sqrt(d))/(2*A)); }
        }
      }
      const sorted = cuts.filter(t => t>=lo && t<=hi).sort((x,y)=>x-y);
      for (let i=1;i<sorted.length;i++) {
        const rel = plus(at((sorted[i-1]+sorted[i])/2),box.center,-1);
        if (Math.abs(dot(rel,lx)) >= box.hw-1e-9 || Math.abs(dot(rel,ly)) >= box.hh-1e-9) path(sorted[i-1],sorted[i]);
      }
    }
    for (const [point,t0,isStart] of [[start,lo,true],[end,hi,false]]) {
      if (!(heads === 'both' || heads === (isStart ? 'start' : 'end'))) continue;
      const inward = plus({x:0,y:0},unit(derivative(t0)),isStart ? 1 : -1);
      if (outside) line(plus(point,inward,-tail),point,sw,dashed,'tail');
      head(point,plus({x:0,y:0},inward,outside ? 1 : -1));
    }
  });
  labels.forEach(label => g.appendChild(label));
  return { g, bounds };
}

export function renderDimension(obj) { return layout(obj).g; }
export function dimensionBoundsPoints(obj) { return layout(obj).bounds; }
