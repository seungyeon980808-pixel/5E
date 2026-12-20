import { targetPoint, anchorCenter } from "./anchor-geometry.js?v=1.7.0-four-session-integration";

// The directed edge belongs to its object, including any rotation. A support
// normal must point out of the body even when its corners run in reverse.
export function face(o, l) {
  if (!o || !l) return null;
  const ramp =
    o.kind === "mechanics_slope" && ["path", "base"].includes(l.site);
  if (
    !ramp &&
    !(
      Number.isInteger(l.edge) &&
      (o.type === "rect" || o.kind === "mechanics_mass")
    )
  )
    return null;
  const a = targetPoint(o, { ...l, t: 0 }),
    b = targetPoint(o, { ...l, t: 1 });
  if (!a || !b) return null;
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(d > 1e-8)) return null;
  const x = (b.x - a.x) / d,
    y = (b.y - a.y) / d,
    c = anchorCenter(o, l);
  const sign = c && (c.x - a.x) * y - (c.y - a.y) * x > 0 ? -1 : 1;
  return { a, b, d, x, y, nx: y * sign, ny: -x * sign };
}
export function faceDistance(f, p) {
  const t = Math.min(
    f.d,
    Math.max(0, (p.x - f.a.x) * f.x + (p.y - f.a.y) * f.y),
  );
  return Math.hypot(p.x - f.a.x - t * f.x, p.y - f.a.y - t * f.y);
}
export function slideContact(o, original, parent, dx, dy) {
  const h = original.anchorMount.host,
    f = face(parent, h);
  if (f) o.anchorMount.host.t = h.t + (dx * f.x + dy * f.y) / f.d;
}
export function resolveContact(o, parent, m, existing = false) {
  const { own, host } = m,
    f = face(parent, host);
  if (!f || !Number.isFinite(host.t)) return false;
  const g = face(o, own);
  let lo = 0,
    hi = 1;
  if (g) {
    if (!Number.isFinite(own.t) || own.t < 0 || own.t > 1) return false;
    if (!existing && g.d > f.d + 1e-8) return false;
    const angle = Math.atan2(
      g.ny * f.nx - g.nx * f.ny,
      -g.nx * f.nx - g.ny * f.ny,
    );
    if (Math.abs(angle) > 1e-10)
      o.rotation = (o.rotation || 0) + (angle * 180) / Math.PI;
    const v = face(o, own);
    const along = v.x * f.x + v.y * f.y > 0 ? own.t : 1 - own.t;
    lo = (along * g.d) / f.d;
    hi = 1 - ((1 - along) * g.d) / f.d;
    // Resizing an existing support must never silently unlink the object.
    // Once overhang is unavoidable, keep the picked point on the support.
    if (lo > hi) { lo = 0; hi = 1; }
  } else if (o.type === "ellipse" && Number.isFinite(own.angle)) {
    // Support point of the rotated ellipse in the inward normal direction.
    const a = ((o.rotation || 0) * Math.PI) / 180,
      c = Math.cos(a),
      s = Math.sin(a);
    own.angle = Math.atan2(
      o.h * (s * f.nx - c * f.ny),
      -o.w * (c * f.nx + s * f.ny),
    );
  } else return false;
  host.t = Math.max(lo, Math.min(hi, host.t));
  const p = targetPoint(parent, host),
    q = targetPoint(o, own);
  if (!p || !q) return false;
  if (Math.abs(p.x - q.x) > 1e-9) o.x += p.x - q.x;
  if (Math.abs(p.y - q.y) > 1e-9) o.y += p.y - q.y;
  return true;
}
