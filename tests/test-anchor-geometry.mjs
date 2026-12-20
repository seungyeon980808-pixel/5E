import assert from "node:assert/strict";
import {
  rotate,
  anchorSearch,
  targetPoint,
} from "../js/mechanics/anchor-geometry.js";
import {
  attachLineEnd,
  dragRopeEnd,
  followEndpoints,
} from "../js/mechanics/endpoint-links.js";
import { geometry } from "../js/mechanics/wheelset.js";

function near(a, b) {
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-5, JSON.stringify([a, b]));
}
for (const type of ["rect", "ellipse"]) {
  const t = { id: "b", type, x: 12, y: -6, w: 28, h: 12, rotation: 37 };
  const p = rotate(
    t,
    type === "rect" ? { x: 19, y: -6 } : { x: 26 + 14 * 0.6, y: 6 * 0.8 },
  );
  const s = { objects: [t] };
  const { hit } = anchorSearch(s, p, 0.05, true);
  near(hit.point, p);
  assert.equal(anchorSearch(s, p, -1).hit, null);
  const line = { type: "line", p1: { x: -20, y: 13 }, p2: p };
  s.objects.push(line);
  attachLineEnd(s, line, "p2", 0.05);
  for (const rotation of [0, 37, 90, 135, 270, 361]) {
    Object.assign(t, { w: 48, h: 16, rotation });
    followEndpoints(s);
    near(
      line.p2,
      rotate(
        t,
        type === "rect"
          ? { x: 24, y: -6 }
          : { x: 36 + 24 * 0.6, y: 2 + 8 * 0.8 },
      ),
    );
  }
  line.ropeLinks.p2.mode = "auto";
  for (const rotation of [0, 37, 90, 135, 270, 361]) {
    t.rotation = rotation;
    followEndpoints(s);
    const { x, y } = rotate(t, line.p2, -1),
      u = (x - 36) / 24,
      v = (y - 2) / 8;
    assert.ok(
      Math.abs(
        (type === "rect"
          ? Math.max(Math.abs(u), Math.abs(v))
          : Math.hypot(u, v)) - 1,
      ) < 1e-6,
    );
    assert.ok(Math.abs((line.p2.x - 36) * 11 - (line.p2.y - 2) * -56) < 1e-6);
  }
  line.ropeLinks.p2.mode = "fixed";
  const saved = { ...line.p2 };
  line.p1.y += 31;
  followEndpoints(s);
  near(saved, line.p2);
  for (const movable of [true, false]) {
    const wheel = {
      kind: "mechanics_wheelset",
      x: -87,
      y: -32,
      w: 96,
      h: 64,
      movable,
      rotation: 21,
      angle: 15,
    };
    const point = targetPoint(t, line.ropeLinks.p2);
    Object.assign(
      wheel,
      dragRopeEnd(s, wheel, "right", rotate(wheel, point, -1), 0.01, false),
    );
    const fixed = {...wheel.ropeLinks.right};
    assert.equal(fixed.mode, "fixed");
    // Simulate the old auto connector in a saved document.
    wheel.ropeLinks.right.mode = "auto";
    s.objects.push(wheel);
    for (const angle of [73, 90, -16, 205]) {
      t.rotation = angle;
      t.x += 3;
      t.w += 2;
      wheel.rotation += 11;
      wheel.x -= 4;
      followEndpoints(s);
      assert.deepEqual(wheel.ropeLinks.right, fixed);
      near(rotate(wheel, geometry(wheel).right.end), targetPoint(t, fixed));
    }
    s.objects.pop();
  }
}
const mass={kind:"mechanics_mass",id:"m",x:0,y:0,w:96,h:64};
const link={id:"m",box:0,edge:0,t:.27};
const wire={type:"line",p1:{x:-12,y:-8},p2:targetPoint(mass,link),ropeLinks:{p2:{...link,mode:"auto"}}};
mass.massAngle=32;
followEndpoints({objects:[mass,wire]});
near(wire.p2,targetPoint(mass,link));
assert.equal(wire.ropeLinks.p2.mode,"fixed");
console.log("역학 앵커 회전·확대·이전 자동 연결 고정 및 일반 직선 자동 연결 통과");
