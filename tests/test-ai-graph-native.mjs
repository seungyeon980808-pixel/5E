// 새 그래프 엔진 설계값 → 5E 객체 그래프 변환(js/ai-graph/to-native.js) 단위 검사. AI·DOM 없음.
// 고정 자료: tests/fixtures/ai-graph-native/*.json — 11-29 작업 사본 설치판에서 새 엔진이 실제로 낸 설계값.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { graphPlanToNativePlan, nativeUnsupportedReason, tuneNativeAxisTitles } from '../js/ai-graph/to-native.js';
import { validateGraphPlan } from '../js/graph/reconstruction-contract.js';

const FIX = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/ai-graph-native');
const load = (n) => JSON.parse(fs.readFileSync(path.join(FIX, n + '.json'), 'utf8'));
const SOURCE = { id: 'description-test', hash: 'sha256:' + '0'.repeat(64), width: 1280, height: 900 };

for (const name of ['force-time-17', 'position-parabola', 'membrane-potential']) {
  test(`${name}: 객체 그래프 설계로 옮기고 검증을 통과한다`, () => {
    const c = graphPlanToNativePlan(load(name), SOURCE);
    assert.equal(c.ok, true, c.reason);
    const v = validateGraphPlan(c.plan, {});
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.ok(!v.blocked, JSON.stringify(v.review));
  });
}

test('17번: 값·눈금 글자(LaTeX)·보조선·곡선 모양이 그대로 옮겨진다', () => {
  const { plan } = graphPlanToNativePlan(load('force-time-17'), SOURCE);
  assert.deepEqual([plan.axes.x.min, plan.axes.x.max, plan.axes.y.min, plan.axes.y.max], [0, 0.09, 0, 880]);
  assert.deepEqual(plan.axes.y.ticks.map((t) => t.label), ['\\frac{3F_0}{4}', 'F_0']);   // 원점 0은 가로축만
  assert.equal(plan.axes.x.ticks[0].label, '0');
  assert.equal(plan.axes.x.title, '접촉 시작 후 시간'); assert.equal(plan.axes.x.unit, 's');
  assert.deepEqual(plan.series.map((s) => s.lineStyle), ['solid', 'dashed']);
  assert.deepEqual(plan.series[0].points, [{ x: 0, y: 0 }, { x: 0.02, y: 800 }, { x: 0.04, y: 0 }]);
  const guides = plan.annotations.filter((a) => a.kind === 'guide');
  assert.deepEqual(guides.map((g) => [g.x, g.y, g.to.x, g.to.y]), [[0, 800, 0.02, 800], [0, 600, 0.04, 600]]);
  assert.deepEqual(plan.annotations.filter((a) => a.kind === 'text').map((a) => a.text), ['A', 'B']);
});

test('식 곡선은 expression으로, 점 보조선은 두 축으로 내린다', () => {
  const { plan } = graphPlanToNativePlan(load('position-parabola'), SOURCE);
  assert.equal(plan.series[0].kind, 'expression');
  assert.ok(plan.series[0].expression.length > 0);
  assert.equal(plan.annotations.filter((a) => a.kind === 'guide').length, 2);
});

test('역방향·로그 가로축은 옮기지 않는다(부르는 쪽이 그림으로 남김)', () => {
  assert.equal(nativeUnsupportedReason(load('hr-diagram')), '역방향 축');
  const c = graphPlanToNativePlan(load('hr-diagram'), SOURCE);
  assert.equal(c.ok, false); assert.equal(c.plan, null);
  assert.equal(nativeUnsupportedReason({ ...load('position-parabola'), xLog: true }), '로그 가로축');
  assert.match(nativeUnsupportedReason(null), /없음/);
  assert.match(nativeUnsupportedReason({ xMin: 0, xMax: 1, yMin: 0, yMax: 1, series: [] }), /곡선/);
});

test('점 이름은 점에서 비켜 두고, 망가진 값은 빼고 계속한다', () => {
  const gp = { xMin: 0, xMax: 10, yMin: 0, yMax: 10, labelX: '시간(s)', labelY: '거리(m)', xTicks: [], yTicks: [],
    series: [{ points: [[0, 0], ['x', 1], [10, 10]] }, { label: '빈 곡선' }], marks: [{ x: 5, y: 5, name: 'P', style: 'filled' }, { x: null, y: 2, name: 'Q' }] };
  const c = graphPlanToNativePlan(gp, SOURCE);
  assert.equal(c.ok, true);
  assert.equal(c.plan.series.length, 1); assert.equal(c.plan.series[0].points.length, 2);
  assert.equal(c.notes.length, 1);
  const name = c.plan.annotations.find((a) => a.text === 'P'), dot = c.plan.annotations.find((a) => a.kind === 'point');
  assert.ok(name.x > dot.x && name.y > dot.y);
  assert.equal(c.plan.annotations.some((a) => a.text === 'Q'), false);
  assert.equal(validateGraphPlan(c.plan, {}).ok, true);
});

test('축 이름은 한 줄로, 세로축 화살표 오른쪽 위·가로축 화살표 오른쪽에 둔다', () => {
  const { plan } = graphPlanToNativePlan(load('membrane-potential'), SOURCE);
  const plane = { type: 'coordplane', labelX: '시간\n(ms)', labelY: '막전위\n(mV)' };
  tuneNativeAxisTitles({ objects: [plane] }, plan);
  assert.equal(plane.labelY, '막전위(mV)'); assert.equal(plane.labelX, '시간(ms)');
  assert.ok(plane.labelYPos.fy < 0 && plane.labelXPos.fx > 1);
  assert.ok(plane.labelXPos.fy > 0 && plane.labelXPos.fy < 1);   // 가로축이 가운데(0 mV)에 있다
});

// 12-14: 원점 이름(O)을 그림 엔진은 그리는데 객체 그래프로 옮기면 빠졌다. 같은 자리 0 눈금은 빼고 원점 이름으로 넘긴다.
test('원점 이름 O를 객체 그래프에 넘기고 0 눈금은 겹치지 않게 뺀다', () => {
  const gp = { xMin: 0, xMax: 3, yMin: 0, yMax: 3, labelX: 'x', labelY: 'y', originLabel: 'O',
    xTicks: [{ value: 0, label: '0' }, { value: 1, label: 'L' }, { value: 2, label: '2L' }], yTicks: [{ value: 0, label: '0' }, { value: 1, label: 'H' }],
    series: [{ expr: '3-x', domain: [0, 3] }], marks: [{ x: 1, y: 2, name: 'P' }], guides: [{ x: 1, y: 2 }, { points: [[2, 0], [2, 1]] }] };
  const src = { id: 's', hash: 'h', width: 1100, height: 900 };
  const c = graphPlanToNativePlan(gp, src);
  assert.equal(c.ok, true);
  assert.equal(c.plan.originLabel, 'O');
  assert.deepEqual(c.plan.axes.x.ticks.map((t) => t.label), ['L', '2L']);
  assert.deepEqual(c.plan.axes.y.ticks.map((t) => t.label), ['H']);
  assert.equal(c.plan.annotations.filter((a) => a.kind === 'guide').length, 3, '점 보조선 2 + 선분 보조선 1');
  const plane = { type: 'coordplane' };
  tuneNativeAxisTitles({ objects: [plane] }, c.plan);
  assert.equal(plane.showOrigin, true); assert.equal(plane.labelOrigin, 'O');
  // 원점 이름이 없거나 0이면 예전 그대로
  const c0 = graphPlanToNativePlan({ ...gp, originLabel: '0' }, src);
  assert.equal(c0.plan.originLabel, undefined); assert.ok(c0.plan.axes.x.ticks.some((t) => t.value === 0));
  const p0 = { type: 'coordplane' }; tuneNativeAxisTitles({ objects: [p0] }, c0.plan); assert.equal(p0.showOrigin, undefined);
});
