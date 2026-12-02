// 1.7.3 AI 결과 편집 화면 넘침·겹침(F115~F122, F182) — 창 크기마다 겹치거나 잘리지 않는지 잰다.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(__dirname, 'test-ai-workspace-lifecycle-browser.cjs'), 'utf8');
const harness = source.slice(source.indexOf('function seedRequestWorkspaces('), source.indexOf('\nfor (const count of [1, 10, 30])'));
const fixture = new Function('require', 'root', 'fs', 'path', 'assert', 'chromium', 'webkit', harness + ';return requestBrowserFixture;')(require, root, fs, path, assert, chromium, webkit);
const P = '#ai-image-panel';
const SIZES = [{ width: 1024, height: 700 }, { width: 1280, height: 800 }, { width: 1440, height: 900 }];

async function open(t, engine, size, { screen = '', manual = false } = {}) {
  process.env.TASK2_ENGINE = engine;
  const evidence = path.join(process.env.EVIDENCE_DIR || path.join(root, '.omo/evidence/ai-layout-fit'), engine);
  fs.mkdirSync(evidence, { recursive: true });
  const { page } = await fixture(t, 2, evidence);
  await page.setViewportSize(size);
  if (screen) { await page.evaluate(s => { localStorage.setItem('5e.screenSize', s); document.documentElement.setAttribute('data-screen', s); }, screen); }
  await page.waitForTimeout(500);
  if (manual) { await page.locator(`${P} [data-result-mode="manual"]`).click(); await page.waitForTimeout(300); }
  return { page, evidence };
}

for (const engine of ['chromium', 'webkit']) {
  test(`${engine}: F115 「전체 선택」 글자가 「삭제」 위로 넘치지 않고 두 줄로 놓인다`, { timeout: 120000 }, async t => {
    for (const size of SIZES) {
      const { page, evidence } = await open(t, engine, size);
      const r = await page.evaluate(() => {
        const q = s => document.querySelector(`#ai-image-panel ${s}`);
        const all = q('[data-ai-tab-select-all]'), del = q('[data-ai-tab-clear]'), count = q('[data-ai-selection-count]');
        const b = e => e.getBoundingClientRect();
        const rg = document.createRange(); rg.selectNodeContents(all);
        const hit = document.elementFromPoint(b(all).x + b(all).width / 2, b(all).y + b(all).height / 2);
        return { allW: b(all).width, textW: rg.getBoundingClientRect().width, allR: b(all).right, delL: b(del).left, countBottom: b(count).bottom, allTop: b(all).top, hit: hit === all };
      });
      assert.ok(r.allW >= r.textW - 0.5, `글자(${r.textW})가 단추(${r.allW})보다 넓다 @${size.width}`);
      assert.ok(r.allR <= r.delL + 0.5, `「전체 선택」이 「삭제」를 덮는다 @${size.width} ${JSON.stringify(r)}`);
      assert.ok(r.countBottom <= r.allTop + 1, `「N개 선택」은 윗줄 @${size.width}`);
      assert.ok(r.hit, '단추 가운데를 누르면 그 단추가 잡힌다');
      await page.screenshot({ path: path.join(evidence, `F115-${size.width}.png`) });
    }
  });
}
