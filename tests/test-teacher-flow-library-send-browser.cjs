// 교사 흐름(1.7.3 시안 4장): 라이브러리 아래 단추와 「이 문항에 넣기」.
// - 그냥 연 라이브러리: 「PDF에서 자르기」 · 「클립보드에 복사」 · 「AI 이미지/그래프」(「보내기 ▾」 없음). 자르기 창은 「캔버스에 넣기」 · 「클립보드에 넣기 ↩」.
// - 5E_exam 문항 그림 칸에서 연 라이브러리: 「이 문항에 넣기 ↩」가 가선택이고 ↩로 그 칸에 들어간다. 자르기 창도 같은 자리에 「이 문항에 넣기」.
// 고정 교과서 PDF(teacher-flow 자료집)와 실제 pdf.js를 그대로 쓴다.
const assert = require('node:assert/strict');
const flow = require('./helpers/teacher-flow.cjs');

const visibleActions = ui => ui.locator('.unilib-actions > button').evaluateAll(list => list
  .filter(b => !b.hidden && getComputedStyle(b).display !== 'none')
  .map(b => [...b.childNodes].filter(n => n.nodeType === 3 || n.matches?.('span')).map(n => n.textContent).join('').trim()));

// 5E_exam이 하는 것처럼 「5E_exam으로 돌아가기」 단추를 trigger로 라이브러리를 연다(받은 그림은 window.__picked).
async function openFromExam(page) {
  await page.evaluate(async () => {
    const back = document.createElement('button'); back.type = 'button'; back.className = 'exampool-library-back'; back.textContent = '5E_exam으로 돌아가기';
    document.body.append(back);
    window.__picked = [];
    const { openPdfReferencePicker } = await import('/js/pdf-library/reference-picker.js?v=1.7.0-four-session-integration');
    void openPdfReferencePicker({ onAdd: r => { window.__picked.push(r); return ['exampool']; }, onStatus: () => {}, onClose: () => { back.remove(); }, bindClose: () => {}, trigger: back });
  });
  const ui = page.locator('.unified-library-overlay').last();
  await ui.waitFor();
  await page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready', null, { timeout: flow.T(30_000) });
  await ui.locator('[data-unilib-type="pdf"]').click();
  await ui.locator('[data-unilib-query]').fill('circuit');
  await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().click();
  return ui;
}

flow.runEngines('library-send', {
  async run({ page, shot }) {
    // 1. 그냥 연 라이브러리: 자르기 창 아래 줄 → 「클립보드에 넣기 ↩」(가선택)
    let ui = await flow.cropTextbookFigure(page);
    assert.equal(await ui.locator('[data-unilib-crop-insert]').isVisible(), true, '그림에서 열면 「캔버스에 넣기」');
    assert.equal(await ui.locator('[data-unilib-crop-here]').isVisible(), false);
    await page.keyboard.press('Escape').catch(() => {});
    await ui.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
    assert.deepEqual(await visibleActions(ui), ['PDF에서 자르기', '클립보드에 복사', 'AI 이미지/그래프'], '「보내기 ▾」 없이 세 단추');
    assert.equal(await ui.locator('[data-unilib-send]').count(), 0);
    assert.equal(await ui.locator('[data-unilib-adjust]').getAttribute('data-space-next'), '', '그냥 열면 「PDF에서 자르기」가 가선택');
    await shot('1-buttons');
    await page.keyboard.press('Escape');
    await ui.waitFor({ state: 'hidden' });

    // 2. 5E_exam에서 연 라이브러리: 「이 문항에 넣기 ↩」가 가선택, ↩로 그림이 문항 칸에 간다.
    ui = await openFromExam(page);
    await ui.locator('[data-unilib-here]:not([disabled])').waitFor();
    assert.deepEqual(await visibleActions(ui), ['PDF에서 자르기', '클립보드에 복사', 'AI 이미지/그래프', '이 문항에 넣기']);
    assert.equal(await ui.locator('[data-unilib-here]').getAttribute('data-space-next'), '');
    await shot('2-from-exam');
    await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__picked.length === 1, null, { timeout: flow.T(30_000) });
    assert.match(await page.evaluate(() => window.__picked[0].data), /^data:image\//);
    await ui.waitFor({ state: 'hidden' });

    // 3. 5E_exam에서 연 자르기 창: 「캔버스에 넣기」 대신 「이 문항에 넣기」(가선택)
    ui = await openFromExam(page);
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-image]').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('[data-unilib-crop-image]'), q = document.querySelector('[data-unilib-crop-quality]'); return i?.naturalWidth >= 600 && q?.hidden; }, null, { timeout: flow.T(30_000) });
    const box = await ui.locator('[data-unilib-crop-canvas]').boundingBox();
    await page.mouse.move(box.x + box.width * .14, box.y + box.height * .26); await page.mouse.down();
    await page.mouse.move(box.x + box.width * .82, box.y + box.height * .62, { steps: 8 }); await page.mouse.up();
    await ui.locator('[data-unilib-crop-save]:not([disabled])').click();
    await ui.locator('[data-unilib-crop-here]:not([disabled])').waitFor();
    assert.equal(await ui.locator('[data-unilib-crop-insert]').isVisible(), false);
    assert.equal(await ui.locator('[data-unilib-crop-here]').getAttribute('data-space-next'), '');
    await shot('3-crop-from-exam');
    await ui.locator('[data-unilib-crop-here]').click();
    await page.waitForFunction(() => window.__picked.length === 1, null, { timeout: flow.T(30_000) });
    await ui.waitFor({ state: 'hidden' });
    return {};
  },
}).then(() => console.log('교사 흐름: 라이브러리 단추·「이 문항에 넣기」 chromium·webkit 통과'))
  .catch(error => { console.error(error); process.exitCode = 1; });
