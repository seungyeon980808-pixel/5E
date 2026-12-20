// p2_2026_11_06-1. Angles increase counterclockwise from +x.
// Radius is measured in the 96 × 64 design space.
export const defaults = {
  radius: 20, angle: 90, centralAngle: 90, clockwise: false,
  tangent: true, inward: false, showAngle: false, axes: true, labels: true,
};

export const fields = [
  {key:'radius', label:'반지름', min:12, max:21, step:0.1},
  {key:'angle', label:'B 위치각 (°)', min:0, max:359, step:1},
  {key:'centralAngle', label:'B에서 A까지 중심각 (°)', min:30, max:330, step:1},
  {key:'clockwise', label:'시계 방향'},
  {key:'tangent', label:'접선 속도 벡터'},
  {key:'inward', label:'구심 벡터'},
  {key:'showAngle', label:'반지름과 중심각'},
  {key:'axes', label:'좌표축'},
  {key:'labels', label:'기호'},
];

const clamp = (v,min,max) => Math.max(min, Math.min(max,v));
const wrap = a => ((a % 360) + 360) % 360;
function polar(a,r=1) {
  const t = a * Math.PI / 180;
  return [r*Math.cos(t), -r*Math.sin(t)];
}

function geometry(o) {
  const s = Math.min(o.w/96,o.h/64);
  const r = clamp(o.radius,12,21);
  const b = o.angle, a = b + clamp(o.centralAngle,30,330);
  // Keep the radius control away from both moving bodies.
  const radial = [315,225,45,135].find(t =>
    [a,b].every(u => Math.abs(wrap(t-u+180)-180) >= 40));
  return {s,r,a,b,radial,cx:o.x+o.w/2,cy:o.y+o.h/2};
}

export function handles(o) {
  const {s,r,a,b,radial,cx,cy} = geometry(o);
  return [['body','물체 B',b],['arc','물체 A · 중심각',a],['radius','반지름',radial]]
    .map(([key,label,t]) => {
      const [dx,dy] = polar(t,r*s);
      return {key,label,x:cx+dx,y:cy+dy};
    });
}

export function drag(o,key,p) {
  const {s,cx,cy,b} = geometry(o);
  const dx = p.x-cx, dy = cy-p.y, d = Math.hypot(dx,dy);
  if (key === 'radius') return {radius:clamp(Math.round(10*d/s)/10,12,21)};
  if (d < 1e-6) return {};
  const t = Math.atan2(dy,dx)*180/Math.PI;
  if (key === 'body') return {angle:wrap(Math.round(t))};
  if (key === 'arc') {
    const delta = wrap(Math.round(t-b));
    // Preserve the current side at the excluded interval around B.
    return {centralAngle:delta < 30 || delta > 330
      ? (o.centralAngle > 180 ? 330 : 30) : delta};
  }
  return {};
}

export function draw(g,o) {
  const {s,r,a,b,cx,cy} = geometry(o);
  const gray = clamp(Math.round(o.strokeLevel ?? 0),0,255);
  const ink = 'rgb('+gray+','+gray+','+gray+')';
  const sw = (o.strokeWidth ?? 0.28)/s;
  function append(parent,tag,attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
    parent.appendChild(el);
    return el;
  }
  const root = append(g,'g',{
    transform:'translate('+cx+' '+cy+') scale('+s+')',
    fill:'none',stroke:ink,'stroke-width':sw,'stroke-linejoin':'round',
  });
  const add = (tag,attrs) => append(root,tag,attrs);
  const line = ([x1,y1],[x2,y2],attrs={}) => add('line',{x1,y1,x2,y2,...attrs});
  const obstacles = [];
  function arrow([x,y],t,length,axis=false) {
    const [u,v] = polar(t);
    const point = (d,h=0) => [x+u*d-v*h,y+v*d+u*h];
    const head = axis ? 3.3 : 2.6;
    line([x,y],point(length-head*.6),{'stroke-width':sw*(axis?1.12:1.52)});
    add('polygon',{points:[point(length),point(length-head,1.1),
      point(length-head*.74),point(length-head,-1.1)].join(' '),fill:ink,stroke:'none'});
    if (!axis) for (let i=0;i<=length;i+=.5) obstacles.push(point(i));
  }
  if (o.axes) {
    arrow([-29,0],0,58,true);
    arrow([0,29],90,58,true);
  } else add('circle',{cx:0,cy:0,r:.48,fill:ink});
  add('circle',{cx:0,cy:0,r,'stroke-width':sw*1.12,'stroke-dasharray':'1.38 .82'});
  if (o.showAngle) {
    for (const t of [b,a]) line([0,0],polar(t,r),{'stroke-dasharray':'1 .65'});
    const q = r*.34;
    add('path',{d:'M '+polar(b,q)+' A '+q+' '+q+' 0 '+(a-b>180?1:0)+' 0 '+polar(a,q)});
  }
  for (const t of [a,b]) {
    const center = polar(t,r);
    obstacles.push(center);
    if (o.tangent) arrow(center,t+(o.clockwise?-90:90),r*.56);
    if (o.inward) arrow(center,t+180,r*.52);
  }
  for (const t of [a,b]) {
    const [x,y] = polar(t,r);
    add('circle',{cx:x,cy:y,r:1.58,fill:'#d2d2d2'});
    add('circle',{cx:x-.35,cy:y-.4,r:.92,fill:'#f7f7f7',stroke:'none'});
  }
  if (!o.labels) return;

  // Try alternative positions before dropping a crowded coordinate label.
  const used = [];
  function label(text,positions,italic=false) {
    const w = text.length>1 ? 4.5 : 2.15;
    for (const [x,y] of positions) {
      if (Math.abs(y)>29 || (o.axes && (Math.abs(x)<w+.3 || Math.abs(y)<2.7))) continue;
      if (used.some(([u,v,k]) => Math.abs(x-u)<w+k && Math.abs(y-v)<5)) continue;
      if (obstacles.some(([u,v]) => Math.abs(x-u)<w+1.5 && Math.abs(y-v)<3.8)) continue;
      used.push([x,y,w]);
      add('text',{x,y:y+1.55,fill:ink,stroke:'none','font-family':'Times New Roman, serif',
        'font-style':italic?'italic':'normal','font-size':5.2,'text-anchor':'middle'}).textContent=text;
      return;
    }
  }
  if (o.axes) {
    label('x',[[27.5,4.6]],true);
    label('y',[[-3.4,-29]],true);
  }
  for (const [name,t] of [['A',a],['B',b]]) {
    const sign = o.clockwise ? 1 : -1;
    label(name,[10,-10,18,-18,0,26,-26].map(d=>polar(t+sign*d,r+5)));
  }
  if (!o.showAngle) label('O',[[-3.2,3.5],[3.2,3.5]]);
  if (o.axes) {
    label('d',[[r+2.6,3.6],[r+2.6,-3.6]],true);
    label('d',[[-3.9,-r-4],[3.9,-r-4]],true);
    label('−d',[[-r-6.2,4],[-r-6.2,-4]],true);
    label('−d',[[-5.5,r+3.4],[5.5,r+3.4]],true);
  }
}
