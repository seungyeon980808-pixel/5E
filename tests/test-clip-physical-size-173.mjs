// 1.7.3(사용자 11-29): 클립보드 그림을 5E_hwp에 넣을 때 실제 크기 — 600 dpi로 복사한 그림이 3배로 들어가던 것.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clipPhysicalSize, pngPhysicalSize } from '../js/clip-physical-size.js';
import { writePngDpi } from '../js/clip-copy.js';

// 1×1 흰 PNG(IHDR·IDAT·IEND)
const PNG1 = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64'));

test('항목의 실제 크기(mm)가 먼저', () => {
  assert.deepEqual(clipPhysicalSize({ mm: { w: 30, h: 20 } }, PNG1, 709, 472), { widthMm: 30, heightMm: 20 });
});
test('mm가 없으면 PNG pHYs로 — 600 dpi면 709화소 = 30mm', () => {
  const png = writePngDpi(PNG1, 600);
  const size = pngPhysicalSize(png, 709, 472);
  assert.ok(Math.abs(size.widthMm - 30.01) < 0.05, String(size.widthMm));
  assert.deepEqual(clipPhysicalSize({}, png, 709, 472), size);
});
test('둘 다 없으면 null(부르는 쪽이 기본 dpi)', () => {
  assert.equal(clipPhysicalSize({}, PNG1, 100, 100), null);
  assert.equal(clipPhysicalSize(null, new Uint8Array([1, 2, 3]), 100, 100), null);
});
