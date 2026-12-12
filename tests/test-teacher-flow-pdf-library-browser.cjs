// 교사 흐름 1: 라이브러리의 교과서 PDF에서 그림을 잘라 5E 클립보드에 넣는다(1.7.3: 작업대 대신 클립보드).
// 실제 앱(/)·실제 pdf.js 렌더링·실제 클립보드 저장을 그대로 쓰고, Drive 자료집만 고정 자료로 바꾼다.
const { waitForCondition } = require('./helpers/wait-for-condition.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const flow = require('./helpers/teacher-flow.cjs');

flow.runEngines('pdf-library', {
  options: { ai: true },
  async run({ page, evidence, engine, shot }) {
    const ui = await flow.cropTextbookFigure(page);
    await shot('1-crop-confirmed');

    // 12-01 시안 23(자르기 통일): 영역 아래 막대의 주 단추 「복사 ↩」가 그 영역 하나를 바로 5E 클립보드에 넣는다.
    // 넣은 뒤 창은 열린 채 영역만 지워진다 — 확인한 뒤 ✕로 닫는다.
    assert.equal(await ui.locator('[data-unilib-crop-workbench]').count(), 0, '「작업대에 넣기」는 없다');
    assert.deepEqual(await flow.cropBarActions(ui), ['copy*'], '그냥 연 라이브러리는 「복사」가 주 단추');
    const before = await page.evaluate(async () => (await (await import('/js/drawer.js?v=1.7.0-four-session-integration')).clipList()).length);
    await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-action="copy"]').click();
    await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
    if (!await ui.locator('[data-unilib-crop]').isVisible()) throw new Error('클립보드에 넣어도 자르기 창은 열려 있어야 한다');
    await ui.locator('[data-unilib-crop-cancel]').click(); await ui.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
    assert.equal(await ui.locator('[data-unilib-crop-tray]').isHidden(), true, '크롭 모음(작업대)에는 남지 않는다');
    await waitForCondition(page, async n => (await (await import('/js/drawer.js?v=1.7.0-four-session-integration')).clipList()).length > n, before, { timeout: 30_000 });
    await shot('2-clipboard');
    const item = await page.evaluate(async () => (await (await import('/js/drawer.js?v=1.7.0-four-session-integration')).clipList())[0]);
    assert.match(item.name, /circuit-textbook/);
    assert.equal(item.source, '라이브러리');
    // 클립보드에 들어간 원본을 실제 PNG로 꺼내 확인: 회로 선이 있고, 종이 전체가 아니라 그림 부분만이다.
    const dataUrl = await page.evaluate(async src => {
      const image = new Image(); image.src = src; await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
      canvas.getContext('2d').drawImage(image, 0, 0);
      return canvas.toDataURL('image/png');
    }, item.src);
    const stats = flow.inkStats(dataUrl);
    fs.writeFileSync(path.join(evidence, `${engine}-clipboard-source.png`), stats.bytes);
    assert.ok(stats.width >= 400 && stats.height >= 250, `원본 해상도로 잘렸다: ${stats.width}x${stats.height}`);
    const aspect = stats.width / stats.height;
    assert.ok(aspect > 1.2 && aspect < 1.9, `회로 그림 비율(가로로 긴 영역): ${aspect.toFixed(2)}`);
    assert.ok(stats.inkRatio > .01 && stats.inkRatio < .3, `회로 선이 보인다(먹 비율 ${stats.inkRatio.toFixed(3)})`);
    assert.equal(await page.evaluate(() => window.__recordedAiSends.length), 0, '클립보드에 넣기만으로는 AI 요청이 나가지 않는다');
    return { source: { width: stats.width, height: stats.height, inkRatio: Number(stats.inkRatio.toFixed(4)) } };
  },
}).then(() => console.log('교사 흐름 1(PDF → 라이브러리 → 5E 클립보드): chromium·webkit 통과'))
  .catch(error => { console.error(error); process.exitCode = 1; });
