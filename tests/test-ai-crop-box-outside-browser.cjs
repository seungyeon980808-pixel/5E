// 12-07 AI 결과 그림 직접 편집 › 자르기 › 상자: 상자를 그림 밖에서 시작하고 그림 밖까지 끌 수 있다.
// 크기 글은 그림과 겹친 크기, 잘라내기·지우기·복사는 겹친 부분만, 그림과 전혀 안 겹치면 막대 단추가 막힌다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture } = require('./fixtures/ai-image-label-workflow.cjs');

const P = '#ai-image-panel';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-crop-box-outside');
fs.mkdirSync(evidence, { recursive: true });

async function imageBox(page) {
  const b = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).boundingBox();
  const natural = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate .ai-preview-stage > img`).evaluate(img => ({ w: img.naturalWidth, h: img.naturalHeight }));
  return { ...b, natural, at: (px, py) => ({ x: b.x + b.width * px / natural.w, y: b.y + b.height * py / natural.h }) };
}
async function drag(page, a, b) {
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 }); await page.mouse.move(b.x, b.y, { steps: 4 }); await page.mouse.up();
}
const sizeText = page => page.locator(`${P} .ai-crop-host .crop-region-size-text`).textContent();

test('12-07) AI 자르기 상자: 그림 밖에서 시작·밖까지, 크기 글은 겹친 크기, 안 겹치면 단추 막힘', { timeout: 150000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  await page.addInitScript(() => { try { localStorage.setItem('5e.cut.shape', 'box'); } catch { } });
  await page.locator(P).locator('[data-result-mode="manual"]').click();
  await page.waitForTimeout(500);
  await page.mouse.move(700, 500);
  await page.keyboard.press('e');
  await page.waitForFunction(P => document.querySelector(P)?.dataset.aiCropMode === 'now', P);
  const box = page.locator(`${P} .ai-crop-options [data-ai-cut-shape="box"]`);
  if (await box.getAttribute('aria-pressed') !== 'true') await box.click();
  const img = await imageBox(page);
  // 상자가 갈 수 있는 곳 = 결과 카드(그림 둘레 빈 곳 포함).
  const stage = await page.locator(`${P} .ai-generated-card.is-ai-active-candidate`).boundingBox();
  assert.ok(stage.y < img.y - 40, `결과 카드가 그림보다 커야 검사가 된다 (card ${JSON.stringify(stage)} img ${JSON.stringify(img)})`);
  // 그림 왼쪽 위 바깥(그림 칸 안)에서 시작해 그림 안 (100, 80)까지.
  const outside = { x: Math.max(stage.x + 2, img.x - 30), y: img.y - 30 };
  await drag(page, outside, img.at(100, 80));
  const region = await page.evaluate(P => {
    const r = document.querySelector(`${P} .ai-crop-host .crop-region-outline`)?.getAttribute('d'); return r;
  }, P);
  assert.ok(region, '그림 밖에서 시작해도 상자가 생긴다');
  const m = /^M(-?[\d.]+) (-?[\d.]+)h([\d.]+)v([\d.]+)/.exec(region);
  assert.ok(m && (Number(m[1]) < 0 || Number(m[2]) < 0), `상자가 그림 밖(음수 좌표)에서 시작한다: ${region}`);
  assert.equal(await sizeText(page), '100 × 80 px', '크기 글은 그림과 겹친 크기');
  await page.screenshot({ path: path.join(evidence, 'outside-start.png') });
  // 손잡이(se)를 그림 오른쪽 아래 바깥까지 끈다 → 겹친 크기는 그림 끝까지.
  const se = await page.locator(`${P} .ai-crop-host [data-crop-handle="se"]`).boundingBox();
  const far = { x: Math.min(stage.x + stage.width - 2, img.x + img.width + 30), y: Math.min(stage.y + stage.height - 2, img.y + img.height + 30) };
  await drag(page, { x: se.x + se.width / 2, y: se.y + se.height / 2 }, far);
  const expectW = far.x > img.x + img.width ? img.natural.w : null, expectH = far.y > img.y + img.height ? img.natural.h : null;
  const text = await sizeText(page);
  if (expectW) assert.ok(text.startsWith(`${expectW} ×`), `가로가 그림 끝까지(겹친 크기): ${text}`);
  if (expectH) assert.ok(text.endsWith(`× ${expectH} px`), `세로가 그림 끝까지(겹친 크기): ${text}`);
  assert.equal(await page.locator(`${P} .ai-crop-host [data-crop-action="erase"]`).isDisabled(), false, '겹치면 단추가 살아 있다');
  await page.screenshot({ path: path.join(evidence, 'outside-both.png') });
  // 지우기: 겹친 부분(그림 전체)만 적용 — 오류 없이 지워진다.
  await page.locator(`${P} .ai-crop-host [data-crop-action="erase"]`).click();
  await page.waitForFunction(P => !document.querySelector(`${P} .ai-crop-host .crop-region-outline`)?.getAttribute('d'), P);
  // 그림과 전혀 안 겹치는 상자: 단추가 막히고 Enter도 아무 일 없다.
  {
    await drag(page, { x: img.x + 20, y: stage.y + 30 }, { x: img.x + 120, y: img.y - 6 });
    assert.equal(await page.locator(`${P} .ai-crop-host [data-crop-action="cutout"]`).isDisabled(), true, '안 겹치면 잘라내기 막힘');
    assert.equal(await sizeText(page), '0 × 0 px');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    assert.equal(await page.locator(`${P} img[data-ai-piece]`).count(), 0, '안 겹친 상자는 조각을 만들지 않는다');
  }
  assert.deepEqual(errors, []);
});
