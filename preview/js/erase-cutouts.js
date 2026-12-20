/* ===== 캔버스 지우개: 한 번의 지우기(월드 좌표) → 객체의 분수 좌표 cutouts =====
 * 12-01: AI 결과 편집 지우개와 같은 세 방식(문질러 지우기·사각 영역·자유 영역)과 두 끝 모양(원·사각).
 * 결과 좌표는 객체 상자의 0~1 분수(회전을 푼 로컬)라서 이동·회전·크기 변경을 그대로 따라간다.
 * DOM 없이 계산만 한다(단위 검사: tests/test-erase-cutouts.mjs).
 */
import { squareBrushSegments } from './image-erase-mask.js?v=1.7.0-four-session-integration';

export const ERASE_MODES = ['brush', 'rect', 'loop'];

function rotatePt(px, py, cx, cy, deg) {
  if (!deg) return { x: px, y: py };
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const dx = px - cx, dy = py - cy;
  return { x: cx + dx * c - dy * s, y: cy + dx * s + dy * c };
}
// 월드 점 → 객체 로컬 분수 좌표(회전 풀고 상자로 정규화). 0~1 밖은 마스크가 알아서 자른다.
export function worldToFrac(o, p) {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const q = rotatePt(p.x, p.y, cx, cy, -(o.rotation || 0));
  return { x: (q.x - o.x) / o.w, y: (q.y - o.y) / o.h };
}
// 분수 다각형이 객체 상자([0,1]²)와 겹치는지 — bbox 교차로 싸게 판정.
function overlapsBox(fpts, padX = 0, padY = 0) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of fpts) {
    if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
  }
  return maxX + padX > 0 && minX - padX < 1 && maxY + padY > 0 && minY - padY < 1;
}
function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; }
  return Math.abs(a) / 2;
}
// 사각 끝은 구간마다 다각형 하나가 생긴다. 지름의 1/4보다 촘촘한 점은 모양이 거의 같으므로 건너뛴다(끝점은 남김).
export function thinPoints(points, minStep) {
  if (points.length <= 2 || !(minStep > 0)) return points.slice();
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i], last = out.at(-1);
    if (Math.hypot(p.x - last.x, p.y - last.y) >= minStep) out.push(p);
  }
  out.push(points.at(-1));
  return out;
}

/* 지우기 한 번을 월드 도형으로 정리한다. 지울 것이 없으면 null.
 *  brush+round  → { kind:'stroke', points, diameter }
 *  brush+square → { kind:'polys', polys:[...] }  (축에 맞춘 정사각형을 끈 자리 — AI 지우개와 같은 식)
 *  rect / loop  → { kind:'polys', polys:[poly] }
 * minArea: 너무 작은 사각·자유 영역(사실상 클릭)은 무시한다. */
export function eraseShape({ mode, tip = 'round', points, diameter, minArea = 0 }) {
  if (!Array.isArray(points) || !points.length) return null;
  if (mode === 'rect') {
    const a = points[0], b = points.at(-1);
    if (Math.abs(a.x - b.x) * Math.abs(a.y - b.y) <= minArea) return null;
    return { kind: 'polys', polys: [[{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]] };
  }
  if (mode === 'loop') {
    if (points.length < 3 || polygonArea(points) <= minArea) return null;
    return { kind: 'polys', polys: [points.slice()] };
  }
  if (!(diameter > 0)) return null;
  if (tip === 'square') return { kind: 'polys', polys: squareBrushSegments(thinPoints(points, diameter / 4), diameter) };
  return { kind: 'stroke', points: points.slice(), diameter };
}

/* 한 객체에 붙일 cutouts. 객체 상자와 안 겹치면 빈 배열. nextId()는 cutout id를 만든다. */
export function cutoutsForObject(o, shape, background, nextId) {
  if (!shape || !(o?.w > 0) || !(o?.h > 0)) return [];
  if (shape.kind === 'stroke') {
    const fpts = shape.points.map(p => worldToFrac(o, p));
    const dx = shape.diameter / o.w, dy = shape.diameter / o.h;
    if (!overlapsBox(fpts, dx / 2, dy / 2)) return [];
    return [{ id: nextId(), type: 'brush', points: fpts, background, diameterX: dx, diameterY: dy }];
  }
  const out = [];
  for (const poly of shape.polys) {
    const fpts = poly.map(p => worldToFrac(o, p));
    if (fpts.length >= 3 && overlapsBox(fpts)) out.push({ id: nextId(), type: 'poly', points: fpts, background });
  }
  return out;
}
