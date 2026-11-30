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

// 12-01 사용자 결정: 라이브러리에서 온 그림은 클립보드를 거쳐 AI 칸으로 가도 문서 출처가 끊기지 않는다.
test('문서 출처(origin): 클립보드 항목 → AI 참고 그림으로 그대로 넘어간다', async () => {
  const { clipOrigin, clipAiReference } = await import('../js/drawer.js');
  const source = { documentId: 'book-b', pageNumber: 3, rect: [0.1, 0.2, 0.5, 0.6], documentTitle: '2024학년도 6월 모의평가' };
  const origin = clipOrigin({ sourceKind: 'unified-library', source, junk: 1 });
  assert.deepEqual(origin, { sourceKind: 'unified-library', source });
  assert.notEqual(origin.source, source);
  assert.deepEqual(clipAiReference({ src: 'data:image/png;base64,AA', name: '자른 그림 1', source: '라이브러리', origin }),
    { dataUrl: 'data:image/png;base64,AA', name: '자른 그림 1', sourceKind: 'unified-library', source });
  // 출처를 모르는 항목(밖에서·옛 항목)은 예전 그대로.
  assert.deepEqual(clipAiReference({ src: 'data:image/png;base64,BB' }), { dataUrl: 'data:image/png;base64,BB', name: '클립보드 그림', sourceKind: 'clipboard' });
  assert.equal(clipOrigin(null), null); assert.equal(clipOrigin({}), null); assert.equal(clipOrigin('라이브러리'), null);
  // 너무 큰 출처는 담지 않는다(종류만).
  assert.deepEqual(clipOrigin({ sourceKind: 'unified-library', source: { blob: 'x'.repeat(30000) } }), { sourceKind: 'unified-library', source: null });
});
