// 12-01 캔버스 지우개(⇧E)를 AI 결과 편집 지우개와 같게: 문질러(원·사각 끝)·사각 영역·자유 영역 → 분수 좌표 cutouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { eraseShape, cutoutsForObject, thinPoints } from '../js/erase-cutouts.js';

const img = { id: 'a', type: 'image', x: 0, y: 0, w: 40, h: 20, rotation: 0 };
let n = 0; const id = () => `c${++n}`;

test('원 끝 문지르기는 brush cutout 하나(지름은 상자 비율)', () => {
  const shape = eraseShape({ mode: 'brush', tip: 'round', points: [{ x: 4, y: 4 }, { x: 20, y: 4 }], diameter: 2 });
  const cuts = cutoutsForObject(img, shape, 'white', id);
  assert.equal(cuts.length, 1);
  assert.equal(cuts[0].type, 'brush');
  assert.equal(cuts[0].background, 'white');
  assert.deepEqual(cuts[0].points, [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.2 }]);
  assert.equal(cuts[0].diameterX, 2 / 40);
  assert.equal(cuts[0].diameterY, 2 / 20);
});

test('사각 끝 문지르기는 구간마다 정사각형 껍질 poly(한 번의 지우기에 함께 붙는다)', () => {
  const shape = eraseShape({ mode: 'brush', tip: 'square', points: [{ x: 4, y: 4 }, { x: 10, y: 4 }, { x: 10, y: 10 }], diameter: 2 });
  const cuts = cutoutsForObject(img, shape, 'transparent', id);
  assert.equal(cuts.length, 2);
  assert.ok(cuts.every(c => c.type === 'poly' && c.points.length >= 4 && c.background === 'transparent'));
  // 첫 구간: (3,3)~(11,5) 직사각형
  const xs = cuts[0].points.map(p => p.x * 40), ys = cuts[0].points.map(p => p.y * 20);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [3, 11, 3, 5]);
});

test('사각 영역·자유 영역은 poly 하나, 너무 작으면 무시', () => {
  const rect = cutoutsForObject(img, eraseShape({ mode: 'rect', points: [{ x: 4, y: 2 }, { x: 8, y: 6 }] }), 'white', id);
  assert.equal(rect.length, 1); assert.equal(rect[0].points.length, 4);
  const loop = cutoutsForObject(img, eraseShape({ mode: 'loop', points: [{ x: 2, y: 2 }, { x: 10, y: 2 }, { x: 6, y: 10 }] }), 'white', id);
  assert.equal(loop.length, 1); assert.equal(loop[0].points.length, 3);
  assert.equal(eraseShape({ mode: 'rect', points: [{ x: 4, y: 2 }, { x: 4.1, y: 2.1 }], minArea: 0.25 }), null);
  assert.equal(eraseShape({ mode: 'loop', points: [{ x: 2, y: 2 }, { x: 10, y: 2 }] }), null);
});

test('상자 밖 지우기는 붙지 않고, 회전한 객체는 로컬 분수 좌표로 바뀐다', () => {
  const far = eraseShape({ mode: 'brush', points: [{ x: 100, y: 100 }], diameter: 2 });
  assert.deepEqual(cutoutsForObject(img, far, 'white', id), []);
  const rotated = { ...img, rotation: 90 };
  const [cut] = cutoutsForObject(rotated, eraseShape({ mode: 'brush', points: [{ x: 20, y: 10 }], diameter: 2 }), 'white', id);
  assert.ok(Math.abs(cut.points[0].x - 0.5) < 1e-9 && Math.abs(cut.points[0].y - 0.5) < 1e-9);
});

test('thinPoints는 끝점을 남기고 촘촘한 점만 건너뛴다', () => {
  const pts = [0, 0.2, 0.4, 1, 1.1, 2].map(x => ({ x, y: 0 }));
  assert.deepEqual(thinPoints(pts, 0.5).map(p => p.x), [0, 1, 2]);
});
