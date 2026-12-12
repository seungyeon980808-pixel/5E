// 안정화 2차 ⑤: 5E_hwp에서 초점이 편집기 밖(맨 위 줄 단추 등)에 있을 때.
// F089 그림 프로그램 단축키(⌘O·⌘F·⌥O·⇧⌘O)가 한글 화면 위로 새지 않는다.
// F092 ⌘Z·⇧⌘Z는 맨 위 줄 되돌리기·다시 실행과 같게 듣는다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const text = page => page.evaluate(() => {
  const w = document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.wasm;
  return w.getTextRange(0, 0, 0, w.getParagraphLength(0, 0));
});
const shown = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].some(n => !n.hidden && n.getClientRects().length > 0), sel);

async function run(name, engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(15000);
    await h.navigate(page, origin + '/?mode=pro&exam=1&mobile=0'); await h.ready(page);
    await h.action(page, 'new'); await h.idle(page);
    await page.evaluate(() => document.querySelector('#exam-studio iframe').contentWindow.rhwpStudio.plugins.deps.getInputHandler().focus());
    await page.keyboard.type('abc def', { delay: 20 }); await page.waitForTimeout(400);
    const typed = await text(page);
    assert.match(typed, /abc def/, '글이 들어갔다');
    const problems = [];

    // 맨 위 줄 단추에 초점을 둔 채(편집기 밖) 그림 프로그램 단축키.
    const outside = () => page.evaluate(() => document.querySelector('#rhwp-exam-workspace [data-exam-figs-toggle]').focus());
    for (const key of ['Meta+KeyO', 'Meta+KeyK', 'Meta+KeyF', 'Alt+KeyO', 'Meta+Shift+KeyO']) {
      await outside();
      const chooser = page.waitForEvent('filechooser', { timeout: 600 }).then(c => c, () => null);
      await page.keyboard.press(key); await page.waitForTimeout(250);
      const picked = await chooser;
      if (picked) problems.push(`${key}: 파일 고르기`);
      if (await shown(page, '.ow-back')) problems.push(`${key}: 오브젝트 창`);
      const modals = await page.evaluate(() => [...document.querySelectorAll('.modal-overlay:not([hidden])')].filter(n => n.getClientRects().length > 0 && !n.closest('#rhwp-exam-workspace')).map(n => n.id || n.className));
      // 1.8.0 공통 찾기(⌘K)는 한글 화면에서도 열려야 한다. 다른 창이 겹치면 실패한다.
      if (key === 'Meta+KeyK') {
        assert.equal(modals.length, 1);
        assert.equal(await shown(page, '.modal-overlay:not([hidden]) #command-palette-title'), true);
        await page.keyboard.press('Escape');
        await page.locator('#command-palette-title').waitFor({ state: 'hidden' });
        continue;
      }
      if (modals.length) problems.push(`${key}: ${modals.join(',')}`);
      for (let i = 0; i < 3 && (await shown(page, '.ow-back') || modals.length); i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); }
    }

    // ⌘Z / ⇧⌘Z: 편집기 밖에서도 맨 위 줄 되돌리기와 같게.
    await outside();
    await page.keyboard.press('Meta+KeyZ'); await page.waitForTimeout(500);
    const undone = await text(page);
    if (undone === typed) problems.push('맨 위 줄 단추 초점 + ⌘Z: 되돌리지 않음');
    await page.click('[data-exam-action="undo"]'); await page.waitForTimeout(500);
    const undone2 = await text(page);
    await page.keyboard.press('Meta+Shift+KeyZ'); await page.waitForTimeout(500);
    if (await text(page) === undone2) problems.push('↶ 단추 뒤 ⇧⌘Z: 다시 실행 안 됨');

    assert.deepEqual(problems, [], `${name}: ${problems.join(' / ')}`);
    assert.deepEqual(errors, [], `${name}: 페이지 오류`);
    console.log(`PASS ${name} hwp shortcut focus`);
  } finally { await browser.close(); }
}

(async () => {
  await h.withServer(async origin => {
    for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
      if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== name) continue;
      await run(name, engine, origin);
    }
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
