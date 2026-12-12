const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const base = process.env.PREVIEW_URL || 'http://127.0.0.1:8798/preview/';
const removedControls = [
  'open-defaults',
  'settings-export',
  'settings-import',
  'open-shortcuts',
  'exam-library-open',
  'image-objectify-open',
  'ai-image-install-open',
];

(async () => {
  for (const [engineName, engine] of [['Chromium', chromium], ['WebKit', webkit]]) {
    const browser = await engine.launch();
    try {
      for (const platform of ['mac', 'windows']) {
        const page = await browser.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.addInitScript(value => {
          localStorage.setItem('5e.preview:5e.shortcutPlatform', value);
          localStorage.setItem('5e.tutorial.bannerSeen', 'true');
        }, platform);
        await page.goto(`${base}?mode=pro&mobile=0`);
        await page.locator('#command-palette-title').waitFor({ state: 'attached' });
        const search = page.getByRole('dialog', { name: '오브젝트', exact: true });
        await page.locator('#canvas').focus();

        const modifier = platform === 'mac' ? 'Meta' : 'Control';
        await page.keyboard.press(`${modifier}+f`);
        await search.getByRole('searchbox').waitFor({ state: 'visible' });
        await page.waitForFunction(() => document.activeElement?.matches('.ow .ow-q'));
        assert.equal(await search.locator('[data-ow-tab="tool"]').getAttribute('aria-selected'), 'true');
        await page.keyboard.press('Escape');
        assert.equal(await search.isVisible(), false);
        assert.equal(await page.locator('#object-window-open').getAttribute('aria-expanded'), 'false');
        await page.locator('#canvas').focus();
        await page.keyboard.press(`${modifier}+Alt+f`);
        assert.equal(await search.isVisible(), false);

        await page.keyboard.press(`${modifier}+k`);
        await page.locator('#command-palette-title').waitFor({ state: 'visible' });
        assert.ok(await page.locator('#command-palette-title').locator('..').locator('input').getAttribute('aria-activedescendant'));
        const input = page.locator('#command-palette-title').locator('..').locator('input');
        for (const command of ['라이브러리', '이미지 객체화', 'AI 이미지', '기본값', '백업 만들기', '백업에서 복원', '단축키 목록']) {
          await input.fill(command);
          assert.equal(await page.getByRole('option', { name: new RegExp(command) }).first().isVisible(), true, command);
        }
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(() => document.activeElement?.id), 'canvas');

        const hits = await page.evaluate(({ platform, ids }) => {
          const counts = Object.fromEntries(ids.map(id => [id, 0]));
          for (const id of ids) {
            // 설정 항목은 창을 열 때 만들어지므로 동적으로 추가되는 단추도 감시한다.
            document.addEventListener('click', event => { if (event.target.closest('#' + id)) counts[id]++; }, true);
          }
          for (const key of ['d', 'b', 'r', 'k', 'l', 't', 'a']) {
            document.dispatchEvent(new KeyboardEvent('keydown', {
              key,
              code: `Key${key.toUpperCase()}`,
              ctrlKey: platform === 'windows',
              metaKey: platform === 'mac',
              altKey: true,
              shiftKey: true,
              bubbles: true,
              cancelable: true,
            }));
          }
          counts.openDialogs = document.querySelectorAll('.modal-overlay:not([hidden]), .ow-back:not([hidden])').length;
          return counts;
        }, { platform, ids: removedControls });
        assert.ok(Object.values(hits).every(count => count === 0), `${engineName}/${platform}: ${JSON.stringify(hits)}`);
        await page.evaluate(() => { window.fiveECommon.run('settings'); document.getElementById('canvas').focus(); });
        await page.keyboard.press(`${modifier}+f`);
        assert.equal(await search.isVisible(), false, 'search must not stack over settings');
        assert.deepEqual(errors, [], `${engineName}/${platform} page errors`);
        console.log(`${engineName}/${platform}: search, commands, removed chords PASS`);
        await page.close();
      }
    } finally {
      await browser.close();
    }
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
