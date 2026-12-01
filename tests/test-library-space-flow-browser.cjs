const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium,webkit} = require('playwright');
const h = require('./helpers/rhwp-exam.cjs');
const {installCropFixture,pointerOnImage} = require('./helpers/crop-loading-fixture.cjs');

// 1.7.3 시안 4장: 작업대가 없어졌다 — 자르기 창의 가선택은 「클립보드에 넣기 ↩」, AI는 지금 보는 그림을 바로 보낸다.
test('Space advances one ready action per press, while other pages always open a fresh crop', {timeout:120000}, async () => h.withServer(async origin => {
  for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({viewport:{width:1440,height:950}}), errors = [];
      page.on('pageerror',error=>errors.push(error.message));
      process.env.PREVIEW_URL = origin;
      const ui = await installCropFixture(page,{origin,libraryTransfer:true});
      await page.evaluate(()=>{window.__transfer = async (...args)=>{ window.__spaceTransfers=(window.__spaceTransfers || 0)+1;window.__spaceTransfer=args; };});
      await page.keyboard.press('Escape');
      await ui.locator('[data-result-id="geometry-book:page:1"]').click();
      await page.keyboard.press('Space');
      await ui.locator('[data-unilib-crop-load-state]').waitFor({state:'hidden'});
      assert.equal(await ui.locator('[data-unilib-crop-box]').isVisible(),false,'opening a source never confirms the whole page implicitly');
      const {point} = await pointerOnImage(page,ui,.25);
      await page.mouse.down();await page.mouse.move(point.x+80,point.y+90,{steps:5});await page.mouse.up();
      await ui.locator('[data-unilib-crop-save]:not([disabled])').waitFor();
      assert.equal(await ui.locator('[data-unilib-crop-save]').getAttribute('aria-keyshortcuts'),'Space');
      if (process.env.EVIDENCE_DIR && engine === chromium) {
        fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});
        await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'crop-ready-1440.png')});
        await page.setViewportSize({width:1080,height:800});
        await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'crop-ready-1080.png')});
        await page.setViewportSize({width:1440,height:950});
      }
      await page.keyboard.press('Space');
      await ui.locator('[data-unilib-crop-count]').filter({hasText:'1개'}).waitFor();
      assert.equal(await ui.locator('[data-unilib-crop-picked]').textContent(),'1개 고름');
      assert.equal(await ui.locator('[data-unilib-crop-drawer]').getAttribute('aria-keyshortcuts'),'Space','자르기를 다 하면 「클립보드에 넣기」가 가선택');
      assert.equal(await ui.locator('[data-unilib-crop-workbench]').count(),0,'「작업대에 넣기」는 없다');
      await page.keyboard.press('Space');
      await ui.locator('[data-unilib-crop-selection]').filter({hasText:'넣었습니다'}).waitFor();/* 12-01: 클립보드에 넣어도 자르기 창은 열어 둔다 — 확인한 뒤 ✕로 닫는다 */if(!await ui.locator('[data-unilib-crop]').isVisible())throw new Error('클립보드에 넣어도 자르기 창은 열려 있어야 한다');await ui.locator('[data-unilib-crop-cancel]').click();await ui.locator('[data-unilib-crop]').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>window.__acceptedAssets.size),0,'클립보드로 넘긴 영역은 크롭 모음에 남지 않는다');
      await page.waitForFunction(()=>document.querySelector('.unified-library-overlay [data-unilib-status]')?.textContent.includes('클립보드에 1개'));
      await ui.locator('[data-result-id="geometry-book:page:2"]').dblclick();
      await ui.locator('[data-unilib-crop-load-state]').waitFor({state:'hidden'});
      assert.equal(await ui.locator('[data-unilib-crop]').getAttribute('data-pdf-page'),'2');
      assert.equal(await ui.locator('[data-unilib-crop-box]').isVisible(),false);
      assert.equal(await page.locator('.workbench-assignment').count(),0,'작업 나누기 창은 열리지 않는다');
      await page.keyboard.press('Escape');
      await ui.locator('[data-unilib-crop]').waitFor({state:'hidden'});
      // AI: 지금 보는 쪽을 바로 보낸다(작업 나누기 창 없이 한 번).
      await ui.locator('[data-result-id="geometry-book:page:1"]').click();
      await ui.locator('[data-unilib-ai]:not([disabled])').waitFor();
      await ui.locator('[data-unilib-ai]').click();
      await ui.waitFor({state:'hidden'});
      assert.equal(await page.locator('.workbench-assignment').count(),0);
      assert.equal(await page.evaluate(()=>window.__spaceTransfers),1);
      assert.equal(await page.evaluate(()=>window.__spaceTransfer[0].references.length),1);
      assert.deepEqual(errors,[]);
      if (process.env.EVIDENCE_DIR) {
        fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});
        fs.writeFileSync(path.join(process.env.EVIDENCE_DIR,`${engine.name()}-space.json`),JSON.stringify({oneTransfer:true,newPageDraftEmpty:true,clipboardPreselected:true,errors},null,2));
      }
    } finally { await browser.close(); }
  }
}));
