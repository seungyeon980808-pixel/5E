// 1.7.3(사용자 12-01): AI 결과 그림의 「따로 옮기는 조각」 층(draft.pieces).
// 잘라내기·선으로 가르기가 만든 조각을 그림 위에 겹쳐 보이고, 선택 도구일 때 끌어 옮기거나 ⌫로 지운다(각각 실행 취소 한 단계).
// 조각은 그림 층에만 있다 — 라벨은 따로 있는 층이라 조각을 옮겨도 따라 움직이지 않는다.
import { getImageStageGeometry } from './ai-image-comments.js?v=1.7.0-four-session-integration';
import { isTextEntryTarget } from './platform.js?v=1.7.0-four-session-integration';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function createPiecesLayer({ panel, getTarget, eraser, eligible, movable, signal }) {
  const doc = panel.ownerDocument;
  // 1.7.3: 고른 조각은 여럿일 수 있다(그림 쪽 ⌘A = 조각 전체 고르기). ⌫는 고른 조각을 모두 지운다.
  let layer = null, selected = new Set(), drag = null;
  const stageOf = item => item?.card?.querySelector('.ai-preview-stage');
  const imageOf = item => stageOf(item)?.querySelector(':scope > img');
  const pieces = item => (eraser.getDraft(item)?.pieces || []).filter(piece => !piece.deleted);

  function ensure(item) {
    const stage = stageOf(item), img = imageOf(item);
    if (!stage || !img?.naturalWidth) { drop(); return null; }
    if (layer?.stage !== stage || layer.img !== img) {
      drop();
      const root = doc.createElement('div'); root.className = 'ai-cut-pieces'; root.dataset.aiCutPieces = ''; root.dataset.aiCommentDragPreview = '';
      const svg = doc.createElementNS(SVG_NS, 'svg'); svg.classList.add('ai-cut-pieces-outline'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('preserveAspectRatio', 'none');
      root.append(svg); stage.append(root);
      // 1.7.3 F119: 창 크기·패널 접기·보기 바꾸기로 그림 크기가 바뀌면 조각 층도 다시 맞춘다(라벨 층처럼).
      const fit = doc.defaultView?.ResizeObserver ? new doc.defaultView.ResizeObserver(() => { if (layer?.root === root) render(); }) : null;
      fit?.observe(stage); fit?.observe(img);
      layer = { root, svg, stage, img, fit };
    }
    const g = getImageStageGeometry(layer.stage, layer.img);
    if (g) Object.assign(layer.root.style, { left: `${g.left}px`, top: `${g.top}px`, width: `${g.width}px`, height: `${g.height}px` });
    layer.svg.setAttribute('viewBox', `0 0 ${layer.img.naturalWidth} ${layer.img.naturalHeight}`);
    return layer;
  }
  function drop() { layer?.fit?.disconnect(); layer?.root.remove(); layer = null; }
  // 조각을 고르면 라벨 층에 알린다 — 라벨 선택을 비워 한 번에 한 층만 골라져 있게(⌫가 엉뚱한 층을 지우지 않게, 12-02 F032).
  const announce = () => panel.dispatchEvent(new CustomEvent('5e:ai-cut-piece-select'));
  function render() {
    const item = getTarget();
    const list = eligible(item) && !panel.hidden ? pieces(item) : [];
    if (!list.length) { drop(); selected.clear(); return; }
    const L = ensure(item); if (!L) return;
    const W = L.img.naturalWidth, H = L.img.naturalHeight;
    for (const el of [...L.root.querySelectorAll('img[data-ai-piece]')]) if (!list.some(p => p.id === el.dataset.aiPiece)) el.remove();
    list.forEach(piece => {
      let el = L.root.querySelector(`img[data-ai-piece="${piece.id}"]`);
      if (!el) { el = doc.createElement('img'); el.dataset.aiPiece = piece.id; el.alt = ''; el.draggable = false; }
      L.root.insertBefore(el, L.svg);// 고친 순서대로 쌓는다(뒤에 만든 조각이 위)
      if (el.getAttribute('src') !== piece.data) el.src = piece.data;
      Object.assign(el.style, { left: `${piece.x / W * 100}%`, top: `${piece.y / H * 100}%`, width: `${piece.w / W * 100}%`, height: `${piece.h / H * 100}%`, transform: '' });
    });
    for (const id of selected) if (!list.some(p => p.id === id)) selected.delete(id);
    L.root.classList.toggle('is-movable', movable());
    paintOutline();
  }
  function paintOutline() {
    if (!layer) return;
    layer.svg.replaceChildren();
    for (const piece of pieces(getTarget()).filter(p => selected.has(p.id))) {
      const r = doc.createElementNS(SVG_NS, 'rect'); r.classList.add('ai-cut-piece-selected'); r.setAttribute('vector-effect', 'non-scaling-stroke');
      r.dataset.aiPieceOutline = piece.id;
      for (const [k, v] of Object.entries({ x: piece.x, y: piece.y, width: piece.w, height: piece.h })) r.setAttribute(k, v);
      layer.svg.append(r);
    }
  }
  const pointOf = (event, img) => { const r = img.getBoundingClientRect(); return { x: (event.clientX - r.left) / r.width * img.naturalWidth, y: (event.clientY - r.top) / r.height * img.naturalHeight }; };
  async function commitMove(item, id, dx, dy) {
    const draft = eraser.getDraft(item); if (!draft) return;
    // 12-03 F178: 그림 밖으로 나간 부분은 저장 때 잘려 사라지므로 조각은 그림 안에서만 옮긴다.
    const img = imageOf(item), W = img?.naturalWidth || Infinity, H = img?.naturalHeight || Infinity;
    const inside = (v, size, max) => Math.max(0, Math.min(Math.max(0, max - size), v));
    await eraser.updateDraft(item, { pieces: draft.pieces.map(p => p.id === id ? { ...p, x: Math.round(inside(p.x + dx, p.w, W)), y: Math.round(inside(p.y + dy, p.h, H)) } : p) }, '조각을 옮겼습니다. 모두 끝나면 수정 저장을 누르세요.');
    render();
  }
  async function remove(item, ids) {
    const draft = eraser.getDraft(item); if (!draft) return;
    selected = new Set();
    await eraser.updateDraft(item, { pieces: draft.pieces.filter(p => !ids.has(p.id)) }, ids.size > 1 ? `조각 ${ids.size}개를 지웠습니다.` : '조각을 지웠습니다.');
    render();
  }
  panel.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !layer?.root.classList.contains('is-movable')) return;
    const el = event.target.closest?.('img[data-ai-piece]'); if (!el || !layer.root.contains(el)) return;
    const item = getTarget(), piece = pieces(item).find(p => p.id === el.dataset.aiPiece); if (!piece) return;
    event.preventDefault(); event.stopImmediatePropagation();
    selected = new Set([piece.id]); paintOutline(); announce();
    drag = { id: piece.id, el, start: pointOf(event, layer.img), dx: 0, dy: 0, pointerId: event.pointerId };
    try { layer.root.setPointerCapture(event.pointerId); } catch { }
  }, { capture: true, signal });
  panel.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId || !layer) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const p = pointOf(event, layer.img), r = layer.root.getBoundingClientRect();
    drag.dx = p.x - drag.start.x; drag.dy = p.y - drag.start.y;
    drag.el.style.transform = `translate(${drag.dx / layer.img.naturalWidth * r.width}px, ${drag.dy / layer.img.naturalHeight * r.height}px)`;
    layer.svg.querySelector(`[data-ai-piece-outline="${drag.id}"]`)?.setAttribute('transform', `translate(${drag.dx} ${drag.dy})`);
  }, { capture: true, signal });
  const finish = (event, accept) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const d = drag; drag = null; event.preventDefault(); event.stopImmediatePropagation();
    if (accept && Math.hypot(d.dx, d.dy) >= 1) void commitMove(getTarget(), d.id, d.dx, d.dy); else render();
  };
  panel.addEventListener('pointerup', event => finish(event, true), { capture: true, signal });
  panel.addEventListener('pointercancel', event => finish(event, false), { capture: true, signal });
  // 조각 밖을 누르면 선택 점선을 지운다. 라벨 편집기가 같은 누름을 먼저 가져가도 놓치지 않게 문서 단계에서 본다.
  doc.addEventListener('pointerdown', event => {
    if (selected.size && !event.target.closest?.('img[data-ai-piece]')) { selected.clear(); paintOutline(); }
  }, { capture: true, signal });
  doc.addEventListener('keydown', event => {
    if (!selected.size || !movable() || panel.hidden || panel.inert || panel.dataset.aiResultMode !== 'manual' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!['Delete', 'Backspace'].includes(event.key) || event.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    event.preventDefault(); event.stopImmediatePropagation(); void remove(getTarget(), new Set(selected));
  }, { capture: true, signal });
  // 그림 쪽 ⌘A(Ctrl+A) = 조각 전체 고르기(조각이 없으면 라벨 편집기·다른 처리에 그대로 넘긴다). 입력 칸에서는 글자 전체 선택 그대로.
  doc.defaultView.addEventListener('keydown', event => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.isComposing || String(event.key).toLowerCase() !== 'a' && event.code !== 'KeyA') return;
    if (!movable() || panel.hidden || panel.inert || panel.dataset.aiResultMode !== 'manual' || isTextEntryTarget(event.target)) return;
    if (doc.querySelector('dialog[open],.modal-overlay:not([hidden]):not(#ai-image-panel)')) return;
    const list = eligible(getTarget()) ? pieces(getTarget()) : [];
    if (!list.length) return;
    event.preventDefault(); event.stopImmediatePropagation();
    selected = new Set(list.map(p => p.id)); render(); announce();
  }, { capture: true, signal });
  signal?.addEventListener('abort', drop, { once: true });
  return { render, select(id) { selected = new Set(id ? [id] : []); render(); if (id) announce(); }, selected: () => [...selected][0] || null,
    clearSelection() { if (!selected.size) return false; selected.clear(); paintOutline(); return true; } };
}
