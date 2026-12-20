/* ===== Canvas eraser (5E_image, ⇧E) =====
 * 12-01 사용자: 「지우개는 AI 결과 편집 것을 그대로」 — 방식(문질러 지우기·사각 영역·자유 영역), 굵기(기본 24px),
 * 끝 모양(원·사각), 지운 자리(흰색·투명, 기본 흰색), 확대경 켬/끔, 지우개 끝 미리보기, 파란 지울 자리 표시,
 * Esc로 도구 닫기를 AI 결과 편집 지우개(js/ai-image-local-erase.js)와 같게 맞춘다. 설정은 오른쪽 패널에 둔다.
 * 엔진은 그대로: 픽셀을 바꾸지 않고 이미지·SVG 객체에 분수 좌표 cutouts를 붙인다(이동·회전·크기 변경을 따라감).
 * 한 번 누르고 뗀 지우기 = 되돌리기 한 단계.
 */

import { screenToWorld } from "./viewport.js?v=1.7.0-four-session-integration";
import { getObjectBBox } from "./pick.js?v=1.7.0-four-session-integration";
import { tightenBoxObject } from "./cut-geometry.js?v=1.7.0-four-session-integration";
import { registerEscapeLayer, escapeLadder } from './escape-layers.js?v=1.7.0-four-session-integration';
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { squareBrushSegments } from './image-erase-mask.js?v=1.7.0-four-session-integration';
import { eraseShape, cutoutsForObject, thinPoints } from './erase-cutouts.js?v=1.7.0-four-session-integration';
import { createPointerMagnifier, svgMagnifierSample, cropMagnifierEnabled, mountCropMagnifierToggle } from './tools/pointer-magnifier.js?v=1.7.0-four-session-integration';

const SVG_NS = "http://www.w3.org/2000/svg";
const MIN_STEP_PX = 2;   // 화면 2px 이상 움직여야 새 점 기록(AI 지우개와 같음)
const MAX_POINTS = 4095; // AI 지우개와 같은 경로 길이 한도
// AI 결과 편집 지우개와 같은 기본 굵기(js/ai-image-local-erase.js DEFAULT_ERASE_DIAMETER). 캔버스에서는 화면 px.
export const CANVAS_ERASE_DEFAULT_DIAMETER = 24;
const ACCENT = '#0969da'; // 지울 자리 색 — AI 지우개와 같은 캔버스 선택색

let _state, _svg;
let _drawing = null;     // 드래그 중: { points:[{x,y}...], mode, tip, background, diameter, objects, pageId }
let _overlay = null;     // 지울 자리 미리보기 <g>
let _cursor = null;      // 지우개 끝(원·사각 고리) <g>
let _lastPointer = null; // 마지막 포인터(화면 좌표) — 굵기·끝 모양을 바꾸면 고리를 다시 그린다
let _bboxLayer = null;   // 지울 수 있는 대상 표시 <g>
let _bboxTimer = 0;
let _space = false;
let _seq = 0;
let _controls = null, _magnifier = null;
let _mode = 'brush', _tip = 'round', _background = 'white', _size = CANVAS_ERASE_DEFAULT_DIAMETER;

function isActive() { return _state.get().activeTool === "ERASE"; }
// 지울 수 있는 대상: 래스터 이미지와 내장 SVG 자산(둘 다 상자 + 마스크 구조).
function isErasable(o) { return !!o && (o.type === "image" || o.type === "svgAsset") && o.w > 0 && o.h > 0
  && !o.locked && !o.imageSelectionLocked && !(_state.get().layers || []).some(l=>l.id===o.layerId && l.visible===false); }

function syncUI(tool) {
  const on = tool === "ERASE";
  mountControls();
  // 12-02: 매 갱신마다 불리므로 hidden은 값이 다를 때만 쓴다(toggleAttribute는 같으면 쓰지 않는다).
  if (_controls) { if (_controls.hidden !== !on) _controls.hidden = !on; _controls.toggleAttribute('data-escape-layer', on); }
  syncCursorStyle();
  if (on) { scheduleBBoxes(); drawCursor(); }
  else { clearOverlay(); clearBBoxes(); hideCursor(); _drawing = null; _magnifier?.hide(); }
}
// AI 지우개처럼 문질러 지우기에서는 화살표 대신 지우개 끝 고리만 보인다. 사각·자유 영역은 십자.
function syncCursorStyle() {
  if (!_svg) return;
  _svg.style.cursor = !isActive() ? "" : _mode === 'brush' && !_space ? "none" : "crosshair";
}

function worldPos(e) { return screenToWorld(_svg, _state.get().viewBox, e.clientX, e.clientY); }
function worldPerPx() { const m=_svg.getScreenCTM();return m ? 1/Math.hypot(m.a,m.b) : _state.get().viewBox.w / (_svg.getBoundingClientRect().width || 1); }
function svgEl(tag, attrs = {}) { const n = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; }

/* ----- 대상 표시(지우개일 때: 주황=지울 수 있음, 회색=대상 아님) ----- */
function clearBBoxes() { if (_bboxLayer) { _bboxLayer.remove(); _bboxLayer = null; } }
function drawBBoxes() {
  clearBBoxes();
  if (!isActive()) return;
  const layer = svgEl("g", { "pointer-events": "none" });
  const sw = worldPerPx() * 0.8;
  for (const o of _state.get().objects) {
    let bb; try { bb = getObjectBBox(o); } catch (_) { bb = null; }
    if (!bb || bb.w <= 0 || bb.h <= 0) continue;
    layer.appendChild(svgEl("rect", { x: bb.x, y: bb.y, width: bb.w, height: bb.h, fill: "none",
      stroke: isErasable(o) ? "#e8590c" : "#adb5bd", "stroke-width": sw, "stroke-dasharray": `${sw * 3} ${sw * 2}`, opacity: "0.55" }));
  }
  _bboxLayer = layer;
  _svg.appendChild(layer);
}
// setTimeout (rAF는 비활성 탭·헤드리스에서 안 fired) — 렌더가 오버레이를 지운 뒤 재그림.
function scheduleBBoxes() { clearTimeout(_bboxTimer); _bboxTimer = setTimeout(drawBBoxes, 0); }

/* ----- 지울 자리 미리보기(AI 지우개와 같은 모양·색) ----- */
// 사각 끝으로 문지른 자리 — 구간마다 두 끝 정사각형의 껍질(실제로 지우는 모양 그대로).
function squarePathData(points, diameter) {
  return squareBrushSegments(thinPoints(points, diameter / 4), diameter).map(poly => 'M ' + poly.map(p => `${p.x} ${p.y}`).join(' L ') + ' Z').join(' ');
}
// 미리보기 도형들(그리는 중인 자리). 확대경 안에도 같은 것을 복제해 겹친다.
function previewShapes(d) {
  if (!d?.points?.length) return [];
  const pts = d.points, a = pts[0], b = pts.at(-1);
  if (d.mode === 'brush' && d.tip === 'square')
    return [svgEl('path', { d: squarePathData(pts, d.diameter), fill: ACCENT, 'fill-opacity': '.4', stroke: 'none' })];
  if (d.mode === 'brush')
    return [svgEl('path', { d: `M ${a.x} ${a.y} ` + (pts.length === 1 ? 'l .000001 0' : pts.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ')),
      fill: 'none', stroke: ACCENT, 'stroke-opacity': '.4', 'stroke-width': d.diameter, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })];
  const area = { fill: ACCENT, 'fill-opacity': '.12', stroke: ACCENT, 'stroke-width': '1.5', 'stroke-dasharray': '5 3', 'vector-effect': 'non-scaling-stroke' };
  if (d.mode === 'loop')
    return [svgEl('path', { d: `M ${a.x} ${a.y} ` + pts.slice(1).map(p => `L ${p.x} ${p.y}`).join(' ') + ' Z', ...area })];
  return [svgEl('rect', { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y), ...area })];
}
function clearOverlay() { if (_overlay) { _overlay.remove(); _overlay = null; } }
function renderOverlay() {
  clearOverlay();
  const shapes = previewShapes(_drawing);
  if (!shapes.length) return;
  const g = svgEl("g", { "pointer-events": "none" });
  g.dataset.ui = 'erase-preview';
  g.append(...shapes);
  _overlay = g;
  _svg.appendChild(g);
  if (_cursor) _svg.appendChild(_cursor); // 고리는 늘 위에
}

/* ----- 지우개 끝(AI 지우개처럼 검은 3px + 흰 1px 고리, 원·사각) ----- */
function cursorRings(p, color = null) {
  const r = _size * worldPerPx() / 2, out = [];
  for (const [stroke, width, cls] of [['#111', 3, 'canvas-erase-ring-outer'], ['#fff', 1, 'canvas-erase-ring-inner']]) {
    const ring = _tip === 'square'
      ? svgEl('rect', { x: p.x - r, y: p.y - r, width: 2 * r, height: 2 * r })
      : svgEl('circle', { cx: p.x, cy: p.y, r });
    ring.setAttribute('fill', 'none'); ring.setAttribute('stroke', color || stroke); ring.setAttribute('stroke-width', width);
    ring.setAttribute('vector-effect', 'non-scaling-stroke'); ring.setAttribute('class', cls);
    out.push(ring);
  }
  return out;
}
function hideCursor() { if (_cursor) { _cursor.remove(); _cursor = null; } }
function cursorAvailable() { return isActive() && _mode === 'brush' && !_space && _lastPointer; }
function drawCursor() {
  if (!cursorAvailable()) { hideCursor(); return; }
  const hit = document.elementFromPoint?.(_lastPointer.clientX, _lastPointer.clientY);
  if (hit && !_svg.contains(hit)) { hideCursor(); return; }
  if (!_cursor) { _cursor = svgEl('g', { 'pointer-events': 'none' }); _cursor.dataset.ui = 'erase-cursor'; }
  _cursor.replaceChildren(...cursorRings(worldPos(_lastPointer)));
  _svg.appendChild(_cursor);
}

/* ----- 확대경(AI 지우개와 같은 켬/끔 — 같은 설정 'erase'를 함께 쓴다) ----- */
function magnifierSample(pointer) {
  const source = svgMagnifierSample(_svg, pointer);
  if (!source) return null;
  const overlays = previewShapes(_drawing);
  if (_mode === 'brush') overlays.push(...cursorRings({ x: source.x, y: source.y }));
  source.overlays = overlays;
  return source;
}

/* ----- 포인터: 누르고 끌고 놓으면 한 번 지운다 ----- */
function trackPointer(e) {
  _lastPointer = { clientX: e.clientX, clientY: e.clientY };
  // 다른 도구(눈금자 안내선 등)가 커서를 되돌렸으면 다시 맞춘다.
  const want = _mode === 'brush' && !_space ? 'none' : 'crosshair';
  if (_svg.style.cursor !== want) syncCursorStyle();
  drawCursor();
  _magnifier?.move({ x: e.clientX, y: e.clientY });
}
function addPoint(e, finalize) {
  const cur = worldPos(e), d = _drawing;
  if (d.mode === 'rect') { d.points[1] = cur; return; }
  const last = d.points.at(-1);
  if (d.points.length < MAX_POINTS && (Math.hypot(cur.x - last.x, cur.y - last.y) >= MIN_STEP_PX * worldPerPx() || finalize)) d.points.push(cur);
}
function onDown(e) {
  if (!isActive() || e.button !== 0 || _space) return;
  const p = worldPos(e), s = _state.get();
  _drawing = { points: [p], mode: _mode, tip: _tip, background: _background, diameter: _size * worldPerPx(), objects: s.objects, pageId: s.activePageId };
  renderOverlay();
  trackPointer(e);
}
function onMove(e) {
  if (!isActive()) return;
  const overCanvas = e.target instanceof Node && _svg.contains(e.target);
  if (!_drawing) { if (overCanvas) trackPointer(e); else { _lastPointer = null; hideCursor(); } return; }
  addPoint(e, false);
  renderOverlay();
  trackPointer(e);
}
function onUp(e) {
  if (!_drawing) return;
  if (e && typeof e.clientX === "number") addPoint(e, true);
  const d = _drawing;
  _drawing = null;
  clearOverlay();
  applyErase(d);
  _magnifier?.refresh();
}
function cancel() { _drawing = null; clearOverlay(); }

/* ----- 지우기 한 번 = 되돌리기 한 단계 ----- */
function applyErase(d) {
  const minArea = Math.pow(worldPerPx() * 2, 2);
  const shape = eraseShape({ mode: d.mode, tip: d.tip, points: d.points, diameter: d.diameter, minArea });
  if (!shape) return;
  const stamp = Date.now().toString(36);
  const map = new Map();
  for (const o of _state.get().objects) {
    if (!isErasable(o)) continue;
    const cuts = cutoutsForObject(o, shape, d.background, () => `cut_${stamp}_${++_seq}`);
    if (cuts.length) map.set(o.id, cuts);
  }
  if (!map.size) return;
  _state.update((s) => {
    const snapshot = jsonClone(s.objects);
    s.objects = s.objects.map((o) => {
      const cuts = map.get(o.id);
      if (!cuts) return o;
      const next = JSON.parse(JSON.stringify(o));
      // 기존 cutouts를 지우지 않고 이어붙인다 — 여러 번 지울 수 있어야 한다.
      next.cutouts = [...(Array.isArray(next.cutouts) ? next.cutouts : []), ...cuts];
      return next;
    });
    s.undoStack.push(snapshot);
    s.redoStack = [];
  });
}

/* ----- [여백 정리] — 선택한 상자형 객체의 상자를 보이는 그림에 맞춘다 -----
 * 자르기·지우기는 이미 자동으로 좁히지만, 옛 파일이나 여러 번 손댄 객체를 위해 손으로
 * 부를 수 있는 경로를 따로 둔다. 선택이 없으면 전체를 훑는다. Undo 1스텝.
 * 바뀐 객체 수를 반환(0이면 아무것도 안 함). */
export function trimSelectedBoxMargins() {
  if (!_state) return 0;
  const s = _state.get();
  const sel = new Set(s.selectedIds || []);
  const targets = s.objects.filter((o) => isErasable(o) && (sel.size === 0 || sel.has(o.id)));
  const map = new Map();
  for (const o of targets) {
    const t = tightenBoxObject(o);
    if (t) map.set(o.id, t);
  }
  if (!map.size) return 0;
  _state.update((s2) => {
    const snapshot = jsonClone(s2.objects);
    s2.objects = s2.objects.map((o) => map.get(o.id) || o);
    s2.undoStack.push(snapshot);
    s2.redoStack = [];
  });
  return map.size;
}

/* ----- 설정 칸: AI 결과 편집 지우개 설정과 같은 단추·이름·순서(오른쪽 패널, 지우개일 때만 보임) ----- */
function controlsMarkup() {
  return '<div class="canvas-erase-title">지우개</div>'
    + '<div class="canvas-erase-modes" role="group" aria-label="지우개 방식">'
    + '<button type="button" data-canvas-erase-mode="brush" aria-pressed="true">문질러 지우기</button>'
    + '<button type="button" data-canvas-erase-mode="rect" aria-pressed="false">사각 영역</button>'
    + '<button type="button" data-canvas-erase-mode="loop" aria-pressed="false">자유 영역</button></div>'
    + `<label>굵기 <input type="range" min="1" max="80" value="${CANVAS_ERASE_DEFAULT_DIAMETER}" data-canvas-erase-size aria-label="지우개 굵기"><output data-canvas-erase-size-value>${CANVAS_ERASE_DEFAULT_DIAMETER} px</output></label>`
    + '<label>끝 모양 <select data-canvas-erase-tip aria-label="지우개 끝 모양"><option value="round">원</option><option value="square">사각</option></select></label>'
    + '<label>지운 자리 <select data-canvas-erase-background aria-label="지운 자리 배경"><option value="white">흰색</option><option value="transparent">투명</option></select></label>'
    + '<span class="canvas-erase-magnifier"></span>'
    + '<small>이미지·SVG 그림만 지웁니다. 한 번 지울 때마다 실행 취소 한 단계. Esc: 도구 닫기</small>';
}
function refreshControls() {
  if (!_controls) return;
  for (const b of _controls.querySelectorAll('[data-canvas-erase-mode]')) b.setAttribute('aria-pressed', String(b.dataset.canvasEraseMode === _mode));
  const size = _controls.querySelector('[data-canvas-erase-size]'), tip = _controls.querySelector('[data-canvas-erase-tip]');
  size.value = String(_size); size.disabled = _mode !== 'brush';
  tip.value = _tip; tip.disabled = _mode !== 'brush';
  _controls.querySelector('[data-canvas-erase-background]').value = _background;
  _controls.querySelector('[data-canvas-erase-size-value]').textContent = `${_size} px`;
}
function buildControls() {
  const box = document.createElement('div');
  box.id = 'canvas-erase-options'; box.className = 'canvas-erase-options'; box.dataset.canvasEraseOptions = '';
  box.setAttribute('role', 'group'); box.setAttribute('aria-label', '캔버스 지우개 설정');
  box.innerHTML = controlsMarkup();
  mountCropMagnifierToggle(box.querySelector('.canvas-erase-magnifier'), 'erase', '확대경');
  // 설정 칸 클릭이 패널의 객체 선택 처리로 번지지 않게 한다.
  box.addEventListener('click', e => e.stopPropagation());
  for (const b of box.querySelectorAll('[data-canvas-erase-mode]')) b.addEventListener('click', () => {
    cancel(); _mode = b.dataset.canvasEraseMode; refreshControls(); syncCursorStyle(); drawCursor(); _magnifier?.refresh();
  });
  box.querySelector('[data-canvas-erase-size]').addEventListener('input', e => {
    cancel(); _size = Math.max(1, Math.min(80, Number(e.target.value) || CANVAS_ERASE_DEFAULT_DIAMETER)); refreshControls(); drawCursor();
  });
  box.querySelector('[data-canvas-erase-tip]').addEventListener('change', e => {
    cancel(); _tip = e.target.value === 'square' ? 'square' : 'round'; refreshControls(); drawCursor();
  });
  box.querySelector('[data-canvas-erase-background]').addEventListener('change', e => {
    cancel(); _background = e.target.value === 'transparent' ? 'transparent' : 'white'; refreshControls();
  });
  // 12-03 Esc 사다리(밤샘 F007): ① 문지르던 것 취소 → ② 선택 해제 → ③ 선택 도구로.
  registerEscapeLayer(box, escapeLadder([
    { when: () => !!_drawing, run: cancel },
    { when: () => (_state.get().selectedIds || []).length > 0, run: () => _state.update(s => { s.selectedIds = []; s.targetedId = null; }) },
    { when: () => true, run: () => _state.update(s => { s.activeTool = 'V'; }) },
  ]));
  return box;
}
// 오른쪽 패널(가르기 모드 탭과 같은 자리). 패널이 다시 그려져 빠지면 다시 붙인다.
function mountControls() {
  if (_controls?.isConnected) return;
  const host = document.getElementById('panel-right') || _svg.closest('.canvas-wrap');
  if (!host) return;
  if (!_controls) { _controls = buildControls(); refreshControls(); }
  host.prepend(_controls);
}

export function initEraseTool(state, svg) {
  _state = state; _svg = svg;
  _magnifier = createPointerMagnifier({ surface: svg, id: 'canvas-erase-magnifier',
    available: () => isActive() && cropMagnifierEnabled('erase') && !_space, sample: magnifierSample });
  state.subscribe((s) => {
    if (_drawing && (s.objects !== _drawing.objects || s.activePageId !== _drawing.pageId)) cancel();
    syncUI(s.activeTool);
    _magnifier.refresh();
  });
  syncUI(state.get().activeTool);
  svg.addEventListener("mousedown", onDown);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  svg.addEventListener("mouseleave", () => { if (!_drawing) { _lastPointer = null; hideCursor(); } });
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && !_space) { _space = true; hideCursor(); syncCursorStyle(); } });
  window.addEventListener("keyup", (e) => { if (e.code === "Space") { _space = false; syncCursorStyle(); drawCursor(); } });
  window.addEventListener('blur', () => { _space = false; cancel(); hideCursor(); syncCursorStyle(); });
}
