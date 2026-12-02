// 12-02 밤샘 검진 ① 지연 자르기 정리(AI 결과 직접 편집). 지연 자르기(⌘E) 선 조작도 ⌘Z 한 번으로 되돌아간다.
//  · 선 그리기·지우기(⌫)·「모두 취소」는 ⌘Z로 돌아오고 ⌘⇧Z로 다시 된다.
//  · 확정으로 자른 뒤 새 선을 긋고 ⌘Z 하면 방금 그은 선이 먼저 사라지고(앞서 자른 것은 그대로), 한 번 더 ⌘Z 해야 자른 것이 돌아간다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-delayed-cut-undo');
fs.mkdirSync(evidence, { recursive: true });

const marks = page => page.locator(`${P} .ai-cut-path.is-mark`).count();
const pieces = page => page.locator(`${P} img[data-ai-piece]`).count();
const shape = page => page.locator(`${P} [data-ai-cut-shape][aria-pressed="true"]`).getAttribute('data-ai-cut-shape');
async function drag(page, a, b) { await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 8 }); await page.mouse.up(); }
async function until(page, read, want, label) {
  for (let i = 0; i < 60; i++) { if (await read() === want) return; await page.waitForTimeout(100); }
  assert.equal(await read(), want, label);
}

test('AI 지연 자르기 선 조작은 ⌘Z로 선부터 되돌린다', { timeout: 120000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  for (let i = 0; i < 3 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  assert.equal(await shape(page), 'box');
  const b = await panel.locator('.ai-generated-card.is-ai-active-candidate .ai-preview-stage > img').boundingBox();
  const at = (fx, fy) => ({ x: b.x + b.width * fx, y: b.y + b.height * fy });

  await drag(page, at(0.05, 0.08), at(0.3, 0.4));
  await drag(page, at(0.6, 0.5), at(0.92, 0.9));
  assert.equal(await marks(page), 2);
  await page.keyboard.press('ControlOrMeta+z');
  await until(page, () => marks(page), 1, '⌘Z는 방금 그은 선을 지운다');
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await until(page, () => marks(page), 2, '⌘⇧Z는 선을 다시 그린다');

  await page.mouse.click(at(0.6, 0.7).x, at(0.6, 0.7).y);  // 오른쪽 상자 테두리를 눌러 고른다
  await page.keyboard.press('Backspace');
  await until(page, () => marks(page), 1, '⌫로 고른 선을 지운다');
  await page.keyboard.press('ControlOrMeta+z');
  await until(page, () => marks(page), 2, '⌫로 지운 선이 ⌘Z로 돌아온다');

  await panel.locator('[data-ai-cut-cancel-all]').click();
  await until(page, () => marks(page), 0, '모두 취소');
  await page.keyboard.press('ControlOrMeta+z');
  await until(page, () => marks(page), 2, '「모두 취소」도 ⌘Z로 돌아온다');

  await page.keyboard.press('ControlOrMeta+Enter');
  await until(page, () => pieces(page), 2, '확정하면 두 상자가 조각이 된다');
  await until(page, () => marks(page), 0, '확정하면 선이 사라진다');
  await drag(page, at(0.4, 0.1), at(0.55, 0.3));
  await until(page, () => marks(page), 1, '새 선');
  await page.keyboard.press('ControlOrMeta+z');
  await until(page, () => marks(page), 0, '확정 뒤 새 선을 그은 다음 ⌘Z는 그 선부터 지운다');
  assert.equal(await pieces(page), 2, '앞서 자른 조각은 그대로다');
  await page.keyboard.press('ControlOrMeta+z');
  await until(page, () => pieces(page), 0, '한 번 더 ⌘Z 하면 자른 것이 돌아간다');
  assert.deepEqual(errors, []);
});
