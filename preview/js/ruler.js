/* ===== RULER (top & left rulers synced with viewport zoom/pan) ===== */
//
// Uses HTML Canvas 2D for tick rendering. World coordinates (mm) map to ruler
// pixels via the SVG's getScreenCTM() so letterboxing from preserveAspectRatio
// is automatically accounted for. Y labels are inverted (math Y: up = positive)
// to match the inspector display.

import { getRenderScale } from "./viewport.js?v=1.7.0-four-session-integration";
// Guide click-to-select over the artboard: objects always win, so the guide is
// only picked when NO object sits under the point (pick.js is the same oracle
// tools.js selection uses). tools.js also owns the Space-pan tracker.
import { pickSelectableObjectAtPoint } from "./pick.js?v=1.7.0-four-session-integration";
import { isSpaceHeld } from "./tools.js?v=1.7.0-four-session-integration";
import { captureDocumentSnapshot, commitDocumentHistory } from "./document-history.js?v=1.7.0-four-session-integration";
import { hasBlockingModal } from "./platform.js?v=1.7.0-four-session-integration";

let _svg    = null;
let _state  = null;
let _hCanvas = null; // horizontal ruler canvas (top)
let _vCanvas = null; // vertical ruler canvas (left)
let _mouseX  = null; // current mouse screen X, null when off-canvas
let _mouseY  = null;
let _dragGuideId = null;
let _downAt = null; // 11-12: 안내선을 실제로 끌었는지(누르기만 하면 눈금자 위라도 지우지 않음)
let _guideIdCounter = 0;
let _suppressRulerClick = false;
let _hoveredBadgeGuideId = null;
let _coordinateEditor = null;
const _badgeHits = { x: [], y: [] };

const GUIDE_COLOR = "#0969da";
const GUIDE_SELECTED_COLOR = "#0550ae";
const GUIDE_HIT_PX = 6;

// 11-11 사용자 「안내선 지우는 법이 안 보인다」: 이름표 옆 × · 눈금자로 끌어 놓기 · Delete 모두 같은 지우기(되돌리기 가능).
function _deleteGuide(guideId) {
  if (!_state || !guideId) return;
  _state.update((s) => {
    if (!(s.guides || []).some((guide) => guide.id === guideId)) return;
    const snapshot = captureDocumentSnapshot(s);
    s.guides = s.guides.filter((guide) => guide.id !== guideId);
    if (s.selectedGuideId === guideId) s.selectedGuideId = null;
    commitDocumentHistory(s, snapshot);
  });
}
function _drawGuideDelete(ctx, x, y, hovered) {
  ctx.fillStyle = hovered ? "#cf3f3f" : GUIDE_SELECTED_COLOR;
  ctx.fillRect(x, y, 14, 14);
  ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.3;
  ctx.beginPath(); ctx.moveTo(x + 4.5, y + 4.5); ctx.lineTo(x + 9.5, y + 9.5); ctx.moveTo(x + 9.5, y + 4.5); ctx.lineTo(x + 4.5, y + 9.5); ctx.stroke();
}

// Client(px) → world(mm) via the live SVG CTM (module-level so both the mousedown
// selector and the hover-cursor helper share ONE implementation).
function _worldFromClient(clientX, clientY) {
  if (!_svg) return null;
  const m = _svg.getScreenCTM();
  if (!m) return null;
  return new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
}

// Nearest guide whose infinite line passes within GUIDE_HIT_PX (screen px) of the
// point. Axis-aligned distance because a guide is a full-canvas h/v line.
function _nearestGuideAtClient(clientX, clientY) {
  if (!_state) return null;
  const p = _worldFromClient(clientX, clientY);
  if (!p) return null;
  const tol = GUIDE_HIT_PX / (getRenderScale() || 1);
  let nearest = null;
  let nearestDistance = tol;
  for (const guide of _state.get().guides || []) {
    const distance = guide.axis === "x"
      ? Math.abs(p.x - guide.position)
      : Math.abs(p.y - guide.position);
    if (distance <= nearestDistance) {
      nearest = guide;
      nearestDistance = distance;
    }
  }
  return nearest ? { guide: nearest, world: p } : null;
}

// Resize cursor to show over a guide the pointer can grab (select tool only, and
// only where NO object sits — objects win). Exported so tools.js can apply it in
// its own pointermove cursor decision (deterministic; no listener-order race).
// Returns "col-resize" (vertical guide) / "row-resize" (horizontal guide) / null.
export function guideCursorAt(clientX, clientY) {
  if (!_state) return null;
  const s = _state.get();
  if (s.activeTool !== "V") return null;
  const hit = _nearestGuideAtClient(clientX, clientY);
  if (!hit) return null;
  if (pickSelectableObjectAtPoint(s, hit.world)) return null; // object under point wins
  return hit.guide.axis === "x" ? "col-resize" : "row-resize";
}

// Observe the fixed-size wrapper, not the canvas backing stores. Canvas
// width/height updates must not reconnect the observer: observe() itself queues
// a notification and can sustain a frame-by-frame feedback loop.
let _ro = null;

// Throttle redraws to one per animation frame so multiple triggers in a single
// frame (mousemove bursts, store updates, resize) collapse into one _draw().
let _drawScheduled = false;
function _scheduleDraw() {
  if (_drawScheduled) return;
  _drawScheduled = true;
  requestAnimationFrame(() => { _drawScheduled = false; _draw(); });
}

export function initRuler(svg, state) {
  _svg    = svg;
  _state  = state;
  _hCanvas = document.getElementById("ruler-h");
  _vCanvas = document.getElementById("ruler-v");
  if (!_hCanvas || !_vCanvas) return;

  // Guard against double-registration: initRuler may run more than once, which
  // would stack duplicate mousemove listeners and fire _draw many times per move.
  if (initRuler._wired) { _draw(); return; }
  initRuler._wired = true;

  // Redraw whenever the store changes (viewport zoom/pan mutates viewBox via state.update)
  state.subscribe(_scheduleDraw);
  // 화면 색(테마·팔레트)이 바뀌면 바로 다시 그린다. 예전에는 다음 문서 변경·마우스 움직임까지 이전 색이 남았다.
  new MutationObserver(_scheduleDraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-palette', 'class', 'style'] });
  window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener?.('change', _scheduleDraw);

  const worldPoint = (clientX, clientY) => {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    return new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
  };

  const addGuide = (axis, e) => {
    const point = worldPoint(e.clientX, e.clientY);
    if (!point) return;
    const id = `guide_${Date.now().toString(36)}_${++_guideIdCounter}`;
    state.update((s) => {
      s.guides.push({ id, axis, position: axis === "x" ? point.x : point.y });
      s.selectedGuideId = id;
      s.selectedIds = [];
      s.targetedId = null;
    });
  };

  const findGuideNearScreenPoint = (axis, clientX, clientY) => {
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    let nearest = null;
    let nearestDistance = GUIDE_HIT_PX + 1;
    for (const guide of state.get().guides || []) {
      if (guide.axis !== axis) continue;
      const screen = new DOMPoint(
        axis === "x" ? guide.position : 0,
        axis === "y" ? guide.position : 0
      ).matrixTransform(matrix);
      const distance = Math.abs(axis === "x" ? screen.x - clientX : screen.y - clientY);
      if (distance <= GUIDE_HIT_PX && distance < nearestDistance) {
        nearest = guide;
        nearestDistance = distance;
      }
    }
    return nearest;
  };

  const selectAndStartDrag = (guideId) => {
    _dragGuideId = guideId;
    state.update((s) => {
      s.selectedGuideId = guideId;
      s.selectedIds = [];
      s.targetedId = null;
    });
  };

  const selectGuide = (guideId) => {
    state.update((s) => {
      s.selectedGuideId = guideId;
      s.selectedIds = [];
      s.targetedId = null;
    });
  };

  const findBadgeAtPoint = (canvas, axis, clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    return _badgeHits[axis].find((hit) =>
      x >= hit.x && x <= hit.x + hit.w && y >= hit.y && y <= hit.y + hit.h
    ) || null;
  };

  const closeCoordinateEditor = (commit) => {
    if (!_coordinateEditor) return;
    const { guideId, originalValue, input, element } = _coordinateEditor;
    const trimmed = input.value.trim();
    const value = trimmed === "" ? NaN : Number(trimmed);
    _coordinateEditor = null;
    _suppressRulerClick = false;
    element.remove();

    if (commit && Number.isFinite(value)) {
      state.update((s) => {
        const guide = s.guides.find((item) => item.id === guideId);
        if (guide) guide.position = guide.axis === "x" ? value : -value;
      });
    } else if (commit && !Number.isFinite(value)) {
      state.update((s) => {
        const guide = s.guides.find((item) => item.id === guideId);
        if (guide) guide.position = guide.axis === "x" ? originalValue : -originalValue;
      });
    }
    _scheduleDraw();
  };

  const editGuideCoordinate = (guide, canvas, badge) => {
    if (_coordinateEditor) closeCoordinateEditor(true);
    const container = document.getElementById("ruler-container");
    if (!container || !badge) return;

    const displayedValue = guide.axis === "x" ? guide.position : -guide.position;
    const canvasRect = canvas.getBoundingClientRect();
    const containerRect = container.getBoundingClientRect();
    const element = document.createElement("label");
    element.className = `guide-coordinate-editor${guide.axis === "y" ? " is-vertical" : ""}`;
    element.setAttribute("aria-label", `${guide.axis.toUpperCase()} coordinate in millimeters`);
    element.append("[");
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "decimal";
    input.value = displayedValue.toFixed(1);
    element.append(input, "] mm");

    const width = guide.axis === "x" ? badge.w : badge.h;
    const centerX = canvasRect.left - containerRect.left + badge.x + badge.w / 2;
    const centerY = canvasRect.top - containerRect.top + badge.y + badge.h / 2;
    element.style.width = `${width}px`;
    element.style.left = `${centerX - width / 2}px`;
    element.style.top = `${centerY - 7}px`;
    container.appendChild(element);
    _coordinateEditor = { guideId: guide.id, originalValue: displayedValue, input, element };

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        closeCoordinateEditor(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeCoordinateEditor(false);
      }
    });
    input.addEventListener("blur", () => closeCoordinateEditor(true));
    input.focus();
    input.select();
  };

  const wireRuler = (canvas, axis) => {
    canvas.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      const badge = findBadgeAtPoint(canvas, axis, e.clientX, e.clientY);
      if (badge?.kind === "delete") { e.preventDefault(); _suppressRulerClick = true; _deleteGuide(badge.guideId); return; }
      if (badge) {
        e.preventDefault();
        _suppressRulerClick = true;
        selectGuide(badge.guideId);
        const guide = state.get().guides.find((item) => item.id === badge.guideId);
        if (guide) editGuideCoordinate(guide, canvas, badge);
        return;
      }
      const guide = findGuideNearScreenPoint(axis, e.clientX, e.clientY);
      if (!guide) return;
      e.preventDefault();
      _suppressRulerClick = true;
      selectAndStartDrag(guide.id);
    });
    canvas.addEventListener("click", (e) => {
      if (_suppressRulerClick) {
        _suppressRulerClick = false;
        return;
      }
      addGuide(axis, e);
    });
    canvas.addEventListener("mousemove", (e) => {
      const badge = findBadgeAtPoint(canvas, axis, e.clientX, e.clientY);
      const hoveredId = badge ? badge.guideId + (badge.kind === "delete" ? ":x" : "") : null;
      canvas.style.cursor = badge ? "pointer" : "";
      if (_hoveredBadgeGuideId === hoveredId) return;
      _hoveredBadgeGuideId = hoveredId;
      _scheduleDraw();
    });
    canvas.addEventListener("mouseleave", () => {
      canvas.style.cursor = "";
      if (!_hoveredBadgeGuideId) return;
      _hoveredBadgeGuideId = null;
      _scheduleDraw();
    });
  };
  wireRuler(_hCanvas, "x");
  wireRuler(_vCanvas, "y");

  svg.addEventListener("mousedown", (e) => {
    const guideId = e.target && e.target.dataset && e.target.dataset.guideId;
    if (e.button !== 0) return;
    if (!guideId) {
      // No margin drag-zone under the cursor. Fall back to world-coordinate
      // proximity so the guide is selectable/draggable ANYWHERE along the line
      // (over the artboard included) — but only when the select tool is armed,
      // Space-pan isn't held, and NO object sits under the point (objects win,
      // preserving the original "guides never steal object clicks" intent).
      if (state.get().activeTool === "V" && !isSpaceHeld()) {
        const hit = _nearestGuideAtClient(e.clientX, e.clientY);
        if (hit && !pickSelectableObjectAtPoint(state.get(), hit.world)) {
          e.preventDefault();
          e.stopPropagation();
          svg.style.cursor = hit.guide.axis === "x" ? "col-resize" : "row-resize";
          selectAndStartDrag(hit.guide.id);
          return;
        }
      }
      if (state.get().selectedGuideId) {
        state.update((s) => { s.selectedGuideId = null; });
      }
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    selectAndStartDrag(guideId);
  }, true);

  window.addEventListener("mousemove", (e) => {
    if (!_dragGuideId) return;
    const point = worldPoint(e.clientX, e.clientY);
    if (!point) return;
    state.update((s) => {
      const guide = s.guides.find((item) => item.id === _dragGuideId);
      if (guide) {
        guide.position = guide.axis === "x" ? point.x : point.y;
        // Keep the grab affordance visible for the WHOLE drag (tools.js pointermove
        // early-returns while a button is down, so it won't fight this).
        svg.style.cursor = guide.axis === "x" ? "col-resize" : "row-resize";
      }
    });
  });
  window.addEventListener("mousedown", (e) => { _downAt = { x: e.clientX, y: e.clientY }; }, true);
  window.addEventListener("mouseup", (e) => {
    // 자 바깥(작업 캔버스 위 등)에서 마우스를 놓으면 ruler canvas의 'click'이 발생하지
    // 않아 _suppressRulerClick이 리셋될 기회가 없다 — 여기서도 반드시 풀어줘야 다음
    // 자 클릭(안내선 추가)이 무시되지 않는다.
    // 11-12: 같은 눈금자 위에서 놓으면 그 click이 곧 와서 표시를 푼다 — 여기서 먼저 풀면 × 지우기·이름표 고르기
    // 클릭이 「안내선 추가」로도 처리돼 그 자리에 새 안내선이 생겼다(mouseup이 click보다 먼저 온다).
    if (e.target !== _hCanvas && e.target !== _vCanvas) _suppressRulerClick = false;
    else setTimeout(() => { _suppressRulerClick = false; }, 0);
    if (!_dragGuideId) return;
    // 11-11: 안내선을 눈금자 위로 끌어다 놓으면 지운다(피그마·일러스트레이터와 같게).
    const dropped = _dragGuideId;
    const overRuler = (canvas) => { if (!canvas) return false; const r = canvas.getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    const moved = !_downAt || Math.hypot(e.clientX - _downAt.x, e.clientY - _downAt.y) > 4;
    if (moved && (overRuler(_hCanvas) || overRuler(_vCanvas))) _deleteGuide(dropped);
    _dragGuideId = null;
    svg.style.cursor = ""; // hand back to tools.js's hover-cursor logic
    _scheduleDraw();
  });

  window.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key !== "Delete" && e.key !== "Backspace") return;
    const t = e.target;
    const tag = t && t.tagName;
    if (t && (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || t.isContentEditable)) return;
    if (hasBlockingModal()) return;
    const selectedGuideId = state.get().selectedGuideId;
    if (!selectedGuideId || !(state.get().guides || []).some((guide) => guide.id === selectedGuideId)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    state.update((s) => {
      const snapshot = captureDocumentSnapshot(s);
      s.guides = s.guides.filter((guide) => guide.id !== selectedGuideId);
      s.selectedGuideId = null;
      commitDocumentHistory(s, snapshot);
    });
  }, true);

  // Crosshair: track mouse over the SVG canvas
  svg.addEventListener("mousemove", (e) => {
    _mouseX = e.clientX;
    _mouseY = e.clientY;
    _scheduleDraw();
  });
  svg.addEventListener("mouseleave", () => {
    _mouseX = null;
    _mouseY = null;
    _scheduleDraw();
  });

  // Redraw when the canvas elements change size (window resize, panel resize)
  _ro = new ResizeObserver(() => { _scheduleDraw(); });
  const rulerContainer = document.getElementById("ruler-container")
                      || _hCanvas.parentElement || _hCanvas;
  _ro.observe(rulerContainer);
  // 화면 색(테마·팔레트)을 바꾸면 눈금 색도 바로 다시 그린다.
  new MutationObserver(() => { _scheduleDraw(); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-palette"] });

  _draw();
}

export function setRulerVisible(visible) {
  const container = document.getElementById("ruler-container");
  if (!container) return;
  container.classList.toggle("rulers-hidden", !visible);
  requestAnimationFrame(_draw);
}

/* ----- read a CSS variable from the root element ----- */
function _cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/* ----- main draw: horizontal + vertical ruler ----- */
function _draw() {
  if (!_hCanvas || !_vCanvas || !_svg || !_state) return;

  const m = _svg.getScreenCTM();
  if (!m) return;

  const svgRect = _svg.getBoundingClientRect();
  if (svgRect.width === 0 || svgRect.height === 0) return;

  const dpr        = window.devicePixelRatio || 1;
  const bgColor    = _cssVar("--bg-panel")       || "#2c2c2c";
  const tickColor  = _cssVar("--text-secondary") || "#999";
  const cursorColor = _cssVar("--accent")        || "#0d99ff";

  // px/mm scale (CTM: m.a = horizontal scale, m.d = vertical; both equal for uniform zoom)
  const pxPerMm = Math.abs(m.a);
  // Finest tick step based on zoom: >3px/mm=1mm, 1.5–3=5mm, <1.5=10mm
  const fineStep = pxPerMm > 3 ? 1 : pxPerMm >= 1.5 ? 5 : 10;
  // 1.8.0 D01: 도화지가 160×80으로 커져 좁은 칸(1024)에서는 10mm마다 숫자가 서로 겹쳤다 — 숫자 사이가 30px 넘게 띄는 간격만 쓴다.
  const labelStep = [10, 20, 50, 100].find((step) => step * pxPerMm >= 30) || 100;
  // 화이트 테마에서는 다크용 흰 눈금·검은 띠가 반대로 보인다 — 테마에 맞춰 뒤집는다.
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  // 다크네이비(classic)는 시안대로 패널과 같은 바탕에 어두운 눈금·숫자만 둔다(띠 없음).
  const isNavy = !isLight && document.documentElement.getAttribute("data-palette") === "classic";
  const TICK_COLOR = isNavy ? "#30363d" : isLight ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.7)";
  const RULER_TEXT = isNavy ? "#6e7681" : TICK_COLOR;
  const RULER_BG = isNavy ? (_cssVar("--ds-panel") || bgColor) : bgColor;
  const RULER_TINT = isNavy ? "transparent" : isLight ? "rgba(0,0,0,0.03)" : "rgba(255,255,255,0.15)";
  const ARTBOARD_BAND = isNavy ? "transparent" : isLight ? "rgba(255,255,255,0.85)" : "rgba(0,0,0,0.35)";

  // Helpers: world mm → ruler-canvas local pixel
  // ruler-h left edge = svgRect.left, ruler-v top edge = svgRect.top
  const wxToHpx = (wx) => m.a * wx + m.e - svgRect.left;
  const wyToVpx = (wy) => m.d * wy + m.f - svgRect.top;

  // ── Horizontal ruler ──────────────────────────────────────────────────────
  const hw = _hCanvas.clientWidth;
  const hh = _hCanvas.clientHeight;
  if (hw > 0 && hh > 0) {
    _badgeHits.x = [];
    const _htw = Math.round(hw * dpr), _hth = Math.round(hh * dpr);
    if (_hCanvas._lastW !== _htw || _hCanvas._lastH !== _hth) {
      _hCanvas.width  = _htw;
      _hCanvas.height = _hth;
      _hCanvas._lastW = _htw;
      _hCanvas._lastH = _hth;
    }
    const hx = _hCanvas.getContext("2d");
    hx.setTransform(dpr, 0, 0, dpr, 0, 0);

    hx.fillStyle = RULER_BG;
    hx.fillRect(0, 0, hw, hh);

    // Artboard range highlight on H ruler
    hx.fillStyle = RULER_TINT;
    hx.fillRect(0, 0, hw, hh);
    const { w: _abW } = _state.get().artboard;
    const _abHL = wxToHpx(-_abW / 2);
    const _abHR = wxToHpx( _abW / 2);
    const _hClipL = Math.max(0, _abHL);
    const _hClipR = Math.min(hw, _abHR);
    if (_hClipR > _hClipL) {
      hx.fillStyle = ARTBOARD_BAND;
      hx.fillRect(_hClipL, 0, _hClipR - _hClipL, hh);
    }

    hx.font        = '9px "IBM Plex Mono", monospace';
    hx.textBaseline = "top";

    const startWX = (svgRect.left  - m.e) / m.a;
    const endWX   = (svgRect.right - m.e) / m.a;
    const first   = Math.ceil(startWX / fineStep) * fineStep;

    for (let wx = first; wx <= endWX + fineStep; wx += fineStep) {
      const px  = wxToHpx(wx);
      if (px < -1 || px > hw + 1) continue;
      const mm  = Math.round(wx);
      let tickLen, lineW;
      if (mm % 10 === 0)      { tickLen = 10; lineW = 1;   }
      else if (mm % 5 === 0)  { tickLen = 6;  lineW = 0.5; }
      else                    { tickLen = 3;  lineW = 0.5; }

      hx.strokeStyle = TICK_COLOR;
      hx.fillStyle   = RULER_TEXT;
      hx.lineWidth   = lineW;
      hx.beginPath();
      hx.moveTo(px, hh);
      hx.lineTo(px, hh - tickLen);
      hx.stroke();

      if (mm % labelStep === 0) {
        hx.fillText(String(mm), px + 2, 2);
      }
    }

    // Continue vertical guides through the ruler so they visually originate here.
    const rulerState = _state.get();
    for (const guide of rulerState.guides || []) {
      if (guide.axis !== "x") continue;
      const px = wxToHpx(guide.position);
      if (px < 0 || px > hw) continue;
      const selected = rulerState.selectedGuideId === guide.id;
      hx.strokeStyle = selected ? GUIDE_SELECTED_COLOR : GUIDE_COLOR;
      hx.globalAlpha = selected ? 1 : 0.65;
      hx.lineWidth = selected ? 2.5 : 1;
      hx.beginPath();
      hx.moveTo(px, 0);
      hx.lineTo(px, hh);
      hx.stroke();
      hx.globalAlpha = 1;

      if (selected) {
        const label = `X = ${guide.position.toFixed(1)} mm`;
        hx.font = '9px "IBM Plex Mono", monospace';
        const labelW = hx.measureText(label).width + 8;
        const labelX = Math.max(0, Math.min(hw - labelW, px - labelW / 2));
        hx.fillStyle = GUIDE_SELECTED_COLOR;
        hx.fillRect(labelX, 2, labelW, 14);
        if (_hoveredBadgeGuideId === guide.id) {
          hx.strokeStyle = "rgba(255,255,255,0.45)";
          hx.lineWidth = 1;
          hx.strokeRect(labelX + 0.5, 2.5, labelW - 1, 13);
        }
        _badgeHits.x.push({ guideId: guide.id, x: labelX, y: 2, w: labelW, h: 14 });
        { const dx = labelX + labelW + 16 <= hw ? labelX + labelW + 2 : labelX - 16;
          _drawGuideDelete(hx, dx, 2, _hoveredBadgeGuideId === guide.id + ":x");
          _badgeHits.x.push({ guideId: guide.id, kind: "delete", x: dx, y: 2, w: 14, h: 14 }); }
        hx.fillStyle = "#fff";
        hx.textBaseline = "middle";
        hx.fillText(label, labelX + 4, 9);
        hx.textBaseline = "top";
      }
    }

    // Cursor crosshair line on H ruler
    if (_mouseX !== null) {
      const cpx = _mouseX - svgRect.left;
      if (cpx >= 0 && cpx <= hw) {
        hx.strokeStyle = cursorColor;
        hx.lineWidth   = 1;
        hx.beginPath();
        hx.moveTo(cpx, 0);
        hx.lineTo(cpx, hh);
        hx.stroke();
      }
    }
  }

  // ── Vertical ruler ────────────────────────────────────────────────────────
  const vw = _vCanvas.clientWidth;
  const vh = _vCanvas.clientHeight;
  if (vw > 0 && vh > 0) {
    _badgeHits.y = [];
    const _vtw = Math.round(vw * dpr), _vth = Math.round(vh * dpr);
    if (_vCanvas._lastW !== _vtw || _vCanvas._lastH !== _vth) {
      _vCanvas.width  = _vtw;
      _vCanvas.height = _vth;
      _vCanvas._lastW = _vtw;
      _vCanvas._lastH = _vth;
    }
    const vx = _vCanvas.getContext("2d");
    vx.setTransform(dpr, 0, 0, dpr, 0, 0);

    vx.fillStyle = RULER_BG;
    vx.fillRect(0, 0, vw, vh);

    // Artboard range highlight on V ruler
    vx.fillStyle = RULER_TINT;
    vx.fillRect(0, 0, vw, vh);
    const { h: _abH } = _state.get().artboard;
    const _abVT = wyToVpx(-_abH / 2);
    const _abVB = wyToVpx( _abH / 2);
    const _vClipT = Math.max(0, _abVT);
    const _vClipB = Math.min(vh, _abVB);
    if (_vClipB > _vClipT) {
      vx.fillStyle = ARTBOARD_BAND;
      vx.fillRect(0, _vClipT, vw, _vClipB - _vClipT);
    }

    vx.font        = '9px "IBM Plex Mono", monospace';

    const startWY = (svgRect.top    - m.f) / m.d;
    const endWY   = (svgRect.bottom - m.f) / m.d;
    const firstY  = Math.ceil(startWY / fineStep) * fineStep;

    for (let wy = firstY; wy <= endWY + fineStep; wy += fineStep) {
      const py  = wyToVpx(wy);
      if (py < -1 || py > vh + 1) continue;
      const mm  = Math.round(wy);
      let tickLen, lineW;
      if (mm % 10 === 0)      { tickLen = 10; lineW = 1;   }
      else if (mm % 5 === 0)  { tickLen = 6;  lineW = 0.5; }
      else                    { tickLen = 3;  lineW = 0.5; }

      vx.strokeStyle = TICK_COLOR;
      vx.fillStyle   = RULER_TEXT;
      vx.lineWidth   = lineW;
      vx.beginPath();
      vx.moveTo(vw, py);
      vx.lineTo(vw - tickLen, py);
      vx.stroke();

      if (mm % labelStep === 0) {
        // Display math Y = -worldY (invert because SVG Y increases downward)
        const label = String(Math.round(-wy));
        vx.save();
        vx.translate(vw - 2, py);
        vx.rotate(-Math.PI / 2);
        vx.textBaseline = "bottom";
        vx.fillText(label, -2, 0);
        vx.restore();
      }
    }

    // Continue horizontal guides through the ruler and show selected Y in math coordinates.
    const rulerState = _state.get();
    for (const guide of rulerState.guides || []) {
      if (guide.axis !== "y") continue;
      const py = wyToVpx(guide.position);
      if (py < 0 || py > vh) continue;
      const selected = rulerState.selectedGuideId === guide.id;
      vx.strokeStyle = selected ? GUIDE_SELECTED_COLOR : GUIDE_COLOR;
      vx.globalAlpha = selected ? 1 : 0.65;
      vx.lineWidth = selected ? 2.5 : 1;
      vx.beginPath();
      vx.moveTo(0, py);
      vx.lineTo(vw, py);
      vx.stroke();
      vx.globalAlpha = 1;

      if (selected) {
        const label = `Y = ${(-guide.position).toFixed(1)} mm`;
        vx.font = '9px "IBM Plex Mono", monospace';
        const labelW = vx.measureText(label).width + 8;
        const labelY = Math.max(labelW / 2, Math.min(vh - labelW / 2, py));
        vx.save();
        vx.translate(vw / 2, labelY);
        vx.rotate(-Math.PI / 2);
        vx.fillStyle = GUIDE_SELECTED_COLOR;
        vx.fillRect(-labelW / 2, -7, labelW, 14);
        if (_hoveredBadgeGuideId === guide.id) {
          vx.strokeStyle = "rgba(255,255,255,0.45)";
          vx.lineWidth = 1;
          vx.strokeRect(-labelW / 2 + 0.5, -6.5, labelW - 1, 13);
        }
        _badgeHits.y.push({
          guideId: guide.id,
          x: vw / 2 - 7,
          y: labelY - labelW / 2,
          w: 14,
          h: labelW,
        });
        vx.fillStyle = "#fff";
        vx.textAlign = "center";
        vx.textBaseline = "middle";
        vx.fillText(label, 0, 0);
        vx.restore();
        { const dy = labelY + labelW / 2 + 16 <= vh ? labelY + labelW / 2 + 2 : labelY - labelW / 2 - 16;
          _drawGuideDelete(vx, vw / 2 - 7, dy, _hoveredBadgeGuideId === guide.id + ":x");
          _badgeHits.y.push({ guideId: guide.id, kind: "delete", x: vw / 2 - 7, y: dy, w: 14, h: 14 }); }
      }
    }

    // Cursor crosshair line on V ruler
    if (_mouseY !== null) {
      const cpy = _mouseY - svgRect.top;
      if (cpy >= 0 && cpy <= vh) {
        vx.strokeStyle = cursorColor;
        vx.lineWidth   = 1;
        vx.beginPath();
        vx.moveTo(0, cpy);
        vx.lineTo(vw, cpy);
        vx.stroke();
      }
    }
  }
}
