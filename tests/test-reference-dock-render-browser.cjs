// 12-10: 참고 창 칩 막대(오른쪽 아래)는 그림 화면이 바뀔 때마다(끄는 동안 매 프레임) 통째로 다시 만들어졌다.
// 이제 보일 칩이 같으면 그대로 둔다. 창을 접으면 칩이 생기고, 다른 페이지로 가면 숨고, 돌아오면 다시 보이는 것은 같다.
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const v = '?v=1.7.0-four-session-integration';
(async () => {
  for (const name of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[name].launch({ headless: true });
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
      const page = await context.newPage();
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => { localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); });
      await page.goto(process.env.PREVIEW_URL || 'http://127.0.0.1:62759/', { waitUntil: 'networkidle' });
      const churn = () => page.evaluate(async v => {
        const { state } = await import('/js/state.js' + v);
        const dock = document.querySelector('.refwin-dock');
        const records = []; const ob = new MutationObserver(r => records.push(...r)); ob.observe(dock, { childList: true, attributes: true, subtree: true });
        for (let i = 0; i < 30; i++) state.update(s => { s.zoomNudge = i; });
        await new Promise(r => setTimeout(r, 50)); ob.disconnect();
        return { mutations: records.length, chips: dock.querySelectorAll('.refwin-chip').length, hidden: dock.hidden };
      }, v);

      // 1) 참고 창이 없을 때: 화면이 30번 바뀌어도 칩 막대는 건드리지 않는다.
      let now = await churn();
      assert.deepEqual(now, { mutations: 0, chips: 0, hidden: true }, `${name}: 빈 칩 막대는 그대로`);

      // 2) 참고 창을 열었다 접으면 칩이 생기고, 화면이 바뀌어도 그 칩은 그대로다.
      const popup = context.waitForEvent('page');
      await page.evaluate(async v => { const m = await import('/js/reference-window.js' + v); m.openReferenceWindow([{ id: 'q1', title: '문항 1', snapshotSrc: '' }]); }, v);
      const child = await popup; await child.waitForLoadState();
      await child.locator('#btn-min').click();
      await page.waitForFunction(() => document.querySelectorAll('.refwin-dock .refwin-chip').length === 1 && !document.querySelector('.refwin-dock').hidden);
      await page.evaluate(() => { window.__chip = document.querySelector('.refwin-dock .refwin-chip'); });
      now = await churn();
      assert.deepEqual(now, { mutations: 0, chips: 1, hidden: false }, `${name}: 칩이 있어도 화면이 바뀔 때 다시 만들지 않는다`);
      assert.equal(await page.evaluate(() => document.querySelector('.refwin-dock .refwin-chip') === window.__chip), true);

      // 3) 다른 페이지로 가면 칩이 숨고, 돌아오면 다시 보인다.
      const pageIds = await page.evaluate(async v => {
        const { state } = await import('/js/state.js' + v); const pages = await import('/js/pages.js' + v);
        const first = state.get().activePageId; pages.addPage?.(state); return { first, second: state.get().activePageId, add: typeof pages.addPage };
      }, v);
      if (pageIds.add === 'function' && pageIds.second !== pageIds.first) {
        await page.waitForFunction(() => document.querySelector('.refwin-dock').hidden);
        await page.evaluate(async ([v, id]) => { const { state } = await import('/js/state.js' + v); const pages = await import('/js/pages.js' + v); pages.switchPage(state, id); }, [v, pageIds.first]);
        await page.waitForFunction(() => document.querySelectorAll('.refwin-dock .refwin-chip').length === 1 && !document.querySelector('.refwin-dock').hidden);
      } else console.log(`${name}: addPage 없음 — 페이지 전환 확인은 건너뜀`);

      // 4) 칩을 누르면 창이 다시 열리고 칩은 사라진다.
      const again = context.waitForEvent('page');
      await page.locator('.refwin-dock .refwin-chip').click();
      await again;
      await page.waitForFunction(() => document.querySelectorAll('.refwin-dock .refwin-chip').length === 0 && document.querySelector('.refwin-dock').hidden);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS reference dock render ${name}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
