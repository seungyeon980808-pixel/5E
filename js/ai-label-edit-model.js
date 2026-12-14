import { snapAngle } from './geometry.js?v=1.7.0-four-session-integration';
import { localEditableLabelPlan } from './ai-local-label-plan.js?v=1.7.0-four-session-integration';
import { createEditableImageLabelObjects } from './ai-editable-image-labels.js?v=1.7.0-four-session-integration';
import { nativeLabelBounds, measureLabelTypography, reconcileLabelTypography } from './ai-label-typography.js?v=1.7.0-four-session-integration';
import { TEXT_FONTS } from './state.js?v=1.7.0-four-session-integration';

export function manualLabelPlan(candidate) {
  let plan = localEditableLabelPlan(candidate);
  if (!plan && candidate?.editableDraft?.presentation === 'external-list' && candidate.sourceLabelPlan?.frozen) {
    plan = localEditableLabelPlan({ ...candidate, labelPlan: candidate.sourceLabelPlan });
    plan.labels = plan.labels.filter(label => candidate.editableDraft.labelIds.includes(label.id));
  }
  plan ||= { version:4, frozen:true, labels:[], relationGroups:[] };
  plan.frozen = true;
  plan.reviewRequired = true;
  plan.status = 'review';
  delete plan.removalBinding;
  return plan;
}

export function labelEditFrame(width, height, artboard) {
  const scale = Math.min(artboard.w * .9 / width, artboard.h * .9 / height, 1);
  return { id:'label-editor-image', x:0, y:0, w:width * scale, h:height * scale, rotation:0 };
}

export function labelEditObjects(plan, image, idFactory) {
  let serial = 0;
  // 11-09: 라벨 편집 창과 PNG 저장도 캔버스 넣기와 같은 글자 크기(원본에서 잰 비율 × 그림 높이, 1.8~8).
  const measured = Number.isFinite(plan?.measuredLabelSize) && plan.measuredLabelSize > 0 ? { labelSizeMm: Math.min(8, Math.max(1.8, plan.measuredLabelSize * image.h)) } : {};
  const objects = createEditableImageLabelObjects({ labels:plan.labels, relationGroups:plan.relationGroups || [], image, ...measured,
    idFactory:idFactory || (() => `label-editor-${++serial}`) });
  // 12-07 할로 정도(얇게 0.07·보통 0.13): 라벨 객체 만들기가 아직 0·0.34만 넘기므로 편집 화면·PNG 출력에서는 여기서 채운다.
  const halo = new Map(plan.labels.filter(label => LABEL_HALO_LEVELS.includes(label.haloRatio)).map(label => [label.id,label.haloRatio]));
  if (halo.size) for (const object of objects) if (!object.aiDimensionLine && object.haloRatio === undefined && halo.has(object.aiSourceLabelId)) object.haloRatio = halo.get(object.aiSourceLabelId);
  return objects;
}
export const LABEL_HALO_LEVELS = Object.freeze([0, .07, .13, .34]);

export function labelEditBounds(object) {
  if (object.type !== 'labeler') return nativeLabelBounds(object);
  const m = measureLabelTypography(object);
  return { x:object.p2.x-m.rotatedW/2, y:object.p2.y-m.rotatedH/2, w:m.rotatedW, h:m.rotatedH };
}

// Source typography can contain observations that the native display ignores.
// Starting a local edit must preserve what is actually painted, rather than
// treating those observations as a newly selected user font or weight.
export function preserveLabelPresentation(plan, objects, frame) {
  for (const label of plan.labels) {
    // 12-14: 크기를 고정만 한 라벨(autoSize)은 크기 칸 값(지금 판 기준 비율)만 새로 맞춘다 — 실제 크기는 넣는 곳 규칙을 따른다.
    if (label.manualStyle?.autoSize) {
      const object = objects.find(object => object.aiSourceLabelId === label.id && !object.aiDimensionLine);
      const size = object && (object.fontSize || object.labelSize) / frame.h;
      if (Number.isFinite(size) && size > 0) label.manualStyle.size = size;
    }
    if (label.manualStyle) continue;
    const object = objects.find(object => object.aiSourceLabelId === label.id && !object.aiDimensionLine);
    if (!object) continue;
    label.manualStyle = { size:(object.fontSize || object.labelSize)/frame.h, defaultFontPinned:true, autoSize:true };
    const typography = label.typography ||= { role:object.aiLabelRole || 'text' };
    const font = TEXT_FONTS.find(font => font.css === object.fontFamily);
    delete typography.font; delete typography.fontProfile;
    if (font) typography.font = font.label;
    else typography.fontProfile = 'equation';
    typography.fontWeight = object.fontWeight || 'normal';
    typography.italic = object.italic === true;
    for (const [key,value] of [['letterSpacing',object.letterSpacing],['lineHeight',object.labelLineHeight]]) {
      if (Number.isFinite(value)) typography[key] = value;
      else delete typography[key];
    }
  }
}

export function changeLabelText(label, text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 1000) throw new Error('라벨 문구는 1~1000자로 입력하세요.');
  const styles = reconcileLabelTypography({ text:label.text, contentMode:label.contentMode,
    labelStyleText:label.text, labelRuns:label.typography?.runs, labelScriptStyles:label.typography?.scriptStyles }, text);
  label.text = text;
  label.typography ||= { role:'text' };
  if (styles.labelRuns) label.typography.runs = styles.labelRuns; else delete label.typography.runs;
  if (styles.labelScriptStyles) label.typography.scriptStyles = styles.labelScriptStyles; else delete label.typography.scriptStyles;
}

// 1.7.3(11-29 시안 3장): 라벨 글자는 그림 밖으로도 끌 수 있다 — 판(결과 종이)이 그만큼 늘어난다(labelPaperBounds).
// 지시선이 가리키는 끝점(anchor·target·elbow)은 그림 안에 둔다.
const OUTSIDE = .5;
export function moveLabel(label, dx, dy, part = 'position') {
  if (part === 'anchor') { moveLeaderHandle(label,part,dx,dy); return; }
  const clamp = n => Math.max(-OUTSIDE, Math.min(1 + OUTSIDE, n));
  const start = label[part];
  const x = clamp(start.x+dx), y = clamp(start.y+dy);
  dx = x-start.x; dy = y-start.y;
  label[part] = { x, y };
  if (part === 'position') {
    if (label.mode === 'text') label.anchor = { x, y };
    // Leader targets stay attached to the diagram when its caption moves.
    for (const route of label.leaderRoutes || []) route.start = { x:clamp(route.start.x+dx), y:clamp(route.start.y+dy) };
    // 11-26 길이 표시: 글자를 옮기면 양 끝 화살표도 함께 옮긴다.
    if (label.dimension) for (const key of ['a','b']) label.dimension[key] = { x:clamp(label.dimension[key].x+dx), y:clamp(label.dimension[key].y+dy) };
  }
}

// 12-07(시안 지시선라벨칸 ④): 지시선 가운데를 잡고 끌면 글자·선·끝점을 통째로 평행 이동한다(캔버스 지시선 라벨과 같게).
// 끝점(anchor·target·elbow·control)은 그림 안(0~1), 글자는 판 늘리기 한계(OUTSIDE) 안에 둔다 — 한 점이라도 닿으면 그 자리에서 멈춘다(모양 그대로).
export function leaderPoints(label) {
  const ends = [], bends = [];
  if (label?.mode !== 'leader') return { ends, bends };
  if (label.leaderRoutes?.length) label.leaderRoutes.forEach((route,i) => {
    if (route.target) ends.push([`route:${i}:target`,route.target]);
    (route.controls || []).forEach((p,j) => bends.push([`control:${i}:${j}`,p]));
  });
  else {
    if (label.anchor) ends.push(['anchor',label.anchor]);
    (label.extraAnchors || []).forEach((p,i) => ends.push([`extra:${i}`,p]));
    if (label.elbow) bends.push(['elbow',label.elbow]);
  }
  return { ends, bends };
}
// 그림 위 지시선 선분(0~1 비율). 잡은 곳이 선 위인지·끝 근처인지 가리는 데 쓴다.
export function leaderSegments(label) {
  if (label?.mode !== 'leader') return [];
  const segments = [], chain = points => { for (let i = 1; i < points.length; i++) if (points[i-1] && points[i]) segments.push([points[i-1],points[i]]); };
  if (label.leaderRoutes?.length) for (const route of label.leaderRoutes) chain([route.start || label.position,...(route.controls || []),route.target]);
  else {
    const from = label.elbow || label.position;
    chain([label.position,label.elbow,label.anchor].filter(Boolean));
    for (const p of label.extraAnchors || []) chain([from,p]);
  }
  return segments;
}
export function moveLeaderWhole(label, dx, dy) {
  if (label?.mode !== 'leader' || label.dimension) { moveLabel(label,dx,dy); return { dx, dy }; }
  const { ends, bends } = leaderPoints(label);
  const inner = [...ends,...bends].map(([,p]) => p), outer = [label.position,...(label.leaderRoutes || []).map(r => r.start).filter(Boolean)];
  // 축마다 움직일 수 있는 범위 = 모든 점이 제 한계 안에 남는 범위.
  const range = (axis,delta) => {
    let lo = -Infinity, hi = Infinity;
    for (const p of inner) { lo = Math.max(lo,-p[axis]); hi = Math.min(hi,1-p[axis]); }
    for (const p of outer) { lo = Math.max(lo,-OUTSIDE-p[axis]); hi = Math.min(hi,1+OUTSIDE-p[axis]); }
    return lo > hi ? 0 : Math.max(Math.min(lo,0),Math.min(Math.max(hi,0),delta));
  };
  dx = range('x',dx); dy = range('y',dy);
  const shift = p => { if (p) { p.x += dx; p.y += dy; } };
  // 같은 자리를 가리키는 별칭(anchor = route target 등)이 두 번 옮겨지지 않게 객체마다 한 번만.
  const seen = new Set();
  for (const p of [label.position,label.anchor,label.elbow,...(label.extraAnchors || []),
    ...(label.leaderRoutes || []).flatMap(r => [r.start,r.target,...(r.controls || [])])]) if (p && !seen.has(p)) { seen.add(p); shift(p); }
  return { dx, dy };
}

// Use image-space distances so a non-square image snaps to the visible angle.
export function snappedLeaderDelta(label, part, dx, dy, frame) {
  const [kind, routeIndex, controlIndex] = part.split(':');
  const route = label.leaderRoutes?.[Number(routeIndex) || 0];
  const controls = route?.controls || [];
  let moving, pivot;
  if (kind === 'dim') {
    moving = label.dimension?.[routeIndex]; pivot = label.dimension?.[routeIndex === 'a' ? 'b' : 'a'];
  } else if (kind === 'position') {
    moving = route?.start || label.position;
    pivot = controls[0] || route?.target || label.elbow || label.anchor;
  } else if (kind === 'control') {
    moving = controls[Number(controlIndex)];
    pivot = controls[Number(controlIndex) + 1] || route?.target;
  } else if (kind === 'elbow') {
    moving = label.elbow;
    pivot = label.anchor;
  } else {
    moving = kind === 'extra' ? label.extraAnchors?.[Number(routeIndex)] : kind === 'route' ? route?.target : label.anchor;
    pivot = controls.at(-1) || route?.start || label.elbow || label.position;
  }
  if (!moving || !pivot) return {dx,dy};
  const end = snapAngle({x:pivot.x*frame.w, y:pivot.y*frame.h},
    {x:(moving.x+dx)*frame.w, y:(moving.y+dy)*frame.h});
  const vx = end.x/frame.w-pivot.x, vy = end.y/frame.h-pivot.y;
  const limit = (start,v) => v > 0 ? (1-start)/v : v < 0 ? -start/v : Infinity;
  const k = Math.min(1,limit(pivot.x,vx),limit(pivot.y,vy));
  return {dx:pivot.x+k*vx-moving.x, dy:pivot.y+k*vy-moving.y};
}

// Legacy anchor aliases and routed endpoints represent the same connection.
// Editing either must keep every alias on that physical point synchronized.
export function moveLeaderHandle(label, part, dx, dy) {
  const keys = part.split(':');
  // 11-26 길이 표시 끝점: 한 끝을 옮기면 글자는 두 끝의 가운데로 따라간다(시안 v6).
  if (keys[0] === 'dim') {
    const p = label.dimension?.[keys[1]]; if (!p) return;
    label.dimension[keys[1]] = { x:Math.max(0,Math.min(1,p.x+dx)), y:Math.max(0,Math.min(1,p.y+dy)) };
    const {a,b} = label.dimension, mid = { x:(a.x+b.x)/2, y:(a.y+b.y)/2 };
    label.position = { ...mid }; label.anchor = { ...mid };
    return;
  }
  const p = part === 'anchor' ? label.anchor : part === 'elbow' ? label.elbow
    : keys[0] === 'extra' ? label.extraAnchors?.[+keys[1]]
    : keys[0] === 'control' ? label.leaderRoutes?.[+keys[1]]?.controls?.[+keys[2]]
    : label.leaderRoutes?.[+keys[1]]?.target;
  if (!p) return;
  const old = {...p}, next = {x:Math.max(0,Math.min(1,p.x+dx)), y:Math.max(0,Math.min(1,p.y+dy))};
  const points = keys[0] === 'control' || part === 'elbow'
    ? [label.elbow, ...(label.leaderRoutes || []).flatMap(r => r.controls || [])]
    : [label.anchor, ...(label.extraAnchors || []), ...(label.leaderRoutes || []).map(r => r.target)];
  for (const linked of points) if (linked && Math.hypot(linked.x-old.x,linked.y-old.y) < 1e-6) Object.assign(linked,next);
}

// 1.7.3(11-29 시안 3장) 라벨을 끌어 그림 밖으로 내면 판이 「그림 ∪ 모든 라벨 + 여백 2mm」로 늘어난다.
// 판은 라벨 위치에서 매번 계산한다(따로 저장하지 않음) — 라벨 위치를 ⌘Z로 되돌리면 판 크기도 함께 돌아온다.
// 기존 파일까지 실제 글자와 지시선의 범위를 잰다. 영역 복사만 원래 픽셀 좌표를 유지한다.
export const PAPER_MARGIN_MM = 2;
export const paperGrowAllowed = plan => plan?.paperGrowAuto !== false || plan?.paperGrow === true;
function paperObjectBounds(object) {
  if (object.type === 'line' && object.p1 && object.p2) {
    const pad = Math.max((object.strokeWidth || .2) * 4, (object.capHalf || 0) + (object.strokeWidth || .2) / 2);
    const x = Math.min(object.p1.x, object.p2.x) - pad, y = Math.min(object.p1.y, object.p2.y) - pad;
    return { x, y, w:Math.abs(object.p2.x - object.p1.x) + pad * 2, h:Math.abs(object.p2.y - object.p1.y) + pad * 2 };
  }
  const b = labelEditBounds(object);
  const halo = (object.fontSize || 0) * (object.haloRatio ?? .13) / 2;
  let x = b.x - halo, y = b.y - halo, right = b.x + b.w + halo, bottom = b.y + b.h + halo;
  for (const route of object.leaderRoutes || []) {
    const pad = Math.max(route.endRadius || 0, (object.strokeWidth || .2) * 4);
    for (const p of [route.start, ...(route.controls || []), route.target]) {
      if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue;
      x = Math.min(x, p.x - pad); y = Math.min(y, p.y - pad);
      right = Math.max(right, p.x + pad); bottom = Math.max(bottom, p.y + pad);
    }
  }
  return { x, y, w:right-x, h:bottom-y };
}
export function labelsOutsideFrame(objects, frame) {
  const eps = 1e-6;
  return objects.some(object => {
    let b; try { b = paperObjectBounds(object); } catch { return false; }
    return [b.x,b.y,b.w,b.h].every(Number.isFinite) && (b.x < -eps || b.y < -eps || b.x + b.w > frame.w + eps || b.y + b.h > frame.h + eps);
  });
}
export function labelPaperBounds(plan, frame, objects = null) {
  const base = { x:0, y:0, w:frame.w, h:frame.h, grown:false };
  if (!paperGrowAllowed(plan) || !plan.labels?.length) return base;
  objects ||= labelEditObjects(plan, frame);
  let x1 = 0, y1 = 0, x2 = frame.w, y2 = frame.h;
  for (const object of objects) {
    let b; try { b = paperObjectBounds(object); } catch { continue; }
    if (![b.x,b.y,b.w,b.h].every(Number.isFinite)) continue;
    x1 = Math.min(x1, b.x); y1 = Math.min(y1, b.y); x2 = Math.max(x2, b.x + b.w); y2 = Math.max(y2, b.y + b.h);
  }
  const eps = 1e-6, m = PAPER_MARGIN_MM;
  const left = x1 < -eps ? x1 - m : 0, top = y1 < -eps ? y1 - m : 0;
  const right = x2 > frame.w + eps ? x2 + m : frame.w, bottom = y2 > frame.h + eps ? y2 + m : frame.h;
  return { x:left, y:top, w:right - left, h:bottom - top, grown: left < 0 || top < 0 || right > frame.w || bottom > frame.h };
}
// 12-14 PNG 저장 판을 정수 픽셀로: 판 크기·그림 자리를 따로 반올림하면 그림 오른쪽·아래 1px이 잘리거나
// 라벨 층(viewBox)과 그림이 반 픽셀 어긋났다. 그림 자리(offset)를 먼저 정수로 정하고, 판은 그 픽셀 격자 위에서
// 판 전체를 담는 가장 작은 정수 크기로, viewBox는 그 정수 판과 정확히 같은 배율로 잡는다(그림은 1:1 그대로).
export function exportPaperRaster(paper, frame, width, height) {
  if (!paper?.grown) return { width, height, offsetX:0, offsetY:0, viewBox:{ x:0, y:0, w:frame.w, h:frame.h } };
  const sx = width / frame.w, sy = height / frame.h, eps = 1e-6;
  const offsetX = Math.max(0, Math.ceil(-paper.x * sx - eps)), offsetY = Math.max(0, Math.ceil(-paper.y * sy - eps));
  const outW = Math.max(offsetX + width, Math.ceil((paper.x + paper.w) * sx + offsetX - eps));
  const outH = Math.max(offsetY + height, Math.ceil((paper.y + paper.h) * sy + offsetY - eps));
  return { width:outW, height:outH, offsetX, offsetY, viewBox:{ x:-offsetX / sx, y:-offsetY / sy, w:outW / sx, h:outH / sy } };
}
// 라벨이 그림 밖에 있으면 판을 늘리는 표시를 켜고, 모두 안으로 돌아오면 끈다. allowSet이 거짓이면 켜지는 않는다.
export function syncPaperGrow(plan, objects, frame, allowSet = true) {
  const out = labelsOutsideFrame(objects, frame);
  if (out && (allowSet || paperGrowAllowed(plan))) plan.paperGrow = true;
  else if (!out) delete plan.paperGrow;
  return plan.paperGrow === true;
}
// 지금 판이 늘어나 보여야 하나: 직접 늘린 것이거나, 새 결과에서 라벨이 그림 밖으로 나간 것.
export function planPaperGrown(plan, frame, objects = null) {
  if (plan?.paperGrow === true) return true;
  if (!paperGrowAllowed(plan) || !plan?.labels?.length || !frame) return false;
  try { return labelsOutsideFrame(objects || labelEditObjects(plan, frame), frame); } catch { return false; }
}

export function userOutputLabelPlan(candidate) {
  if (!candidate.labelPlan && candidate.editableDraft?.presentation !== 'external-list') return null;
  const plan = manualLabelPlan(candidate);
  // 11-10: 검수를 건너뛴 라벨 읽기 결과(reviewSkipped, 통과)는 캔버스·한글로 보낼 때도 「검토 필요」를 붙이지 않는다(742a44c4와 같은 판정).
  if (candidate.reviewReport?.reviewSkipped === true && candidate.reviewState === 'passed') { plan.reviewRequired = false; plan.status = 'ready'; }
  // New drawings are drafts for hand editing. Reference-label restoration keeps its existing bundled output.
  plan.bundleWithImage = plan.origin !== 'figure-generation';
  plan.manualReview = { origin:'user-output', candidateId:candidate.id, reviewState:candidate.reviewState || 'idle' };
  // 11-09: 기출 글자를 하나도 지우지 못한 결과(원본 글자가 그대로 남음)를 검수 없이 넣을 때도 편집 라벨을 원본 글자 위에
  // 겹쳐 놓지 않는다(같은 글자가 두 번 보였음). 「라벨 목록 편집」과 같이 그림 오른쪽에 목록으로 놓는다.
  if (!candidate.labelPlan && candidate.editableDraft?.presentation === 'external-list')
    plan.reviewDraft = { version:1, origin:'user-output', presentation:'external-list', labelIds:[...candidate.editableDraft.labelIds] };
  return plan;
}
