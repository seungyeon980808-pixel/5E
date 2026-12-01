// 1.7.3 시안 23 「자르기 통일」: AI 결과 그림을 영역으로 자르면(영역 안만 남김) 라벨 계획의 좌표도 새 그림 기준으로 옮긴다.
// 라벨 좌표는 그림 크기에 대한 0~1 비율이다(position·anchor·elbow·extraAnchors·leaderRoutes·dimension·typography.bounds).
// 글자 크기(manualStyle.size·measuredSize·plan.measuredLabelSize)는 그림 높이에 대한 비율이라, 높이가 줄어든 만큼 키워 화면의 크기를 지킨다.
// 영역 밖 라벨은 뺀다: 글자 자리(position)와 가리키는 끝(anchor), 길이 표시는 두 끝(a·b)이 모두 영역 안에 있어야 남는다.

const inPolygon = (points, p) => {
  let hit = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
};

// rect: 남길 영역(0~1 비율 {x,y,w,h}). polygon: 자유형이면 그 꼭짓점(0~1 비율) — 안팎은 이 모양으로 가린다.
export function cropLabelPlan(plan, rect, polygon = null) {
  if (!plan) return plan;
  if (!(rect?.w > 0 && rect?.h > 0)) throw new RangeError('자를 영역을 확인하세요.');
  const next = structuredClone(plan);
  const eps = 1e-9;
  const inside = p => p && Number.isFinite(p.x) && Number.isFinite(p.y)
    && p.x >= rect.x - eps && p.x <= rect.x + rect.w + eps && p.y >= rect.y - eps && p.y <= rect.y + rect.h + eps
    && (!polygon || polygon.length < 3 || inPolygon(polygon, p));
  const move = p => { if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { p.x = (p.x - rect.x) / rect.w; p.y = (p.y - rect.y) / rect.h; } };
  const kept = [], removed = new Set();
  for (const label of next.labels || []) {
    const ends = label.dimension && label.mode !== 'leader' ? [label.dimension.a, label.dimension.b] : [label.position, label.anchor];
    if (!ends.every(inside)) { removed.add(label.id); continue; }
    for (const p of [label.position, label.anchor, label.elbow, ...(label.extraAnchors || []), label.dimension?.a, label.dimension?.b]) move(p);
    for (const route of label.leaderRoutes || []) for (const p of [route.start, route.target, ...(route.controls || [])]) move(p);
    const b = label.typography?.bounds;
    if (b && [b.x, b.y, b.w, b.h].every(Number.isFinite)) { b.x = (b.x - rect.x) / rect.w; b.y = (b.y - rect.y) / rect.h; b.w /= rect.w; b.h /= rect.h; }
    if (Number.isFinite(label.manualStyle?.size)) label.manualStyle.size /= rect.h;
    if (Number.isFinite(label.measuredSize)) label.measuredSize /= rect.h;
    kept.push(label);
  }
  if (Array.isArray(next.labels)) next.labels = kept;
  if (Number.isFinite(next.measuredLabelSize)) next.measuredLabelSize /= rect.h;
  if (removed.size && Array.isArray(next.relationGroups)) {
    next.relationGroups = next.relationGroups.map(group => Array.isArray(group.labelIds) ? { ...group, labelIds: group.labelIds.filter(id => !removed.has(id)) } : group)
      .filter(group => !Array.isArray(group.labelIds) || group.labelIds.length > 1);
  }
  // 남은 라벨은 모두 그림 안에 있다 — 라벨 때문에 늘려 둔 판 표시는 지운다(글자가 가장자리를 넘으면 라벨 편집기가 다시 켠다).
  delete next.paperGrow;
  return next;
}
