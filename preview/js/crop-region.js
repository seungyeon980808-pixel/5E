// 1.7.3 시안 23(사용자 12-01 「모든 자르기를 통일」): 어디서 자르든 같은 손동작.
//   1. 끌면 영역만 생긴다 — 바로 잘리지 않는다.
//   2. 손잡이 8개로 크기, 안쪽을 끌어 위치를 고친다. 밖에서 끌면 새 영역. ⇧ 끌기 = 비율 고정, ⌥ 끌기 = 가운데 기준.
//      방향키 = 이동(⇧ 10배), ⌘/Ctrl+방향키 = 크기(오른쪽·아래 변, ⇧ 10배). Tab = 사각형 ↔ 자유형.
//   3. 영역 아래 막대에서 끝낸다: [✂ 자르기 ↩] [⧉ 복사 ⌘C] [✕ 취소 Esc] — 화면마다 주 단추만 다르다(라이브러리는 복사가 주 단추, 자르기 없음).
//      Enter = 주 단추, Esc 한 번 = 영역만 버림, 영역이 없을 때 한 번 더 = 나가기(onExit).
//   영역 밖은 옅게 어둡게, 영역 위에 크기. 확대경은 막대 끝 단추로 켜고 끈다(고른 것을 기억, 처음은 끔).
// 쓰는 곳: 5E_image 자르기(E), AI 결과 그림 편집 자르기, 라이브러리 자르기 창.
//
// host: 자를 대상(그림·쪽) 위를 정확히 덮는 요소. 이 부품이 그 안에 그린다(host는 position이 static이 아니어야 한다).
// size: {w, h} — 대상의 단위 크기(그림이면 화소, 쪽이면 0~1 등). 영역은 이 단위로 돌려준다.
// formatSize(w, h) → 영역 위 크기 글(예: 「42.3 × 28.0 mm」).
// actions: [{id, label, key, icon, primary}] — 막대 단추. key 표시는 '↩'·'⌘C' 같은 글.
// onAction(id, region) — region = {shape:'rect'|'free', rect:{x,y,w,h}, points?:[{x,y}]}(대상 단위). true를 돌려주면 영역을 지운다.
// onExit() — 영역이 없을 때 Esc. magnifier(on) — 확대경 켜기·끄기(없으면 단추를 숨김).
// allowOutside(12-07, AI 결과 그림 자르기만): 영역을 대상(host) 밖, surface 요소 안까지 그리고 옮길 수 있다.
//   누르기도 surface 어디서나 받는다(그림 밖에서 시작). 크기 글은 대상과 겹친 크기, 단추(onAction)에는 겹친 부분만 넘기고,
//   겹친 데가 없으면 막대 단추를 막는다. 끄면(기본) 예전처럼 대상 안으로만.

import { IS_MAC } from './platform.js?v=1.7.0-four-session-integration';// 단축키 기준(맥/윈도우 설정)은 platform.js 하나를 따른다(밤샘 F011)

const SVG_NS = 'http://www.w3.org/2000/svg';
const DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MAG_KEY = '5e.crop.magnifier';
const SHAPE_KEY = '5e.crop.shape';
const ICON = {
  cut: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.6 7.6 20 18M8.6 16.4 20 6"/></svg>',
  copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  cancel: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  add: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  erase: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  mag: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M10.5 8v5M8 10.5h5"/></svg>',
};
const storage = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch { } } };
export const cropMagnifierOn = () => storage.get(MAG_KEY) === '1';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const boxOf = pts => { const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys); return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y }; };
const insidePoly = (pts, p) => { let hit = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const a = pts[i], b = pts[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit; } return hit; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function ensureCss(doc) {
  if (doc.querySelector('link[data-crop-region-css]')) return;
  const l = doc.createElement('link'); l.rel = 'stylesheet'; l.dataset.cropRegionCss = '';
  try { l.href = new URL('../css/crop-region.css?v=1.7.3-1207', import.meta.url).href; } catch { l.href = '/preview/css/crop-region.css?v=1.7.3-1207'; }
  doc.head.append(l);
}

export function createCropRegion({ host, size, formatSize = (w, h) => `${Math.round(w)} × ${Math.round(h)}`, actions = [], onAction = () => false,
  onExit = () => {}, onChange = () => {}, onShape = () => {}, magnifier = null, shapes = ['rect', 'free'], shapesInBar = true, sizeEditor = null, barLabel = '자르기 영역', allowOutside = false, surface = null, signal } = {}) {
  const doc = host.ownerDocument, win = doc.defaultView;
  ensureCss(doc);
  let shape = shapes.includes(storage.get(SHAPE_KEY)) ? storage.get(SHAPE_KEY) : shapes[0];
  let region = null, gesture = null, enabled = true;
  const root = doc.createElement('div'); root.className = 'crop-region'; root.dataset.cropRegion = '';
  const svg = doc.createElementNS(SVG_NS, 'svg'); svg.classList.add('crop-region-svg'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('preserveAspectRatio', 'none');
  const dim = doc.createElementNS(SVG_NS, 'path'); dim.classList.add('crop-region-dim'); dim.setAttribute('fill-rule', 'evenodd');
  const outline = doc.createElementNS(SVG_NS, 'path'); outline.classList.add('crop-region-outline'); outline.setAttribute('vector-effect', 'non-scaling-stroke');
  svg.append(dim, outline);
  const handles = doc.createElement('div'); handles.className = 'crop-region-handles';
  handles.innerHTML = DIRS.map(d => `<span class="crop-region-handle" data-crop-handle="${d}"></span>`).join('');
  const label = doc.createElement('div'); label.className = 'crop-region-size';
  const labelText = doc.createElement('span'); labelText.className = 'crop-region-size-text'; label.append(labelText);
  // sizeEditor — 크기 글을 눌러 숫자로 영역 크기를 입력한다(내보내기·한글 영역 등 mm 단위 화면). { toInput(rect) → {w,h}, fromInput(w, h, rect) → {w,h}(대상 단위), unit }
  if (sizeEditor) { label.dataset.editable = ''; label.title = '눌러서 숫자로 크기 입력'; label.setAttribute('role', 'button'); label.tabIndex = 0; }
  let editing = false;
  const bar = doc.createElement('div'); bar.className = 'crop-region-bar'; bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', barLabel);
  const modKey = IS_MAC ? '⌘' : 'Ctrl+';
  // shapesInBar:false — 모양 고르기를 막대 대신 다른 곳(5E_image는 오른쪽 속성 패널)에 둔다. Tab은 그대로.
  const modeHtml = shapes.length > 1 && shapesInBar ? `<span class="crop-region-modes" role="group" aria-label="모양 (Tab)">${shapes.map(s => `<button type="button" data-crop-shape="${s}" aria-pressed="false" title="${s === 'rect' ? '사각형' : '자유형'} (Tab)">${s === 'rect' ? '사각형' : '자유형'}</button>`).join('')}</span><span class="crop-region-sep"></span>` : '';
  // 12-01 사용자 「심플하게 — 단축키 보이기가 아니면 아이콘만」: 막대는 아이콘만. 이름은 마우스를 올리면(title), 키는 「단축키 늘 보이기」·⌘를 누르는 동안만(ui-kbd-hint).
  bar.innerHTML = modeHtml + actions.map(a => `<button type="button" class="crop-region-btn${a.primary ? ' is-primary' : ''}${a.text ? ' is-text' : ''}" data-crop-action="${esc(a.id)}" aria-label="${esc(a.label)}" title="${esc(a.label)}${a.key ? ` (${esc(a.key.replace('⌘', modKey))})` : ''}">${ICON[a.icon] || ''}<span class="crop-region-name">${esc(a.label)}</span>${a.key ? `<kbd class="${a.text ? 'crop-region-key' : 'ui-kbd-hint'}">${esc(a.key.replace('⌘', modKey))}</kbd>` : ''}</button>`).join('')
    + `<button type="button" class="crop-region-btn is-cancel" data-crop-cancel aria-label="취소" title="취소 (Esc)">${ICON.cancel}<span class="crop-region-name">취소</span><kbd class="ui-kbd-hint">Esc</kbd></button>`
    + (magnifier ? `<span class="crop-region-sep"></span><button type="button" class="crop-region-mag" data-crop-mag aria-pressed="false" title="확대경 켜기·끄기">${ICON.mag}</button>` : '');
  root.append(svg, handles, label, bar);
  if (win.getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(root);
  // 누르기를 받는 곳: allowOutside면 surface(그림 칸 전체), 아니면 host.
  const area = allowOutside && surface ? surface : host;
  if (area !== host) root.classList.add('is-outside-ok');

  const unitPerPx = () => { const r = host.getBoundingClientRect(); return { x: size().w / (r.width || 1), y: size().h / (r.height || 1) }; };
  // 영역이 갈 수 있는 범위(대상 단위). 기본은 대상 안(0~w, 0~h), allowOutside면 surface가 덮는 만큼.
  function limits() {
    const s = size();
    if (area === host) return { x0: 0, y0: 0, x1: s.w, y1: s.h };
    const r = host.getBoundingClientRect(), q = area.getBoundingClientRect(), kx = s.w / (r.width || 1), ky = s.h / (r.height || 1);
    return { x0: Math.min(0, (q.left - r.left) * kx), y0: Math.min(0, (q.top - r.top) * ky), x1: Math.max(s.w, (q.right - r.left) * kx), y1: Math.max(s.h, (q.bottom - r.top) * ky) };
  }
  const toLocal = event => { const r = host.getBoundingClientRect(), s = size(), L = limits(); return { x: clamp((event.clientX - r.left) / (r.width || 1) * s.w, L.x0, L.x1), y: clamp((event.clientY - r.top) / (r.height || 1) * s.h, L.y0, L.y1) }; };
  const regionBox = () => region ? (region.shape === 'free' ? boxOf(region.points) : region.rect) : null;
  // 영역 상자와 대상이 겹친 부분(대상 단위). 겹치지 않으면 w·h가 0.
  const overlapOf = box => {
    const s = size(), x = Math.max(0, box.x), y = Math.max(0, box.y), w = Math.min(s.w, box.x + box.w) - x, h = Math.min(s.h, box.y + box.h) - y;
    return w > 0 && h > 0 ? { x, y, w, h } : { x, y, w: 0, h: 0 };
  };
  const pct = (v, total) => `${(v / total) * 100}%`;
  function syncShapes() { bar.querySelectorAll('[data-crop-shape]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cropShape === shape))); }
  function syncMag() { const b = bar.querySelector('[data-crop-mag]'); if (b) b.setAttribute('aria-pressed', String(cropMagnifierOn())); }
  function paint() {
    const s = size(), box = regionBox();
    svg.setAttribute('viewBox', `0 0 ${s.w} ${s.h}`);
    root.classList.toggle('has-region', !!box && box.w > 0 && box.h > 0);
    if (!box || !(box.w > 0 && box.h > 0)) { if (editing) endEdit(); dim.setAttribute('d', ''); outline.setAttribute('d', ''); handles.hidden = true; label.hidden = true; bar.classList.add('is-empty'); positionBar(null); return; }
    const shapePath = region.shape === 'free' ? `M${region.points.map(p => `${p.x} ${p.y}`).join('L')}Z` : `M${box.x} ${box.y}h${box.w}v${box.h}h${-box.w}Z`;
    // 그림 밖으로 나간 상자: 어둡게 하는 것은 그림 위만, 구멍은 겹친 부분만(밖으로 나간 부분이 거꾸로 칠해지지 않게).
    const lap = overlapOf(box), holeOk = lap.w > 0 && lap.h > 0;
    const hole = region.shape === 'rect' && area !== host ? (holeOk ? `M${lap.x} ${lap.y}h${lap.w}v${lap.h}h${-lap.w}Z` : '') : shapePath;
    dim.setAttribute('d', `M0 0H${s.w}V${s.h}H0Z${hole}`);
    if (area !== host) bar.querySelectorAll('[data-crop-action]').forEach(b => { if (b.disabled === holeOk) b.disabled = !holeOk; });
    outline.setAttribute('d', shapePath);
    const drawing = gesture?.kind === 'draw';
    handles.hidden = region.shape !== 'rect' || drawing;
    for (const h of handles.children) {
      const d = h.dataset.cropHandle, x = d.includes('w') ? box.x : d.includes('e') ? box.x + box.w : box.x + box.w / 2, y = d.includes('n') ? box.y : d.includes('s') ? box.y + box.h : box.y + box.h / 2;
      h.style.left = pct(x, s.w); h.style.top = pct(y, s.h);
    }
    label.hidden = false; labelText.textContent = area !== host ? formatSize(lap.w, lap.h) : formatSize(box.w, box.h); syncEditInputs(box);
    label.style.left = pct(box.x, s.w); label.style.top = pct(box.y, s.h);
    bar.classList.toggle('is-empty', false);
    positionBar(drawing ? null : box);
  }
  function positionBar(box) {
    bar.hidden = !box;
    if (!box) return;
    const s = size(), hr = host.getBoundingClientRect(), barH = bar.offsetHeight || 34, barW = bar.offsetWidth || 0;
    // 화면 크기 설정(body zoom)이 걸려 있으면 화면 px와 CSS px가 다르다 — 자리는 CSS px로 잡는다.
    const hostW = host.offsetWidth || hr.width, hostH = host.offsetHeight || hr.height, zoom = hr.width / (hostW || 1) || 1;
    // 1.7.3 F117·F118: 막대는 「보이는 칸」(결과 카드, 없으면 창) 안에만 둔다 — 그림이 칸보다 크거나 칸 가운데에 있어도 잘리거나 오른쪽 칸 밑으로 가지 않게.
    // 보이는 칸 = 창 ∩ 위로 올라가며 만나는 잘라 보이는 칸(overflow가 숨김·스크롤인 조상)들.
    const vis = { l: 0, t: 0, r: win.innerWidth, b: win.innerHeight };
    for (let el = host.parentElement, n = 0; el && el !== doc.body && n < 8; el = el.parentElement, n++) {
      const cs = win.getComputedStyle(el);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const q = el.getBoundingClientRect();
      vis.l = Math.max(vis.l, q.left); vis.t = Math.max(vis.t, q.top); vis.r = Math.min(vis.r, q.right); vis.b = Math.min(vis.b, q.bottom);
    }
    const lx = x => (x - hr.left) / zoom, ly = y => (y - hr.top) / zoom, M = 4;
    const visL = lx(vis.l) + M, visR = lx(vis.r) - M, visT = ly(vis.t) + M, visB = ly(vis.b) - M;
    const bx = box.x / s.w * hostW, bxr = (box.x + box.w) / s.w * hostW, top = box.y / s.h * hostH, bottom = (box.y + box.h) / s.h * hostH;
    // 세로: 밑 → 위 → 상자 안쪽 아래
    let y;
    if (bottom + 8 + barH <= visB) y = bottom + 8;
    else if (top - 8 - barH >= visT) y = top - 8 - barH;
    else y = clamp(bottom - barH - 6, visT, Math.max(visT, visB - barH));
    // 가로: 상자 왼쪽에 붙이고, 오른쪽이 모자라면 뒤집어 상자 오른쪽에 붙인 뒤 보이는 칸 안으로 당긴다
    let x = bx;
    if (x + barW > visR) x = bxr - barW;
    x = clamp(x, visL, Math.max(visL, visR - barW));
    bar.style.left = `${x}px`; bar.style.top = `${y}px`;
  }
  const set = next => { region = next; paint(); onChange(region); };
  // ── 크기 글 눌러 숫자 입력(sizeEditor가 있을 때) ──
  let editW = null, editH = null;
  const fmtNum = v => (Math.round(v * 10) / 10).toFixed(1);
  function syncEditInputs(box) {
    if (!editing || !editW || !box || region?.shape !== 'rect') return;
    const v = sizeEditor.toInput(box);
    if (doc.activeElement !== editW) editW.value = fmtNum(v.w);
    if (doc.activeElement !== editH) editH.value = fmtNum(v.h);
  }
  function applyTyped(which) {
    if (!region || region.shape !== 'rect') return;
    const val = parseFloat((which === 'w' ? editW : editH).value.trim());
    if (!isFinite(val) || val <= 0) return;
    const r = region.rect, cur = sizeEditor.toInput(r), next = sizeEditor.fromInput(which === 'w' ? val : cur.w, which === 'h' ? val : cur.h, r), L = limits();
    set({ shape: 'rect', rect: { x: r.x, y: r.y, w: clamp(next.w, 1, Math.max(1, L.x1 - r.x)), h: clamp(next.h, 1, Math.max(1, L.y1 - r.y)) } });
  }
  function startEdit() {
    if (!sizeEditor || editing || !region || region.shape !== 'rect') return;
    editing = true; label.classList.add('is-editing');
    const mk = () => { const i = doc.createElement('input'); i.type = 'text'; i.inputMode = 'decimal'; i.className = 'capture-size-input'; return i; };
    editW = mk(); editH = mk();
    const x = doc.createElement('span'); x.textContent = ' × '; const u = doc.createElement('span'); u.textContent = ` ${sizeEditor.unit || ''}`;
    label.replaceChildren(editW, x, editH, u);
    syncEditInputs(region.rect);
    for (const [inp, which] of [[editW, 'w'], [editH, 'h']]) {
      inp.addEventListener('focus', () => inp.select());
      inp.addEventListener('input', () => applyTyped(which));
      inp.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); endEdit(); }
      });
      inp.addEventListener('blur', () => setTimeout(() => { if (editing && !label.contains(doc.activeElement)) endEdit(); }, 0));
    }
    editW.focus();
  }
  function endEdit() {
    if (!editing) return;
    editing = false; editW = editH = null; label.classList.remove('is-editing');
    label.replaceChildren(labelText);
    const box = regionBox(); if (box) labelText.textContent = formatSize(box.w, box.h);
  }
  label.addEventListener('pointerdown', event => event.stopPropagation(), { signal });
  label.addEventListener('click', event => { if (sizeEditor && !editing && !event.target.closest('input')) startEdit(); }, { signal });
  label.addEventListener('keydown', event => { if (sizeEditor && !editing && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); event.stopPropagation(); startEdit(); } }, { signal });

  function normRect(a, b, { square = false, center = false } = {}) {
    let w = b.x - a.x, h = b.y - a.y;
    if (square) { const side = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * side; h = Math.sign(h || 1) * side; }
    let x, y;
    if (center) { x = a.x - Math.abs(w); y = a.y - Math.abs(h); w = Math.abs(w) * 2; h = Math.abs(h) * 2; }
    else { x = Math.min(a.x, a.x + w); y = Math.min(a.y, a.y + h); w = Math.abs(w); h = Math.abs(h); }
    const L = limits(); const x0 = clamp(x, L.x0, L.x1), y0 = clamp(y, L.y0, L.y1);
    return { x: x0, y: y0, w: Math.max(0, Math.min(w - (x0 - x), L.x1 - x0)), h: Math.max(0, Math.min(h - (y0 - y), L.y1 - y0)) };
  }
  area.addEventListener('pointerdown', event => {
    if (!enabled || event.button !== 0 || event.target.closest('.crop-region-bar') || event.target.closest('.crop-region-size[data-editable]')) return;
    // 그림 칸 전체에서 받을 때: 칸 안의 단추·입력 칸은 제 일을 하게 둔다.
    if (area !== host && !host.contains(event.target) && event.target.closest('button,a,input,select,textarea,label,[role="button"],[contenteditable]:not([contenteditable="false"])')) return;
    const p = toLocal(event), box = regionBox(), handle = event.target.closest('[data-crop-handle]')?.dataset.cropHandle;
    event.preventDefault(); event.stopPropagation();
    try { area.setPointerCapture(event.pointerId); } catch { }
    if (handle && region?.shape === 'rect') gesture = { kind: 'resize', dir: handle, start: p, rect: { ...region.rect }, aspect: region.rect.w / (region.rect.h || 1) };
    else if (box && (region.shape === 'free' ? insidePoly(region.points, p) : (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h))) gesture = { kind: 'move', start: p, region: structuredClone(region) };
    else { gesture = { kind: 'draw', start: p, points: [p] }; set(shape === 'free' ? { shape: 'free', points: [p, p] } : { shape: 'rect', rect: { x: p.x, y: p.y, w: 0, h: 0 } }); }
  }, { signal });
  area.addEventListener('pointermove', event => {
    if (!gesture) return;
    const p = toLocal(event), L = limits();
    if (gesture.kind === 'draw') {
      if (shape === 'free') { gesture.points.push(p); set({ shape: 'free', points: gesture.points.slice() }); }
      else set({ shape: 'rect', rect: normRect(gesture.start, p, { square: event.shiftKey, center: event.altKey }) });
    } else if (gesture.kind === 'move') {
      const dx = p.x - gesture.start.x, dy = p.y - gesture.start.y, r0 = gesture.region;
      const b = r0.shape === 'free' ? boxOf(r0.points) : r0.rect;
      const mx = clamp(dx, L.x0 - b.x, L.x1 - b.x - b.w), my = clamp(dy, L.y0 - b.y, L.y1 - b.y - b.h);
      set(r0.shape === 'free' ? { shape: 'free', points: r0.points.map(q => ({ x: q.x + mx, y: q.y + my })) } : { shape: 'rect', rect: { ...r0.rect, x: r0.rect.x + mx, y: r0.rect.y + my } });
    } else if (gesture.kind === 'resize') {
      const r = { ...gesture.rect }, d = gesture.dir;
      let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
      if (event.altKey) { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; if (d.includes('w') || d.includes('e')) { const hw = Math.abs(p.x - cx); x1 = cx - hw; x2 = cx + hw; } if (d.includes('n') || d.includes('s')) { const hh = Math.abs(p.y - cy); y1 = cy - hh; y2 = cy + hh; } }
      else { if (d.includes('w')) x1 = p.x; if (d.includes('e')) x2 = p.x; if (d.includes('n')) y1 = p.y; if (d.includes('s')) y2 = p.y; }
      let nx = Math.min(x1, x2), ny = Math.min(y1, y2), nw = Math.abs(x2 - x1), nh = Math.abs(y2 - y1);
      if (event.shiftKey && d.length === 2) { const a = gesture.aspect; if (nw / a > nh) nh = nw / a; else nw = nh * a; if (d.includes('w')) nx = x2 - nw; if (d.includes('n')) ny = y2 - nh; }
      nx = clamp(nx, L.x0, L.x1); ny = clamp(ny, L.y0, L.y1); nw = Math.min(nw, L.x1 - nx); nh = Math.min(nh, L.y1 - ny);
      set({ shape: 'rect', rect: { x: nx, y: ny, w: nw, h: nh } });
    }
  }, { signal });
  const end = () => {
    if (!gesture) return;
    const was = gesture; gesture = null;
    const box = regionBox(), u = unitPerPx();
    // 너무 작은 영역(화면 4px 아래)은 버린다 — 클릭 한 번이 빈 영역을 만들지 않게.
    if (was.kind === 'draw' && (!box || box.w < 4 * u.x || box.h < 4 * u.y)) { set(was.region || null); return; }
    paint();
  };
  area.addEventListener('pointerup', end, { signal });
  area.addEventListener('pointercancel', end, { signal });
  bar.addEventListener('pointerdown', event => event.stopPropagation(), { signal });
  bar.addEventListener('click', event => {
    const shapeBtn = event.target.closest('[data-crop-shape]');
    if (shapeBtn) { setShape(shapeBtn.dataset.cropShape); return; }
    if (event.target.closest('[data-crop-cancel]')) { clear(); return; }
    if (event.target.closest('[data-crop-mag]')) { const on = !cropMagnifierOn(); storage.set(MAG_KEY, on ? '1' : '0'); syncMag(); magnifier?.(on); return; }
    const act = event.target.closest('[data-crop-action]'); if (act) void run(act.dataset.cropAction);
  }, { signal });
  async function run(id) {
    if (!region) return;
    const box = regionBox(); if (!box || box.w <= 0 || box.h <= 0) return;
    let snapshot = structuredClone(region);
    // 그림 밖으로 나간 상자: 겹친 부분만 넘긴다. 겹친 데가 없으면 아무것도 하지 않는다.
    if (area !== host) {
      const lap = overlapOf(box);
      if (!(lap.w > 0 && lap.h > 0)) return;
      if (snapshot.shape === 'rect') snapshot = { shape: 'rect', rect: lap };
    }
    const done = await onAction(id, snapshot);
    if (done) set(null);
  }
  function setShape(next) { if (!shapes.includes(next)) return; shape = next; storage.set(SHAPE_KEY, next); syncShapes(); onShape(shape); }
  function clear() { gesture = null; set(null); }
  // 키보드: 이 부품이 켜져 있을 때만(글을 쓰는 중이면 받지 않는다).
  const typing = t => !!t?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]),textarea,select,[contenteditable="true"],[contenteditable=""]');
  doc.addEventListener('keydown', event => {
    if (!enabled || event.isComposing || typing(event.target) || !host.isConnected || !host.getClientRects().length) return;
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (region) clear(); else onExit(); return; }
    if (event.key === 'Tab' && shapes.length > 1 && !mod && !event.altKey) { event.preventDefault(); event.stopPropagation(); setShape(shapes[(shapes.indexOf(shape) + 1) % shapes.length]); return; }
    // 상자가 없을 때 Delete·⌘X는 아무 일도 하지 않는다 — 막지 않으면 편집기가 고른 그림 통째로 지우거나 잘라 낸다(밤샘 F006).
    if (!region) {
      if ((!mod && !event.altKey && (event.key === 'Backspace' || event.key === 'Delete')) || (mod && !event.altKey && event.code === 'KeyX')) { event.preventDefault(); event.stopPropagation(); }
      return;
    }
    if (event.key === 'Enter') { const primary = actions.find(a => a.primary) || actions[0]; if (primary) { event.preventDefault(); event.stopPropagation(); void run(primary.id); } return; }
    if (mod && !event.altKey && (event.key === 'c' || event.key === 'C' || event.code === 'KeyC')) { const copy = actions.find(a => a.id === 'copy'); if (copy) { event.preventDefault(); event.stopPropagation(); void run('copy'); } return; }
    if (!mod && !event.altKey && (event.key === 'Backspace' || event.key === 'Delete')) { const erase = actions.find(a => a.id === 'erase'); if (erase) { event.preventDefault(); event.stopPropagation(); void run('erase'); } return; }
    if (mod && !event.altKey && (event.code === 'KeyX')) {
      // ⌘X = 상자 안만 잘라내기(주 단추 「잘라내기」와 같다). 단추 id는 화면마다 'cut'·'cutout'으로 달랐다. 잘라낼 단추가 없는 화면(라이브러리)도 그림 통째로 새지 않게 삼킨다.
      const cut = actions.find(a => a.id === 'cutout') || actions.find(a => a.id === 'cut');
      event.preventDefault(); event.stopPropagation(); if (cut) void run(cut.id); return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, a = arrows[event.key];
    if (!a) return;
    event.preventDefault(); event.stopPropagation();
    const u = unitPerPx(), k = event.shiftKey ? 10 : 1, L = limits(), dx = a[0] * k * u.x, dy = a[1] * k * u.y;
    if (mod && region.shape === 'rect') {
      const r = region.rect; set({ shape: 'rect', rect: { ...r, w: clamp(r.w + dx, u.x * 4, L.x1 - r.x), h: clamp(r.h + dy, u.y * 4, L.y1 - r.y) } });
    } else {
      const b = regionBox(), mx = clamp(dx, L.x0 - b.x, L.x1 - b.x - b.w), my = clamp(dy, L.y0 - b.y, L.y1 - b.y - b.h);
      set(region.shape === 'free' ? { shape: 'free', points: region.points.map(q => ({ x: q.x + mx, y: q.y + my })) } : { shape: 'rect', rect: { ...region.rect, x: region.rect.x + mx, y: region.rect.y + my } });
    }
  }, { capture: true, signal });
  // F183: 보이는 칸을 스크롤하면 막대 자리를 다시 잡는다(무대 바닥 기준).
  doc.addEventListener('scroll', () => { const box = regionBox(); if (box && !gesture && !bar.hidden) positionBar(box); }, { capture: true, passive: true, signal });
  const ro = new (win.ResizeObserver || class { observe() { } disconnect() { } })(() => paint());
  ro.observe(host); signal?.addEventListener('abort', () => { ro.disconnect(); root.remove(); if (area !== host) area.classList.remove('crop-region-surface'); }, { once: true });
  if (area !== host) area.classList.add('crop-region-surface');
  syncShapes(); syncMag(); paint();
  return {
    get region() { return region; }, set region(next) { set(next); },
    get shape() { return shape; }, setShape, clear, paint,
    setEnabled(on) { enabled = !!on; root.hidden = !on; if (!on) gesture = null; if (area !== host) area.classList.toggle('crop-region-surface', enabled); },
    destroy() { ro.disconnect(); root.remove(); if (area !== host) area.classList.remove('crop-region-surface'); },
    element: root,
  };
}
