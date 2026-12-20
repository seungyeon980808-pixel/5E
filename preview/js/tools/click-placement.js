import {attachLineEnd, plainLine} from "../mechanics/endpoint-links.js?v=1.7.0-four-session-integration";
import { nearestMarkTarget } from "../dimension-anchors.js?v=1.7.0-four-session-integration";
import { MARK_HEADS } from "../mark-stroke.js?v=1.7.0-four-session-integration";
import { dimensionDefaults } from "../dimension-defaults.js?v=1.7.0-four-session-integration";
/* ===== CLICK-TO-CLICK DRAWING (line L + polyline P — one shared mechanism) =====
//
// Both place vertices by CLICKING (no button hold). A running point list
// (draftPoints) is built one click at a time; a live SOLID rubber-band preview
// (state.draft, rendered as a polyline) runs from the last placed vertex to the
// mouse. The only difference between the tools is when they finish:
//   • LINE (L): the 2-point case — the 2nd click commits and finishes.
//   • POLYLINE (P): many points — double-click or Enter finishes (≥2 points).
// ESC cancels the whole draft (nothing committed). All clicks convert to world
// coords through the SHARED screenToWorld helper — no new coordinate math.
//
// ARC / RIGHTANGLE / LABELER reuse the SAME click-to-click locals and commit path.
//
// MOVE-ONLY extraction from tools.js: setupClickDrawing(svg, state) is called from
// initTools. Space-held (pan) state, the shared object builders (makeLine /
// makeCircuit / makePolyline / makeCurve), the commit gate (isCommittable) and the
// DEFAULT_STROKE_WIDTH / MIN_SIZE constants stay owned by tools.js and are read via
// its getters/exports. clearClickLocals is exported back so setActiveTool (tools.js)
// can discard an in-progress draft when another tool is armed. */

import { jsonClone } from "../json-clone.js?v=1.7.0-four-session-integration";
import { screenToWorld, getRenderScale } from "../viewport.js?v=1.7.0-four-session-integration";
import { snapAngle, mathAngleDeg, snappedDeg, normalizeSweep } from "../geometry.js?v=1.7.0-four-session-integration";
import { setSnapPreview } from "../render.js?v=1.7.0-four-session-integration";
import { resolveEndpointSnap } from "../snap.js?v=1.7.0-four-session-integration";
import { applyNewObjectStyleDefaults } from "../style-mode.js?v=1.7.0-four-session-integration";
import { loadDefaults, applyToolDefaultsToNewObject } from "../tool-defaults.js?v=1.7.0-four-session-integration";
import { DEFAULT_TEXT_FONT, DEFAULT_TEXT_SIZE_MM } from "../state.js?v=1.7.0-four-session-integration";
import { nextObjectId } from "./id.js?v=1.7.0-four-session-integration";
import { initLabelerMagnifier } from "./labeler-magnifier.js?v=1.7.0-four-session-integration";
import { initLabelerBranches } from "./labeler-branches.js?v=1.7.0-four-session-integration";
import { openLabelerTextEditor } from "../text-editor.js?v=1.7.0-four-session-integration";
import { mathFromWorld, worldFromMath } from "../function-graph/coords.js?v=1.7.0-four-session-integration";
import { makeDefaultCoordplane } from "../function-graph/defaults.js?v=1.7.0-four-session-integration";
import { snapKey } from "../platform.js?v=1.7.0-four-session-integration";
import {
  isSpaceHeld,
  makeLine, makeCircuit, makePolyline, makeCurve, isCommittable, getSymbolProps,
  DEFAULT_STROKE_WIDTH, MIN_SIZE,
} from "../tools.js?v=1.7.0-four-session-integration";

// SERIES(계열 추가): 클릭으로 점을 찍어 좌표평면 위에 직선/꺾은선 계열(funcgraph,
// sourceKind:"points")을 만든다. 폴리라인(P)과 같은 클릭 라이프사이클(더블클릭/Enter로
// 종료)을 그대로 타되, 커밋 시 일반 polyline이 아니라 funcgraph를 만들어 같은 평면의
// 다른 계열·함수와 나란히 겹쳐 그려지게 한다(§그래프 도구 Phase 2).
const CLICK_TOOLS = { L: "line", P: "polyline", C: "curve", CIRCUIT: "circuit", SERIES: "series" };

let _svg = null;
let _state = null;
let clickTool = null;     // armed click-to-click tool ("L"/"P"/"C"/"CIRCUIT") while drafting, else null
const bypassAnchor=[];
let draftPoints = [];     // world-space vertices placed so far
let mouseWorld = null;    // last mouse world pos, for the rubber-band segment
let clickDefaults = null;
let linkStart = false;

function styleClickShape(shape) {
  if (!clickDefaults || !['L', 'P', 'C', 'CIRCUIT'].includes(clickTool)) return shape;
  const styled = applyToolDefaultsToNewObject(shape, clickDefaults);
  if (['L', 'P', 'C'].includes(clickTool)) {
    const props = getSymbolProps();
    if (props) Object.assign(styled, props);
    if (props?.lineMode === 'arrow') Object.assign(styled, {
      ...MARK_HEADS.exam, markFont: 'hwp', vectorVersion: 2,
    });
    if (styled.type === 'line' && props?.lineMode === 'lengthArrow') Object.assign(styled, dimensionDefaults());
  }
  return styled;
}

export function setupClickDrawing(svg, state) {
  _svg = svg;
  _state = state;
  initLabelerMagnifier(svg, state);
  initLabelerBranches(svg, state);

  // Each click appends a vertex. Line auto-commits at 2 points; polyline keeps going.
  const placePoint = (e) => {
    if (e.button !== 0) return;                  // left button only
    if (isSpaceHeld()) return;                    // Space+click = pan, not draw
    const tool = _state.get().activeTool;
    if (tool === "ARC") { handleArcClick(e); return; }
    if (tool === "RIGHTANGLE") { handleRightAngleClick(e); return; }
    if (tool === "LABELER") { handleLabelerClick(e); return; }
    if (!CLICK_TOOLS[tool]) return;               // only L / P place points
    const vb = _state.get().viewBox;
    let cur = screenToWorld(_svg, vb, e.clientX, e.clientY);
    // Shift (line tool) = snap the placed endpoint onto another object's edge/curve/
    // vertex (Feature C); takes precedence over Ctrl angle snap. Otherwise apply the
    // SAME Ctrl angle snap used for the live preview so the COMMITTED endpoint is
    // identical to what the preview showed (no last-pixel drift). See snapAngle.
    if (tool === "L" && e.shiftKey) {
      cur = snapDrawPoint(cur, true);
    } else if (snapKey(e) && (tool === "L" || tool === "P" || tool === "CIRCUIT") && draftPoints.length > 0) {
      cur = snapAngle(draftPoints[draftPoints.length - 1], cur);
    }
    if (draftPoints.length === 0) {
      clickDefaults = loadDefaults();
      linkStart = tool === "L" && e.altKey;
    }
    if(tool==="L")bypassAnchor[draftPoints.length]=e.altKey;
    draftPoints.push(cur);
    clickTool = tool;

    if (tool === "L" && draftPoints.length === 2) { commitLine(); return; }
    if (tool === "CIRCUIT" && draftPoints.length === 2) { commitCircuit(); return; } // two-click, like line
    updateDraftPreview();                         // refresh the committed-segments preview
  };
  _svg.addEventListener("click", placePoint);

  const placeControlPrimaryPoint = (e) => {
    if (!e.ctrlKey || e.button !== 0) return;
    const tool = _state.get().activeTool;
    if (!CLICK_TOOLS[tool] && tool !== "ARC" && tool !== "RIGHTANGLE" && tool !== "LABELER") return;
    e.preventDefault();
    placePoint(e);
  };
  _svg.addEventListener("contextmenu", placeControlPrimaryPoint);

  // Rubber-band: redraw preview from the placed points to the live mouse.
  window.addEventListener("mousemove", (e) => {
    if (!clickTool) return;
    const vb = _state.get().viewBox;
    let cur = screenToWorld(_svg, vb, e.clientX, e.clientY);
    // Shift (line tool) = live object-snap preview for the floating endpoint (Feature
    // C); precedence over Ctrl. Ctrl = 15° angle snap (line / polyline / circuit /
    // arc), sharing snapAngle with the commit path so preview and commit never diverge.
    if (clickTool === "L" && e.shiftKey) {
      cur = snapDrawPoint(cur, true);
    } else if (snapKey(e) && (clickTool === "L" || clickTool === "P" || clickTool === "CIRCUIT" || clickTool === "ARC" || clickTool === "RIGHTANGLE" || clickTool === "LABELER") && draftPoints.length > 0) {
      cur = snapAngle(draftPoints[draftPoints.length - 1], cur);
    } else if (clickTool === "L") {
      setSnapPreview(null); // Shift released mid-draw: drop the stale overlay
    }
    mouseWorld = cur;
    updateDraftPreview();
  });

  // Double-click finishes a polyline/curve/series. Its two click events already
  // appended a duplicate vertex at the finish spot, so drop it before committing.
  _svg.addEventListener("dblclick", () => {
    if (clickTool !== "P" && clickTool !== "C" && clickTool !== "SERIES") return;
    if (draftPoints.length > 0) draftPoints.pop();
    if (clickTool === "SERIES") { commitSeries(); return; }
    finishPolyline();
  });

  // Enter finishes a polyline/curve/series; Esc cancels any in-progress click draft.
  window.addEventListener("keydown", (e) => {
    if (!clickTool) return;
    // 인스펙터 등 텍스트 입력란에 포커스가 있을 때는 Enter/Escape를 그리기 명령으로
    // 가로채지 않는다(tools.js:254-255와 동일 가드) — 안 그러면 값 입력 중 Enter가
    // 그리다 만 꺾은선을 의도치 않게 커밋시킨다.
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (clickTool === "LABELER" && (e.key === "Enter" || e.code === "Space")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      commitLabeler();
    }
    else if (e.key === "Escape") { e.preventDefault(); resetClickDraft(); }
    else if (e.key === "Enter" && (clickTool === "P" || clickTool === "C" || clickTool === "SERIES")) {
      e.preventDefault();
      if (clickTool === "SERIES") commitSeries(); else finishPolyline();
    }
  }, true);
}

// Live preview = the placed segments PLUS a rubber-band from the last vertex to
// the mouse. For curve, renders as a smooth curve preview so it matches the result.
function updateDraftPreview() {
  if (!clickTool || draftPoints.length === 0) return;
  if (clickTool === "ARC") { updateArcPreview(); return; }
  if (clickTool === "RIGHTANGLE") { updateRightAnglePreview(); return; }
  if (clickTool === "LABELER") { updateLabelerPreview(); return; }
  if (clickTool === "CIRCUIT") {
    // Live preview: leads + body, rebuilt from p1 and the floating mouse (p2).
    const end = mouseWorld || draftPoints[0];
    _state.update((s) => { s.draft = styleClickShape(makeCircuit(draftPoints[0], end)); });
    return;
  }
  if (clickTool === 'L' && ['lengthArrow','arrow'].includes(getSymbolProps()?.lineMode)) {
    _state.update(s => { s.draft = styleClickShape(makeLine(draftPoints[0], mouseWorld || draftPoints[0])); });
    return;
  }
  const pts = mouseWorld ? [...draftPoints, mouseWorld] : draftPoints.slice();
  _state.update((s) => { s.draft = styleClickShape(clickTool === "C" ? makeCurve(pts) : makePolyline(pts)); });
}

// LINE: exactly two clicks. Commit a real line object, or cancel a zero-length one.
function commitLine() {
  const line = makeLine(draftPoints[0], draftPoints[1]);
  if (isCommittable(line)) commitClickShape(line);
  else resetClickDraft();
}

// CIRCUIT: exactly two clicks, mirroring the line tool. Commit one circuit object
// (undoable, auto-selected, returns to V via commitClickShape) or cancel a
// zero-length placement.
function commitCircuit() {
  const circ = makeCircuit(draftPoints[0], draftPoints[1]);
  if (isCommittable(circ)) commitClickShape(circ);
  else resetClickDraft();
}

/* ===== ANGLE ARC (ARC): two-click placement, mirroring the line tool ===== */
//
// Reuses the SAME click-to-click locals (draftPoints / mouseWorld / clickTool)
// and the SAME store commit path as the line tool — no new interaction machinery.
//   * Click 1 → vertex (x,y).
//   * Move    → live preview (vertex + rubber-band radius + arc; see render.js).
//   * Click 2 → start point: radius = dist(vertex,pt2), startAngle = atan2
//               direction vertex→pt2 in MATH convention (+Y up, like the inspector).
// sweepAngle defaults to 60°, refined afterward via the inspector/handles (no
// third click). Commit auto-selects the arc and returns to V; switching tools or
// ESC mid-gesture discards the draft (handled by setActiveTool / the ESC keydown).
function handleArcClick(e) {
  const vb = _state.get().viewBox;
  let cur = screenToWorld(_svg, vb, e.clientX, e.clientY);
  // 미리보기(mousemove, draftPoints[마지막])와 같은 기준점을 써야 3번째 클릭의 Ctrl
  // 15° 스냅 결과가 직전 미리보기와 정확히 일치한다(고정된 draftPoints[0]을 쓰면
  // 2번째 클릭 이후엔 기준점이 달라져 커밋 위치가 미리보기에서 미끄러졌다).
  if (snapKey(e) && draftPoints.length > 0) cur = snapAngle(draftPoints[draftPoints.length - 1], cur);
  draftPoints.push(cur);
  clickTool = "ARC";
  mouseWorld = cur;
  if (draftPoints.length >= 3) { commitArc(); return; }
  updateArcPreview();
}

// Build an anglearc draft from the vertex and a point on its start radius. Mirrors
// the template's anglearc shape (templates.js) so the inspector works post-commit.
function makeAngleArcDraft(vertex, point, sweepPoint = null, ctrlKey = false) {
  const dx = point.x - vertex.x, dy = point.y - vertex.y;
  const radius = Math.hypot(dx, dy);
  // Math convention (+Y up): world y grows downward, so negate dy for atan2.
  let startAngle = mathAngleDeg(vertex, point);
  if (ctrlKey) startAngle = snappedDeg(startAngle);
  let sweepAngle = 60;
  if (sweepPoint) {
    let endAngle = mathAngleDeg(vertex, sweepPoint);
    if (ctrlKey) endAngle = snappedDeg(endAngle);
    sweepAngle = normalizeSweep(endAngle - startAngle);
  }
  return applyNewObjectStyleDefaults({
    id: null,                 // assigned on commit
    type: "anglearc",
    arcVersion: 2, markFont: 'hwp', labelSize: 3.4,
    arcMode: Math.abs(sweepAngle) < 12 ? 'small' : 'normal',
    arcLabelPos: Math.abs(sweepAngle) < 12 ? 'leader' : 'outside',
    x: vertex.x,              // arc vertex
    y: vertex.y,
    radius,
    startAngle,               // math convention (CCW positive, +Y up)
    sweepAngle,
    label: "θ",
    labelType: "quantity",
    showLabel: true,
    strokeLevel: 0,           // 0 = black (DESIGN 2-2)
    strokeWidth: DEFAULT_STROKE_WIDTH,
    locked: false,
    positionLocked: false,
    layerId: 1,
    order: 0,                 // assigned on commit
  });
}

// Live preview: vertex + rubber-band radius + arc, driven by the floating mouse.
function updateArcPreview() {
  if (draftPoints.length === 0) return;
  const v = draftPoints[0];
  const start = draftPoints[1] || mouseWorld || v;
  const sweep = draftPoints.length >= 2 ? (mouseWorld || start) : null;
  _state.update((s) => { s.draft = makeAngleArcDraft(v, start, sweep); });
}

// Click 2 commits the arc through the shared store path (or discards a zero-radius
// placement, exactly like a zero-length line is discarded).
function commitArc() {
  const arc = makeAngleArcDraft(draftPoints[0], draftPoints[1], draftPoints[2]);
  if ((arc.radius || 0) < MIN_SIZE) { resetClickDraft(); return; }
  commitClickShape(arc);
}

function handleRightAngleClick(e) {
  const vb = _state.get().viewBox;
  let cur = screenToWorld(_svg, vb, e.clientX, e.clientY);
  // handleArcClick과 동일 이유: 미리보기와 같은 기준점(draftPoints 마지막)을 써야
  // 3번째 클릭의 Ctrl 15° 스냅이 직전 미리보기 위치와 어긋나지 않는다.
  if (snapKey(e) && draftPoints.length > 0) cur = snapAngle(draftPoints[draftPoints.length - 1], cur);
  draftPoints.push(cur);
  clickTool = "RIGHTANGLE";
  mouseWorld = cur;
  if (draftPoints.length >= 3) { commitRightAngle(); return; }
  updateRightAnglePreview();
}

function makeRightAngleDraft(vertex, firstPoint, sidePoint = null, ctrlKey = false) {
  const dx = firstPoint.x - vertex.x, dy = firstPoint.y - vertex.y;
  const size = Math.max(MIN_SIZE, Math.hypot(dx, dy));
  let angle = Math.atan2(dy, dx) * 180 / Math.PI;
  if (ctrlKey) angle = snappedDeg(angle);
  let orientation = 1;
  if (sidePoint) {
    const rad = angle * Math.PI / 180;
    const ax = Math.cos(rad), ay = Math.sin(rad);
    const bx = sidePoint.x - vertex.x, by = sidePoint.y - vertex.y;
    orientation = (ax * by - ay * bx) >= 0 ? 1 : -1;
  }
  return applyNewObjectStyleDefaults({
    id: null,
    type: "rightangle",
    x: vertex.x,
    y: vertex.y,
    size,
    angle,
    orientation,
    strokeLevel: 0,
    strokeWidth: DEFAULT_STROKE_WIDTH,
    locked: false,
    positionLocked: false,
    layerId: 1,
    order: 0,
  });
}

function updateRightAnglePreview() {
  if (draftPoints.length === 0) return;
  const v = draftPoints[0];
  const first = draftPoints[1] || mouseWorld || v;
  const side = draftPoints.length >= 2 ? (mouseWorld || first) : null;
  _state.update((s) => { s.draft = makeRightAngleDraft(v, first, side); });
}

function commitRightAngle() {
  const marker = makeRightAngleDraft(draftPoints[0], draftPoints[1], draftPoints[2]);
  if ((marker.size || 0) < MIN_SIZE) { resetClickDraft(); return; }
  commitClickShape(marker);
}

function makeLabelerDraft(anchor, labelPt) {
  return applyNewObjectStyleDefaults({
    id: null,                          // assigned on commit
    type: "labeler",
    p1: { x: anchor.x, y: anchor.y },  // leader anchor (graph side)
    p2: { x: labelPt.x, y: labelPt.y },// label position
    text: "",
    labelType: "label",
    fontFamily: DEFAULT_TEXT_FONT,     // Dotum-first normal text (callout default)
    labelSize: DEFAULT_TEXT_SIZE_MM,   // mm; settable in inspector
    strokeLevel: 0,                    // 0 = black (DESIGN 2-2)
    strokeWidth: DEFAULT_STROKE_WIDTH,
    locked: false,
    positionLocked: false,
    layerId: 1,
    order: 0,                          // assigned on commit
  });
}

function handleLabelerClick(e) {
  const vb = _state.get().viewBox;
  let cur = screenToWorld(_svg, vb, e.clientX, e.clientY);
  if (snapKey(e) && draftPoints.length > 0) cur = snapAngle(draftPoints[draftPoints.length - 1], cur);
  draftPoints.push(cur);
  clickTool = "LABELER";
  mouseWorld = cur;
  if (draftPoints.length >= 3) { commitLabeler(); return; }
  updateLabelerPreview();
}

function updateLabelerPreview() {
  if (draftPoints.length === 0) return;
  const a = draftPoints[0];
  const b = mouseWorld || a;
  const lab = makeLabelerDraft(a, b);
  if (draftPoints.length >= 2) lab.elbow = { ...draftPoints[1] };
  _state.update((s) => { s.draft = lab; });
}

function commitLabeler() {
  if (draftPoints.length < 2) { resetClickDraft(); return; }
  // The floating endpoint previews another click; only placed points are committed.
  const lab = makeLabelerDraft(draftPoints[0], draftPoints[draftPoints.length - 1]);
  if (draftPoints.length >= 3) lab.elbow = { ...draftPoints[1] };
  const d = Math.hypot(lab.p2.x - lab.p1.x, lab.p2.y - lab.p1.y);
  if (d < MIN_SIZE) { resetClickDraft(); return; } // zero-length placement: discard
  lab.id = nextObjectId();
  lab.layerId = _state.get().activeLayerId;
  lab.order = _state.get().objects.length;
  resetClickDraft();
  _state.update((s) => { s.activeTool = "V"; s.selectedIds = []; s.targetedId = null; });
  openLabelerTextEditor(lab.id, lab);
}

// POLYLINE / CURVE: needs ≥2 vertices; otherwise the draft is discarded.
function finishPolyline() {
  if (draftPoints.length < 2) { resetClickDraft(); return; }
  const shape = clickTool === "C" ? makeCurve(draftPoints) : makePolyline(draftPoints);
  commitClickShape(shape);
}

/* ===== SERIES(계열 추가): 클릭한 점들 → 좌표평면 위 직선/꺾은선 계열(funcgraph) =====
 * 함수 입력(function-graph/insert.js)과 같은 평면 선택 규칙: 좌표평면이 선택돼 있으면
 * 그 위에, 없으면 뷰 중앙에 새 평면을 만들어 그 위에 얹는다. 점은 화면 클릭 좌표를
 * 평면의 수학 좌표로 환산해 mathPoints[]에 저장(평면 range가 나중에 바뀌어도 재투영
 * 가능하도록) + 그 시점의 world mm를 points[]에 굽는다(렌더는 points[]만 읽음). */
function commitSeries() {
  if (draftPoints.length < 2) { resetClickDraft(); return; }
  const s = _state.get();
  const selId = (s.selectedIds || [])[0];
  const selected = selId ? s.objects.find((o) => o.id === selId) : null;
  const reusePlane = selected && selected.type === "coordplane" ? selected : null;

  let newPlane = null;
  let plane = reusePlane;
  if (!plane) {
    const vb = s.viewBox;
    newPlane = makeDefaultCoordplane({ x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 });
    plane = newPlane;
  }
  const mathPoints = draftPoints.map((w) => mathFromWorld(plane, w.x, w.y));
  const worldPts = mathPoints.map((m) => worldFromMath(plane, m.x, m.y));

  _state.update((st) => {
    const snap = jsonClone(st.objects);
    let planeId;
    if (newPlane) {
      newPlane.id = nextObjectId();
      newPlane.order = st.objects.length;
      newPlane.layerId = st.activeLayerId;
      st.objects.push(newPlane);
      planeId = newPlane.id;
    } else {
      planeId = reusePlane.id;
    }
    const fg = applyNewObjectStyleDefaults({
      type: "funcgraph",
      sourceKind: "points",      // 수식이 아니라 수동으로 찍은 점 기반 계열
      planeId,
      mathPoints,
      points: worldPts,
      curveStyle: "straight",    // 직선/꺾은선(요구 ④). 곡선으로 바꾸려면 인스펙터에서.
      closed: false,
      strokeLevel: 0,
      strokeWidth: 0.3,
      dashLength: 0, dashGap: 0, // 실선 기본; 인스펙터의 기존 선 종류 버튼으로 점선 전환 가능
      endLabel: "",              // 계열 끝 라벨(요구 ⑬). 인스펙터에서 입력
      label: "", labelShow: false,
      locked: false, positionLocked: false,
    });
    fg.id = nextObjectId();
    fg.order = st.objects.length;
    fg.layerId = st.activeLayerId;
    st.objects.push(fg);
    st.undoStack.push(snap);
    st.redoStack = [];
    st.selectedIds = [fg.id];
    st.targetedId = null;
    st.activeTool = "V";
  });
  clearClickLocals();
}

// Push a finished click-to-click shape through the SAME store path as the drag
// flow (id + z-order assigned on commit), then auto-return to V (DESIGN 4-3).
function commitClickShape(shape) {
  shape = styleClickShape(shape);
  /* 팔레트가 지정한 추가 필드를 얹는다(전선 기호·등치선 값·산점 등).
   * 드래그로 그리는 도형은 tools.js makeShape 안에서 이미 같은 일을 한다 —
   * 클릭배치만 commit이 이 파일에 있어 빠져 있었다. 선·꺾은선·곡선에만 적용해
   * 라벨러·각도호처럼 자기 필드를 스스로 채우는 것들을 건드리지 않는다. */
  if (shape && (shape.type === "line" || shape.type === "polyline" || shape.type === "curve")) {
    const props = getSymbolProps();
    if (props) Object.assign(shape, props);
  }
  _state.update((s) => {
    // Snapshot the pre-creation objects so a single Ctrl+Z removes this shape.
    const snap = jsonClone(s.objects);
    shape.id = nextObjectId();
    if (plainLine(shape)) {
      const tolerance = 10 / getRenderScale();
      attachLineEnd(s, shape, "p1", bypassAnchor[0]?-1:tolerance);
      attachLineEnd(s, shape, "p2", bypassAnchor[1]?-1:tolerance);
      if (!isCommittable(shape)) { delete shape.ropeLinks; [shape.p1, shape.p2] = draftPoints; }
    }
    if (linkStart && shape.vectorVersion === 2) {
      const n = shape.arrowVariant === "left" ? 2 : 1;
      const hit = nearestMarkTarget(s, shape, shape["p"+n], _svg);
      if (hit) {
        shape["p"+n] = hit.p;
        shape["dimAnchor"+n] = hit.anchor;
      }
    }
    shape.order = s.objects.length;
    shape.layerId = s.activeLayerId;
    s.objects.push(shape);
    s.selectedIds = [shape.id];
    s.targetedId = null;
    s.undoStack.push(snap);
    s.redoStack = [];
    s.draft = null;
    s.activeTool = "V";
  });
  clearClickLocals();
}

export function clearClickLocals() {
  draftPoints = [];
  clickTool = null;
  mouseWorld = null;
  clickDefaults = null;
  setSnapPreview(null); // drop any transient endpoint-snap overlay
}

/* ----- Feature C: snap a line being DRAWN to other objects (Shift-gated) -----
 * MOVE-ONLY relocation of the active endpoint to the nearest edge/curve/vertex.
 * Shows the same projection-only preview overlay as the handle-edit path. Returns
 * the (possibly snapped) world point. No exclusions — the line isn't an object yet. */
function snapDrawPoint(world, shiftKey) {
  if (!shiftKey) { setSnapPreview(null); return world; }
  const snap = resolveEndpointSnap(world, [], getRenderScale(), _state);
  setSnapPreview(snap ? snap.preview : null);
  return snap && snap.attach ? { x: snap.target.x, y: snap.target.y } : world;
}

function resetClickDraft() {
  clearClickLocals();
  if (_state.get().draft) _state.update((s) => { s.draft = null; });
}
