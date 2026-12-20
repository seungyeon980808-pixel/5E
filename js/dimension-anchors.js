// 신형 치수선과 벡터를 연결한다. 앵커는 객체 bbox의 비율이며 모든 좌표는 mm다.
const installed = new WeakMap();
const canAttach = o => o?.type === 'line' && ((o.lineMode === 'lengthArrow' && o.dimVersion === 2)
  || (o.vectorVersion === 2 && ['arrow','middleArrow','midInward','wavyArrow'].includes(o.lineMode)));
const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const same = (a, b) => point(a) && point(b) && Math.hypot(a.x - b.x, a.y - b.y) < 1e-8;

function box(o) {
  if ([o.x, o.y, o.w, o.h].every(Number.isFinite)) return { x: o.x, y: o.y, w: o.w, h: o.h, rotation: o.rotation || 0 };
  if (point(o) && Number.isFinite(o.radius)) return { x: o.x-o.radius, y: o.y-o.radius, w: 2*o.radius, h: 2*o.radius };
  const pts = (o.p1 && o.p2 ? [o.p1, o.p2] : o.points || []).filter(point);
  if (!pts.length) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs)-Math.min(...xs), h: Math.max(...ys)-Math.min(...ys) };
}

function at(b, a) {
  if (!b || !a || !Number.isFinite(a.rx) || !Number.isFinite(a.ry) || a.rx < 0 || a.rx > 1 || a.ry < 0 || a.ry > 1) return null;
  const x = (a.rx-.5)*b.w, y = (a.ry-.5)*b.h, angle = (b.rotation || 0)*Math.PI/180;
  return { x: b.x+b.w/2+x*Math.cos(angle)-y*Math.sin(angle), y: b.y+b.h/2+x*Math.sin(angle)+y*Math.cos(angle) };
}

export function nearestMarkTarget(s, o, p, svg) {
  if (!point(p)) return null;
  const width = svg?.getBoundingClientRect?.().width;
  let distance = width > 0 && s.viewBox?.w > 0 ? 10*s.viewBox.w/width : 2;
  let best = null;
  for (const target of s.objects) {
    if (target.id === o.id || canAttach(target) || target.hidden || s.layers?.some(l => l.id === target.layerId && l.visible === false)) continue;
    const b = box(target);
    for (const rx of [0, .5, 1]) for (const ry of [0, .5, 1]) {
      const anchor = { id: target.id, rx, ry }, q = at(b, anchor);
      if (!q) continue;
      const d = Math.hypot(q.x-p.x, q.y-p.y);
      if (d <= distance) { distance = d; best = { anchor, p: q }; }
    }
  }
  return best;
}

/** Alt+생성/끝점 이동: 모서리·변 중앙·중심(화면 10px 이내)에 연결.
 * 반환값 connect(id, 1|2), detach(id, 1|2), dispose()는 명시적 버튼에서도 사용 가능.
 * 속성 패널은 dimAnchor1/2를 삭제하면 된다. 대상 삭제 시 현재 측정점을 보존한다.
 */
export function installDimensionAnchors(state, svg) {
  if (installed.has(state)) return installed.get(state);
  const original = state.update;
  const win = svg?.ownerDocument?.defaultView;
  let gesture = false, alt = false;
  function down(e) { if (e.button === 0) { gesture = true; alt = e.altKey; } }
  function move(e) { if (gesture) alt = e.altKey; }
  function up(e) { move(e); queueMicrotask(() => { gesture = false; alt = false; }); }
  function cancel() { gesture = false; alt = false; }
  svg?.addEventListener('mousedown', down, true);
  win?.addEventListener('mousemove', move, true);
  win?.addEventListener('mouseup', up, true);
  win?.addEventListener('blur', cancel);

  const nearest = (s,o,p) => nearestMarkTarget(s,o,p,svg);

  function wrapped(updater, change) {
    return original.call(state, s => {
      // Most pointer updates have no connected dimensions. Avoid copying
      // every object's geometry, especially large paths, on that hot path.
      const linking = gesture && alt;
      const before = new Map(), attached = new Set();
      for (const o of s.objects) {
        if (!canAttach(o) || !(linking || o.dimAnchor1 || o.dimAnchor2)) continue;
        before.set(o.id, { p1: {...o.p1}, p2: {...o.p2} });
        if (o.dimAnchor1) attached.add(o.dimAnchor1.id);
        if (o.dimAnchor2) attached.add(o.dimAnchor2.id);
      }
      if (!linking && !before.size && !s.objects.some(canAttach)) return updater(s);
      if (attached.size) for (const o of s.objects) {
        if (attached.has(o.id)) before.set(o.id, { b: box(o) });
      }
      const page = s.activePageId, pages = s.pages, undo = s.undoStack?.length || 0;
      const redoStack = s.redoStack, redo = redoStack?.length || 0;
      updater(s);
      // 이력·페이지 복원은 저장된 앵커와 좌표를 그대로 되돌린다.
      if (page !== s.activePageId || pages !== s.pages || (s.undoStack?.length || 0) < undo || s.redoStack === redoStack && (s.redoStack?.length || 0) < redo) return;
      const targets = new Map(s.objects.map(o => [o.id, o]));
      for (const o of s.objects) {
        if (!canAttach(o)) continue;
        const old = before.get(o.id);
        for (const n of [1, 2]) {
          const key = `dimAnchor${n}`, pk = `p${n}`, a = o[key];
          const moved = !!old && !same(old[pk], o[pk]);
          if (a) {
            const target = targets.get(a.id);
            const q = target && target !== o && !canAttach(target) ? at(box(target), a) : null;
            const previous = at(before.get(a.id)?.b, a);
            if (!q || moved && same(previous, q) && !same(o[pk], q)) delete o[key];
            else o[pk] = q;
          }
          if (gesture && alt && (!old || moved) && !(o.vectorVersion === 2 && !old && n === 2)) {
            const hit = nearest(s, o, o[pk]);
            if (hit) { o[key] = hit.anchor; o[pk] = hit.p; }
          }
        }
      }
    }, change);
  }
  state.update = wrapped;
  function edit(id, n, detach) {
    if (n !== 1 && n !== 2) return false;
    const s = state.get(), o = s.objects.find(o => o.id === id);
    if (!canAttach(o) || o.locked) return false;
    const key = `dimAnchor${n}`, hit = !detach && nearest(s, o, o[`p${n}`]);
    if (detach ? !o[key] : !hit) return false;
    // 버튼도 기존 전체 객체 스냅샷 규약을 따른다.
    original.call(state, next => {
      next.undoStack.push(JSON.parse(JSON.stringify(next.objects)));
      next.redoStack = [];
      if (detach) delete o[key];
      else { o[key] = hit.anchor; o[`p${n}`] = hit.p; }
    });
    return true;
  }
  const api = {
    connect: (id, n) => edit(id, n, false),
    detach: (id, n) => edit(id, n, true),
    dispose() {
      if (state.update === wrapped) state.update = original;
      svg?.removeEventListener('mousedown', down, true);
      win?.removeEventListener('mousemove', move, true);
      win?.removeEventListener('mouseup', up, true);
      win?.removeEventListener('blur', cancel);
      installed.delete(state);
    },
  };
  installed.set(state, api);
  return api;
}
