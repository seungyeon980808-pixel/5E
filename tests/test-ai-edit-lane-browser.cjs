// 1.7.3 AI 결과 직접 편집(갈래 ai-edit).
//  F037) 지우개가 따로 옮기던 조각을 바탕에 합치지 않는다 — 문지른 곳만 지운다(바탕이든 조각이든).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-edit-lane');
fs.mkdirSync(evidence, { recursive: true });

const pieces = page => page.locator(`${P} img[data-ai-piece]`).count();
const shape = page => page.locator(`${P} [data-ai-cut-shape][aria-pressed="true"]`).getAttribute('data-ai-cut-shape');
async function until(page, read, want, label) {
  for (let i = 0; i < 80; i++) { if (await read() === want) return; await page.waitForTimeout(100); }
  assert.equal(await read(), want, label);
}
async function stage(page) {
  const b = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
  return (px, py) => ({ x: b.x + b.width * px / 512, y: b.y + b.height * py / 384 });   // 그림 화소 → 화면
}
async function open(t, options = {}) {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true, ...options });
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  return { page, errors };
}
// 상자 잘라내기로 왼쪽 위 모서리(테두리 일부)를 조각 하나로.
async function cutPiece(page) {
  const at = await stage(page);
  await page.mouse.move(at(256, 192).x, at(256, 192).y);
  await page.keyboard.press('e');
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  await page.mouse.move(at(15, 25).x, at(15, 25).y); await page.mouse.down();
  await page.mouse.move(at(150, 150).x, at(150, 150).y, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await until(page, () => pieces(page), 1, '잘라낸 조각');
  return at;
}
async function rub(page, at, from, to) {
  await page.mouse.move(at(...from).x, at(...from).y); await page.mouse.down();
  await page.mouse.move(at(...to).x, at(...to).y, { steps: 10 }); await page.mouse.up();
}
const pieceAlpha = (page, points) => page.evaluate(async ({ P, points }) => {
  const img = document.querySelector(`${P} img[data-ai-piece]`); if (!img) return null;
  await img.decode().catch(() => {});
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const x0 = 15, y0 = 25; // cutPiece 상자 왼쪽 위
  return points.map(([x, y]) => g.getImageData(x - x0, y - y0, 1, 1).data[3]);
}, { P, points });

test('F037) 지우개는 조각을 바탕에 합치지 않고 문지른 곳만 지운다', { timeout: 150000 }, async t => {
  const { page, errors } = await open(t);
  const at = await cutPiece(page);
  // 조각에서 먼 곳(오른쪽 아래 테두리)을 지운다 → 조각은 그대로 조각
  await page.keyboard.press('Shift+E');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiLocalEraseActive === 'true', P);
  await rub(page, at, [440, 320], [460, 340]);
  await page.waitForFunction(P => !document.querySelector(P)?.dataset.aiEraseBusy, P).catch(() => {});
  await page.waitForTimeout(1200);
  assert.equal(await pieces(page), 1, '조각과 먼 곳을 지워도 조각은 따로 남는다(바탕에 합치지 않음)');
  await page.screenshot({ path: path.join(evidence, 'f037-after-erase-far.png') });
  // 조각 위(왼쪽 테두리 선 x=40, y=60~140)를 가로질러 문지른다 → 조각의 그 자리만 비고 조각은 남는다
  await rub(page, at, [30, 100], [55, 100]);
  await page.waitForTimeout(1200);
  assert.equal(await pieces(page), 1, '조각 위를 지워도 조각은 조각으로 남는다');
  const [rubbed, kept] = await pieceAlpha(page, [[40, 100], [40, 60]]);
  assert.equal(rubbed, 0, '조각의 문지른 자리는 비었다');
  assert.ok(kept > 0, '조각의 나머지 선은 그대로');
  assert.deepEqual(errors, []);
});
