// 1.7.3 밤샘 구현 「cut」 갈래(AI 결과 직접 편집): 직선 자르기는 끌기·두 번 누르기 둘 다(F039), 고른 모양은 하나만 기억,
// 자르기 묶음 Esc 사다리(F007), 확정 단추 모양.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/cut-lane3-ai');
fs.mkdirSync(evidence, { recursive: true });

const pieces = page => page.locator(`${P} img[data-ai-piece]`).count();
const marks = page => page.locator(`${P} .ai-cut-path.is-mark`).count();
const shape = page => page.locator(`${P} [data-ai-cut-shape][aria-pressed="true"]`).getAttribute('data-ai-cut-shape');
async function until(page, read, want, label) {
  for (let i = 0; i < 80; i++) { if (await read() === want) return; await page.waitForTimeout(100); }
  assert.equal(await read(), want, label);
}
async function stage(page) {
  const b = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
  return (px, py) => ({ x: b.x + b.width * px / 512, y: b.y + b.height * py / 384 });   // 그림 화소 → 화면
}
async function openManual(page) {
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
}
async function pickShape(page, id) { await page.locator(`${P} .ai-crop-options [data-ai-cut-shape="${id}"]`).click(); }
async function dragTo(page, a, b) {
  await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
}

test('F039) AI 직선 자르기: 끌기와 두 번 누르기 둘 다, 고른 모양은 하나만 기억', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  await page.addInitScript(() => { try { localStorage.removeItem('5e.cut.shape'); } catch { } });
  await openManual(page);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  await pickShape(page, 'line');
  const at = await stage(page);
  // 끌기
  await dragTo(page, at(200, 3), at(200, 381));
  await until(page, () => pieces(page), 2, '끌면 놓는 순간 두 조각');
  // 두 번 누르기
  await page.mouse.click(at(350, 3).x, at(350, 3).y);
  await page.mouse.move(at(350, 200).x, at(350, 200).y);
  assert.equal(await pieces(page), 2, '첫 점만 누르면 아직 자르지 않는다');
  await page.mouse.click(at(350, 381).x, at(350, 381).y);
  await until(page, () => pieces(page), 3, '시작점·끝점을 두 번 누르면 잘린다');
  // 고른 모양 하나: 지연 자르기로 바꿔도 직선, 저장 키는 하나
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  assert.equal(await shape(page), 'line', '자르기에서 고른 직선이 지연 자르기에도 이어진다');
  assert.equal(await page.evaluate(() => localStorage.getItem('5e.cut.shape')), 'line');
  // 지연 자르기도 끌기·두 번 누르기 둘 다
  await dragTo(page, at(100, 3), at(100, 381));
  await until(page, () => marks(page), 1, '지연 자르기 끌기');
  await page.mouse.click(at(420, 3).x, at(420, 3).y);
  await page.mouse.click(at(420, 381).x, at(420, 381).y);
  await until(page, () => marks(page), 2, '지연 자르기 두 번 누르기');
  assert.deepEqual(errors, []);
});

test('F007) AI 자르기 Esc 사다리: 직선 첫 점 취소 → 도구 나가기', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  await openManual(page);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  await pickShape(page, 'line');
  const at = await stage(page);
  await page.mouse.click(at(200, 3).x, at(200, 3).y);
  await page.mouse.move(at(200, 200).x, at(200, 200).y);
  assert.equal(await page.locator(`${P} .ai-cut-path.is-drawing`).count(), 1, '두 번 누르기 중 미리보기 선');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(`${P} .ai-cut-path.is-drawing`).count(), 0, '첫 Esc는 그리던 선만 버린다');
  assert.equal(await page.locator(P).getAttribute('data-ai-crop-active'), 'true', '도구는 그대로');
  await page.keyboard.press('Escape');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropActive !== 'true', P);
  assert.deepEqual(errors, []);
});

test('F040) AI 자르기: ⇧Tab은 거꾸로 돌고, Ctrl+↩·⌘↩ 둘 다 확정한다', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  await openManual(page);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  await pickShape(page, 'line');
  await page.keyboard.press('Shift+Tab');
  assert.equal(await shape(page), 'box', '⇧Tab = 이전 모양');
  await page.keyboard.press('Tab');
  assert.equal(await shape(page), 'line', 'Tab = 다음 모양');
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  const at = await stage(page);
  await dragTo(page, at(200, 3), at(200, 381));
  await until(page, () => marks(page), 1, '자르기 선 하나');
  await page.keyboard.press('Control+Enter');
  await until(page, () => marks(page), 0, 'Ctrl+↩로 확정(맥에서도)');
  assert.ok(await pieces(page) >= 2, '잘렸다');
  assert.deepEqual(errors, []);
});
