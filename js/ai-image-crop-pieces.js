// 11-26 시안 v6 「자르기」: 사각형·자유형으로 영역을 그리고 「조각 분리」(Enter)를 누르면 그 부분이 따로 옮길 수 있는 조각이 된다.
// 떼어 낸 자리는 흰색으로 남는다. 조각은 그림 층에만 있어 라벨은 따라 움직이지 않는다(11-26 사용자). 분리·옮기기·지우기는 각각 실행 취소 한 단계.
import { getImageStageGeometry } from './ai-image-comments.js?v=1.7.0-four-session-integration';
import { splitPiece } from './ai-image-pieces-core.js?v=1.7.0-four-session-integration';
import { shortcutKey } from './platform.js?v=1.7.0-four-session-integration';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HANDLE_DIRS = ['nw','n','ne','e','se','s','sw','w'];
const ICON_X = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const MOD = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '') ? '⌘' : 'Ctrl+';
const ICON_COPY = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';
const ICON_CUT = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4 8.1 15.9M14.5 14.5 20 20M8.1 8.1 12 12"/></svg>';
const boxOf = pts => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
const rectPoints = r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
const inside = (pts, p) => { let hit = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit; } return hit; };

export function createCropPieces({ panel, getTarget, getPlan, eraser, status, afterSplit = () => {}, signal }) {
  const doc = panel.ownerDocument, win = doc.defaultView;
  let active = false, shape = 'rect', pending = null, drag = null, selectedPiece = null, splitting = false, layer = null;
  const options = doc.createElement('section');
  options.className = 'ai-crop-options'; options.dataset.aiCropOptions = ''; options.hidden = true; options.setAttribute('aria-label','자르기 설정');
  options.innerHTML = `<div class="ai-erase-modes" role="group" aria-label="자르기 모양"><button type="button" data-ai-crop-shape="rect" aria-pressed="true">사각형</button><button type="button" data-ai-crop-shape="loop" aria-pressed="false">자유형</button></div>
    <small>떼어 낼 곳을 둘러싸세요. 영역은 끌어 옮기고 손잡이로 크기를 바꿉니다. 영역 옆 ⧉ 복사 · ✂ 잘라 내기 · ✕ 취소.</small>`;
  panel.querySelector('.ai-manual-tools')?.append(options);

  const eligible = item => item?.kind === 'generated' && !item.graphResult && !item.sceneResult && typeof item.data === 'string' && item.data.startsWith('data:image/png;base64,');
  const stageOf = item => item?.card?.querySelector('.ai-preview-stage');
  const imageOf = item => stageOf(item)?.querySelector(':scope > img');
  const pieces = item => eraser.getDraft(item)?.pieces || [];

  function ensureLayer(item) {
    const stage = stageOf(item), img = imageOf(item);
    if (!stage || !img?.naturalWidth) { layer?.root.remove(); layer = null; return null; }
    if (layer?.stage !== stage || layer.img !== img) {
      layer?.root.remove();
      const root = doc.createElement('div'); root.className = 'ai-crop-layer'; root.dataset.aiCommentDragPreview = '';
      const svg = doc.createElementNS(SVG_NS,'svg'); svg.classList.add('ai-crop-outline'); svg.setAttribute('aria-hidden','true');
      // 1.7.3(시안 8, 11-30 사용자): 그린 영역에는 손잡이 8개(사각형)와 바로 옆 ✕ | ✂ 막대 — 오른쪽 칸 「조각 분리」 대신.
      const handles = doc.createElement('div'); handles.className = 'ai-crop-handles'; handles.hidden = true;
      handles.innerHTML = HANDLE_DIRS.map(d => `<span class="ai-crop-handle" data-crop-handle="${d}"></span>`).join('');
      const bar = doc.createElement('div'); bar.className = 'ai-crop-bar'; bar.hidden = true; bar.setAttribute('role','group'); bar.setAttribute('aria-label','자르기 영역');
      // 1.7.3(시안 8 수정안 3, 11-30 사용자): ✕ 취소(벽돌색) | ⧉ 복사 | ✂ 잘라 내기 — 바탕은 모두 중립, 올리면 아래 말풍선(이름·키).
      const tip = (name, key) => `<span class="ai-crop-tip" aria-hidden="true">${name}<kbd>${key}</kbd></span>`;
      bar.innerHTML = `<button type="button" class="ai-crop-bar-cancel" data-ai-crop-cancel aria-label="취소 (Esc)">${ICON_X}<kbd class="ui-kbd-hint">Esc</kbd>${tip('취소','Esc')}</button><span class="ai-crop-bar-sep"></span>`
        + `<button type="button" class="ai-crop-bar-copy" data-ai-crop-copy aria-label="복사 (${MOD}C)">${ICON_COPY}<kbd class="ui-kbd-hint">${MOD}C</kbd>${tip('복사', MOD + 'C')}</button><span class="ai-crop-bar-sep"></span>`
        + `<button type="button" class="ai-crop-bar-apply" data-ai-crop-apply aria-label="잘라 내기 (${MOD}X · Enter)">${ICON_CUT}<kbd class="ui-kbd-hint">${MOD}X</kbd>${tip('잘라 내기', MOD + 'X · ↩')}</button>`;
      root.append(svg, handles, bar); stage.append(root);
      bar.addEventListener('click', event => { if (event.target.closest('[data-ai-crop-cancel]')) { pending = null; paintOutline(); syncOptions(); }
        else if (event.target.closest('[data-ai-crop-copy]')) void applySplit('copy'); else if (event.target.closest('[data-ai-crop-apply]')) void applySplit('cut'); }, { signal });
      layer = { root, svg, stage, img, handles, bar };
    }
    const g = getImageStageGeometry(stage, img);
    if (g) Object.assign(layer.root.style,{ left:`${g.left}px`, top:`${g.top}px`, width:`${g.width}px`, height:`${g.height}px` });
    layer.svg.setAttribute('viewBox',`0 0 ${img.naturalWidth} ${img.naturalHeight}`);
    return layer;
  }
  function render() {
    const item = getTarget();
    const list = eligible(item) ? pieces(item).filter(piece => !piece.deleted) : [];
    const manual = panel.dataset.aiResultMode === 'manual' && !panel.hidden;
    if (!list.length && !active) { layer?.root.remove(); layer = null; selectedPiece = null; syncOptions(); return; }
    const L = ensureLayer(item); if (!L) return;
    const W = L.img.naturalWidth, H = L.img.naturalHeight;
    for (const el of [...L.root.querySelectorAll('img[data-ai-piece]')]) if (!list.some(p => p.id === el.dataset.aiPiece)) el.remove();
    for (const piece of list) {
      let el = L.root.querySelector(`img[data-ai-piece="${piece.id}"]`);
      if (!el) { el = doc.createElement('img'); el.dataset.aiPiece = piece.id; el.alt = ''; el.draggable = false; L.root.insertBefore(el, L.svg); }
      if (el.getAttribute('src') !== piece.data) el.src = piece.data;
      Object.assign(el.style,{ left:`${piece.x/W*100}%`, top:`${piece.y/H*100}%`, width:`${piece.w/W*100}%`, height:`${piece.h/H*100}%`, transform:'' });
    }
    L.root.classList.toggle('is-movable', manual && !active && panel.dataset.aiLocalEraseActive !== 'true');
    L.root.classList.toggle('is-cropping', active);
    paintOutline();
    syncOptions();
  }
  function paintOutline() {
    if (!layer) return;
    const svg = layer.svg; svg.replaceChildren();
    const item = getTarget(), piece = pieces(item).find(p => p.id === selectedPiece && !p.deleted);
    if (piece && !active) {
      const r = doc.createElementNS(SVG_NS,'rect'); r.classList.add('ai-crop-selected');
      for (const [k,v] of Object.entries({x:piece.x,y:piece.y,width:piece.w,height:piece.h})) r.setAttribute(k,v);
      r.setAttribute('vector-effect','non-scaling-stroke'); svg.append(r);
    }
    const points = drag?.kind === 'region' ? drag.points : pending;
    if (active && points?.length > 1) {
      const p = doc.createElementNS(SVG_NS,'path'); p.classList.add('ai-crop-region'); p.setAttribute('vector-effect','non-scaling-stroke');
      p.setAttribute('d',points.map((q,i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join(' ') + 'Z'); svg.append(p);
    }
    paintControls();
  }
  // 그린 영역(pending)의 손잡이(사각형만)·✕ | ✂ 막대. 그리는 중에는 숨긴다.
  function paintControls() {
    if (!layer?.handles) return;
    const show = active && pending && drag?.kind !== 'region';
    const W = layer.img.naturalWidth, H = layer.img.naturalHeight;
    layer.handles.hidden = !(show && shape === 'rect'); layer.bar.hidden = !show;
    if (!show) return;
    const b = boxOf(pending), pct = (v, n) => `${v / n * 100}%`;
    if (shape === 'rect') for (const el of layer.handles.children) {
      const d = el.dataset.cropHandle, fx = d.includes('w') ? 0 : d.includes('e') ? 1 : .5, fy = d.includes('n') ? 0 : d.includes('s') ? 1 : .5;
      el.style.left = pct(b.x + b.w * fx, W); el.style.top = pct(b.y + b.h * fy, H);
    }
    // 막대: 영역 오른쪽 아래 바로 밑, 그림 아래쪽 끝에 가까우면 영역 위로.
    const below = (b.y + b.h) / H < .86;
    layer.bar.style.left = pct(b.x + b.w, W); layer.bar.style.top = pct(below ? b.y + b.h : b.y, H);
    layer.bar.dataset.place = below ? 'below' : 'above';
    for (const b of layer.bar.querySelectorAll('[data-ai-crop-apply],[data-ai-crop-copy]')) if (b.disabled !== splitting) b.disabled = splitting;
  }
  function syncOptions() {
    // 같은 값은 다시 쓰지 않는다(11-28 성능 기준: 작업을 바꿀 때마다 패널 동기화가 더 돌았다).
    if (options.hidden !== !active) options.hidden = !active;
    for (const b of options.querySelectorAll('[data-ai-crop-shape]')) { const v = String(b.dataset.aiCropShape === shape); if (b.getAttribute('aria-pressed') !== v) b.setAttribute('aria-pressed',v); }
    paintControls();
  }
  function open() {
    const item = getTarget(); if (!eligible(item)) { status('이미지 수정본을 선택하면 자를 수 있습니다.','warn'); return; }
    active = true; pending = null; selectedPiece = null; panel.dataset.aiCropActive = 'true';
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change')); render();
  }
  function close() {
    if (!active) return;
    active = false; pending = null; drag = null; delete panel.dataset.aiCropActive;
    panel.dispatchEvent(new CustomEvent('5e:ai-crop-tool-change')); render();
  }
  // 영역을 그림 밖으로 내보내지 않고 옮긴다.
  const moveWithin = (pts, dx, dy, W, H) => { const b = boxOf(pts); dx = Math.max(-b.x, Math.min(W - b.x - b.w, dx)); dy = Math.max(-b.y, Math.min(H - b.y - b.h, dy)); return pts.map(q => ({ x: q.x + dx, y: q.y + dy })); };
  const pointOf = (event,img) => { const r = img.getBoundingClientRect(); return { x:(event.clientX-r.left)/r.width*img.naturalWidth, y:(event.clientY-r.top)/r.height*img.naturalHeight }; };

  // kind: 'cut' 잘라 내기(떼어 낸 자리는 흰색) · 'copy' 복사(그림은 그대로, 같은 조각을 하나 더 만들어 옆에 띄움).
  async function applySplit(kind = 'cut') {
    const item = getTarget(); if (!pending || splitting || !eligible(item)) return;
    const copying = kind === 'copy';
    splitting = true; syncOptions();
    const polygon = pending.map(p => ({...p}));
    try {
      const draft = eraser.getDraft(item), source = draft?.data || await eraser.resolveSource(item);
      const { base: cutBase, piece: cutPiece } = await splitPiece(source, polygon);
      // 복사: 바탕은 그대로, 조각은 조금 비켜 놓아 바로 보이고 끌 수 있게(그림 밖으로는 내보내지 않음).
      let base = cutBase, piece = cutPiece;
      if (copying) {
        base = source;
        const W = layer?.img?.naturalWidth || 0, H = layer?.img?.naturalHeight || 0, off = Math.max(8, Math.round(Math.min(W, H) * .04));
        piece = { ...cutPiece, x: Math.max(0, Math.min(W - cutPiece.w, cutPiece.x + off)), y: Math.max(0, Math.min(H - cutPiece.h, cutPiece.y + off)) };
      }
      // 11-26 사용자: 조각은 그림 층에만 있다 — 영역 안의 라벨도 함께 옮기던 것(시안 v6)은 하지 않는다.
      const labelIds = [];
      const id = `piece-${crypto.randomUUID()}`;
      const ok = await eraser.updateDraft(item,{ data:base, pieces:[...(draft?.pieces || []), { id, ...piece, labelIds }],
        operations:[...(draft?.operations || []), { mode: copying ? 'piece-copy' : 'piece', points:polygon }] }, copying ? '조각을 복사했습니다. 끌어서 옮기세요.' : '조각을 잘라 냈습니다. 끌어서 옮기세요.');
      // 자른 직후에는 조각을 고른 채로 둬 잘린 모양을 확인하게 한다(사용자 11-26). 밖을 누르면 풀린다.
      if (ok) { pending = null; selectedPiece = id; close(); afterSplit(); render(); }
    } catch (error) { status(error.message || (copying ? '조각을 복사하지 못했습니다. 다시 시도하세요.' : '조각을 잘라 내지 못했습니다. 다시 시도하세요.'),'warn'); }
    finally { splitting = false; syncOptions(); }
  }
  async function commitMove(item, id, dx, dy) {
    const draft = eraser.getDraft(item); if (!draft) return;
    const list = draft.pieces.map(p => p.id === id ? { ...p, x:Math.round(p.x+dx), y:Math.round(p.y+dy) } : p);
    await eraser.updateDraft(item,{ pieces:list },'조각을 옮겼습니다.');
    render();
  }
  async function removePiece(item, id) {
    const draft = eraser.getDraft(item); if (!draft) return;
    selectedPiece = null;
    await eraser.updateDraft(item,{ pieces:draft.pieces.filter(p => p.id !== id) },'조각을 지웠습니다.');
    render();
  }
  panel.addEventListener('pointerdown',event => {
    if (event.button !== 0 || splitting) return;
    const item = getTarget(); if (!eligible(item) || panel.dataset.aiResultMode !== 'manual') return;
    const pieceEl = event.target.closest?.('img[data-ai-piece]');
    if (pieceEl && !active && layer?.root.classList.contains('is-movable')) {
      event.preventDefault(); event.stopImmediatePropagation();
      const piece = pieces(item).find(p => p.id === pieceEl.dataset.aiPiece); if (!piece) return;
      selectedPiece = piece.id; paintOutline();
      drag = { kind:'piece', id:piece.id, el:pieceEl, start:pointOf(event,layer.img), dx:0, dy:0, pointerId:event.pointerId };
      try { layer.root.setPointerCapture(event.pointerId); } catch {}
      return;
    }
    if (!active) return;
    if (event.target.closest?.('.ai-crop-bar')) return;// ✕ | ✂ 막대는 누르기를 그대로
    const img = imageOf(item); if (!img || !stageOf(item)?.contains(event.target)) return;
    const p = pointOf(event,img);
    const handle = event.target.closest?.('[data-crop-handle]')?.dataset.cropHandle;
    if (pending && (handle || inside(pending, p))) {
      event.preventDefault(); event.stopImmediatePropagation();
      drag = handle ? { kind:'resize', dir:handle, start:p, box:boxOf(pending), pointerId:event.pointerId } : { kind:'move', start:p, orig:pending.map(q => ({...q})), pointerId:event.pointerId };
      try { stageOf(item).setPointerCapture(event.pointerId); } catch {}
      paintControls(); return;
    }
    if (p.x < 0 || p.y < 0 || p.x > img.naturalWidth || p.y > img.naturalHeight) return;
    event.preventDefault(); event.stopImmediatePropagation();
    pending = null; drag = { kind:'region', start:p, points:[p], pointerId:event.pointerId };
    try { stageOf(item).setPointerCapture(event.pointerId); } catch {}
    paintOutline(); syncOptions();
  },{capture:true,signal});
  panel.addEventListener('pointermove',event => {
    if (!drag || drag.pointerId !== event.pointerId || !layer) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const p = pointOf(event,layer.img);
    if (drag.kind === 'piece') {
      drag.dx = p.x - drag.start.x; drag.dy = p.y - drag.start.y;
      const r = layer.root.getBoundingClientRect();
      drag.el.style.transform = `translate(${drag.dx/layer.img.naturalWidth*r.width}px, ${drag.dy/layer.img.naturalHeight*r.height}px)`;
      const outline = layer.svg.querySelector('.ai-crop-selected'); if (outline) outline.setAttribute('transform',`translate(${drag.dx} ${drag.dy})`);
      return;
    }
    const W = layer.img.naturalWidth, H = layer.img.naturalHeight;
    if (drag.kind === 'move') { pending = moveWithin(drag.orig, p.x - drag.start.x, p.y - drag.start.y, W, H); paintOutline(); return; }
    if (drag.kind === 'resize') {
      const b = drag.box, d = drag.dir, dx = p.x - drag.start.x, dy = p.y - drag.start.y;
      let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
      if (d.includes('w')) x0 += dx; if (d.includes('e')) x1 += dx; if (d.includes('n')) y0 += dy; if (d.includes('s')) y1 += dy;
      x0 = Math.max(0, Math.min(W, x0)); x1 = Math.max(0, Math.min(W, x1)); y0 = Math.max(0, Math.min(H, y0)); y1 = Math.max(0, Math.min(H, y1));
      const r = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.max(3, Math.abs(x1 - x0)), h: Math.max(3, Math.abs(y1 - y0)) };
      pending = rectPoints(r); paintOutline(); return;
    }
    const clamp = (v,max) => Math.max(0,Math.min(max,v)), q = { x:clamp(p.x,layer.img.naturalWidth), y:clamp(p.y,layer.img.naturalHeight) }, a = drag.start;
    drag.points = shape === 'rect' ? [a,{x:q.x,y:a.y},q,{x:a.x,y:q.y}] : [...drag.points, q];
    paintOutline();
  },{capture:true,signal});
  const finish = (event, accept) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    const d = drag; drag = null; event.preventDefault(); event.stopImmediatePropagation();
    if (d.kind === 'piece') {
      if (accept && Math.hypot(d.dx,d.dy) >= 1) void commitMove(getTarget(), d.id, d.dx, d.dy);
      else render();
      return;
    }
    if (d.kind === 'move' || d.kind === 'resize') { if (!accept) pending = d.orig || rectPoints(d.box); paintOutline(); syncOptions(); return; }
    const xs = d.points.map(p => p.x), ys = d.points.map(p => p.y);
    pending = accept && d.points.length >= 3 && Math.max(...xs)-Math.min(...xs) > 2 && Math.max(...ys)-Math.min(...ys) > 2 ? d.points : null;
    paintOutline(); syncOptions();
  };
  // 11-26 사용자: 조각 밖을 누르면 선택 점선을 지운다. 라벨 편집기가 같은 누름을 먼저 가져가도 놓치지 않게 문서 단계에서 본다.
  doc.addEventListener('pointerdown',event => {
    if (selectedPiece && !event.target.closest?.('img[data-ai-piece]')) { selectedPiece = null; paintOutline(); }
  },{capture:true,signal});
  panel.addEventListener('pointerup',event => finish(event,true),{capture:true,signal});
  panel.addEventListener('pointercancel',event => finish(event,false),{capture:true,signal});
  options.addEventListener('click',event => {
    const b = event.target.closest('[data-ai-crop-shape]');
    if (b) { shape = b.dataset.aiCropShape; pending = null; paintOutline(); syncOptions(); }
    if (event.target.closest('[data-ai-crop-apply]')) void applySplit();
  },{signal});
  doc.addEventListener('keydown',event => {
    if (panel.hidden || panel.inert || panel.dataset.aiResultMode !== 'manual' || event.isComposing) return;
    const t = event.target;
    if (t.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')) return;
    if (active && event.key === 'Enter' && pending) { event.preventDefault(); event.stopImmediatePropagation(); void applySplit('cut'); return; }
    // ⌘C 복사 · ⌘X 잘라 내기(그린 영역이 있을 때만 — 없으면 평소 복사·잘라 내기)
    if (active && pending && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && /^Key[CX]$/.test(event.code || '')) {
      event.preventDefault(); event.stopImmediatePropagation(); void applySplit(event.code === 'KeyC' ? 'copy' : 'cut'); return;
    }
    // 1.7.3(시안 8): 그린 영역 — ⌫ 지우기, 방향키 1px(⇧ 10px) 옮기기(라이브러리 자르기와 같은 손버릇).
    if (active && pending && ['Delete','Backspace'].includes(event.key) && !event.metaKey && !event.ctrlKey) { event.preventDefault(); event.stopImmediatePropagation(); pending = null; paintOutline(); syncOptions(); return; }
    const arrow = { ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1] }[event.key];
    if (active && pending && arrow && layer && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault(); event.stopImmediatePropagation();
      const r = layer.root.getBoundingClientRect(), W = layer.img.naturalWidth, H = layer.img.naturalHeight, step = event.shiftKey ? 10 : 1;
      pending = moveWithin(pending, arrow[0] * step * W / Math.max(1, r.width), arrow[1] * step * H / Math.max(1, r.height), W, H); paintOutline(); return;
    }
    if (active && event.key === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); if (pending) { pending = null; paintOutline(); syncOptions(); } else { close(); afterSplit(); } return; }
    if (!active && selectedPiece && ['Delete','Backspace'].includes(event.key) && !event.metaKey && !event.ctrlKey && shortcutKey(event)) {
      event.preventDefault(); event.stopImmediatePropagation(); void removePiece(getTarget(), selectedPiece);
    }
  },{capture:true,signal});
  for (const name of ['5e:ai-edit-draft-change','5e:ai-workbench-geometry-change','5e:ai-candidate-select','5e:ai-local-erase-tool-change']) panel.addEventListener(name,() => win.requestAnimationFrame(render),{signal});
  const observer = new win.MutationObserver(() => render());
  observer.observe(panel,{attributes:true,attributeFilter:['data-ai-result-mode','hidden']});
  signal?.addEventListener('abort',() => { observer.disconnect(); layer?.root.remove(); options.remove(); },{once:true});
  return { open, close, active:() => active, render };
}
