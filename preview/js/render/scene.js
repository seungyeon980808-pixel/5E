import {renderAnchors} from "./anchors.js?v=1.7.0-four-session-integration";
import { ropePath, routed } from "../mechanics/rope-route.js?v=1.7.0-four-session-integration";
import { isGuide, isRopePulley, ropeHandles, ropeLayout } from "../rope-pulley.js?v=1.7.0-four-session-integration";
import { renderScaledGeometry } from "../asset-scale.js?v=1.7.0-four-session-integration";
import { leaderRoutePoints } from '../ai-label-leaders.js?v=1.7.0-four-session-integration';
import { isBlockedImage, blockedImageMark } from "./blocked-image-marks.js?v=1.7.0-four-session-integration";
import "../outside-image-notice.js?v=1.7.0-four-session-integration";
import { deriveLabelLeaderGeometry } from '../label-leader-geometry.js?v=1.7.0-four-session-integration';
/* ===== RENDER (DESIGN 1-1: SVG is a projection of state.objects) ===== */
//
// render(state) repaints the <g id="scene"> from data. It is registered as a
// store subscriber in main.js, so ANY state.update() repaints automatically ??// no caller ever invokes render() by hand. That is the data-as-truth proof.
//
// Each object carries its own world coordinates (x/y/w/h in viewBox units), so
// the projection stays anchored in world space through zoom/pan (the viewBox
// alone changes what slice of that space is shown).

import { getZoom } from "../viewport.js?v=1.7.0-four-session-integration";
import { SVG_NS, rotPt, catmullRomPath } from "./core.js?v=1.7.0-four-session-integration";
import { renderText } from "./labels.js?v=1.7.0-four-session-integration";
import { hasLabelTypography, measureLabelTypography, renderNativeLabelTypography, nativeLabelBounds } from "../ai-label-typography.js?v=1.7.0-four-session-integration";
import { makeFillPattern } from "./fill.js?v=1.7.0-four-session-integration";
import { suspendSceneMirrors } from "./scene-mirrors.js?v=1.7.0-four-session-integration";
import {
  renderRect,
  renderEllipse,
  renderTriangle,
  renderLine,
  renderPolyline,
  renderCurve,
  renderImage,
  renderSvgAsset,
  setImageHrefResolver,
} from "./shapes.js?v=1.7.0-four-session-integration";
import { renderAxes, renderAngleArc, renderRightAngle, renderLabeler } from "./annotations.js?v=1.7.0-four-session-integration";
import { labelerTargetDots } from "../labeler-target.js?v=1.7.0-four-session-integration";
import { renderCoordplane, renderFuncgraph } from "./coordplane.js?v=1.7.0-four-session-integration";
import { renderCircuit } from "./circuit.js?v=1.7.0-four-session-integration";
import { renderOptics, renderApparatus } from "./optics-apparatus.js?v=1.7.0-four-session-integration";
import { renderOpticalBenchHandles } from "./optical-bench.js?v=1.7.0-four-session-integration";
import { isLabApparatus, labBBox, labWorldPoint } from "../lab-apparatus.js?v=1.7.0-four-session-integration";
import { renderLabApparatusHandles } from "./lab-apparatus.js?v=1.7.0-four-session-integration";
import { isOpticalBench } from "../optical-bench.js?v=1.7.0-four-session-integration";
import { renderPendulum, pendulumBBox } from "./pendulum.js?v=1.7.0-four-session-integration";
import { renderSpring, springBBox } from "./spring.js?v=1.7.0-four-session-integration";
import { renderChargeField, chargeFieldBBox, renderFieldLines, fieldLinesBBox } from "./field.js?v=1.7.0-four-session-integration";
import { renderStandingWave, standingWaveBBox } from "./standing-wave.js?v=1.7.0-four-session-integration";
import { renderGauge } from "./gauge.js?v=1.7.0-four-session-integration";
import { renderSolid3d } from "./solid3d.js?v=1.7.0-four-session-integration";
import { renderParabola, parabolaBBox } from "./parabola.js?v=1.7.0-four-session-integration";
import { renderGroundArc, groundArcBBox } from "./groundarc.js?v=1.7.0-four-session-integration";
// 생명과학 부품 6종 (2026-07-31) — 규격은 docs/BIO_PARTS_SPEC.md
import { renderBrace, braceBBox } from "./brace.js?v=1.7.0-four-session-integration";
import { renderChromosome, chromosomeBBox } from "./chromosome.js?v=1.7.0-four-session-integration";
import { renderBilayer, bilayerBBox } from "./bilayer.js?v=1.7.0-four-session-integration";
import { renderNeuron, neuronBBox } from "./neuron.js?v=1.7.0-four-session-integration";
import { renderLegend, legendBBox } from "./legend.js?v=1.7.0-four-session-integration";
import { renderPedigree, pedigreeBBox } from "./pedigree.js?v=1.7.0-four-session-integration";
// 화학 부품 10종 (2026-07-31) — 규격은 docs/CHEM_PARTS_SPEC.md
// 전부 크기박스 계열이라 bbox 는 SIZE_TYPES 경로가 자동 처리한다 → 렌더 함수만 가져온다.
import { renderVessel } from "./vessel.js?v=1.7.0-four-session-integration";
import { renderChemModel } from "./chemmodel.js?v=1.7.0-four-session-integration";
import { renderParticleBox } from "./particlebox.js?v=1.7.0-four-session-integration";
import { renderOrbital } from "./orbital.js?v=1.7.0-four-session-integration";
import { renderBondGroup } from "./bondgroup.js?v=1.7.0-four-session-integration";
import { renderChemChart } from "./chemchart.js?v=1.7.0-four-session-integration";
import { renderAxisBreak } from "./axisbreak.js?v=1.7.0-four-session-integration";
import { renderBubble } from "./bubble.js?v=1.7.0-four-session-integration";
import { renderChemGraph } from "./chemgraph.js?v=1.7.0-four-session-integration";
import { renderElectrode } from "./electrode.js?v=1.7.0-four-session-integration";
import { renderPeriodic } from "./periodic.js?v=1.7.0-four-session-integration";
import { DEFAULT_TEXT_SIZE_MM, scaleBBoxForWidth } from "../state.js?v=1.7.0-four-session-integration";
import { SIZE_TYPES, TEXT_MEASURED_TYPES, POINT_ARRAY_TYPES, ENDPOINT_HANDLE_TYPES,
         zOrderObjects } from "../object-types.js?v=1.7.0-four-session-integration";
import { resolveObjectStyle } from "../style-mode.js?v=1.7.0-four-session-integration";
import { renderFormula } from "../formula.js?v=1.7.0-four-session-integration";
import { IMAGE_EDIT_SESSION_ID } from "../image-cutout.js?v=1.7.0-four-session-integration";
import {
  SELECTION_COLOR,
  GROUP_SELECTION_COLOR,
  SELECTION_DASH_PX,
  SELECTION_HANDLE_COUNT,
  SELECTION_STROKE_PX,
  selectionScaleForSvg,
  selectionVisualMetrics,
} from "../selection-visuals.js?v=1.7.0-four-session-integration";

function renderObjectById(state, id) {
  if (id === IMAGE_EDIT_SESSION_ID) return state.imageEditSession || null;
  return state.objects.find((o) => o.id === id) || null;
}

function styleSelectionFrame(el, kind, color = SELECTION_COLOR) {
  el.setAttribute("data-selection-frame", kind);
  el.setAttribute("fill", "none");
  el.setAttribute("stroke", color);
  el.setAttribute("stroke-width", String(SELECTION_STROKE_PX));
  el.setAttribute("vector-effect", "non-scaling-stroke");
  if (kind === "multi-member") el.setAttribute("stroke-dasharray", SELECTION_DASH_PX.join(" "));
  else el.removeAttribute("stroke-dasharray");
  el.setAttribute("pointer-events", "none");
}

/* ===== SNAP PREVIEW STATE: transient render data, never persisted ===== */
let snapPreview = null;
let smartGuides = [];

export function setSnapPreview(preview) {
  const validPoint = (point) => point
    && Number.isFinite(point.x) && Number.isFinite(point.y);
  snapPreview = preview && validPoint(preview.from) && validPoint(preview.to)
    ? preview
    : null;
}

// Transient PowerPoint-style alignment guides. They are display-only and never
// enter document state or export output.
export function setSmartGuides(guides) {
  smartGuides = Array.isArray(guides) ? guides.filter((guide) =>
    guide && (guide.axis === "x" || guide.axis === "y")
    && Number.isFinite(guide.position) && Number.isFinite(guide.from) && Number.isFinite(guide.to)
  ) : [];
}

function renderSmartGuides(scene, zoom) {
  if (!smartGuides.length) return;
  const scale = zoom > 0 ? zoom : 1;
  const group = document.createElementNS(SVG_NS, "g");
  group.id = "smart-guides";
  group.setAttribute("pointer-events", "none");
  for (const guide of smartGuides) {
    const line = document.createElementNS(SVG_NS, "line");
    if (guide.axis === "x") {
      line.setAttribute("x1", guide.position); line.setAttribute("x2", guide.position);
      line.setAttribute("y1", guide.from); line.setAttribute("y2", guide.to);
    } else {
      line.setAttribute("x1", guide.from); line.setAttribute("x2", guide.to);
      line.setAttribute("y1", guide.position); line.setAttribute("y2", guide.position);
    }
    line.setAttribute("stroke", "#d63384");
    line.setAttribute("stroke-width", 1.2 / scale);
    line.setAttribute("stroke-dasharray", `${5 / scale} ${3 / scale}`);
    group.appendChild(line);
  }
  scene.appendChild(group);
}

/* ===== SNAP PREVIEW OVERLAY: closest pair only, zoom-invariant styling ===== */
function renderSnapPreview(scene, zoom) {
  if (!snapPreview) return;
  const scale = zoom > 0 ? zoom : 1;
  const group = document.createElementNS(SVG_NS, "g");
  group.setAttribute("id", "snap-preview");
  group.setAttribute("pointer-events", "none");

  // SINGLE red-dot indicator: when from and to coincide (endpoint/node attach),
  // draw ONE dot and no connecting line. Otherwise (body-move pairing preview)
  // keep the dashed link + a dot at each end.
  const coincident = Math.hypot(snapPreview.to.x - snapPreview.from.x,
                                snapPreview.to.y - snapPreview.from.y) < 0.5 / scale;
  if (!coincident) {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", snapPreview.from.x);
    line.setAttribute("y1", snapPreview.from.y);
    line.setAttribute("x2", snapPreview.to.x);
    line.setAttribute("y2", snapPreview.to.y);
    line.setAttribute("stroke", "#e03131");
    line.setAttribute("stroke-width", 1 / scale);
    line.setAttribute("stroke-dasharray", `${4 / scale} ${3 / scale}`);
    group.appendChild(line);
  }

  const dotPoints = coincident ? [snapPreview.to] : [snapPreview.from, snapPreview.to];
  for (const point of dotPoints) {
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", point.x);
    dot.setAttribute("cy", point.y);
    dot.setAttribute("r", 4 / scale);
    dot.setAttribute("fill", "#e03131");
    group.appendChild(dot);
  }
  scene.appendChild(group);
}

/* ----- 편집 화면의 그림: data URL → blob URL 재사용 -----
 * 장면을 매번 지우고 다시 그리므로 <image>도 매번 새로 생긴다. Safari(WebKit)는 data: 그림을 새 <image>마다 다시
 * 풀어(디코드) 큰 그림 8장이면 끌기 한 걸음에 1초 넘게 멈췄다. 같은 data URL에는 같은 blob URL을 주면 브라우저가
 * 풀어 둔 그림을 다시 쓴다. 편집 화면(#scene)에만 쓴다 — 내보내기·저장은 renderObject/obj.src를 그대로 쓴다. */
const imageUrlCache = new Map(); // data URL -> { url, generation }
let imageUrlGeneration = 0;
function cachedImageUrl(src) {
  if (typeof src !== "string" || src.length < 2048 || !/^data:image\/[\w.+-]+;base64,/.test(src)) return src;
  let entry = imageUrlCache.get(src);
  if (!entry) {
    try {
      const comma = src.indexOf(","), binary = atob(src.slice(comma + 1)), bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      entry = { url: URL.createObjectURL(new Blob([bytes], { type: src.slice(5, src.indexOf(";")) })) };
    } catch { return src; }
    imageUrlCache.set(src, entry);
  }
  entry.generation = imageUrlGeneration;
  return entry.url;
}
// 지금 문서의 어느 페이지에든 놓여 있는 그림 src(다듬는 중인 임시 그림 포함).
function liveImageSources(state) {
  const live = new Set();
  const collect = (objects) => {
    if (!Array.isArray(objects)) return;
    for (const obj of objects) if (obj && typeof obj.src === "string") live.add(obj.src);
  };
  collect(state.objects);
  // 지금 페이지는 state.objects가 참이다(pages 안의 사본은 페이지를 바꿀 때에만 맞춰진다).
  for (const page of Array.isArray(state.pages) ? state.pages : []) if (page?.id !== state.activePageId) collect(page?.objects);
  if (typeof state.imageEditSession?.src === "string") live.add(state.imageEditSession.src);
  return live;
}
// blob URL 놓아 주기. 이번 그리기에서 쓰는 URL은 건드리지 않는다(놓는 것은 모두 장면을 새로 그리기 직전이다).
//  - 문서가 통째로 바뀌면(불러오기·새로 만들기 — state.pages 배열이 새것이 된다) 새 문서에 없는 것은 바로 놓는다.
//  - 어느 페이지에도 없는 그림(지웠거나 바꾼 그림)은 그리기 50번 뒤에 놓는다(되돌리기로 금방 다시 쓰일 수 있어 바로 놓지 않음).
//    예전에는 캐시가 24개를 넘기 전에는 하나도 놓지 않아, 지운 그림의 사본이 창을 닫을 때까지 남았다.
//  - 다른 페이지에 있는 그림은 예전처럼 캐시가 24개를 넘을 때만 놓는다.
let imageUrlPages;
function releaseUnusedImageUrls(state) {
  if (imageUrlCache.size === 0) { imageUrlPages = state.pages; return; }
  const replaced = state.pages !== imageUrlPages;
  imageUrlPages = state.pages;
  if (!replaced && imageUrlGeneration % 25 !== 0) return;
  let live = null;
  const crowded = imageUrlCache.size > 24;
  for (const [src, entry] of imageUrlCache) {
    const stale = imageUrlGeneration - entry.generation > 50;
    if (!replaced && !stale) continue;
    if (!(stale && crowded)) {
      live ??= liveImageSources(state);
      if (live.has(src)) continue;
    }
    URL.revokeObjectURL(entry.url);
    imageUrlCache.delete(src);
  }
}

/* ----- main draw: project the drawing and editing aids ----- */
export function render(state, change) {
  if (change === 'native-text-input' && state.draftText?.nativeEditor) return;
  // 12-02: 확대경 거울(<use href="#scene">)은 그리는 동안 떼었다가 다 그린 뒤 한 번만 다시 붙인다(scene-mirrors.js).
  const resumeMirrors = suspendSceneMirrors();
  try { renderScene(state, change); } finally { selectionBBoxMemo = null; resumeMirrors(); }
}

// 12-02: 선택 표시를 그리는 동안 글자·수식의 getBBox를 한 번씩만 읽는다.
// 테두리 rect를 붙인 뒤 다음 글자를 읽으면 그때마다 레이아웃을 새로 해서(글자 200개 ⌘A면 레이아웃 205번),
// 객체를 다 붙인 뒤 첫 읽기에서 한꺼번에 재고 같은 그리기 안에서는 그 값을 다시 쓴다. 객체 요소는 그 뒤 바뀌지 않는다.
let selectionBBoxMemo = null;
function renderedElement(scene, id) {
  const memo = selectionBBoxMemo?.scene === scene ? selectionBBoxMemo.elements : null;
  if (memo?.has(id)) return memo.get(id);
  const el = scene.querySelector(`[data-id="${id}"]`);
  // 찾은 요소만 기억한다. 뒤에 붙는 손잡이도 data-id를 달지만 객체 요소보다 뒤라 처음 찾은 것이 그대로 맞다.
  if (el) memo?.set(id, el);
  return el;
}
// getBBox가 던지면(아직 배치 전) 그대로 다시 던진다 — 부르는 쪽의 try/catch가 예전처럼 처리한다.
function renderedElementBBox(scene, el) {
  const memo = selectionBBoxMemo?.scene === scene ? selectionBBoxMemo.boxes : null;
  if (!memo) return el.getBBox();
  let entry = memo.get(el);
  if (!entry) {
    try { entry = { box: el.getBBox() }; } catch (error) { entry = { error }; }
    memo.set(el, entry);
  }
  if (entry.error) throw entry.error;
  return entry.box;
}

// 화면만 움직일 때는 장면 앞쪽의 도화지·격자·객체를 그대로 둔다.
// 보조선·손잡이·초안은 매번 뒤쪽에 붙인다. 일반 편집은 같은 배열을 직접 고쳐도 항상 다시 그린다.
const sceneBases = new WeakMap();

// 도화지가 세로에 맞춰지는 창에서도 격자 한 칸은 화면의 16픽셀이다.
function updateChecker(pattern, zoom) {
  const size = 16 / zoom;
  pattern.setAttribute("width", size);
  pattern.setAttribute("height", size);
  const half = size / 2;
  for (const [i, tile] of Array.from(pattern.children).entries()) {
    tile.setAttribute("x", i === 2 ? half : 0);
    tile.setAttribute("y", i === 2 ? half : 0);
    tile.setAttribute("width", i ? half : size);
    tile.setAttribute("height", i ? half : size);
  }
}

function updateView(scene, state, zoom) {
  const base = sceneBases.get(scene);
  if (!base || base.page !== state.activePageId || base.objects !== state.objects
      || base.w !== state.artboard.w || base.h !== state.artboard.h || base.display !== state.artboardDisplay
      || base.grid !== state.grid?.visible || base.interval !== state.grid?.interval || base.opacity !== state.grid?.opacity
      || base.layers.length !== (state.layers?.length || 0)
      || base.layers.some(([id, visible], i) => id !== state.layers[i].id || visible !== state.layers[i].visible)
      || base.count !== state.objects.length || base.layer !== state.activeLayerId
      || base.editing !== state.draftText?.editingId || base.formula !== state.editingFormulaId
      || base.session !== state.imageEditSession) return false;

  // 다른 도구가 중간에 노드를 넣거나 뺐다면 전체 그리기로 복구한다.
  let next = scene.firstChild;
  for (const node of base.nodes) {
    if (node !== next) return false;
    next = next.nextSibling;
  }
  while (next) {
    const aid = next;
    next = next.nextSibling;
    aid.remove();
  }
  if (base.zoom !== zoom) {
    if (base.checker) updateChecker(base.checker, zoom);
    const width = HIT_PX / zoom;
    for (const hit of base.hits) hit.setAttribute("stroke-width", width);
    for (const { index, obj } of base.blocked) {
      const mark = blockedImageMark(obj, zoom);
      base.nodes[index].replaceWith(mark);
      base.nodes[index] = mark;
    }
    base.zoom = zoom;
  }
  return true;
}

function renderScene(state, change) {
  const scene = document.getElementById("scene");
  if (!scene) return;
  // 장면을 고치기 전에 배율을 한 번만 읽어 손잡이와 클릭 범위에 함께 쓴다.
  const selectionScale = selectionScaleForSvg(scene.ownerSVGElement, state.viewBox);
  const zoom = Number.isFinite(selectionScale) && selectionScale > 0 ? selectionScale : getZoom();
  if (change !== "viewBox" || !updateView(scene, state, zoom)) {
    sceneBases.delete(scene);
    drawObjects(scene, state, zoom);
  }
  drawEditingAids(scene, state, zoom);
}

function drawObjects(scene, state, zoom) {
  const hits = [], blocked = [];
  let checker = null;
  imageUrlGeneration += 1;
  releaseUnusedImageUrls(state);
  // 12-02: 객체 층은 조각(fragment)에 다 만든 뒤 한 번에 갈아 끼운다. 노드마다 붙이면 body 전체를 보는
  // MutationObserver들이 렌더 한 번에 기록 수백 개를 받았다. 그리는 결과·순서는 같다.
  const built = document.createDocumentFragment();

  // ----- per-object fill patterns -----
  const defs = document.createElementNS(SVG_NS, "defs");
  built.appendChild(defs);
  for (const obj of state.objects) {
    const pat = makeFillPattern(obj);
    if (pat) defs.appendChild(pat);
  }

  // ----- artboard: world-space rect from state.artboard (single source of truth),
  // centered on origin, non-interactive, always first. 1 world unit = 1 mm. -----
  const { w: _abW, h: _abH } = state.artboard;
  const artboard = document.createElementNS(SVG_NS, "rect");
  artboard.setAttribute("x", -_abW / 2);
  artboard.setAttribute("y", -_abH / 2);
  artboard.setAttribute("width", _abW);
  artboard.setAttribute("height", _abH);
  if (state.artboardDisplay === "checkerboard") {
    checker = document.createElementNS(SVG_NS, "pattern");
    checker.id = "artboard-display-checker";
    checker.setAttribute("patternUnits", "userSpaceOnUse");
    for (const fill of ["#e5e7eb", "#b9bec6", "#b9bec6"]) {
      const tile = document.createElementNS(SVG_NS, "rect");
      tile.setAttribute("fill", fill);
      checker.append(tile);
    }
    updateChecker(checker, zoom);
    defs.append(checker);
  }
  artboard.setAttribute("fill", state.artboardDisplay === "checkerboard" ? "url(#artboard-display-checker)" : "#ffffff");
  artboard.setAttribute("stroke", "#d0d7de");
  artboard.setAttribute("stroke-width", "1");
  artboard.setAttribute("vector-effect", "non-scaling-stroke");
  artboard.setAttribute("pointer-events", "none");
  built.appendChild(artboard);

  // ----- grid layer (between artboard and objects; never exported) -----
  if (state.grid && state.grid.visible) {
    built.appendChild(renderGrid(state));
  }

  // ----- committed objects (z-order = array order, DESIGN 1-1) -----
  // 단, text/formula는 항상 최상단(zOrderObjects) — 픽(pick.js hitTest)도 같은
  // view를 쓰므로 보이는 순서와 클릭 순서가 일치한다.
  const _editingId = state.draftText && state.draftText.editingId;
  setImageHrefResolver(cachedImageUrl);
  try {
  for (const obj of zOrderObjects(state.objects)) {
    // The object being re-edited is drawn by the draftText preview instead, so
    // skip its committed render to avoid double text while editing.
    if (_editingId && obj.id === _editingId) {
      if (obj.type === 'labeler') built.appendChild(renderLabeler(obj, { leadersOnly: true }));
      continue;
    }
    // A formula being re-edited is replaced by its inline editor overlay; skip
    // its committed render so the old glyphs don't show behind the input.
    if (state.editingFormulaId && obj.id === state.editingFormulaId) continue;
    const _layerId = obj.layerId ?? 1;
    const _layer = (state.layers || []).find(l => l.id === _layerId);
    if (_layer && _layer.visible === false) continue;
    const el = renderObject(obj, state.objects);
    if (!el) continue;
    // 지연 자르기 가이드는 별도의 빨간 점선 레이어가 그립니다.
    // 기본 렌더를 그대로 노출하면 일반 곡선 스타일(검은 선/면)이 섞여
    // 사용자가 그은 절단 경로가 칠해진 영역처럼 보일 수 있으므로,
    // 선택·이동용 hit twin만 남기고 시각적인 본체는 숨깁니다.
    const _isDelayedGuide = obj.delayedCut === true;
    if (_isDelayedGuide) el.setAttribute("opacity", "0");
    const _isActive = _layerId === state.activeLayerId;
    // 지연 자르기 가이드는 다른 레이어여도 0 그대로(0.5로 덮으면 검은 선이 비쳐 보인다).
    if (!_isActive && !_isDelayedGuide) el.setAttribute("opacity", "0.5");
    if (isLockedTracingImage(obj)) el.setAttribute("pointer-events", "none");
    if (!_isActive) el.setAttribute("pointer-events", "none");
    built.appendChild(el);
    // 1.7.3 시안 30 2절: 불러오지 않은 바깥 그림 자리 — 편집 화면에만 빗금 칸 + 꼬리표(내보내기 길에는 없음).
    if (isBlockedImage(obj)) {
      blocked.push({ index: built.childNodes.length, obj });
      built.appendChild(blockedImageMark(obj, zoom));
    }
    // Open-path hit twin: only on the active layer (other layers stay non-interactive).
    // 클릭 영역은 화면에서 같은 폭을 유지한다. 확대할 때에는 폭만 바꾼다.
    if (_isActive && !isLockedTracingImage(obj)) {
      const twin = makeHitTwin(obj, zoom, hits);
      if (twin) {
        el.setAttribute("pointer-events", "none"); // only the twin receives events
        built.appendChild(twin);
      }
    }
  }

  // Temporary pasted-image cleanup session. It is rendered but not committed:
  // no data-id, no picking, no export/save until Ctrl+Enter creates an object.
  if (state.imageEditSession) {
    const temp = renderImage({ ...state.imageEditSession, id: IMAGE_EDIT_SESSION_ID, opacity: 1 });
    if (temp) {
      temp.dataset.ui = "image-edit-session";
      built.appendChild(temp);
    }
  }

  } finally {
    setImageHrefResolver(null);
    scene.replaceChildren(built);
  }

  sceneBases.set(scene, {
    page: state.activePageId, objects: state.objects, count: state.objects.length,
    w: state.artboard.w, h: state.artboard.h, display: state.artboardDisplay,
    grid: state.grid?.visible, interval: state.grid?.interval, opacity: state.grid?.opacity,
    layers: (state.layers || []).map(layer => [layer.id, layer.visible]),
    layer: state.activeLayerId, editing: state.draftText?.editingId, formula: state.editingFormulaId,
    session: state.imageEditSession, nodes: Array.from(scene.childNodes), hits, blocked, zoom, checker,
  });
}

function drawEditingAids(scene, state, zoom) {
  const { w: _abW, h: _abH } = state.artboard;
  const _editingId = state.draftText?.editingId;
  // ----- ruler guides: editing aids only; export builds from objects separately -----
  const vb = state.viewBox;
  for (const guide of state.guides || []) {
    const group = document.createElementNS(SVG_NS, "g");
    group.dataset.guideId = guide.id;

    const setEnds = (line) => {
      if (guide.axis === "x") {
        line.setAttribute("x1", guide.position);
        line.setAttribute("x2", guide.position);
        line.setAttribute("y1", vb.y - vb.h);
        line.setAttribute("y2", vb.y + vb.h * 2);
      } else {
        // Extend past the viewBox so SVG letterboxing cannot leave a visible
        // gap between a horizontal guide and the left ruler.
        line.setAttribute("x1", vb.x - vb.w);
        line.setAttribute("x2", vb.x + vb.w * 2);
        line.setAttribute("y1", guide.position);
        line.setAttribute("y2", guide.position);
      }
    };

    const line = document.createElementNS(SVG_NS, "line");
    setEnds(line);
    line.setAttribute("stroke", state.selectedGuideId === guide.id ? "#0550ae" : "#0969da");
    // 11-11: 고른 안내선은 확실히 굵고 진하게(예전엔 색이 거의 같아 골랐는지 알기 어려웠다).
    line.setAttribute("stroke-width", state.selectedGuideId === guide.id ? "2.5" : "1");
    line.setAttribute("stroke-opacity", state.selectedGuideId === guide.id ? "1" : "0.65");
    line.setAttribute("vector-effect", "non-scaling-stroke");
    line.setAttribute("pointer-events", "none");
    group.appendChild(line);

    // Only the margins outside the artboard are draggable. The visible line
    // through the drawing area deliberately remains pointer-transparent.
    const addDragZone = (x1, y1, x2, y2) => {
      if (x1 === x2 && y1 === y2) return;
      const hit = document.createElementNS(SVG_NS, "line");
      hit.setAttribute("x1", x1);
      hit.setAttribute("y1", y1);
      hit.setAttribute("x2", x2);
      hit.setAttribute("y2", y2);
      hit.setAttribute("stroke", "transparent");
      hit.setAttribute("stroke-width", "10");
      hit.setAttribute("vector-effect", "non-scaling-stroke");
      hit.dataset.guideId = guide.id;
      hit.style.cursor = guide.axis === "x" ? "col-resize" : "row-resize";
      group.appendChild(hit);
    };
    if (guide.axis === "x") {
      const topEnd = Math.min(-_abH / 2, vb.y + vb.h);
      const bottomStart = Math.max(_abH / 2, vb.y);
      if (topEnd > vb.y) addDragZone(guide.position, vb.y, guide.position, topEnd);
      if (bottomStart < vb.y + vb.h) {
        addDragZone(guide.position, bottomStart, guide.position, vb.y + vb.h);
      }
    } else {
      const leftEnd = Math.min(-_abW / 2, vb.x + vb.w);
      const rightStart = Math.max(_abW / 2, vb.x);
      if (leftEnd > vb.x) addDragZone(vb.x, guide.position, leftEnd, guide.position);
      if (rightStart < vb.x + vb.w) {
        addDragZone(rightStart, guide.position, vb.x + vb.w, guide.position);
      }
    }
    scene.appendChild(group);
  }

  // 1.7.3(사용자 12-01 「자르기를 눌렀는데 왜 그림이 선택되냐」): 자르기 중에는 선택 테두리·손잡이를 그리지 않는다 — 자르기 영역만 보이게.
  const _selIds = state.activeTool === "CROP" ? [] : (state.selectedIds || []);
  // 객체를 다 붙인 뒤부터 이번 그리기 끝까지 글자 bbox를 한 번씩만 잰다(render의 finally에서 지움).
  if (_selIds.length) selectionBBoxMemo = { scene, elements: new Map(), boxes: new Map() };

  const _groupMembers = _selIds.map((id) => renderObjectById(state, id)).filter(Boolean);
  // 12-03 묶음 표시 색 되살리기: 선택이 정확히 묶음 하나 전체이면(모두 같은 groupId이고
  // 그 묶음의 구성원이 빠짐없이 골라졌으면) 바깥 상자와 구성원 점선을 초록으로 그린다.
  // 그냥 여러 개 고른 것은 파랑 그대로. 손잡이·잠금·지정(주황) 색은 바꾸지 않는다.
  const _wholeGroupId = (() => {
    const gid = _groupMembers[0]?.groupId;
    if (_selIds.length < 2 || !gid || _groupMembers.length !== _selIds.length) return null;
    if (!_groupMembers.every((o) => o.groupId === gid)) return null;
    const total = (state.objects || []).filter((o) => o.groupId === gid).length;
    return total === _selIds.length ? gid : null;
  })();
  const _frameColor = _wholeGroupId ? GROUP_SELECTION_COLOR : SELECTION_COLOR;
  if (_selIds.length > 1) {
    const _gbox = combinedGroupBBox(_groupMembers, scene);
    if (_gbox) {
      const _grect = document.createElementNS(SVG_NS, "rect");
      _grect.setAttribute("x", _gbox.x);
      _grect.setAttribute("y", _gbox.y);
      _grect.setAttribute("width", _gbox.w);
      _grect.setAttribute("height", _gbox.h);
      styleSelectionFrame(_grect, "multi-outer", _frameColor);
      if (_wholeGroupId) _grect.setAttribute("data-selection-group", _wholeGroupId);
      scene.appendChild(_grect);
    }
  }

  for (const _sid of _selIds) {
    const sel = renderObjectById(state, _sid);
    if (!sel || sel.id === _editingId) continue;
    const _selLayer = (state.layers || []).find(l => l.id === (sel.layerId ?? 1));
    if (_selLayer && _selLayer.visible === false) continue;
    if (sel.positionLocked) renderPositionLockMarker(sel, scene, zoom);
    const _selColor = state.targetedId === _sid ? "#e67700" : _frameColor;
    const _frameKind = _selIds.length > 1 ? "multi-member" : "single";
    if (sel.type === 'labeler') {
      const guide = renderLabeler(sel, { leadersOnly: true });
      guide.removeAttribute('data-id');
      guide.dataset.ui = 'labeler-selection';
      guide.setAttribute('pointer-events', 'none');
      for (const part of guide.querySelectorAll('line, path, polyline, circle')) {
        styleSelectionFrame(part, _frameKind, _selColor);
      }
      scene.appendChild(guide);
    } else if (sel.type === "line" || sel.type === "circuit" || sel.type === "pendulum" || sel.type === "spring"
        || sel.type === "chargefield" || sel.type === "fieldlines" || sel.type === "standingwave"
        || sel.type === "parabola" || sel.type === "groundarc"
        // 생명과학 p1/p2 계열 — 두 점을 잇는 점선 복제가 선택 표시다(위와 같은 규칙)
        || sel.type === "brace" || sel.type === "chromosome" || sel.type === "bilayer" || sel.type === "neuron") {
      // Line/circuit/pendulum have no bbox; the selection guide is a dashed copy
      // of the p1–p2 segment (pendulum: pivot → real bob, i.e. the string axis).
      const ln = document.createElementNS(SVG_NS, routed(sel) ? "path" : "line");
      if(routed(sel)){
        ln.setAttribute("d",ropePath(sel).d);
        ln.setAttribute("fill","none");
      }
      ln.setAttribute("x1", sel.p1.x);
      ln.setAttribute("y1", sel.p1.y);
      ln.setAttribute("x2", sel.p2.x);
      ln.setAttribute("y2", sel.p2.y);
      ln.setAttribute("stroke-width", "0.4"); // world units
      ln.setAttribute("stroke-dasharray", "0.6 0.6");
      ln.style.stroke = _selColor;
      ln.setAttribute("pointer-events", "none"); // decorative; the hit twin owns events
      styleSelectionFrame(ln, _frameKind, _selColor);
      scene.appendChild(ln);
    } else if (sel.type === "polyline" && sel.closed === true) {
      // Closed polyline takes branch-A (face) treatment: a dashed bbox rect guide,
      // matching rect/ellipse/triangle. Points are world-true so the box is axis-aligned.
      const bb = singleObjBBox(sel, scene);
      if (bb) {
        const box = document.createElementNS(SVG_NS, "rect");
        box.setAttribute("x", bb.x);
        box.setAttribute("y", bb.y);
        box.setAttribute("width", bb.w);
        box.setAttribute("height", bb.h);
        box.setAttribute("fill", "none");
        box.setAttribute("stroke-width", "0.4"); // world units
        box.setAttribute("stroke-dasharray", "0.6 0.6");
        box.style.stroke = _selColor;
        styleSelectionFrame(box, _frameKind, _selColor);
        scene.appendChild(box);
      }
    } else if (sel.type === "polyline") {
      // Open polyline: guide is a dashed copy of the path.
      const pl = document.createElementNS(SVG_NS, "polyline");
      pl.setAttribute("points", sel.points.map((p) => `${p.x},${p.y}`).join(" "));
      pl.setAttribute("fill", "none");
      pl.setAttribute("stroke-width", "0.4"); // world units
      pl.setAttribute("stroke-dasharray", "0.6 0.6");
      pl.style.stroke = _selColor;
      pl.setAttribute("pointer-events", "none"); // decorative; the hit twin owns events
      styleSelectionFrame(pl, _frameKind, _selColor);
      scene.appendChild(pl);
    } else if (sel.type === "curve" && sel.closed === true) {
      // Closed curve: bbox rect guide (same as closed polyline).
      const bb = singleObjBBox(sel, scene);
      if (bb) {
        const box = document.createElementNS(SVG_NS, "rect");
        box.setAttribute("x", bb.x);
        box.setAttribute("y", bb.y);
        box.setAttribute("width", bb.w);
        box.setAttribute("height", bb.h);
        box.setAttribute("fill", "none");
        box.setAttribute("stroke-width", "0.4");
        box.setAttribute("stroke-dasharray", "0.6 0.6");
        box.style.stroke = _selColor;
        styleSelectionFrame(box, _frameKind, _selColor);
        scene.appendChild(box);
      }
    } else if (sel.type === "curve") {
      // Open curve: dashed copy of the smooth path.
      const cv = document.createElementNS(SVG_NS, "path");
      cv.setAttribute("d", catmullRomPath(sel.points));
      cv.setAttribute("fill", "none");
      cv.setAttribute("stroke-width", "0.4"); // world units
      cv.setAttribute("stroke-dasharray", "0.6 0.6");
      cv.style.stroke = _selColor;
      cv.setAttribute("pointer-events", "none"); // decorative; the hit twin owns events
      styleSelectionFrame(cv, _frameKind, _selColor);
      scene.appendChild(cv);
    } else if (sel.type === "text" || sel.type === "formula") {
      // getBBox() on the already-rendered element gives the exact visual bounds.
      // (formula's <g> includes a transparent body rect spanning its whole box.)
      const textEl = renderedElement(scene, sel.id);
      if (textEl) {
        try {
          // getBBox()는 요소 자신의 transform 미반영 → 장평(가로 배율)을 먼저 보정.
          const measured = hasLabelTypography(sel) ? nativeLabelBounds(sel) : null;
          const bb = measured ? { x: measured.x, y: measured.y, width: measured.w, height: measured.h }
            : scaleBBoxForWidth(sel, renderedElementBBox(scene, textEl));
          const box = document.createElementNS(SVG_NS, "rect");
          box.setAttribute("x", bb.x);
          box.setAttribute("y", bb.y);
          box.setAttribute("width", bb.width);
          box.setAttribute("height", bb.height);
          box.setAttribute("fill", "none");
          box.setAttribute("stroke-width", "0.4");
          box.setAttribute("stroke-dasharray", "0.6 0.6");
          box.style.stroke = _selColor;
          styleSelectionFrame(box, _frameKind, _selColor);
          // getBBox()는 요소 자신의 rotate 변환을 반영하지 않으므로 회전된 텍스트/수식은
          // 선택 외곽선이 회전 전 위치에 남는다 → 렌더와 동일한 rotate를 박스에도 적용.
          // (text는 앵커 obj.x/obj.y, formula는 박스 중심이 피벗)
          if (sel.rotation && !hasLabelTypography(sel)) {
            const px = sel.type === "formula" ? sel.x + (sel.w || 0) / 2 : sel.x;
            const py = sel.type === "formula" ? sel.y + (sel.h || 0) / 2 : sel.y;
            box.setAttribute("transform", `rotate(${sel.rotation} ${px} ${py})`);
          }
          scene.appendChild(box);
        } catch (_) { /* not laid out yet */ }
      }
    } else if (sel.type === "anglearc") {
      // EDIT-TIME GUIDE: the arc's TWO bounding radii (vertex → each arc end),
      // drawn as dashed lines in the SAME visual family as the selection box.
      // Projection only — lives in this overlay (never in renderObject), so it
      // shows only while selected and is excluded from SVG/PNG export like handles.
      const r = sel.radius || 0;
      const a0 = (sel.startAngle || 0) * Math.PI / 180;
      const a1 = ((sel.startAngle || 0) + (sel.sweepAngle ?? 0)) * Math.PI / 180;
      for (const rad of [a0, a1]) {
        const ray = document.createElementNS(SVG_NS, "line");
        ray.setAttribute("x1", sel.x);
        ray.setAttribute("y1", sel.y);
        ray.setAttribute("x2", sel.x + r * Math.cos(rad));
        ray.setAttribute("y2", sel.y - r * Math.sin(rad)); // +Y up → SVG y down
        ray.setAttribute("fill", "none");
        ray.setAttribute("stroke-width", "0.4"); // world units, matches the box
        ray.setAttribute("stroke-dasharray", "0.6 0.6");
        ray.style.stroke = _selColor;
        ray.setAttribute("pointer-events", "none");
        styleSelectionFrame(ray, _frameKind, _selColor);
        scene.appendChild(ray);
      }
      // Dashed bbox guide (vertex-centered square of radius r), matching the
      // branch-A selection boxes so the arc reads as a normal selected object.
      const _bb = singleObjBBox(sel, scene);
      if (_bb) {
        const box = document.createElementNS(SVG_NS, "rect");
        box.setAttribute("x", _bb.x);
        box.setAttribute("y", _bb.y);
        box.setAttribute("width", _bb.w);
        box.setAttribute("height", _bb.h);
        box.setAttribute("fill", "none");
        box.setAttribute("stroke-width", "0.4");
        box.setAttribute("stroke-dasharray", "0.6 0.6");
        box.style.stroke = _selColor;
        styleSelectionFrame(box, _frameKind, _selColor);
        scene.appendChild(box);
      }
    } else if (sel.type === "rightangle") {
      const bb = singleObjBBox(sel, scene);
      if (bb) {
        const box = document.createElementNS(SVG_NS, "rect");
        box.setAttribute("x", bb.x);
        box.setAttribute("y", bb.y);
        box.setAttribute("width", bb.w);
        box.setAttribute("height", bb.h);
        box.setAttribute("fill", "none");
        box.setAttribute("stroke-width", "0.4");
        box.setAttribute("stroke-dasharray", "0.6 0.6");
        box.style.stroke = _selColor;
        styleSelectionFrame(box, _frameKind, _selColor);
        scene.appendChild(box);
      }
    } else if (sel.type === "funcgraph") {
      const bb = singleObjBBox(sel, scene);
      if (bb) {
        const box = document.createElementNS(SVG_NS, "rect");
        box.setAttribute("x", bb.x);
        box.setAttribute("y", bb.y);
        box.setAttribute("width", bb.w);
        box.setAttribute("height", bb.h);
        box.setAttribute("fill", "none");
        box.setAttribute("stroke-width", "0.4");
        box.setAttribute("stroke-dasharray", "0.6 0.6");
        box.style.stroke = _selColor;
        styleSelectionFrame(box, _frameKind, _selColor);
        scene.appendChild(box);
      }
    } else {
      const box = document.createElementNS(SVG_NS, "rect");
      const frame = isLabApparatus(sel) ? labBBox(sel) : sel;
      if(sel.flightMarks)box.setAttribute("data-flight-frame","");
      box.setAttribute("x", frame.x);
      box.setAttribute("y", frame.y);
      box.setAttribute("width", frame.w);
      box.setAttribute("height", frame.h);
      box.setAttribute("fill", "none");
      box.setAttribute("stroke-width", "0.4"); // world units
      box.setAttribute("stroke-dasharray", "0.6 0.6");
      box.style.stroke = _selColor;
      styleSelectionFrame(box, _frameKind, _selColor);
      if (sel.rotation) {
        const cx = sel.x + sel.w / 2, cy = sel.y + sel.h / 2;
        box.setAttribute("transform", `rotate(${sel.rotation} ${cx} ${cy})`);
      }
      scene.appendChild(box);
    }
  }

  if (_selIds.length === 1) {
    const handleSel = renderObjectById(state, _selIds[0]);
    // 숨긴 레이어의 객체에는 핸들을 그리지 않는다(보이지 않는 객체가 변형되는 것 방지).
    const _hLayer = handleSel && (state.layers || []).find(l => l.id === (handleSel.layerId ?? 1));
    const _hVisible = !(_hLayer && _hLayer.visible === false);
    if (handleSel && handleSel.id !== _editingId && _hVisible && !state.targetedId) {
      if (isLabApparatus(handleSel)) {
        if (["V","rotate"].includes(state.activeTool)) renderLabApparatusHandles(handleSel, scene, zoom, state.activeTool, state.flightEdit);
      } else {
        const linked=["ellipse","rect"].includes(handleSel.type)&&state.objects.some(o=>o.ropeLinks&&Object.values(o.ropeLinks).some(l=>l?.id===handleSel.id));
        renderHandles(handleSel,scene,zoom,state.activeTool,linked);
      }
      if (isRopePulley(handleSel) && !handleSel.locked && state.activeTool === "V") {
        ropeHandles(handleSel,scene,zoom,labWorldPoint);
      }
      if (["V","rotate"].includes(state.activeTool)) renderAnchors(scene,state,handleSel,zoom);
      if (isOpticalBench(handleSel) && !handleSel.locked && state.activeTool === "V") {
        renderOpticalBenchHandles(handleSel, scene, zoom);
      }
    }
  } else if (_selIds.length > 1 && !state.targetedId) {
    const _members = _selIds.map((id) => state.objects.find((o) => o.id === id)).filter(Boolean);
    if (_members.length === _selIds.length && !_members.some((o) => o.locked)) {
      const _box = combinedGroupBBox(_members, scene);
      if (_box) {
        renderHandles(
          { type: "rect", id: "__group__", x: _box.x, y: _box.y, w: _box.w, h: _box.h, rotation: 0 },
          scene, zoom, state.activeTool
        );
      }
    }
  }

  /* ===== SNAP PREVIEW OVERLAY HOOK: same transient layer as selection handles ===== */
  renderSmartGuides(scene, zoom);
  renderSnapPreview(scene, zoom);

  // ----- live drag preview (ephemeral; not in state.objects yet) -----
  if (state.draft) {
    const d = state.draft;

    if (d.type !== "rect" && SIZE_TYPES.has(d.type)) {
      const box = document.createElementNS(SVG_NS, "rect");
      box.setAttribute("x", d.x);
      box.setAttribute("y", d.y);
      box.setAttribute("width", d.w);
      box.setAttribute("height", d.h);
      box.setAttribute("fill", "none");
      box.style.stroke = "var(--c-main, #0969da)";
      box.setAttribute("stroke-width", d.strokeWidth);
      box.setAttribute("stroke-dasharray", "0.6 0.6"); // world-unit dashes
      scene.appendChild(box);
    }

    // anglearc preview: a blue dashed rubber-band radius from the vertex to the
    // start point, showing the vertex + radius while the arc (below) previews the
    // sweep. Projection only — the committed arc carries no radius line.
    if (d.type === "anglearc") {
      const rad = (d.startAngle || 0) * Math.PI / 180;
      const ex = d.x + (d.radius || 0) * Math.cos(rad);
      const ey = d.y - (d.radius || 0) * Math.sin(rad); // +Y up → SVG y down
      const guide = document.createElementNS(SVG_NS, "line");
      guide.setAttribute("x1", d.x);
      guide.setAttribute("y1", d.y);
      guide.setAttribute("x2", ex);
      guide.setAttribute("y2", ey);
      guide.setAttribute("fill", "none");
      guide.style.stroke = "var(--c-main, #0969da)";
      guide.setAttribute("stroke-width", "0.3");
      guide.setAttribute("stroke-dasharray", "0.6 0.6");
      guide.setAttribute("pointer-events", "none");
      scene.appendChild(guide);
    }

    // The actual shape outline that will be committed, drawn inside the guide.
    // Render it SOLID exactly as the real shape will look (black stroke, same
    // stroke-width from renderObject) ??no dashing ??so the preview matches.
    const el = renderObject(d);
    if (el) {
      scene.appendChild(el);
    }
    if (d.type === "labeler") {
      for (const point of [d.p1, d.elbow].filter(Boolean)) {
        const dot = document.createElementNS(SVG_NS, "circle");
        dot.setAttribute("cx", point.x);
        dot.setAttribute("cy", point.y);
        dot.setAttribute("r", 4 / zoom);
        dot.style.fill = "var(--c-main, #0969da)";
        dot.setAttribute("pointer-events", "none");
        dot.dataset.ui = "labeler-draft-point";
        scene.appendChild(dot);
      }
    }
  }

  // Optional non-native preview. Normal editing uses the textarea overlay so
  // its visible glyphs and native caret share one browser text layout.
  if (state.draftText && !state.draftText.nativeEditor && (state.draftText.text || "").length) {
    const dt = state.draftText;
    const tEl = renderText(dt);
    tEl.dataset.ui = "draft-text";
    scene.appendChild(tEl);
    try {
      const bb = scaleBBoxForWidth(dt, tEl.getBBox()); // 장평 보정(위 규칙과 동일)
      const pad = 3 / zoom; // ~3 screen px of padding, zoom-stable
      const box = document.createElementNS(SVG_NS, "rect");
      box.setAttribute("x", bb.x - pad);
      box.setAttribute("y", bb.y - pad);
      box.setAttribute("width", bb.width + pad * 2);
      box.setAttribute("height", bb.height + pad * 2);
      box.setAttribute("fill", "none");
      box.setAttribute("stroke-width", "0.4");
      box.setAttribute("stroke-dasharray", "0.6 0.6");
      box.style.stroke = "var(--c-main, #0969da)";
      box.setAttribute("pointer-events", "none");
      box.dataset.ui = "draft-text-outline";
      scene.appendChild(box);
    } catch (_) { /* not laid out yet */ }
  }

}

function renderPositionLockMarker(obj, scene, zoom) {
  const box = singleObjBBox(obj, scene);
  if (!box) return;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const arm = 6 / zoom;
  const gap = 2 / zoom;
  const sw = 1.5 / zoom;
  const marker = document.createElementNS(SVG_NS, "g");
  marker.setAttribute("data-ui", "position-lock-anchor");
  marker.setAttribute("pointer-events", "none");
  for (const [x1, y1, x2, y2] of [
    [cx - arm, cy, cx - gap, cy], [cx + gap, cy, cx + arm, cy],
    [cx, cy - arm, cx, cy - gap], [cx, cy + gap, cx, cy + arm],
  ]) {
    const line = document.createElementNS(SVG_NS, "line");
    line.setAttribute("x1", x1); line.setAttribute("y1", y1);
    line.setAttribute("x2", x2); line.setAttribute("y2", y2);
    line.setAttribute("stroke", "#8b5cf6");
    line.setAttribute("stroke-width", sw);
    line.setAttribute("stroke-linecap", "round");
    marker.appendChild(line);
  }
  const dot = document.createElementNS(SVG_NS, "circle");
  dot.setAttribute("cx", cx); dot.setAttribute("cy", cy);
  dot.setAttribute("r", 1.5 / zoom);
  dot.setAttribute("fill", "#8b5cf6");
  marker.appendChild(dot);
  scene.appendChild(marker);
}

/* ===== GRID LAYER (reference grid drawn on artboard; never in exports) ===== */
function renderGrid(state) {
  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("id", "grid-layer");
  g.setAttribute("pointer-events", "none");

  const { w: abW, h: abH } = state.artboard;
  const left   = -abW / 2;
  const right  =  abW / 2;
  const top    = -abH / 2;
  const bottom =  abH / 2;

  // 1-10 → 0.1-1.0, applied directly to stroke color so lines are fully black at max
  const opacity = state.grid.opacity / 10;
  const majorStroke = `rgba(0,0,0,${opacity.toFixed(2)})`;
  const minorStroke = `rgba(0,0,0,${(opacity * 0.5).toFixed(2)})`;

  // 음수/0/빈값이 들어오면(입력칸 min 속성은 타이핑을 못 막음) x가 매회 감소하며
  // x<=xMax가 영원히 참이 돼 무한 루프로 탭이 정지한다 → 하한 1로 클램프.
  const STEP  = Math.max(1, Number(state.grid.interval) || 10);
  const MAJOR = STEP * 5;

  // Vertical lines (x = constant)
  const xMin = Math.ceil(left  / STEP) * STEP;
  const xMax = Math.floor(right / STEP) * STEP;
  for (let x = xMin; x <= xMax; x += STEP) {
    const isMajor = x % MAJOR === 0;
    const ln = document.createElementNS(SVG_NS, "line");
    ln.setAttribute("x1", x);  ln.setAttribute("y1", top);
    ln.setAttribute("x2", x);  ln.setAttribute("y2", bottom);
    ln.setAttribute("stroke", isMajor ? majorStroke : minorStroke);
    ln.setAttribute("stroke-width", isMajor ? 0.3 : 0.2);
    ln.setAttribute("vector-effect", "non-scaling-stroke");
    g.appendChild(ln);
    if (isMajor) {
      const lbl = document.createElementNS(SVG_NS, "text");
      lbl.setAttribute("x", x);
      lbl.setAttribute("y", bottom + 1.5);
      lbl.setAttribute("font-size", "1.8");
      lbl.setAttribute("fill", majorStroke);
      lbl.setAttribute("text-anchor", "middle");
      lbl.setAttribute("dominant-baseline", "hanging");
      lbl.setAttribute("font-family", "IBM Plex Mono, monospace");
      lbl.textContent = String(x);
      g.appendChild(lbl);
    }
  }

  // Horizontal lines (y = constant)
  const yMin = Math.ceil(top    / STEP) * STEP;
  const yMax = Math.floor(bottom / STEP) * STEP;
  for (let y = yMin; y <= yMax; y += STEP) {
    const isMajor = y % MAJOR === 0;
    const ln = document.createElementNS(SVG_NS, "line");
    ln.setAttribute("x1", left);  ln.setAttribute("y1", y);
    ln.setAttribute("x2", right); ln.setAttribute("y2", y);
    ln.setAttribute("stroke", isMajor ? majorStroke : minorStroke);
    ln.setAttribute("stroke-width", isMajor ? 0.3 : 0.2);
    ln.setAttribute("vector-effect", "non-scaling-stroke");
    g.appendChild(ln);
    if (isMajor) {
      const lbl = document.createElementNS(SVG_NS, "text");
      lbl.setAttribute("x", left - 1);
      lbl.setAttribute("y", y);
      lbl.setAttribute("font-size", "1.8");
      lbl.setAttribute("fill", majorStroke);
      lbl.setAttribute("text-anchor", "end");
      lbl.setAttribute("dominant-baseline", "middle");
      lbl.setAttribute("font-family", "IBM Plex Mono, monospace");
      lbl.textContent = String(y);
      g.appendChild(lbl);
    }
  }

  return g;
}

/* ===== HIT TWIN (open paths: one fat invisible band unifies hover + grab/click) =====
 * A thin line/polyline/curve is only ~1px of real geometry, so the visible stroke
 * is the lone element that can receive pointer events — making thin open paths
 * almost impossible to grab (transform.js reads e.target's data-id) and giving no
 * hover affordance. Fix: for every OPEN path render a transparent duplicate over
 * the SAME geometry with a fat, zoom-INVARIANT stroke (HIT_PX screen px / getZoom()
 * world units) carrying the SAME data-id. pointer-events="stroke" makes the band
 * hittable despite transparent paint; cursor:pointer drives hover + selection/grab
 * from this ONE element. The visible stroke is set pointer-events="none" so only the
 * twin is interactive. Closed shapes already grab via their (transparent-capable)
 * fill, so they get no twin. Twins exist only in the editor render() — export builds
 * from renderObject(), so they never reach SVG/PNG output or the export viewBox. */
const HIT_PX = 12; // constant on-screen hit width (px), mirroring the handle/zoom pattern

function isLockedTracingImage(obj) {
  return !!obj && obj.type === "image" && (obj.imageSelectionLocked === true || (obj.mode === "background" && obj.locked === true));
}

function makeHitTwin(obj, zoom, hits) {
  if(obj.kind==="mechanics_flight" && obj.flightMarks || obj.kind==="mechanics_wheelset" && obj.ropeFrame)return;
  let twin = null;
  if (routed(obj)) {
    twin = document.createElementNS(SVG_NS,"path");
    twin.setAttribute("d",ropePath(obj).d);
  } else if (obj.type === "line") {
    twin = document.createElementNS(SVG_NS, "line");
    twin.setAttribute("x1", obj.p1.x);
    twin.setAttribute("y1", obj.p1.y);
    twin.setAttribute("x2", obj.p2.x);
    twin.setAttribute("y2", obj.p2.y);
  } else if (obj.type === "polyline" && obj.closed !== true) {
    twin = document.createElementNS(SVG_NS, "polyline");
    twin.setAttribute("points", (obj.points || []).map((p) => `${p.x},${p.y}`).join(" "));
  } else if (obj.type === "funcgraph" && (obj.curveStyle === "straight" || obj.sourceKind === "points")) {
    // 직선/꺾은선 계열(요구 ④): 히트 영역도 실제 렌더(직선 세그먼트)와 맞춘다(Catmull-Rom 곡선이면 어긋남).
    twin = document.createElementNS(SVG_NS, "polyline");
    twin.setAttribute("points", (obj.points || []).map((p) => `${p.x},${p.y}`).join(" "));
  } else if ((obj.type === "curve" && obj.closed !== true) || obj.type === "funcgraph") {
    twin = document.createElementNS(SVG_NS, "path");
    twin.setAttribute("d", catmullRomPath(obj.points || []));
  } else if (obj.type === "rect" || obj.type === "ellipse" || obj.type === "triangle" ||
             obj.type === "image" || obj.type === "svgAsset" || obj.type === "axes" || obj.type === "coordplane" || obj.type === "optics" ||
             obj.type === "apparatus") {
    twin = document.createElementNS(SVG_NS, "rect");
    const bb = isLabApparatus(obj) ? labBBox(obj) : obj;
    twin.setAttribute("x", bb.x);
    twin.setAttribute("y", bb.y);
    twin.setAttribute("width", bb.w);
    twin.setAttribute("height", bb.h);
    if (obj.rotation) {
      const cx = obj.x + obj.w / 2, cy = obj.y + obj.h / 2;
      twin.setAttribute("transform", `rotate(${obj.rotation} ${cx} ${cy})`);
    }
  } else if (obj.type === "anglearc") {
    const r = obj.radius || 0;
    twin = document.createElementNS(SVG_NS, "rect");
    twin.setAttribute("x", obj.x - r);
    twin.setAttribute("y", obj.y - r);
    twin.setAttribute("width", r * 2);
    twin.setAttribute("height", r * 2);
  } else if (obj.type === "rightangle") {
    const r = (obj.size || 0) * 1.6;
    twin = document.createElementNS(SVG_NS, "rect");
    twin.setAttribute("x", obj.x - r);
    twin.setAttribute("y", obj.y - r);
    twin.setAttribute("width", r * 2);
    twin.setAttribute("height", r * 2);
  } else if (obj.type === "labeler") {
    twin = renderLabeler(obj, { leadersOnly: true });
    for (const part of twin.querySelectorAll('line, path, polyline, circle')) {
      part.setAttribute('stroke', 'transparent');
      part.setAttribute('fill', 'none');
      hits.push(part);
      part.setAttribute('stroke-width', HIT_PX / zoom);
      part.setAttribute('pointer-events', 'stroke');
    }
    // The glyph body remains clickable independently of the leader geometry.
    let labelHit;
    if (obj.leaderRoutes?.length) {
      const { label } = deriveLabelLeaderGeometry(obj);
      labelHit = document.createElementNS(SVG_NS, 'polygon');
      labelHit.setAttribute('points', label.polygon.map(p => `${p.x},${p.y}`).join(' '));
    } else {
      const size = obj.labelSize || DEFAULT_TEXT_SIZE_MM;
      const m = measureLabelTypography(obj, size);
      const w = Math.max(m.rotatedW, size), h = Math.max(m.rotatedH, size);
      labelHit = document.createElementNS(SVG_NS, 'rect');
      labelHit.setAttribute('x', obj.p2.x - w / 2);
      labelHit.setAttribute('y', obj.p2.y - h / 2);
      labelHit.setAttribute('width', w);
      labelHit.setAttribute('height', h);
    }
    labelHit.setAttribute('fill', 'transparent');
    labelHit.setAttribute('pointer-events', 'all');
    twin.appendChild(labelHit);
  } else {
    return null; // not an open path → no twin (closed shapes grab via fill)
  }
  const isRectTwin = twin.tagName.toLowerCase() === "rect";
  twin.setAttribute("fill", isRectTwin ? "transparent" : "none");
  twin.setAttribute("stroke", "transparent");
  hits.push(twin);
  twin.setAttribute("stroke-width", HIT_PX / zoom); // zoom-invariant screen px
  twin.setAttribute("stroke-linecap", "round");
  twin.setAttribute("stroke-linejoin", "round");
  twin.setAttribute("pointer-events", isRectTwin ? "all" : "stroke");
  if (obj.id) twin.dataset.id = obj.id;
  twin.dataset.ui = "hit-twin";
  return twin;
}

/* ----- per-object dispatch (one branch per shape type) ----- */
// Exported so SVG export reuses the exact same per-object node builders
// (no duplicated shape-drawing code; DESIGN 1-1 projection stays single-source).
export function renderObject(obj, objects = []) {
  obj = resolveObjectStyle(obj);
  switch (obj.type) {
    case "rect":
      return renderRect(obj);
    case "ellipse":
      return renderEllipse(obj);
    case "triangle":
      return renderTriangle(obj);
    case "line":
      return renderLine(obj);
    case "polyline":
      return renderPolyline(obj);
    case "curve":
      return renderCurve(obj);
    case "text":
      return hasLabelTypography(obj) ? renderNativeLabelTypography(obj) : renderText(obj);
    case "formula":
      return hasLabelTypography(obj) ? renderNativeLabelTypography(obj) : renderFormula(obj);
    case "image":
      return renderImage(obj);
    case "svgAsset":
      return renderSvgAsset(obj);
    case "axes":
      return renderAxes(obj);
    case "coordplane":
      return renderCoordplane(obj);
    case "funcgraph":
      return renderFuncgraph(obj, objects.find(o => o.id === obj.planeId && o.type === 'coordplane'));
    case "anglearc":
      return renderAngleArc(obj);
    case "rightangle":
      return renderRightAngle(obj);
    case "labeler":
      return renderLabeler(obj);
    case "circuit":
      return renderCircuit(obj);
    case "optics":
      return renderOptics(obj);
    case "apparatus":
      return renderApparatus(obj);
    case "pendulum":
      return renderPendulum(obj);
    case "spring":
      return renderSpring(obj);
    case "chargefield":
      return renderChargeField(obj);
    case "fieldlines":
      return renderFieldLines(obj);
    case "standingwave":
      return renderStandingWave(obj);
    case "gauge":
      return renderGauge(obj);
    case "solid3d":
      return obj.kind === "axes3d" && obj.variant === "ground"
        ? renderScaledGeometry(obj, renderSolid3d) : renderSolid3d(obj);
    case "parabola":
      return renderParabola(obj);
    case "groundarc":
      return renderGroundArc(obj);
    case "brace":
      return renderBrace(obj);
    case "chromosome":
      return renderChromosome(obj);
    case "bilayer":
      return renderBilayer(obj);
    case "neuron":
      return renderNeuron(obj);
    case "legend":
      return renderLegend(obj);
    case "pedigree":
      return renderPedigree(obj);
    /* ----- 화학 부품 10종 (docs/CHEM_PARTS_SPEC.md) ----- */
    case "vessel":
      return renderVessel(obj);
    case "chemmodel":
      return renderChemModel(obj);
    case "particlebox":
      return renderParticleBox(obj);
    case "orbital":
      return renderOrbital(obj);
    case "bondgroup":
      return renderBondGroup(obj);
    case "chemchart":
      return renderChemChart(obj);
    case "axisbreak":
      return renderAxisBreak(obj);
    case "bubble":
      return renderBubble(obj);
    case "chemgraph":
      return renderChemGraph(obj);
    case "electrode":
      return renderElectrode(obj);
    case "periodic":
      return renderPeriodic(obj);
    default:
      return null;
  }
}

/* ----- bbox of one object in world space (text uses its rendered <text> box) ----- */
export function singleObjBBox(o, scene) {
  if (isRopePulley(o)) {
    const {left,right,pin,cx,cy,r}=ropeLayout(o);
    const narrow=["ropeEdge","guideEdge","guideMoving"].includes(o.variant);
    const extent=narrow?r*.21:r;
    const points=[...(isGuide(o)?[]:[left.end,right.end]),{x:cx-r,y:cy-r},{x:cx+r,y:cy+r},
      {x:cx+r,y:cy-r},{x:cx-r,y:cy+r},{x:pin.x-extent,y:pin.y},{x:pin.x+extent,y:pin.y}];
    if(narrow)points.push({x:pin.x,y:pin.y-extent},{x:pin.x,y:pin.y+extent});
    const world=points.map(p=>labWorldPoint(o,p));
    const xs=world.map(p=>p.x),ys=world.map(p=>p.y),x=Math.min(...xs),y=Math.min(...ys);
    return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y};
  }
  if (isLabApparatus(o)) {
    const b = labBBox(o), points = [[b.x,b.y],[b.x+b.w,b.y],[b.x,b.y+b.h],[b.x+b.w,b.y+b.h]].map(([x,y])=>labWorldPoint(o,{x,y}));
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    return {x:Math.min(...xs),y:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)};
  }
  // was: rect|ellipse|triangle|image|svgAsset|axes|coordplane|optics|apparatus
  if (SIZE_TYPES.has(o.type)) {
    const deg = o.rotation || 0;
    if (!deg) return { x: o.x, y: o.y, w: o.w, h: o.h };
    const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
    const corners = [
      rotPt(o.x,       o.y,       cx, cy, deg),
      rotPt(o.x + o.w, o.y,       cx, cy, deg),
      rotPt(o.x + o.w, o.y + o.h, cx, cy, deg),
      rotPt(o.x,       o.y + o.h, cx, cy, deg),
    ];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of corners) {
      if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y;
    }
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  // anglearc has no x/y/w/h — its box is the vertex-centered square of radius r.
  if (o.type === "anglearc") {
    const r = o.radius || 0;
    return { x: o.x - r, y: o.y - r, w: 2 * r, h: 2 * r };
  }
  if (o.type === "rightangle") {
    const size = Math.max(o.size || 4, 0.1);
    const angle = (o.angle || 0) * Math.PI / 180;
    const side = (o.orientation ?? 1) >= 0 ? 1 : -1;
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const vx = -uy * side, vy = ux * side;
    const xs = [o.x, o.x + ux * size, o.x + (ux + vx) * size, o.x + vx * size];
    const ys = [o.y, o.y + uy * size, o.y + (uy + vy) * size, o.y + vy * size];
    const x = Math.min(...xs), y = Math.min(...ys);
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  }
  if (TEXT_MEASURED_TYPES.has(o.type)) { // was: text|formula
    const el = renderedElement(scene, o.id);
    if (el) {
      try { const bb = scaleBBoxForWidth(o, renderedElementBBox(scene, el)); return { x: bb.x, y: bb.y, w: bb.width, h: bb.height }; }
      catch (_) { /* not laid out yet */ }
    }
    return null;
  }
  if (o.type === "line" || o.type === "circuit") {
    return {
      x: Math.min(o.p1.x, o.p2.x), y: Math.min(o.p1.y, o.p2.y),
      w: Math.abs(o.p2.x - o.p1.x), h: Math.abs(o.p2.y - o.p1.y),
    };
  }
  if (o.type === "labeler") {
    if (o.leaderRoutes?.length) return deriveLabelLeaderGeometry(o).bounds;
    const a = o.p1 || { x: 0, y: 0 }, b = o.p2 || a;
    const sz = (o.labelSize || DEFAULT_TEXT_SIZE_MM) * 0.7; // pad for the label glyph
    const typography = hasLabelTypography(o) ? measureLabelTypography(o) : null;
    const hw = typography ? typography.rotatedW / 2 : sz, hh = typography ? typography.rotatedH / 2 : sz;
    const points = [...leaderRoutePoints(o.leaderRoutes), a, o.elbow, o.p3, ...(o.extraAnchors || [])].filter(Boolean);
    for (const dot of labelerTargetDots(o)) {
      points.push({ x: dot.x - dot.r, y: dot.y - dot.r }, { x: dot.x + dot.r, y: dot.y + dot.r });
    }
    const minX = Math.min(...points.map(p => p.x), b.x - hw), minY = Math.min(...points.map(p => p.y), b.y - hh);
    const maxX = Math.max(...points.map(p => p.x), b.x + hw), maxY = Math.max(...points.map(p => p.y), b.y + hh);
    return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
  }
  if (o.type === "pendulum") {
    return pendulumBBox(o);
  }
  if (o.type === "spring") {
    return springBBox(o);
  }
  if (o.type === "chargefield") return chargeFieldBBox(o);
  if (o.type === "fieldlines") return fieldLinesBBox(o);
  if (o.type === "standingwave") return standingWaveBBox(o);
  if (o.type === "parabola") return parabolaBBox(o);
  if (o.type === "groundarc") return groundArcBBox(o);
  if (o.type === "brace") return braceBBox(o);
  if (o.type === "chromosome") return chromosomeBBox(o);
  if (o.type === "bilayer") return bilayerBBox(o);
  if (o.type === "neuron") return neuronBBox(o);
  if (o.type === "legend") return legendBBox(o);
  if (o.type === "pedigree") return pedigreeBBox(o);
  if (POINT_ARRAY_TYPES.has(o.type)) { // was: polyline|curve|funcgraph
    const pts = o.points || [];
    if (!pts.length) return null;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of pts) { if (p.x < a) a = p.x; if (p.y < b) b = p.y; if (p.x > c) c = p.x; if (p.y > d) d = p.y; }
    return { x: a, y: b, w: c - a, h: d - b };
  }
  return null;
}

/* ----- union bbox of several objects (for whole-group resize handles) ----- */
function combinedGroupBBox(members, scene) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const o of members) {
    const b = singleObjBBox(o, scene);
    if (!b) continue;
    if (b.x < minX) minX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.x + b.w > maxX) maxX = b.x + b.w;
    if (b.y + b.h > maxY) maxY = b.y + b.h;
  }
  if (!isFinite(minX)) return null;
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
}

function renderHandles(sel, scene, zoom, activeTool, linked=false) {
  const metrics = selectionVisualMetrics(zoom);
  const half = metrics.handleWorld / 2;

  const g = document.createElementNS(SVG_NS, "g");
  g.setAttribute("id", "handles");
  g.dataset.handleCount = String(SELECTION_HANDLE_COUNT);

  const makeHandle = (wx, wy, label) => {
    const hit = document.createElementNS(SVG_NS, "rect");
    const hitHalf = metrics.hitWorld / 2;
    hit.setAttribute("x", wx - hitHalf);
    hit.setAttribute("y", wy - hitHalf);
    hit.setAttribute("width", hitHalf * 2);
    hit.setAttribute("height", hitHalf * 2);
    hit.setAttribute("fill", "transparent");
    hit.dataset.handle = label;
    hit.dataset.id = sel.id;
    g.appendChild(hit);
    const r = document.createElementNS(SVG_NS, "rect");
    r.setAttribute("x", wx - half);
    r.setAttribute("y", wy - half);
    r.setAttribute("width",  half * 2);
    r.setAttribute("height", half * 2);
    r.setAttribute("fill", "#ffffff");
    r.setAttribute("stroke", SELECTION_COLOR);
    r.setAttribute("stroke-width", SELECTION_STROKE_PX);
    r.setAttribute("vector-effect", "non-scaling-stroke");
    r.dataset.handle = label;
    r.dataset.id = sel.id;
    g.appendChild(r);
  };

  const _closedPoly  = sel.type === "polyline" && sel.closed === true;
  const _closedCurve = sel.type === "curve"    && sel.closed === true;
  // 지연 자르기 자유곡선은 일반 곡선처럼 하나의 경로로 다룹니다.
  // 자유곡선의 모든 샘플점을 편집 핸들로 노출하면 선택 직후 작은 사각형이
  // 과도하게 늘어서므로, 전체 곡선을 조절하는 8개 핸들만 표시합니다.
  const _delayedOpenCurve = sel.type === "curve" && sel.delayedCut === true && !sel.closed;
  const _anglearc = sel.type === "anglearc";
  const _rightangle = sel.type === "rightangle";
  // Open polyline/curve normally shows per-vertex handles (edit each point), but under
  // the rotate tool it borrows branch-A corner rotate handles so it spins about its
  // bbox center like other shapes — cut pieces are open polylines and must rotate too.
  const _openPolyRot = (sel.type === "polyline" || sel.type === "curve") && !sel.closed && activeTool === "rotate";
  // was: rect|ellipse|triangle|image|svgAsset|axes|coordplane|optics|apparatus (+ derived-box cases)
  if (SIZE_TYPES.has(sel.type) || _anglearc || _rightangle || _closedPoly || _closedCurve || _delayedOpenCurve || _openPolyRot) {
    // Closed polyline/curve and anglearc reuse branch-A handles on a derived
    // (axis-aligned) bbox; none has x/y/w/h or a rotation field, so derive the
    // box and pin deg to 0 (anglearc's rotation lives in startAngle, not a box).
    let x, y, w, h, deg;
    if (_closedPoly || _closedCurve || _anglearc || _rightangle || _delayedOpenCurve || _openPolyRot) {
      const bb = singleObjBBox(sel, scene);
      // points가 빈 배열인 폴리라인/커브(옛 프로젝트 파일·객체화 산출물) 등은 bb가 null —
      // 다른 호출부(예: 283-298행)처럼 방어해 핸들을 그리지 않고 빠진다. 방어 없이
      // 구조분해하면 render()가 예외를 던지고, render는 state.subscribe(render)라
      // 이후 모든 상태 변경이 화면에 반영되지 않는 정지 상태에 빠진다.
      if (!bb) return g;
      ({ x, y, w, h } = bb);
      deg = 0;
    } else {
      ({ x, y, w, h } = sel);
      deg = sel.rotation || 0;
    }
    const cx = x + w / 2, cy = y + h / 2;
    if(linked){const pad=14/zoom;x-=pad;y-=pad;w+=2*pad;h+=2*pad;}
    const rx = x + w, by = y + h;

    // Compute rotated world positions for all 8 handle anchor points
    const hNW = rotPt(x,  y,  cx, cy, deg);
    const hN  = rotPt(cx, y,  cx, cy, deg);
    const hNE = rotPt(rx, y,  cx, cy, deg);
    const hE  = rotPt(rx, cy, cx, cy, deg);
    const hSE = rotPt(rx, by, cx, cy, deg);
    const hS  = rotPt(cx, by, cx, cy, deg);
    const hSW = rotPt(x,  by, cx, cy, deg);
    const hW  = rotPt(x,  cy, cx, cy, deg);

    if (activeTool === "rotate") {
      const rotOuter = 28 / zoom;
      // edge handles: normal white squares
      makeHandle(hN.x,  hN.y,  "n");
      makeHandle(hE.x,  hE.y,  "e");
      makeHandle(hS.x,  hS.y,  "s");
      makeHandle(hW.x,  hW.y,  "w");
      // corner handles: blue circles + 90째 arc indicators
      const makeArc = (px, py, startDeg, endDeg) => {
        const R = rotOuter;
        const s = startDeg * Math.PI / 180;
        const e = endDeg   * Math.PI / 180;
        const x1 = px + R * Math.cos(s), y1 = py + R * Math.sin(s);
        const x2 = px + R * Math.cos(e), y2 = py + R * Math.sin(e);
        const arc = document.createElementNS(SVG_NS, "path");
        arc.setAttribute("d", `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`);
        arc.setAttribute("fill", "none");
        arc.setAttribute("stroke", "#0969da");
        arc.setAttribute("stroke-width", 1.5 / zoom);
        arc.setAttribute("pointer-events", "none");
        g.appendChild(arc);
      };
      // base angles per corner (unrotated): arc faces outward from shape
      for (const [label, pt, base] of [
        ["nw", hNW, 180], ["ne", hNE, 270], ["se", hSE, 0], ["sw", hSW, 90]
      ]) {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", pt.x);
        c.setAttribute("cy", pt.y);
        c.setAttribute("r",  half);
        c.setAttribute("fill", "#0969da");
        c.setAttribute("stroke", "none");
        c.dataset.handle = label;
        c.dataset.id = sel.id;
        g.appendChild(c);
        makeArc(pt.x, pt.y, base + deg, base + deg + 90);
      }
    } else {
      // normal resize mode: all 8 handles as white squares
      makeHandle(hNW.x, hNW.y, "nw");
      makeHandle(hN.x,  hN.y,  "n");
      makeHandle(hNE.x, hNE.y, "ne");
      makeHandle(hE.x,  hE.y,  "e");
      makeHandle(hSE.x, hSE.y, "se");
      makeHandle(hS.x,  hS.y,  "s");
      makeHandle(hSW.x, hSW.y, "sw");
      makeHandle(hW.x,  hW.y,  "w");
      /* 닫힌 폴리라인·곡선은 크기조절 상자 '위에' 꼭짓점 핸들을 함께 얹는다.
       * 등치선의 폐곡선 링, 지질 단면의 닫힌 영역처럼 모양 자체가 정보인 그림은
       * 상자 스케일만으로는 못 고친다 — 점을 찝어 구부릴 수 있어야 한다.
       * 열린 것은 아래 else-if 가지에서 이미 꼭짓점만 그린다. 여기서는 상자를
       * 없애지 않고 더하기만 해서 기존 크기조절 동작을 그대로 남긴다.
       * 회전 도구일 때는 위쪽 분기라 여기 오지 않는다(핸들이 겹치지 않는다). */
      if (_closedPoly || _closedCurve) {
        (sel.points || []).forEach((p, i) => makeHandle(p.x, p.y, `p${i}`, true));
      }
    }
  } else if (sel.type === "labeler" && activeTool === "rotate") {
    // Labeler rotation: corner handles (blue circles + 90° arc hints) around the
    // derived bbox spin the whole object (leader + label) about its center. Under
    // the V tool the labeler instead shows its two endpoint handles (below).
    const bb = singleObjBBox(sel, scene);
    if (bb) {
      const { x, y, w, h } = bb;
      const rx = x + w, by = y + h;
      const rotOuter = 28 / zoom;
      const makeArc = (px, py, startDeg, endDeg) => {
        const R = rotOuter;
        const s = startDeg * Math.PI / 180, en = endDeg * Math.PI / 180;
        const x1 = px + R * Math.cos(s), y1 = py + R * Math.sin(s);
        const x2 = px + R * Math.cos(en), y2 = py + R * Math.sin(en);
        const arc = document.createElementNS(SVG_NS, "path");
        arc.setAttribute("d", `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`);
        arc.setAttribute("fill", "none");
        arc.setAttribute("stroke", "#0969da");
        arc.setAttribute("stroke-width", 1.5 / zoom);
        arc.setAttribute("pointer-events", "none");
        g.appendChild(arc);
      };
      for (const [label, hx, hy, base] of [
        ["nw", x, y, 180], ["ne", rx, y, 270], ["se", rx, by, 0], ["sw", x, by, 90]
      ]) {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", hx);
        c.setAttribute("cy", hy);
        c.setAttribute("r", half);
        c.setAttribute("fill", "#0969da");
        c.setAttribute("stroke", "none");
        c.dataset.handle = label;
        c.dataset.id = sel.id;
        g.appendChild(c);
        makeArc(hx, hy, base, base + 90);
      }
    }
  } else if (ENDPOINT_HANDLE_TYPES.has(sel.type)) {
    // was: line|circuit|labeler|pendulum — 이제 object-types.js의 endpointHandles가 정본.
    // Circuit + labeler + pendulum reuse the line's two endpoint handles: drag
    // p1/p2 to move an endpoint. For the pendulum, p0 = pivot, p1 = real bob.
    // 용수철·전기력선·자기력선·정상파도 같은 핸들을 쓴다 — 만든 뒤 끝점을 끌어
    // 길이·방향을 고칠 수 있어야 한다(2026-07-26 교사 지시).
    // 포물선은 p1/p2가 바닥의 출발점·도달점, 원호는 중심·시작점이다.
    const labelGeometry = sel.type === 'labeler' && sel.leaderRoutes?.length ? deriveLabelLeaderGeometry(sel) : null;
    if (sel.type === 'labeler') {
      if (!sel.leaderRoutes?.length && (sel.elbow || sel.p3 || sel.extraAnchors?.length
        || Math.hypot(sel.p1.x - sel.p2.x, sel.p1.y - sel.p2.y) > 0.05)) {
        makeHandle(sel.p1.x, sel.p1.y, "p0", true);
      }
      makeHandle(sel.p2.x, sel.p2.y, "p1", true);
    } else {
      makeHandle(sel.p1.x, sel.p1.y, "p0", true);
      makeHandle(sel.p2.x, sel.p2.y, "p1", true);
    }
    // 라벨러의 두 번째 지시선: 세 번째 핸들.
    if (sel.type === "labeler" && !labelGeometry && sel.p3) makeHandle(sel.p3.x, sel.p3.y, "p2", true);
    if (sel.type === "labeler" && !labelGeometry && sel.elbow) makeHandle(sel.elbow.x, sel.elbow.y, "elbow", true);
    if (sel.type === "labeler") {
      (labelGeometry?.routes || []).forEach((r,i) => {
        // Moving p1 repositions the label and its attachment together. A free
        // start handle would misleadingly edit an observation that is projected.
        if (r.attachment === 'frame') makeHandle(r.start.x,r.start.y,`route-${i}-start-0`,true);
        makeHandle(r.target.x,r.target.y,`route-${i}-target-0`,true);
        r.controls.forEach((p,j)=>makeHandle(p.x,p.y,`route-${i}-control-${j}`,true));
      });
      if (!labelGeometry) (sel.extraAnchors || []).forEach((point, index) => makeHandle(point.x, point.y, `anchor-${index}`, true));
    }
  } else if ((sel.type === "polyline" || sel.type === "curve") && !sel.closed) {
    sel.points.forEach((p, i) => makeHandle(p.x, p.y, `p${i}`, true));
  }
  // text: no handles

  scene.appendChild(g);
}
