import assert from "node:assert/strict";
import { face, resolveContact } from "../js/mechanics/surface-contact.js";
import { targetPoint } from "../js/mechanics/anchor-geometry.js";
import { followEndpoints } from "../js/mechanics/endpoint-links.js";
const host = { id: "support", type: "rect", x: 5, y: 11, w: 42, h: 20 };
const box = { id: "load", type: "rect", x: 0, y: 0, w: 13, h: 6 };
const wheel = {
  id: "wheel",
  kind: "mechanics_wheelset",
  x: -120,
  y: -100,
  w: 96,
  h: 64,
  rightMass: false,
  ropeLinks: { right: { id: box.id, edge: 1, t: 0.3 } },
};
const s = { objects: [wheel, box, host] };
for (let edge = 0; edge < 4; edge++)
  for (let i = 0; i < 4; i++)
    for (let rot of [0, -33, 82, 190]) {
      host.rotation = rot;
      box.anchorMount = {
        contact: true,
        own: { id: box.id, edge: i, t: 0.36 },
        host: { id: host.id, edge, t: 0.88 },
      };
      followEndpoints(s);
      const f = face(host, box.anchorMount.host),
        g = face(box, box.anchorMount.own);
      assert.ok(f.nx * g.nx + f.ny * g.ny < -0.999999);
      for (let p of [g.a, g.b]) {
        const dx = p.x - f.a.x,
          dy = p.y - f.a.y,
          u = dx * f.x + dy * f.y;
        assert.ok(
          Math.abs(dx * f.nx + dy * f.ny) < 1e-7 &&
            u >= -1e-7 &&
            u <= f.d + 1e-7,
        );
      }
      const p = targetPoint(wheel, { site: "right" }),
        q = targetPoint(box, wheel.ropeLinks.right);
      assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < 0.01);
    }
assert.equal(
  resolveContact({ ...box, w: 50 }, host, {
    own: { edge: 2, t: 0.5 },
    host: { edge: 0, t: 0.5 },
  }),
  false,
);
console.log(
  "회전한 상자 64개 조합의 밀착, 도르래 연동과 짧은 지지면 거부 통과",
);

host.w = host.h = 4;
followEndpoints(s);
assert.ok(box.anchorMount?.contact);
host.w = 42; host.h = 20;
followEndpoints(s);
assert.ok(box.anchorMount?.contact);
