'use strict';
// 1.7.3 시안 23 「자르기 통일」: AI 결과 그림을 자르면(영역 안만 남김) 라벨 좌표를 새 그림 기준으로 옮긴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const load = () => import(pathToFileURL(path.join(__dirname, '..', 'js', 'ai-label-plan-crop.js')).href);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≈ ${b}`);
const plan = () => ({ version: 4, frozen: true, paperGrow: true, measuredLabelSize: .04,
  relationGroups: [{ id: 'g1', labelIds: ['in', 'out'] }, { id: 'g2', labelIds: ['in', 'lead'] }],
  labels: [
    { id: 'in', mode: 'text', text: '광원', position: { x: .6, y: .3 }, anchor: { x: .6, y: .3 }, manualStyle: { size: .05 }, measuredSize: .03,
      typography: { bounds: { x: .55, y: .27, w: .1, h: .06 } } },
    { id: 'out', mode: 'text', text: '바깥', position: { x: .2, y: .8 }, anchor: { x: .2, y: .8 } },
    { id: 'lead', mode: 'leader', text: 'A', position: { x: .8, y: .2 }, anchor: { x: .7, y: .4 }, elbow: { x: .75, y: .2 }, extraAnchors: [{ x: .65, y: .45 }],
      leaderRoutes: [{ kind: 'polyline', start: { x: .8, y: .2 }, target: { x: .7, y: .4 }, controls: [{ x: .75, y: .2 }] }] },
    { id: 'half', mode: 'leader', text: 'B', position: { x: .1, y: .2 }, anchor: { x: .6, y: .4 } },
    { id: 'dim', mode: 'text', text: 'L', position: { x: .7, y: .45 }, anchor: { x: .7, y: .45 }, dimension: { a: { x: .6, y: .45 }, b: { x: .8, y: .45 } } },
    { id: 'dim-out', mode: 'text', text: 'M', position: { x: .7, y: .45 }, anchor: { x: .7, y: .45 }, dimension: { a: { x: .3, y: .45 }, b: { x: .8, y: .45 } } },
  ] });
const RECT = { x: .5, y: .1, w: .4, h: .4 };

test('영역 안 라벨은 새 그림 기준 좌표로 옮기고, 영역 밖 라벨은 뺀다', async () => {
  const { cropLabelPlan } = await load();
  const source = plan(), next = cropLabelPlan(source, RECT);
  assert.deepEqual(next.labels.map(label => label.id), ['in', 'lead', 'dim']);
  const [text, leader, dim] = next.labels;
  near(text.position.x, .25); near(text.position.y, .5); near(text.anchor.x, .25);
  near(text.typography.bounds.x, .125); near(text.typography.bounds.w, .25); near(text.typography.bounds.h, .15);
  near(leader.anchor.x, .5); near(leader.anchor.y, .75); near(leader.elbow.x, .625); near(leader.extraAnchors[0].y, .875);
  near(leader.leaderRoutes[0].start.x, .75); near(leader.leaderRoutes[0].target.y, .75); near(leader.leaderRoutes[0].controls[0].x, .625);
  near(dim.dimension.a.x, .25); near(dim.dimension.b.x, .75);
  // 원본 계획은 그대로
  assert.equal(source.labels.length, 6); assert.equal(source.labels[0].position.x, .6);
});

test('글자 크기(그림 높이 대비)는 높이가 줄어든 만큼 키워 화면의 크기를 지킨다', async () => {
  const { cropLabelPlan } = await load();
  const next = cropLabelPlan(plan(), RECT);
  near(next.labels[0].manualStyle.size, .05 / .4); near(next.labels[0].measuredSize, .03 / .4); near(next.measuredLabelSize, .04 / .4);
});

test('빠진 라벨은 묶음에서도 빠지고, 하나만 남은 묶음은 없앤다 · 판 늘림 표시는 지운다', async () => {
  const { cropLabelPlan } = await load();
  const next = cropLabelPlan(plan(), RECT);
  assert.deepEqual(next.relationGroups, [{ id: 'g2', labelIds: ['in', 'lead'] }]);
  assert.equal('paperGrow' in next, false);
});

test('자유형은 모양 안에 있는 라벨만 남긴다(좌표는 둘러싼 사각형 기준)', async () => {
  const { cropLabelPlan } = await load();
  // 왼쪽 위 세모 — 사각형의 오른쪽 아래 절반은 모양 밖
  const triangle = [{ x: .5, y: .1 }, { x: .9, y: .1 }, { x: .5, y: .5 }];
  const next = cropLabelPlan(plan(), RECT, triangle);
  assert.deepEqual(next.labels.map(label => label.id), ['in']);
  near(next.labels[0].position.x, .25);
});

test('라벨이 없는 계획·빈 영역', async () => {
  const { cropLabelPlan } = await load();
  assert.equal(cropLabelPlan(null, RECT), null);
  assert.deepEqual(cropLabelPlan({ frozen: true, labels: [] }, RECT).labels, []);
  assert.throws(() => cropLabelPlan(plan(), { x: 0, y: 0, w: 0, h: 1 }), RangeError);
});
