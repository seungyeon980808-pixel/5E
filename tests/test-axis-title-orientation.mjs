// 11-29 시안 3: 축 이름 방향(가로·세로·돌림)이 그래프 데이터에 저장되고 복원 그래프(reconstruction.axes)에도 남는지.
import assert from 'node:assert/strict';
import { axisTitleOrientation, setAxisTitleOrientation, axisTitleBox } from '../js/graph/axis-title-orientation.js';

// 고른 적이 없으면 가로
assert.equal(axisTitleOrientation({}, 'x'), 'horizontal');
assert.equal(axisTitleOrientation({}, 'y'), 'horizontal');
// 복원 그래프는 AI가 정한 방향을 그대로(세로축 지금 동작 유지)
const restored = { reconstruction: { axes: { x: { title: '부피' }, y: { title: '압력', orientation: 'vertical' } } } };
assert.equal(axisTitleOrientation(restored, 'x'), 'horizontal');
assert.equal(axisTitleOrientation(restored, 'y'), 'vertical');

// 고르면 평면과 reconstruction.axes 둘 다에 적힌다
setAxisTitleOrientation(restored, 'y', 'rotate');
assert.equal(restored.labelYOrient, 'rotate');
assert.equal(restored.reconstruction.axes.y.orientation, 'rotate');
setAxisTitleOrientation(restored, 'x', 'vertical');
assert.equal(restored.reconstruction.axes.x.orientation, 'vertical');

// 저장(JSON) 뒤에도 그대로
const saved = JSON.parse(JSON.stringify(restored));
assert.equal(axisTitleOrientation(saved, 'x'), 'vertical');
assert.equal(axisTitleOrientation(saved, 'y'), 'rotate');

// 일반 그래프(복원 아님)도 저장된다
const plain = setAxisTitleOrientation({}, 'y', 'vertical');
assert.deepEqual(JSON.parse(JSON.stringify(plain)), { labelYOrient: 'vertical' });

// 이상한 값은 무시
setAxisTitleOrientation(plain, 'y', 'diagonal');
assert.equal(axisTitleOrientation(plain, 'y'), 'vertical');
assert.equal(axisTitleOrientation({ labelXOrient: 'bad', reconstruction: { axes: { x: { orientation: 'rotate' } } } }, 'x'), 'rotate');

// 배치용 크기: 돌림은 가로·세로가 바뀌고, 세로는 글자 수만큼 쌓인다
assert.deepEqual(axisTitleBox({ w: 20, h: 4 }, 'rotate', 4), { w: 4, h: 20 });
assert.deepEqual(axisTitleBox({ w: 20, h: 4 }, 'horizontal', 4), { w: 20, h: 4 });
const v = axisTitleBox({ w: 20, h: 4 }, 'vertical', 4, 5);
assert.ok(Math.abs(v.w - 4.2) < 1e-9 && Math.abs(v.h - 21) < 1e-9);
console.log('test-axis-title-orientation: ok');

// 1.7.3(11-29 사용자): 세로 축 이름 — 한글은 한 자씩, 괄호로 묶은 단위·기호는 한 덩어리로 가로.
{
  const { verticalAxisLines } = await import('../js/render/graph-label.js');
  assert.deepEqual(verticalAxisLines('압력(P)'), ['압', '력', '(P)']);
  assert.deepEqual(verticalAxisLines('압력 (kPa)'), ['압', '력', '(kPa)']);
  assert.deepEqual(verticalAxisLines('속력(v_0)'), ['속', '력', '(v_0)']);
  assert.deepEqual(verticalAxisLines('전류[A]'), ['전', '류', '[A]']);
  assert.deepEqual(verticalAxisLines('온도'), ['온', '도']);
  assert.deepEqual(verticalAxisLines('pH'), ['p', 'H']);
}
