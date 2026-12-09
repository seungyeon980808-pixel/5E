// 12-10: Lite에서 하네스가 출제·조판을 열려 하면 전환이 버려지는데도 「지금 도구」에 exam·hwp가 떠 화면과 어긋났다.
// 이제 ⌥⌘2·⌥⌘3처럼 「정식판에서 됩니다」 안내를 거치고, 닫으면 도구 표시가 그대로, Pro로 바꾸면 그 도구가 열린다.
const assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
(async () => {
  for (const name of ['chromium', 'webkit'].filter(k => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await playwright[name].launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
      const errors = []; page.on('pageerror', e => errors.push(e.message));
      await page.addInitScript(() => { localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.tutorial.bannerSeen', 'true'); });
      const base = process.env.PREVIEW_URL || 'http://127.0.0.1:62759/';
      await page.goto(base + (base.includes('?') ? '&' : '?') + 'harness=1', { waitUntil: 'networkidle' });
      await page.waitForFunction(() => !!document.querySelector('#harness-workspace iframe')?.contentWindow);
      await page.evaluate(() => {
        document.documentElement.dataset.mode = 'lite';
        window.__asked = [];
        window.__answer = false;
        window.fiveERequirePro = what => { window.__asked.push(what); if (window.__answer) document.documentElement.dataset.mode = 'pro'; return Promise.resolve(window.__answer); };
      });
      const ask = tool => page.evaluate(tool => {
        const frame = document.querySelector('#harness-workspace iframe');
        frame.contentWindow.eval(`parent.postMessage({ channel: '5e-harness', action: 'tool', tool: ${JSON.stringify(tool)} }, '*')`);
      }, tool);
      const view = () => page.evaluate(() => ({
        toolMode: document.documentElement.classList.contains('harness-tool'),
        crumb: document.querySelector('#hx-crumb b')?.textContent || '',
        asked: window.__asked.slice(),
      }));

      // Lite + 「닫기」: 안내만 뜨고, 도구 표시는 바뀌지 않는다.
      await ask('exam');
      await page.waitForFunction(() => window.__asked.length === 1);
      await page.waitForTimeout(200);
      let now = await view();
      assert.deepEqual(now.asked, ['5E_exam 문항 만들기'], `${name}: 출제는 정식판 안내를 거친다`);
      assert.equal(now.toolMode, false, `${name}: 닫으면 도구 칸으로 바뀌지 않는다`);
      assert.equal(now.crumb, '', `${name}: 닫으면 「지금 도구」가 비어 있다`);

      // Lite에서도 그림(image)은 안내 없이 바로 열린다.
      await ask('image');
      await page.waitForFunction(() => document.documentElement.classList.contains('harness-tool'));
      now = await view();
      assert.equal(now.crumb, 'image', `${name}: 그림은 바로 열린다`);
      assert.equal(now.asked.length, 1, `${name}: 그림에는 안내가 없다`);

      // Pro로 바꾸면 이어서 그 도구가 열린다.
      await page.evaluate(() => { window.__answer = true; });
      await ask('hwp');
      await page.waitForFunction(() => document.querySelector('#hx-crumb b')?.textContent === 'hwp');
      now = await view();
      assert.deepEqual(now.asked.at(-1), '한글 시험지(5E_hwp)', `${name}: 조판도 정식판 안내를 거친다`);
      assert.equal(await page.evaluate(() => document.documentElement.dataset.mode), 'pro');
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS harness lite tool ${name}`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exit(1); });
