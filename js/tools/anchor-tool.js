import { setActiveTool } from "../tools.js?v=1.7.0-four-session-integration";
import {
  anchorCandidates,
  anchorSearch,
  visible,
  targetPoint,
  rotate,
} from "../mechanics/anchor-geometry.js?v=1.7.0-four-session-integration";
import {
  face,
  faceDistance,
  resolveContact,
} from "../mechanics/surface-contact.js?v=1.7.0-four-session-integration";
import { span } from "../mechanics/anchor-sites.js?v=1.7.0-four-session-integration";
import {
  endpointKeys,
  mountObject,
  wouldCycle,
  dragRopeEnd,
} from "../mechanics/endpoint-links.js?v=1.7.0-four-session-integration";
import { anchorPanel } from "../inspector/anchor-editor.js?v=1.7.0-four-session-integration";

const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const blue = "#1168dc",
  green = "#008565",
  orange = "#e66908";
function node(g, tag, attrs) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  g.append(el);
  return el;
}
const locked = (s, o) =>
  o.locked ||
  o.positionLocked ||
  s.layers?.some((l) => l.id === o.layerId && l.locked);
function connections(s) {
  const out = [],
    byId = new Map(s.objects.map((o) => [o.id, o]));
  for (const o of s.objects) {
    if (!visible(s, o)) continue;
    const add = (key, host, own) => {
      const parent = byId.get(host.id);
      if (!parent || !visible(s, parent)) return;
      const point = targetPoint(parent, host);
      if (point)
        out.push({
          id: o.id,
          key,
          host,
          link: own,
          point,
          contact: key === "mount" && !!o.anchorMount.contact,
        });
    };
    if (o.anchorMount) add("mount", o.anchorMount.host, o.anchorMount.own);
    for (const key of endpointKeys(o))
      if (o.ropeLinks?.[key])
        add(key, o.ropeLinks[key], { id: o.id, site: key });
  }
  return out;
}
export function initAnchorTool(state, svg) {
  const button = document.getElementById("anchor-tool");
  const active = () => state.get().activeTool === "ANCHOR";
  const find = (id) => state.get().objects.find((o) => o.id === id);
  let start = null,
    edit = null,
    hover = null,
    cursor = null,
    drag = null,
    layer = null,
    raf = 0,
    message = "";
  let surface = false;
  let initialized = false,
    dirty = true,
    points = null;
  const selected = () =>
    edit &&
    connections(state.get()).find(
      (c) => c.id === edit.id && c.key === edit.key,
    );
  function clear() {
    surface = false;
    start = edit = hover = cursor = drag = null;
    message = "";
  }
  function change(fn) {
    state.update((s) => {
      s.undoStack.push(JSON.parse(JSON.stringify(s.objects)));
      s.redoStack = [];
      fn(s);
    });
  }
  function detach() {
    const c = selected();
    if (!c || locked(state.get(), find(c.id))) return;
    const obj = find(c.id);
    clear();
    change(() => {
      if (c.key === "mount") delete obj.anchorMount;
      else delete obj.ropeLinks[c.key];
    });
  }
  function adjust(patch) {
    const c = selected();
    if (!c || locked(state.get(), find(c.id))) return;
    const obj = find(c.id),
      link = { ...c.host, ...patch, mode: "fixed" };
    const p = targetPoint(find(link.id), link);
    if (!p) return;
    if (
      c.contact &&
      !resolveContact({ ...obj }, find(link.id), {
        own: { ...c.link },
        host: link,
      })
    )
      return fail("선택한 변에 물체가 들어가지 않습니다.");
    if (c.key !== "mount" && !span(obj)) {
      const patch = dragRopeEnd(
        state.get(),
        obj,
        c.key,
        rotate(obj, p, -1),
        -1,
        false,
      );
      if (distance(targetPoint({ ...obj, ...patch }, c.link), p) > 0.01)
        return fail("실 끝은 도르래 바깥에 연결하세요.");
    }
    message = "";
    change(() => {
      if (c.key === "mount") obj.anchorMount.host = link;
      else obj.ropeLinks[c.key] = link;
    });
  }
  const panel = anchorPanel({
    adjust,
    detach,
    reset() {
      clear();
      sync();
    },
    select(c) {
      clear();
      edit = c;
      sync();
    },
    exit() {
      setActiveTool("V");
    },
  });
  function sync() {
    dirty = true;
    const on = active();
    if (
      !on &&
      button.getAttribute("aria-pressed") === "false" &&
      !layer &&
      initialized
    )
      return;
    initialized = true;
    button.classList.toggle("is-active", on);
    button.setAttribute("aria-pressed", String(on));
    svg.toggleAttribute("data-anchoring", on);
    if (!on) {
      layer?.remove();
      layer = points = null;
      clear();
      panel(null);
      return;
    }
    if ((edit && !selected()) || (start && !find(start.id))) clear();
    const current = selected();
    panel({
      start,
      surface,
      current,
      links: connections(state.get()),
      find,
      message,
      locked: current && locked(state.get(), find(current.id)),
    });
    schedule();
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(draw);
  }
  function draw() {
    raf = 0;
    if (!active()) return;
    const s = state.get(),
      z = svg.getScreenCTM()?.a;
    if (!z) return;
    if (dirty || !layer?.isConnected) {
      dirty = true;
      layer?.remove();
      layer = node(svg, "g", {
        "data-ui": "anchor-tool",
        "pointer-events": "none",
        "aria-hidden": "true",
      });
      points = node(layer, "g", {});
    } else layer.lastChild.remove();
    const preview = node(layer, "g", {});
    const dot = (p, color, r, fill = "white", group = preview) =>
      node(group, "circle", {
        cx: p.x,
        cy: p.y,
        r: r / z,
        stroke: color,
        "stroke-width": 1.6 / z,
        fill,
      });
    function highlight(o, l, color, group = preview) {
      const f = face(o, l);
      const style = {
        stroke: color,
        "stroke-width": 4 / z,
        "stroke-linecap": "round",
        opacity: 0.85,
        fill: "none",
        "data-contact": color,
      };
      if (f)
        node(group, "line", {
          ...style,
          x1: f.a.x,
          y1: f.a.y,
          x2: f.b.x,
          y2: f.b.y,
        });
      else if (o?.type === "ellipse") {
        const cx = o.x + o.w / 2,
          cy = o.y + o.h / 2;
        node(group, "ellipse", {
          ...style,
          cx,
          cy,
          rx: o.w / 2,
          ry: o.h / 2,
          transform: "rotate(" + (o.rotation || 0) + " " + cx + " " + cy + ")",
        });
      }
    }
    if (hover?.surface) highlight(find(hover.link.id), hover.link, blue);
    if (start && surface) highlight(find(start.id), start, orange);
    if (edit?.contact) highlight(find(edit.id), edit.link, orange);
    const from =
      selected()?.point || (start && targetPoint(find(start.id), start));
    if (dirty) {
      for (const o of s.objects)
        if (visible(s, o))
          for (const { point } of anchorCandidates(o))
            dot(point, blue, 3.6, "white", points);
      for (const c of connections(s)) {
        if (c.contact) highlight(find(c.id), c.link, green, points);
        dot(c.point, "white", 6.4, green, points);
        dot(c.point, "white", 1.4, "white", points);
      }
      dirty = false;
    }
    if (hover) dot(hover.point, hover.key ? green : blue, 7, "transparent");
    if (from) dot(from, "white", 6.4, orange);
  }
  function pick(p, preferFace = false) {
    const s = state.get(),
      tol = 9 / svg.getScreenCTM().a;
    if (!start && !edit) {
      const hits = connections(s).filter((c) => distance(p, c.point) < tol);
      if (!hits.length)
        for (const c of connections(s)) {
          if (!c.contact) continue;
          const f = face(find(c.id), c.link);
          if (f && faceDistance(f, p) < tol * 0.55) return c;
        }
      if (hits.length)
        return hits.sort(
          (a, b) => distance(a.point, p) - distance(b.point, p),
        )[0];
    }
    const objects = s.objects.filter(
      (o) => visible(s, o) && o.id !== (edit?.id ?? start?.id),
    );
    let best = anchorSearch({ ...s, objects }, p, tol).hit,
      score = best ? distance(p, best.point) : Infinity;
    for (const o of objects)
      for (const c of anchorCandidates(o, p)) {
        // A shared anchor belongs to the underlying object, not to a line ending there.
        if (o.ropeLinks?.[c.link.site]) continue;
        const d = distance(p, c.point),
          rank = d - (c.projected ? 0 : tol * 0.65);
        if (d <= tol && rank <= score) {
          best = c;
          score = rank;
        }
      }
    if (best) {
      const obj = find(best.link.id);
      if (start || edit)
        best.surface = !!(surface || edit?.contact) && !!face(obj, best.link);
      else if (obj.type === "rect" || obj.type === "ellipse") {
        // Keep explicit blue markers as point anchors, including edge midpoints.
        best.surface =
          !best.link.center &&
          (preferFace ||
            !anchorCandidates(obj).some(
              (c) => distance(c.point, p) < tol * 0.78,
            ));
      }
    }
    return best;
  }
  function fail(msg) {
    message = msg;
    sync();
  }
  function connect(link) {
    const s = state.get(),
      a = edit?.link || start,
      child = find(a.id),
      parent = find(link.id);
    if (!child || !parent || child === parent) return;
    const key =
      edit?.key || (endpointKeys(child).includes(a.site) ? a.site : null);
    const host = { ...link, mode: "fixed" };
    const p = targetPoint(child, a),
      q = targetPoint(parent, link);
    if (surface && !face(parent, host))
      return fail("받칠 변이나 빗면을 선택하세요.");
    if (!p || !q) return fail("유효한 지점을 선택하세요.");
    if (locked(s, child)) return fail("잠긴 물체는 연결을 바꿀 수 없습니다.");
    if (wouldCycle(s, child, parent))
      return fail("서로를 따라가는 연결은 만들 수 없습니다.");
    if ((surface || edit?.contact) && face(parent, host)) {
      const contact = { contact: true, host, own: { ...a } };
      if (!resolveContact({ ...child }, parent, contact))
        return fail("물체보다 긴 지지면을 선택하세요.");
      change(() => {
        delete child.flightLink;
        child.anchorMount = contact;
      });
    } else if (edit?.contact) return fail("새 지지면을 선택하세요.");
    else if (!key || key === "mount") {
      if (
        span(child) ||
        !Number.isFinite(child.x) ||
        ["leftTouch", "rightTouch"].includes(a.site)
      )
        return fail("부착할 물체의 기준점을 먼저 선택하세요.");
      // When a box is placed on a loose end it moves once. The end then
      // follows the box, just as if the user had picked the end first.
      if (
        !edit &&
        endpointKeys(parent).includes(link.site) &&
        !parent.ropeLinks?.[link.site] &&
        !locked(s, parent) &&
        !child.anchorMount
      ) {
        if (wouldCycle(s, parent, child))
          return fail("이미 연결된 물체입니다.");
        change(() => {
          child.x += q.x - p.x;
          child.y += q.y - p.y;
          delete child.flightLink;
          if (!span(parent))
            Object.assign(
              parent,
              dragRopeEnd(
                s,
                parent,
                link.site,
                rotate(parent, q, -1),
                -1,
                false,
              ),
            );
          if (parent.kind === "mechanics_wheelset")
            parent[link.site + "Mass"] = false;
          parent.ropeLinks = {
            ...parent.ropeLinks,
            [link.site]: { ...a, mode: "fixed" },
          };
        });
      } else change(() => mountObject(child, a, parent, host));
    } else {
      let patch;
      if (!span(child)) {
        patch = dragRopeEnd(s, child, key, rotate(child, q, -1), -1, false);
        const end = targetPoint({ ...child, ...patch }, a);
        if (!end || distance(end, q) > 0.01)
          return fail("실 끝은 도르래 바깥에 연결하세요.");
      }
      change(() => {
        if (patch) Object.assign(child, patch);
        if (child.kind === "mechanics_wheelset") child[key + "Mass"] = false;
        child.ropeLinks = { ...child.ropeLinks, [key]: host };
      });
    }
    surface = false;
    edit = null;
    start = hover = cursor = null;
    message = "";
    sync();
  }
  function coords(e) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.getScreenCTM().inverse(),
    );
  }
  function stop(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  button.addEventListener("click", () => {
    if (active()) setActiveTool("V");
    else {
      state.update((s) => {
        s.selectedIds = [];
        s.flightEdit = null;
      });
      setActiveTool("ANCHOR");
    }
    svg.focus();
  });
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (
        !active() ||
        !svg.contains(e.target) ||
        e.button !== 0 ||
        !e.isPrimary
      )
        return;
      stop(e);
      svg.focus();
      const p = coords(e),
        current = selected();
      // A selected green point can be grabbed again after a missed drop.
      const hit =
        current && distance(current.point, p) < 7 / svg.getScreenCTM().a
          ? current
          : pick(p, e.altKey);
      if (!hit) {
        clear();
        sync();
        return;
      }
      message = "";
      hover = null;
      cursor = p;
      if (!hit.key && (start || edit)) {
        connect(hit.link);
        return;
      }
      if (hit.key) edit = hit;
      else {
        const o = find(hit.link.id);
        if (
          (span(o) && !endpointKeys(o).includes(hit.link.site)) ||
          ["leftTouch", "rightTouch"].includes(hit.link.site)
        )
          return fail("선이나 실을 옮기려면 끝점을 먼저 선택하세요.");
        surface = !!hit.surface;
        start = hit.link;
      }
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
      svg.setPointerCapture(e.pointerId);
      sync();
    },
    true,
  );
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!active() || !e.isPrimary) return;
      if (!svg.contains(e.target) && !drag) {
        if (cursor) {
          cursor = hover = null;
          schedule();
        }
        return;
      }
      stop(e);
      cursor = coords(e);
      hover = pick(cursor, e.altKey);
      schedule();
    },
    true,
  );
  window.addEventListener(
    "pointerup",
    (e) => {
      if (!active() || drag?.id !== e.pointerId) return;
      stop(e);
      const d = drag;
      drag = null;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) {
        const hit = pick(coords(e));
        if (hit) connect(hit.link);
      }
      cursor = hover = null;
      schedule();
    },
    true,
  );
  window.addEventListener(
    "pointercancel",
    () => {
      if (active()) {
        clear();
        sync();
      }
    },
    true,
  );
  window.addEventListener(
    "keydown",
    (e) => {
      if (!active()) return;
      if (e.key === "Escape") {
        stop(e);
        setActiveTool("V");
      }
      if (e.target.closest?.("input,textarea,[contenteditable=true]")) return;
      if (["Backspace", "Delete"].includes(e.key)) {
        stop(e);
        detach();
      }
    },
    true,
  );
  state.subscribe(sync);
  new ResizeObserver(() => {
    dirty = true;
    schedule();
  }).observe(svg);
  sync();
}
