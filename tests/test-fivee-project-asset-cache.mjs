// 시험지 자동 저장은 바뀌지 않은 그림을 매번 다시 풀지(base64) 않는다(F054). 묶은 결과는 그대로 열린다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildFiveEProject, parseFiveEProject } from '../js/fivee-project.js';

const png = n => 'data:image/png;base64,' + Buffer.from(Uint8Array.from({ length: 200_000 }, (_, i) => (i * n) & 255)).toString('base64');
const hwpx = Uint8Array.from([0x50, 0x4b, 3, 4, 1, 2, 3, 4]);

function countAtob(run) {
  const original = globalThis.atob;
  let calls = 0;
  globalThis.atob = value => { calls++; return original(value); };
  try { return { result: run(), calls }; } finally { globalThis.atob = original; }
}

test('같은 그림으로 다시 묶으면 base64를 다시 풀지 않고, 결과는 그대로 열린다', async () => {
  const a = png(3), b = png(7);
  const build = (srcs, documentBytes = hwpx) => buildFiveEProject({ kind: 'exam', projectId: 'p1', name: '시험', documentBytes, figures: [], workspace: { drawing: { pages: [{ objects: srcs.map((src, i) => ({ id: 'i' + i, type: 'image', src })) }] } } });
  const first = countAtob(() => build([a, b]));
  assert.equal(first.calls, 2);
  const second = countAtob(() => build([a, b]));
  assert.equal(second.calls, 0, '바뀌지 않은 그림은 다시 풀지 않는다');
  const third = countAtob(() => build([a, png(11)]));
  assert.equal(third.calls, 1, '바뀐 그림만 푼다');
  for (const blob of [first.result, second.result, third.result]) {
    const parsed = parseFiveEProject(new Uint8Array(await blob.arrayBuffer()));
    assert.equal(parsed.kind, 'exam');
    assert.deepEqual([...parsed.documentBytes], [...hwpx]);
  }
  const parsed = parseFiveEProject(new Uint8Array(await second.result.arrayBuffer()));
  assert.deepEqual(parsed.workspace.drawing.pages[0].objects.map(o => o.src), [a, b]);
  assert.deepEqual(new Uint8Array(await first.result.arrayBuffer()), new Uint8Array(await second.result.arrayBuffer()));
});
