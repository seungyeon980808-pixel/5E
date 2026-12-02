// 12-02 안정화 2차 ⑩ 자르기 정리(AI 결과 직접 편집).
//  B) 꺾은선 모양: Tab 상자 → 직선 → 꺾은선 → 자유곡선. 누를 때마다 꼭짓점, 첫 점을 다시 누르면 안쪽이 조각, ↩로 끝내면 그 선을 따라 가른다.
//     지연 자르기 꺾은선은 꼭짓점 손잡이로 그 점만 옮긴다.
//  F032) 라벨을 고른 뒤 조각을 누르면 라벨 선택이 풀리고, ⌫는 조각을 지운다(라벨은 그대로).
//  F176) 투명하게 지운 자리는 자르기(잘라내기·선으로 가르기) 뒤에도 투명이다. 흰 바탕 그림은 예전처럼 흰색.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, verifiedPlan } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-cut-cleanup');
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
const click = (page, p) => page.mouse.click(p.x, p.y);

test('B) AI 자르기·지연 자르기의 꺾은선 모양', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const panel = page.locator(P);
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  const names = await panel.locator('.ai-crop-options [data-ai-cut-shape]').evaluateAll(bs => bs.map(b => [b.dataset.aiCutShape, b.textContent]));
  assert.deepEqual(names, [['box', '상자'], ['line', '직선'], ['polyline', '꺾은선'], ['free', '자유곡선']], '모양 4칸');
  for (let i = 0; i < 4 && await shape(page) !== 'box'; i++) await page.keyboard.press('Tab');
  const order = [];
  for (let i = 0; i < 4; i++) { order.push(await shape(page)); await page.keyboard.press('Tab'); }
  assert.deepEqual(order, ['box', 'line', 'polyline', 'free'], 'Tab 순서');

  const at = await stage(page);
  await panel.locator('.ai-crop-options [data-ai-cut-shape="polyline"]').click();
  // 닫힌 꺾은선(왼쪽 위 모서리를 둘러쌈) → 안쪽이 조각
  for (const q of [[20, 30], [150, 30], [150, 150], [20, 150], [20, 30]]) await click(page, at(...q));
  await until(page, () => pieces(page), 1, '첫 점을 다시 누르면 안쪽이 조각이 된다');
  // 열린 꺾은선: 세 점 + ⌫로 마지막 점 빼기 + 점 하나 더 + ↩ → 그 선을 따라 가른다
  for (const q of [[300, 3], [300, 200], [400, 300]]) await click(page, at(...q));
  await page.keyboard.press('Backspace');
  await click(page, at(310, 381));
  await page.keyboard.press('Enter');
  await until(page, () => pieces(page), 3, '↩로 끝내면 꺾은선을 따라 바탕이 두 조각으로 나뉜다');

  // 지연 자르기: 꺾은선 선을 남기고, 꼭짓점 손잡이는 그 점만 옮긴다
  await page.keyboard.press('ControlOrMeta+e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'defer', P);
  for (let i = 0; i < 4 && await shape(page) !== 'polyline'; i++) await page.keyboard.press('Tab');
  assert.equal(await shape(page), 'polyline');
  for (const q of [[200, 3], [220, 190]]) await click(page, at(...q));
  await page.mouse.dblclick(at(240, 381).x, at(240, 381).y);
  await until(page, () => marks(page), 1, '두 번 누르기로 끝내면 자르기 선이 남는다');
  const d0 = await page.locator(`${P} .ai-cut-path.is-mark`).getAttribute('d');
  const handle = page.locator(`${P} [data-cut-handle="v1"]`);
  assert.equal(await page.locator(`${P} [data-cut-handle^="v"]`).count(), 3, '꼭짓점마다 손잡이');
  const hb = await handle.boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await page.mouse.down();
  await page.mouse.move(at(260, 190).x, at(260, 190).y, { steps: 6 }); await page.mouse.up();
  const d1 = await page.locator(`${P} .ai-cut-path.is-mark`).getAttribute('d');
  const pts = d => d.match(/-?[\d.]+/g).map(Number);
  const [a, b] = [pts(d0), pts(d1)];
  assert.deepEqual([a[0], a[1], a[4], a[5]].map(Math.round), [b[0], b[1], b[4], b[5]].map(Math.round), '다른 꼭짓점은 제자리');
  assert.ok(Math.abs(b[2] - 260) < 4 && Math.abs(b[3] - 190) < 4, `끈 꼭짓점만 옮겨졌다 ${d1}`);
  await page.keyboard.press('ControlOrMeta+Enter');
  await until(page, () => marks(page), 0, '확정하면 선이 사라진다');
  assert.ok(await pieces(page) > 3, '꺾은선 자르기 선으로 잘렸다');
  assert.deepEqual(errors, []);
});

