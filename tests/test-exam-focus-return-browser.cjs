'use strict';
// 12-10: 출제 칸을 닫을 때 「열기 전에 포커스가 있던 곳」으로 되돌리는데, exam → hwp로 넘어가면
// 조판이 열린 뒤에 출제 칸이 닫히면서 포커스를 조판 뒤에 가려진 그림 화면 단추로 가져갔다(Enter가 보이지 않는 단추를 누름).
// 또 조판 → 출제 → 그림으로 오면 되돌릴 곳(조판 안)이 숨어 있어 포커스가 숨은 출제 칸(iframe)에 남았다.
// 이제 되돌릴 곳이 숨었거나 다른 칸에 가려졌으면 되돌리지 않고, 숨은 출제 칸에서 포커스를 뺀다. 그림 화면으로 돌아갈 때는 예전처럼 되돌린다.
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
      const sheet = async () => (await page.waitForSelector('#exampool-sheet-workspace iframe')).contentFrame();
      const settled = to => page.waitForFunction(to => {
        const exam = document.getElementById('exampool-sheet-workspace'), hwp = document.getElementById('rhwp-exam-workspace');
        return !!exam && (exam.hidden === (to !== 'exam')) && (!hwp || hwp.hidden === (to !== 'hwp')) && !document.querySelector('.app-leaving');
      }, to, { timeout: 40000 });
      const focusInImage = () => page.evaluate(() => {
        const app = document.querySelector('body>.app'), el = document.activeElement;
        return { inImage: !!app && app.contains(el) && el !== document.body, tag: el?.tagName, cls: String(el?.className || '').slice(0, 60) };
      });

      // 1) 그림 화면 도구 단추에 포커스 → 출제 열기 → 닫고 그림으로: 예전처럼 그 단추로 돌아온다.
      const examButton = page.locator('#image-dock .dock-face[data-dock-group="line"]');
      await examButton.focus();
      await page.evaluate(() => window.fiveEAppSwitch('exam'));
      await (await sheet()).waitForSelector('.pool-nav [data-pool="drafting"]', { state: 'attached' });
      await settled('exam');
      await page.waitForTimeout(400); // 두 번 누름 막기(0.35초) 뒤에 누른다
      await (await sheet()).locator('.top [data-app-switch="image"]').evaluate(b => b.click());
      await settled('image');
      await page.waitForTimeout(400);
      assert.equal(await examButton.evaluate(b=>document.activeElement===b), true, `${name}: 그림으로 돌아오면 포커스가 그림 화면 단추로 돌아온다`);

      // 2) 그림 화면 도구 단추에 포커스 → 출제 → 조판: 조판 뒤에 가려진 그림 화면으로 포커스가 가지 않는다.
      await examButton.focus();
      await page.evaluate(() => window.fiveEAppSwitch('exam'));
      await settled('exam');
      await page.waitForTimeout(400);
      await (await sheet()).locator('.top [data-app-switch="hwp"]').evaluate(b => b.click());
      await settled('hwp');
      await page.waitForTimeout(300);
      const after = await focusInImage();
      assert.equal(after.inImage, false, `${name}: 조판이 열린 뒤 포커스가 가려진 그림 화면에 있지 않다 (${after.tag}.${after.cls})`);
      // 3) 조판 → 출제 → 그림: 되돌릴 곳(조판 안)이 숨었어도 포커스가 숨은 출제 칸에 남지 않는다.
      await page.waitForTimeout(400);
      await page.evaluate(() => window.fiveEAppSwitch('exam'));
      await settled('exam');
      await page.waitForTimeout(400);
      await page.evaluate(() => window.fiveEAppSwitch('image'));
      await settled('image');
      await page.waitForTimeout(400);
      const left = await page.evaluate(() => { const el = document.activeElement; return { inExam: document.getElementById('exampool-sheet-workspace').contains(el), tag: el?.tagName }; });
      assert.equal(left.inExam, false, `${name}: 그림으로 돌아오면 포커스가 숨은 출제 칸에 남지 않는다 (${left.tag})`);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`PASS exam focus return ${name}`);
    } finally { await browser.close(); }
  }
});
