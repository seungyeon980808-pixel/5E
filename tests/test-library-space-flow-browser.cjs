const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {chromium,webkit} = require('playwright');
const h = require('./helpers/rhwp-exam.cjs');
const {installCropFixture,pointerOnImage} = require('./helpers/crop-loading-fixture.cjs');

// 1.7.3 시안 4장: 작업대가 없어졌다 — AI는 지금 보는 그림을 바로 보낸다. 12-01 시안 23: 자르기 창의 가선택은 영역 막대의 「복사 ↩」.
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
      assert.equal(await ui.locator('[data-unilib-crop] .crop-region.has-region').count(),0,'opening a source never selects the whole page implicitly');
      const {point} = await pointerOnImage(page,ui,.25);
      await page.mouse.down();await page.mouse.move(point.x+80,point.y+90,{steps:5});await page.mouse.up();
      // 12-01 시안 23(자르기 통일): 「모음」이 없어졌다 — 영역 아래 막대의 주 단추(라이브러리는 「복사」)가 가선택, Space로 누른다.
      const bar = ui.locator('[data-unilib-crop] .crop-region.has-region .crop-region-bar:not([hidden])');
      await bar.locator('[data-crop-action]').first().waitFor();
      assert.deepEqual(await bar.locator('[data-crop-action]').evaluateAll(b=>b.map(x=>`${x.dataset.cropAction}${x.classList.contains('is-primary')?'*':''}`)),['copy*'],'자르기 영역의 가선택은 「복사」');
      if (process.env.EVIDENCE_DIR && engine === chromium) {
        fs.mkdirSync(process.env.EVIDENCE_DIR,{recursive:true});
        await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'crop-ready-1440.png')});
        await page.setViewportSize({width:1080,height:800});
        await page.screenshot({path:path.join(process.env.EVIDENCE_DIR,'crop-ready-1080.png')});
        await page.setViewportSize({width:1440,height:950});
      }
      assert.equal(await ui.locator('[data-unilib-crop-workbench]').count(),0,'「작업대에 넣기」는 없다');
      await page.keyboard.press('Space');
      // 넣은 뒤 창은 열린 채 영역만 지워진다 — 확인한 뒤 ✕로 닫는다.
      await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({state:'attached'});
      // 12-02 F073: 맥 클립보드에도 쓴다 — 권한이 없는 검사 브라우저에서는 「맥 클립보드에는 넣지 못했고 5E 클립보드에는 넣었습니다」.
      await page.waitForFunction(()=>/클립보드에(는)? 넣었습니다/.test(document.querySelector('.unified-library-overlay [data-unilib-status]')?.textContent || ''));
      if(!await ui.locator('[data-unilib-crop]').isVisible())throw new Error('클립보드에 넣어도 자르기 창은 열려 있어야 한다');
      await ui.locator('[data-unilib-crop-cancel]').click();await ui.locator('[data-unilib-crop]').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>window.__acceptedAssets.size),0,'클립보드로 넘긴 영역은 크롭 모음에 남지 않는다');
      await ui.locator('[data-result-id="geometry-book:page:2"]').dblclick();
      await ui.locator('[data-unilib-crop-load-state]').waitFor({state:'hidden'});
      assert.equal(await ui.locator('[data-unilib-crop]').getAttribute('data-pdf-page'),'2');
      assert.equal(await ui.locator('[data-unilib-crop] .crop-region.has-region').count(),0,'another page opens a fresh crop without a region');
      assert.equal(await page.locator('.workbench-assignment').count(),0,'작업 나누기 창은 열리지 않는다');
      await page.keyboard.press('Escape');
      await ui.locator('[data-unilib-crop]').waitFor({state:'hidden'});
      // AI: 지금 보는 쪽을 바로 보낸다(작업 나누기 창 없이 한 번).
      // 12-09: PDF 탭만 볼 때는 AI 단추를 숨긴다(9162eec1 PDF 탭 정리) — 「전체」에서 PDF를 골라 보낸다.
      await ui.locator('[data-unilib-type="all"]').click();
      await ui.locator('[data-result-id="geometry-book"]').click();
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
