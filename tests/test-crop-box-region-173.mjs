// 1.7.3 시안 23 「자르기 통일」: 캔버스 자르기(E)는 영역 안만 남긴다(cut-geometry.js cropBoxToRegion).
import assert from "node:assert/strict";
import test from "node:test";

import { cropBoxToRegion } from "../js/cut-geometry.js";
import { IMAGE_SHORTCUTS } from "../js/shortcut-table.js";

const image = (extra = {}) => ({ id: "img", type: "image", src: "data:,", x: 10, y: 20, w: 40, h: 20, rotation: 0, layerId: 1, ...extra });
const rect = (x, y, w, h) => ({ shape: "rect", rect: { x, y, w, h } });
const near = (a, b, eps = 1e-3) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);

test("사각형: 돌리지 않은 그림은 상자와 srcRect를 영역에 맞춘다", () => {
  const before = image(), out = cropBoxToRegion(before, rect(20, 25, 20, 10));
  assert.deepEqual([out.x, out.y, out.w, out.h], [20, 25, 20, 10]);
  assert.deepEqual(out.srcRect, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 });
  assert.equal(out.id, "img", "같은 객체로 남는다(조각으로 나뉘지 않는다)");
  assert.equal(before.srcRect, undefined, "원본은 건드리지 않는다");
});

test("사각형: 그림 밖으로 나간 부분은 그림 범위로 맞추고, 이미 자른 그림 위에 다시 자른다", () => {
  const once = cropBoxToRegion(image(), rect(0, 0, 30, 30));
  assert.deepEqual([once.x, once.y, once.w, once.h], [10, 20, 20, 10]);
  assert.deepEqual(once.srcRect, { x: 0, y: 0, w: 0.5, h: 0.5 });
  const twice = cropBoxToRegion(once, rect(20, 20, 10, 10));
  assert.deepEqual([twice.x, twice.y, twice.w, twice.h], [20, 20, 10, 10]);
  assert.deepEqual(twice.srcRect, { x: 0.25, y: 0, w: 0.25, h: 0.5 });
});

test("사각형: 지우개 자국(cutouts)은 새 상자 기준으로 따라온다", () => {
  const out = cropBoxToRegion(image({ cutouts: [{ id: "c", type: "poly", points: [{ x: 0.5, y: 0.5 }, { x: 0.75, y: 0.5 }, { x: 0.75, y: 0.75 }] }] }), rect(30, 30, 20, 10));
  assert.deepEqual(out.cutouts[0].points, [{ x: 0, y: 0 }, { x: 0.5, y: 0 }, { x: 0.5, y: 0.5 }]);
});

test("걸치지 않으면 null, 그림 전체를 덮으면 그대로", () => {
  assert.equal(cropBoxToRegion(image(), rect(100, 100, 10, 10)), null);
  assert.deepEqual(cropBoxToRegion(image(), rect(0, 0, 100, 100)), image());
  assert.equal(cropBoxToRegion({ id: "r", type: "rect", x: 0, y: 0, w: 10, h: 10 }, rect(0, 0, 5, 5)), null, "그림·SVG 자산만");
});

test("자유형: 바깥을 지우는 마스크를 얹고 보이는 범위로 상자를 좁힌다", () => {
  const out = cropBoxToRegion(image(), { shape: "free", points: [{ x: 20, y: 25 }, { x: 40, y: 25 }, { x: 30, y: 35 }] });
  assert.equal(out.cutouts[0].type, "outside-poly");
  near(out.x, 20, 0.2); near(out.y, 25, 0.2); near(out.w, 20, 0.4); near(out.h, 10, 0.4);
  near(out.srcRect.x, 0.25, 0.01); near(out.srcRect.w, 0.5, 0.01);
  // 마스크 꼭짓점은 좁힌 상자 기준(0~1)
  for (const p of out.cutouts[0].points) assert.ok(p.x > -0.05 && p.x < 1.05 && p.y > -0.05 && p.y < 1.05, JSON.stringify(p));
});

test("돌린 그림은 사각형도 마스크로 자른다(상자 축이 영역과 다르다)", () => {
  const out = cropBoxToRegion(image({ rotation: 30 }), rect(22, 24, 16, 12));
  assert.equal(out.cutouts[0].type, "outside-poly");
  assert.equal(out.cutouts[0].points.length, 4);
  assert.equal(out.rotation, 30);
  assert.ok(out.w < 40 && out.h <= 20);
});

test("단축키 표(12-01 자르기 정리): E = 자르기(CROP), ⌘E = 지연 자르기, ⇧E = 지우개", () => {
  const key = (selector) => IMAGE_SHORTCUTS.find(([s]) => s === selector)?.[1];
  assert.equal(key('[data-tool="CROP"]'), "E");
  assert.equal(key('[data-tool="DELAYED_CUT"]'), "Mod+E");
  assert.equal(key('[data-tool="ERASE"]'), "Shift+E");
  assert.equal(key('[data-tool="CUT"]'), undefined, "옛 가르기는 자르기의 직선·자유곡선으로 합쳤다");
});

test("12-01 cutVectorByBox: 선·도형을 상자로 자르면 안/밖 조각, 안 걸치면 null, 통째로 덮으면 whole", async () => {
  const { cutVectorByBox } = await import("../js/cut-geometry.js");
  const box = { x: 10, y: -5, w: 10, h: 10 };
  const line = cutVectorByBox({ type: "line", p1: { x: 0, y: 0 }, p2: { x: 30, y: 0 } }, box);
  assert.equal(line.inside.length, 1); assert.equal(line.outside.length, 2); assert.equal(line.whole, false);
  assert.ok(cutVectorByBox({ type: "rect", x: 0, y: -10, w: 30, h: 20, rotation: 0 }, box).inside.length === 1);
  assert.equal(cutVectorByBox({ type: "line", p1: { x: 0, y: 20 }, p2: { x: 30, y: 20 } }, box), null);
  assert.equal(cutVectorByBox({ type: "rect", x: 12, y: -2, w: 3, h: 3, rotation: 0 }, box).whole, true);
  assert.equal(cutVectorByBox({ type: "text", x: 12, y: 0 }, box), null, "텍스트는 자르지 않는다");
});
