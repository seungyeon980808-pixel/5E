import assert from "node:assert/strict";
import { ropePath } from "../js/mechanics/rope-route.js";
import { followEndpoints, wouldCycle } from "../js/mechanics/endpoint-links.js";
const rope = {
  id: "r",
  type: "spring",
  springStyle: "line",
  p1: { x: -20, y: 18 },
  p2: { x: 24, y: 18 },
};
const a = {
  id: "a",
  type: "apparatus",
  kind: "pulley",
  variant: "guideFixed",
  x: -12,
  y: -4,
  w: 8,
  h: 8,
};
const b = { ...a, id: "b", variant: "guideMoving", x: 4, y: 3, w: 10, h: 10 };
const s = { objects: [rope, a, b] };
for (const side of [1, -1])
  for (const other of [1, -1]) {
    rope.ropeRoute = [
      { id: "a", side },
      { id: "b", side: other },
    ];
    followEndpoints(s);
    assert(wouldCycle(s, b, rope));
    const { edges, invalid } = ropePath(rope);
    assert(!invalid);
    const lines = edges.filter(
      ([p, q]) => Math.hypot(q.x - p.x, q.y - p.y) > 1,
    );
    assert.equal(lines.length, 3);
    for (const [i, c] of rope.ropeRoute.entries()) {
      for (const j of [i, i + 1]) {
        const [p, q] = lines[j],
          t = lines[j][j === i ? 1 : 0];
        assert(
          Math.abs((t.x - c.x) * (q.x - p.x) + (t.y - c.y) * (q.y - p.y)) <
            1e-8,
        );
        assert(Math.abs(Math.hypot(t.x - c.x, t.y - c.y) - c.r) < 1e-8);
      }
    }
  }
rope.ropeBreak = { segment: 2, gap: 4, t: 0.5 };
assert.equal(ropePath(rope).d.match(/M/g).length, 2);
s.objects.pop();
followEndpoints(s);
assert.equal(rope.ropeRoute.length, 1);
assert.equal(rope.ropeBreak.segment, 1);
rope.p1 = { x: -8, y: 0 };
assert(ropePath(rope).invalid);
assert(!/NaN|Infinity/.test(ropePath(rope).d));
console.log("도르래 접선 4조합·순환 방지·끊어짐·삭제·겹침 통과");
