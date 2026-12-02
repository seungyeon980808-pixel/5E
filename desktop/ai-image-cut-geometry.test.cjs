'use strict';
// 1.7.3(사용자 12-01 「자르기 다시」): AI 결과 그림 자르기의 순수 계산 — 화소 덩어리 나누기, 선 늘이기, 지연 자르기 선 옮기기·크기·돌리기.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'js', 'ai-image-cut-geometry.js')).href);
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('모양은 Tab으로 상자 → 직선 → 꺾은선 → 자유곡선 → 상자', async () => {
  const g = await load();
  assert.deepEqual(g.CUT_SHAPE_IDS, ['box', 'line', 'polyline', 'free']);
  assert.equal(g.nextCutShape('box'), 'line');
  assert.equal(g.nextCutShape('line'), 'polyline');
  assert.equal(g.nextCutShape('polyline'), 'free');
  assert.equal(g.nextCutShape('free'), 'box');
});

test('세로 선이 막으면 두 덩어리, 선 자리는 옆 덩어리에 붙는다', async () => {
  const { labelRegions, growLabels } = await load();
  const w = 6, h = 3, blocked = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) blocked[y * w + 2] = 1;
  const { labels, count } = labelRegions(blocked, w, h);
  assert.equal(count, 2);
  assert.equal(labels[0], labels[w + 1]);
  assert.notEqual(labels[0], labels[5]);
  assert.equal(labels[2], 0);
  growLabels(labels, w, h, 2);
  assert.ok([...labels].every(Boolean), '선 자리도 모두 어느 덩어리에 붙는다');
});

test('그림 끝까지 닿지 않은 선은 한 덩어리 그대로', async () => {
  const { labelRegions } = await load();
  const w = 6, h = 4, blocked = new Uint8Array(w * h);
  for (let y = 0; y < 3; y++) blocked[y * w + 2] = 1;
  assert.equal(labelRegions(blocked, w, h).count, 1);
});

test('닫힌 고리는 안쪽이 따로 한 덩어리', async () => {
  const { labelRegions } = await load();
  const w = 7, h = 7, blocked = new Uint8Array(w * h);
  for (let i = 1; i <= 5; i++) { blocked[1 * w + i] = blocked[5 * w + i] = blocked[i * w + 1] = blocked[i * w + 5] = 1; }
  const { labels, count } = labelRegions(blocked, w, h);
  assert.equal(count, 2);
  assert.notEqual(labels[3 * w + 3], labels[0]);
});

test('가장자리 가까운 끝만 가장자리 밖까지 늘인다', async () => {
  const { extendToEdges } = await load();
  const out = extendToEdges([{ x: 5, y: 50 }, { x: 95, y: 50 }], 100, 100, 10);
  assert.deepEqual(out[0], { x: -2, y: 50 });
  assert.deepEqual(out[out.length - 1], { x: 102, y: 50 });
  const mid = extendToEdges([{ x: 40, y: 50 }, { x: 60, y: 50 }], 100, 100, 10);
  assert.equal(mid.length, 2, '가운데에서 그은 선은 그대로');
});

test('자유곡선은 끝이 시작점 가까이 돌아와야 닫힌 모양', async () => {
  const { isClosedPath } = await load();
  const loop = [{ x: 10, y: 10 }, { x: 50, y: 10 }, { x: 50, y: 50 }, { x: 10, y: 50 }, { x: 12, y: 13 }];
  assert.equal(isClosedPath(loop, 8), true);
  assert.equal(isClosedPath(loop.slice(0, 4), 8), false);
});

test('지연 자르기 선: 옮기기·크기(반대쪽 고정)·돌리기', async () => {
  const g = await load();
  const box = { id: 'm', shape: 'box', points: g.rectPoints({ x: 10, y: 10, w: 40, h: 20 }), angle: 0 };
  const moved = g.moveMark(box, 5, -3);
  assert.deepEqual(g.bboxOf(moved.points), { x: 15, y: 7, w: 40, h: 20 });
  const wider = g.resizeMark(box, 'e', { x: 70, y: 20 });
  assert.deepEqual(g.bboxOf(wider.points), { x: 10, y: 10, w: 60, h: 20 });
  const turned = g.rotateMark(box, { x: 60, y: 20 }, { x: 30, y: 50 });
  near(turned.angle, 90);
  // 돌린 상자를 늘여도 반대쪽 변(서쪽 가운데)은 화면에서 제자리
  const west = () => g.markWorldPoints(turned);
  const before = west();
  const grown = g.resizeMark(turned, 'e', { x: 30, y: 70 });
  const after = g.markWorldPoints(grown);
  const mid = pts => ({ x: (pts[0].x + pts[3].x) / 2, y: (pts[0].y + pts[3].y) / 2 });
  near(mid(before).x, mid(after).x); near(mid(before).y, mid(after).y);
  assert.ok(g.distanceToMark(box, { x: 30, y: 10 }) < 1e-9);
  near(g.distanceToMark(box, { x: 30, y: 20 }), 10);
});

test('직선 선은 끝 손잡이로 그 끝만 옮긴다', async () => {
  const g = await load();
  const line = { id: 'l', shape: 'line', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }], angle: 0 };
  assert.deepEqual(g.markHandles(line).map(h => h.dir), ['p0', 'p1']);
  const next = g.resizeMark(line, 'p1', { x: 20, y: 5 });
  assert.deepEqual(next.points, [{ x: 0, y: 0 }, { x: 20, y: 5 }]);
});

test('꺾은선 선: 꼭짓점 손잡이로 그 점만 옮기고, 닫힌 꺾은선은 닫힌 경로로 고른다', async () => {
  const g = await load();
  const poly = { id: 'p', shape: 'polyline', points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }], angle: 0 };
  assert.deepEqual(g.markHandles(poly).map(h => h.dir), ['v0', 'v1', 'v2']);
  const next = g.resizeMark(poly, 'v1', { x: 20, y: -5 });
  assert.deepEqual(next.points, [{ x: 0, y: 0 }, { x: 20, y: -5 }, { x: 10, y: 10 }]);
  assert.ok(g.distanceToMark(poly, { x: 5, y: 5 }) > 1, '열린 꺾은선은 끝→처음 변이 없다');
  assert.ok(g.distanceToMark({ ...poly, closed: true }, { x: 5, y: 5 }) < 1e-9, '닫힌 꺾은선은 마지막 점→첫 점 변도 선이다');
});
