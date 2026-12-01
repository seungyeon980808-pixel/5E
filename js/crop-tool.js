/* ===== CROP TOOL — 캔버스 「자르기」(E) =====
// 1.7.3 시안 23 「자르기 통일」: AI 결과 편집·라이브러리와 같은 공통 부품(crop-region.js)을 캔버스 위에 띄운다.
//   · 고른 그림(이미지·SVG 자산) 위에서 끌면 영역만 생긴다. 손잡이·방향키로 고치고 막대에서 끝낸다.
//   · [✂ 자르기 ↩] = 영역 **안만 남긴다**(사진 앱의 자르기). 여러 장을 골랐으면 영역이 걸친 그림만. ⌘Z 한 단계.
//   · [⧉ 복사 ⌘C] = 영역 부분을 새 그림으로 5E 클립보드에(⌘C와 같은 길). 원본은 그대로.
//   · Esc = 영역 버림, 영역이 없을 때 한 번 더 = 선택 도구. 자른 뒤에도 도구는 남는다.
//   · 고른 그림이 없으면 안내만 하고, 그림을 누르면 고른다.
// 경로를 그어 조각으로 나누는 옛 동작은 「가르기」(cut-tool.js, ⌘E)다.
//
// 부품의 host는 「고른 그림 범위 ∩ 보이는 캔버스」를 덮는 요소다. 화면을 옮기거나 키우면 host가 바뀌므로
// 영역은 여기서 세계 좌표(mm)로 들고 있다가 host가 바뀔 때마다 부품에 다시 넣는다. */
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { createCropRegion, cropMagnifierOn } from "./crop-region.js?v=1.7.0-four-session-integration";
import { isBoxCuttable, cropBoxToRegion } from "./cut-geometry.js?v=1.7.0-four-session-integration";
import { getObjectBBox, pickSelectableObjectFromEvent } from "./pick.js?v=1.7.0-four-session-integration";
import { worldToScreen } from "./viewport.js?v=1.7.0-four-session-integration";
import { simplifyRDP } from "./geometry.js?v=1.7.0-four-session-integration";
import { copyObjectsToClip } from "./editor-clipboard.js?v=1.7.0-four-session-integration";
import { hasBlockingModal } from "./platform.js?v=1.7.0-four-session-integration";
import { createPointerMagnifier, svgMagnifierSample } from "./tools/pointer-magnifier.js?v=1.7.0-four-session-integration";

export const CROP_TOOL = "CROP";
const FREE_EPS_PX = 1;   // 자유형 경로 단순화 허용오차(화면 px)

let _state, _svg, _wrap;
let _host = null, _crop = null, _abort = null, _magnifier = null;
let _origin = { x: 0, y: 0 }, _size = { w: 1, h: 1 };   // host가 덮는 세계 범위
let _world = null;        // 지금 영역(세계 좌표)
let _targetKey = "", _layoutKey = "", _hintKey = "";
let _syncing = false, _space = false, _frame = 0;

const isActive = (s = _state.get()) => s.activeTool === CROP_TOOL;
function croppable(o, s) {
  return isBoxCuttable(o) && o.w > 0 && o.h > 0 && !o.locked && !o.imageSelectionLocked
    && !(s.layers || []).some((l) => l.id === o.layerId && l.visible === false);
}
function targetsOf(s) {
  const selected = new Set(s.selectedIds || []);
  return s.objects.filter((o) => selected.has(o.id) && croppable(o, s));
}
const formatMm = (w, h) => `${w.toFixed(1)} × ${h.toFixed(1)} mm`;   // 캔버스 세계 단위 = mm

const toWorld = (region) => region.shape === "free"
  ? { shape: "free", points: region.points.map((p) => ({ x: p.x + _origin.x, y: p.y + _origin.y })) }
  : { shape: "rect", rect: { ...region.rect, x: region.rect.x + _origin.x, y: region.rect.y + _origin.y } };
const toLocal = (region) => region.shape === "free"
  ? { shape: "free", points: region.points.map((p) => ({ x: p.x - _origin.x, y: p.y - _origin.y })) }
  : { shape: "rect", rect: { ...region.rect, x: region.rect.x - _origin.x, y: region.rect.y - _origin.y } };

function publishHint(hasTarget) {
  const key = hasTarget ? "target" : "empty";
  if (_hintKey === key) return;
  _hintKey = key;
  window.dispatchEvent(new CustomEvent("5e:tool-mode-hint", { detail: hasTarget ? {
    title: "✂ 자르기",
    action: "그림 위에서 끌어 남길 영역을 정하세요. 손잡이로 고치고 Enter로 자릅니다.",
    keys: "Enter: 자르기 · Ctrl+C: 복사 · Tab: 사각형/자유형 · Shift: 비율 고정 · 방향키: 이동 · Ctrl+방향키: 크기 · Esc: 취소",
    activeKeys: ["Enter", "Tab", "Shift"],
  } : {
    title: "✂ 자르기",
    action: "자를 그림을 먼저 고르세요. 그림을 누르면 고릅니다.",
    keys: "Esc: 선택 도구",
  } }));
}

function unionBox(targets) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const o of targets) {
    let b; try { b = getObjectBBox(o); } catch { b = null; }
    if (!b || !(b.w > 0) || !(b.h > 0)) continue;
    x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
  }
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

function mount() {
  if (_crop) return;
  _abort = new AbortController();
  _host = document.createElement("div");
  _host.className = "canvas-crop-host";
  _host.dataset.canvasCropHost = "";
  _wrap.append(_host);
  _crop = createCropRegion({
    host: _host, size: () => _size, formatSize: formatMm, signal: _abort.signal,
    actions: [
      { id: "crop", label: "자르기", key: "↩", icon: "cut", primary: true },
      { id: "copy", label: "복사", key: "⌘C", icon: "copy" },
    ],
    onAction: (id, region) => (id === "copy" ? copyRegion(toWorld(region)) : cropRegion(toWorld(region))),
    onChange: (region) => { if (!_syncing) _world = region ? toWorld(region) : null; },
    onExit: exitTool,
    magnifier: (on) => { if (on) _magnifier?.refresh(); else _magnifier?.hide(); },
  });
  const signal = _abort.signal;
  // host가 캔버스를 덮으므로 화면 옮기기(가운데 단추)·휠은 캔버스로 넘긴다. Space 끌기는 layout()이 host를 비켜 준다.
  _host.addEventListener("wheel", (e) => { e.preventDefault(); _svg.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false, signal });
  _host.addEventListener("mousedown", (e) => { if (e.button === 1) { e.preventDefault(); _svg.dispatchEvent(new MouseEvent("mousedown", e)); } }, { signal });
  _magnifier = createPointerMagnifier({
    surface: _host, id: "crop-tool-magnifier",
    available: () => isActive() && cropMagnifierOn() && !_space,
    sample: (pointer) => svgMagnifierSample(_svg, pointer),
  });
}
function unmount() {
  _magnifier?.destroy(); _magnifier = null;
  _abort?.abort(); _abort = null;
  _crop?.destroy(); _crop = null;
  _host?.remove(); _host = null;
  _world = null; _targetKey = ""; _layoutKey = "";
}

function layout(box) {
  const s = _state.get(), R = _svg.getBoundingClientRect(), W = _wrap.getBoundingClientRect();
  const a = worldToScreen(_svg, s.viewBox, box.x, box.y), b = worldToScreen(_svg, s.viewBox, box.x + box.w, box.y + box.h);
  const scale = (b.x - a.x) / box.w;   // 화면 px / 세계 단위
  const left = Math.max(a.x, R.left), top = Math.max(a.y, R.top), right = Math.min(b.x, R.right), bottom = Math.min(b.y, R.bottom);
  const visible = right - left > 2 && bottom - top > 2 && scale > 0;
  _host.hidden = !visible;
  _host.style.pointerEvents = _space ? "none" : "";
  if (!visible) return;
  const k = W.width / (_wrap.offsetWidth || W.width || 1) || 1;   // body zoom(--ui-zoom) 보정
  Object.assign(_host.style, { left: `${(left - W.left) / k}px`, top: `${(top - W.top) / k}px`, width: `${(right - left) / k}px`, height: `${(bottom - top) / k}px` });
  _origin = { x: box.x + (left - a.x) / scale, y: box.y + (top - a.y) / scale };
  _size = { w: (right - left) / scale, h: (bottom - top) / scale };
  const key = [_origin.x, _origin.y, _size.w, _size.h].map((v) => v.toFixed(4)).join(",");
  if (key === _layoutKey) return;
  _layoutKey = key;
  _syncing = true;
  try { _crop.region = _world ? toLocal(_world) : null; } finally { _syncing = false; }
}

function sync() {
  const s = _state.get();
  if (!isActive(s)) { if (_crop) unmount(); _hintKey = ""; return; }
  _svg.style.cursor = "";
  const targets = targetsOf(s), box = targets.length ? unionBox(targets) : null;
  publishHint(!!box);
  if (!box) { if (_crop) unmount(); return; }
  mount();
  const key = targets.map((o) => o.id).join("|");
  if (key !== _targetKey) { _targetKey = key; _world = null; _layoutKey = ""; }
  _crop.setEnabled(!hasBlockingModal());
  layout(box);
}
// 화면 배치(패널 접기·창 크기)가 끝난 뒤의 자리로 한 번 더 맞춘다.
function scheduleSync() { sync(); cancelAnimationFrame(_frame); _frame = requestAnimationFrame(sync); }

function worldRegion(region) {
  if (region.shape !== "free") return region;
  const s = _state.get(), eps = FREE_EPS_PX * s.viewBox.w / (_svg.getBoundingClientRect().width || 1);
  const points = simplifyRDP(region.points.slice(), eps);
  return { shape: "free", points: points.length >= 3 ? points : region.points };
}
function croppedTargets(region) {
  const s = _state.get(), world = worldRegion(region), out = [];
  for (const o of targetsOf(s)) {
    const next = cropBoxToRegion(o, world);
    if (next) out.push({ before: o, next });
  }
  return out;
}
// 주 단추: 영역 안만 남긴다. 되돌리기 한 단계.
function cropRegion(region) {
  const changed = croppedTargets(region).filter(({ before, next }) => JSON.stringify(before) !== JSON.stringify(next));
  if (!changed.length) return true;
  const map = new Map(changed.map(({ next }) => [next.id, next]));
  _state.update((s) => {
    s.undoStack.push(jsonClone(s.objects));
    s.redoStack = [];
    s.objects = s.objects.map((o) => map.get(o.id) || o);
  });
  return true;
}
// 복사: 영역 부분을 새 그림으로 5E 클립보드에(⌘C와 같은 길). 원본·영역은 그대로 둔다.
function copyRegion(region) {
  const pieces = croppedTargets(region).map(({ next }) => next);
  if (pieces.length) copyObjectsToClip(pieces, _state.get());
  return false;
}
function exitTool() { _state.update((s) => { s.activeTool = "V"; s.draft = null; }); }

export function initCropTool(svg, state) {
  _state = state; _svg = svg; _wrap = svg.closest(".canvas-wrap");
  if (!_wrap) return;
  state.subscribe(scheduleSync);
  window.addEventListener("resize", scheduleSync);
  window.addEventListener("5e:panel-layout-did-change", scheduleSync);
  // 고른 그림이 없거나 다른 그림을 누르면 그 그림을 고른다.
  svg.addEventListener("mousedown", (e) => {
    if (!isActive() || e.button !== 0 || _space) return;
    const s = state.get(), hit = pickSelectableObjectFromEvent(svg, s, e);
    if (!hit || !croppable(hit, s)) return;
    state.update((s2) => { s2.selectedIds = [hit.id]; s2.targetedId = null; });
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !_space) { _space = true; if (_host) _host.style.pointerEvents = "none"; }
    if (!isActive()) return;
    // 창이 캔버스를 덮고 있으면 부품이 Esc·Enter·방향키를 가져가지 않게 한다.
    _crop?.setEnabled(!hasBlockingModal());
    if ((_crop && !_host.hidden) || e.key !== "Escape" || hasBlockingModal()) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault(); exitTool();   // 고른 그림이 없을 때: Esc 한 번에 선택 도구
  }, true);
  const release = () => { _space = false; if (_host) _host.style.pointerEvents = ""; };
  window.addEventListener("keyup", (e) => { if (e.code === "Space") release(); }, true);
  window.addEventListener("blur", release);
  sync();
}
