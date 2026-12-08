// 12-07 시안(지시선라벨칸 ④): AI 라벨 편집에서 지시선 가운데를 끌면 글자·선·끝점이 통째로 평행 이동한다.
// 끝점은 그림 안(0~1)에서 멈추고, 모양(끝점과 글자의 상대 위치)은 그대로다. 할로 정도 네 칸은 그리기 객체까지 간다.
const assert = require('node:assert/strict');
const test = require('node:test');

const modelPromise = import('../js/ai-label-edit-model.js');
const near = (a, b, eps = 1e-9) => Math.abs(a - b) < eps;

test('moveLeaderWhole translates text, leader routes and every endpoint together', async () => {
  const { moveLeaderWhole } = await modelPromise;
  const label = { id: 'a', mode: 'leader', position: { x: .6, y: .6 }, anchor: { x: .5, y: .5 }, elbow: { x: .55, y: .5 },
    leaderRoutes: [{ kind: 'straight', start: { x: .6, y: .6 }, target: { x: .5, y: .5 }, controls: [{ x: .55, y: .55 }] }] };
  const moved = moveLeaderWhole(label, .1, -.05);
  assert.ok(near(moved.dx, .1) && near(moved.dy, -.05));
  for (const [p, x, y] of [[label.position, .7, .55], [label.anchor, .6, .45], [label.elbow, .65, .45],
    [label.leaderRoutes[0].start, .7, .55], [label.leaderRoutes[0].target, .6, .45], [label.leaderRoutes[0].controls[0], .65, .5]])
    assert.ok(near(p.x, x) && near(p.y, y), JSON.stringify(p));
});

test('moveLeaderWhole stops where an endpoint reaches the picture edge, keeping the shape', async () => {
  const { moveLeaderWhole } = await modelPromise;
  const label = { id: 'a', mode: 'leader', position: { x: .5, y: .5 }, anchor: { x: .9, y: .2 } };
  const moved = moveLeaderWhole(label, .3, -.4);
  assert.ok(near(moved.dx, .1) && near(moved.dy, -.2));
  assert.ok(near(label.anchor.x, 1) && near(label.anchor.y, 0));
  assert.ok(near(label.position.x - label.anchor.x, -.4) && near(label.position.y - label.anchor.y, .3), 'relative shape kept');
});

test('leaderPoints and leaderSegments describe the grab targets on the picture', async () => {
  const { leaderPoints, leaderSegments } = await modelPromise;
  const legacy = { mode: 'leader', position: { x: .6, y: .6 }, anchor: { x: .5, y: .5 }, elbow: { x: .55, y: .5 }, extraAnchors: [{ x: .4, y: .4 }] };
  assert.deepEqual(leaderPoints(legacy).ends.map(([part]) => part), ['anchor', 'extra:0']);
  assert.equal(leaderSegments(legacy).length, 3);
  const routed = { mode: 'leader', position: { x: .6, y: .6 }, anchor: { x: .5, y: .5 },
    leaderRoutes: [{ start: { x: .6, y: .6 }, target: { x: .5, y: .5 }, controls: [] }] };
  assert.deepEqual(leaderPoints(routed).ends.map(([part]) => part), ['route:0:target']);
  assert.deepEqual(leaderSegments(routed), [[{ x: .6, y: .6 }, { x: .5, y: .5 }]]);
  assert.deepEqual(leaderSegments({ mode: 'text', position: { x: 0, y: 0 } }), []);
});

test('halo levels (0 · 0.07 · 0.13 · 0.34) reach the drawn label objects; unset stays the drawing default', async () => {
  const { LABEL_HALO_LEVELS } = await modelPromise;
  assert.deepEqual([...LABEL_HALO_LEVELS], [0, .07, .13, .34]);
  // 그리기(labelEditObjects)는 글꼴 측정이 필요해 브라우저 검사(probe)에서 본다. 여기서는 오른쪽 칸과 같은 네 칸인지만 확인한다.
  const source = require('node:fs').readFileSync(require('node:path').join(__dirname, '../js/ai-inline-label-editor.js'), 'utf8');
  assert.match(source, /HALO_LEVELS = \[\[0,'끔'\],\[\.07,'얇게'\],\[\.13,'보통'\],\[\.34,'굵게'\]\]/);
});
