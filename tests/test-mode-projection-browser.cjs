const { waitForCondition } = require('./helpers/wait-for-condition.cjs');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.RELEASE_URL || process.env.EXAM_URL || process.env.PREVIEW_URL;
const evidence = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/mode-projection');
for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]].filter(([n]) => !process.env.BROWSER_ENGINE || n === process.env.BROWSER_ENGINE)) {
  for (const motion of ['normal', 'reduced', 'fallback']) {
    test(`${engineName}/${motion}: keep-work mode switches retain panned projection and native data`, { timeout: 60000 }, async t => {
      assert.ok(base, 'Use the actual retained candidate server');
      const dir = path.join(evidence, engineName, motion);
      fs.mkdirSync(dir, { recursive: true });
      const browser = await engine.launch();
      t.after(() => browser.close());
      const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
      const errors = []; let paidCalls = 0;
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/api/codex/**', route => { paidCalls++; return route.abort(); });
      await page.emulateMedia({ reducedMotion: motion === 'reduced' ? 'reduce' : 'no-preference' });
      // 첫 그림 맞춤이 화면 이동보다 늦게 끝나지 않도록 앱의 시작 완료를 기다린다.
      await page.addInitScript(() => addEventListener('5e:start-screen-done', () => { window.__fiveEStartDone = true; }, { once:true }));
      await page.goto(new URL('?mode=pro&mobile=0', base).href, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.fiveEModeSwitch === 'function');
      const skip = page.getByRole('button', { name: '건너뛰기', exact: true });
      if (await skip.isVisible()) await skip.click();
      // 1.8.0 개편(태그 5·8): Pro image는 왼쪽 도구 칸 대신 아래 떠 있는 도구 줄(진짜 도구 단추를 대신 누름), 기준 좌표 단추 대신 설정 › 「중앙 고정」 스위치.
      await page.waitForFunction(() => window.__fiveEStartDone === true);
      await page.evaluate(() => document.querySelector('#tool-list [data-tool="L"]').click());
      await page.mouse.click(720, 410); await page.mouse.click(810, 510);
      await page.keyboard.press('Escape');
      if (motion === 'fallback') await page.evaluate(() => { document.startViewTransition = undefined; });
      await page.evaluate(() => window.fiveEImageView.setCenter(false));
      await page.locator('#canvas').hover();
      const center = await page.evaluate(async () => {
        const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
        const v = state.get().viewBox;
        return v.y + v.h / 2;
      });
      await page.mouse.wheel(0, 65);
      const read = () => page.evaluate(async () => {
        const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
        const s = state.get(), matrix = document.querySelector('#canvas').getScreenCTM();
        return { matrix: ['a', 'b', 'c', 'd', 'e', 'f'].map(key => matrix[key]),
          native: JSON.parse(JSON.stringify({ objects: s.objects, pages: s.pages, undo: s.undoStack, redo: s.redoStack })) };
      });
      await waitForCondition(page, async start => {
        const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
        const v = state.get().viewBox;
        return Math.abs(v.y + v.h / 2 - start) > 1;
      }, center);
      const before = await read();
      assert.equal(before.native.objects.length, 1);
      const transitions = [];
      for (const mode of ['lite', 'pro']) {
        await page.evaluate(() => { void window.fiveEModeSwitch(); });
        await page.getByRole('button', { name: '유지하고 전환', exact: true }).click();
        await page.waitForFunction(mode => document.documentElement.dataset.mode === mode
          && !document.documentElement.hasAttribute('data-mode-switching')
          && !document.documentElement.classList.contains('mode-transition'), mode);
        const after = await read(); transitions.push({ mode, matrix: after.matrix });
        fs.writeFileSync(path.join(dir, 'receipt.json'), JSON.stringify({ engineName, motion, before: before.matrix, transitions, errors, paidCalls }, null, 2));
        assert.deepEqual(after.native, before.native, 'objects, pages and undo/redo stay byte-identical');
        before.matrix.forEach((value, i) => assert.ok(Math.abs(value - after.matrix[i]) < .01,
          `${mode} matrix ${i}: ${value} -> ${after.matrix[i]}`));
      }
      assert.equal(paidCalls, 0); assert.deepEqual(errors, []);
      await page.screenshot({ path: path.join(dir, 'retained.png') });
    });
  }
}
