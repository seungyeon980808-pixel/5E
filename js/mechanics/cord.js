import { grayHex, SVG_NS } from "../render/core.js?v=1.7.0-four-session-integration";

export const defaults = {
  leftPlate:false, axisGap: 46, axisDepth: 19, cordAngle: 0, cordScale: 100,
  leftLength: 22, rightLength: 16, ceiling: true,
};

export const fields = [
  {key:"leftPlate",label:"왼쪽 받침판"},
  { key: "axisGap", label: "축 수평 간격", min: 16, max: 60 },
  { key: "axisDepth", label: "천장에서 축 중점까지", min: 6, max: 23 },
  { key: "cordAngle", label: "두 축의 기울기 (°)", min: -10, max: 10 },
  { key: "cordScale", label: "배율 (%)", min: 40, max: 102 },
  { key: "leftLength", label: "왼쪽 실 길이", min: 8, max: 23 },
  { key: "rightLength", label: "오른쪽 실 길이", min: 8, max: 23 },
  { key: "ceiling", label: "천장과 지지대" },
];

const rad = Math.PI / 180;
const limit = (f, v) => Math.max(f.min, Math.min(f.max, v));

// All points share the editor's unrotated coordinate system.
export function geometry(o) {
  const a = { ...defaults };
  for (const f of fields) {
    if (f.min != null && Number.isFinite(o[f.key])) a[f.key] = limit(f, o[f.key]);
  }
  const s = Math.min(o.w / 96, o.h / 64) * a.cordScale / 100;
  const cx = o.x + o.w / 2, top = o.y + o.h / 2 - 29 * s;
  const mid = { x: cx, y: top + Math.max(a.axisDepth,5.8+a.axisGap/2*Math.abs(Math.tan(a.cordAngle*rad))) * s };
  const half = a.axisGap * s / 2, r = 5 * s, angle = a.cordAngle * rad;
  // Equal radii give both contact points the same upward unit normal.
  function side(sign, length) {
    const x = cx + sign * half, y = mid.y - sign * half * Math.tan(angle);
    const outer = { x: x + sign * r, y };
    const end = { x: outer.x, y: y + length * s };
    return {
      axis: { x, y }, outer, end,
      touch: { x: x - r * Math.sin(angle), y: y - r * Math.cos(angle) },
      body: { x: end.x, y: end.y + (sign<0 && o.leftPlate?1.5:4) * s },
    };
  }
  const left = side(-1, a.leftLength), right = side(1, a.rightLength);
  const segments = [[left.end, left.outer], [left.touch, right.touch], [right.outer, right.end]];
  return { s, r, top, mid, left, right, segments };
}

export function handles(o) {
  const { left, right, mid } = geometry(o);
  return [
    { key: "body", label: "왼쪽 상자", ...left.body },
    { key: "rightBody", label: "오른쪽 상자", ...right.body },
    { key: "gap", label: "축 간격", ...left.axis },
    { key: "depth", label: "두 축 높이", ...mid },
    { key: "angle", label: "두 축의 기울기", ...right.axis },
  ];
}

export function drag(o, key, p) {
  const { left, right, top, mid, s } = geometry(o);
  function patch(name, value) {
    const f = fields.find(item => item.key === name);
    return { [name]: limit(f, Math.round(value)) };
  }
  switch (key) {
    case "body": return patch("leftLength", (p.y - left.axis.y) / s - (o.leftPlate?1.5:4));
    case "rightBody": return patch("rightLength", (p.y - right.axis.y) / s - 4);
    case "gap": return patch("axisGap", 2 * (mid.x - p.x) / s);
    case "depth": return patch("axisDepth", (p.y - top) / s);
    case "angle": return patch("cordAngle", Math.atan2(mid.y - p.y, right.axis.x - mid.x) / rad);
    default: return {};
  }
}

export function draw(g, o) {
  const { left, right, top, r, s } = geometry(o);
  const ink = grayHex(o.strokeLevel ?? 0);
  function add(tag, attrs, parent = layer) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    parent.appendChild(el);
    return el;
  }
  const layer = add("g", { stroke: ink, "stroke-width": o.strokeWidth ?? 0.3 * s,
    "stroke-linecap": "round", fill: "white" }, g);
  if (o.ceiling ?? defaults.ceiling) {
    add("line", { x1: left.axis.x - 10*s, x2: right.axis.x + 10*s, y1: top, y2: top });
  }
  for (const { axis: { x, y }, end } of [left, right]) {
    add("circle", { cx: x, cy: y, r,fill:"#ddd" });
    add("circle", { cx: x, cy: y, r: 0.78*r, fill: "white" });
    if (o.ceiling ?? defaults.ceiling) add("path",{d:`M${x-1.4*s} ${top} V${y} a${1.4*s} ${1.4*s} 0 0 0 ${2.8*s} 0 V${top}Z`});
    add("circle", { cx: x, cy: y, r: s, fill: ink });
    const plate=o.leftPlate && end===left.end;
    add("rect", { x: end.x - (plate?7:5)*s, y: end.y, width: (plate?14:10)*s, height: (plate?3:8)*s,fill:"#ccc" });
  }
  const xy = p => p.x + " " + p.y;
  const arc = p => "A" + r + " " + r + " 0 0 1 " + xy(p);
  add("path", { fill: "none",
    d: `M${xy(left.end)} L${xy(left.outer)} ${arc(left.touch)} L${xy(right.touch)} ${arc(right.outer)} L${xy(right.end)}` });
}
