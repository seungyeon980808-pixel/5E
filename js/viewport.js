/* ===== VIEWPORT (DESIGN 1-2: viewBox zoom/pan, NO CSS transform) ===== */
//
// All zoom/pan is expressed as changes to state.viewBox {x,y,w,h}. The SVG
// viewBox attribute is written from that. Object coordinates never move — only
// the window onto world space does. This keeps hit-testing and fixed-size
// handles (handleSize / zoom) trivial later.

/* ----- module geometry helpers (depend only on the SVG box + viewBox) ----- */

function currentZoom(svg, vb) {
  const matrix = svg.getScreenCTM();
  if (matrix && Number.isFinite(matrix.a) && matrix.a > 0) return matrix.a;
  const rect = svg.getBoundingClientRect();
  return Math.min(rect.width / vb.w, rect.height / vb.h);
}

// world (viewBox) coords -> screen (client) pixels
export function worldToScreen(svg, vb, wx, wy) {
  const pt = svg.createSVGPoint();
  pt.x = wx;
  pt.y = wy;
  const s = pt.matrixTransform(svg.getScreenCTM());
  return { x: s.x, y: s.y };
}

// screen (client) pixels -> world (viewBox) coords.
// Use the SVG's native screen CTM so the conversion honours preserveAspectRatio
// letterboxing (the rendered box is not square). A naive rect.width/height
// divide ignores the centered letterbox and drifts proportionally off-center.
export function screenToWorld(svg, vb, sx, sy) {
  const pt = svg.createSVGPoint();
  pt.x = sx;
  pt.y = sy;
  const w = pt.matrixTransform(svg.getScreenCTM().inverse());
  return { x: w.x, y: w.y };
}

/* ----- 12-02: 갱신 한 번 동안 캔버스 상자 재 두기 ----- */
// 캔버스(svg#canvas) 상자는 CSS로 정해져 장면 내용·viewBox 속성과 관계없다. 장면을 갈아 끼우기 전에 재 두면
// (레이아웃이 깨끗해 싸다) 바로 뒤 viewport 구독자가 갈아 끼운 장면 때문에 레이아웃을 강제하지 않는다.
// 같은 갱신의 viewport 구독자만 한 번 쓰고 버린다. 못 쓰고 남으면 이번 차례가 끝날 때 버린다.
let primedCanvasBox = null;
// 12-03: 캔버스의 레이아웃 자리. 패널을 접고 펼 때 도는 translate 애니메이션(preserveProjection)은
// getBoundingClientRect에 섞여 나오므로 빼고 잰다 — 섞이면 애니메이션 첫 틀에 「상자가 바뀌었다」로 보고
// 다시 맞추면서 애니메이션을 취소해, 도화지가 미끄러지지 않고 한 번에 튀었다.
function cssTranslate(el) {
  const t = getComputedStyle(el).translate;
  if (!t || t === "none") return [0, 0];
  const [tx = 0, ty = 0] = t.split(/\s+/).map((v) => parseFloat(v) || 0);
  return [tx, ty];
}
function layoutRect(svg) {
  const rect = svg.getBoundingClientRect();
  const [tx, ty] = cssTranslate(svg);
  if (!tx && !ty) return rect;
  const k = svg.clientWidth > 0 ? rect.width / svg.clientWidth : 1;
  return { left: rect.left - tx * k, top: rect.top - ty * k, width: rect.width, height: rect.height };
}

export function primeCanvasBox(svg) {
  const entry = { svg, rect: layoutRect(svg) };
  primedCanvasBox = entry;
  queueMicrotask(() => { if (primedCanvasBox === entry) primedCanvasBox = null; });
}
function takePrimedCanvasBox(svg) {
  const entry = primedCanvasBox;
  primedCanvasBox = null;
  return entry?.svg === svg ? entry.rect : null;
}

/* ----- public: current zoom factor (will feed handleSize / zoom later) ----- */
let _svgRef = null;
let _stateRef = null;
export function getZoom() {
  if (!_svgRef || !_stateRef) return 1;
  return currentZoom(_svgRef, _stateRef.get().viewBox);
}

export function getRenderScale() {
  if (!_svgRef) return getZoom();
  const m = _svgRef.getScreenCTM();
  return (m && m.a) ? m.a : getZoom();
}
// 12-03: 잠근 기준점의 화면 자리는 픽셀이 아니라 캔버스 안의 비율(fx, fy)로 둔다. 픽셀로 두면 패널 접기·창 크기 바꾸기 뒤
// 확대·축소할 때 기준점이 옛 캔버스 가운데로 되돌아갔다.
let canvasLock = { mode: "free", worldX: 0, worldY: 0, fx: 0.5, fy: 0.5 };

function liteMode() {
  return document.documentElement.dataset.mode === "lite";
}

function canvasLocked() {
  return liteMode() || canvasLock.mode !== "free";
}

function placeLockAnchor(state, scale = getRenderScale()) {
  if (!_svgRef || !canvasLocked() || !(scale > 0)) return;
  const rect = layoutRect(_svgRef);
  state.update((s) => {
    const vb = s.viewBox;
    vb.w = rect.width / scale;
    vb.h = rect.height / scale;
    vb.x = canvasLock.worldX - canvasLock.fx * vb.w;
    vb.y = canvasLock.worldY - canvasLock.fy * vb.h;
  }, "viewBox");
}

let lockRetry = 0;
export function setCanvasLockMode(mode, state, point = { x: 0, y: 0 }, tries = 0) {
  if (liteMode() || !_svgRef || !["free", "current", "coordinate"].includes(mode)) return;
  cancelAnimationFrame(lockRetry);
  if (mode === "free") {
    canvasLock = { ...canvasLock, mode };
    return;
  }
  const vb = state.get().viewBox;
  const rect = layoutRect(_svgRef);
  // 11-17(1.7.1 BL7): WebKit(Safari)은 창이 자리 잡는 중(시작 화면이 끝날 때 등)에 캔버스 높이를 0으로 잠깐 보고하고
  // getScreenCTM 배율도 1로 준다. 그 크기로 기준을 잡으면 viewBox 높이가 0(「-502 0 1004 0」)이 되어
  // 그림 자르기 확인 → 배치 칸, 두 번 눌러 편집 등이 모두 막힌다. 크기가 잡힐 때까지 다음 그림 틀에서 다시 잡는다(최대 약 1초).
  if (!(rect.width > 0 && rect.height > 0)) {
    if (tries < 60) lockRetry = requestAnimationFrame(() => setCanvasLockMode(mode, state, point, tries + 1));
    return;
  }
  if (mode === "current") {
    const worldX = vb.x + vb.w / 2;
    const worldY = vb.y + vb.h / 2;
    const screen = worldToScreen(_svgRef, vb, worldX, worldY);
    canvasLock = { mode, worldX, worldY, fx: (screen.x - rect.left) / rect.width, fy: (screen.y - rect.top) / rect.height };
    return;
  }
  canvasLock = {
    mode,
    worldX: Number(point.x) || 0,
    worldY: Number(point.y) || 0,
    fx: 0.5,
    fy: 0.5,
  };
  placeLockAnchor(state);
}

/* ===== ZOOM LIMITS (easy-to-tune) =====================================
 * MAX_ZOOM        — maximum zoom-IN factor (readout ×). 100 = 10000%.
 * MIN_ARTBOARD_VIEWPORT_RATIO — at maximum zoom-OUT the artboard must still
 *   cover at least this fraction of the viewport on BOTH axes. 0.5 = 50%.
 * ===================================================================== */
const MAX_ZOOM = 100;
const MIN_ARTBOARD_VIEWPORT_RATIO = 0.5;

// Allowed range for the viewBox WIDTH (vb.w), given the current SVG box + artboard.
// Smaller vb.w = more zoomed in; larger vb.w = more zoomed out.
//   - minW caps zoom-IN at MAX_ZOOM   (readout zoom = rect.width / vb.w ≤ MAX_ZOOM)
//   - maxW caps zoom-OUT so the artboard's displayed size stays ≥ 50% of the
//     viewport on both axes. Render scale (px per world unit, honouring meet
//     letterboxing) = min(rect.w/vb.w, rect.h/vb.h); during uniform zoom the
//     vb aspect ratio is fixed, so that scale is K/vb.w with K constant.
function zoomWidthBounds(svg, s) {
  const rect = svg.getBoundingClientRect();
  const vb = s.viewBox;
  const ab = s.artboard;
  const K = Math.min(rect.width, (rect.height * vb.w) / vb.h);
  // 12-11(D-03): 두 축 모두 50%를 요구하면 칸이 도화지보다 홀쭉할 때(하네스 켬 1024: 폭 364·높이 800) 높이 쪽 50%가
  // 도화지를 칸 폭보다 크게(153%) 묶어 「기본 보기」·「맞춤」도 잘렸다 → 도화지가 덜 들어가는 축(좁은 쪽) 기준 50%.
  const minScale = Math.min(
    (MIN_ARTBOARD_VIEWPORT_RATIO * rect.width) / ab.w,
    (MIN_ARTBOARD_VIEWPORT_RATIO * rect.height) / ab.h
  );
  const maxW = K / minScale;            // zoom-out limit
  let minW = rect.width / MAX_ZOOM;     // zoom-in limit
  if (minW > maxW) minW = maxW;         // degenerate (tiny viewport): respect zoom-out
  return { minW, maxW };
}

/* ----- setup: wire wheel-zoom + drag-pan onto the SVG element ----- */
// Pan bound: the VIEWPORT CENTER point (center of the viewBox) must stay inside
// the artboard rectangle [-abW/2, abW/2] × [-abH/2, abH/2] — i.e. no artboard
// corner may cross past the viewport center. Applies in every mode. This still
// allows the artboard to sit partly off-screen, but never almost entirely out of
// view (which would leave the viewport center on empty/dark space).
function clampViewBox(s) {
  const vb = s.viewBox;
  const abW = s.artboard.w, abH = s.artboard.h;
  const cx = vb.x + vb.w / 2;
  const cy = vb.y + vb.h / 2;
  const clampedCx = Math.min(abW / 2, Math.max(-abW / 2, cx));
  const clampedCy = Math.min(abH / 2, Math.max(-abH / 2, cy));
  vb.x = clampedCx - vb.w / 2;
  vb.y = clampedCy - vb.h / 2;
}

// Clamp the current zoom (vb.w/vb.h) into [minW, maxW], scaling uniformly.
function clampZoom(svg, s) {
  const vb = s.viewBox;
  const { minW, maxW } = zoomWidthBounds(svg, s);
  const clampedW = Math.min(maxW, Math.max(minW, vb.w));
  if (clampedW !== vb.w) {
    const k = clampedW / vb.w;
    vb.w *= k;
    vb.h *= k;
  }
}

export function initViewport(svg, state, onChange) {
  _svgRef = svg;
  _stateRef = state;
  centerView(state);

  const ZOOM_STEP = 1.0015; // per wheel delta unit; >1 so deltaY<0 zooms in

  let spaceHeld = false;
  let panning = false;
  let panStart = null; // { sx, sy, vb:{...} }
  let spaceDragged = false;  // Space를 누른 채 팬(드래그)을 시작했는가
  let spaceOnCanvas = false;  // Space 눌림이 캔버스/본문 대상이었는가(입력필드 제외)

  // notify caller (main) that viewBox changed → it writes SVG + re-renders
  const commit = () => onChange();

  const readProjection = (rect = layoutRect(svg)) => {
    const vb = state.get().viewBox;
    const scale = Math.min(rect.width / vb.w, rect.height / vb.h);
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height,
      scale, x: rect.left + rect.width / 2 - (vb.x + vb.w / 2) * scale,
      y: rect.top + rect.height / 2 - (vb.y + vb.h / 2) * scale };
  };
  let projection = readProjection();
  let retainModeProjection = false;
  let modeProjection = null;
  window.addEventListener('5e:mode-switch-start', event => {
    retainModeProjection = event.detail?.preserveWork === true;
    const current = readProjection();
    if (current.width > 0 && current.height > 0) projection = current;
    modeProjection = retainModeProjection ? { ...projection } : null;
  });
  const sameBox = (a, b) => a.left === b.left && a.top === b.top
    && a.width === b.width && a.height === b.height;
  state.subscribe((s, change) => {
    // 12-02: 이번 갱신에서 장면을 바꾸기 전에 재 둔 캔버스 상자(main.js primeCanvasBox)를 쓴다 — 한 번만.
    const primed = takePrimedCanvasBox(svg);
    if (change === "native-text-input" && s.draftText?.nativeEditor) return;
    const vb = state.get().viewBox;
    if (liteMode() && !retainModeProjection && (Math.abs(vb.x + vb.w / 2) > 1e-8 || Math.abs(vb.y + vb.h / 2) > 1e-8)) {
      centerView(state);
      return;
    }
    const next = readProjection(primed ?? undefined);
    if (sameBox(projection, next)) projection = next;
  });
  let layoutAnimation = null;
  const preserveProjection = () => {
    const next = readProjection();
    const previous = modeProjection || projection;
    if (sameBox(previous, next) && (!modeProjection ||
      (previous.x === next.x && previous.y === next.y && previous.scale === next.scale))) return;
    if (next.width <= 0 || next.height <= 0) return;
    if (!(previous.scale > 0)) {
      projection = next;
      return;
    }
    state.update((s) => {
      s.viewBox.w = next.width / previous.scale;
      s.viewBox.h = next.height / previous.scale;
      // "Keep work" retains the actual screen projection even when the mode
      // changes the tool panel width. Ordinary layout changes still center.
      // 12-03: 잠금(기준 좌표·현재 위치)은 잠근 점을 새 캔버스의 같은 비율 자리(기준 좌표면 가운데)에 둔다.
      const locked = !modeProjection && canvasLocked() && !liteMode();
      s.viewBox.x = modeProjection ? (next.left - previous.x) / previous.scale
        : locked ? canvasLock.worldX - canvasLock.fx * s.viewBox.w : -s.viewBox.w / 2;
      s.viewBox.y = modeProjection ? (next.top - previous.y) / previous.scale
        : locked ? canvasLock.worldY - canvasLock.fy * s.viewBox.h : -s.viewBox.h / 2;
    }, "viewBox");
    reapplyPendingFit();
    // 12-03: 미끄러지는 중에 배치가 한 번 더 바뀌면(WebKit은 접은 뒤 한 틀 늦게 상자를 다시 잰다) 지금 보이는 자리에서
    // 이어 미끄러지게 한다 — 취소만 하면 남은 거리를 한 번에 튀었다.
    const [carryX, carryY] = layoutAnimation?.playState === "running" ? cssTranslate(svg) : [0, 0];
    layoutAnimation?.cancel();
    projection = readProjection();
    commit();
    // One model update, followed by a compositor-only translation. The large
    // scene is never rebuilt on each frame of a panel/fullscreen transition.
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && svg.animate) {
      const cssScale = projection.width / (svg.clientWidth || projection.width);
      const dx = (previous.x - projection.x) / cssScale + carryX, dy = (previous.y - projection.y) / cssScale + carryY;
      if (Math.hypot(dx, dy) > .5) layoutAnimation = svg.animate([
        {translate: `${dx}px ${dy}px`}, {translate:'0px 0px'},
      ], {duration:300, easing:'cubic-bezier(.22,1,.36,1)'});
    }
  };
  for (const name of ['pointerdown', 'wheel']) svg.addEventListener(name, () => { pendingFit = null; layoutAnimation?.cancel(); projection = readProjection(); }, {capture:true, passive:true});
  const layoutObserver = new ResizeObserver(preserveProjection);
  layoutObserver.observe(svg);
  window.addEventListener("5e:panel-layout-did-change", preserveProjection);
  window.addEventListener("5e:view-mode-change", () => {
    if (liteMode() && !retainModeProjection) centerView(state);
    requestAnimationFrame(preserveProjection);
  });
  // WebKit은 전환 중 첫 프레임 이후에도 도구 칸 너비가 바뀐다.
  // 전환 완료를 알리기 전에 마지막 크기에 원래 배율과 위치를 적용한다.
  window.addEventListener('5e:mode-layout-ready', () => {
    if (modeProjection) preserveProjection();
    modeProjection = null;
  });

  /* --- wheel: plain = vertical pan, Shift = horizontal pan, Ctrl/⌘ = zoom ---
   * 휠 이벤트의 단위는 브라우저·기기마다 다르다. deltaMode가 0이면 픽셀,
   * 1이면 줄 수(Firefox: deltaY ±3), 2면 페이지 수다. 정규화하지 않으면
   * Firefox에서 팬·줌이 30배 가까이 둔해진다. Mac 트랙패드는 이벤트를 훨씬
   * 잦게, 작은 delta로 보내므로 한 이벤트당 변화량에 상한도 둔다. */
  const LINE_PX = 16;      // deltaMode=1일 때 한 줄의 픽셀 환산치
  const MAX_STEP = 120;    // 한 이벤트가 만들 수 있는 최대 픽셀 변화(트랙패드 폭주 방지)
  const clampStep = (v) => Math.max(-MAX_STEP, Math.min(MAX_STEP, v));
  const wheelPx = (e) => {
    const unit = e.deltaMode === 1 ? LINE_PX : (e.deltaMode === 2 ? svg.getBoundingClientRect().height : 1);
    return { x: clampStep(e.deltaX * unit), y: clampStep(e.deltaY * unit) };
  };
  svg.addEventListener(
    "wheel",
    (e) => {
      // Mac: 트랙패드 핀치 줌은 ctrlKey=true인 wheel로 오고, ⌘+휠도 줌으로 받는다.
      const zooming = e.ctrlKey || e.metaKey;
      const d = wheelPx(e);
      if (!zooming && !e.shiftKey) {
        // plain scroll → pan vertically (blocked when centerLocked)
        e.preventDefault();
        if (!canvasLocked()) {
          state.update((s) => {
            const _rect = svg.getBoundingClientRect();
            s.viewBox.y += (d.y / _rect.height) * s.viewBox.h;
            clampViewBox(s);
          }, "viewBox");
          commit();
        }
        return;
      }
      if (e.shiftKey && !zooming) {
        // Shift+scroll → pan horizontally (blocked when centerLocked)
        // Mac 트랙패드의 가로 스와이프는 deltaX로 오고, Shift+휠은 deltaY로 온다.
        // 둘 중 실제로 값이 있는 쪽을 쓴다.
        e.preventDefault();
        if (!canvasLocked()) {
          state.update((s) => {
            const _rect = svg.getBoundingClientRect();
            const amount = Math.abs(d.x) > Math.abs(d.y) ? d.x : d.y;
            s.viewBox.x += (amount / _rect.height) * s.viewBox.h;
            clampViewBox(s);
          }, "viewBox");
          commit();
        }
        return;
      }
      // Ctrl/⌘+scroll(또는 트랙패드 핀치) → zoom; centerLocked면 아트보드 원점 기준
      e.preventDefault();
      state.update((s) => {
        const vb = s.viewBox;
        const factor = Math.pow(ZOOM_STEP, d.y);
        const { minW, maxW } = zoomWidthBounds(svg, s);
        const clampedW = Math.min(maxW, Math.max(minW, vb.w * factor));
        const k = clampedW / vb.w;
        const newW = vb.w * k;
        const newH = vb.h * k;

        if (canvasLocked()) {
          const rect = layoutRect(svg);
          const newScale = getRenderScale() / k;
          vb.w = rect.width / newScale;
          vb.h = rect.height / newScale;
          vb.x = liteMode() ? -vb.w / 2 : canvasLock.worldX - canvasLock.fx * vb.w;
          vb.y = liteMode() ? -vb.h / 2 : canvasLock.worldY - canvasLock.fy * vb.h;
        } else {
          const before = screenToWorld(svg, vb, e.clientX, e.clientY);
          // rect 기준 fx/fy는 preserveAspectRatio="xMidYMid meet"의 레터박스를 무시해
          // before(CTM 기반, 정확)와 기준계가 어긋난다. 대신 old viewBox 안에서 before가
          // 차지하는 비율을 직접 구해(같은 CTM 보정을 이미 포함) newW/newH에 적용한다.
          const fx = (before.x - vb.x) / vb.w;
          const fy = (before.y - vb.y) / vb.h;
          vb.w = newW;
          vb.h = newH;
          vb.x = before.x - fx * newW;
          vb.y = before.y - fy * newH;
        }
        clampViewBox(s);
      }, "viewBox");
      commit();
    },
    { passive: false }
  );

  /* --- pan start: middle button, or left button while Space held --- */
  svg.addEventListener("mousedown", (e) => {
    const isMiddle = e.button === 1;
    const isSpaceLeft = e.button === 0 && spaceHeld;
    if (!isMiddle && !isSpaceLeft) return;

    e.preventDefault(); // always suppress middle-click autoscroll
    if (canvasLocked()) return;
    if (isSpaceLeft) spaceDragged = true; // 스페이스+드래그 팬 → 탭이 아님(중앙복귀 억제)
    panning = true;
    const vb = state.get().viewBox;
    panStart = { sx: e.clientX, sy: e.clientY, vb: { ...vb } };
    svg.classList.add("is-panning");
  });

  window.addEventListener("mousemove", (e) => {
    if (!panning) return;
    if (!panStart || e.buttons === 0) { panning = false; panStart = null; svg.classList.remove("is-panning"); return; }
    if (canvasLocked()) return;
    const rect = svg.getBoundingClientRect();
    const start = panStart.vb;
    // convert pixel delta into world delta using the *start* viewBox scale
    const dxWorld = ((e.clientX - panStart.sx) / rect.width) * start.w;
    const dyWorld = ((e.clientY - panStart.sy) / rect.height) * start.h;
    state.update((s) => {
      s.viewBox.x = start.x - dxWorld;
      s.viewBox.y = start.y - dyWorld;
      clampViewBox(s);
    }, "viewBox");
    commit();
  });

  window.addEventListener("mouseup", () => {
    if (!panning) return;
    panning = false;
    panStart = null;
    svg.classList.remove("is-panning");
  });

  /* --- Space: 누르는 동안 팬(홀드), 짧게 탭(드래그 없이)하면 중앙으로 복귀 --- */
  window.addEventListener("keydown", (e) => {
    if (e.code !== "Space") return;
    // Ctrl/⌘+Space = 중앙 고정 토글(main.js가 처리) → 팬/탭 로직에서 제외
    if (e.ctrlKey || e.metaKey) return;
    // 텍스트 입력 중이면 스페이스는 그대로(공백 입력)
    const t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (!spaceHeld) {
      spaceHeld = true;
      spaceDragged = false;
      spaceOnCanvas = (t === document.body || t === svg);
      svg.classList.add("space-held");
      // 캔버스/본문에 포커스일 때만 페이지 스크롤 억제
      if (spaceOnCanvas) e.preventDefault();
    }
  });
  window.addEventListener("keyup", (e) => {
    if (e.code !== "Space" || !spaceHeld) return;
    spaceHeld = false;
    svg.classList.remove("space-held");
    // 드래그 없이 캔버스에서 탭 → 1회 중앙 복귀 (고정 상태면 이미 중앙이라 생략)
    if (spaceOnCanvas && !spaceDragged && !canvasLocked()) {
      centerView(state); // state.update → applyViewBox+render 구독자 자동 호출
    }
  });

  window.addEventListener("blur", () => {
    spaceHeld = false;
    spaceDragged = false;
    spaceOnCanvas = false;
    panning = false;
    panStart = null;
    svg.classList.remove("space-held", "is-panning");
  });

  // suppress middle-click autoscroll / context menu on the canvas
  svg.addEventListener("auxclick", (e) => {
    if (e.button === 1) e.preventDefault();
  });

  window.addEventListener("resize", preserveProjection);
  window.addEventListener("resize", refitDefaultOnResize);
}

/* ----- centerView: restore the default visual alignment ----- */
// 주어진 범위(세계 좌표 {x,y,w,h})가 캔버스의 fill 비율에 들어오게 확대하고 가운데로(10-24 지적 19: 그림 편집을 열 때).
// top: 캔버스 위쪽을 덮는 막대 높이(px) — 그만큼 아래로 내려 가운데. 확대 한계(clampZoom)를 먼저 적용한 뒤 가운데를 정한다.
// 화면 배치가 바뀌는 중(칸이 숨거나 나타남)에 맞추면 바로 뒤 배치 보존(preserveProjection)이 원점 가운데로 되돌린다 —
// 맞춤 요청을 기억해 배치 보존 뒤에 다시 적용한다 — 사용자가 캔버스를 만지거나(누르기·휠) 10초가 지나면 잊는다.
// 11-04: 1.5초만 기억했더니 Safari에서 프로그램 전환(흐림 등장)이 늦게 끝나면 맞춤이 사라져 그림이 화면보다 크게 보였다.
let pendingFit = null;
export function fitViewToBounds(state, b, options = {}) {
  pendingFit = { state, b, options, until: Date.now() + 10000 };
  return applyFit(state, b, options);
}
function reapplyPendingFit() {
  if (!pendingFit) return;
  if (Date.now() > pendingFit.until) { pendingFit = null; return; }
  applyFit(pendingFit.state, pendingFit.b, pendingFit.options);
}
function applyFit(state, b, { fill = 0.8, top = 0 } = {}) {
  const svg = document.querySelector('#canvas');
  if (!svg || !b || !(b.w > 0 && b.h > 0)) return false;
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  state.update((s) => {
    const z = Math.min(rect.width * fill / b.w, (rect.height - top) * fill / b.h);
    s.viewBox.w = rect.width / z;
    s.viewBox.h = rect.height / z;
    clampZoom(svg, s);
    const zoom = rect.width / s.viewBox.w;
    s.viewBox.x = b.x + b.w / 2 - s.viewBox.w / 2;
    s.viewBox.y = b.y + b.h / 2 - (top / 2) / zoom - s.viewBox.h / 2;
    clampViewBox(s);
  }, "viewBox");
  return true;
}

export function centerView(state) {
  state.update((s) => {
    s.viewBox.x = -s.viewBox.w / 2;
    s.viewBox.y = -s.viewBox.h / 2;
  }, "viewBox");
}

/* ----- 화면 확대 단추(11-04): 캔버스 가운데를 기준으로 배율을 바꾼다 ----- */
// 100% = 도화지 전체가 캔버스의 90%에 들어오는 크기(「맞춤」). 도화지가 작아 실제 크기(1mm=3.78px)는 최소 배율보다 작다.
export function fitZoom(state) {
  const svg = _svgRef, ab = state.get().artboard;
  const rect = svg?.getBoundingClientRect();
  if (!rect?.width || !rect?.height || !ab?.w || !ab?.h) return 0;
  return Math.min(rect.width * 0.9 / ab.w, rect.height * 0.9 / ab.h);
}
export function zoomPercent(state) {
  const fit = fitZoom(state);
  return fit ? Math.round(getZoom() / fit * 100) : 100;
}
export function setZoomLevel(state, zoom) {
  const svg = _svgRef;
  if (!svg || !(zoom > 0)) return false;
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return false;
  pendingFit = null;
  state.update((s) => {
    const vb = s.viewBox, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2, factor = zoom / currentZoom(svg, vb);
    vb.w /= factor;
    vb.h /= factor;
    clampZoom(svg, s);
    vb.x = cx - vb.w / 2;
    vb.y = cy - vb.h / 2;
    clampViewBox(s);
  }, "viewBox");
  return true;
}
export function zoomByStep(state, direction) {
  return setZoomLevel(state, getZoom() * (direction > 0 ? 1.1 : 1 / 1.1));
}
// 처음 여는 크기(11-04 사용자 사진 기준): 도화지 전체 보기(100%)의 80% — 도화지 둘레에 여유가 남는 크기.
export const DEFAULT_ZOOM_PERCENT = 82;
export function setZoomPercent(state, percent) {
  const fit = fitZoom(state);
  return fit ? setZoomLevel(state, fit * percent / 100) : false;
}
// 고른 것에 맞춤: 세계 좌표 범위 b가 화면의 80%에 들어오게
export function fitBounds(state, b) { return b && b.w > 0 && b.h > 0 ? applyFit(state, b, { fill: 0.8 }) : false; }
// 12-11(D-03): 「기본 보기」로 맞춘 뒤 손으로 배율을 바꾸지 않았으면, 창 크기가 바뀔 때 다시 기본 보기로 맞춘다
// (배치 보존은 배율을 그대로 두어 1024로 연 뒤 1920으로 넓히면 도화지가 칸의 35%로 남았다).
let defaultZoomAt = 0;
export function fitDefault(state) {
  if (!fitArtboard(state)) return false;
  const fit = fitZoom(state);
  const ok = fit ? setZoomLevel(state, fit * DEFAULT_ZOOM_PERCENT / 100) : false;
  defaultZoomAt = ok ? getZoom() : 0;
  return ok;
}
let refitTimer = 0;
function refitDefaultOnResize() {
  clearTimeout(refitTimer);
  refitTimer = setTimeout(() => {
    const z = getZoom();
    // 「현재 위치 고정」은 사용자가 지금 보이는 자리를 고른 것이라 건드리지 않는다(기본값 「기준 좌표 고정」은 ⌘0과 같이 맞춤).
    if (!_stateRef || !(defaultZoomAt > 0) || !(z > 0) || canvasLock.mode === "current") return;
    if (Math.abs(z - defaultZoomAt) / defaultZoomAt > 0.002) { defaultZoomAt = 0; return; }
    fitDefault(_stateRef);
  }, 220);
}
export function fitArtboard(state) {
  const ab = state.get().artboard;
  return ab ? applyFit(state, { x: -ab.w / 2, y: -ab.h / 2, w: ab.w, h: ab.h }, { fill: 0.9 }) : false;
}
