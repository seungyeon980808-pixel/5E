// 12-07 시안(남은시안 8번): 여러 장 원본은 따로 뜨는 「원본 자유 배치」 창 없이 원본 칸(「연결된 전체 원본」) 위에서 바로 고친다.
// 그림을 누르면 고름(파란 테두리 + 네 모서리 손잡이), 끌어 옮기기, 모서리로 크기(비율 고정),
// 방향키 1점·⇧ 10점, ⌘↑↓ 크기 ±5%(⇧⌘ ±20%), ⌘클릭 여러 장, Tab 다음 그림.
// 바뀐 배치는 「5e:ai-composition-layout-change」로 알린다 — 받는 곳(ai-panel.js)이 배치를 「직접」으로 바꾸고 다시 합친다.
// 배치 단위는 원본 픽셀(합친 미리보기의 sourceRects ÷ scale)이라 AI에 보내는 그림 화질이 줄지 않는다.
import { getMultiPlace } from './ai-multi-place.js?v=1.7.0-four-session-integration';

const KEY_HINT = '끌어 옮기기 · 모서리로 크기 · 방향키 1점(⇧ 10점) · ⌘↑↓ 크기 · ⌘클릭 여러 장 · Tab 다음 그림';
const MIN_EDGE = 12;

export function attachCompositionInPane({ card, panel, signal, isBusy = () => false, isMac = true }) {
  const stage = card.querySelector('.ai-preview-stage');
  const image = stage?.querySelector(':scope > img');
  if (!stage || !image) return null;
  const layer = document.createElement('div');
  layer.className = 'ai-composition-layer';
  layer.hidden = true;
  stage.append(layer);
  const hint = document.createElement('p');
  hint.className = 'ai-composition-hint';
  hint.textContent = isMac ? KEY_HINT : KEY_HINT.replaceAll('⌘', 'Ctrl+').replaceAll('⇧', 'Shift+');
  hint.hidden = true;
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'ai-composition-reset';
  reset.dataset.aiCompositionReset = '';
  reset.textContent = '자동 배치로 되돌리기';
  reset.hidden = true;
  card.append(hint, reset);

  let rects = [];          // {sourceId, x, y, width, height} — 원본 픽셀 단위
  let bounds = { width: 1, height: 1 };
  let items = new Map();   // sourceId → element
  let selected = new Set();
  let movedOnce = false;
  let commitTimer = 0;
  let previewing = false;

  const emit = () => {
    clearTimeout(commitTimer);
    commitTimer = 0;
    const minX = Math.min(...rects.map(rect => rect.x));
    const minY = Math.min(...rects.map(rect => rect.y));
    const placements = rects.map(rect => ({ sourceId: rect.sourceId, x: rect.x - minX, y: rect.y - minY, width: rect.width, height: rect.height }));
    // 원본 칸은 그림들을 감싸는 크기로 맞춘다(캔버스 비율 고르기 없음).
    const width = Math.max(...placements.map(rect => rect.x + rect.width));
    const height = Math.max(...placements.map(rect => rect.y + rect.height));
    panel.dispatchEvent(new CustomEvent('5e:ai-composition-layout-change', { detail: { layout: { width, height, placements } } }));
  };
  const commitSoon = () => { clearTimeout(commitTimer); commitTimer = setTimeout(emit, 260); };

  const place = () => {
    // 합친 그림이 놓인 자리에 층을 겹친다(확대·맞춤이 바뀌면 다시).
    layer.style.left = `${image.offsetLeft}px`;
    layer.style.top = `${image.offsetTop}px`;
    layer.style.width = `${image.offsetWidth}px`;
    layer.style.height = `${image.offsetHeight}px`;
    for (const rect of rects) {
      const item = items.get(rect.sourceId);
      if (!item) continue;
      item.style.left = `${rect.x / bounds.width * 100}%`;
      item.style.top = `${rect.y / bounds.height * 100}%`;
      item.style.width = `${rect.width / bounds.width * 100}%`;
      item.style.height = `${rect.height / bounds.height * 100}%`;
      item.classList.toggle('is-selected', selected.has(rect.sourceId));
      item.setAttribute('aria-selected', String(selected.has(rect.sourceId)));
    }
  };
  // 12-07 밤(사용자 「실시간으로 안 되고 버벅인다」): 끌기 시작할 때마다 합친 그림을 숨기고 낱장을 처음 보여 주면
  // 큰 원본을 그 자리에서 풀어 멈칫했다 — 여러 장일 때는 늘 낱장을 그려 두고(미리 풀어 둠), 합친 그림은 크기 맞춤에만 쓴다.
  // 옮기는 동안(is-composition-dragging)은 칸 밖으로 나가도 잘리지 않게 한다.
  const startPreview = () => { if (previewing) return; previewing = true; card.classList.add('is-composition-dragging'); };
  const endPreview = () => { previewing = false; card.classList.remove('is-composition-dragging'); };

  const pxToUnits = () => bounds.width / Math.max(1, layer.clientWidth || image.offsetWidth || 1);
  const select = (ids, { focus = true } = {}) => {
    selected = new Set(ids);
    if (selected.size && !movedOnce) hint.hidden = false;
    place();
    if (focus) items.get([...selected].at(-1))?.focus({ preventScroll: true });
  };
  const markMoved = () => {
    startPreview();
    if (!movedOnce) { movedOnce = true; hint.hidden = true; }
  };
  const rectOf = id => rects.find(rect => rect.sourceId === id);
  const scaleSelected = factor => {
    for (const id of selected) {
      const rect = rectOf(id);
      if (!rect) continue;
      const cx = rect.x + rect.width / 2;
      const cy = rect.y + rect.height / 2;
      const ratio = rect.height / rect.width;
      const width = Math.max(MIN_EDGE, rect.width * factor);
      rect.width = width; rect.height = width * ratio;
      rect.x = cx - width / 2; rect.y = cy - rect.height / 2;
    }
  };

  layer.addEventListener('pointerdown', event => {
    if (event.button !== 0 || isBusy()) return;
    const item = event.target.closest?.('.ai-composition-item');
    if (!item) { if (selected.size) select([], { focus: false }); return; }
    event.preventDefault();
    event.stopPropagation();
    const id = item.dataset.sourceId;
    if (event.metaKey || event.ctrlKey) {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id); else next.add(id);
      select([...next]);
      return;
    }
    if (!selected.has(id)) select([id]); else item.focus({ preventScroll: true });
    const corner = event.target.dataset.corner || '';
    const startX = event.clientX;
    const startY = event.clientY;
    const units = pxToUnits();
    const start = new Map(rects.map(rect => [rect.sourceId, { ...rect }]));
    let moved = false;
    layer.setPointerCapture(event.pointerId);
    const move = moveEvent => {
      const dx = (moveEvent.clientX - startX) * units;
      const dy = (moveEvent.clientY - startY) * units;
      if (!moved && Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 3) return;
      if (!moved) { moved = true; markMoved(); }
      if (corner) {
        // 모서리: 맞은편 모서리를 고정하고 비율을 지킨 채 크기를 바꾼다(고른 그림 하나).
        const from = start.get(id);
        const rect = rectOf(id);
        const signX = corner.includes('e') ? 1 : -1;
        const signY = corner.includes('s') ? 1 : -1;
        const ratio = from.height / from.width;
        const grow = Math.max(signX * dx, signY * dy / ratio);
        const width = Math.max(MIN_EDGE, from.width + grow);
        rect.width = width; rect.height = width * ratio;
        rect.x = signX > 0 ? from.x : from.x + from.width - width;
        rect.y = signY > 0 ? from.y : from.y + from.height - rect.height;
      } else {
        for (const sid of selected) {
          const from = start.get(sid);
          const rect = rectOf(sid);
          if (from && rect) { rect.x = from.x + dx; rect.y = from.y + dy; }
        }
      }
      place();
    };
    const up = () => {
      layer.removeEventListener('pointermove', move);
      layer.removeEventListener('pointerup', up);
      layer.removeEventListener('pointercancel', up);
      if (moved) emit();
    };
    layer.addEventListener('pointermove', move);
    layer.addEventListener('pointerup', up);
    layer.addEventListener('pointercancel', up);
  }, { signal });

  layer.addEventListener('keydown', event => {
    if (isBusy() || event.isComposing) return;
    const mod = event.metaKey || event.ctrlKey;
    if (event.key === 'Tab') {
      if (!rects.length) return;
      event.preventDefault();
      const order = rects.map(rect => rect.sourceId);
      const at = order.indexOf([...selected].at(-1));
      const next = order[(at + (event.shiftKey ? -1 : 1) + order.length) % order.length];
      select([next]);
      return;
    }
    if (event.key === 'Escape' && selected.size) { event.preventDefault(); event.stopPropagation(); select([], { focus: false }); return; }
    if (!selected.size || !event.key.startsWith('Arrow')) return;
    if (mod && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
    event.preventDefault();
    event.stopPropagation();
    if (mod) {
      const step = event.shiftKey ? 0.2 : 0.05;
      scaleSelected(event.key === 'ArrowUp' ? 1 + step : 1 - step);
    } else {
      const distance = (event.shiftKey ? 10 : 1) * pxToUnits();
      const dx = event.key === 'ArrowLeft' ? -distance : event.key === 'ArrowRight' ? distance : 0;
      const dy = event.key === 'ArrowUp' ? -distance : event.key === 'ArrowDown' ? distance : 0;
      for (const id of selected) { const rect = rectOf(id); if (rect) { rect.x += dx; rect.y += dy; } }
    }
    markMoved();
    place();
    commitSoon();
  }, { signal });

  reset.addEventListener('click', () => {
    if (isBusy()) return;
    const saved = getMultiPlace(); panel.dispatchEvent(new CustomEvent('5e:ai-composition-orientation-change', { detail: { orientation: `row${saved === 'ask' ? 2 : saved}` } }));
  }, { signal });

  // 배치 고르기에서 「직접」을 골랐을 때: 지금 보이는 배치를 그대로 직접 배치로 삼는다.
  panel.addEventListener('5e:ai-composition-request-layout', () => { if (card.isConnected && rects.length > 1) emit(); }, { signal });

  const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(() => place()) : null;
  resizeObserver?.observe(image);
  signal?.addEventListener('abort', () => { resizeObserver?.disconnect(); clearTimeout(commitTimer); });

  return {
    // 합친 그림을 새로 받았을 때: 낱장 자리·원본 주소·배치 방식.
    update({ result, sources = [], orientation = 'horizontal' }) {
      if (commitTimer) return; // 아직 보내지 않은 방향키 이동이 있으면 그 결과를 기다린다.
      const scale = Number(result?.scale) || 1;
      const sourceById = new Map(sources.map(source => [source.id, source.dataUrl]));
      rects = (result?.sourceRects || []).map(rect => ({ sourceId: rect.sourceId, x: rect.x / scale, y: rect.y / scale, width: rect.width / scale, height: rect.height / scale }));
      bounds = { width: (Number(result?.width) || 1) / scale, height: (Number(result?.height) || 1) / scale };
      const keep = new Set(rects.map(rect => rect.sourceId));
      for (const [id, element] of items) if (!keep.has(id)) { element.remove(); items.delete(id); }
      for (const rect of rects) {
        let item = items.get(rect.sourceId);
        if (!item) {
          item = document.createElement('div');
          item.className = 'ai-composition-item';
          item.dataset.sourceId = rect.sourceId;
          item.tabIndex = 0;
          item.setAttribute('role', 'option');
          const picture = document.createElement('img');
          picture.alt = '';
          picture.draggable = false;
          item.append(picture);
          for (const corner of ['nw', 'ne', 'sw', 'se']) {
            const handle = document.createElement('span');
            handle.className = 'ai-composition-handle';
            handle.dataset.corner = corner;
            item.append(handle);
          }
          items.set(rect.sourceId, item);
        }
        const picture = item.querySelector('img');
        const src = sourceById.get(rect.sourceId) || '';
        if (picture.getAttribute('src') !== src) { picture.src = src; picture.decode?.().catch(() => {}); }
        if (item.parentElement !== layer) layer.append(item); // 이미 있으면 옮기지 않는다 — 옮기면 포커스가 풀려 방향키가 다른 곳으로 간다.

      }
      layer.setAttribute('role', 'listbox');
      layer.setAttribute('aria-label', '원본 배치 — 그림을 골라 옮기기');
      layer.setAttribute('aria-multiselectable', 'true');
      selected = new Set([...selected].filter(id => keep.has(id)));
      layer.hidden = rects.length < 2;
      card.classList.toggle('is-composition-live', rects.length > 1);
      reset.hidden = orientation !== 'free' || rects.length < 2;
      const hadFocus = layer.contains(document.activeElement) || document.activeElement === document.body;
      endPreview();
      requestAnimationFrame(() => { place(); if (hadFocus && selected.size && !layer.hidden) items.get([...selected].at(-1))?.focus({ preventScroll: true }); });
    },
    place,
    // ⌘A: 원본 칸 그림 모두 고르기(층이 보일 때만). 골랐으면 true.
    selectAll() {
      if (layer.hidden || rects.length < 2 || !layer.getClientRects().length) return false;
      select(rects.map(rect => rect.sourceId));
      return true;
    },
    hide() { layer.hidden = true; reset.hidden = true; hint.hidden = true; card.classList.remove('is-composition-live'); },
  };
}
