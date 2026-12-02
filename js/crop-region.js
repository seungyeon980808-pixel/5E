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

const SVG_NS = 'http://www.w3.org/2000/svg';
const DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MAG_KEY = '5e.crop.magnifier';
const SHAPE_KEY = '5e.crop.shape';
const IS_MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');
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
  try { l.href = new URL('../css/crop-region.css?v=1.7.3-1203', import.meta.url).href; } catch { l.href = '/css/crop-region.css?v=1.7.3-1203'; }
  doc.head.append(l);
}

export function createCropRegion({ host, size, formatSize = (w, h) => `${Math.round(w)} × ${Math.round(h)}`, actions = [], onAction = () => false,
  onExit = () => {}, onChange = () => {}, onShape = () => {}, magnifier = null, shapes = ['rect', 'free'], shapesInBar = true, sizeEditor = null, barLabel = '자르기 영역', signal } = {}) {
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

  const unitPerPx = () => { const r = host.getBoundingClientRect(); return { x: size().w / (r.width || 1), y: size().h / (r.height || 1) }; };
  const toLocal = event => { const r = host.getBoundingClientRect(), s = size(); return { x: clamp((event.clientX - r.left) / (r.width || 1) * s.w, 0, s.w), y: clamp((event.clientY - r.top) / (r.height || 1) * s.h, 0, s.h) }; };
  const regionBox = () => region ? (region.shape === 'free' ? boxOf(region.points) : region.rect) : null;
  const pct = (v, total) => `${(v / total) * 100}%`;
  function syncShapes() { bar.querySelectorAll('[data-crop-shape]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cropShape === shape))); }
  function syncMag() { const b = bar.querySelector('[data-crop-mag]'); if (b) b.setAttribute('aria-pressed', String(cropMagnifierOn())); }
  function paint() {
    const s = size(), box = regionBox();
    svg.setAttribute('viewBox', `0 0 ${s.w} ${s.h}`);
    root.classList.toggle('has-region', !!box && box.w > 0 && box.h > 0);
    if (!box || !(box.w > 0 && box.h > 0)) { if (editing) endEdit(); dim.setAttribute('d', ''); outline.setAttribute('d', ''); handles.hidden = true; label.hidden = true; bar.classList.add('is-empty'); positionBar(null); return; }
    const shapePath = region.shape === 'free' ? `M${region.points.map(p => `${p.x} ${p.y}`).join('L')}Z` : `M${box.x} ${box.y}h${box.w}v${box.h}h${-box.w}Z`;
    dim.setAttribute('d', `M0 0H${s.w}V${s.h}H0Z${shapePath}`);
    outline.setAttribute('d', shapePath);
    const drawing = gesture?.kind === 'draw';
    handles.hidden = region.shape !== 'rect' || drawing;
    for (const h of handles.children) {
      const d = h.dataset.cropHandle, x = d.includes('w') ? box.x : d.includes('e') ? box.x + box.w : box.x + box.w / 2, y = d.includes('n') ? box.y : d.includes('s') ? box.y + box.h : box.y + box.h / 2;
      h.style.left = pct(x, s.w); h.style.top = pct(y, s.h);
    }
    label.hidden = false; labelText.textContent = formatSize(box.w, box.h); syncEditInputs(box);
    label.style.left = pct(box.x, s.w); label.style.top = pct(box.y, s.h);
    bar.classList.toggle('is-empty', false);
    positionBar(drawing ? null : box);
  }
  function positionBar(box) {
    bar.hidden = !box;
    if (!box) return;
    const s = size(), hr = host.getBoundingClientRect(), barH = bar.offsetHeight || 34;
    // 화면 크기 설정(body zoom)이 걸려 있으면 화면 px와 CSS px가 다르다 — 자리는 CSS px로 잡는다.
    const hostW = host.offsetWidth || hr.width, hostH = host.offsetHeight || hr.height, zoom = hr.width / (hostW || 1) || 1;
    const bottomPx = (box.y + box.h) / s.h * hostH, topPx = box.y / s.h * hostH;
    // F183: 보이는 칸 기준으로 자리를 정한다 — host(캔버스)가 보이는 칸(무대)보다 길면 호스트 맨 아래가 아니라 무대 바닥에서 판단한다.
    let limit = hostH + 40, floor = 0;
    for (let el = host.parentElement; el && el !== doc.documentElement; el = el.parentElement) {
      const o = win.getComputedStyle(el).overflowY;
      if (o === 'visible') continue;
      const cr = el.getBoundingClientRect();
      limit = Math.min(limit, (cr.bottom - hr.top) / zoom); floor = Math.max(floor, (cr.top - hr.top) / zoom);
    }
    const below = bottomPx + 8 + barH <= limit;// 밑이 모자라면 위로
    bar.style.left = pct(box.x, s.w);
    const wanted = below ? bottomPx + 8 : topPx - barH - 8;
    bar.style.top = `${Math.max(floor + 4, Math.min(wanted, limit - barH - 4), 0)}px`;
    // 오른쪽 끝을 넘으면 왼쪽으로 당긴다
    requestAnimationFrame(() => { const br = bar.getBoundingClientRect(); const over = br.right - Math.max(hr.right, win.innerWidth - 8); if (over > 0) bar.style.left = `${box.x / s.w * hostW - over / zoom}px`; });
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
    const r = region.rect, cur = sizeEditor.toInput(r), next = sizeEditor.fromInput(which === 'w' ? val : cur.w, which === 'h' ? val : cur.h, r), s0 = size();
    set({ shape: 'rect', rect: { x: r.x, y: r.y, w: clamp(next.w, 1, Math.max(1, s0.w - r.x)), h: clamp(next.h, 1, Math.max(1, s0.h - r.y)) } });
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
    const s0 = size(); const x0 = clamp(x, 0, s0.w), y0 = clamp(y, 0, s0.h);
    return { x: x0, y: y0, w: Math.max(0, Math.min(w - (x0 - x), s0.w - x0)), h: Math.max(0, Math.min(h - (y0 - y), s0.h - y0)) };
  }
  host.addEventListener('pointerdown', event => {
    if (!enabled || event.button !== 0 || event.target.closest('.crop-region-bar') || event.target.closest('.crop-region-size[data-editable]')) return;
    const p = toLocal(event), box = regionBox(), handle = event.target.closest('[data-crop-handle]')?.dataset.cropHandle;
    event.preventDefault(); event.stopPropagation();
    try { host.setPointerCapture(event.pointerId); } catch { }
    if (handle && region?.shape === 'rect') gesture = { kind: 'resize', dir: handle, start: p, rect: { ...region.rect }, aspect: region.rect.w / (region.rect.h || 1) };
    else if (box && (region.shape === 'free' ? insidePoly(region.points, p) : (p.x >= box.x && p.x <= box.x + box.w && p.y >= box.y && p.y <= box.y + box.h))) gesture = { kind: 'move', start: p, region: structuredClone(region) };
    else { gesture = { kind: 'draw', start: p, points: [p] }; set(shape === 'free' ? { shape: 'free', points: [p, p] } : { shape: 'rect', rect: { x: p.x, y: p.y, w: 0, h: 0 } }); }
  }, { signal });
  host.addEventListener('pointermove', event => {
    if (!gesture) return;
    const p = toLocal(event), s = size();
    if (gesture.kind === 'draw') {
      if (shape === 'free') { gesture.points.push(p); set({ shape: 'free', points: gesture.points.slice() }); }
      else set({ shape: 'rect', rect: normRect(gesture.start, p, { square: event.shiftKey, center: event.altKey }) });
    } else if (gesture.kind === 'move') {
      const dx = p.x - gesture.start.x, dy = p.y - gesture.start.y, r0 = gesture.region;
      const b = r0.shape === 'free' ? boxOf(r0.points) : r0.rect;
      const mx = clamp(dx, -b.x, s.w - b.x - b.w), my = clamp(dy, -b.y, s.h - b.y - b.h);
      set(r0.shape === 'free' ? { shape: 'free', points: r0.points.map(q => ({ x: q.x + mx, y: q.y + my })) } : { shape: 'rect', rect: { ...r0.rect, x: r0.rect.x + mx, y: r0.rect.y + my } });
    } else if (gesture.kind === 'resize') {
      const r = { ...gesture.rect }, d = gesture.dir;
      let x1 = r.x, y1 = r.y, x2 = r.x + r.w, y2 = r.y + r.h;
      if (event.altKey) { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; if (d.includes('w') || d.includes('e')) { const hw = Math.abs(p.x - cx); x1 = cx - hw; x2 = cx + hw; } if (d.includes('n') || d.includes('s')) { const hh = Math.abs(p.y - cy); y1 = cy - hh; y2 = cy + hh; } }
      else { if (d.includes('w')) x1 = p.x; if (d.includes('e')) x2 = p.x; if (d.includes('n')) y1 = p.y; if (d.includes('s')) y2 = p.y; }
      let nx = Math.min(x1, x2), ny = Math.min(y1, y2), nw = Math.abs(x2 - x1), nh = Math.abs(y2 - y1);
      if (event.shiftKey && d.length === 2) { const a = gesture.aspect; if (nw / a > nh) nh = nw / a; else nw = nh * a; if (d.includes('w')) nx = x2 - nw; if (d.includes('n')) ny = y2 - nh; }
      nx = clamp(nx, 0, s.w); ny = clamp(ny, 0, s.h); nw = Math.min(nw, s.w - nx); nh = Math.min(nh, s.h - ny);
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
  host.addEventListener('pointerup', end, { signal });
  host.addEventListener('pointercancel', end, { signal });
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
    const snapshot = structuredClone(region);
    const done = await onAction(id, snapshot);
    if (done) set(null);
  }
  function setShape(next) { if (!shapes.includes(next)) return; shape = next; storage.set(SHAPE_KEY, next); syncShapes(); onShape(shape); }
  function clear() { set(null); }
  // 키보드: 이 부품이 켜져 있을 때만(글을 쓰는 중이면 받지 않는다).
  const typing = t => !!t?.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]),textarea,select,[contenteditable="true"],[contenteditable=""]');
  doc.addEventListener('keydown', event => {
    if (!enabled || event.isComposing || typing(event.target) || !host.isConnected || !host.getClientRects().length) return;
    const mod = IS_MAC ? event.metaKey : event.ctrlKey;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (region) clear(); else onExit(); return; }
    if (event.key === 'Tab' && shapes.length > 1 && !mod && !event.altKey) { event.preventDefault(); event.stopPropagation(); setShape(shapes[(shapes.indexOf(shape) + 1) % shapes.length]); return; }
    if (!region) return;
    if (event.key === 'Enter') { const primary = actions.find(a => a.primary) || actions[0]; if (primary) { event.preventDefault(); event.stopPropagation(); void run(primary.id); } return; }
    if (mod && !event.altKey && (event.key === 'c' || event.key === 'C' || event.code === 'KeyC')) { const copy = actions.find(a => a.id === 'copy'); if (copy) { event.preventDefault(); event.stopPropagation(); void run('copy'); } return; }
    if (!mod && !event.altKey && (event.key === 'Backspace' || event.key === 'Delete')) { const erase = actions.find(a => a.id === 'erase'); if (erase) { event.preventDefault(); event.stopPropagation(); void run('erase'); } return; }
    if (mod && !event.altKey && (event.code === 'KeyX')) { const cut = actions.find(a => a.id === 'cut'); if (cut) { event.preventDefault(); event.stopPropagation(); void run('cut'); } return; }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }, a = arrows[event.key];
    if (!a) return;
    event.preventDefault(); event.stopPropagation();
    const u = unitPerPx(), k = event.shiftKey ? 10 : 1, s = size(), dx = a[0] * k * u.x, dy = a[1] * k * u.y;
    if (mod && region.shape === 'rect') {
      const r = region.rect; set({ shape: 'rect', rect: { ...r, w: clamp(r.w + dx, u.x * 4, s.w - r.x), h: clamp(r.h + dy, u.y * 4, s.h - r.y) } });
    } else {
      const b = regionBox(), mx = clamp(dx, -b.x, s.w - b.x - b.w), my = clamp(dy, -b.y, s.h - b.y - b.h);
      set(region.shape === 'free' ? { shape: 'free', points: region.points.map(q => ({ x: q.x + mx, y: q.y + my })) } : { shape: 'rect', rect: { ...region.rect, x: region.rect.x + mx, y: region.rect.y + my } });
    }
  }, { capture: true, signal });
  // F183: 보이는 칸을 스크롤하면 막대 자리를 다시 잡는다(무대 바닥 기준).
  doc.addEventListener('scroll', () => { const box = regionBox(); if (box && !gesture && !bar.hidden) positionBar(box); }, { capture: true, passive: true, signal });
  const ro = new (win.ResizeObserver || class { observe() { } disconnect() { } })(() => paint());
  ro.observe(host); signal?.addEventListener('abort', () => { ro.disconnect(); root.remove(); }, { once: true });
  syncShapes(); syncMag(); paint();
  return {
    get region() { return region; }, set region(next) { set(next); },
    get shape() { return shape; }, setShape, clear, paint,
    setEnabled(on) { enabled = !!on; root.hidden = !on; if (!on) gesture = null; },
    destroy() { ro.disconnect(); root.remove(); },
    element: root,
  };
}
