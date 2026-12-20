import { renderSpring } from "../render/spring.js?v=1.7.0-four-session-integration";
import { grayHex, SVG_NS } from "../render/core.js?v=1.7.0-four-session-integration";

// Dimensions are in the 96 × 64 design frame. The pan fixes the lower contact.
export const defaults = {
  turns: 5, coilWidth: 6.2, springLength: 13, leadLength: 3.9,
  upperMass: true, lowerMass: true, ceiling: true, scale: true,
  horizontal: false, coilAngle: 0, coilZoom: 100,
};

export const fields = [
  { key: "turns", label: "감은 수", min: 2, max: 12, step: 1 },
  { key: "coilWidth", label: "용수철 폭", min: 2, max: 16, step: 0.1 },
  { key: "springLength", label: "두 끝 사이 길이", min: 7, max: 22, step: 0.1 },
  { key: "leadLength", label: "양끝 직선부", min: 0, max: 5, step: 0.1 },
  { key: "upperMass", label: "위쪽 추" },
  { key: "lowerMass", label: "아래쪽 추" },
  { key: "ceiling", label: "천장과 실" },
  { key: "scale", label: "저울" },
  { key: "horizontal", label: "수평 배치" },
  { key: "coilAngle", label: "배치 각도 (°)", min: -180, max: 180, step: 1 },
  { key: "coilZoom", label: "배율 (%)", min: 40, max: 150, step: 1 },
];

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const bottom = 36;
const massHeight = 11;

const wall = -34;
const boxHalf = 9;
// The horizontal scene has more travel for the same length slider.
const travel = 2.4;

function layout(o) {
  const a = { ...defaults, ...o };
  for (const { key, min, max } of fields) {
    if (min != null) a[key] = clamp(a[key], min, max);
  }
  a.turns = Math.round(a.turns);
  const angle = a.coilAngle * Math.PI / 180;
  const c = Math.cos(angle), sn = Math.sin(angle);
  const u = Math.abs(c), v = Math.abs(sn);
  const [rx, ry] = a.horizontal ? [42, 16] : [26, 31];
  const base = Math.min(o.w / 96, o.h / 64);
  const s = base * Math.min(a.coilZoom / 100, 47 / (rx*u + ry*v), 31 / (rx*v + ry*u));
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const offset = a.horizontal ? 0 : 32;
  const at = (x, y) => ({
    x: cx + s * (x*c - (y-offset)*sn),
    y: cy + s * (x*sn + (y-offset)*c),
  });
  const local = p => ({
    x: ((p.x-cx)*c + (p.y-cy)*sn) / s,
    y: ((p.y-cy)*c - (p.x-cx)*sn) / s + offset,
  });
  const length = a.springLength * (a.horizontal ? travel : 1);
  const top = bottom - length, face = wall + length;
  const lead = Math.min(a.leadLength, length * 0.4, (length - a.turns * 0.5) / 2);
  const p1 = a.horizontal ? { x: wall, y: 0 } : { x: 0, y: top };
  const p2 = a.horizontal ? { x: face, y: 0 } : { x: 0, y: bottom };
  const body = a.horizontal ? at(face + boxHalf, 0) : at(0, top - (a.upperMass ? massHeight / 2 : 0));
  return { ...a, s, cx, cy, offset, at, local, length, top, lead, p1, p2, body };
}

export function geometry(o) {
  const { at, p1, p2, body } = layout(o);
  return { p1: at(p1.x, p1.y), p2: at(p2.x, p2.y), body };
}

export function draw(g, o) {
  const a = layout(o);
  const { s, cx, cy, top, lead, turns, coilWidth } = a;
  const sw = (o.strokeWidth ?? 0.25) / s;
  const ink = grayHex(o.strokeLevel ?? 0);
  function add(tag, attrs, parent = root) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }
  const root = add("g", {
    transform: `translate(${cx} ${cy}) rotate(${-a.coilAngle}) scale(${s}) translate(0 ${-a.offset})`,
    stroke: ink, "stroke-width": sw, "stroke-linejoin": "round", fill: "white",
  }, g);
  const rect = (x, y, width, height, rx = 0, fill = "white") =>
    add("rect", { x, y, width, height, rx, fill });
  const line = (x1, y1, x2, y2) => add("line", { x1, y1, x2, y2 });

  function drawSpring() {
    const pitch = (a.length - 2 * lead) / (turns + 0.5);
    root.appendChild(renderSpring({
      p1: a.p1, p2: a.p2,
      turns, radius: coilWidth / 2, leadLength: lead,
      tilt: Math.min(0.3, 0.82 * pitch / coilWidth),
      strokeLevel: o.strokeLevel ?? 0, strokeWidth: Math.min(sw, pitch * 0.21),
    }));
  }

  if (a.horizontal) {
    const floor = boxHalf;
    rect(-38, -16, 4, floor + 16, 0, "#ddd").setAttribute("stroke", "none");
    rect(-38, floor, 80, 2, 0, "#ddd").setAttribute("stroke", "none");
    line(wall, -16, wall, floor);
    line(-38, floor, 42, floor);
    drawSpring();
    rect(a.p2.x, -boxHalf, 2 * boxHalf, 2 * boxHalf, 0, "#eee");
    return;
  }

  if (a.ceiling) {
    line(-21, 1, 21, 1);
    line(0, 1, 0, a.upperMass ? top - massHeight : top);
  }
  if (a.scale) {
    const pan = a.lowerMass ? bottom + massHeight : bottom;
    line(-26, pan + 15, 26, pan + 15);
    for (const x of [-18, 11]) rect(x, pan + 13, 7, 2);
    rect(-17, pan, 34, 2, 0, "#c8c8c8");
    rect(-22, pan + 2, 44, 11, 1.5).setAttribute("stroke-width",sw*1.2);
    rect(-16.5, pan + 3.5, 19, 8, 1, "#ddd");
    rect(-16, pan + 4, 18, 7, 0.7);
    rect(2.5, pan + 3.5, 14, 8, 0.8, "#e5e5e5");
    for (const x of [6, 9.5, 13]) add("circle", { cx: x, cy: pan + 7.5, r: 1.15 });
  }
  const rightAngle=(y,sign,size)=>{
    if(size>sw*2)add("path",{d:"M0 "+(y+sign*size)+" h"+size+" V"+y,fill:"none","stroke-width":sw*.85});
  };
  if(a.ceiling)rightAngle(1,1,Math.min(2,(top-(a.upperMass?massHeight:0)-1)*.72));
  if(a.upperMass)rightAngle(top,1,Math.min(2,lead*.75));
  if(a.lowerMass)rightAngle(bottom,-1,Math.min(2,lead*.75));
  drawSpring();
  if (a.upperMass) rect(-9, top - massHeight, 18, massHeight);
  if (a.lowerMass) rect(-9, bottom, 18, massHeight);
}

export function handles(o) {
  const { at, body, horizontal, top, upperMass, coilWidth, lead, length } = layout(o);
  return [
    { key: "body", label: horizontal ? "상자 이동" : upperMass ? "위쪽 추" : "위 끝", ...body },
    { key: "width", label: "용수철 폭", ...(horizontal
      ? at(wall + length / 2, -coilWidth / 2) : at(coilWidth / 2, (top + bottom) / 2)) },
    { key: "lead", label: "양끝 직선부", ...(horizontal ? at(wall + lead, 0) : at(0, top + lead)) },
  ];
}

export function drag(o, key, p) {
  const { local, horizontal, top, upperMass, lead } = layout(o);
  const { x, y } = local(p);
  const patch = (name, value) => {
    const { min, max } = fields.find(f => f.key === name);
    const v = clamp(Math.round(value * 10) / 10, min, max);
    return v === (o[name] ?? defaults[name]) ? {} : { [name]: v };
  };
  if (key === "body") return patch("springLength", horizontal
    ? (x - wall - boxHalf) / travel : bottom - y - (upperMass ? massHeight / 2 : 0));
  if (key === "width") return patch("coilWidth", 2 * (horizontal ? -y : x));
  const distance = horizontal ? x - wall : y - top;
  if (key === "lead" && Math.abs(distance - lead) > 1e-7) return patch("leadLength", distance);
  return {};
}
