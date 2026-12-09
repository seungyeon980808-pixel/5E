'use strict';
// 12-10: 조판 「그림 화면에서 넣기」(빈 그림 화면)를 누르면 조판을 잠시 숨기고 그림 화면에 「돌아가기 · 시험지에 넣기」 막대를 띄운다.
// 이때 ⌥⌘3(조판)·⌥⌘2(출제)로 바로 넘어가면 막대가 그대로 남아 조판 위에 떠 있었고, 나중에 「돌아가기」를 누르면 조판이 출제와 함께 떴다.
// 이제 다른 프로그램이 열리면 막대를 거둔다(조판을 다시 띄우지 않음).
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
process.env.APP_ENTRY = '/';

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await h.navigate(page, origin + '/?mode=pro&mobile=0'); await h.ready(page);
      const shown = () => page.evaluate(() => ({
        exam: document.getElementById('exampool-sheet-workspace')?.hidden === false,
        hwp: document.getElementById('rhwp-exam-workspace')?.hidden === false,
        bar: !!document.querySelector('.exam-draw-bar'),
      }));
      const settled = to => page.waitForFunction(to => {
        const exam = document.getElementById('exampool-sheet-workspace'), hwp = document.getElementById('rhwp-exam-workspace');
        return (!exam || exam.hidden === (to !== 'exam')) && (!hwp || hwp.hidden === (to !== 'hwp')) && !document.querySelector('.app-leaving');
      }, to, { timeout: 40000 });
      const emptyCanvasDraw = async () => {
        await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); state.update(s => { s.objects = []; s.selectedIds = []; }); });
        // 5E_hwp 도구 줄 「그림 → 그림 화면에서 넣기」
        const clicked = await page.evaluate(async () => {
          const root = document.getElementById('rhwp-exam-workspace');
          root.querySelector('[data-ei-pane="pic"]')?.click();
          await new Promise(r => setTimeout(r, 100));
          root.querySelector('[data-ei-panel="pic"] [data-ei-more]')?.click();
          await new Promise(r => setTimeout(r, 100));
          const b = [...document.querySelectorAll('.exam-morepop button')].find(n => n.textContent.trim() === '그림 화면에서 넣기');
          b?.click(); return !!b;
        });
        assert.ok(clicked, `${name}: 「그림 화면에서 넣기」 단추가 있다`);
        await page.locator('.exam-draw-bar').waitFor({ state: 'visible' });
        assert.deepEqual(await shown(), { exam: false, hwp: false, bar: true }, `${name}: 막대가 뜨고 조판은 잠시 숨는다`);
        await page.waitForTimeout(400);
      };

      await page.evaluate(() => window.fiveEAppSwitch('hwp'));
      await settled('hwp'); await h.idle(page);

      // 1) 막대가 뜬 채 ⌥⌘3으로 조판에 돌아가면 막대가 사라진다.
      await emptyCanvasDraw();
      await page.evaluate(() => window.fiveEAppSwitch('hwp'));
      await settled('hwp'); await page.waitForTimeout(200);
      assert.deepEqual(await shown(), { exam: false, hwp: true, bar: false }, `${name}: 조판으로 돌아오면 막대가 남지 않는다`);
      await h.idle(page);

      // 2) 막대가 뜬 채 ⌥⌘2로 출제를 열면 막대가 사라지고, 조판이 출제와 함께 뜨지 않는다.
      await emptyCanvasDraw();
      await page.evaluate(() => window.fiveEAppSwitch('exam'));
      await settled('exam'); await page.waitForTimeout(200);
      assert.deepEqual(await shown(), { exam: true, hwp: false, bar: false }, `${name}: 출제만 보이고 막대가 남지 않는다`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
      assert.equal((await shown()).hwp, false, `${name}: Esc를 눌러도 조판이 출제와 함께 뜨지 않는다`);

      // 3) 예전 흐름: 막대의 「돌아가기」는 조판을 다시 띄운다.
      await page.waitForTimeout(400);
      await page.evaluate(() => window.fiveEAppSwitch('hwp'));
      await settled('hwp'); await h.idle(page);
      await emptyCanvasDraw();
      await page.locator('.exam-draw-bar [data-draw="back"]').click();
      await page.waitForTimeout(200);
      assert.deepEqual(await shown(), { exam: false, hwp: true, bar: false }, `${name}: 「돌아가기」는 조판으로 돌아간다`);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS hwp draw bar switch ${name}`);
    } finally { await browser.close(); }
  }
});
