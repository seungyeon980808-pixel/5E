import { previewStorage } from "../preview-storage.js?v=1.7.0-four-session-integration";
import { registerSceneMirror, unregisterSceneMirror } from "../render/scene-mirrors.js?v=1.7.0-four-session-integration";

const SVG_NS = "http://www.w3.org/2000/svg";
const SIZE = 160;
const SCALE = 8;
const OFFSET = 24;
const MARGIN = 8;
const preferenceEvent = "5e:crop-magnifier-preference";
const preferences = new Map();
const preferenceKey = (context) => context === "canvas" || context === "library" || context === "erase"
  ? `crop-magnifier-${context}` : "crop-magnifier";

export function magnifierPosition(x, y, width, height) {
  const fit = (point, limit) => Math.max(MARGIN, Math.min(
    point + OFFSET + SIZE + MARGIN <= limit ? point + OFFSET : point - OFFSET - SIZE,
    limit - SIZE - MARGIN,
  ));
  return { x: fit(x, width), y: fit(y, height) };
}

export function cropMagnifierEnabled(context = "capture") {
  const fallback = context !== "library";
  try {
    const stored = previewStorage.getItem(preferenceKey(context));
    return stored === null ? preferences.get(context) ?? fallback : stored === "true";
  } catch { return preferences.get(context) ?? fallback; }
}

export function mountCropMagnifierToggle(host, context = "canvas", text = "자르기 돋보기") {
  const label = document.createElement("label");
  label.className = "crop-magnifier-control";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.dataset.cropMagnifierToggle = "";
  const sync = () => { input.checked = cropMagnifierEnabled(context); };
  sync();
  input.addEventListener("change", () => {
    preferences.set(context, input.checked);
    try { previewStorage.setItem(preferenceKey(context), String(input.checked)); }
    catch { /* A blocked settings store keeps the preference for this session. */ }
    window.dispatchEvent(new Event(preferenceEvent));
  });
  label.append(input, document.createTextNode(text));
  host.append(label);
  window.addEventListener(preferenceEvent, sync);
  return () => { window.removeEventListener(preferenceEvent, sync); label.remove(); };
}

// 12-01: 그림 주소(data URL)는 수 MB 문자열이다. img.src를 읽으면 그때마다 그 문자열을 새로 만들고, 비교하면 통째로 견준다.
// 포인터가 움직일 때마다 그러지 않게, 주소가 바뀔 수 있는 때(src 속성이 바뀜·load)에만 한 번 읽어 두고 판 번호로 견준다.
const imageSources = new WeakMap();
let imageSourceSerial = 0;
export function trackedImageSource(image) {
  let entry = imageSources.get(image);
  if (!entry) {
    entry = { id: ++imageSourceSerial, src: "", href: "", srcRevision: 0, hrefRevision: 0, dirty: true, observer: null };
    const mark = () => { entry.dirty = true; };
    image.addEventListener("load", mark);
    if (typeof MutationObserver === "function") {
      entry.observer = new MutationObserver(mark);
      entry.observer.observe(image, { attributes: true, attributeFilter: ["src", "srcset"] });
    }
    imageSources.set(image, entry);
  }
  // 같은 차례 안에서 src를 바꾼 직후에 물어도 맞도록, 아직 전달되지 않은 변경 기록을 바로 본다.
  if (entry.observer?.takeRecords().length) entry.dirty = true;
  if (entry.dirty || !entry.observer) {
    entry.dirty = false;
    const src = image.src, href = image.currentSrc || src;
    if (src !== entry.src) { entry.src = src; entry.srcRevision += 1; }
    if (href !== entry.href) { entry.href = href; entry.hrefRevision += 1; }
  }
  return entry;
}

export function rasterMagnifierSample(image, pointer) {
  if (!image?.isConnected || image.hidden || !image.complete || !image.naturalWidth) return null;
  const bounds = image.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return null;
  const x = (pointer.x - bounds.left) / bounds.width;
  const y = (pointer.y - bounds.top) / bounds.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  const source = trackedImageSource(image);
  return {
    href: source.href, hrefKey: `${source.id}:${source.hrefRevision}`, width: image.naturalWidth, height: image.naturalHeight,
    x: x * image.naturalWidth, y: y * image.naturalHeight,
    spanX: (SIZE - 2) * image.naturalWidth / (SCALE * bounds.width),
    spanY: (SIZE - 2) * image.naturalHeight / (SCALE * bounds.height),
  };
}

export function svgMagnifierSample(svg, pointer) {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = svg.createSVGPoint();
  point.x = pointer.x;
  point.y = pointer.y;
  const world = point.matrixTransform(matrix.inverse());
  const span = (SIZE - 2) / (SCALE * Math.hypot(matrix.a, matrix.b));
  return { href: "#scene", x: world.x, y: world.y, spanX: span, spanY: span };
}

function createLens(id, surface) {
  const lens = document.createElement("div");
  lens.id = id;
  lens.setAttribute("aria-hidden", "true");
  Object.assign(lens.style, {
    position: "fixed", left: "0", top: "0", width: `${SIZE}px`, height: `${SIZE}px`,
    boxSizing: "border-box", border: "1px solid var(--border-strong, #999)",
    background: "var(--bg-panel, white)", boxShadow: "0 2px 8px rgba(0,0,0,.16)",
    pointerEvents: "none", overflow: "hidden", contain: "strict", zIndex: "10120",
  });
  const viewport = document.createElementNS(SVG_NS, "svg");
  viewport.setAttribute("width", "100%");
  viewport.setAttribute("height", "100%");
  viewport.setAttribute("preserveAspectRatio", "none");
  viewport.setAttribute("focusable", "false");
  lens.append(viewport);
  const crosshair = document.createElementNS(SVG_NS, "svg");
  crosshair.setAttribute("viewBox", "0 0 158 158");
  crosshair.setAttribute("focusable", "false");
  Object.assign(crosshair.style, { position: "absolute", inset: "0", width: "100%", height: "100%" });
  for (const [color, width] of [["white", "2"], ["#1769aa", "1"]]) {
    const lines = document.createElementNS(SVG_NS, "path");
    lines.setAttribute("d", "M0 79H158 M79 0V158");
    lines.setAttribute("stroke", color);
    lines.setAttribute("stroke-width", width);
    crosshair.append(lines);
  }
  lens.append(crosshair);
  // Root mounting keeps viewport coordinates independent of the editor's body zoom.
  // 하네스에서 편집 창은 일반 모달보다 높다. 문서에 붙이는 렌즈도 그 창 바로 위에 둔다.
  const modal = surface.closest('.modal-overlay');
  const level = modal && Number(getComputedStyle(modal).zIndex);
  if (level >= Number(lens.style.zIndex)) lens.style.zIndex = String(level + 1);
  document.documentElement.append(lens);
  return { lens, viewport };
}

export function createPointerMagnifier({ surface, sample, available, id = "crop-magnifier", dragging = true }) {
  let lens = null, viewport = null, content = null, incoming = null, extras = null, frame = null, pointer = null, panning = false;
  // 지금 보이는 그림·읽는 중인 그림의 열쇠(판 번호). 열쇠가 없는 표본은 주소 문자열 그대로 견준다.
  let contentKey = null, incomingKey = null;
  const events = new AbortController();
  // 12-02: 숨긴 렌즈에 <use href="#scene">를 남겨 두면 WebKit이 장면이 바뀔 때마다 보이지 않는 거울을 다시 만든다
  // (라벨·자르기·지우개 도구를 한 번 쓴 뒤 끌기·확대가 3~10배 느려짐). 숨길 때 href를 떼고 다음에 보일 때 다시 붙인다.
  const detachMirror = () => {
    if (content?.localName !== "use") return;
    content.removeAttribute("href");
    contentKey = null;
  };
  const hide = () => {
    pointer = null;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    if (lens) lens.hidden = true;
    detachMirror();
  };
  const paint = () => {
    frame = null;
    if (!pointer || panning || !available() || !surface.isConnected) { hide(); return; }
    const source = sample(pointer);
    if (!source) { hide(); return; }
    if (!lens) ({ lens, viewport } = createLens(id, surface));
    const tag = source.width ? "image" : "use";
    if (content?.localName !== tag) {
      if (content?.localName === "use") unregisterSceneMirror(content);
      content = document.createElementNS(SVG_NS, tag); incoming = null; contentKey = incomingKey = null;
      viewport.replaceChildren(content);
      if (tag === "use") registerSceneMirror(content);
    }
    const key = source.hrefKey ?? source.href;
    if (contentKey !== key && incomingKey !== key) {
      if (tag === "image" && contentKey !== null) {
        // 11-26: 그림이 바뀌면(지우개로 지운 뒤 등) 새 그림을 다 읽은 뒤 바꿔 끼운다 — 읽는 동안 확대경이 하얗게 비어 깜박였다.
        const next = document.createElementNS(SVG_NS, "image");
        next.setAttribute("href", source.href);
        next.setAttribute("width", source.width); next.setAttribute("height", source.height);
        next.style.opacity = "0";
        content.after(next);
        incoming?.remove(); incoming = next; incomingKey = key;
        const swap = () => { if (!next.isConnected) return; next.style.opacity = ""; content?.remove(); content = next; contentKey = key; if (incoming === next) { incoming = null; incomingKey = null; } };
        next.addEventListener("load", swap, { once: true });
        next.addEventListener("error", swap, { once: true });
      } else { content.setAttribute("href", source.href); contentKey = key; }
    }
    if (source.width) {
      content.setAttribute("width", source.width);
      content.setAttribute("height", source.height);
    }
    // 11-26: 확대경 안에도 지울 자리(지우개 끝)와 그리고 있는 영역을 같은 좌표로 겹쳐 보인다.
    extras?.remove(); extras = null;
    if (source.overlays?.length) {
      extras = document.createElementNS(SVG_NS, "g");
      extras.append(...source.overlays);
      viewport.append(extras);
    }
    viewport.setAttribute("viewBox", `${source.x - source.spanX / 2} ${source.y - source.spanY / 2} ${source.spanX} ${source.spanY}`);
    const position = magnifierPosition(pointer.x, pointer.y, window.innerWidth, window.innerHeight);
    lens.style.transform = `translate(${position.x}px, ${position.y}px)`;
    lens.hidden = false;
  };
  const refresh = () => {
    if (!available() || panning) { hide(); return; }
    if (pointer && frame === null) frame = requestAnimationFrame(paint);
  };
  // Editors with pointer capture forward coordinates explicitly because their
  // capture handlers consume the event before it reaches the surface listener.
  const move = position => { pointer = { x: position.x, y: position.y }; refresh(); };
  const listen = (target, type, listener, options = {}) => target.addEventListener(type, listener, { ...options, signal: events.signal });
  listen(surface, "pointermove", event => {
    if (event.pointerType === "touch" || (event.buttons && (!dragging || event.buttons !== 1))) { hide(); return; }
    move({ x: event.clientX, y: event.clientY });
  });
  // 11-26: 포인터 잡기를 풀 때 오는 pointerleave로 확대경이 깜빡였다 — 포인터가 아직 위에 있으면 숨기지 않는다.
  listen(surface, "pointerleave", event => { const hit = document.elementFromPoint?.(event.clientX, event.clientY); if (!(hit && surface.contains(hit))) hide(); });
  listen(surface, "pointercancel", hide);
  listen(surface, "pointerdown", hide);
  // 12-03: 공통 자르기 영역(crop-region.js)이 안쪽에서 pointerdown을 멈춰(stopPropagation) 손가락으로 눌러도 확대경이 남았다 —
  // 손가락만 잡는 단계(capture)에서 숨긴다. 마우스는 그대로(11-26 지우개를 누를 때 확대경이 깜빡이지 않게).
  listen(surface, "pointerdown", event => { if (event.pointerType === "touch") hide(); }, { capture: true });
  listen(window, "blur", () => { panning = false; hide(); });
  listen(window, "resize", hide);
  listen(window, "scroll", hide, { capture: true, passive: true });
  listen(window, preferenceEvent, refresh);
  listen(window, "keydown", event => {
    if (event.code === "Space") { panning = true; hide(); }
    if (event.key === "Escape") hide();
  }, { capture: true });
  listen(window, "keyup", event => { if (event.code === "Space") panning = false; }, { capture: true });
  return { hide, refresh, move, destroy() { hide(); events.abort(); if (content?.localName === "use") unregisterSceneMirror(content); lens?.remove(); } };
}

export function attachCropMagnifier({ surface, image, inspector, available = () => true, id, context = "capture" }) {
  const lens = createPointerMagnifier({
    surface, id, available: () => cropMagnifierEnabled(context) && available(),
    sample: pointer => rasterMagnifierSample(image, pointer),
  });
  const removeToggle = mountCropMagnifierToggle(inspector, context);
  return { ...lens, destroy() { lens.destroy(); removeToggle(); } };
}
