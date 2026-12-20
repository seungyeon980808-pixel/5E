import {
  anchorSearch,
  targetPoint,
  visible,
} from "../mechanics/anchor-geometry.js?v=1.7.0-four-session-integration";
import { endpointKeys, plainLine } from "../mechanics/endpoint-links.js?v=1.7.0-four-session-integration";

function node(parent, tag, props) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  parent.appendChild(el);
  return el;
}
const blue = "#1265da",
  green = "#008361";
function dot(g, p, z, r, fill, stroke, width = 1.5) {
  node(g, "circle", {
    cx: p.x,
    cy: p.y,
    r: r / z,
    fill,
    stroke,
    "stroke-width": width / z,
  });
}
function overlay(parent, name) {
  return node(parent, "g", {
    "data-ui": name,
    "pointer-events": "none",
    "aria-hidden": "true",
  });
}
export function renderAnchors(scene, s, selected, z) {
  const outgoing = endpointKeys(selected);
  let g;
  for (const o of s.objects) {
    if (!o.anchorMount || !visible(s, o)) continue;
    const link = o.anchorMount.host;
    if (o !== selected && link.id !== selected.id) continue;
    const host = s.objects.find((t) => t.id === link.id);
    const p = host && visible(s, host) && targetPoint(host, link);
    if (!p) continue;
    g ??= overlay(scene, "anchors");
    dot(g, p, z, 5.5, green, "white");
    dot(g, p, z, 1.6, "white", "none");
  }
  for (const o of outgoing.length ? [selected] : s.objects) {
    if (o !== selected && !o.ropeLinks) continue;
    if (!visible(s, o)) continue;
    for (const key of endpointKeys(o)) {
      const l = o.ropeLinks?.[key];
      if (o !== selected && l?.id !== selected.id) continue;
      if (!l) {
        if (o === selected && plainLine(o) && o[key])
          dot((g ??= overlay(scene, "anchors")), o[key], z, 4.6, "white", blue);
        continue;
      }
      const target =
        o === selected ? s.objects.find((t) => t.id === l.id) : selected;
      if (!target || !visible(s, target)) continue;
      const p = targetPoint(target, l);
      if (!p) continue;
      g ??= overlay(scene, "anchors");
      const marker = node(g, "g", {
        "data-anchor": key,
        transform: "translate(" + p.x + " " + p.y + ") scale(" + 1 / z + ")",
      });
      const origin = { x: 0, y: 0 };
      dot(marker, origin, 1, 8.5, "#13b58120", "none");
      if (l.mode === "auto")
        node(marker, "path", {
          d: "M0 -7L7 0 0 7 -7 0Z",
          fill: green,
          stroke: "white",
          "stroke-width": 1.6,
        });
      else dot(marker, origin, 1, 5.5, green, "white");
      dot(marker, origin, 1, 1.6, "white", "none");
    }
  }
}
export function initAnchorPreview(state, svg) {
  let drag = false,
    point = null,
    frame = 0,
    layer;
  function draw() {
    frame = 0;
    layer?.remove();
    layer = null;
    const s = state.get();
    if (!point || point.alt || (!drag && s.activeTool !== "L")) return;
    const m = svg.getScreenCTM();
    if (!m) return;
    const p = new DOMPoint(point.x, point.y).matrixTransform(m.inverse()),
      z = Math.hypot(m.a, m.b);
    const { hit, guides } = anchorSearch(s, p, 10 / z, true);
    if (!guides.length && !hit) return;
    layer = overlay(svg, "anchor-guide");
    for (const pt of guides) dot(layer, pt, z, 3.4, "white", blue, 1.3);
    if (hit) {
      dot(layer, hit.point, z, 10, "#00b87d26", green);
      dot(layer, hit.point, z, 5.7, green, "white");
    }
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function track(e) {
    if (!drag && state.get().activeTool !== "L") return;
    point = { x: e.clientX, y: e.clientY, alt: e.altKey };
    schedule();
  }
  svg.addEventListener(
    "pointerdown",
    (e) => {
      const { handle, labHandle, id } = e.target.dataset || {};
      if (!handle && !labHandle) return;
      const o = state.get().objects.find((t) => t.id === id);
      const end =
        handle === "p0"
          ? "p1"
          : handle === "p1"
            ? "p2"
            : ["body", "rope-left"].includes(labHandle)
              ? "left"
              : "right";
      drag =
        !!o &&
        !o.ropeLinks?.[end] &&
        !o.locked &&
        (plainLine(o)
          ? ["p0", "p1"].includes(handle)
          : endpointKeys(o).length > 0 &&
            ["body", "right", "rope-left", "rope-right"].includes(labHandle));
      if (drag) track(e);
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (drag || svg.contains(e.target)) track(e);
    },
    true,
  );
  function clear() {
    drag = false;
    point = null;
    layer?.remove();
    layer = null;
  }
  svg.addEventListener("pointerleave", () => {
    if (!drag) clear();
  });
  for (const name of ["pointerup", "pointercancel", "blur"])
    window.addEventListener(name, clear, true);
  for (const name of ["keydown", "keyup"])
    window.addEventListener(
      name,
      (e) => {
        if (e.key === "Escape") clear();
        if (point && e.key === "Alt") {
          point.alt = e.altKey;
          schedule();
        }
      },
      true,
    );
  state.subscribe((s) => {
    if (point && !drag && s.activeTool !== "L") clear();
  });
}
