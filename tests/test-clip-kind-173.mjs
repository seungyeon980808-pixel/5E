// 1.7.3(사용자 11-29): 클립보드 카드의 속성은 든 객체로 정한다 — 그림 한 장뿐인 것을 「편집 가능 그림」이라 하지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clipKindFor } from '../js/drawer.js';

test('그림 객체 하나뿐이면 그림', () => {
  assert.equal(clipKindFor([{ type: 'image', src: 'data:' }], 'obj'), 'img');
  assert.equal(clipKindFor([{ type: 'image' }, { type: 'image' }], 'obj'), 'img');
});
test('라벨·도형·화살표가 하나라도 있으면 편집 가능 그림', () => {
  assert.equal(clipKindFor([{ type: 'image' }, { type: 'labeler' }]), 'obj');
  assert.equal(clipKindFor([{ type: 'rect' }]), 'obj');
});
test('그래프·수식·글', () => {
  assert.equal(clipKindFor([{ type: 'coordplane' }, { type: 'funcgraph' }]), 'graph');
  assert.equal(clipKindFor([{ type: 'formula', text: 'x^2' }]), 'eq');
  assert.equal(clipKindFor([{ type: 'text', text: '가' }]), 'text');
  assert.equal(clipKindFor([{ type: 'text' }, { type: 'formula' }]), 'obj');
});
test('객체가 없으면 받은 속성 그대로', () => {
  assert.equal(clipKindFor(null, 'graph'), 'graph');
  assert.equal(clipKindFor([], 'nope'), 'img');
});
