// 12-02 안정화 2차 ⑩ 자르기 정리 A: 채운 도형을 자르면 자른 자리에 테두리가 두 번 그어지던 문제.
// 조각은 「자른 변」 번호(cutEdges)를 들고 다니고, 다시 잘라도 번호가 새 조각에 맞게 다시 매겨진다.
import assert from "node:assert/strict";
import test from "node:test";

import { cutObject, cutVectorByBox } from "../js/cut-geometry.js";

const rect = (extra = {}) => ({ id: "r", type: "rect", x: 0, y: 0, w: 20, h: 20, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, fillLevel: 30, layerId: 1, order: 0, ...extra });
const edge = (P, i) => [P[i], P[(i + 1) % P.length]];
// 변 i가 x=c 또는 y=c 위의 선(자른 선)인가
const onLine = ([a, b], axis, c) => Math.abs(a[axis] - c) < 1e-6 && Math.abs(b[axis] - c) < 1e-6;
const outerEdge = ([a, b]) => ["x", "y"].some((k) => [0, 20].some((c) => onLine([a, b], k, c)));

function checkPiece(p) {
  assert.equal(p.type, "polyline"); assert.equal(p.closed, true);
  const cut = new Set(p.cutEdges || []);
  for (let i = 0; i < p.points.length; i++) {
    const e = edge(p.points, i);
    assert.equal(cut.has(i), !outerEdge(e), `변 ${i} ${JSON.stringify(e)}: 바깥 테두리면 긋고, 자른 자리면 안 긋는다`);
  }
}

test("채운 사각형을 한 번 자르면 두 조각 모두 자른 변 하나만 표시된다", () => {
  const out = cutObject(rect(), "freehand", { path: [{ x: 10, y: -5 }, { x: 10, y: 25 }] });
  assert.equal(out.length, 2);
  for (const p of out) { checkPiece(p); assert.equal(p.cutEdges.length, 1); }
});

test("두 선으로 4조각(다시 자르기): 안쪽 자른 자리는 모두 자른 변, 바깥 테두리는 그대로", () => {
  const first = cutObject(rect(), "freehand", { path: [{ x: 10, y: -5 }, { x: 10, y: 25 }] });
  const pieces = first.flatMap((p) => cutObject(p, "freehand", { path: [{ x: -5, y: 10 }, { x: 25, y: 10 }] }) || [p]);
  assert.equal(pieces.length, 4);
  for (const p of pieces) { checkPiece(p); assert.equal(p.cutEdges.length, 2, JSON.stringify(p)); }
});

test("상자 자르기(네 변을 늘여 자름)도 바깥 조각들 사이의 자른 자리에 테두리가 없다", () => {
  const res = cutVectorByBox(rect(), { x: 5, y: 5, w: 10, h: 10 });
  assert.ok(res && !res.whole);
  for (const p of [...res.inside, ...res.outside]) checkPiece(p);
  assert.equal(res.inside[0].cutEdges.length, 4, "안 조각은 네 변이 모두 자른 변");
});

test("윤곽선만 있는 도형·채운 원도 규칙을 지킨다", () => {
  const hollow = cutObject(rect({ fillNone: true }), "freehand", { path: [{ x: 10, y: -5 }, { x: 10, y: 25 }] });
  for (const p of hollow) assert.equal(p.cutEdges, undefined, "열린 호 조각에는 자른 변 표시가 없다");
  const circle = cutObject({ ...rect(), type: "ellipse" }, "freehand", { path: [{ x: 10, y: -5 }, { x: 10, y: 25 }] });
  for (const p of circle) assert.deepEqual(p.cutEdges.length, 1, "원 조각은 자른 현 하나만 자른 변");
});

test("채운 닫힌 곡선 조각은 꺾은선으로 — 자른 곧은 변이 휘지 않는다", () => {
  const curve = { id: "c", type: "curve", closed: true, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 20 }, { x: 0, y: 20 }], strokeLevel: 0, strokeWidth: 0.35, fillLevel: 30, rotation: 0 };
  const out = cutObject(curve, "freehand", { path: [{ x: 10, y: -5 }, { x: 10, y: 25 }] });
  assert.equal(out.length, 2);
  for (const p of out) { assert.equal(p.type, "polyline"); assert.equal(p.cutEdges.length, 1); }
});
