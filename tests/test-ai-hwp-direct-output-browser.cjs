'use strict';

// Historical synthetic candidates exercise the real document/canvas UI.
// No model quality or native Safari claim is made by this local regression.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const { instrumentAiMain } = require('./helpers/canonical-fixture-adapter.cjs');
const root = path.resolve(__dirname, '..');
const evidence = path.resolve(process.env.EVIDENCE_DIR || '_work/feedback/parts/ai-hwp-direct-output');
process.env.APP_ENTRY = '/';
const lifecycle = fs.readFileSync(path.join(root, 'tests/test-ai-workspace-lifecycle-browser.cjs'), 'utf8');
const start = lifecycle.indexOf('function seedRequestWorkspaces(');
const end = lifecycle.indexOf('\nasync function requestBrowserFixture(', start);
assert.ok(start >= 0 && end > start);
const seed = lifecycle.slice(start, end).replace('window.__task5Expected = structuredClone(tabs);', `
  for (const tab of tabs) { tab.conversionKind = 'image'; tab.generated[0].reviewState = 'scoped-applied'; }
  tabs[1].generated[0].labelPlan = { version:4, frozen:true, reviewRequired:true, uncertainties:[], labels:[
    { id:'direct-label', text:'direct output label', mode:'text', scope:'general', contentMode:'plain',
      position:{x:.5,y:.2}, anchor:{x:.5,y:.2}, typography:{role:'text',bounds:{x:.3,y:.15,w:.4,h:.1}} }
  ] };
  window.__task5Expected = structuredClone(tabs);`);

h.withServer(async origin => {
  fs.mkdirSync(evidence, { recursive:true });
  for (const [engineName, engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless:true });
    const page = await browser.newPage({ viewport:{width:1440,height:1000} }), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.addInitScript({ content:seed + '\nseedRequestWorkspaces(3);' });
      const observed = instrumentAiMain(root, { manager:'__directManager', state:'__directState' });
      await page.route('**/js/main.js?*', route => route.fulfill({ contentType:'text/javascript', body:observed.body }));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=0'); await h.ready(page);
      await page.evaluate(() => __directManager.sharingSnapshot());
      const ai = page.locator('#ai-image-panel');
      const choose = async id => {
        if (!await ai.isVisible()) await page.locator('#ai-image-install-open').click();
        await ai.locator(`[data-tab-id="${id}"] .ai-task-tab-select`).click();
        await page.waitForFunction(id => {
          const active = document.querySelector('#ai-image-panel .ai-task-tab.is-on');
          const card = document.querySelector('#ai-image-panel .is-ai-active-candidate');
          return active?.dataset.tabId === id && card?.dataset.aiCandidateId === id.replace('task-', 'candidate-');
        }, id);
      };
      // 카드의 '캔버스에 삽입'은 숨겨지고(2026-10-12~13) 아래 단추 줄의 한 단추가 선택한 결과를 넣는다.
      const output = ai.locator('[data-ai-insert-selected]');
      await choose('task-0'); await output.click(); await ai.waitFor({ state:'hidden' });
      await h.crop(page);
      await page.locator('[data-dialog-purpose="hwp"]').getByRole('button', { name:'새 문서 만들기', exact:true }).click();
      await h.place(page);
      const firstPicture = (await h.pictures(page))[0];
      await h.action(page, 'close');

      await choose('task-1');
      assert.equal(await ai.locator('[data-tab-id="task-0"]').evaluate(node => node.classList.contains('is-exam-linked')), true, 'Confirmed document link is shown on its AI task');
      await output.click(); await ai.waitFor({ state:'hidden' });
      const originalDrawing = await page.evaluate(() => structuredClone(__directState.get().objects));
      assert.equal(originalDrawing.filter(o => o.type === 'image').length, 2, 'Ordinary canvas insertion preserves composition');
      // Existing figure ownership must not be silently overwritten by task 1.
      await h.sendCanvas(page); await h.idle(page);
      assert.equal(await page.locator('.capture-overlay').count(), 0);
      assert.match(await page.locator('#exam-status').textContent(), /다른 그림에 연결/);
      await page.getByRole('button', { name:'확인', exact:true }).filter({ visible:true }).click().catch(() => {});

      // 1.7.3(11-29 시안 3장, 사용자 결정): 「exam/hwp로 보내기」는 5E_exam 문항이나 5E_hwp 그림에서 연(연결된) 작업만 보낸다.
      // 연결되지 않은 작업에서는 흐린 단추(aria-disabled)이고, 누르면 말풍선으로 이유를 알릴 뿐 아무것도 보내지 않는다.
      await choose('task-1');
      const direct = ai.locator('[data-ai-exam-send]');
      assert.equal(await direct.count(), 1, 'The output row keeps one exam/hwp send action');
      assert.equal(await direct.isVisible(), true);
      assert.equal((await direct.textContent()).trim(), 'exam/hwp');
      assert.equal(await direct.getAttribute('aria-disabled'), 'true', 'An unlinked task cannot send back to exam/hwp');
      await direct.click({ force:true });
      const bubble = ai.locator('.ai-output-bubble');
      await bubble.waitFor({ state:'visible' });
      assert.match(await bubble.textContent(), /되돌려 보낼 곳이 없습니다/);
      await page.waitForTimeout(400);
      assert.equal(await page.locator('.capture-overlay').count(), 0, 'Clicking the dim send button starts no crop');
      assert.equal(await ai.isVisible(), true, 'The AI panel stays open');
      assert.equal((await h.pictures(page)).length, 1, 'An unlinked task adds no document picture');
      await bubble.waitFor({ state:'detached', timeout:6000 });
      fs.writeFileSync(path.join(evidence, engineName + '-ownership.json'), JSON.stringify({
        unrelatedOwnerProtected:true, unlinkedSendBlocked:true, retainedCanvasImages:2, nativeSafari:false,
      }, null, 2));

      // 연결된 작업(task-0, 문서 그림과 연결됨)은 같은 단추로 보낸다 — 라벨 끔을 지키고 자기 그림 자리를 바꾼다.
      await choose('task-0');
      assert.equal(await direct.getAttribute('aria-disabled'), 'false', 'A linked task can send back to its document figure');
      assert.equal(await direct.isEnabled(), true);
      // 2026-10-13(4dbdd0b8)부터 보내기 단추는 출력 단추 줄의 다른 단추와 같은 모양이다.
      assert.equal(await direct.evaluate(node => getComputedStyle(node).borderTopColor),
        await ai.locator('[data-ai-insert-selected]').evaluate(node => getComputedStyle(node).borderTopColor), 'HWP send matches its output row');
      for (const width of [1440, 1024, 800] /* 760px 이하는 모바일 버전 때(I5) — 1단계 결정 */) {
        await page.setViewportSize({width,height:1000});
        await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
        const placement = await direct.evaluate(node => {
          const rect=node.getBoundingClientRect(), close=node.closest('#ai-image-panel').querySelector('[data-ai-close]').getBoundingClientRect(); // 보내기 단추는 아래 출력 줄로 옮겨졌다(4dbdd0b8).
          return {width:rect.width,left:rect.left,right:rect.right,bottom:rect.bottom,top:rect.top,closeLeft:close.left,closeTop:close.top,closeBottom:close.bottom};
        });
        assert.ok(placement.width > 0 && placement.left >= 0 && placement.right <= width, `Visible send button at width ${width}: ${JSON.stringify(placement)}`);
        assert.ok(placement.right <= placement.closeLeft || placement.bottom <= placement.closeTop || placement.top >= placement.closeBottom, 'Send and close never overlap');
      }
      await page.setViewportSize({width:1440,height:1000});
      const before = await page.evaluate(async () => (await __directManager.sharingSnapshot()).workspaces.flatMap(w => w.tabs).find(t => t.id === 'task-0'));
      await h.crop(page, '#ai-image-panel [data-ai-exam-send]'); await h.place(page);
      const pictures = await h.pictures(page);
      assert.equal(pictures.length, 1, 'Sending the linked task replaces its own figure');
      const sent = pictures.find(p => p.figure.context.ai?.taskId === 'task-0');
      assert.ok(sent, 'The replaced figure stays owned by its AI task');
      // 연결된 작업은 자기 문서 그림(연결된 캔버스 장면)을 바꾼다 — 그 장면에 결과 그림이 그대로 들어 있어야 한다.
      assert.ok(sent.figure.source.pages[0].objects.some(o => o.type === 'image' && o.src === before.generated[0].data), 'The sent figure carries the retained candidate unchanged');
      const after = await page.evaluate(async () => (await __directManager.sharingSnapshot()).workspaces.flatMap(w => w.tabs).find(t => t.id === 'task-0'));
      assert.deepEqual(after.generated, before.generated, 'Document output never edits the retained candidates');

      await h.action(page, 'close'); await choose('task-0');
      await h.crop(page, '#ai-image-panel [data-ai-exam-send]'); await h.place(page);
      assert.equal((await h.pictures(page)).length, 1, 'Sending the same task again still replaces its own figure');
      await h.action(page, 'close'); await choose('task-2');
      assert.equal(await direct.getAttribute('aria-disabled'), 'true');
      await direct.click({ force:true }); await bubble.waitFor({ state:'visible' });
      assert.equal(await page.locator('.capture-overlay').count(), 0);
      assert.equal(await ai.locator('.ai-task-tab.is-on').getAttribute('data-tab-id'), 'task-2');
      assert.equal(await ai.locator('[data-tab-id="task-2"]').evaluate(node => node.classList.contains('is-exam-linked')), false, 'A blocked send never presents a live AI link');
      assert.equal(await ai.locator('[data-tab-id="task-0"]').evaluate(node => node.classList.contains('is-exam-linked')), true, 'The confirmed link marker is preserved');
      assert.equal((await h.pictures(page)).length, 1, 'Blocked task adds no document picture');
      const linkState = await page.evaluate(() => __directState.get().pages.map(p => ({id:p.id,link:p.meta?.examLink,pending:p.meta?.examPendingLink})));
      assert.equal(linkState.filter(p => p.link).length, 1);
      await ai.locator('[data-ai-close]').click(); await ai.waitFor({state:'hidden'});
      await page.locator('.app-switch-image [data-app-switch=\"hwp\"]').evaluate(b=>b.click()); await h.idle(page);
      const waiting=page.waitForEvent('download'); await h.action(page,'save');
      const file=path.join(evidence,engineName+'-pending.5e'); await (await waiting).saveAs(file); await h.idle(page);
      const portable=await browser.newContext({viewport:{width:1440,height:1000}});
      try {
        const reopened=await portable.newPage();
        reopened.on('pageerror',error=>errors.push(error.message));
        const observation=instrumentAiMain(root,{seedReady:false,manager:'__directManager',state:'__directState'});
        await reopened.route('**/js/main.js?*',route=>route.fulfill({contentType:'text/javascript',body:observation.body}));
        await reopened.addInitScript(()=>localStorage.setItem('5e.tutorial.bannerSeen','true'));
        await h.navigate(reopened,origin+'/?mode=pro&mobile=0&exam=1'); await h.ready(reopened);
        await h.openExamProject(reopened, file);
        assert.equal((await h.pictures(reopened)).length,1);
        await h.action(reopened,'close'); if(!await reopened.locator('#ai-image-panel').isVisible()) await reopened.locator('#ai-image-install-open').click();
        const restored=reopened.locator('#ai-image-panel [data-tab-id="task-2"]'); await restored.waitFor({state:'visible'});
        assert.equal(await restored.evaluate(node=>node.classList.contains('is-exam-linked')),false,'Portable reopen keeps an unlinked task unlinked');
        assert.equal(await reopened.locator('#ai-image-panel [data-tab-id="task-0"].is-exam-linked').count(),1,'The confirmed AI connection survives portable reopen');
        assert.equal(await reopened.locator('#ai-image-panel [data-tab-id="task-1"].is-exam-linked').count(),0,'An unlinked task is not marked after reopen');
        await reopened.locator('#ai-image-panel [data-ai-close]').click();
        const pageId=await reopened.evaluate(link=>__directState.get().pages.find(p=>p.meta?.examLink?.tabId===link.tabId&&p.meta.examLink.assetId===link.assetId).id,firstPicture.figure.link);
        const sourcePage=reopened.locator(`#page-menu-list .page-menu-row[data-id="${pageId}"]`);
        await reopened.locator('#page-menu-btn').click();
        await sourcePage.locator('.page-menu-item').click();
        await reopened.locator('#page-menu-btn').click();
        await sourcePage.click({button:'right'});
        await reopened.getByText('문서 그림 연결 해제',{exact:true}).click();
        if(!await reopened.locator('#ai-image-panel').isVisible()) await reopened.locator('#ai-image-install-open').click();
        assert.equal(await reopened.locator('#ai-image-panel [data-tab-id="task-0"].is-exam-linked').count(),0,'Explicit unlink also clears retained AI navigation rows');
      } finally {await portable.close();}
      assert.deepEqual(errors, []);
      assert.equal(await page.evaluate(() => __task2.sends.length), 0);
      await page.evaluate(() => Promise.all(document.getAnimations().map(animation => animation.finished.catch(() => {}))));
      console.log(engineName + ': unlinked send blocked with notice, linked send, owner preservation and replacement passed');
    } finally {
      await page.screenshot({ path:path.join(evidence, engineName + '.png') }).catch(() => {});
      await browser.close();
    }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
