// Positions use normalized flight time. All lengths use the 96 × 64 drawing frame.
export const presets = {
  gray: ["연회색 공", "#e5e5e5"], white: ["흰색 공", "#ffffff"],
  clear: ["투명 원", "none"], dashed: ["점선 원", "none"],
  dot: ["위치점", "#000000"], center: ["중심점 원", "#ffffff"]
};
export const limits = {
  t: [0, 1, .01], radius: [.4, 6, .1], length: [4, 32, .1],
  head: [1, 4, .1], weight: [.1, 1, .05]
};
export function mark(kind = "gray", t = 0) {
  return {kind, t, radius: kind === "dot" ? .95 : 2, fill: presets[kind][1],
    dashed: kind === "dashed", center: kind === "center", velocity: false,
    reverse: false, length: 12, head: 2.5, gap: 1, weight: .4};
}
export function normalizeMark(raw) {
  const m = mark(Object.hasOwn(presets, raw?.kind) ? raw.kind : "gray");
  if (!raw) return m;
  for (const [key, [lo, hi]] of Object.entries(limits)) {
    if (Number.isFinite(raw[key])) m[key] = Math.max(lo, Math.min(hi, raw[key]));
  }
  for (const key of ["dashed", "center", "velocity", "reverse"]) {
    if (typeof raw[key] === "boolean") m[key] = raw[key];
  }
  if (raw.fill === "none" || (typeof raw.fill==="string" && /^#[a-f0-9]{6}$/i.test(raw.fill))) m.fill = raw.fill;
  return m;
}

export function markGeometry({at, dx, a, u, sx, sy}, m) {
  const unit = Math.min(sx, sy), p = at(m.t), dy = 2*a*(m.t-u);
  const scale = (m.reverse ? -unit : unit) / Math.hypot(dx, dy);
  const x = dx*scale, y = dy*scale;
  const along = (d, side=0) => ({x:p.x+x*d-y*side, y:p.y+y*d+x*side});
  const start = m.radius + 1, end = start + m.length;
  return {p, unit, x, y, radius:m.radius*unit, tail:along(start), tip:along(end),
    shaft:along(end-m.head*.8), middle:along(start+(m.length-m.head*.8)/2),
    left:along(end-m.head, m.head*.32), right:along(end-m.head, -m.head*.32)};
}

export function drawMarks(o, curve, add, line, xy, ink) {
  for (const m of o.flightMarks) {
    const {unit, tail, tip, shaft, left, right} = markGeometry(curve, m);
    if (!m.velocity) continue;
    line(tail, shaft, {"stroke-width":m.weight*unit, "stroke-linecap":"butt"});
    add("path", {d:"M"+xy(left)+" L"+xy(tip)+" L"+xy(right)+" Z", fill:ink, stroke:"none"});
  }
  for (const m of o.flightMarks) {
    const {p, radius, unit} = markGeometry(curve, m);
    const center = {cx:p.x, cy:p.y};
    add("circle", {...center, r:radius, fill:m.fill,
      ...(m.dashed ? {"stroke-dasharray":[unit, .8*unit].join(" ")} : {})});
    if (m.center) add("circle", {...center, r:Math.min(radius*.46, .9*unit), fill:ink, stroke:"none"});
  }
}

export function markHandles(o, curve) {
  return o.flightMarks.flatMap((m,i) => {
    const {p, tip, middle, tail, shaft, radius} = markGeometry(curve, m);
    const body = {key:i ? "body:"+i : "body", label:"물체 "+(i+1)+" 위치", ...p,
      index:i, value:m.t, radius};
    return m.velocity ? [body,
      {key:"shaft:"+i, label:"공과 화살표 함께 이동", ...middle, index:i, value:m.t, small:true, tail, shaft},
      {key:"length:"+i, label:"화살표 길이", ...tip, index:i, value:m.length, small:true}
    ] : [body];
  });
}
