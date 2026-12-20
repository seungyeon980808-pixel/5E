import { isGuide, wheelGeometry } from "../rope-pulley.js?v=1.7.0-four-session-integration";

// Refresh the render snapshot in dependency order. The wheel id remains authoritative.
export function syncRoute(o, targets) {
  const route = [];
  for (const entry of o.ropeRoute) {
    const w = targets.get(entry?.id);
    if (!isGuide(w)) continue;
    const { cx: x, cy: y, r } = wheelGeometry(w);
    route.push({ id: w.id, side: entry.side === -1 ? -1 : 1, x, y, r });
  }
  o.ropeRoute = route;
  if (o.ropeBreak && o.ropeBreak.segment > route.length)
    o.ropeBreak = { ...o.ropeBreak, segment: route.length };
}
export const routed = (o) =>
  o?.type === "spring" &&
  o.springStyle === "line" &&
  !!(o.ropeRoute?.length || o.ropeBreak);
const point = (p) => p.x + " " + p.y;
const tau = 2 * Math.PI;
export function ropePath(o) {
  const centers = [
    { ...o.p1, r: 0 },
    ...(o.ropeRoute || []).map((w) => ({ ...w, r: w.side * w.r })),
    { ...o.p2, r: 0 },
  ];
  const spans = [];
  let invalid = false;
  for (let i = 1; i < centers.length; i++) {
    const a = centers[i - 1],
      b = centers[i],
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = Math.hypot(dx, dy);
    if (d <= Math.abs(a.r) + Math.abs(b.r)) invalid = true;
    // Signed radii select an internal or external common tangent.
    const k = Math.max(-1, Math.min(1, (a.r - b.r) / (d || 1))),
      h = Math.sqrt(1 - k * k);
    const nx = (dx * k + dy * h) / (d || 1),
      ny = (dy * k - dx * h) / (d || 1);
    const touch = (c) => ({ x: c.x + c.r * nx, y: c.y + c.r * ny });
    spans.push([touch(a), touch(b)]);
  }
  const edges = [];
  let last,
    d = "";
  function move(p) {
    d += "M" + point(p);
    last = p;
  }
  function line(p) {
    d += "L" + point(p);
    edges.push([last, p]);
    last = p;
  }
  move(spans[0][0]);
  spans.forEach(([a, b], i) => {
    if (i) {
      const c = centers[i],
        r = Math.abs(c.r),
        sign = Math.sign(c.r);
      const angle = (p) => Math.atan2(p.y - c.y, p.x - c.x);
      const start = angle(last),
        arc = ((angle(a) - start) * sign + tau) % tau;
      if (arc > 1e-9) {
        d +=
          "A" +
          r +
          " " +
          r +
          " 0 " +
          Number(arc > Math.PI) +
          " " +
          Number(sign > 0) +
          " " +
          point(a);
        const count = Math.max(1, Math.ceil(arc / (Math.PI / 48)));
        for (let j = 1; j <= count; j++) {
          const t = start + (sign * arc * j) / count;
          const p =
            j === count
              ? a
              : { x: c.x + r * Math.cos(t), y: c.y + r * Math.sin(t) };
          edges.push([last, p]);
          last = p;
        }
      }
    }
    if (o.ropeBreak?.segment === i) {
      const t = Math.max(0.05, Math.min(0.95, o.ropeBreak.t ?? 0.5));
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const half = Math.min(
        t * 0.9,
        (1 - t) * 0.9,
        (o.ropeBreak.gap || 3) / (2 * Math.hypot(dx, dy) || 1),
      );
      const at = (u) => ({ x: a.x + dx * u, y: a.y + dy * u });
      line(at(t - half));
      move(at(t + half));
    }
    line(b);
  });
  return { d, edges, invalid };
}
