import { jsonClone } from "./json-clone.js?v=1.7.0-four-session-integration";
import { createPointerMagnifier, svgMagnifierSample, cropMagnifierEnabled, mountCropMagnifierToggle } from "./tools/pointer-magnifier.js?v=1.7.0-four-session-integration";
/* ===== CUT TOOL — 「자르기」(E)의 직선·자유곡선 + 「지연 자르기」(⌘E) =====
// 1.7.3(사용자 12-01 자르기 정리): 도구는 둘 — 자르기(CROP)와 지연 자르기(DELAYED_CUT). 둘 다 모양 셋을 Tab으로 바꾼다:
//   상자 → 직선 → 꺾은선 → 자유곡선(cut-confirm-icon.js CUT_SHAPES). 모양은 도구마다 기억한다(localStorage).
//   꺾은선(12-02): 누를 때마다 꼭짓점, 두 번 누르기·↩로 끝, ⌫ 마지막 점 빼기, Esc 취소, 첫 점을 다시 누르면 닫힌 모양(안쪽 떼어 내기).
//   · 자르기 · 상자 = crop-tool.js(영역 → 손잡이로 조정 → 막대: 잘라내기·지우기·복사).
//   · 자르기 · 직선/자유곡선 = 여기. 놓는 순간 바로 가른다(옛 「가르기」).
//   · 지연 자르기 = 여기. 상자·직선·곡선을 도형처럼 남겨 두고(옮기기·회전·손잡이), 속성 패널 빨간 벽돌 「자르기 확정」(⌘↩)으로 한꺼번에.
//   · 텍스트는 자르지 않는다. 옛 도구 id "CUT"은 tools.js에서 CROP으로 바뀐다.
//
//   · 자유롭게 그은 경로가 지나가는 객체를 교차점에서 분할한다(획=조각, 채운 영역=채운 두 조각).
//   · 모드 전환은 탭으로 하고, 각 모드의 Shift/Ctrl은 기존 도구의 규칙을 따른다.
//   · 커서는 크로스헤어. 실제로 잘리는 지점(교차점)을 드래그 중 빨간 점으로 표시.
// 분할 수학은 cut-geometry.js(순수 함수, Node 테스트 완료). 여기선 UI·포인터·
// 스토어 교체(Undo 1스텝)만 담당. */

import { screenToWorld, getRenderScale } from "./viewport.js?v=1.7.0-four-session-integration";
import { cutObject, isCuttable, cutCrossingPoints, isBoxCuttable, cutBoxObject, cutOutBoxRegion, cutVectorByPolygon, cropBoxToRegion } from "./cut-geometry.js?v=1.7.0-four-session-integration";
import { CUT_CONFIRM_ICON } from "./cut-confirm-icon.js?v=1.7.0-four-session-integration";
import { snapAngle } from "./geometry.js?v=1.7.0-four-session-integration";
import { simplifyRDP } from "./geometry.js?v=1.7.0-four-session-integration";
import { getObjectBBox } from "./pick.js?v=1.7.0-four-session-integration";
import { resolveEndpointSnap } from "./snap.js?v=1.7.0-four-session-integration";
import { setSnapPreview } from "./render.js?v=1.7.0-four-session-integration";

import { inheritGroup, syncGroupsAfterCut } from "./cut-groups.js?v=1.7.0-four-session-integration";
import { escapeLadder } from "./escape-layers.js?v=1.7.0-four-session-integration";
import { readCutShape, writeCutShape, toCanvasShape } from "./cut-shape-memory.js?v=1.7.0-four-session-integration";
import { snapKey, blocksCanvasShortcut, IS_MAC } from "./platform.js?v=1.7.0-four-session-integration";
const SVG_NS = "http://www.w3.org/2000/svg";
const CUT_CURSOR = "crosshair";
const MIN_STEP_PX = 2;   // 화면 2px 이상 움직여야 새 자유점 기록
const RDP_EPS_PX = 1.5;  // 자유경로 단순화 허용오차(화면 px)
const DELAYED_HIT_PX = 10;

let _state, _svg;
let _drawing = null;     // 드래그 중: { start:{x,y}, free:[{x,y}...], path:[{x,y}...] }
let _overlay = null;     // 임시 미리보기 <g> (빨간 경로 + 교차점 점)
let _bboxLayer = null;   // 전체 오브젝트 bbox 표시 <g>
let _bboxRaf = 0;
let _space = false;
let _idc = 0;

export function preferredCutSelectionIds(pieces) {
  const all = (pieces || []).map((piece) => piece?.id).filter(Boolean);
  const extracted = (pieces || [])
    .filter((piece) => (piece?.cutouts || []).some((cut) => cut?.type === "outside-poly"))
    .map((piece) => piece.id)
    .filter(Boolean);
  return extracted.length ? extracted : all;
}
let _pendingCuts = [];
let _pendingSeq = 0;
let _delayedDraft = null;  // { start, current, free[] }
let _delayedEdit = null;
let _delayedLayer = null;
let _delayedAction = null;
let _modeTabs = null;
// 모양: box | line | polyline | freehand. 12-03(밤샘 F039): 자르기·지연 자르기·AI 결과 편집이 고른 모양 「하나」를 같이 기억한다(cut-shape-memory.js).
const readMode = () => toCanvasShape(readCutShape());
const saveMode = (_k, v) => writeCutShape(v);
let _cutMode = readMode();
let _delayedMode = readMode();
// 자르기(CROP)가 지금 상자 모양인가 — crop-tool.js가 이것으로 자기 차례인지 안다.
export function cropUsesBox() { return _cutMode === "box"; }
let _suppressNextClick = false;
let _lineDrag = null;     // 직선: 끌어서 긋는 중 { start, end, dragged, delayed } — 두 번 누르기(click)와 둘 다 받는다(밤샘 F039)

/* 하단 안내 패널은 공용 tool-hint.js가 전담한다(자르기 포함 전 도구 공통 슬롯). */

// 「바로 자르기」(직선·자유곡선) 차례: 자르기 도구이고 상자가 아닐 때.
function isActive() { return _state.get().activeTool === "CROP" && _cutMode !== "box"; }
function isCropTool() { return _state.get().activeTool === "CROP"; }
function isDelayedActive() { return _state.get().activeTool === "DELAYED_CUT"; }
function activeMode() { return isDelayedActive() ? _delayedMode : _cutMode; }

function syncUI(tool) {
  const on = (tool === "CROP" && _cutMode !== "box") || tool === "DELAYED_CUT";
  if (on || tool !== "CROP") setCursor(on ? CUT_CURSOR : "");
  if (on) scheduleBBoxes();
  else { clearOverlay(); clearBBoxes(); _drawing = null; }
  if (!isDelayedActive()) { _delayedDraft = null; _delayedEdit = null; }
  renderDelayedCuts();
  updateDelayedAction();
  if (tool === "DELAYED_CUT") setDelayedMode(_delayedMode);
  else if (tool === "CROP") setCutMode(_cutMode);
}

function worldPos(e) { return screenToWorld(_svg, _state.get().viewBox, e.clientX, e.clientY); }
function worldPerPx() { return _state.get().viewBox.w / (_svg.getBoundingClientRect().width || 1); }
function setCursor(css) { _svg.style.cursor = css; }

const CUT_MODES = [["box", "상자"], ["line", "직선"], ["polyline", "꺾은선"], ["freehand", "자유곡선"]];
const CLOSE_PX = 8;      // 꺾은선: 첫 점에서 이만큼(화면 px) 안을 누르면 닫는다
function modeForActiveTool() { return isDelayedActive() ? _delayedMode : _cutMode; }
function setMode(mode) {
  if (!CUT_MODES.some(([value]) => value === mode)) return;
  // The tabs belong to the currently armed cut tool only.  Do not let a
  // stale/floating inspector tab change a mode while another tool is armed.
  if (isDelayedActive()) setDelayedMode(mode);
  else if (isCropTool()) setCutMode(mode);
}
function cycleMode(backward = false) {
  const current = modeForActiveTool();
  const index = CUT_MODES.findIndex(([value]) => value === current);
  const step = backward ? -1 : 1;
  const next = CUT_MODES[(index + step + CUT_MODES.length) % CUT_MODES.length][0];
  setMode(next);
}
function syncModeTabs() {
  if (!_modeTabs) return;
  const visible = isCropTool() || isDelayedActive();
  // 12-02: 매 갱신마다 불리므로 값이 다를 때만 쓴다.
  const setAttr = (node, name, value) => { if (node.getAttribute(name) !== value) node.setAttribute(name, value); };
  if (_modeTabs.hidden !== !visible) _modeTabs.hidden = !visible;
  const title = _modeTabs.querySelector(".cut-mode-tabs-title");
  const titleText = isDelayedActive() ? "지연 자르기 · 모양 (Tab)" : "자르기 · 모양 (Tab)";
  if (title && title.textContent !== titleText) title.textContent = titleText;
  setAttr(_modeTabs, "aria-hidden", String(!visible));
  const mode = modeForActiveTool();
  _modeTabs.querySelectorAll("[data-cut-mode]").forEach((b) => {
    const on = b.dataset.cutMode === mode;
    b.classList.toggle("is-active", on);
    setAttr(b, "aria-selected", String(on));
    setAttr(b, "tabindex", visible ? "0" : "-1");
  });
}
function ensureModeTabs() {
  if (_modeTabs?.isConnected) return;
  const panel = document.getElementById("panel-right");
  if (!panel) return;
  _modeTabs = document.createElement("div");
  _modeTabs.id = "cut-mode-tabs";
  _modeTabs.dataset.toolScope = "CROP,DELAYED_CUT";
  _modeTabs.setAttribute("role", "tablist");
  const title = document.createElement("div");
  title.className = "cut-mode-tabs-title";
  title.textContent = "자르기 · 모양 (Tab)";
  _modeTabs.appendChild(title);
  for (const [value, label] of CUT_MODES) {
    const b = document.createElement("button");
    b.type = "button"; b.role = "tab"; b.dataset.cutMode = value; b.textContent = label;
    b.addEventListener("click", (e) => {
      // Keep a mode-tab click inside the selected cut tool.  In particular,
      // it must not bubble into inspector/object-selection handlers.
      e.preventDefault();
      e.stopPropagation();
      if (!isCropTool() && !isDelayedActive()) return;
      setMode(value);
    });
    _modeTabs.appendChild(b);
  }
  mountCropMagnifierToggle(_modeTabs, "canvas", "확대경");
  panel.prepend(_modeTabs);
  syncModeTabs();
}

/* ----- 전체 오브젝트 bbox 표시(자르기 도구일 때: 파랑=자를 수 있음) ----- */
function clearBBoxes() { if (_bboxLayer) { _bboxLayer.remove(); _bboxLayer = null; } }
function drawBBoxes() {
  clearBBoxes();
  if (!isCropTool() && !isDelayedActive()) return;
  const layer = document.createElementNS(SVG_NS, "g");
  layer.setAttribute("pointer-events", "none");
  const sw = worldPerPx() * 0.8;
  for (const o of _state.get().objects) {
    let bb; try { bb = getObjectBBox(o); } catch (_) { bb = null; }
    if (!bb || bb.w <= 0 || bb.h <= 0) continue;
    const r = document.createElementNS(SVG_NS, "rect");
    r.setAttribute("x", bb.x); r.setAttribute("y", bb.y);
    r.setAttribute("width", bb.w); r.setAttribute("height", bb.h);
    r.setAttribute("fill", "none");
    if (o.delayedCut) continue;
    r.setAttribute("stroke", (isCuttable(o) || isBoxCuttable(o)) ? "#0969da" : "#adb5bd");
    r.setAttribute("stroke-width", sw);
    r.setAttribute("stroke-dasharray", `${sw * 3} ${sw * 2}`);
    r.setAttribute("opacity", "0.55");
    layer.appendChild(r);
  }
  _bboxLayer = layer;
  _svg.appendChild(layer);
}
// setTimeout (rAF는 비활성 탭·헤드리스에서 안 fired) — 렌더가 오버레이를 지운 뒤 재그림.
function scheduleBBoxes() { clearTimeout(_bboxRaf); _bboxRaf = setTimeout(drawBBoxes, 0); }

/* ----- 지연 자르기: 임시 절단선 ----------------------------------------- */
// 「자를 곳」 목록은 따로 들지 않고 문서의 delayedCut 객체에서 만든다 — 실행 취소·다시 실행·삭제·
// 페이지 바꾸기·파일 열기 뒤에도 목록과 문서가 어긋나지 않게(유령 「자를 곳 1개」, 안 보이는 고아 선).
function syncPendingCuts(objects = _state.get().objects) {
  const known = new Map(_pendingCuts.map((c) => [c.objectId, c]));
  _pendingCuts = (objects || []).filter((o) => o?.delayedCut === true)
    .map((o) => known.get(o.id) || { id: `delayed-cut-${++_pendingSeq}`, objectId: o.id });
  if (_delayedEdit && !_pendingCuts.some((c) => c.id === _delayedEdit.id)) _delayedEdit = null;
}
// 자를 수 있는 대상: 자르기 · 상자(crop-tool.js croppable)·지우개와 같게 — 텍스트·지연 자르기 선·잠긴 것·
// 밑그림 잠금 그림·숨긴 레이어는 뺀다.
function isCutTarget(o, s = _state.get()) {
  if (!o || o.delayedCut || o.locked || o.imageSelectionLocked) return false;
  if ((s.layers || []).some((l) => l.id === (o.layerId ?? 1) && l.visible === false)) return false;
  return isCuttable(o) || isBoxCuttable(o);
}
function delayedObject(cut) {
  return _state.get().objects.find((o) => o.id === cut.objectId) || null;
}
function delayedPath(cut) {
  const o = delayedObject(cut);
  if (o?.type === "line") return [o.p1, o.p2];
  if (o?.points?.length >= 2) {
    const pts = o.points.map((p) => ({ x: p.x, y: p.y }));
    // 닫힌 꺾은선은 처음 점으로 돌아와 닫는다(상자는 이미 5점으로 닫혀 있다).
    if (o.closed && pts.length >= 3 && Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y) > 1e-9) pts.push({ ...pts[0] });
    return pts;
  }
  return cut.path || [cut.p1, cut.p2].filter(Boolean);
}
function pathDistance(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx === 0 && dy === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}
// 지연 자르기의 상자(닫힌 사각형 경로)면 그 사각형을, 아니면 null.
function rectOfPath(path) {
  if (!path || path.length !== 5) return null;
  const a = path[0], z = path[4];
  if (Math.abs(a.x - z.x) > 1e-6 || Math.abs(a.y - z.y) > 1e-6) return null;
  const xs = path.map((p) => p.x), ys = path.map((p) => p.y);
  const r = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  return r.w > 0 && r.h > 0 ? r : null;
}
// 닫힌 경로(상자·닫힌 꺾은선: 끝 점이 첫 점과 같은 4점 이상)면 그 다각형(겹친 끝 점은 뺀다), 아니면 null.
function regionOfPath(path) {
  if (!path || path.length < 4) return null;
  const a = path[0], z = path[path.length - 1];
  if (Math.abs(a.x - z.x) > 1e-6 || Math.abs(a.y - z.y) > 1e-6) return null;
  return path.slice(0, -1).map((p) => ({ x: p.x, y: p.y }));
}
// 닫힌 모양 하나로 대상 하나를 떼어 낸 조각들(안 조각이 마지막). 안 걸치면 null. 자르기 · 상자의 「잘라내기」와 같은 결과.
function regionPieces(o, poly) {
  if (isBoxCuttable(o)) {
    if (!cropBoxToRegion(o, { shape: "free", points: poly })) return null;
    const out = cutOutBoxRegion(o, poly);
    if (!out) return null;
    const list = out.filter(Boolean);
    list.insideFrom = list.length - 1;   // 떼어 낸 조각이 마지막
    return list;
  }
  const res = cutVectorByPolygon(o, poly);
  if (!res || res.whole) return null;
  const list = [...res.outside, ...res.inside];
  list.insideFrom = res.outside.length;
  return list;
}
function delayedStatus(path, source = _state.get().objects) {
  const region = regionOfPath(path);
  for (const o of source) {
    // 지연 자르기 가이드 자체·숨긴 것·잠긴 것은 절단 대상이 아니므로 유효성 판정에서 제외합니다.
    if (!isCutTarget(o)) continue;
    if (region) { if (regionPieces(o, region)) return "valid"; continue; }
    try { if (cutCrossingPoints(o, path).length === 2) return "valid"; } catch (_) { /* ignore */ }
  }
  return "empty";
}
function delayedHit(p) {
  const tol = DELAYED_HIT_PX * worldPerPx();
  let best = null;
  for (const cut of _pendingCuts) {
    const path = delayedPath(cut);
    let d = Infinity;
    for (let i = 1; i < path.length; i++) d = Math.min(d, pathDistance(p, path[i - 1], path[i]));
    if (d <= tol && (!best || d < best.d)) best = { cut, d };
  }
  return best && best.cut;
}
// 누른 자리의 지연 자르기 손잡이: 화면에 그려진 선택 손잡이(data-handle)가 먼저, 없으면 끝점·꼭짓점 가까이.
// 돌려주는 handle: "p0"/"p1"(직선 끝) · "pN"(꺾은선·상자 꼭짓점, 자유곡선은 두 끝만) · "nw"…"w"(테두리 상자).
function delayedHandleAt(e, p) {
  const el = e.target?.closest?.("[data-handle]");
  if (el?.dataset.id) {
    const cut = _pendingCuts.find((c) => c.objectId === el.dataset.id);
    if (cut && /^(p\d+|nw|n|ne|e|se|s|sw|w)$/.test(el.dataset.handle)) return { cut, handle: el.dataset.handle };
  }
  const tol = DELAYED_HIT_PX * worldPerPx();
  let best = null;
  for (const cut of _pendingCuts) {
    const o = delayedObject(cut);
    if (!o) continue;
    const pts = o.type === "line" ? [o.p1, o.p2] : (o.points || []);
    pts.forEach((q, i) => {
      if (o.type === "curve" && i !== 0 && i !== pts.length - 1) return;   // 자유곡선은 두 끝만
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (d <= tol && (!best || d < best.d)) best = { cut, handle: `p${i}`, d };
    });
  }
  return best;
}
const BOX_DIRS = new Set(["nw", "n", "ne", "e", "se", "s", "sw", "w"]);
function bboxOfPts(pts) {
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
// 손잡이를 끄는 동안 움직이지 않는 점(⌃ 각도 맞춤의 기준). 직선·자유곡선은 반대쪽 끝, 꺾은선은 앞 꼭짓점.
function delayedAnchor(edit) {
  const h = edit.handle, pts = edit.p1 ? [edit.p1, edit.p2] : edit.points;
  if (/^p\d+$/.test(h)) {
    const i = +h.slice(1);
    if (edit.p1) return pts[i === 0 ? 1 : 0];
    return pts[i > 0 ? i - 1 : Math.min(1, pts.length - 1)];
  }
  return edit.start;
}
// 손잡이로 모양 고치기 — 원래 모양(edit)에서 새로 계산한다(끄는 동안 쌓이는 오차 없음).
function reshapeDelayed(obj, edit, p) {
  const h = edit.handle;
  if (obj.type === "line") {
    // 끝 손잡이 = 그 끝만 옮긴다(반대 끝은 제자리 — 돌리기·늘이기).
    if (h === "p0") obj.p1 = { x: p.x, y: p.y };
    else if (h === "p1") obj.p2 = { x: p.x, y: p.y };
    return;
  }
  const orig = edit.points;
  const rect = obj.closed ? rectOfPath(orig) : null;
  if (BOX_DIRS.has(h) || (rect && /^p\d+$/.test(h))) {
    // 테두리 상자 손잡이(또는 상자의 모서리): 반대쪽을 고정하고 늘이거나 줄인다.
    const b = bboxOfPts(orig);
    let dir = h;
    if (!BOX_DIRS.has(h)) {
      const q = orig[+h.slice(1)];
      dir = (Math.abs(q.y - b.y) < 1e-9 ? "n" : "s") + (Math.abs(q.x - b.x) < 1e-9 ? "w" : "e");
    }
    const ax = dir.includes("w") ? b.x + b.w : dir.includes("e") ? b.x : null;
    const ay = dir.includes("n") ? b.y + b.h : dir.includes("s") ? b.y : null;
    const min = worldPerPx() * 4;
    const sx = ax === null || !(b.w > 0) ? 1 : Math.max(min, dir.includes("e") ? p.x - ax : ax - p.x) / b.w;
    const sy = ay === null || !(b.h > 0) ? 1 : Math.max(min, dir.includes("s") ? p.y - ay : ay - p.y) / b.h;
    obj.points = orig.map((q) => ({ x: ax === null ? q.x : ax + (q.x - ax) * sx, y: ay === null ? q.y : ay + (q.y - ay) * sy }));
    if (rect) { const r = bboxOfPts(obj.points); obj.points = rectanglePath({ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y + r.h }); }
    return;
  }
  if (!/^p\d+$/.test(h)) return;
  const i = +h.slice(1), n = orig.length;
  if (obj.type === "curve") {
    // 자유곡선의 끝 = 반대 끝을 축으로 곡선 전체를 돌리고 늘인다(모양은 그대로).
    const fixed = orig[i === 0 ? n - 1 : 0], moving = orig[i === 0 ? 0 : n - 1];
    const vx = moving.x - fixed.x, vy = moving.y - fixed.y, wx = p.x - fixed.x, wy = p.y - fixed.y;
    const L2 = vx * vx + vy * vy;
    if (!(L2 > 1e-12)) return;
    const a = (wx * vx + wy * vy) / L2, bb = (wy * vx - wx * vy) / L2;   // 복소수 w/v = 돌리기·늘이기
    obj.points = orig.map((q) => { const dx = q.x - fixed.x, dy = q.y - fixed.y; return { x: fixed.x + a * dx - bb * dy, y: fixed.y + bb * dx + a * dy }; });
    return;
  }
  // 꺾은선: 그 꼭짓점만. 닫힌 모양에서 첫 점과 끝 점이 겹쳐 있으면 둘 다.
  const next = orig.map((q) => ({ ...q }));
  next[i] = { x: p.x, y: p.y };
  const dup = n > 2 && Math.hypot(orig[0].x - orig[n - 1].x, orig[0].y - orig[n - 1].y) < 1e-9;
  if (dup && i === 0) next[n - 1] = { x: p.x, y: p.y };
  if (dup && i === n - 1) next[0] = { x: p.x, y: p.y };
  obj.points = next;
}
function clearDelayedLayer() {
  if (_delayedLayer) { _delayedLayer.remove(); _delayedLayer = null; }
}
function renderDelayedCuts() {
  clearDelayedLayer();
  if (!_svg || (!_pendingCuts.length && !_delayedDraft)) return;
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("pointer-events", "none");
  const sw = worldPerPx() * 1.6;
  const draw = (path, status, selected = false, draft = false) => {
    const line = document.createElementNS(SVG_NS, "polyline");
    line.setAttribute("points", path.map((p) => `${p.x},${p.y}`).join(" "));
    line.setAttribute("stroke", draft ? "#8b5cf6" : (status === "valid" ? "#e0313c" : "#8c959f"));
    line.setAttribute("stroke-width", selected ? sw * 1.7 : sw);
    line.setAttribute("stroke-dasharray", draft ? `${sw * 2} ${sw * 2}` : `${sw * 4} ${sw * 2}`);
    // SVG polyline은 열린 경로라도 기본 fill이 적용되면 시작점과 끝점을
    // 암묵적으로 연결해 면을 채운다. 지연 자르기는 오직 절단선만 보여야 한다.
    line.setAttribute("fill", "none");
    line.setAttribute("stroke-linecap", "round");
    g.appendChild(line);
    if (selected) {
      for (const p of [path[0], path[path.length - 1]]) {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", p.x); c.setAttribute("cy", p.y); c.setAttribute("r", sw * 3.2);
        c.setAttribute("fill", "#fff"); c.setAttribute("stroke", "#0969da"); c.setAttribute("stroke-width", sw);
        g.appendChild(c);
      }
    }
  };
  for (const cut of _pendingCuts) draw(delayedPath(cut), delayedStatus(delayedPath(cut), _state.get().objects), cut.id === _delayedEdit?.id);
  if (_delayedDraft) draw(delayedDraftPath(), "empty", false, true);
  _delayedLayer = g;
  _svg.appendChild(g);
}
function ensureDelayedAction() {
  if (_delayedAction && _delayedAction.isConnected) return;
  const panel = document.getElementById("panel-right");
  if (!panel) return;
  const box = document.createElement("div");
  box.id = "delayed-cut-action";
  // 12-01 사용자: 「자르기 확정」은 오른쪽 속성 패널에, 빨간 벽돌 아이콘으로. 모양 탭(#cut-mode-tabs) 바로 아래.
  box.innerHTML = `<div class="delayed-cut-action-status"></div><button type="button" class="delayed-cut-confirm" title="자르기 확정 (${IS_MAC ? "⌘↩" : "Ctrl+Enter"})">${CUT_CONFIRM_ICON}<span class="delayed-cut-confirm-label">자르기 확정</span><kbd class="ui-kbd-hint">${IS_MAC ? "⌘↩" : "Ctrl+↩"}</kbd></button><button type="button" class="delayed-cut-cancel">모두 취소</button>`;
  if (_modeTabs?.isConnected) _modeTabs.after(box); else panel.prepend(box);
  box.querySelector(".delayed-cut-confirm").addEventListener("click", applyDelayedCuts);
  box.querySelector(".delayed-cut-cancel").addEventListener("click", cancelDelayedCuts);
  _delayedAction = box;
}
function updateDelayedAction() {
  ensureDelayedAction();
  if (!_delayedAction) return;
  if (_modeTabs?.isConnected && _delayedAction.previousElementSibling !== _modeTabs) _modeTabs.after(_delayedAction);
  const has = _pendingCuts.length > 0;
  // 12-02: 매 갱신마다 불리므로 값이 다를 때만 쓴다(같은 값도 변경 기록을 남겨 body 관찰자들을 깨웠다).
  const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  // 남아 있는 자를 선이 있으면 다른 도구에서도 보인다(잊고 남겨 두지 않게).
  const hidden = !has && !isDelayedActive();
  if (_delayedAction.hidden !== hidden) _delayedAction.hidden = hidden;
  const label = _delayedAction.querySelector(".delayed-cut-confirm-label");
  const btn = _delayedAction.querySelector(".delayed-cut-confirm");
  const status = _delayedAction.querySelector(".delayed-cut-action-status");
  if (!has) {
    setText(status, "자를 곳을 상자·직선·곡선으로 여러 개 그려 두고, 확정을 누르면 한꺼번에 잘립니다");
    setText(label, "자르기 확정");
    if (!btn.disabled) btn.disabled = true;
    return;
  }
  const valid = _pendingCuts.filter((c) => delayedStatus(delayedPath(c)) === "valid").length;
  setText(status, valid === _pendingCuts.length
    ? `자를 곳 ${_pendingCuts.length}개`
    : `자를 곳 ${_pendingCuts.length}개 · ${_pendingCuts.length - valid}개는 지나가는 것이 없어 남습니다`);
  setText(label, `자르기 확정 (${valid})`);
  if (btn.disabled !== (valid === 0)) btn.disabled = valid === 0;
}
function applyDelayedCuts() {
  if (!_pendingCuts.length) return;
  const pendingIds = new Set(_pendingCuts.map((c) => c.objectId));
  let working = jsonClone(_state.get().objects).filter((o) => !pendingIds.has(o.id));
  const applied = new Set();
  const addedIds = [];
  const stamp = Date.now().toString(36);
  for (const cut of _pendingCuts) {
    const path = delayedPath(cut);
    const region = regionOfPath(path);   // 상자·닫힌 꺾은선이면 그 안을 떼어 낸 조각으로(자르기 · 상자의 잘라내기와 같은 결과)
    const out = [];
    let changed = false;
    for (const o of working) {
      const boxy = isBoxCuttable(o);
      if (!isCutTarget(o)) { out.push(o); continue; }
      const pieces = region ? regionPieces(o, region) : boxy ? cutBoxObject(o, path) : cutObject(o, "freehand", { path });
      if (!pieces || !pieces.length) { out.push(o); continue; }
      changed = true;
      for (const piece of pieces) {
        piece.id = `obj_${stamp}_delayed${++_idc}`;
        piece.layerId = o.layerId; piece.order = o.order; inheritGroup(piece, o);
        out.push(piece); addedIds.push(piece.id);
      }
    }
    if (changed) { working = out; applied.add(cut.id); }
  }
  if (!applied.size) return;
  const remaining = _pendingCuts.filter((c) => !applied.has(c.id));
  const original = _state.get().objects;
  const remainingIds = new Set(remaining.map((c) => c.objectId));
  working.push(...JSON.parse(JSON.stringify(original)).filter((o) => remainingIds.has(o.id)));
  _state.update((s) => {
    s.undoStack.push(jsonClone(s.objects));
    s.redoStack = [];
    s.objects = working;
    s.selectedIds = addedIds;
    s.targetedId = null;
    syncGroupsAfterCut(s);
  });
  _delayedEdit = null;
  syncPendingCuts();
  renderDelayedCuts(); updateDelayedAction();
}

// 「모두 취소」도 다른 편집처럼 실행 취소 한 단계로 남긴다.
function cancelDelayedCuts() {
  _delayedEdit = null; _delayedDraft = null;
  if (_state.get().objects.some((o) => o.delayedCut === true)) {
    _state.update((s) => {
      s.undoStack.push(jsonClone(s.objects));
      s.redoStack = [];
      s.objects = s.objects.filter((o) => o.delayedCut !== true);
      s.selectedIds = [];
    });
  }
  syncPendingCuts();
  renderDelayedCuts(); updateDelayedAction();
}

function publishMode(mode, delayed) {
  // 자르기 · 상자는 crop-tool.js가 자기 안내를 낸다.
  if (!delayed && mode === "box") { window.dispatchEvent(new CustomEvent("5e:cut-mode-change")); return; }
  const modeName = mode === "polyline" ? "꺾은선" : mode === "line" ? "직선" : mode === "box" ? "상자" : "자유곡선";
  const action = mode === "polyline"
    ? (delayed ? "누를 때마다 꼭짓점 → 두 번 누르기·↩로 자를 선 만들기 · 첫 점을 다시 누르면 닫힌 모양(안쪽 떼어 내기)"
      : "누를 때마다 꼭짓점 → 두 번 누르기·↩로 자르기 · 첫 점을 다시 누르면 안쪽을 떼어 냅니다")
    : mode === "line"
      ? (delayed ? "시작점에서 끝점까지 끌기 또는 시작점·끝점 두 번 누르기 → 자를 선 만들기" : "시작점에서 끝점까지 끌기 또는 시작점·끝점 두 번 누르기 → 바로 자르기")
      : mode === "box"
        ? "상자를 끌어 자를 곳 만들기(안이 떼어진 조각이 됩니다)"
        : (delayed ? "경로를 끌어 자를 선 만들기" : "경로를 끌면 바로 자르기");
  const keys = (mode === "line" ? "Ctrl: 각도 스냅 · Shift: 끝점 스냅 · " : mode === "box" ? "Shift: 정사각형 · "
    : mode === "polyline" ? "↩/두 번 누르기: 끝 · ⌫: 마지막 점 빼기 · Ctrl: 각도 스냅 · " : "")
    + "Tab: 모양 · Esc: 취소";
  window.dispatchEvent(new CustomEvent("5e:cut-mode-change"));
  window.dispatchEvent(new CustomEvent("5e:tool-mode-hint", { detail: {
    title: `${delayed ? "✂◷ 지연 자르기" : "✂ 자르기"} · ${modeName}`,
    action: mode === "box" ? "상자를 끌어 자를 곳 만들기" : action,
    full: action,
    confirm: delayed ? "⌘Enter" : "",
    keys,
    activeKeys: mode === "line" ? ["Ctrl", "Shift", "Tab"] : mode === "box" ? ["Shift", "Tab"] : mode === "polyline" ? ["Ctrl", "Tab"] : ["Tab"],
  }}));
}
function setDelayedMode(mode) {
  if (_delayedMode !== mode) { _delayedDraft = null; _delayedEdit = null; }
  _delayedMode = mode; saveMode("delayed", mode);
  publishMode(_delayedMode, true);
  renderDelayedCuts(); updateDelayedAction(); syncModeTabs();
}
function setCutMode(mode) {
  if (_cutMode !== mode) { _drawing = null; clearOverlay(); }
  _cutMode = mode; saveMode("crop", mode);
  publishMode(_cutMode, false);
  if (isCropTool()) setCursor(mode === "box" ? "" : CUT_CURSOR);
  renderOverlay(_drawing?.path || []); syncModeTabs();
}
function delayedDraftPath() { return delayedDraftPathFor(false); }
function rectanglePath(start, current, square = false) {
  let end = current || start;
  if (square) {
    const dx = end.x - start.x, dy = end.y - start.y;
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    end = { x: start.x + (dx < 0 ? -size : size), y: start.y + (dy < 0 ? -size : size) };
  }
  const x1 = Math.min(start.x, end.x), x2 = Math.max(start.x, end.x);
  const y1 = Math.min(start.y, end.y), y2 = Math.max(start.y, end.y);
  return [{ x: x1, y: y1 }, { x: x2, y: y1 }, { x: x2, y: y2 }, { x: x1, y: y2 }, { x: x1, y: y1 }];
}
function delayedDraftPathFor(finalize = false) {
  if (!_delayedDraft) return [];
  if (_delayedDraft.kind === "line") return [_delayedDraft.points[0], _delayedDraft.current || _delayedDraft.points[0]];
  if (_delayedDraft.kind === "rect") return rectanglePath(_delayedDraft.start, _delayedDraft.current, _delayedDraft.square);
  if (_delayedDraft.kind === "polyline") {
    const points = (_delayedDraft.points || []).map((p) => ({ ...p }));
    if (!finalize && _delayedDraft.current && closesAtFirst(points, _delayedDraft.current)) return [...points, { ...points[0] }];
    if (!finalize && _delayedDraft.current && points.length &&
        Math.hypot(_delayedDraft.current.x - points[points.length - 1].x, _delayedDraft.current.y - points[points.length - 1].y) > worldPerPx()) {
      points.push({ ..._delayedDraft.current });
    }
    return points;
  }
  return _delayedDraft.free?.length > 1 ? _delayedDraft.free : [_delayedDraft.start, _delayedDraft.current];
}
function commitDelayedDraft() {
  const path = delayedDraftPathFor(true);
  const length = path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i].x, p.y - path[i].y), 0);
  if (path.length < 2 || length < worldPerPx() * 3) { _delayedDraft = null; renderDelayedCuts(); return; }
  const obj = _delayedDraft.kind === "line"
    ? { type: "line", p1: { ...path[0] }, p2: { ...path[path.length - 1] } }
    : _delayedDraft.kind === "polyline"
      ? { type: "polyline", points: path.map((p) => ({ ...p })), closed: !!_delayedDraft.closed }
      : _delayedDraft.kind === "rect"
        ? { type: "polyline", points: path.map((p) => ({ ...p })), closed: true }
      // 자유곡선은 일반 자르기와 같은 매끄러운 curve 객체로 저장합니다.
      : { type: "curve", points: path.map((p) => ({ ...p })), closed: false };
  Object.assign(obj, { id: `obj_${Date.now().toString(36)}_delayed${++_idc}`, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, fillNone: true, dashLength: 0, dashGap: 0, arrowHead: "none", locked: false, positionLocked: false, delayedCut: true, layerId: _state.get().activeLayerId, order: _state.get().objects.length });
  _state.update((s) => { s.undoStack.push(jsonClone(s.objects)); s.redoStack = []; s.objects.push(obj); s.selectedIds = [obj.id]; s.targetedId = null; });
  syncPendingCuts();
  _delayedDraft = null; renderDelayedCuts(); updateDelayedAction();
}

/* ----- 임시 미리보기: 빨간 절단 경로 + 실제 잘리는 지점(교차점) 빨간 점 ----- */
function clearOverlay() { if (_overlay) { _overlay.remove(); _overlay = null; } }
function renderOverlay(path) {
  clearOverlay();
  if (!path || path.length < 2) return;
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("pointer-events", "none");
  // 그은 경로(빨간 점선)
  const sw = worldPerPx() * 1.6;
  const poly = document.createElementNS(SVG_NS, "polyline");
  poly.setAttribute("points", path.map((p) => `${p.x},${p.y}`).join(" "));
  poly.setAttribute("stroke", "#e0313c");
  poly.setAttribute("stroke-width", sw);
  poly.setAttribute("stroke-dasharray", `${sw * 3} ${sw * 2}`);
  poly.setAttribute("fill", "none");
  poly.setAttribute("stroke-linecap", "round");
  poly.setAttribute("stroke-linejoin", "round");
  g.appendChild(poly);
  // 실제 잘리는 지점: 채운 빨간 점
  const dotR = worldPerPx() * 3.2;
  for (const o of _state.get().objects) {
    if (!isCutTarget(o)) continue;   // 실제로 자르는 대상(applyCut의 pool)에만 점을 찍는다
    let crossings = [];
    try { crossings = cutCrossingPoints(o, path); } catch (_) { crossings = []; }
    // cutFreehand(cut-geometry.js)는 교차점이 정확히 2개(관통)일 때만 실제로 자른다.
    // 2개가 아니면 여기서 점을 찍어도 실제로는 안 잘리므로, 회색으로 표시해
    // "표시는 되지만 이 상태로는 적용되지 않음"을 시각적으로 구분한다.
    const willCut = crossings.length === 2;
    for (const pt of crossings) {
      const c = document.createElementNS(SVG_NS, "circle");
      c.setAttribute("cx", pt.x); c.setAttribute("cy", pt.y); c.setAttribute("r", dotR);
      c.setAttribute("fill", willCut ? "#e0313c" : "#adb5bd");
      c.setAttribute("stroke", "#fff");
      c.setAttribute("stroke-width", worldPerPx() * 0.8);
      g.appendChild(c);
    }
  }
  _overlay = g;
  _svg.appendChild(g);
}

function modifierPoint(start, current, e) {
  if (e.shiftKey) {
    const snap = resolveEndpointSnap(current, [], getRenderScale(), _state);
    setSnapPreview(snap ? snap.preview : null);
    return snap && snap.attach ? { x: snap.target.x, y: snap.target.y } : current;
  }
  setSnapPreview(null);
  return e.ctrlKey ? snapAngle(start, current) : current;
}
function pointForMode(start, current, e, mode) {
  if (mode === "line") return modifierPoint(start, current, e);
  setSnapPreview(null);
  return e.ctrlKey ? snapAngle(start, current) : current;
}
/* ----- 그은 경로 계산: 자유곡선은 자유 입력, 직선은 기존 직선의 보정 규칙 ----- */
function pathFromEvent(e, finalize) {
  const cur = worldPos(e);
  if (_cutMode === "line") {
    const end = modifierPoint(_drawing.start, cur, e);
    const free = _drawing.free;
    if (free.length) free[free.length - 1] = end; else free.push(end);
    return [_drawing.start, end];
  }
  const free = _drawing.free;
  const last = free[free.length - 1];
  const stepW = MIN_STEP_PX * worldPerPx();
  if (!last || Math.hypot(cur.x - last.x, cur.y - last.y) >= stepW) free.push(cur);
  if (finalize) return simplifyRDP(free.slice(), RDP_EPS_PX * worldPerPx());
  return free.slice();
}

/* ----- 포인터: 기존 자유곡선(F)·직선(L)·꺾은선(P)의 입력 규칙을 그대로 사용 ----- */
function onDown(e) {
  if (e.button !== 0 || _space) return;
  const p = worldPos(e);
  if (isDelayedActive()) {
    // 손잡이(선택 손잡이·끝점·꼭짓점)를 누르면 그 점만 옮기고, 선 가운데를 누르면 통째로 옮긴다(12-02 사용자 지적).
    // 직선·꺾은선을 그리는 중이면 누르기는 다음 점(click이 받는다) — 다른 선을 집지 않는다.
    if (_delayedDraft && (_delayedDraft.kind === "polyline" || _delayedDraft.kind === "line")) return;
    const grab = delayedHandleAt(e, p);
    const hit = grab?.cut || delayedHit(p);
    if (hit) {
      const hitObj = delayedObject(hit);
      _suppressNextClick = true;
      _delayedEdit = { id: hit.id, start: p, handle: grab?.handle || null,
        p1: hitObj?.p1 ? { ...hitObj.p1 } : null,
        p2: hitObj?.p2 ? { ...hitObj.p2 } : null,
        points: hitObj?.points ? hitObj.points.map((q) => ({ ...q })) : [] };
      return;
    }
    if (_delayedMode === "line" && !_delayedDraft) { _lineDrag = { start: p, end: p, dragged: false, delayed: true }; return; }
    if (_delayedMode === "freehand") _delayedDraft = { kind: "freehand", start: p, current: p, free: [p], dragged: false };
    else if (_delayedMode === "box") _delayedDraft = { kind: "rect", start: p, current: p, square: e.shiftKey, dragged: false };
    return;
  }
  if (!isActive()) return;
  if (_cutMode === "line" && !_drawing) { _lineDrag = { start: p, end: p, dragged: false, delayed: false }; return; }
  if (_cutMode === "freehand") _drawing = { kind: "freehand", start: p, free: [p], path: [p], dragged: false };
}

// 직선 끌기: 끝점은 두 번 누르기와 같은 보정(Ctrl 각도·Shift 끝점 스냅)을 받는다.
function moveLineDrag(e, p) {
  const d = _lineDrag;
  d.end = modifierPoint(d.start, p, e);
  if (Math.hypot(p.x - d.start.x, p.y - d.start.y) >= worldPerPx() * 3) d.dragged = true;
  if (!d.dragged) return;
  if (d.delayed) { _delayedDraft = { kind: "line", points: [d.start], current: d.end, fromDrag: true }; renderDelayedCuts(); }
  else renderOverlay([d.start, d.end]);
}
function endLineDrag() {
  const d = _lineDrag; _lineDrag = null;
  if (!d) return false;
  if (d.delayed && _delayedDraft?.fromDrag) { if (!d.dragged) { _delayedDraft = null; renderDelayedCuts(); } }
  setSnapPreview(null);
  if (!d.dragged) return false;   // 누르기만 했다 — 이어서 오는 click이 두 번 누르기의 첫 점·끝점으로 받는다
  // 끌기가 끝난 뒤 브라우저가 내는 click은 점으로 세지 않는다.
  _suppressNextClick = true;
  setTimeout(() => { _suppressNextClick = false; }, 0);
  if (d.delayed) { if (_delayedDraft) commitDelayedDraft(); }
  else { clearOverlay(); applyCut([d.start, d.end]); }
  return true;
}
function onMove(e) {
  const p = worldPos(e);
  if (_lineDrag) { moveLineDrag(e, p); return; }
  if (_delayedEdit) {
    const dx = p.x - _delayedEdit.start.x, dy = p.y - _delayedEdit.start.y;
    const cut = _pendingCuts.find((c) => c.id === _delayedEdit.id);
    const obj = cut && delayedObject(cut);
    if (obj) {
      if (_delayedEdit.handle) reshapeDelayed(obj, _delayedEdit, e.ctrlKey && /^p\d+$/.test(_delayedEdit.handle) && obj.type !== "curve" && !obj.closed ? snapAngle(delayedAnchor(_delayedEdit), p) : p);
      else if (obj.type === "line") { obj.p1 = { x: _delayedEdit.p1.x + dx, y: _delayedEdit.p1.y + dy }; obj.p2 = { x: _delayedEdit.p2.x + dx, y: _delayedEdit.p2.y + dy }; }
      else obj.points = _delayedEdit.points.map((q) => ({ x: q.x + dx, y: q.y + dy }));
      _state.update(() => {});
    }
    renderDelayedCuts(); updateDelayedAction();
    return;
  }
  if (isDelayedActive() && _delayedDraft) {
    if (_delayedDraft.kind === "rect") {
      _delayedDraft.current = p;
      _delayedDraft.square = e.shiftKey;
      if (Math.hypot(p.x - _delayedDraft.start.x, p.y - _delayedDraft.start.y) >= worldPerPx() * 3) _delayedDraft.dragged = true;
    } else if (_delayedDraft.kind === "line" || _delayedDraft.kind === "polyline") {
      _delayedDraft.current = pointForMode(_delayedDraft.points[_delayedDraft.points.length - 1], p, e, _delayedDraft.kind);
    } else {
      _delayedDraft.current = p;
    }
    if (_delayedDraft.kind === "freehand") {
      const last = _delayedDraft.free[_delayedDraft.free.length - 1];
      if (Math.hypot(p.x - _delayedDraft.start.x, p.y - _delayedDraft.start.y) >= worldPerPx() * 3) _delayedDraft.dragged = true;
      if (Math.hypot(p.x - last.x, p.y - last.y) >= worldPerPx() * 1.5) _delayedDraft.free.push(p);
    }
    renderDelayedCuts();
    return;
  }
  if (isActive() && _drawing) {
    if (_drawing.kind === "freehand") {
      if (Math.hypot(p.x - _drawing.start.x, p.y - _drawing.start.y) >= worldPerPx() * 3) _drawing.dragged = true;
      _drawing.path = pathFromEvent(e, false);
    } else if (_drawing.kind === "rect") {
      _drawing.current = p; _drawing.square = e.shiftKey;
      if (Math.hypot(p.x - _drawing.start.x, p.y - _drawing.start.y) >= worldPerPx() * 3) _drawing.dragged = true;
      _drawing.path = rectanglePath(_drawing.start, p, _drawing.square);
    } else if (_drawing.kind === "polyline" && closesAtFirst(_drawing.points, p)) {
      _drawing.current = p;
      _drawing.path = [..._drawing.points, { ..._drawing.points[0] }];   // 첫 점 가까이 = 닫힌 모양 미리보기
    } else {
      _drawing.current = p;
      _drawing.path = [..._drawing.points, pointForMode(_drawing.points[_drawing.points.length - 1], p, e, _drawing.kind)];
    }
    renderOverlay(_drawing.path);
  }
}

function onUp(e) {
  if (_lineDrag) { const d = _lineDrag; if (e && typeof e.clientX === "number") { d.end = modifierPoint(d.start, worldPos(e), e); } endLineDrag(); return; }
  if (_delayedEdit) {
    _delayedEdit = null; renderDelayedCuts(); updateDelayedAction();
    // mouseup 직후 브라우저가 발생시키는 click만 막고, 다음 정상 클릭은 살립니다.
    setTimeout(() => { _suppressNextClick = false; }, 0);
    return;
  }
  if (isDelayedActive() && _delayedDraft?.kind === "freehand") {
    if (!_delayedDraft.dragged) { _delayedDraft = null; renderDelayedCuts(); return; }
    commitDelayedDraft();
    return;
  }
  if (isDelayedActive() && _delayedDraft?.kind === "rect") {
    if (!_delayedDraft.dragged) { _delayedDraft = null; renderDelayedCuts(); return; }
    commitDelayedDraft(); return;
  }
  if (!isActive() || !_drawing) return;
  if (_drawing.kind === "rect") {
    if (!_drawing.dragged) { _drawing = null; clearOverlay(); return; }
    const path = rectanglePath(_drawing.start, worldPos(e), _drawing.square);
    _drawing = null; clearOverlay(); applyCut(path); return;
  }
  if (_drawing.kind !== "freehand") return;
  if (!_drawing.dragged) { _drawing = null; clearOverlay(); return; }
  const path = e && typeof e.clientX === "number" ? pathFromEvent(e, true) : _drawing.path;
  _drawing = null; clearOverlay();
  if (path?.length >= 2) applyCut(path);
}

function onClick(e) {
  if (e.button !== 0 || _space) return;
  if (_suppressNextClick) { _suppressNextClick = false; return; }
  const p = worldPos(e);
  // 꺾은선: 첫 점을 다시 누르면 닫힌 모양 — 자르기는 안쪽을 떼어 내고, 지연 자르기는 닫힌 자를 선이 된다.
  if (isActive() && _cutMode === "polyline" && _drawing?.kind === "polyline" && closesAtFirst(_drawing.points, p)) { finishCropPolyline(true); return; }
  if (isDelayedActive() && _delayedMode === "polyline" && _delayedDraft?.kind === "polyline" && closesAtFirst(_delayedDraft.points, p)) {
    _delayedDraft.closed = true; commitDelayedDraft(); return;
  }
  if (isActive() && (_cutMode === "line" || _cutMode === "polyline")) {
    const previous = _drawing?.points?.[_drawing.points.length - 1] || p;
    const point = pointForMode(previous, p, e, _cutMode);
    if (!_drawing || _drawing.kind !== _cutMode) _drawing = { kind: _cutMode, points: [point], current: point, path: [point] };
    else _drawing.points.push(point);
    _drawing.current = point;
    _drawing.path = _drawing.points.slice();
    if (_cutMode === "line" && _drawing.points.length === 2) {
      const path = _drawing.points.slice(); _drawing = null; clearOverlay(); applyCut(path); return;
    }
    renderOverlay(_drawing.path); return;
  }
  if (isDelayedActive() && (_delayedMode === "line" || _delayedMode === "polyline")) {
    const previous = _delayedDraft?.points?.[_delayedDraft.points.length - 1] || p;
    const point = pointForMode(previous, p, e, _delayedMode);
    if (!_delayedDraft || _delayedDraft.kind !== _delayedMode) _delayedDraft = { kind: _delayedMode, points: [point], current: point };
    else _delayedDraft.points.push(point);
    _delayedDraft.current = point;
    if (_delayedMode === "line" && _delayedDraft.points.length === 2) { commitDelayedDraft(); return; }
    renderDelayedCuts();
  }
}

function closesAtFirst(points, p) {
  if (!points || points.length < 3) return false;
  return Math.hypot(p.x - points[0].x, p.y - points[0].y) <= CLOSE_PX * worldPerPx();
}
// 자르기 · 꺾은선 끝내기: 열린 선이면 그 선을 따라 가르고, 닫혔으면 안쪽을 떼어 낸다.
function finishCropPolyline(closed) {
  if (!_drawing || _drawing.kind !== "polyline") return;
  const pts = (_drawing.points || []).slice();
  _drawing = null; clearOverlay();
  if (closed) { if (pts.length >= 3) applyCutOut(pts); return; }
  const path = simplifyRDP(pts, RDP_EPS_PX * worldPerPx());
  if (path.length >= 2) applyCut(path);
}
// 꺾은선을 그리는 중 ⌫: 마지막 점을 뺀다(한 점만 남았으면 그리기를 그만둔다).
function popPolylinePoint() {
  const d = isDelayedActive() ? _delayedDraft : _drawing;
  if (!d || d.kind !== "polyline" || !d.points?.length) return false;
  d.points.pop();
  if (!d.points.length) {
    if (isDelayedActive()) _delayedDraft = null; else { _drawing = null; clearOverlay(); }
  } else if (!isDelayedActive()) {
    d.path = [...d.points, ...(d.current ? [d.current] : [])];
    renderOverlay(d.path);
  }
  renderDelayedCuts();
  return true;
}
// 닫힌 모양(세계 좌표 다각형)으로 안쪽을 떼어 낸다 — 자르기 · 상자의 「잘라내기」와 같은 결과, 떼어 낸 조각을 고른다.
function applyCutOut(poly) {
  const objs = _state.get().objects;
  const selected = new Set(_state.get().selectedIds || []);
  const pool = objs.filter((o) => isCutTarget(o));
  const picked = pool.filter((o) => selected.has(o.id));
  const targets = new Set((picked.length ? picked : pool).map((o) => o.id));
  const results = new Map();
  for (const o of objs) {
    if (!targets.has(o.id)) continue;
    const pieces = regionPieces(o, poly);
    if (pieces && pieces.length) results.set(o.id, pieces);
  }
  if (!results.size) return;
  const stamp = Date.now().toString(36);
  _state.update((s) => {
    const snapshot = jsonClone(s.objects);
    const out = [], inside = [];
    for (const o of s.objects) {
      const pieces = results.get(o.id);
      if (!pieces) { out.push(o); continue; }
      pieces.forEach((piece, i) => {
        piece.id = `obj_${stamp}_cut${++_idc}`;
        piece.layerId = o.layerId; piece.order = o.order; inheritGroup(piece, o);
        out.push(piece);
        if (i >= pieces.insideFrom) inside.push(piece.id);
      });
    }
    s.objects = out;
    s.undoStack.push(snapshot);
    s.redoStack = [];
    s.selectedIds = inside;
    s.targetedId = null;
    syncGroupsAfterCut(s);
  });
}

/* ----- 실제 자르기: 경로가 지나가는 모든 대상 → 조각으로 교체 (Undo 1스텝) ----- */
function applyCut(path) {
  const objs = _state.get().objects;
  const results = [];
  const selected = new Set(_state.get().selectedIds || []);
  // 고른 것이 있으면 그것만, 없으면 지나가는 것 전부(텍스트·지연 자르기 선·잠긴 것은 빼고).
  const pool = objs.filter((o) => isCutTarget(o));
  const picked = pool.filter((o) => selected.has(o.id));
  const targets = new Set((picked.length ? picked : pool).map((o) => o.id));
  for (const o of objs) {
    if (!targets.has(o.id)) continue;
    const boxy = isBoxCuttable(o);
    // 상자형(이미지·svgAsset)은 점 배열이 아니라 마스크로 반쪽을 지운 복제 둘로 나뉜다.
    const pieces = boxy ? cutBoxObject(o, path) : cutObject(o, "freehand", { path });
    if (pieces && pieces.length) results.push({ id: o.id, pieces });
  }
  if (!results.length) return;

  const stamp = Date.now().toString(36);
  _state.update((s) => {
    const snapshot = jsonClone(s.objects);
    const map = new Map(results.map((r) => [r.id, r.pieces]));
    const out = [];
    const addedPieces = [];
    for (const o of s.objects) {
      const pieces = map.get(o.id);
      if (!pieces) { out.push(o); continue; }
      for (const piece of pieces) {
        piece.id = `obj_${stamp}_cut${++_idc}`;
        piece.layerId = o.layerId;
        piece.order = o.order;
        inheritGroup(piece, o);
        out.push(piece);
        addedPieces.push(piece);
      }
    }
    s.objects = out;
    s.undoStack.push(snapshot);
    s.redoStack = [];
    s.selectedIds = preferredCutSelectionIds(addedPieces);
    s.targetedId = null;
    syncGroupsAfterCut(s);
  });
}

const CUT_TAB_FOCUS = ".canvas-wrap, #tool-list, #chooser-cut, #cut-mode-tabs, #delayed-cut-action";
function tabBelongsToCut(t) {
  if (!t || t === document.body || t === document.documentElement || t === window || t === document) return true;
  return !!t.closest?.(CUT_TAB_FOCUS);
}

// 12-03 Esc 사다리(밤샘 F007): ① 그리던 것 취소 → ② 선택 해제 → ③ 선택 도구로. 한 번에 한 겹만 벗긴다(escape-layers.js escapeLadder).
const hasSelection = () => (_state.get().selectedIds || []).length > 0;
const escapeCutTool = escapeLadder([
  { when: () => !!(_lineDrag || _drawing || _delayedDraft || _delayedEdit),
    run: () => {
      _lineDrag = null; _drawing = null; _delayedDraft = null; _delayedEdit = null;
      setSnapPreview(null); clearOverlay(); renderDelayedCuts(); updateDelayedAction();
    } },
  { when: hasSelection, run: () => _state.update((s) => { s.selectedIds = []; s.targetedId = null; }) },
  { when: () => true, run: () => _state.update((s) => { s.activeTool = "V"; s.draft = null; }) },
]);

export function initCutTool(svg, state) {
  _state = state; _svg = svg;
  ensureDelayedAction();
  ensureModeTabs();
  const magnifier = createPointerMagnifier({
    surface: svg, id: "cut-magnifier",
    available: () => cropMagnifierEnabled("canvas") && (isActive() || isDelayedActive()) && !_space,
    sample: pointer => svgMagnifierSample(svg, pointer),
  });
  state.subscribe(magnifier.refresh);
  state.subscribe((s) => { syncPendingCuts(s.objects); syncUI(s.activeTool); renderDelayedCuts(); updateDelayedAction(); syncModeTabs(); });
  syncPendingCuts();
  syncUI(state.get().activeTool);
  svg.addEventListener("mousedown", onDown);
  // 기존 직선(L)·꺾은선(P)과 같은 click-to-click 입력 경로입니다.
  svg.addEventListener("click", onClick);
  window.addEventListener("mousemove", onMove);
  window.addEventListener("mouseup", onUp);
  // 기본 꺾은선 도구와 동일하게 더블클릭도 완성 동작으로 지원합니다.
  svg.addEventListener("dblclick", () => {
    if (isActive() && _cutMode === "polyline" && _drawing) {
      if (_drawing.points?.length > 1) _drawing.points.pop();
      finishCropPolyline(false);
    } else if (isDelayedActive() && _delayedMode === "polyline" && _delayedDraft) {
      if (_delayedDraft.points?.length > 1) _delayedDraft.points.pop();
      commitDelayedDraft();
    }
  });
  // 다른 쪽(AI 결과 편집)에서 모양을 고르면 여기도 같은 모양으로(고른 모양 기억 하나).
  window.addEventListener("5e:cut-shape-memory", (e) => {
    const mode = toCanvasShape(e.detail?.shape);
    if (!CUT_MODES.some(([value]) => value === mode)) return;
    if (isDelayedActive()) { _cutMode = mode; if (_delayedMode !== mode) setDelayedMode(mode); }
    else if (isCropTool()) { _delayedMode = mode; if (_cutMode !== mode) setCutMode(mode); }
    else { _cutMode = mode; _delayedMode = mode; }
  });
  // ⌥C(옛 빠른 캡처) = 자르기 · 상자를 바로 켠다(quick-capture.js).
  window.addEventListener("5e:crop-box-request", () => {
    setCutMode("box");
    state.update((s) => { s.activeTool = "CROP"; s.draft = null; });
  });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space") _space = true;
    if ((!isCropTool() && !isDelayedActive()) || e.repeat) return;
    // 덮은 창·입력 칸·글자 조합 중에는 받지 않는다(창 뒤에서 확정되거나 모양이 바뀌지 않게).
    if (blocksCanvasShortcut(e)) return;
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && isDelayedActive()) {
      e.preventDefault(); e.stopPropagation();
      if (_delayedDraft) commitDelayedDraft();
      applyDelayedCuts();
      return;
    }
    if (e.key === "Tab") {
      // Tab = 모양 바꾸기(상자 → 직선 → 자유곡선). 자르기의 상자 모양일 때도 여기서 받는다.
      // 초점이 캔버스·도구 단추·자르기 칸에 있을 때만 — 다른 칸 단추에서는 Tab이 초점을 옮긴다.
      if (!tabBelongsToCut(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      cycleMode(e.shiftKey);
      return;
    }
    if (!isActive() && !isDelayedActive()) return;   // 자르기 · 상자의 Esc·Enter는 crop-tool.js 몫
    if (e.key === "Escape") {
      e.preventDefault();
      escapeCutTool();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (isDelayedActive()) {
        if (_delayedDraft) commitDelayedDraft();
      } else if (_cutMode === "polyline" && _drawing) {
        finishCropPolyline(false);
      }
    }
  });
  // ⌫·Delete: 꺾은선을 그리는 중이면 마지막 점만 뺀다(고른 객체를 지우는 처리보다 먼저 받는다).
  window.addEventListener("keydown", (e) => {
    if (e.key !== "Backspace" && e.key !== "Delete") return;
    if (e.metaKey || e.ctrlKey || e.altKey || blocksCanvasShortcut(e)) return;
    if (!(isActive() && _cutMode === "polyline") && !(isDelayedActive() && _delayedMode === "polyline")) return;
    if (popPolylinePoint()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);
  window.addEventListener("keyup", (e) => { if (e.code === "Space") _space = false; });
}
