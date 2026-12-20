// 신형 M 치수선의 편집 UI. 설치는 호출자가 담당하며 기존 끝점/몸통 이동은 그대로 둔다.
const NS = 'http://www.w3.org/2000/svg';
const installations = new WeakMap();
const num = (v, fallback = 0) => Number.isFinite(v) ? v : fallback;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const clone = v => JSON.parse(JSON.stringify(v));
const isDimension = o => o?.type === 'line' && o.lineMode === 'lengthArrow' && o.dimVersion === 2;
const defaults = { style: 'solid', before: 2.2, after: 2.2, angle: 0, width: .15, dash: 1, gap: .6 };

function geometry(o) {
  const dx = o.p2.x - o.p1.x, dy = o.p2.y - o.p1.y;
  const length = Math.hypot(dx, dy), ux = length ? dx / length : 1, uy = length ? dy / length : 0;
  const nx = -uy, ny = ux, offset = num(o.dimOffset), bend = num(o.dimBend);
  const point = (t, shift = 0) => ({ x: o.p1.x + dx * t + nx * (offset + 4 * bend * t * (1 - t) + shift), y: o.p1.y + dy * t + ny * (offset + 4 * bend * t * (1 - t) + shift) });
  return { length, ux, uy, nx, ny, point };
}
function extension(o, side) {
  const source = o.dimSync !== false && side === 'dimEnd' ? o.dimStart : o[side];
  return { ...defaults, style: o.dimKind === 'tiny' ? 'dash' : 'solid', ...source };
}
const markPrefix = o => o?.type === 'anglearc' && o.arcVersion === 2 ? 'arcLabel'
  : o?.type === 'line' && o.vectorVersion === 2 && ['arrow','middleArrow','midInward','wavyArrow'].includes(o.lineMode) ? 'vectorLabel' : null;
function handles(o) {
  if (markPrefix(o)) return [{key:'mark',title:'문자 이동 X, Y (mm)'}];
  const g = geometry(o);
  const result = [
    { key: 'offset', title: '치수선 이격 (mm)', ...g.point(.25) },
    { key: 'bend', title: '중앙 휨 (mm)', ...g.point(.5) },
    // 글자 손잡이는 글자 바로 위에 두어 중앙 휨 손잡이와 겹치지 않는다.
    { key: 'text', title: '글자 위치 (선상 비율, 법선 이동 mm)', ...g.point(num(o.dimTextAt, .5) * (o.dimKind === 'chain' ? num(o.dimSplit, .65) : 1), num(o.dimTextShift) - num(o.dimensionLabelSize, 3.4)) },
  ];
  if (o.dimKind === 'chain') result.push({ key: 'split', title: '연속 구간 분할 비율', ...g.point(num(o.dimSplit, .65)) });
  for (const [side, t] of [['dimStart', 0], ['dimEnd', 1]]) {
    const variant = o.dimensionVariant || 'bothBars';
    if (variant === 'basic' || (side === 'dimStart' && variant === 'rightBar') || (side === 'dimEnd' && variant === 'leftBar')) continue;
    const ext = extension(o, side), a = ext.angle * Math.PI / 180;
    const vx = g.nx * Math.cos(a) - g.ny * Math.sin(a), vy = g.nx * Math.sin(a) + g.ny * Math.cos(a), p = g.point(t);
    for (const [part, d] of [['before', -ext.before], ['after', ext.after], ['angle', ext.after + 3]]) {
      result.push({ key: `${side}.${part}`, title: `${side === 'dimStart' ? '시작' : '끝'} 보조선 ${part === 'angle' ? '각도 (도)' : part === 'before' ? '음의 방향 길이 (mm)' : '양의 방향 길이 (mm)'}`, x: p.x + vx * d, y: p.y + vy * d });
    }
  }
  return result;
}
function setExtension(o, side, part, value) {
  o[side] = { ...extension(o, side), [part]: value };
  if (o.dimSync !== false) {
    const other = side === 'dimStart' ? 'dimEnd' : 'dimStart';
    o[other] = { ...extension(o, other), [part]: value };
  }
}
function applyDrag(o, original, key, start, p) {
  if (key === 'mark') {
    const prefix = markPrefix(original);
    for (const axis of ['x','y']) {
      const field = prefix + axis.toUpperCase();
      o[field] = num(original[field]) + p[axis] - start[axis];
    }
    return;
  }
  const g = geometry(original), dx = p.x - start.x, dy = p.y - start.y;
  const normal = dx * g.nx + dy * g.ny;
  if (key === 'offset') o.dimOffset = num(original.dimOffset) + normal;
  else if (key === 'bend') o.dimBend = num(original.dimBend) + normal;
  else if (key === 'split') o.dimSplit = clamp(num(original.dimSplit, .65) + (dx * g.ux + dy * g.uy) / (g.length || 1), .01, .99);
  else if (key === 'text') {
    const span = original.dimKind === 'chain' ? num(original.dimSplit, .65) : 1;
    const t = clamp(num(original.dimTextAt, .5) + (dx * g.ux + dy * g.uy) / (g.length * span || 1), 0, 1);
    const previousT = num(original.dimTextAt, .5) * span, nextT = t * span;
    const oldCurve = 4 * num(original.dimBend) * previousT * (1 - previousT);
    o.dimTextAt = t;
    o.dimTextShift = num(original.dimTextShift) + normal + oldCurve - 4 * num(original.dimBend) * nextT * (1 - nextT);
  } else {
    const [side, part] = key.split('.'), ext = extension(original, side), base = g.point(side === 'dimStart' ? 0 : 1);
    const a = ext.angle * Math.PI / 180, vx = g.nx * Math.cos(a) - g.ny * Math.sin(a), vy = g.nx * Math.sin(a) + g.ny * Math.cos(a);
    if (part === 'angle') {
      const px = p.x - base.x, py = p.y - base.y;
      setExtension(o, side, part, Math.atan2(g.nx * py - g.ny * px, g.nx * px + g.ny * py) * 180 / Math.PI);
    } else setExtension(o, side, part, Math.max(0, ext[part] + (dx * vx + dy * vy) * (part === 'before' ? -1 : 1)));
  }
}

export function installDimensionHandles(state, svg) {
  if (installations.has(svg)) return installations.get(svg);
  const doc = svg.ownerDocument, win = doc.defaultView;
  const layer = doc.createElementNS(NS, 'g');
  layer.dataset.ui = 'dimension-handles';
  layer.setAttribute('data-dimension-handles', '');
  svg.appendChild(layer);
  let drag = null, disposed = false, queued = false, space = false;
  const selected = () => {
    const s = state.get();
    if (s.activeTool !== 'V' || s.targetedId || s.selectedIds?.length !== 1) return null;
    const o = s.objects.find(o => o.id === s.selectedIds[0]);
    return (markPrefix(o) || (isDimension(o) && o.p1 && o.p2)) && !o.locked && !o.positionLocked ? o : null;
  };
  const world = e => {
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    return p.matrixTransform(svg.getScreenCTM().inverse());
  };
  function render() {
    if (disposed) return;
    layer.replaceChildren();
    const o = selected(); if (!o) return;
    svg.appendChild(layer);
    const m = svg.getScreenCTM(), scale = m ? Math.hypot(m.a, m.b) : 1;
    for (const h of handles(o)) {
      if (h.key === 'mark') {
        const label = svg.querySelector(`[data-id="${CSS.escape(o.id)}"] :is([data-vector-label],[data-angle-label])`);
        if (!label?.getScreenCTM() || !m) continue;
        const center = svg.createSVGPoint().matrixTransform(label.getScreenCTM()).matrixTransform(m.inverse());
        h.x = center.x; h.y = center.y - num(o.labelSize,3.4)*.65 - 6/scale;
      }
      if (h.key === 'text') {
        const owner = [...svg.querySelectorAll('[data-id]')].find(el => el.dataset.id === o.id && el.querySelector('[data-dimension-part="label"]'));
        const label = owner?.querySelector('[data-dimension-part="label"]');
        if (label?.getScreenCTM()) {
          const origin = svg.createSVGPoint();
          const p = origin.matrixTransform(label.getScreenCTM()).matrixTransform(svg.getScreenCTM().inverse());
          const g = geometry(o), d = num(o.dimensionLabelSize, 3.4);
          h.x = p.x - g.nx * d; h.y = p.y - g.ny * d;
        }
      }
      const c = doc.createElementNS(NS, 'circle');
      c.setAttribute('cx', h.x); c.setAttribute('cy', h.y); c.setAttribute('r', 4 / (scale || 1));
      c.setAttribute('fill', h.key === 'text' ? '#fff4ce' : 'white'); c.setAttribute('stroke', '#2671c9');
      c.setAttribute('stroke-width', '1'); c.setAttribute('vector-effect', 'non-scaling-stroke');
      c.style.cursor = 'move'; c.dataset.dimensionHandle = h.key; c.dataset.id = o.id;
      const title = doc.createElementNS(NS, 'title'); title.textContent = `${h.title} · 드래그 / 더블클릭 수치 입력`;
      c.appendChild(title); layer.appendChild(c);
    }
  }
  function schedule() {
    if (queued) return; queued = true;
    queueMicrotask(() => { queued = false; render(); });
  }
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  function edit(o, key) {
    const h = handles(o).find(h => h.key === key); if (!h) return;
    if (key === 'mark') {
      const input = doc.querySelector('[data-physics-field="'+markPrefix(o)+'X"]');
      input?.focus(); input?.select(); return;
    }
    const fields = { offset: 'dimOffset', bend: 'dimBend', split: 'dimSplit' };
    const [side, part] = key.split('.');
    const current = key === 'text' ? `${num(o.dimTextAt, .5)}, ${num(o.dimTextShift)}` : fields[key] ? num(o[fields[key]], key === 'split' ? .65 : 0) : extension(o, side)[part];
    const answer = win.prompt(h.title, String(current)); if (answer === null || !answer.trim()) return;
    const values = answer.split(',').map(s => s.trim() === '' ? NaN : Number(s));
    if (values.length !== (key === 'text' ? 2 : 1) || !values.every(Number.isFinite)) return;
    const next = clone(o), v = values[0];
    if (key === 'text') { next.dimTextAt = clamp(v, 0, 1); next.dimTextShift = values[1]; }
    else if (fields[key]) next[fields[key]] = key === 'split' ? clamp(v, .01, .99) : v;
    else setExtension(next, side, part, part === 'angle' ? v : Math.max(0, v));
    if (JSON.stringify(next) === JSON.stringify(o)) return;
    state.update(s => { const live = s.objects.find(x => x.id === o.id); if (!live) return; s.undoStack.push(clone(s.objects)); s.redoStack = []; Object.assign(live, next); });
  }
  function down(e) {
    const key = e.target.closest?.('[data-dimension-handle]')?.dataset.dimensionHandle;
    if (!key || e.button !== 0 || space) return;
    const o = selected(); if (!o) return;
    stop(e);
    // SVG는 갱신마다 바뀌므로 dblclick 대신 두 번째 mousedown을 받는다.
    if (e.detail >= 2) { edit(o, key); return; }
    drag = { id: o.id, key, original: clone(o), snapshot: clone(state.get().objects), start: world(e), clientX: e.clientX, clientY: e.clientY, moved: false };
  }
  function move(e) {
    if (!drag) return; stop(e);
    if (!drag.moved && Math.hypot(e.clientX - drag.clientX, e.clientY - drag.clientY) < 2) return;
    drag.moved = true; const p = world(e);
    state.update(s => { const o = s.objects.find(o => o.id === drag.id); if ((isDimension(o) || markPrefix(o)) && !o.locked && !o.positionLocked) applyDrag(o, drag.original, drag.key, drag.start, p); });
  }
  function finish(e) {
    if (!drag) return;
    if (e?.type === 'mouseup') move(e);
    const done = drag; drag = null;
    const live = state.get().objects.find(o => o.id === done.id);
    if (done.moved && live && JSON.stringify(live) !== JSON.stringify(done.original)) state.update(s => { s.undoStack.push(done.snapshot); s.redoStack = []; });
  }
  function keydown(e) { if (e.code === 'Space') space = true; }
  function keyup(e) { if (e.code === 'Space') space = false; }
  function blur() { space = false; finish(); }
  const unsubscribe = state.subscribe(schedule);
  svg.addEventListener('mousedown', down, true);
  win.addEventListener('mousemove', move, true); win.addEventListener('mouseup', finish, true);
  win.addEventListener('blur', blur); win.addEventListener('keydown', keydown, true); win.addEventListener('keyup', keyup, true);
  win.addEventListener('resize', schedule);
  function dispose() {
    finish(); disposed = true; if (typeof unsubscribe === 'function') unsubscribe();
    svg.removeEventListener('mousedown', down, true); win.removeEventListener('mousemove', move, true); win.removeEventListener('mouseup', finish, true);
    win.removeEventListener('blur', blur); win.removeEventListener('keydown', keydown, true); win.removeEventListener('keyup', keyup, true); win.removeEventListener('resize', schedule);
    layer.remove(); installations.delete(svg);
  }
  installations.set(svg, dispose); render(); return dispose;
}
