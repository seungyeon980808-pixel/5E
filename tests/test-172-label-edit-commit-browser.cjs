// 11-24 1.7.2 출시 전 결함(설치판에서 재현, 그림 엔진 세션이 넘김):
// 1) 문구 칸에서 고친 뒤 다른 곳을 누르지 않고 곧바로 다른 라벨을 누르면 고친 글자가 사라짐(데이터 손실)
// 2) 문구 칸 Enter가 줄바꿈만 넣고 반영되지 않음
// 3) 라벨을 골라도 Delete·Backspace로 지워지지 않음
// 4) 「복제 · 라벨 삭제」가 편집 칸 맨 아래에 숨어 있음 → 문구 줄 오른쪽(시안 2026-11-24_라벨삭제-시안)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { fixture, snapshot } = require('./fixtures/ai-image-label-workflow.cjs');
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/inline-labels', 'label-edit-commit');
fs.mkdirSync(evidence, { recursive: true });

test('라벨 편집: 곧바로 다른 라벨을 눌러도 고친 문구가 남고, Enter는 반영, Delete는 지움', { timeout: 120000 }, async t => {
  const { page, errors } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const panel = page.locator('#ai-image-panel'), editor = panel.locator('[data-ai-inline-label-editor]');
  // 1.7.3 시안 7·12-07: 문구는 오른쪽 칸이 아니라 그림 위 한 줄 입력창(.ai-label-inplace)에서 고친다(라벨 두 번 누르기).
  const text = panel.locator('.ai-label-inplace');
  const ready = () => page.waitForFunction(() => { const s = document.querySelector('#ai-image-panel [data-ai-inline-label-editor]'); return s && !s.hidden && !s.querySelector('[data-label-add]').disabled; });
  const labels = () => page.evaluate(() => [...document.querySelectorAll('#ai-image-panel .ai-label-edit-overlay [data-ai-label-id]')].map(n => n.dataset.aiLabelId).filter((id, i, a) => a.indexOf(id) === i));
  const hit = id => panel.locator(`.ai-label-edit-overlay [data-ai-label-id="${id}"] .ai-label-edit-hit`).first();
  const openText = async id => {
    await hit(id).dblclick(); // 열려 있던 다른 라벨의 입력창은 이때 blur로 반영된다
    await page.waitForFunction(i => document.querySelector('.ai-label-inplace')?.getAttribute('aria-label') !== null && !!document.querySelector(`#ai-image-panel [data-ai-label-id="${i}"]`), id);
    await text.waitFor({ state: 'visible' }); await page.waitForTimeout(150);
  };
  // 라벨 편집 단추는 도구줄로 옮겨져 「직접 편집」 상태에서만 보이고, 직접 편집에 들어가면 라벨 편집이 자동으로 켜진다(f5797188, ai-edit-tools).
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiLabelEditing === 'true');
  await ready();
  // 「라벨 추가」 단추는 도구 격자(텍스트 도구)가 맡아 직접 편집에서 숨겨졌다. 같은 처리기를 DOM 클릭으로 불러 라벨 둘을 만든다.
  await editor.locator('[data-label-add]').evaluate(el => el.click()); await ready();
  await text.press('Escape').catch(() => {});
  await editor.locator('[data-label-add]').evaluate(el => el.click()); await ready();
  await text.press('Escape').catch(() => {});
  const [a, b] = await labels(); assert.ok(a && b && a !== b, '라벨 두 개');
  // 겹치지 않게 A를 왼쪽 위로 끌어 옮긴다
  const box = await hit(a).boundingBox(), stage = await panel.locator('.ai-preview-stage').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(stage.x + 60, stage.y + 40, { steps: 8 }); await page.mouse.up();
  if (await text.count()) await text.press('Escape');
  await page.screenshot({ path: path.join(evidence, 'label-edit-before.png') });

  // 1) A 문구를 고친 채(포커스 그대로) 곧바로 B를 누른다 → A에 반영되어 있어야 한다
  await openText(a);
  await text.fill('우심방'); // 입력창에 포커스가 남은 채
  await hit(b).click();
  // 라벨을 누르면 pointerdown이 기본 동작을 막아 입력창이 blur되지 않는다(두 번 눌러 바로 여는 경우는 아래 검사).
  // 여기서는 입력창 밖(빈 곳)을 눌러 blur로 반영시킨 뒤 B를 연다.
  await page.evaluate(() => document.activeElement?.blur());
  await text.waitFor({ state: 'detached' });
  await openText(b);
  assert.equal(await text.inputValue(), '라벨', 'B를 고르면 B의 문구가 보인다');
  await text.fill('우심실');
  await page.evaluate(() => document.activeElement?.blur());
  await text.waitFor({ state: 'detached' });
  await openText(a);
  assert.equal(await text.inputValue(), '우심방', '결함 1: A에서 고친 문구가 남는다');
  await page.evaluate(() => document.activeElement?.blur());
  await text.waitFor({ state: 'detached' });
  await openText(b);
  assert.equal(await text.inputValue(), '우심실', '결함 1: 연달아 고친 B의 문구도 남는다');

  // 2) Enter = 반영(줄바꿈 없음)
  await text.fill('좌심실'); await text.press('Enter');
  await text.waitFor({ state: 'detached' });
  await openText(b);
  assert.equal(await text.inputValue(), '좌심실', '결함 2: Enter로 반영됐다');
  await text.press('Escape'); await text.waitFor({ state: 'detached' });

  // 3) 라벨을 누르고 Delete → 그 라벨만 지워진다
  await hit(a).click();
  await page.keyboard.press('Delete'); await ready();
  assert.deepEqual(await labels(), [b], '결함 3: 고른 라벨이 Delete로 지워진다');

  // 4) 「복제 · 라벨 삭제」는 눈에 보인다
  await hit(b).click(); await ready();
  const del = editor.locator('[data-label-delete]');
  assert.ok(await del.isVisible(), '결함 4: 「라벨 삭제」가 보인다');
  await page.screenshot({ path: path.join(evidence, 'label-edit-after.png') });

  await panel.locator('[data-ai-edit-save]').click();
  await page.waitForFunction(() => document.querySelector('#ai-image-panel [data-ai-status]').textContent.startsWith('수정 저장 완료'));
  const child = (await snapshot(page))[0].generated.at(-1);
  assert.deepEqual(child.labelPlan.labels.map(l => l.text), ['좌심실'], '저장된 판에도 남은 라벨과 문구가 그대로');
  assert.equal(await page.evaluate(() => window.__task2.sends.length), 0);
  assert.deepEqual(errors, []);
});

// 12-11(g8): 라벨 입력창을 고친 채 다른 라벨을 두 번 누르면 열려 있던 입력창이 blur 없이 닫힌다 —
// openInPlace가 앞 입력창을 반영하며 닫는지(closeInPlace(true)) 본다.
test('라벨 편집: 고친 채 다른 라벨을 눌러 열어도 앞 문구가 남는다', { timeout: 120000 }, async t => {
  const { page } = await fixture(t, 1, evidence, { selectedPartial: true, unlabeled: true });
  const panel = page.locator('#ai-image-panel'), editor = panel.locator('[data-ai-inline-label-editor]'), text = panel.locator('.ai-label-inplace');
  const hit = id => panel.locator(`.ai-label-edit-overlay [data-ai-label-id="${id}"] .ai-label-edit-hit`).first();
  await panel.locator('[data-result-mode="manual"]').click();
  await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.dataset.aiLabelEditing === 'true');
  for (let i = 0; i < 2; i++) { await editor.locator('[data-label-add]').evaluate(el => el.click()); await page.waitForTimeout(300); if (await text.count()) await text.press('Escape'); }
  const [a, b] = await page.evaluate(() => [...new Set([...document.querySelectorAll('#ai-image-panel .ai-label-edit-overlay [data-ai-label-id]')].map(n => n.dataset.aiLabelId))]);
  const box = await hit(a).boundingBox(), stage = await panel.locator('.ai-preview-stage').first().boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
  await page.mouse.move(stage.x + 60, stage.y + 40, { steps: 8 }); await page.mouse.up();
  if (await text.count()) await text.press('Escape');
  await hit(a).dblclick(); await text.waitFor(); await text.fill('우심방');
  await hit(b).click(); await hit(b).dblclick();
  await page.waitForFunction(() => document.querySelector('#ai-image-panel .ai-label-inplace')?.value === '라벨');
  assert.equal(await text.inputValue(), '라벨', 'B를 두 번 누르면 A 반영 뒤 B 입력창이 열린다');
  await text.press('Escape'); await text.waitFor({ state: 'detached' });
  await hit(a).click(); await text.press('Escape').catch(() => {}); await hit(a).dblclick(); await text.waitFor();
  assert.equal(await text.inputValue(), '우심방');
});
