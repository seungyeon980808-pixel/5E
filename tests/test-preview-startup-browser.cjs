const assert = require('node:assert/strict');
const { mkdirSync } = require('node:fs');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8798/';
const evidence = process.env.EVIDENCE_DIR;
(async () => {
  if (evidence) mkdirSync(evidence, { recursive: true });
  for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await engine.launch();
    try {
      for (const mode of ['pro', 'lite']) {
        const page = await browser.newPage({ viewport: { width: 1512, height: 982 } });
        await page.addInitScript(() => {
          localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
          localStorage.setItem('5e.tutorial.bannerSeen', 'true');
        });
        const failures = [];
        page.on('pageerror', error => failures.push(error.message));
        page.on('response', response => {
          if (response.status() >= 400 && /\.(js|css)(\?|$)/.test(response.url())) failures.push(response.url());
        });
        await page.goto(`${base}?mode=${mode}&mobile=0`);
        await page.locator('#command-palette-title').waitFor({ state: 'attached' });
        if (mode === 'pro') await page.locator('#object-window-open').waitFor({ state: 'visible' });
        assert.ok(await page.locator('#scene > *').count(), 'Artboard must render');
        assert.equal(await page.locator('.app-shell-header').count(), 1);
        const file = await page.locator('#file-menu-btn').boundingBox();
        const theme = await page.locator('#app-more-btn').boundingBox();// 1.8.0(A02): 오른쪽 끝은 「⋯」
        if (file && theme) assert.ok(file.x + file.width <= theme.x, 'Header controls must not overlap');
        assert.deepEqual(failures, []);
        if (evidence) await page.screenshot({ path: `${evidence}/${name}-${mode}.png` });
        await page.close();
      }
      const page = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 1512, height: 982 } });
      await page.goto(base);
      // 10-27(W1): 되돌리기·다시 하기는 맨 위 줄 프로그램 전환 옆으로 옮겼다 — 머리줄 안에 하나만 있으면 된다.
      assert.equal(await page.locator('.app-shell-header #undo-btn').count(), 1);
      const file = await page.locator('#file-menu-btn').boundingBox();
      const theme = await page.locator('#sharing-btn').boundingBox();// 1.8.0(A07): ◐ 뺌 — 자바스크립트 없이도 있는 오른쪽 단추
      assert.ok(file && theme && file.x + file.width <= theme.x, 'Static header must not overlap');
      if (evidence) await page.screenshot({ path: `${evidence}/${name}-static.png` });
      console.log(`${name}: Pro/Lite startup and static header PASS`);
    } finally { await browser.close(); }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
