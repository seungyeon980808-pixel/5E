const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium, webkit} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
process.env.APP_ENTRY = '/';
const destination = 'https://5e.ai.kr/bug/';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/cs-center-links');
fs.mkdirSync(evidence, {recursive:true});
(async () => h.withServer(async origin => {
  for (const [name, engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({viewport:{width:1440,height:1000}}), errors = [], uploads = [];
      page.on('pageerror', error => errors.push(error.message));
      page.on('request', request => {if (request.method() === 'POST') uploads.push(request.url());});
      await page.context().route(destination, route => route.fulfill({contentType:'text/html',body:'<title>Isolated CS destination</title>'}));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=0'); await h.ready(page);
      await page.evaluate(async () => {
        window.__contextReads = 0;
        const {registerBugReportContext} = await import('/js/bug-report.js?v=1.7.0-four-session-integration');
        registerBugReportContext('navigation-privacy', () => {window.__contextReads++; throw new Error('Navigation must not read editor images');});
      });
      // 1.8.0(A06): 버그 신고는 공통 메뉴 한 자리 — 하네스 끔이면 머리줄 「⋯」, 켬이면 이름 칸 메뉴(같은 동작). AI 창 오류 글도 같은 길.
      const open = async trigger => {
        const popupPromise = page.waitForEvent('popup'); await trigger();
        const popup = await popupPromise; await popup.waitForLoadState();
        assert.equal(popup.url(), destination); assert.equal(await popup.evaluate(() => window.opener), null);
        await popup.close();
        assert.equal(await page.locator('#bug-report-dialog').count(), 0);
      };
      await open(async () => { await page.locator('#app-more-btn').click(); await page.locator('#app-more-list [data-common="bug"]').click(); });
      assert.equal(await page.locator('.bug-report-open, .exam-bug, #top-bug').count(), 0, 'no second bug-report entry');
      await page.locator('#ai-image-install-open').click();
      await open(() => page.evaluate(() => document.querySelector('#ai-image-panel').dispatchEvent(new CustomEvent('5e:bug-report-open', { bubbles: true }))));
      assert.equal(await page.evaluate(() => __contextReads), 0);
      assert.deepEqual(uploads, [], 'a support link never uploads documents, images or logs');
      assert.deepEqual(errors, []);
      await page.screenshot({path:path.join(evidence,name + '-links.png')});
      console.log(name + ': common menu and AI error path open CS Center in a new tab; current editor and private data preserved');
    } finally {await browser.close();}
  }
}))().catch(error => {console.error(error);process.exitCode = 1;});
