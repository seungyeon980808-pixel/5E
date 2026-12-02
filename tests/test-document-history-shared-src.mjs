// 안내선 지우기·도화지 크기 적용의 되돌리기 기록은 그림 글자열(data URL)을 문자열로 옮겨 적지 않는다(F022·F045).
// JSON.stringify를 거친 글자 수를 세어, 기록 한 칸이 그림 크기만큼의 문자열 복사를 하지 않는지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { captureDocumentSnapshot, commitDocumentHistory } from '../js/document-history.js';

const BIG = 'data:image/png;base64,' + 'A'.repeat(2_000_000);

function makeState() {
  const objects = [];
  for (let i = 0; i < 4; i++) objects.push({ id: `img${i}`, type: 'image', x: i, y: 0, w: 10, h: 10, src: BIG + i });
  for (let i = 0; i < 50; i++) objects.push({ id: `r${i}`, type: 'rect', x: i, y: i, w: 5, h: 5, fill: '#000' });
  return {
    objects,
    guides: [{ id: 'g1', axis: 'x', position: 10 }, { id: 'g2', axis: 'y', position: 20 }],
    artboard: { x: 0, y: 0, w: 800, h: 600 },
    layers: [{ id: 'L1', name: '레이어 1' }],
    undoStack: [],
    redoStack: [],
  };
}

function countStringified(run) {
  const original = JSON.stringify;
  let chars = 0;
  JSON.stringify = function (...args) {
    const out = original.apply(this, args);
    if (typeof out === 'string') chars += out.length;
    return out;
  };
  try { return { result: run(), chars }; } finally { JSON.stringify = original; }
}

test('안내선 지우기 기록은 그림 글자열을 문자열로 옮겨 적지 않는다', () => {
  const s = makeState();
  const { chars } = countStringified(() => {
    const snapshot = captureDocumentSnapshot(s);
    s.guides = s.guides.filter((g) => g.id !== 'g1');
    return commitDocumentHistory(s, snapshot);
  });
  assert.equal(s.undoStack.length, 1);
  assert.ok(chars < 200_000, `JSON.stringify를 거친 글자 수 ${chars}`);
});

test('기록은 JSON 왕복과 같은 내용이고 상태와 객체를 나누어 쓰지 않는다', () => {
  const s = makeState();
  const snapshot = captureDocumentSnapshot(s);
  assert.deepEqual(snapshot.objects, JSON.parse(JSON.stringify(s.objects)));
  assert.deepEqual(snapshot.guides, s.guides);
  assert.deepEqual(snapshot.artboard, s.artboard);
  assert.deepEqual(snapshot.layers, s.layers);
  assert.notEqual(snapshot.objects[0], s.objects[0]);
  assert.notEqual(snapshot.artboard, s.artboard);
  s.objects[0].x = 99;
  assert.equal(snapshot.objects[0].x, 0);
});

test('바뀐 것이 없으면 기록을 남기지 않고, 그림 src만 바뀌어도 기록을 남긴다', () => {
  const s = makeState();
  assert.equal(commitDocumentHistory(s, captureDocumentSnapshot(s)), false);
  const snapshot = captureDocumentSnapshot(s);
  s.objects[1].src = BIG + 'changed';
  assert.equal(commitDocumentHistory(s, snapshot), true);
  const snap2 = captureDocumentSnapshot(s);
  s.artboard.w = 900;
  assert.equal(commitDocumentHistory(s, snap2), true);
  assert.equal(s.undoStack.length, 2);
});
