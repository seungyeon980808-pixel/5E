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

test('같은 그림 견주기: 손대지 않은 그림 객체만 원본으로, 자르기·지우개·돌리기가 있으면 항목 그림으로', async () => {
  const { clipPictureKey } = await import('../js/drawer.js');
  const img = { type: 'image', src: 'data:A' };
  assert.equal(clipPictureKey({ src: 'data:R1', objects: [img] }), 'data:A');
  assert.equal(clipPictureKey({ src: 'data:R2', objects: [{ ...img, srcRect: { x: .1, y: 0, w: .5, h: 1 } }] }), 'data:R2');
  assert.equal(clipPictureKey({ src: 'data:R3', objects: [{ ...img, cutouts: [{}] }] }), 'data:R3');
  assert.equal(clipPictureKey({ src: 'data:R4', objects: [{ ...img, rotation: 90 }] }), 'data:R4');
  assert.equal(clipPictureKey({ src: 'data:R5', objects: [{ ...img, srcRect: { x: 0, y: 0, w: 1, h: 1 }, opacity: 1 }] }), 'data:A');
  assert.equal(clipPictureKey({ src: 'data:R6', objects: [img, { type: 'labeler' }] }), 'data:R6');
});

test('AI 라벨 계획을 품은 그림 객체는 편집 가능 그림이고, 원본 그림과 합치지 않는다', async () => {
  const { clipPictureKey, clipItemEditable } = await import('../js/drawer.js');
  const ai = { type: 'image', src: 'data:A', aiEditableLabelPlan: { labels: [{ id: 'l1', text: '무선장치' }] } };
  assert.equal(clipKindFor([ai]), 'obj');
  assert.equal(clipItemEditable({ objects: [ai] }), true);
  assert.equal(clipItemEditable({ objects: [{ type: 'image', src: 'data:A' }] }), false);
  assert.equal(clipPictureKey({ src: 'data:R', objects: [ai] }), 'data:R');
});
