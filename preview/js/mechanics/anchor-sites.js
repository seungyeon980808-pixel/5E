import { geometry as wheel } from "./wheelset.js?v=1.7.0-four-session-integration";
import { geometry as slope } from "./slope.js?v=1.7.0-four-session-integration";
import { geometry as coil } from "./coil.js?v=1.7.0-four-session-integration";
import { point, project, peakTime, defaults } from "./flight.js?v=1.7.0-four-session-integration";
import { routed } from "./rope-route.js?v=1.7.0-four-session-integration";
import { isGuide, isRopePulley, ropeLayout } from "../rope-pulley.js?v=1.7.0-four-session-integration";

export const span = (o) =>
  !!(
    o?.p1 &&
    o.p2 &&
    (o.type === "spring" ||
      (o.type === "line" &&
        !o.vectorVersion &&
        !o.dimVersion &&
        [undefined, "solid", "arrow"].includes(o.lineMode)))
  );
const mix = (a, b, t) => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
function segment(a, b, p) {
  const x = b.x - a.x,
    y = b.y - a.y;
  return Math.max(
    0,
    Math.min(1, ((p.x - a.x) * x + (p.y - a.y) * y) / (x * x + y * y || 1)),
  );
}
function paths(o) {
  if (routed(o)) return {};
  if (span(o)) return { path: [o.p1, o.p2] };
  if (o.kind === "mechanics_slope") {
    const { origin, top } = slope(o);
    return {
      path: [origin, top],
      base: [
        origin,
        {
          x:
            origin.x +
            Math.max(
              44 * Math.min(o.w / 96, o.h / 64),
              top.x - origin.x + 7 * Math.min(o.w / 96, o.h / 64),
            ),
          y: origin.y,
        },
      ],
    };
  }
  return {};
}
function named(o) {
  if (isRopePulley(o) || o.kind === "mechanics_wheelset") {
    const g = isRopePulley(o) ? ropeLayout(o) : wheel(o);
    if(isGuide(o))return {axis:{x:g.cx,y:g.cy},pin:g.pin};
    return {
      axis: g.center || { x: g.cx, y: g.cy },
      pin: g.pin,
      left: g.left.end,
      right: g.right.end,
      leftTouch: g.left.touch,
      rightTouch: g.right.touch,
    };
  }
  if (o.kind === "pulley")
    return { axis: { x: o.x + o.w / 2, y: o.y + o.h / 2 } };
  if (o.kind === "mechanics_coil") {
    const { p1, p2 } = coil(o);
    return { p1, p2 };
  }
  if (span(o)) return { p1: o.p1, p2: o.p2 };
  return {};
}
export function sitePoint(o, { site, t }) {
  if (!o) return null;
  if (site === "path" || site === "base") {
    if (!(t >= 0 && t <= 1)) return null;
    if (site === "path" && o.kind === "mechanics_flight")
      return point({ ...defaults, ...o }, t);
    const pair = paths(o)[site];
    return pair && mix(...pair, t);
  }
  const points = named(o);
  return Object.hasOwn(points, site) ? points[site] : null;
}
export function sites(o, p) {
  const out = Object.keys(named(o)).map((site) => ({ site }));
  if (o.kind === "mechanics_flight") {
    const f = { ...defaults, ...o };
    for (const t of [0, peakTime(f), 1]) out.push({ site: "path", t });
    if (p) out.push({ site: "path", t: project(f, p), projected: true });
  }
  for (const [site, [a, b]] of Object.entries(paths(o))) {
    for (const t of span(o) ? [0.5] : site === "base" ? [0.5, 1] : [0, 0.5, 1])
      out.push({ site, t });
    if (p) out.push({ site, t: segment(a, b, p), projected: true });
  }
  return out;
}
export function frameAngle(o, l) {
  let a = o.rotation || 0;
  if (o.kind === "mechanics_mass" && !o.massCircle) a -= o.massAngle || 0;
  if (o.kind === "mechanics_wheelset") a += o.angle || 0;
  if (o.kind === "mechanics_coil") a += o.coilAngle || 0;
  if (l.site === "path") {
    const pair = paths(o).path;
    if (pair)
      a +=
        (Math.atan2(pair[1].y - pair[0].y, pair[1].x - pair[0].x) * 180) /
        Math.PI;
  }
  return a;
}
