// Length is measured from the suspension point to the bob center at 96 × 64 mm.
export const defaults = {
  length: 50, angle: 0, amplitude: 36.5,
  leftGhost: true, rightGhost: true, showArc: true, showHeight: true, showFloor: true,
};

export const fields = [
  { key: "length", label: "줄 길이 (기준 mm)", min: 16, max: 55, step: 0.5 },
  { key: "angle", label: "수직선 기준 각도 (°)", min: -52, max: 52, step: 0.5 },
  { key: "amplitude", label: "각진폭 (°)", min: 0, max: 52, step: 0.5 },
  { key: "leftGhost", label: "왼쪽 잔상" },
  { key: "rightGhost", label: "오른쪽 잔상" },
  { key: "showArc", label: "운동 경로" },
  { key: "showHeight", label: "최저점과 높이 차" },
  { key: "showFloor", label: "수평면" },
];

const rad = Math.PI / 180;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function geometry(o) {
  const opts = { ...defaults, ...o };
  const s = Math.min(o.w / 96, o.h / 64);
  const x = o.x + o.w / 2;
  const y = o.y + o.h / 2 - 29 * s;
  const L = clamp(opts.length, 16, 55) * s;
  const A = clamp(opts.amplitude, 0, 52);
  const angle = clamp(opts.angle, -A, A);
  const point = (a, distance = L) => ({
    x: x + distance * Math.sin(a * rad),
    y: y + distance * Math.cos(a * rad),
  });
  return { opts, s, x, y, L, A, angle, point, body: point(angle) };
}

export function draw(g, o) {
  const { opts, s, x, y, L, A, angle, point, body } = geometry(o);
  const sw = o.strokeWidth ?? 0.32;
  const level = clamp(Math.round(o.strokeLevel ?? 0), 0, 255);
  const ink = 'rgb(' + [level, level, level].join(',') + ')';
  const r = Math.min(3 * s, L * 0.1);
  const dash = { "stroke-dasharray": [1.2 * s, 0.74 * s].join(" ") };
  const guide = { ...dash, "stroke-width": sw * 0.86 };
  function add(tag, attrs) {
    const el = (g.ownerDocument || document).createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [key, value] of Object.entries({
      fill: "none", stroke: ink, "stroke-width": sw, ...attrs,
    })) el.setAttribute(key, value);
    g.appendChild(el);
  }
  const line = (x1, y1, x2, y2, style) => add("line", { x1, y1, x2, y2, ...style });
  const circle = (p, radius, style) => add("circle", { cx: p.x, cy: p.y, r: radius, ...style });
  const dot = p => circle(p, r * 0.38, { fill: ink, stroke: "none" });
  const left = point(-A), right = point(A);
  const bottom = y + L;
  const bar = 29 * s;
  add("rect", { x: x - bar, y: y - 1.45*s, width: 2*bar, height: 1.45*s, fill: "#e5e5e5", stroke: "none" });
  line(x - bar, y, x + bar, y, { "stroke-width": sw*1.12 });
  const floor = bottom + r + 2 * s;
  if (opts.showFloor) line(x - 47*s, floor, x + 47*s, floor);
  if (opts.showArc && A > 0) {
    add("path", { d: `M ${left.x} ${left.y} A ${L} ${L} 0 0 0 ${right.x} ${right.y}`, ...guide, "stroke-dasharray": [.68*s,.64*s].join(" ") });
  }

  // Suppress ghost outlines that would intersect the solid bob.
  const clear = p => Math.hypot(p.x - body.x, p.y - body.y) > 2*r + sw;
  const showLeft = opts.leftGhost && clear(left);
  const showRight = opts.rightGhost && clear(right) &&
    (!showLeft || right.x - left.x > 2*r + sw);
  if (opts.showHeight && bottom - left.y > 4*s) {
    const dx = left.x - r - 8*s;
    if (dx > x - 46*s) {
      line(dx - s, left.y, left.x, left.y, guide);
      line(dx - s, bottom, x, bottom, guide);
      line(dx, left.y, dx, bottom, { "stroke-width": sw * 0.7 });
      for (const [tip, h] of [[left.y, 1.8*s], [bottom, -1.8*s]]) {
        add("path", { d: `M ${dx} ${tip} l ${-0.65*s} ${h} h ${1.3*s} Z`, fill: ink, stroke: "none" });
      }
    }
  }
  for (const [p, visible] of [[left, showLeft], [right, showRight]]) {
    if (!visible) continue;
    line(x, y, p.x, p.y, dash);
    circle(p, r, { ...guide, fill: "white" });
    if (p === left) dot(p);
  }
  line(x, y, body.x, body.y, { "stroke-width": sw*1.10 });
  circle(body, r, { fill: "#cecece" });
  dot(body);
}

export function handles(o) {
  const { L, A, angle, point, body } = geometry(o);
  return [
    { key: "body", label: "추 각도", ...body },
    { key: "length", label: "줄 길이", ...point(angle, L * 0.5) },
    { key: "amplitude", label: "각진폭", ...point(A, L * 0.77) },
  ];
}

export function drag(o, key, p) {
  const { x, y, s, A, angle } = geometry(o);
  const dx = p.x - x, dy = p.y - y;
  const distance = Math.hypot(dx, dy);
  if (key === "length") return { length: clamp(2 * distance / s, 16, 55) };
  if (!distance) return {};
  const degrees = Math.atan2(dx, dy) / rad;
  if (key === "body") return { angle: clamp(degrees, -A, A) };
  if (key === "amplitude") {
    const amplitude = clamp(Math.abs(degrees), 0, 52);
    const patch = { amplitude };
    if (Math.abs(o.angle ?? angle) > amplitude) patch.angle = clamp(angle, -amplitude, amplitude);
    return patch;
  }
  return {};
}
