// 교사 흐름(1.7.3 시안 4장): 라이브러리 아래 단추와 「이 문항에 넣기」.
// - 그냥 연 라이브러리: 「PDF에서 자르기」 · 「클립보드에 복사」 · 「AI 이미지/그래프」(「보내기 ▾」 없음). 자르기 창은 「캔버스에 넣기」 · 「클립보드에 넣기 ↩」.
// - 5E_exam 문항 그림 칸에서 연 라이브러리: 「이 문항에 넣기 ↩」가 가선택이고 ↩로 그 칸에 들어간다. 자르기 창도 같은 자리에 「이 문항에 넣기」.
// 고정 교과서 PDF(teacher-flow 자료집)와 실제 pdf.js를 그대로 쓴다.
const assert = require('node:assert/strict');
const flow = require('./helpers/teacher-flow.cjs');
const { setLibraryQuery } = require('./helpers/library-query.cjs');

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
  // 12-09: PDF 탭만 볼 때는 「이 문항에 넣기」를 숨긴다(9162eec1) — 「전체」(기본)에서 교과서를 찾는다.
  await setLibraryQuery(ui, 'circuit');
  await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().click();
  return ui;
}

flow.runEngines('library-send', {
  async run({ page, shot }) {
    // 1. 그냥 연 라이브러리: 영역 막대의 주 단추는 「복사 ↩」 하나(12-01 시안 23 — 「이 문항에 넣기」 없음)
    let ui = await flow.cropTextbookFigure(page);
    assert.deepEqual(await flow.cropBarActions(ui), ['copy*'], '그냥 열면 「복사」가 주 단추');
    // Esc 한 번 = 영역만 버림, 영역이 없을 때 한 번 더 = 창 닫기
    await page.keyboard.press('Escape').catch(() => {});
    await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
    await page.keyboard.press('Escape').catch(() => {});
    await ui.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
    // 12-09: PDF 탭만 볼 때는 「PDF에서 자르기」만 남는다(9162eec1 PDF 탭 정리). 인용 포함 네 단추는 「전체」에서 본다.
    assert.deepEqual(await visibleActions(ui), ['PDF에서 자르기'], 'PDF 탭에서는 「PDF에서 자르기」만');
    // 12-03: 자르기 창을 닫을 때(closeCrop) 가선택 표시를 다시 붙인다(전에는 비어 있었다).
    assert.equal(await ui.locator('[data-unilib-adjust]').getAttribute('data-space-next'), '', '그냥 열면 「PDF에서 자르기」가 가선택');
    await ui.locator('[data-unilib-type="all"]').click();
    await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().click();
    await ui.locator('[data-unilib-ai]:not([hidden])').waitFor();
    assert.deepEqual(await visibleActions(ui), ['PDF에서 자르기', '인용하기', '클립보드에 복사', 'AI 이미지/그래프'], '「보내기 ▾」 없이 인용 포함 네 단추');
    assert.equal(await ui.locator('[data-unilib-send]').count(), 0);
    await shot('1-buttons');
    await page.keyboard.press('Escape');
    await ui.waitFor({ state: 'hidden' });

    // 2. 5E_exam에서 연 라이브러리: 「이 문항에 넣기 ↩」가 가선택, ↩로 그림이 문항 칸에 간다.
    ui = await openFromExam(page);
    await ui.locator('[data-unilib-here]:not([disabled])').waitFor();
    assert.deepEqual(await visibleActions(ui), ['PDF에서 자르기', '인용하기', '클립보드에 복사', 'AI 이미지/그래프', '이 문항에 넣기']);
    assert.equal(await ui.locator('[data-unilib-here]').getAttribute('data-space-next'), '');
    await shot('2-from-exam');
    await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__picked.length === 1, null, { timeout: flow.T(30_000) });
    assert.match(await page.evaluate(() => window.__picked[0].data), /^data:image\//);
    await ui.waitFor({ state: 'hidden' });

    // 3. 5E_exam에서 연 자르기 창: 영역 막대의 주 단추가 「이 문항에 넣기 ↩」, 그 옆 「복사」
    ui = await openFromExam(page);
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-image]').waitFor();
    await page.waitForFunction(() => { const i = document.querySelector('[data-unilib-crop-image]'), q = document.querySelector('[data-unilib-crop-quality]'); return i?.naturalWidth >= 600 && q?.hidden; }, null, { timeout: flow.T(30_000) });
    await flow.dragCropRegion(page, ui, [.14, .26], [.82, .62]);
    assert.deepEqual(await flow.cropBarActions(ui), ['here*', 'copy'], '5E_exam에서 열면 「이 문항에 넣기」가 주 단추');
    await shot('3-crop-from-exam');
    await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-action="here"]').click();
    await page.waitForFunction(() => window.__picked.length === 1, null, { timeout: flow.T(30_000) });
    await ui.waitFor({ state: 'hidden' });
    return {};
  },
}).then(() => console.log('교사 흐름: 라이브러리 단추·「이 문항에 넣기」 chromium·webkit 통과'))
  .catch(error => { console.error(error); process.exitCode = 1; });
