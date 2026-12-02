/* ===== CROP TOOL — 캔버스 「자르기」(E)의 상자 모양 =====
// 1.7.3(사용자 12-01 자르기 정리): 자르기 도구는 모양 셋(상자 → 직선 → 자유곡선, Tab). 직선·곡선은 cut-tool.js가 바로 자르고,
// 상자만 여기서 공통 부품(crop-region.js)으로: 끌면 영역만 생기고 손잡이·방향키로 고친 뒤 막대(아이콘만)에서 끝낸다.
//   · [잘라내기 ↩] 영역 부분을 떼어 같은 자리에 따로 움직이는 조각으로(원본은 그 부분만 빈 채로). 선택 도구로 바꾸고 조각을 골라 둔다.
//   · [지우기 ⌫] 영역 부분만 지운다. · [복사 ⌘C] 보이는 그대로(텍스트·라벨 포함) 클립보드에 — 옛 「빠른 캡처」(quick-capture.js).
//   · 텍스트 말고 모두 자른다: 그림(이미지·SVG 자산)은 마스크로, 선·도형은 네 변으로 갈라서(cut-geometry.js cutVectorByBox).
//   · 고른 것이 있으면 그것만, 없으면 영역에 걸친 것 전부. 영역은 그림 밖까지 넓혀도 된다(부품이 보이는 캔버스 전체를 덮는다).
//   · Esc = 영역 버림, 영역이 없을 때 한 번 더 = 선택 도구. 자르기 중에는 선택 테두리를 그리지 않는다(render/scene.js).
//   · 확대경은 속성 패널의 모양 칸에서 켜고 끈다(cut-tool.js의 #cut-mode-tabs, cropMagnifierEnabled("canvas")).
// 영역은 세계 좌표(mm)로 들고 있다가 화면을 옮기거나 키워 host가 바뀔 때마다 부품에 다시 넣는다. */
import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { createCropRegion } from "./crop-region.js?v=1.7.0-four-session-integration";
import { isBoxCuttable, isCuttable, cropBoxToRegion, cutOutBoxRegion, cutVectorByBox } from "./cut-geometry.js?v=1.7.0-four-session-integration";
import { cropUsesBox } from "./cut-tool.js?v=1.7.0-four-session-integration";
import { copyVisibleRegion } from "./quick-capture.js?v=1.7.0-four-session-integration";
import { worldToScreen } from "./viewport.js?v=1.7.0-four-session-integration";
import { simplifyRDP } from "./geometry.js?v=1.7.0-four-session-integration";
import { inheritGroup, syncGroupsAfterCut } from "./cut-groups.js?v=1.7.0-four-session-integration";
import { escapeLadder } from "./escape-layers.js?v=1.7.0-four-session-integration";
import { hasBlockingModal } from "./platform.js?v=1.7.0-four-session-integration";
import { createPointerMagnifier, svgMagnifierSample, cropMagnifierEnabled } from "./tools/pointer-magnifier.js?v=1.7.0-four-session-integration";

export const CROP_TOOL = "CROP";
const FREE_EPS_PX = 1;   // 자유형 경로 단순화 허용오차(화면 px)

let _state, _svg, _wrap;
let _host = null, _crop = null, _abort = null, _magnifier = null;
let _origin = { x: 0, y: 0 }, _size = { w: 1, h: 1 };   // host가 덮는 세계 범위
let _world = null;        // 지금 영역(세계 좌표)
let _targetKey = "", _layoutKey = "", _hintKey = "";
let _syncing = false, _space = false, _frame = 0;

const isActive = (s = _state.get()) => s.activeTool === CROP_TOOL && cropUsesBox();
// 텍스트 말고 모두: 그림(이미지·SVG 자산)과 선·도형. 잠긴 것·숨긴 레이어·지연 자르기 선은 뺀다.
function croppable(o, s) {
  if (!o || o.locked || o.imageSelectionLocked || o.delayedCut) return false;
  if ((s.layers || []).some((l) => l.id === o.layerId && l.visible === false)) return false;
  return (isBoxCuttable(o) && o.w > 0 && o.h > 0) || isCuttable(o);
}
// 고른 것이 있으면 그것만, 없으면 보이는 것 전부 — 먼저 고르지 않아도 그 위를 바로 끌어 자른다(사용자 12-01).
function targetsOf(s) {
  const selected = new Set(s.selectedIds || []);
  const picked = s.objects.filter((o) => selected.has(o.id) && croppable(o, s));
  return picked.length ? picked : s.objects.filter((o) => croppable(o, s));
}
const formatMm = (w, h) => `${w.toFixed(1)} × ${h.toFixed(1)} mm`;   // 캔버스 세계 단위 = mm

const toWorld = (region) => region.shape === "free"
  ? { shape: "free", points: region.points.map((p) => ({ x: p.x + _origin.x, y: p.y + _origin.y })) }
  : { shape: "rect", rect: { ...region.rect, x: region.rect.x + _origin.x, y: region.rect.y + _origin.y } };
const toLocal = (region) => region.shape === "free"
  ? { shape: "free", points: region.points.map((p) => ({ x: p.x - _origin.x, y: p.y - _origin.y })) }
  : { shape: "rect", rect: { ...region.rect, x: region.rect.x - _origin.x, y: region.rect.y - _origin.y } };

function publishHint() {
  if (_hintKey === "box") return;
  _hintKey = "box";
  window.dispatchEvent(new CustomEvent("5e:tool-mode-hint", { detail: {
    title: "✂ 자르기 · 상자",
    action: "끌어서 영역을 정하고 손잡이로 고친 뒤 Enter로 자릅니다",
    full: "끌어서 영역을 정하세요(그림 밖까지 넓혀도 됩니다). 손잡이로 고친 뒤 Enter로 잘라냅니다.",
    keys: "Enter: 잘라내기 · Delete: 지우기 · Ctrl+C: 보이는 그대로 복사 · Tab: 모양 · Shift: 비율 고정 · 방향키: 이동 · Esc: 취소",
    activeKeys: ["Enter", "Delete", "Tab", "Shift"],
  } }));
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
    // 사용자 12-01: [잘라내기 ↩] 영역을 떼어 따로 움직이는 조각으로 · [지우기 ⌫] 영역만 지움 · [복사 ⌘C] 클립보드는 이때만.
    actions: [
      { id: "cutout", label: "잘라내기", key: "↩", icon: "cut", primary: true },
      { id: "erase", label: "지우기", key: "⌫", icon: "erase" },
      { id: "copy", label: "복사", key: "⌘C", icon: "copy" },
    ],
    shapes: ["rect"],   // 자유곡선은 「자르기 · 자유곡선」 모양이 맡는다. Tab은 cut-tool.js가 모양 바꾸기로 받는다.
    onAction: (id, region) => (id === "copy" ? copyRegion(toWorld(region)) : id === "erase" ? eraseRegion(toWorld(region)) : cutOutRegion(toWorld(region))),
    onChange: (region) => { if (!_syncing) _world = region ? toWorld(region) : null; },
    onExit: escapeCrop,
  });
  const signal = _abort.signal;
  // host가 캔버스를 덮으므로 화면 옮기기(가운데 단추)·휠은 캔버스로 넘긴다. Space 끌기는 layout()이 host를 비켜 준다.
  _host.addEventListener("wheel", (e) => { e.preventDefault(); _svg.dispatchEvent(new WheelEvent("wheel", e)); }, { passive: false, signal });
  _host.addEventListener("mousedown", (e) => { if (e.button === 1) { e.preventDefault(); _svg.dispatchEvent(new MouseEvent("mousedown", e)); } }, { signal });
  _magnifier = createPointerMagnifier({
    surface: _host, id: "crop-tool-magnifier",
    available: () => isActive() && cropMagnifierEnabled("canvas") && !_space,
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
  publishHint();
  // 자를 것이 없어도 상자는 뜬다(「복사」는 보이는 그대로라 무엇이든 된다). 부품이 보이는 캔버스 전체를 덮는다.
  const box = { ...s.viewBox };
  mount();
  const key = (s.selectedIds || []).join("|");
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
function worldPolygon(region) {
  const w = worldRegion(region);
  if (w.shape === "free") return w.points;
  const r = w.rect;
  return [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
}
// 영역이 걸친 그림마다 [구멍 난 나머지 | null, 떼어 낸 조각].
// 선·도형은 { before, rests:[밖 조각들], pieces:[안 조각들] }.
function splitTargets(region) {
  const poly = worldPolygon(region), out = [], world = worldRegion(region);
  for (const o of targetsOf(_state.get())) {
    if (isBoxCuttable(o)) {
      if (!cropBoxToRegion(o, world)) continue;   // 영역이 이 그림에 안 걸침
      const pieces = cutOutBoxRegion(o, poly);
      if (pieces) out.push({ before: o, rests: pieces[0] ? [pieces[0]] : [], pieces: [pieces[1]], keepId: true });
    } else if (world.rect) {
      const res = cutVectorByBox(o, world.rect);
      if (res) out.push({ before: o, rests: res.outside, pieces: res.inside, keepId: false, whole: res.whole });
    }
  }
  return out;
}
// 바꾼 조각들을 원래 자리(순서·레이어)에 넣는다. 그림은 나머지가 원래 id를 이어받는다(라벨 연결 등 유지).
function placeRest(o, hit, stamp) {
  if (hit.whole) return [];
  return hit.rests.map((r, i) => inheritGroup({ ...r, id: hit.keepId && i === 0 ? o.id : `obj_${stamp}_rest${++_pieceSeq}`, layerId: o.layerId, order: o.order }, o));
}
let _pieceSeq = 0;
// 주 단추 「잘라내기」: 영역 부분을 떼어 내 같은 자리에 따로 움직이는 조각으로. 원본은 그 부분만 빈 채로 남는다.
// 끝나면 선택 도구로 바꾸고 조각을 골라 둔다(바로 옮길 수 있게). 되돌리기 한 단계.
function cutOutRegion(region) {
  const split = splitTargets(region);
  if (!split.length) return true;
  const stamp = Date.now().toString(36), pieceIds = [];
  const byId = new Map(split.map((x) => [x.before.id, x]));
  _state.update((s) => {
    s.undoStack.push(jsonClone(s.objects));
    s.redoStack = [];
    const next = [];
    for (const o of s.objects) {
      const hit = byId.get(o.id);
      if (!hit) { next.push(o); continue; }
      if (hit.whole) { next.push(o); pieceIds.push(o.id); continue; }   // 영역이 통째로 덮으면 그대로 두고 고르기만
      next.push(...placeRest(o, hit, stamp));
      for (const p of hit.pieces) {
        const piece = { ...p, id: `obj_${stamp}_cutout${++_pieceSeq}`, layerId: o.layerId, order: o.order };
        next.push(piece); pieceIds.push(piece.id);
      }
    }
    s.objects = next;
    s.selectedIds = pieceIds; s.targetedId = null;
    s.activeTool = "V"; s.draft = null;
    syncGroupsAfterCut(s);
  });
  return true;
}
// 「지우기」: 영역 부분만 지운다(조각을 만들지 않는다). 그림 전체를 덮으면 그림을 지운다. 도구는 그대로.
function eraseRegion(region) {
  const split = splitTargets(region);
  if (!split.length) return true;
  const byId = new Map(split.map((x) => [x.before.id, x])), stamp = Date.now().toString(36);
  _state.update((s) => {
    s.undoStack.push(jsonClone(s.objects));
    s.redoStack = [];
    s.objects = s.objects.flatMap((o) => {
      const hit = byId.get(o.id);
      return hit ? placeRest(o, hit, stamp) : [o];
    });
    s.selectedIds = (s.selectedIds || []).filter((id) => s.objects.some((o) => o.id === id));
    syncGroupsAfterCut(s);
  });
  return true;
}
// 복사: 영역을 보이는 그대로(텍스트·라벨 포함) 클립보드에 — 옛 빠른 캡처. 원본·영역은 그대로 둔다.
function copyRegion(region) {
  const r = worldRegion(region).rect || (() => { const ps = worldPolygon(region), xs = ps.map((p) => p.x), ys = ps.map((p) => p.y); return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; })();
  if (!(r.w > 0) || !(r.h > 0)) return false;
  const a = worldToScreen(_svg, _state.get().viewBox, r.x, r.y), b = worldToScreen(_svg, _state.get().viewBox, r.x + r.w, r.y + r.h);
  void copyVisibleRegion(_state, r, { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y });
  return false;
}
function exitTool() { _state.update((s) => { s.activeTool = "V"; s.draft = null; }); }
// 12-03 Esc 사다리(밤샘 F007): 영역 버리기는 부품이 먼저 한다. 영역이 없으면 ② 선택 해제 → ③ 선택 도구로(한 번에 한 겹).
const escapeCrop = escapeLadder([
  { when: () => (_state.get().selectedIds || []).length > 0, run: () => _state.update((s) => { s.selectedIds = []; s.targetedId = null; }) },
  { when: () => true, run: exitTool },
]);

export function initCropTool(svg, state) {
  _state = state; _svg = svg; _wrap = svg.closest(".canvas-wrap");
  if (!_wrap) return;
  state.subscribe(scheduleSync);
  window.addEventListener("resize", scheduleSync);
  window.addEventListener("5e:panel-layout-did-change", scheduleSync);
  window.addEventListener("5e:cut-mode-change", () => { _hintKey = ""; scheduleSync(); });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && !_space) { _space = true; if (_host) _host.style.pointerEvents = "none"; }
    if (!isActive()) return;
    // 창이 캔버스를 덮고 있으면 부품이 Esc·Enter·방향키를 가져가지 않게 한다.
    _crop?.setEnabled(!hasBlockingModal());
    if ((_crop && !_host.hidden) || e.key !== "Escape" || hasBlockingModal()) return;
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    e.preventDefault(); escapeCrop();   // 상자가 안 보일 때도 같은 사다리(선택 해제 → 선택 도구)
  }, true);
  const release = () => { _space = false; if (_host) _host.style.pointerEvents = ""; };
  window.addEventListener("keyup", (e) => { if (e.code === "Space") release(); }, true);
  window.addEventListener("blur", release);
  sync();
}
