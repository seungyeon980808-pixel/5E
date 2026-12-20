// 1.7.3(사용자 12-01) AI 결과 그림 편집 자르기의 순수 계산(DOM 없음 — Node 단위 검사).
//   · 화소 나누기: 자르는 선이 막은 화소를 빼고 4방향으로 이어진 덩어리를 센다(labelRegions), 선 자리 화소는 옆 덩어리에 붙인다(growLabels).
//   · 지연 자르기 표시(mark): {id, shape:'box'|'line'|'polyline'|'free', points(돌리기 전 좌표), angle(도), closed?(닫힌 꺾은선)} — 옮기기·크기·돌리기.
//   좌표는 모두 그림 화소다.

export const CUT_SHAPE_IDS = ['box', 'line', 'polyline', 'free'];
export const prevCutShape = shape => CUT_SHAPE_IDS[(CUT_SHAPE_IDS.indexOf(shape) + CUT_SHAPE_IDS.length - 1) % CUT_SHAPE_IDS.length];
export const nextCutShape = shape => CUT_SHAPE_IDS[(CUT_SHAPE_IDS.indexOf(shape) + 1) % CUT_SHAPE_IDS.length];

export const bboxOf = pts => {
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
};
export const rectPoints = r => [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
export function rotatePoint(p, c, deg) {
  if (!deg) return { x: p.x, y: p.y };
  const a = deg * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

// 자유곡선의 끝이 시작점 가까이(tol 안) 돌아오면 닫힌 모양으로 본다 → 안쪽을 조각으로 떼어 낸다.
export function isClosedPath(points, tol) {
  if (!Array.isArray(points) || points.length < 4) return false;
  const a = points[0], b = points[points.length - 1], box = bboxOf(points);
  return Math.hypot(a.x - b.x, a.y - b.y) <= tol && box.w > tol && box.h > tol;
}

// 열린 선의 끝이 그림 가장자리에서 snap 안이면 가장자리 밖까지 늘인다(그림 위에서만 그리기 시작할 수 있어서).
// 그림 밖에 있는 끝은 그대로 둔다(밖으로 나간 선은 이미 가장자리를 지난다).
export function extendToEdges(points, W, H, snap) {
  if (!Array.isArray(points) || points.length < 2) return points || [];
  const out = points.map(p => ({ x: p.x, y: p.y }));
  const push = p => {
    if (p.x < 0 || p.y < 0 || p.x > W || p.y > H) return null;
    const d = [[p.x, { x: -2, y: p.y }], [W - p.x, { x: W + 2, y: p.y }], [p.y, { x: p.x, y: -2 }], [H - p.y, { x: p.x, y: H + 2 }]].sort((a, b) => a[0] - b[0])[0];
    return d[0] <= snap ? d[1] : null;
  };
  const head = push(out[0]), tail = push(out[out.length - 1]);
  if (head) out.unshift(head);
  if (tail) out.push(tail);
  return out;
}

// blocked(0/1, w*h) 밖의 화소를 4방향으로 이어진 덩어리로 나눈다. labels[i] = 1..count, 막힌 화소는 0.
export function labelRegions(blocked, w, h) {
  const n = w * h, labels = new Int32Array(n), stack = new Int32Array(n);
  let count = 0;
  for (let s = 0; s < n; s++) {
    if (blocked[s] || labels[s]) continue;
    count++; let top = 0; stack[top++] = s; labels[s] = count;
    while (top) {
      const i = stack[--top], x = i % w;
      if (x > 0 && !blocked[i - 1] && !labels[i - 1]) { labels[i - 1] = count; stack[top++] = i - 1; }
      if (x < w - 1 && !blocked[i + 1] && !labels[i + 1]) { labels[i + 1] = count; stack[top++] = i + 1; }
      if (i >= w && !blocked[i - w] && !labels[i - w]) { labels[i - w] = count; stack[top++] = i - w; }
      if (i < n - w && !blocked[i + w] && !labels[i + w]) { labels[i + w] = count; stack[top++] = i + w; }
    }
  }
  return { labels, count };
}
// 선 자리(막힌 화소)를 옆 덩어리에 붙인다 — 자른 자국에 흰 틈이 생기지 않게. passes번 넓혀 간다.
export function growLabels(labels, w, h, passes = 3) {
  const n = w * h;
  for (let k = 0; k < passes; k++) {
    const prev = labels.slice(); let changed = false;
    for (let i = 0; i < n; i++) {
      if (prev[i]) continue;
      const x = i % w;
      const v = (x > 0 && prev[i - 1]) || (x < w - 1 && prev[i + 1]) || (i >= w && prev[i - w]) || (i < n - w && prev[i + w]) || 0;
      if (v) { labels[i] = v; changed = true; }
    }
    if (!changed) break;
  }
  return labels;
}

/* ----- 지연 자르기 표시 ----- */
export const markCenter = mark => { const b = bboxOf(mark.points); return { x: b.x + b.w / 2, y: b.y + b.h / 2 }; };
export const markWorldPoints = mark => { const c = markCenter(mark); return mark.points.map(p => rotatePoint(p, c, mark.angle || 0)); };
export const moveMark = (mark, dx, dy) => ({ ...mark, points: mark.points.map(p => ({ x: p.x + dx, y: p.y + dy })) });
// 돌리기: 가운데를 기준으로 누른 자리에서 지금 자리까지 돈 각도만큼. snap이면 15도씩.
export function rotateMark(orig, start, now, snap = false) {
  const c = markCenter(orig);// 가운데는 돌려도 그대로
  const delta = (Math.atan2(now.y - c.y, now.x - c.x) - Math.atan2(start.y - c.y, start.x - c.x)) * 180 / Math.PI;
  let angle = (orig.angle || 0) + delta;
  if (snap) angle = Math.round(angle / 15) * 15;
  return { ...orig, angle: ((angle % 360) + 360) % 360 };
}
// 손잡이 자리(돌리기 전 좌표): 상자·자유곡선은 테두리 상자 8개, 직선은 두 끝, 꺾은선은 꼭짓점마다(v0, v1, …).
export function markHandles(mark) {
  if (mark.shape === 'line') return [{ dir: 'p0', ...mark.points[0] }, { dir: 'p1', ...mark.points[mark.points.length - 1] }];
  if (mark.shape === 'polyline') return mark.points.map((p, i) => ({ dir: `v${i}`, x: p.x, y: p.y }));
  const b = bboxOf(mark.points);
  return ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map(dir => ({ dir,
    x: dir.includes('w') ? b.x : dir.includes('e') ? b.x + b.w : b.x + b.w / 2,
    y: dir.includes('n') ? b.y : dir.includes('s') ? b.y + b.h : b.y + b.h / 2 }));
}
// 크기 바꾸기: 반대쪽 손잡이를 제자리에 두고 늘이거나 줄인다(돌린 표시도 돌린 방향 그대로). min은 가장 작은 폭.
export function resizeMark(orig, dir, worldPointer, { keepAspect = false, min = 4 } = {}) {
  const angle = orig.angle || 0, c = markCenter(orig), lp = rotatePoint(worldPointer, c, -angle);
  if (orig.shape === 'line' && (dir === 'p0' || dir === 'p1')) {
    const points = orig.points.map(p => ({ ...p }));
    points[dir === 'p0' ? 0 : points.length - 1] = lp;
    return keepWorldAnchor(orig, { ...orig, points }, orig.points[dir === 'p0' ? points.length - 1 : 0], points[dir === 'p0' ? points.length - 1 : 0]);
  }
  if (/^v\d+$/.test(dir)) {
    // 꺾은선 꼭짓점: 그 점만 옮긴다. 다른 꼭짓점 하나를 고정점으로 삼아 돌린 표시가 미끄러지지 않게 한다.
    const i = +dir.slice(1), points = orig.points.map(p => ({ ...p }));
    if (!(i >= 0 && i < points.length)) return orig;
    points[i] = lp;
    const k = i === 0 ? 1 : 0;
    return keepWorldAnchor(orig, { ...orig, points }, orig.points[k], points[k]);
  }
  const b = bboxOf(orig.points);
  const ax = dir.includes('w') ? b.x + b.w : dir.includes('e') ? b.x : null;
  const ay = dir.includes('n') ? b.y + b.h : dir.includes('s') ? b.y : null;
  let sx = 1, sy = 1;
  if (ax !== null && b.w > 0) { const nw = Math.max(min, dir.includes('e') ? lp.x - ax : ax - lp.x); sx = nw / b.w; }
  if (ay !== null && b.h > 0) { const nh = Math.max(min, dir.includes('s') ? lp.y - ay : ay - lp.y); sy = nh / b.h; }
  if (keepAspect && ax !== null && ay !== null) { const s = Math.max(sx, sy); sx = s; sy = s; }
  const anchor = { x: ax ?? b.x + b.w / 2, y: ay ?? b.y + b.h / 2 };
  const points = orig.points.map(p => ({ x: anchor.x + (p.x - anchor.x) * sx, y: anchor.y + (p.y - anchor.y) * sy }));
  return keepWorldAnchor(orig, { ...orig, points }, anchor, anchor);
}
// 크기를 바꾸면 가운데가 옮겨 가 돌린 표시가 미끄러진다 — 고정점이 화면에서 제자리에 있게 전체를 밀어 준다.
function keepWorldAnchor(orig, next, anchorBefore, anchorAfter) {
  const angle = orig.angle || 0;
  if (!angle) return next;
  const before = rotatePoint(anchorBefore, markCenter(orig), angle), after = rotatePoint(anchorAfter, markCenter(next), angle);
  return moveMark(next, before.x - after.x, before.y - after.y);
}
// 표시의 꼭짓점 경로(화면 좌표)와 점 p의 거리 — 고르기용.
export function distanceToMark(mark, p) {
  const pts = markWorldPoints(mark), closed = mark.shape === 'box' || !!mark.closed;
  let best = Infinity;
  const segs = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}
