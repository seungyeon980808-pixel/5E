// 안정화 2차 ⑤: AI 결과 직접 편집의 단축키.
// F031 지우개 굵기 슬라이더·자르기 확대경 체크칸을 누른 뒤에도 ⌘Z·V·E·⇧E가 듣는다(크롬 계열은 초점이 그 칸에 남는다).
// F033 라벨을 방향키로 이어 옮기면 실행 취소 한 단계 — 35번 옮겨도 앞의 자르기를 ⌘Z로 되돌릴 수 있다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, verifiedPlan } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || path.join(__dirname, '..', '_work/ai-edit-keys-focus'));
fs.mkdirSync(evidence, { recursive: true });
const seed = plan => page => page.addInitScript(plan => {
  window.__seedReady = window.__seedReady.then(() => new Promise((resolve, reject) => {
    const r = indexedDB.open('5e.preview:5e-ai-image-tasks', 1);
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction('tasks', 'readwrite'), store = tx.objectStore('tasks'), read = store.get('workspace');
      read.onsuccess = () => { const record = read.result, item = record.tabs[0].generated[0]; item.data = window.__task2.modified; item.labelPlan = plan; record.tabs[0].labelPreviewIncluded = { [item.id]: true }; store.put(record); };
      tx.oncomplete = () => { db.close(); resolve(); }; tx.onerror = () => reject(tx.error);
    };
    r.onerror = () => reject(r.error);
  }));
}, plan);
const snap = page => page.evaluate(P => {
  const p = document.querySelector(P);
  return { crop: p.dataset.aiCropActive, erase: p.dataset.aiLocalEraseActive, draft: p.dataset.aiEditDraft,
    pressed: [...p.querySelectorAll('[data-ai-edit-tool][aria-pressed="true"]')].map(b => b.dataset.aiEditTool),
    pieces: p.querySelectorAll('img[data-ai-piece]').length, undoDisabled: p.querySelector('[data-ai-edit-undo]')?.disabled };
}, P);
const stageBox = page => page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
const wait = (page, ms = 350) => page.waitForTimeout(ms);
async function drag(page, x1, y1, x2, y2) { await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 8 }); await page.mouse.up(); }
const labelX = page => page.evaluate(P => document.querySelector(P + ' .ai-label-edit-overlay [data-ai-label-id="source-label"] text')?.getBoundingClientRect().x, P);

async function open(t) {
  const plan = { ...structuredClone(verifiedPlan), frozen: true, status: 'review' };
  plan.labels[0].anchor = { ...plan.labels[0].leaderRoutes[0].target };
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, beforeNavigate: seed(plan) });
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(P => document.querySelector(P + ' .ai-label-edit-overlay [data-ai-label-id]'), P);
  await wait(page, 600);
  return { page, errors };
}

test('AI 직접 편집: 칸을 누른 뒤에도 단축키, 방향키는 한 단계', { timeout: 300000 }, async t => {
  const { page, errors } = await open(t);
  let b = await stageBox(page); const X = f => b.x + b.width * f, Y = f => b.y + b.height * f;
  await page.mouse.move(X(0.5), Y(0.5));

  // 지우개 → 굵기 슬라이더를 눌러 초점을 남긴 채 문지르고 ⌘Z·V·E.
  await page.keyboard.press('Shift+E'); await wait(page, 400);
  const size = page.locator(P + ' [data-ai-erase-size]');
  const sb = await size.boundingBox();
  await page.mouse.click(sb.x + sb.width * 0.7, sb.y + sb.height / 2); await wait(page, 300);
  b = await stageBox(page);
  await drag(page, X(0.6), Y(0.08), X(0.6), Y(0.2)); await wait(page, 2000);
  assert.equal((await snap(page)).draft, 'true', '지우개로 지웠다');
  await page.keyboard.press('Meta+z'); await wait(page, 900);
  assert.notEqual((await snap(page)).draft, 'true', '슬라이더를 누른 뒤에도 ⌘Z로 되돌린다');
  await page.keyboard.press('v'); await wait(page, 400);
  assert.deepEqual((await snap(page)).pressed, ['select'], '슬라이더를 누른 뒤에도 V');

  // 자르기 → 확대경 체크칸을 누른 뒤 ⇧E·V.
  await page.keyboard.press('e'); await wait(page, 400);
  const mag = page.locator(P + ' [data-ai-cut-mag]');
  await mag.click(); await wait(page, 200);
  await page.keyboard.press('Shift+E'); await wait(page, 400);
  assert.deepEqual((await snap(page)).pressed, ['erase'], '확대경 칸을 누른 뒤에도 ⇧E');
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('v'); await wait(page, 400);

  // 상자 잘라내기(한 단계) 뒤 라벨을 방향키로 35번 → ⌘Z로 처음까지 돌아간다.
  b = await stageBox(page);
  await page.mouse.move(X(0.5), Y(0.5)); await page.keyboard.press('e'); await wait(page);
  for (let i = 0; i < 3; i++) { const shape = await page.evaluate(P => document.querySelector(P + ' [data-ai-cut-shape][aria-pressed="true"]')?.dataset.aiCutShape, P); if (shape === 'box') break; await page.keyboard.press('Tab'); await wait(page, 150); }
  await drag(page, X(0.03), Y(0.06), X(0.3), Y(0.4)); await wait(page);
  await page.keyboard.press('Enter'); await wait(page, 1200);
  const cut = await snap(page);
  assert.ok(cut.pieces >= 1, '조각이 생겼다');
  await page.locator(P + ' .ai-label-edit-overlay [data-ai-label-id="source-label"] .ai-label-edit-hit').click(); await wait(page, 400);
  const x0 = await labelX(page);
  for (let i = 0; i < 35; i++) { await page.keyboard.press('ArrowRight'); await wait(page, 60); }
  await wait(page, 600);
  assert.ok(await labelX(page) > x0 + 5, '라벨이 옮겨졌다');
  await page.keyboard.press('Meta+z'); await wait(page, 900);
  assert.ok(Math.abs(await labelX(page) - x0) < 1, '이어 누른 방향키는 ⌘Z 한 번에 돌아간다');
  await page.keyboard.press('Meta+z'); await wait(page, 1200);
  assert.equal((await snap(page)).pieces, 0, '그다음 ⌘Z로 자르기도 되돌린다');
  assert.deepEqual(errors, []);
});
