// 1.7.3(사용자 12-01 「자르기 다시」): AI 결과 그림 직접 편집의 자르기 두 가지. 모양은 넷 — Tab으로 상자 → 직선 → 꺾은선 → 자유곡선(도구마다 기억).
//   꺾은선(12-02): 누를 때마다 꼭짓점, 두 번 누르기·↩로 끝, ⌫ 마지막 점 빼기, Esc 취소, 첫 점을 다시 누르면 닫힌 모양(안쪽 떼어 내기).
//   자르기(E)
//     · 상자: 공통 영역 부품(js/crop-region.js). 끌면 영역만 생기고 손잡이로 고친 뒤 영역 아래 막대에서 끝낸다.
//         그림 밖(그림 칸 안)에서 시작하고 밖까지 끌 수 있다 — 막대 단추는 그림과 겹친 부분에만 쓴다(12-07).
//         [잘라내기 ↩] = 영역 부분이 같은 자리의 따로 옮기는 조각이 되고 원래 그림에는 그 자리가 빈다. 그 뒤 선택 도구로 돌아가 새 조각을 고른다.
//         [지우기 ⌫]   = 영역 부분만 지운다.   [복사 ⌘C] = 영역 부분(보이는 그대로 — 그림·조각·라벨)을 5E 클립보드에.
//     · 직선·자유곡선: 영역·막대 없이 그어서 놓는 순간 그 선을 따라 그림이 조각으로 나뉜다(그림을 가로질러야 한다 — 끝이 가장자리 가까우면 가장자리까지 늘인다).
//         자유곡선을 그림 안에서 한 바퀴 닫으면 안쪽이 조각이 된다.
//   지연 자르기(⌘E) — 같은 세 모양. 그린 것은 빨간 점선 「자르기 선」으로 남아 고르고 옮기고 돌리고 손잡이로 크기를 바꿀 수 있다(도구가 켜진 동안).
//     오른쪽 칸 「자르기 확정」(⌘↩)이 모두 한 번에 자르고 선을 지운다. 가로지르는 그림이 없는 선은 남기고 짧게 알린다. 「모두 취소」는 선만 지운다.
//   라벨은 완전히 다른 층이다 — 자르기는 라벨을 옮기거나 자르지 않는다. 자르기마다 수정본(초안) 기록 한 단계라 ⌘Z 한 번으로 돌아온다.
import { getImageStageGeometry } from './ai-image-comments.js?v=1.7.0-four-session-integration';
import { cropImageRegion, cropPixelRect, cutOutRegion, eraseRegion, flattenPieces, splitAlongPath } from './ai-image-pieces-core.js?v=1.7.0-four-session-integration';
import { bboxOf, extendToEdges, isClosedPath, markHandles, markWorldPoints, moveMark, nextCutShape, prevCutShape, distanceToMark, rectPoints, resizeMark, rotateMark, rotatePoint, markCenter, CUT_SHAPE_IDS } from './ai-image-cut-geometry.js?v=1.7.0-four-session-integration';
import { createPiecesLayer } from './ai-image-cut-pieces-layer.js?v=1.7.0-four-session-integration';
import { createCropRegion, cropMagnifierOn } from './crop-region.js?v=1.7.0-four-session-integration';
import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';// 단축키 기준(맥/윈도우 설정)은 platform.js 하나를 따른다(밤샘 F011)
import { readCutShape, writeCutShape } from './cut-shape-memory.js?v=1.7.0-four-session-integration';
import { CUT_CONFIRM_ICON, CUT_SHAPES } from './cut-confirm-icon.js?v=1.7.0-four-session-integration';
import { createPointerMagnifier, rasterMagnifierSample } from './tools/pointer-magnifier.js?v=1.7.0-four-session-integration';
import { registerEscapeLayer, escapeLadder } from './escape-layers.js?v=1.7.0-four-session-integration';

const SVG_NS = 'http://www.w3.org/2000/svg';
const MOD = IS_MAC ? '⌘' : 'Ctrl+';
const MAG_KEY = '5e.crop.magnifier';// 공통 영역 부품의 확대경 단추와 같은 기억
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
const HINT = {
  'now:box': `끌어서 영역 · 손잡이로 고치기 · ↩ 잘라내기(따로 옮기는 조각) · ⌫ 지우기 · ${MOD}C 복사 · Esc 취소`,
  'now:line': '시작점에서 끝점까지 끌거나 시작점·끝점을 두 번 누르면 그 선을 따라 조각으로 나뉩니다 · Esc 취소',
  'now:polyline': '누를 때마다 꼭짓점 · 두 번 누르기·↩로 끝(그 선을 따라 나뉩니다) · 첫 점을 다시 누르면 안쪽이 조각 · ⌫ 마지막 점 빼기 · Esc 취소',
  'now:free': '끝에서 끝까지 그으면 그 선을 따라 나뉘고, 그림 안에서 한 바퀴 닫으면 안쪽이 조각이 됩니다',
  defer: '그린 자르기 선은 확정할 때까지 남습니다 · 눌러서 고르고 끌어 옮기기 · 손잡이로 크기 · 위 동그라미로 돌리기 · ⌫ 선 지우기',
};

export function createCropPieces({ panel, getTarget, getPlan = () => null, eraser, status, labelsShown = () => true,
  compose = async data => data, copy = async () => { throw new Error('복사할 수 없습니다.'); }, onExit = () => {}, signal }) {
  const doc = panel.ownerDocument, win = doc.defaultView;
  let active = false, mode = 'now', working = false, view = null, gesture = null, selectedMark = null, note = '';
  // 12-03(밤샘 F039): 고른 모양은 캔버스·AI·자르기·지연 자르기가 하나를 같이 기억한다(cut-shape-memory.js).
  const shapes = { now: readCutShape(), defer: readCutShape() };
  const marks = new Map();// 결과(item.id)마다 지연 자르기 선
  const shape = () => shapes[mode];
  const boxMode = () => active && mode === 'now' && shape() === 'box';

  const options = doc.createElement('section');
  options.className = 'ai-crop-options'; options.dataset.aiCropOptions = ''; options.hidden = true; options.setAttribute('aria-label', '자르기 설정');
  options.innerHTML = `<div class="ai-erase-modes ai-cut-kinds" role="group" aria-label="자르기 종류">`
    + `<button type="button" data-ai-cut-mode="now" aria-pressed="false">자르기 <kbd class="ui-kbd-hint">E</kbd></button>`
    + `<button type="button" data-ai-cut-mode="defer" aria-pressed="false">지연 자르기 <kbd class="ui-kbd-hint">${MOD}E</kbd></button></div>`
    + `<div class="ai-erase-modes ai-cut-shapes" role="group" aria-label="모양 (Tab)">${CUT_SHAPES.map(([id, name]) => `<button type="button" data-ai-cut-shape="${id}" aria-pressed="false" title="${name} (Tab)">${name}</button>`).join('')}</div>`
    + `<div class="ai-cut-defer" data-ai-cut-defer hidden><button type="button" class="ai-cut-confirm" data-ai-cut-confirm title="모든 자르기 선으로 자르기 (${MOD}↩)">${CUT_CONFIRM_ICON}<span>자르기 확정</span><b class="ai-cut-count" data-ai-cut-count>0</b><kbd class="ui-kbd-hint">${MOD}↩</kbd></button>`
    + `<button type="button" class="ai-cut-cancel-all" data-ai-cut-cancel-all>모두 취소</button></div>`
    + `<p class="ai-cut-note" data-ai-cut-note role="status" hidden></p>`
    + `<label class="ai-cut-mag"><input type="checkbox" data-ai-cut-mag> 확대경</label>`
    + `<small data-ai-cut-hint></small>`;
  panel.querySelector('.ai-manual-tools')?.append(options);
  const $ = sel => options.querySelector(sel);

  const leave = () => { close(); onExit(); };
  // Esc는 창 단계의 Esc 층(js/escape-layers.js)이 먼저 받는다 — 층으로 올려 두지 않으면 AI 창 전체가 닫힌다(지우개와 같은 방법).
  // 한 번 = 그리던 것·영역·고른 선만 버림, 아무것도 없을 때 한 번 더 = 도구 나가기.
  const unregisterEscape = registerEscapeLayer(options, () => escape());
  // 12-03 Esc 사다리(밤샘 F007): ① 그리던 것·영역 취소 → ② 고른 선 해제 → ③ 도구 나가기.
  const escape = escapeLadder([
    { when: () => !!gesture, run: () => { gesture = null; paint(); } },
    { when: () => !!view?.crop.region, run: () => view.crop.clear() },
    { when: () => !!selectedMark, run: () => { selectedMark = null; paint(); } },
    { when: () => true, run: leave },
  ]);

  const eligible = item => item?.kind === 'generated' && !item.graphResult && !item.sceneResult && typeof item.data === 'string' && item.data.startsWith('data:image/png;base64,');
  const stageOf = item => item?.card?.querySelector('.ai-preview-stage');
  const imageOf = item => stageOf(item)?.querySelector(':scope > img');
  const setRegionFlag = on => { if ((panel.dataset.aiCropRegion === 'true') !== on) { if (on) panel.dataset.aiCropRegion = 'true'; else delete panel.dataset.aiCropRegion; } };
  const pieces = createPiecesLayer({ panel, getTarget, eraser, eligible,
    movable: () => panel.dataset.aiResultMode === 'manual' && !active && panel.dataset.aiLocalEraseActive !== 'true', signal });
  const marksOf = item => (item ? marks.get(item.id) : null) || [];
  const setMarks = (item, list) => { if (list.length) marks.set(item.id, list); else marks.delete(item.id); };
  // 지연 자르기 선 조작(그리기·옮기기·돌리기·크기·지우기·모두 취소)의 실행 취소 기록. 선은 수정본(초안)이 아니라 따로 두되,
  // 마지막 선 조작 뒤에 그림 편집(초안)이 바뀌었으면 그쪽이 더 나중이므로 이 기록은 버리고 ⌘Z를 그림 기록에 넘긴다.
  const markHistory = new Map();// item.id → { draft, past: [선 목록], future: [선 목록] }
  const draftOf = item => eraser?.getDraft?.(item) || null;
  function markHistoryOf(item) {
    const h = item ? markHistory.get(item.id) : null;
    if (h && h.draft !== draftOf(item)) { markHistory.delete(item.id); return null; }
    return h;
  }
  function recordMarks(item, before = marksOf(item)) {
    if (!item) return;
    let h = markHistoryOf(item);
    if (!h) { h = { draft: draftOf(item), past: [], future: [] }; markHistory.set(item.id, h); }
    h.past.push(structuredClone(before)); if (h.past.length > 30) h.past.shift(); h.future = [];
  }
  function stepMarks(direction) {
    const item = getTarget(), h = markHistoryOf(item), from = direction === 'undo' ? h?.past : h?.future;
    if (!from?.length || working) return false;
    (direction === 'undo' ? h.future : h.past).push(structuredClone(marksOf(item)));
    setMarks(item, from.pop()); selectedMark = null; gesture = null; note = ''; paint(); syncOptions();
    return true;
  }

  // 그림 화소 ↔ 화면: unit = 화면 1px이 그림 몇 화소인가.
  const unit = () => { const r = view?.host.getBoundingClientRect(); return r?.width ? view.img.naturalWidth / r.width : 1; };
  const toImage = event => { const r = view.host.getBoundingClientRect(); return { x: (event.clientX - r.left) / (r.width || 1) * view.img.naturalWidth, y: (event.clientY - r.top) / (r.height || 1) * view.img.naturalHeight }; };

  function unmount() {
    if (!view) return;
    view.magnifier.destroy(); view.abort.abort(); view.host.remove(); view = null; gesture = null; setRegionFlag(false);
  }
  function place() {
    if (!view) return;
    const { frame, img, host, crop } = view;
    const g = getImageStageGeometry(frame, img);
    if (g) Object.assign(host.style, { left: `${g.left}px`, top: `${g.top}px`, width: `${g.width}px`, height: `${g.height}px` });
    view.svg.setAttribute('viewBox', `0 0 ${img.naturalWidth} ${img.naturalHeight}`);
    const key = `${img.naturalWidth}x${img.naturalHeight}`;
    if (view.sizeKey !== key) { view.sizeKey = key; if (crop.region) crop.clear(); }
    crop.setEnabled(boxMode());
    host.dataset.cutKind = `${mode}:${shape()}`;
    crop.paint(); paint();
  }
  function mount(item) {
    const stage = stageOf(item), img = imageOf(item);
    if (!stage || !img?.naturalWidth) { unmount(); return; }
    if (view?.stage !== stage || view.img !== img) {
      unmount();
      const abort = new AbortController();
      const host = doc.createElement('div'); host.className = 'ai-crop-host'; host.dataset.aiCropHost = ''; host.dataset.aiCommentDragPreview = '';
      const svg = doc.createElementNS(SVG_NS, 'svg'); svg.classList.add('ai-cut-svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('preserveAspectRatio', 'none');
      // 12-07: 덮개는 그림 칸(stage)이 아니라 그 바깥 결과 카드에 둔다 — stage는 그림 크기에 맞고 넘치는 것을 숨겨서,
      // 그 안에 두면 그림 밖으로 나간 상자가 잘려 보이지 않는다. 자리는 여전히 그림 위(place).
      const frame = stage.closest('.ai-preview-card') || stage;
      if (frame !== stage && win.getComputedStyle(frame).position === 'static') frame.style.position = 'relative';
      host.append(svg); frame.append(host);
      // 확대경: 고른 것을 기억(공통 부품의 막대 단추·오른쪽 칸 「확대경」이 같은 값). 그리는 영역·선도 확대경 안에 같이 보인다.
      const magnifier = createPointerMagnifier({ surface: host, id: 'ai-crop-magnifier',
        available: () => active && cropMagnifierOn() && img.isConnected && !panel.hidden,
        sample: pointer => {
          const source = rasterMagnifierSample(img, pointer);
          if (!source) return source;
          const nodes = boxMode() ? [host.querySelector('.crop-region-outline')] : [...svg.querySelectorAll('.ai-cut-path')];
          source.overlays = nodes.filter(n => n?.getAttribute('d')).map(n => {
            const c = n.cloneNode(false); c.removeAttribute('class');
            Object.assign(c.style, { fill: 'none', stroke: boxMode() ? '#4f8ef7' : '#e5484d', strokeWidth: '1.5px' }); return c;
          });
          return source;
        } });
      const crop = createCropRegion({ host, size: () => ({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 }),
        formatSize: (w, h) => `${Math.round(w)} × ${Math.round(h)} px`, shapes: ['rect'], shapesInBar: false,
        // 12-07: 상자는 결과 카드(그림 둘레 빈 곳 포함) 어디서나 시작하고 그림 밖까지 끌 수 있다. 크기 글·잘라내기·지우기·복사는 그림과 겹친 부분만.
        allowOutside: true, surface: frame,
        actions: [{ id: 'cutout', label: '잘라내기', key: '↩', icon: 'cut', primary: true }, { id: 'erase', label: '지우기', key: '⌫', icon: 'erase' }, { id: 'copy', label: '복사', key: '⌘C', icon: 'copy' }],
        onAction: (id, region) => id === 'copy' ? copyRegion(region) : id === 'erase' ? applyRegion('erase', region) : applyRegion('cutout', region),
        onExit: leave,
        onChange: region => { setRegionFlag(!!region); magnifier.refresh(); },
        magnifier: on => { syncMag(); if (on) magnifier.refresh(); else magnifier.hide(); },
        signal: abort.signal });
      img.addEventListener('load', () => win.requestAnimationFrame(place), { signal: abort.signal });
      // 1.7.3 F120: 창 크기·패널 접기·보기 바꾸기로 그림이 커지거나 작아지면 덮개도 따라간다.
      if (win.ResizeObserver) { const fit = new win.ResizeObserver(() => { if (view?.host === host) place(); }); fit.observe(stage); fit.observe(img); if (frame !== stage) fit.observe(frame); abort.signal.addEventListener('abort', () => fit.disconnect(), { once: true }); }
      host.addEventListener('pointerdown', onDown, { signal: abort.signal });
      host.addEventListener('pointermove', onMove, { signal: abort.signal });
      host.addEventListener('pointerup', event => onUp(event, true), { signal: abort.signal });
      host.addEventListener('pointercancel', event => onUp(event, false), { signal: abort.signal });
      view = { stage, frame, img, host, svg, crop, magnifier, abort, sizeKey: `${img.naturalWidth}x${img.naturalHeight}` };
    }
    place();
  }
  function render() {
    if (active && (panel.hidden || panel.dataset.aiResultMode !== 'manual' || !eligible(getTarget()))) { close(); return; }
    if (active) mount(getTarget()); else unmount();
    if (options.hidden !== !active) options.hidden = !active;
    syncOptions(); pieces.render();
  }
  function syncOptions() {
    const set = (el, attr, v) => { if (el && el.getAttribute(attr) !== v) el.setAttribute(attr, v); };
    options.querySelectorAll('[data-ai-cut-mode]').forEach(b => set(b, 'aria-pressed', String(b.dataset.aiCutMode === mode)));
    options.querySelectorAll('[data-ai-cut-shape]').forEach(b => set(b, 'aria-pressed', String(b.dataset.aiCutShape === shape())));
    const deferBox = $('[data-ai-cut-defer]'), count = marksOf(getTarget()).length;
    if (deferBox.hidden !== (mode !== 'defer')) deferBox.hidden = mode !== 'defer';
    // 12-03 성능: 값이 같으면 손대지 않는다 — 글자를 매번 새로 쓰면 작업대를 고를 때마다 화면을 다시 재서 작업대가 많을수록 느려졌다(30개 75→121ms).
    const countEl = $('[data-ai-cut-count]'), off = !count || working;
    if (countEl.textContent !== String(count)) countEl.textContent = String(count);
    if ($('[data-ai-cut-confirm]').disabled !== off) $('[data-ai-cut-confirm]').disabled = off;
    if ($('[data-ai-cut-cancel-all]').disabled !== off) $('[data-ai-cut-cancel-all]').disabled = off;
    const noteEl = $('[data-ai-cut-note]');
    if (noteEl.textContent !== note) noteEl.textContent = note;
    if (noteEl.hidden !== !note) noteEl.hidden = !note;
    const hint = HINT[mode === 'defer' ? 'defer' : `now:${shape()}`];
    if ($('[data-ai-cut-hint]').textContent !== hint) $('[data-ai-cut-hint]').textContent = hint;
    syncMag();
  }
  function syncMag() {
    const on = cropMagnifierOn(), box = $('[data-ai-cut-mag]');
    if (box.checked !== on) box.checked = on;
    const magButton = view?.host.querySelector('[data-crop-mag]');
    if (magButton && magButton.getAttribute('aria-pressed') !== String(on)) magButton.setAttribute('aria-pressed', String(on));
  }
  // mode: 'now'(자르기 E) · 'defer'(지연 자르기 ⌘E). 켜진 채로 다른 쪽을 부르면 바꾼다.
  function open(next = 'now') {
    const item = getTarget(); if (!eligible(item)) { status('이미지 수정본을 선택하면 자를 수 있습니다.', 'warn'); return; }
    next = next === 'defer' ? 'defer' : 'now';
    if (active && mode === next) return;
    gesture = null; selectedMark = null; note = ''; view?.crop.clear();
    mode = next;
    if (!active) { active = true; panel.dataset.aiCropActive = 'true'; options.setAttribute('data-escape-layer', ''); }
    panel.dataset.aiCropMode = mode;
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change')); render();
  }
  function close() {
    if (!active) return;
    active = false; gesture = null; selectedMark = null; note = '';
    delete panel.dataset.aiCropActive; delete panel.dataset.aiCropMode; options.removeAttribute('data-escape-layer'); unmount();
    if (!options.hidden) options.hidden = true;
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change'));
    pieces.render();
  }
  function setShape(next) {
    if (!CUT_SHAPE_IDS.includes(next) || !active) return;
    shapes.now = shapes.defer = next; writeCutShape(next);
    gesture = null; view?.crop.clear(); render();
  }

  /* ----- 그리기(직선·자유곡선, 지연 자르기의 모든 모양) ----- */
  function onDown(event) {
    if (!active || boxMode() || event.button !== 0 || working || !view) return;
    event.preventDefault(); event.stopPropagation();
    try { view.host.setPointerCapture(event.pointerId); } catch { }
    const p = toImage(event), u = unit(), item = getTarget();
    // 직선을 두 번 누르기로 긋는 중: 누르기 = 끝점(끌기와 둘 다 받는다 — 캔버스와 같은 손동작, 밤샘 F039).
    if (gesture?.kind === 'line2') {
      const a = gesture.start; if (Math.hypot(p.x - a.x, p.y - a.y) < 6 * u) return;
      gesture = null; paint(); finishDraw('line', [a, p]); return;
    }
    // 꺾은선을 그리는 중: 누르기 = 다음 꼭짓점. 첫 점을 다시 누르면 닫고, 두 번 누르기면 끝낸다.
    if (gesture?.kind === 'poly') {
      gesture.pointerId = event.pointerId;
      if (closesPoly(gesture.points, p)) { finishPoly(true); return; }
      const last = gesture.points[gesture.points.length - 1], now = event.timeStamp || Date.now();
      // 두 번 누르기(같은 자리를 곧바로 다시 누름) = 끝. 브라우저마다 pointerdown의 detail이 달라 시간·거리로 본다.
      if (now - (gesture.lastDown || 0) < 450 && Math.hypot(p.x - last.x, p.y - last.y) <= 6 * u) { finishPoly(false); return; }
      gesture.points.push(p); gesture.current = p; gesture.lastDown = now; paint(); return;
    }
    if (mode === 'defer') {
      const handle = event.target.closest?.('[data-cut-handle]')?.dataset.cutHandle;
      const current = marksOf(item).find(m => m.id === selectedMark);
      if (handle && current) { gesture = { kind: handle === 'rot' ? 'rotate' : 'resize', dir: handle, start: p, orig: structuredClone(current), pointerId: event.pointerId }; paint(); return; }
      const hit = [...marksOf(item)].reverse().find(m => distanceToMark(m, p) <= 8 * u);
      if (hit) { selectedMark = hit.id; gesture = { kind: 'move', start: p, orig: structuredClone(hit), pointerId: event.pointerId }; paint(); return; }
      selectedMark = null;
    }
    gesture = shape() === 'polyline' ? { kind: 'poly', points: [p], current: p, pointerId: event.pointerId, lastDown: event.timeStamp || Date.now() }
      : { kind: 'draw', shape: shape(), start: p, points: [p], pointerId: event.pointerId };
    note = ''; syncOptions(); paint();
  }
  const closesPoly = (points, p) => points.length >= 3 && Math.hypot(p.x - points[0].x, p.y - points[0].y) <= 8 * unit();
  // 꺾은선 끝내기: 자르기는 열린 선이면 그 선을 따라 가르고 닫혔으면 안쪽을 떼어 낸다. 지연 자르기는 자르기 선으로 남긴다.
  function finishPoly(closed) {
    const g = gesture; if (g?.kind !== 'poly') return;
    gesture = null;
    const points = g.points.map(q => ({ x: q.x, y: q.y })), u = unit(), box = bboxOf(points);
    if (points.length < (closed ? 3 : 2) || Math.max(box.w, box.h) < 6 * u) { paint(); return; }
    if (mode === 'defer') {
      const item = getTarget(), id = `mark-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      recordMarks(item);
      setMarks(item, [...marksOf(item), { id, shape: 'polyline', points, angle: 0, ...(closed ? { closed: true } : {}) }]);
      selectedMark = id; paint(); syncOptions(); return;
    }
    paint();
    void applyPath('polyline', points, closed);
  }
  // 꺾은선을 그리는 중 ⌫: 마지막 점을 뺀다(남은 점이 없으면 그만둔다).
  function popPoly() {
    if (gesture?.kind !== 'poly') return false;
    gesture.points.pop();
    if (!gesture.points.length) gesture = null;
    paint(); return true;
  }
  function onMove(event) {
    if (gesture?.kind === 'line2' && view) { gesture.current = toImage(event); paint(); return; }
    if (!gesture || gesture.pointerId !== event.pointerId || !view) return;
    event.preventDefault();
    const p = toImage(event), g = gesture, u = unit(), item = getTarget();
    if (g.kind === 'poly') { g.current = p; paint(); return; }
    if (g.kind === 'draw') {
      if (g.shape === 'free') { const last = g.points[g.points.length - 1]; if (Math.hypot(p.x - last.x, p.y - last.y) >= u) g.points.push(p); }
      else g.points = [g.start, p];
    } else {
      const next = g.kind === 'move' ? moveMark(g.orig, p.x - g.start.x, p.y - g.start.y)
        : g.kind === 'rotate' ? rotateMark(g.orig, g.start, p, event.shiftKey)
        : resizeMark(g.orig, g.dir, p, { keepAspect: event.shiftKey, min: 6 * u });
      setMarks(item, marksOf(item).map(m => m.id === next.id ? next : m));
    }
    paint();
  }
  function onUp(event, accept) {
    if (!gesture || gesture.pointerId !== event.pointerId) return;
    if (gesture.kind === 'line2') return;// 직선 두 번 누르기: 놓아도 끝나지 않는다(다음 누르기가 끝점)
    if (gesture.kind === 'poly') { event.preventDefault(); return; }// 꺾은선은 놓아도 끝나지 않는다(다음 점을 누른다)
    const g = gesture; gesture = null; event.preventDefault();
    if (g.kind !== 'draw') {
      const item = getTarget(), before = marksOf(item).map(m => m.id === g.orig.id ? g.orig : m);
      if (!accept) setMarks(item, before);
      else if (JSON.stringify(before) !== JSON.stringify(marksOf(item))) recordMarks(item, before);
      paint(); syncOptions(); return;
    }
    paint();
    if (!accept) return;
    const u = unit(), box = bboxOf(g.points);
    // 직선: 누르기만 했으면 두 번 누르기의 첫 점 — 다음 누르기가 끝점이다. 끌었으면 놓는 순간 끝.
    if (g.shape === 'line' && Math.max(box.w, box.h) < 6 * u) { gesture = { kind: 'line2', start: g.start, current: g.start, pointerId: event.pointerId }; note = ''; paint(); return; }
    finishDraw(g.shape, g.points);
  }
  // 그린 것을 끝낸다: 지연 자르기면 자르기 선으로 남기고, 아니면 바로 자른다.
  function finishDraw(shapeId, points) {
    const u = unit(), box = bboxOf(points);
    if (Math.max(box.w, box.h) < 6 * u) return;// 누르기만 한 것은 버린다
    if (mode === 'defer') {
      const item = getTarget(), id = `mark-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const pts = shapeId === 'box' ? rectPoints(box) : points;
      if (shapeId === 'box' && (box.w < 6 * u || box.h < 6 * u)) return;
      recordMarks(item);
      setMarks(item, [...marksOf(item), { id, shape: shapeId, points: pts, angle: 0 }]);
      selectedMark = id; paint(); syncOptions(); return;
    }
    void applyPath(shapeId, points);
  }
  // 열린 선은 가장자리 가까운 끝을 가장자리까지 늘인다. 닫힌 자유곡선은 안쪽을 잘라낸다.
  const closedTol = () => 18 * unit();
  const pathFor = points => extendToEdges(points, view.img.naturalWidth, view.img.naturalHeight, 24 * unit());
  const lineWidth = () => Math.max(2, Math.round(1.5 * unit()));

  function paint() {
    if (!view) return;
    const { svg } = view, u = unit(), item = getTarget();
    svg.replaceChildren();
    const path = (pts, closed, cls) => {
      const el = doc.createElementNS(SVG_NS, 'path'); el.setAttribute('class', `ai-cut-path ${cls}`); el.setAttribute('vector-effect', 'non-scaling-stroke');
      el.setAttribute('d', pts.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join('') + (closed ? 'Z' : '')); svg.append(el); return el;
    };
    if (mode === 'defer' && active) {
      for (const m of marksOf(item)) path(markWorldPoints(m), m.shape === 'box' || !!m.closed, `is-mark${m.id === selectedMark ? ' is-selected' : ''}`).dataset.cutMark = m.id;
      const sel = marksOf(item).find(m => m.id === selectedMark);
      if (sel && !(gesture?.kind === 'draw' || gesture?.kind === 'poly')) {
        const c = markCenter(sel), angle = sel.angle || 0, s = 9 * u, b = bboxOf(sel.points);
        const rot = rotatePoint({ x: b.x + b.w / 2, y: b.y - 24 * u }, c, angle), top = rotatePoint({ x: b.x + b.w / 2, y: b.y }, c, angle);
        if (sel.shape !== 'line' && sel.shape !== 'polyline') {
          const frame = doc.createElementNS(SVG_NS, 'path'); frame.setAttribute('class', 'ai-cut-frame'); frame.setAttribute('vector-effect', 'non-scaling-stroke');
          frame.setAttribute('d', `${rectPoints(b).map((p, i) => { const q = rotatePoint(p, c, angle); return `${i ? 'L' : 'M'}${q.x} ${q.y}`; }).join('')}Z`); svg.append(frame);
        }
        const stem = doc.createElementNS(SVG_NS, 'line'); stem.setAttribute('class', 'ai-cut-frame'); stem.setAttribute('vector-effect', 'non-scaling-stroke');
        for (const [k, v] of Object.entries({ x1: top.x, y1: top.y, x2: rot.x, y2: rot.y })) stem.setAttribute(k, v);
        svg.append(stem);
        for (const h of markHandles(sel)) {
          const q = rotatePoint(h, c, angle), el = doc.createElementNS(SVG_NS, 'rect');
          el.setAttribute('class', 'ai-cut-handle'); el.dataset.cutHandle = h.dir; el.setAttribute('vector-effect', 'non-scaling-stroke');
          for (const [k, v] of Object.entries({ x: q.x - s / 2, y: q.y - s / 2, width: s, height: s })) el.setAttribute(k, v);
          svg.append(el);
        }
        const knob = doc.createElementNS(SVG_NS, 'circle'); knob.setAttribute('class', 'ai-cut-handle is-rotate'); knob.dataset.cutHandle = 'rot'; knob.setAttribute('vector-effect', 'non-scaling-stroke');
        for (const [k, v] of Object.entries({ cx: rot.x, cy: rot.y, r: s / 2 + u })) knob.setAttribute(k, v);
        svg.append(knob);
      }
    }
    if (gesture?.kind === 'poly') {
      const g = gesture, near = g.current && closesPoly(g.points, g.current);
      path(near ? g.points : [...g.points, ...(g.current ? [g.current] : [])], near, `is-drawing${mode === 'defer' ? ' is-mark' : ''}`);
    }
    if (gesture?.kind === 'line2') path([gesture.start, gesture.current], false, `is-drawing${mode === 'defer' ? ' is-mark' : ''}`);
    if (gesture?.kind === 'draw') {
      const g = gesture, pts = g.shape === 'box' ? rectPoints(bboxOf(g.points)) : g.points;
      path(pts, g.shape === 'box' || (g.shape === 'free' && isClosedPath(g.points, closedTol())), `is-drawing${mode === 'defer' ? ' is-mark' : ''}`);
    }
    view.magnifier.refresh();
  }

  /* ----- 그림 바꾸기 ----- */
  async function sourceOf(item) {
    const draft = eraser.getDraft(item);
    return { base: draft?.data || await eraser.resolveSource(item), pieces: draft?.pieces || [], operations: draft?.operations || [] };
  }
  async function commit(item, result, operation, message) {
    const { operations } = await sourceOf(item);
    return eraser.updateDraft(item, { data: result.base, pieces: result.pieces, operations: [...operations, operation] }, message);
  }
  const polygonOf = region => region.shape === 'free' ? region.points : rectPoints(region.rect);
  // 상자 막대: 잘라내기·지우기. 참을 돌려주면 공통 부품이 영역을 지운다.
  async function applyRegion(kind, region) {
    const item = getTarget(); if (working || !eligible(item)) return false;
    working = true; syncOptions();
    try {
      const polygon = polygonOf(region), src = await sourceOf(item);
      if (kind === 'erase') {
        const result = await eraseRegion(src.base, src.pieces, polygon);
        const ok = await commit(item, result, { mode: 'cut-erase', points: polygon }, '영역 부분을 지웠습니다. 모두 끝나면 수정 저장을 누르세요.');
        if (!ok) status('지금은 지울 수 없습니다. 잠시 뒤 다시 시도하세요.', 'warn');
        return ok;
      }
      const result = await cutOutRegion(src.base, src.pieces, polygon);
      const ok = await commit(item, result, { mode: 'cut-out', points: polygon }, '잘라낸 부분이 따로 옮기는 조각이 되었습니다. 끌어서 옮기세요.');
      if (!ok) { status('지금은 자를 수 없습니다. 잠시 뒤 다시 시도하세요.', 'warn'); return false; }
      // 잘라낸 뒤에는 선택 도구로 돌아가 새 조각을 고른 채로 둔다(바로 끌어 옮길 수 있게).
      // 공통 부품이 영역을 지운 다음에 도구를 닫는다(부품을 쓰는 중에 없애지 않게).
      win.setTimeout(() => { leave(); pieces.select(result.piece.id); }, 0);
      return true;
    } catch (error) { status(error.message || '자르지 못했습니다. 다시 시도하세요.', 'warn'); return false; }
    finally { working = false; syncOptions(); }
  }
  // 직선·자유곡선(자르기 E): 놓는 순간 자른다. 도구는 그대로.
  async function applyPath(kind, points, closed = false) {
    const item = getTarget(); if (working || !eligible(item) || !view) return;
    working = true;
    try {
      const src = await sourceOf(item);
      if (closed || (kind === 'free' && isClosedPath(points, closedTol()))) {
        const result = await cutOutRegion(src.base, src.pieces, points);
        if (!await commit(item, result, { mode: 'cut-out', points }, '둘러싼 안쪽이 따로 옮기는 조각이 되었습니다. 선택(V)으로 끌어 옮기세요.')) status('지금은 자를 수 없습니다. 잠시 뒤 다시 시도하세요.', 'warn');
        return;
      }
      const path = pathFor(points), result = await splitAlongPath(src.base, src.pieces, path, lineWidth());
      if (!result.split) { note = '그림을 가로지르지 않아 자르지 않았습니다. 그림 끝에서 끝까지 그으세요.'; syncOptions(); return; }
      if (!await commit(item, result, { mode: 'cut-path', shape: kind, points: path }, `선을 따라 조각 ${result.created.length}개로 나눴습니다. 선택(V)으로 끌어 옮기세요.`)) status('지금은 자를 수 없습니다. 잠시 뒤 다시 시도하세요.', 'warn');
    } catch (error) { status(error.message || '자르지 못했습니다. 다시 시도하세요.', 'warn'); }
    finally { working = false; syncOptions(); }
  }
  // 지연 자르기 「자르기 확정」: 모든 선을 차례로 적용해 한 단계로 남긴다. 아무것도 가로지르지 않은 선은 남긴다.
  async function confirmMarks() {
    const item = getTarget(), list = marksOf(item);
    if (working || !eligible(item) || !list.length || !view) return;
    working = true; syncOptions();
    try {
      const src = await sourceOf(item);
      let base = src.base, list2 = src.pieces, made = 0;
      const left = [];
      for (const mark of list) {
        const pts = markWorldPoints(mark);
        try {
          if (mark.shape === 'box' || mark.closed || (mark.shape === 'free' && isClosedPath(pts, closedTol()))) {
            const r = await cutOutRegion(base, list2, pts); base = r.base; list2 = r.pieces; made++;
          } else {
            const r = await splitAlongPath(base, list2, pathFor(pts), lineWidth());
            if (!r.split) { left.push(mark); continue; }
            base = r.base; list2 = r.pieces; made++;
          }
        } catch { left.push(mark); }
      }
      if (made) {
        const ok = await commit(item, { base, pieces: list2 }, { mode: 'cut-confirm', count: made }, `자르기 선 ${made}개로 잘랐습니다. 선택(V)으로 조각을 끌어 옮기세요.`);
        if (!ok) { status('지금은 자를 수 없습니다. 잠시 뒤 다시 시도하세요.', 'warn'); return; }
      }
      setMarks(item, left); selectedMark = null;
      note = left.length ? `자르기 선 ${left.length}개는 가로지르는 그림이 없어 남겨 두었습니다.` : '';
    } finally { working = false; paint(); syncOptions(); }
  }
  function cancelMarks() {
    const item = getTarget(); if (!item || working) return;
    if (marksOf(item).length) recordMarks(item);
    setMarks(item, []); selectedMark = null; note = ''; paint(); syncOptions();
  }
  // ⧉ 복사: 영역 부분을 보이는 그대로(그림·조각·라벨) 5E 클립보드에. 그림·영역은 그대로 둔다. (Safari는 누른 그 순간에 써야 해서 그림은 약속(Promise)으로 넘긴다.)
  function copyRegion(region) {
    const item = getTarget(); if (!eligible(item) || !view) return false;
    const polygon = region.shape === 'free' ? region.points : null, box = region.shape === 'free' ? bboxOf(region.points) : region.rect;
    const r = view.img.getBoundingClientRect(), W = view.img.naturalWidth, H = view.img.naturalHeight, px = cropPixelRect(box, W, H);
    const sourceRect = { left: r.left + px.x / W * r.width, top: r.top + px.y / H * r.height, width: px.w / W * r.width, height: px.h / H * r.height };
    const blob = (async () => {
      const src = await sourceOf(item), flat = await flattenPieces(src.base, src.pieces);
      const plan = labelsShown(item) ? getPlan(item) : null;
      let seen = flat;
      if (plan?.labels?.length) {
        // 그림 크기 그대로 그린다(라벨 때문에 늘린 판은 빼고) — 그래야 영역 좌표가 그대로 맞는다.
        const flatPlan = structuredClone(plan); delete flatPlan.paperGrow; flatPlan.paperGrowAuto = false;
        seen = await compose(flat, flatPlan);
      }
      const cut = await cropImageRegion(seen, box, polygon);
      return (await fetch(cut.data)).blob();
    })();
    blob.catch(() => {});
    let sent; try { sent = copy({ blob, sourceRect, name: `${item.name || 'AI 결과'} 영역` }); } catch (error) { sent = Promise.reject(error); }
    return Promise.resolve(sent).then(async () => {
      await blob; status('고른 영역을 복사했습니다 · 5E 클립보드에 넣었습니다.', 'ok'); return false;
    }).catch(error => { status(`영역을 복사하지 못했습니다. ${error?.message || ''}`.trim(), 'warn'); return false; });
  }

  /* ----- 오른쪽 칸·키 ----- */
  options.addEventListener('click', event => {
    const m = event.target.closest('[data-ai-cut-mode]'); if (m) { open(m.dataset.aiCutMode); return; }
    const s = event.target.closest('[data-ai-cut-shape]'); if (s) { setShape(s.dataset.aiCutShape); return; }
    if (event.target.closest('[data-ai-cut-confirm]')) { void confirmMarks(); return; }
    if (event.target.closest('[data-ai-cut-cancel-all]')) cancelMarks();
  }, { signal });
  $('[data-ai-cut-mag]').addEventListener('change', event => {
    store.set(MAG_KEY, event.target.checked ? '1' : '0'); syncMag();
    if (event.target.checked) view?.magnifier.refresh(); else view?.magnifier.hide();
  }, { signal });
  const typing = t => !!t?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]),textarea,select,[contenteditable]:not([contenteditable="false"])');
  doc.addEventListener('keydown', event => {
    if (!active || panel.hidden || panel.inert || panel.dataset.aiResultMode !== 'manual' || event.isComposing || typing(event.target)) return;
    if (doc.querySelector('dialog[open],.modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    if (event.key === 'Tab' && !mod && !event.altKey && !event.ctrlKey && !event.metaKey) {
      event.preventDefault(); event.stopImmediatePropagation(); setShape(event.shiftKey ? prevCutShape(shape()) : nextCutShape(shape())); return;
    }
    if (gesture?.kind === 'poly' && !mod && !event.altKey) {
      if (event.key === 'Enter') { event.preventDefault(); event.stopImmediatePropagation(); finishPoly(false); return; }
      if (event.key === 'Backspace' || event.key === 'Delete') { event.preventDefault(); event.stopImmediatePropagation(); popPoly(); return; }
    }
    if (mode !== 'defer') return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.altKey) { event.preventDefault(); event.stopImmediatePropagation(); void confirmMarks(); return; }// 캔버스처럼 ⌘↩·Ctrl+↩ 둘 다 확정(밤샘 F040)
    if ((event.key === 'Delete' || event.key === 'Backspace') && selectedMark && !mod && !event.altKey) {
      event.preventDefault(); event.stopImmediatePropagation();
      const item = getTarget(); recordMarks(item); setMarks(item, marksOf(item).filter(m => m.id !== selectedMark)); selectedMark = null; paint(); syncOptions();
    }
  }, { capture: true, signal });
  // ⌘Z·⌘⇧Z(Ctrl+Y): 지연 자르기가 켜져 있고 마지막 조작이 선 조작이면 선부터 되돌린다. 아니면 그림 기록(지우개 쪽)에 그대로 넘긴다.
  // 그림 기록의 키 처리(문서 capture)보다 먼저 받아야 해서 창(window) capture에 둔다.
  win.addEventListener('keydown', event => {
    if (!active || mode !== 'defer' || panel.hidden || panel.inert || panel.dataset.aiResultMode !== 'manual') return;
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing || typing(event.target)) return;
    if (doc.querySelector('dialog[open],.modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    const key = String(event.key || '').toLowerCase();
    const direction = key === 'z' || event.code === 'KeyZ' ? (event.shiftKey ? 'redo' : 'undo') : (key === 'y' || event.code === 'KeyY') && event.ctrlKey ? 'redo' : null;
    if (!direction) return;
    if (event.repeat ? markHistoryOf(getTarget())?.[direction === 'undo' ? 'past' : 'future']?.length : stepMarks(direction)) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, { capture: true, signal });
  // 실행 취소·다시 실행 단추도 같은 순서를 따른다.
  panel.addEventListener('click', event => {
    const button = event.target.closest?.('[data-ai-edit-undo],[data-ai-edit-redo]');
    if (!button || !active || mode !== 'defer') return;
    if (stepMarks(button.matches('[data-ai-edit-undo]') ? 'undo' : 'redo')) { event.preventDefault(); event.stopImmediatePropagation(); }
  }, { capture: true, signal });

  // 캔버스(5E_image)에서 모양을 고르면 여기도 같은 모양으로(고른 모양 기억 하나).
  win.addEventListener('5e:cut-shape-memory', event => {
    const next = event.detail?.shape;
    if (!CUT_SHAPE_IDS.includes(next) || (shapes.now === next && shapes.defer === next)) return;
    shapes.now = shapes.defer = next;
    if (active) { gesture = null; view?.crop.clear(); render(); }
  }, { signal });
  // 12-03 성능: 작업대를 고르면 알림 여러 개와 속성 바뀜이 한꺼번에 온다 — 한 화면 틀에 한 번만 다시 그린다.
  let renderQueued = false;
  const scheduleRender = () => { if (renderQueued) return; renderQueued = true; win.requestAnimationFrame(() => { renderQueued = false; if (!signal?.aborted) render(); }); };
  for (const name of ['5e:ai-edit-draft-change', '5e:ai-workbench-geometry-change', '5e:ai-candidate-select', '5e:ai-local-erase-tool-change']) panel.addEventListener(name, scheduleRender, { signal });
  const observer = new win.MutationObserver(scheduleRender);
  observer.observe(panel, { attributes: true, attributeFilter: ['data-ai-result-mode', 'hidden'] });
  signal?.addEventListener('abort', () => { observer.disconnect(); unmount(); unregisterEscape(); options.remove(); }, { once: true });
  // 1.7.3 F035: 「수정 저장」 앞에서 남은 지연 자르기 선을 묻는다(js/ai-cut-marks-save-guard.js). 자르기 도구가 꺼져 있어도 잠깐 켜서 자른다.
  async function cutPendingMarks() {
    const wasActive = active, wasMode = mode;
    if (!active || mode !== 'defer') open('defer');
    try { await confirmMarks(); } finally { if (marksOf(getTarget()).length) cancelMarks(); if (!wasActive) close(); else if (wasMode !== mode) open(wasMode); }
  }
  return { open, close, active: () => active, mode: () => mode, shape, render, region: () => view?.crop.region || null,
    pendingMarks: () => marksOf(getTarget()).length, cutPendingMarks, dropPendingMarks: cancelMarks, pieces };
}
