'use strict';

// 세 앱 왼쪽 칸 폭 하나 + 한글 집중 도구 줄(10-22, 시안 shell-layout-1022):
// 1) 1440에서 그림 왼쪽 칸 192, 한글은 12-11 개편으로 왼쪽 칸 없음(위 도구 띠 + 오른쪽 「문서의 그림」 280), 출제는 옆줄 없음.
// 2) 칸 160에서는 칸 안이 좁은 목록(공통 도구 1열, 물감 1열 — 교사가 짠 배치 값은 그대로).
// 3) 경계를 끌어 240 → 다른 앱도 240, 새로고침 뒤에도 240. 두 번 누르면 160. ←/→ 8px씩.
// 4) 900px 이하 화면은 끈 폭을 쓰지 않고 160, 손잡이 숨김.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/shell-left-width');
process.env.APP_ENTRY = '/';

const near = (a, b, tol = 1.5) => Math.abs(a - b) <= tol;
// 11-19 FIN3: WebKit은 새로고침으로 끊긴 옛 문서의 blob 요청을 「blob:http://…/<uuid> due to access control checks」 페이지 오류로 올린다
// (Playwright가 첫 「:」에서 잘라 'ttp://…'로 보임, 11-06부터 가끔·11-10 같은 원리의 글꼴 사례). 새로고침이 진행 중일 때 난
// 바로 이 모양만 따로 적어 두고, 그 밖의 오류(다른 때·다른 글)는 그대로 실패시킨다.
const RELOAD_TEARDOWN_BLOB = /^(?:blob:)?h?ttp:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12} due to access control checks\.$/;

h.withServer(async origin => {
  fs.mkdirSync(evidence, { recursive: true });
  for (const [name, engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [], teardown = [], log = [];
    let step = 'boot', reloading = 0;
    page.on('pageerror', error => {
      log.push({ step, reloading: reloading > 0, message: error.message });
      if (name === 'webkit' && reloading > 0 && RELOAD_TEARDOWN_BLOB.test(error.message)) teardown.push(error.message);
      else errors.push(error.message);
    });
    const reload = async label => {
      step = label; reloading++;
      try { await h.navigate(page, origin + '/?mode=pro&mobile=0'); await h.ready(page); } finally { reloading--; }
    };
    try {
      await reload('boot');
      await page.evaluate(() => localStorage.removeItem('5e.shell.leftWidth'));
      const imageLeft = () => page.evaluate(() => document.getElementById('panel-left').getBoundingClientRect().width);
      assert.ok(near(await imageLeft(), 192), `${name}: image left panel starts at 192 (11-04 기본 20% 넓게)`);

      // 한글(집중)
      step = 'hwp';
      await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b => b.click()); // 11-04: 이 단추는 로고 목록으로 옮겨져 숨겨짐
      await page.locator('#rhwp-exam-workspace').waitFor({ state: 'visible' }); await h.idle(page);
      if (await page.locator('#rhwp-exam-workspace').getAttribute('data-tool-mode') !== 'focus') await page.locator('[data-exam-mode="focus"]').click();
      // 12-11 개편(시안 4절): hwp는 왼쪽 칸이 없다 — 맨 위 줄 아래 도구 띠가 가로지르고, 종이 | 오른쪽 「문서의 그림」 280. 폭 손잡이 없음.
      await page.locator('.exam-ribbon').waitFor({ state: 'visible' });
      const g = await page.evaluate(() => {
        const r = s => document.querySelector(s).getBoundingClientRect();
        const rib = r('.exam-ribbon'), figs = r('.exam-figs-pane'), top = r('.exam-topbar'), studio = r('#exam-studio');
        return { rib: { top: rib.top, bottom: rib.bottom, x: rib.x, right: rib.right }, figs: { x: figs.x, w: figs.width, top: figs.top, right: figs.right }, studio: { top: studio.top, right: studio.right }, topBottom: top.bottom, view: innerWidth, sidebar: !!document.querySelector('#rhwp-exam-workspace .exam-sidebar') };
      });
      fs.writeFileSync(path.join(evidence, `${name}-hwp.json`), JSON.stringify(g, null, 2));
      assert.equal(g.sidebar, false, `${name}: hwp has no left panel`);
      assert.ok(near(g.rib.top, g.topBottom) && near(g.rib.right, g.view), `${name}: ribbon spans under the top bar: ${JSON.stringify(g.rib)}`);
      assert.ok(near(g.figs.w, 280) && near(g.figs.right, g.view) && near(g.figs.top, g.rib.bottom), `${name}: figures pane is the 280 right column right under the ribbon: ${JSON.stringify(g.figs)}`);
      assert.ok(near(g.studio.top, g.rib.bottom) && near(g.studio.right, g.figs.x), `${name}: paper sits under the ribbon, left of the figures pane`);
      assert.equal(await page.locator('#rhwp-exam-workspace .shell-left-grip:not([hidden])').count(), 0, `${name}: hwp has no left width grip`);
      // 공용 폭 끌기는 그림 칸에서(160~320): 끝까지 → 320
      await page.evaluate(async () => { const m = await import('/js/shell-left-width.js?v=1.7.0-four-session-integration'); m.setLeftWidth(320); });

      // 출제는 12-11 B01부터 왼쪽 옆줄이 없다(맨 위 목록 줄) — 폭 손잡이도 없어야 한다.
      step = 'exam';
      await page.locator('.exam-topbar [data-app-switch="exam"]').evaluate(b => b.click());
      const sheet = await (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
      await sheet.waitForSelector('.pool-nav [data-pool="drafting"]', { state: 'attached' });
      await page.waitForFunction(() => !document.querySelector('.app-leaving'));
      assert.equal(await sheet.locator('.shell-left-grip').count(), 0, `${name}: exam has no left panel grip (list bar on top)`);

      // 그림도 320, 새로고침 뒤에도
      await sheet.locator('.top [data-app-switch="image"]').evaluate(b => b.click());
      await page.waitForFunction(() => document.getElementById('exampool-sheet-workspace').hidden && !document.querySelector('.app-leaving'));
      assert.ok(near(await imageLeft(), 320), `${name}: image left panel follows the shared width`);
      await reload('reload-320');
      await page.waitForFunction(() => Math.abs(document.getElementById('panel-left').getBoundingClientRect().width - 320) <= 1.5);

      step = 'grip';
      // 두 번 누르면 160, 키보드 ←/→ 8px
      const imageGrip = page.locator('body > .shell-left-grip:not([hidden])');
      await imageGrip.waitFor({ state: 'visible' });
      await imageGrip.dblclick();
      await page.waitForFunction(() => localStorage.getItem('5e.shell.leftWidth') === null && Math.abs(document.getElementById('panel-left').getBoundingClientRect().width - 192) <= 1.5);
      await imageGrip.waitFor({ state: 'visible' });
      await imageGrip.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
      await page.waitForFunction(() => localStorage.getItem('5e.shell.leftWidth') === '208');
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(() => localStorage.getItem('5e.shell.leftWidth') === null, null, { timeout: 3000 });

      // 900 이하: 끈 폭을 쓰지 않음
      await page.evaluate(() => localStorage.setItem('5e.shell.leftWidth', '280'));
      await reload('reload-narrow'); step = 'narrow';
      await page.setViewportSize({ width: 880, height: 900 });
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--ds-panel-left').trim()), '160px', `${name}: narrow screens keep 160`);
      assert.equal(await page.locator('.shell-left-grip:visible').count(), 0, `${name}: no grip on narrow screens`);
      await page.evaluate(() => localStorage.removeItem('5e.shell.leftWidth'));
      fs.writeFileSync(path.join(evidence, `${name}-page-errors.json`), JSON.stringify({ log, teardown }, null, 2));
      assert.deepEqual(errors, [], `${name}: no page errors ${JSON.stringify(log)}`);
      console.log(`${name}: shell left width ok`);
    } finally { await browser.close(); }
  }
});
