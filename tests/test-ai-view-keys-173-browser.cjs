// 1.7.3 우선순위 카드 6·16·24(결정 24-A): AI 결과 편집 「원본 · 수정본 · 비교」 키.
// 그림 칸 Tab = 원본→수정본→비교→원본(⇧Tab 거꾸로), 자르기를 쥐면 Tab = 자르기 모양, 단추 초점이면 원래 Tab.
// ⌥1·⌥2·⌥3 바로 가기, ⌥를 누르고 있을 때만 단추에 키 표시, ⌥3은 마지막 비교 방식(처음 좌우).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, verifiedPlan } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || path.join(__dirname, '..', '_work/ai-view-keys'));
fs.mkdirSync(evidence, { recursive: true });
const view = page => page.evaluate(P => {
  const p = document.querySelector(P);
  if (p.querySelector('.ai-results')?.classList.contains('is-wipe-comparing')) return 'slider';
  return p.dataset.aiLayout;
}, P);
const blur = page => page.evaluate(() => document.activeElement?.blur?.());
const wait = (page, ms = 250) => page.waitForTimeout(ms);

test('AI 원본·수정본·비교: Tab · ⇧Tab · ⌥1~3 · 자르기 Tab · 단추 Tab', { timeout: 300000 }, async t => {
  const plan = { ...structuredClone(verifiedPlan), frozen: true, status: 'review' };
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true });
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await wait(page, 600);
  const bad = [];

  // 처음은 수정본
  await page.locator(`${P} [data-ai-layout-mode="result"]`).click();
  await blur(page);
  if (await view(page) !== 'result') bad.push(`시작 보기 ${await view(page)}`);
  // Tab: 수정본 → 비교(처음 좌우) → 원본 → 수정본
  for (const want of ['side-by-side', 'source', 'result']) {
    await page.keyboard.press('Tab'); await wait(page);
    const now = await view(page);
    if (now !== want) bad.push(`Tab → ${now} (기대 ${want})`);
  }
  // ⇧Tab 거꾸로: 수정본 → 원본
  await page.keyboard.press('Shift+Tab'); await wait(page);
  if (await view(page) !== 'source') bad.push(`⇧Tab → ${await view(page)}`);
  if (await page.evaluate(() => document.activeElement && document.activeElement !== document.body)) bad.push('그림 칸 Tab이 초점을 옮김');

  // ⌥ 바로 가기 + 마지막 비교 방식
  await page.keyboard.press('Alt+Digit2'); await wait(page);
  if (await view(page) !== 'result') bad.push(`⌥2 → ${await view(page)}`);
  await page.locator(`${P} [data-ai-compare-menu-label]`).click();
  await page.locator(`${P} [data-ai-layout-mode="stacked"]`).click(); await wait(page);
  await page.keyboard.press('Alt+Digit1'); await wait(page);
  if (await view(page) !== 'source') bad.push(`⌥1 → ${await view(page)}`);
  await blur(page);
  await page.keyboard.press('Alt+Digit3'); await wait(page);
  if (await view(page) !== 'stacked') bad.push(`⌥3 → ${await view(page)} (마지막 비교 방식 상하)`);

  // ⌥를 누르고 있을 때만 키 표시
  const hint = () => page.evaluate(P => {
    const p = document.querySelector(P);
    const shown = el => el && getComputedStyle(el, '::after').content.replace(/"/g, '');
    return { held: p.dataset.aiAltHeld || '', source: shown(p.querySelector('[data-ai-layout-mode="source"]')), compare: shown(p.querySelector('[data-ai-compare-menu-label]')) };
  }, P);
  await page.keyboard.down('Alt'); await wait(page, 100);
  let h = await hint();
  if (h.held !== 'true' || h.source !== '⌥1' || h.compare !== '⌥3') bad.push(`⌥ 누름 표시 ${JSON.stringify(h)}`);
  await page.screenshot({ path: path.join(evidence, 'ai-alt-held.png'), clip: await page.locator(`${P} .ai-compare-heading`).boundingBox() });
  await page.keyboard.up('Alt'); await wait(page, 100);
  h = await hint();
  if (h.held || (h.source && h.source !== 'none')) bad.push(`⌥ 뗀 뒤 표시 ${JSON.stringify(h)}`);

  // 단추에 초점이 있으면 원래 Tab(보기 그대로, 초점이 옮겨 감)
  await page.keyboard.press('Alt+Digit2'); await wait(page);
  await page.locator(`${P} [data-ai-layout-mode="source"]`).focus();
  await page.keyboard.press('Tab'); await wait(page);
  if (await view(page) !== 'result') bad.push(`단추 초점 Tab이 보기를 바꿈 → ${await view(page)}`);
  const moved = await page.evaluate(P => document.activeElement?.matches?.(`${P} [data-ai-layout-mode="source"]`), P);
  if (moved) bad.push('단추 초점 Tab이 초점을 옮기지 않음');

  // 자르기를 쥐면 Tab = 자르기 모양(보기 그대로)
  await blur(page);
  await page.keyboard.press('e'); await wait(page, 400);
  const shapeBefore = await page.evaluate(P => document.querySelector(P + ' [data-ai-cut-shape][aria-pressed="true"]')?.dataset.aiCutShape, P);
  await page.keyboard.press('Tab'); await wait(page);
  const shapeAfter = await page.evaluate(P => document.querySelector(P + ' [data-ai-cut-shape][aria-pressed="true"]')?.dataset.aiCutShape, P);
  if (await page.evaluate(P => document.querySelector(P).dataset.aiCropActive, P) !== 'true') bad.push('E로 자르기가 안 켜짐(검사 준비)');
  else if (shapeBefore === shapeAfter) bad.push(`자르기 Tab이 모양을 안 바꿈 ${shapeBefore}`);
  if (await view(page) !== 'result') bad.push(`자르기 Tab이 보기를 바꿈 → ${await view(page)}`);
  await page.keyboard.press('Escape');

  assert.deepEqual(bad, [], bad.join(' / '));
  assert.deepEqual(errors, [], '페이지 오류');
  void plan;
});
