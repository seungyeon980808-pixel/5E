import { sites, sitePoint } from "./anchor-sites.js?v=1.7.0-four-session-integration";
import { geometry as massGeometry } from "./mass.js?v=1.7.0-four-session-integration";

export function rotate(o, p, sign = 1) {
  if (!o.rotation || !Number.isFinite(o.x)) return p;
  const x = o.x + o.w / 2,
    y = o.y + o.h / 2,
    a = (sign * o.rotation * Math.PI) / 180,
    c = Math.cos(a),
    s = Math.sin(a);
  return {
    x: x + (p.x - x) * c - (p.y - y) * s,
    y: y + (p.x - x) * s + (p.y - y) * c,
  };
}
export const isAnchorTarget = (o) =>
  o &&
  (o.type === "ellipse" || o.type === "rect" || o.kind === "mechanics_mass") &&
  o.w > 0 &&
  o.h > 0;
export const visible = (s, o) =>
  !o.hidden &&
  !s.layers?.some((l) => l.id === (o.layerId ?? 1) && l.visible === false);
const lerp = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
function outlines(o) {
  if (!isAnchorTarget(o)) return [];
  const { x, y, w, h } = o,
    center = { x: x + w / 2, y: y + h / 2 };
  if (o.kind === "mechanics_mass")
    return massGeometry(o).bodies.map((b) =>
      b.corners ? b : { center: b.center, rx: b.radius, ry: b.radius },
    );
  if (o.type === "ellipse") return [{ center, rx: w / 2, ry: h / 2 }];
  return [
    {
      center,
      corners: [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ],
    },
  ];
}
function localPoint(shape, l) {
  if (!shape) return null;
  if (l.center) return shape.center;
  const { corners, center, rx, ry } = shape;
  if (corners) {
    if (
      !Number.isInteger(l.edge) ||
      !corners[l.edge] ||
      !Number.isFinite(l.t) ||
      l.t < 0 ||
      l.t > 1
    )
      return null;
    return lerp(corners[l.edge], corners[(l.edge + 1) % 4], l.t);
  }
  if (!Number.isFinite(l.angle)) return null;
  return {
    x: center.x + rx * Math.cos(l.angle),
    y: center.y + ry * Math.sin(l.angle),
  };
}
export function targetPoint(o, l) {
  const p = l.site ? sitePoint(o, l) : localPoint(outlines(o)[l.box ?? 0], l);
  return p && rotate(o, p);
}
export function anchorCenter(o, l) {
  const p = outlines(o)[l.box ?? 0]?.center;
  return p && rotate(o, p);
}
// Resolve both auto ends against centers, never against last frame's endpoints.
export function facingLink(o, l, other) {
  const shape = outlines(o)[l.box ?? 0];
  if (!shape || !other) return l;
  const q = rotate(o, other, -1),
    { center, corners, rx, ry } = shape;
  const dx = q.x - center.x,
    dy = q.y - center.y;
  if (Math.hypot(dx, dy) < 1e-8) return l;
  const base = { id: l.id, box: l.box ?? 0, mode: "auto" };
  if (!corners) return { ...base, angle: Math.atan2(dy / ry, dx / rx) };
  // Project the ray onto the box's own two axes (a mass may also have internal rotation).
  const [a, b, , d] = corners;
  function component(v) {
    const x = v.x - a.x,
      y = v.y - a.y;
    return (x * dx + y * dy) / (x * x + y * y);
  }
  const u = component(b),
    v = component(d),
    k = 0.5 / Math.max(Math.abs(u), Math.abs(v));
  const [edge, t] =
    Math.abs(u) > Math.abs(v)
      ? u > 0
        ? [1, 0.5 + v * k]
        : [3, 0.5 - v * k]
      : v > 0
        ? [2, 0.5 - u * k]
        : [0, 0.5 + u * k];
  return { ...base, edge, t: Math.min(1, Math.max(0, t)) };
}
function marks(shape) {
  const points = [];
  if (shape.corners) {
    for (let edge = 0; edge < 4; edge++)
      points.push({ edge, t: 0 }, { edge, t: 0.5 });
  } else {
    points.push({ center: true });
    for (let i = 0; i < 8; i++) points.push({ angle: (i * Math.PI) / 4 });
  }
  return points;
}
// Search in local coordinates; use identical candidates for hover and commit.
export function anchorSearch(s, p, tol, preview = false) {
  let hit = null,
    best = Infinity;
  const guides = [];
  if (tol < 0) return { hit, guides };
  for (const o of s.objects) {
    if (!isAnchorTarget(o) || !visible(s, o)) continue;
    const q = rotate(o, p, -1),
      pad = tol * 3;
    if (
      o.kind !== "mechanics_mass" &&
      (q.x < o.x - pad ||
        q.x > o.x + o.w + pad ||
        q.y < o.y - pad ||
        q.y > o.y + o.h + pad)
    )
      continue;
    outlines(o).forEach((shape, box) => {
      const { corners, center, rx, ry } = shape;
      let near = false;
      function candidate(l, priority = 0) {
        const point = localPoint(shape, l),
          d = distance(q, point);
        if (d <= pad) near = true;
        const score = d - priority * tol;
        if (d <= tol && score <= best) {
          best = score;
          hit = { point: rotate(o, point), link: { id: o.id, box, ...l } };
        }
      }
      if (corners)
        corners.forEach((a, edge) => {
          const b = corners[(edge + 1) % 4],
            dx = b.x - a.x,
            dy = b.y - a.y;
          const t = Math.max(
            0,
            Math.min(
              1,
              ((q.x - a.x) * dx + (q.y - a.y) * dy) / (dx * dx + dy * dy),
            ),
          );
          candidate({ edge, t });
        });
      else {
        // Refine the closest point on non-circular ellipses in screen distance.
        const x = Math.abs(q.x - center.x),
          y = Math.abs(q.y - center.y);
        let a = Math.atan2(y / ry, x / rx);
        if (rx !== ry) {
          let lo = 0,
            hi = Math.PI / 2;
          for (let i = 0; i < 26; i++) {
            a = (lo + hi) / 2;
            const c = Math.cos(a),
              sn = Math.sin(a);
            if ((ry * ry - rx * rx) * sn * c + rx * x * sn - ry * y * c < 0)
              lo = a;
            else hi = a;
          }
        }
        candidate({
          angle: (q.y < center.y ? -1 : 1) * (q.x < center.x ? Math.PI - a : a),
        });
      }
      const points = marks(shape);
      for (const l of points) candidate(l, 0.46);
      if (preview && near)
        for (const l of points) guides.push(rotate(o, localPoint(shape, l)));
    });
  }
  return { hit, guides };
}

export function anchorCandidates(o, p) {
  const result = [];
  const add = (spec, projected = false) => {
    const link = { id: o.id, ...spec },
      point = targetPoint(o, link);
    if (point && Number.isFinite(point.x) && Number.isFinite(point.y))
      result.push({ point, link, projected });
  };
  outlines(o).forEach((shape, box) => {
    for (const m of marks(shape)) add({ box, ...m });
    if (shape.corners) add({ box, center: true });
  });
  for (const { projected, ...site } of sites(o, p && rotate(o, p, -1)))
    add(site, projected);
  return result;
}
