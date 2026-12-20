import { resolveContact } from "./surface-contact.js?v=1.7.0-four-session-integration";
import { span, frameAngle } from "./anchor-sites.js?v=1.7.0-four-session-integration";
// Fixed anchors store a local edge fraction or ellipse angle. Auto anchors also keep the last resolved position.
// Rectangle corners are ordered around the perimeter, including stacked masses.
import {
  anchorSearch,
  anchorCenter,
  rotate,
  targetPoint,
  facingLink,
} from "./anchor-geometry.js?v=1.7.0-four-session-integration";
import { geometry as wheelGeometry, pull } from "./wheelset.js?v=1.7.0-four-session-integration";
import { syncRoute } from "./rope-route.js?v=1.7.0-four-session-integration";
import { isGuide, isRopePulley, moveRope, ropeLayout } from "../rope-pulley.js?v=1.7.0-four-session-integration";

export const nearestBox = (s, p, tol) => anchorSearch(s, p, tol).hit;
export function endpointKeys(o) {
  if (isGuide(o)) return [];
  if (span(o)) return ["p1", "p2"];
  if (isRopePulley(o) || o.kind === "mechanics_wheelset")
    return ["left", "right"];
  return [];
}
// Only ordinary diagram lines may slide along a shape. Mechanical
// connections keep the local edge fraction or ellipse angle from the file.
export function fixedAnchorOnly(o, target) {
  return (
    !plainLine(o) ||
    !!target?.kind ||
    !["ellipse", "rect"].includes(target?.type)
  );
}
function referencePoint(o, key, targets) {
  const other = key === "p1" ? "p2" : "p1",
    link = o.ropeLinks[other];
  if (!link) return o[other];
  const target = targets.get(link.id);
  return (
    (link.mode === "auto" && !fixedAnchorOnly(o, target)
      ? anchorCenter(target, link)
      : targetPoint(target, link)) ?? o[other]
  );
}
export const plainLine = (o) =>
  o.type === "line" &&
  (!o.lineMode || o.lineMode === "solid") &&
  !o.dimVersion &&
  !o.vectorVersion;
export function attachLineEnd(s, o, key, tol) {
  if (!plainLine(o)) return;
  const hit = nearestBox(s, o[key], tol);
  if (
    !hit ||
    wouldCycle(
      s,
      o,
      s.objects.find((v) => v.id === hit.link.id),
    )
  ) {
    if (o.ropeLinks) delete o.ropeLinks[key];
    return;
  }
  o[key] = hit.point;
  o.ropeLinks = { ...o.ropeLinks, [key]: hit.link };
}
function ropePatch(o, key, p, snap) {
  return isRopePulley(o) ? moveRope(o, key, p, snap) : pull(o, key, p, snap);
}
export function dragRopeEnd(s, o, key, local, tol, snap) {
  let hit = nearestBox(s, rotate(o, local), tol);
  if (
    hit &&
    wouldCycle(
      s,
      o,
      s.objects.find((v) => v.id === hit.link.id),
    )
  )
    hit = null;
  const p = hit ? rotate(o, hit.point, -1) : local;
  const links = { ...o.ropeLinks };
  const patch = ropePatch(o, key, p, !hit && snap);
  if (hit) {
    links[key] = { ...hit.link, mode: "fixed" };
    if (o.kind === "mechanics_wheelset") patch[key + "Mass"] = false;
  } else delete links[key];
  return { ...patch, ropeLinks: links };
}

function parents(o) {
  return [
    o.anchorMount?.host,
    ...Object.values(o.ropeLinks || {}),
    ...(o.ropeRoute || []),
    o.flightLink,
  ].filter(Boolean);
}
export function wouldCycle(s, child, host) {
  const byId = new Map(s.objects.map((o) => [o.id, o])),
    seen = new Set(),
    stack = [host];
  while (stack.length) {
    const o = stack.pop();
    if (!o || seen.has(o)) continue;
    if (o === child || (child.id != null && o.id === child.id)) return true;
    seen.add(o);
    for (const link of parents(o)) stack.push(byId.get(link.id));
  }
  return false;
}
export function mountObject(child, own, host, link) {
  delete child.flightLink;
  child.anchorMount = {
    own,
    host: link,
    angle: (child.rotation || 0) - frameAngle(host, link),
  };
}
function followMount(o, targets) {
  const { own, host, angle } = o.anchorMount,
    parent = targets.get(host.id);
  if (o.anchorMount.contact) {
    if (!resolveContact(o, parent, o.anchorMount, true)) delete o.anchorMount;
    return;
  }
  const p = parent && targetPoint(parent, host);
  if (!p || !targetPoint(o, own)) {
    delete o.anchorMount;
    return;
  }
  o.rotation = frameAngle(parent, host) + angle;
  const q = targetPoint(o, own);
  if (Math.abs(p.x - q.x) > 1e-9) o.x += p.x - q.x;
  if (Math.abs(p.y - q.y) > 1e-9) o.y += p.y - q.y;
}
export function followEndpoints(s) {
  if (!s.objects?.some((o) => o.ropeRoute || o.ropeLinks || o.anchorMount)) return;
  const targets = new Map(s.objects.map((o) => [o.id, o])),
    visited = new Set();
  function visit(o) {
    if (!o || visited.has(o)) return;
    visited.add(o);
    for (const l of parents(o)) visit(targets.get(l.id));
    if (o.anchorMount) followMount(o, targets);
    if (Array.isArray(o.ropeRoute)) syncRoute(o, targets);
    if (!o.ropeLinks || isGuide(o)) return;
    const line = span(o);
    if (!line && !isRopePulley(o) && o.kind !== "mechanics_wheelset") {
      delete o.ropeLinks;
      return;
    }
    for (const key of line ? ["p1", "p2"] : ["left", "right"]) {
      const link = o.ropeLinks[key];
      if (!link) continue;
      const target = targets.get(link.id);
      if (link.mode === "auto" && fixedAnchorOnly(o, target)) {
        o.ropeLinks[key] = { ...link, mode: "fixed" };
      } else if (link.mode === "auto" && target) {
        const next = facingLink(target, link, referencePoint(o, key, targets));
        if (
          next.edge !== link.edge ||
          next.t !== link.t ||
          next.angle !== link.angle ||
          next.center !== link.center
        )
          o.ropeLinks[key] = next;
      }
      const point = targetPoint(target, o.ropeLinks[key]);
      if (!point) {
        delete o.ropeLinks[key];
        continue;
      }
      if (line) {
        if (o[key]?.x !== point.x || o[key]?.y !== point.y) o[key] = point;
        continue;
      }
      const p = rotate(o, point, -1);
      // No real tangent exists for a point inside the rim. Retain the link
      // while the target crosses the wheel, and resume once it clears the rim.
      const g = isRopePulley(o) ? ropeLayout(o) : wheelGeometry(o);
      if (Math.hypot(g[key].end.x - p.x, g[key].end.y - p.y) < 1e-8) continue;
      const axis = g.center || { x: g.cx, y: g.cy };
      if (Math.hypot(p.x - axis.x, p.y - axis.y) < (g.radius ?? g.r) * 1.005)
        continue;
      Object.assign(o, ropePatch(o, key, p, false));
    }
    if (!Object.keys(o.ropeLinks).length) delete o.ropeLinks;
  }
  for (const o of s.objects) visit(o);
}
