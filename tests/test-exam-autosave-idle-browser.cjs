// 5E_hwp 자동 저장은 바뀐 것이 있을 때만 한다(F023·F054·F055).
// - 시작 창이 조판 엔진만 미리 띄우고 5E_hwp를 한 번도 열지 않았으면, 그림 화면을 고쳐도 8초 뒤 시험지 초안을 쓰지 않는다.
// - 5E_hwp를 연 뒤에도 화면 이동(viewBox)만 했으면 초안을 다시 쓰지 않는다.
// - 그림이 바뀌면 초안은 쓰되, 한글 문서 판이 그대로면 HWPX를 다시 내보내지 않는다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const V = '?v=1.7.0-four-session-integration';
const CLOSED_SAVE_WAIT = 9500;

h.withServer(async origin => {
  for (const [name, engine] of Object.entries({ chromium, webkit }).filter(([k]) => !process.env.BROWSER_ENGINE || k === process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }), errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await h.navigate(page, origin + '/?mode=pro&mobile=0&exam=0&start=1');
      const card = page.locator('[data-ss-new="image"]');
      await card.waitFor({ state: 'visible', timeout: 90000 });
      await page.waitForFunction(() => !document.querySelector('[data-ss-new="image"]')?.disabled, null, { timeout: 90000 });
      // 조판 엔진을 미리 띄운 뒤(시작 창 로딩 단계) 새 그림으로 들어간다.
      await page.waitForFunction(() => !!document.querySelector('#exam-studio iframe')?.contentWindow?.rhwpStudio, null, { timeout: 90000 });
      await card.click();
      await page.waitForFunction(() => !document.getElementById('start-screen'), null, { timeout: 60000 });
      await page.evaluate(async V => {
        const { RhwpExamBridge } = await import('/js/rhwp-exam-bridge.js' + V);
        window.__examExports = 0;
        const original = RhwpExamBridge.prototype.exportDraftHwpx;
        RhwpExamBridge.prototype.exportDraftHwpx = function (...args) { window.__examExports++; return original.apply(this, args); };
      }, V);
      const drafts = () => page.evaluate(async V => {
        const { listExamDrafts } = await import('/js/rhwp-exam-project.js' + V);
        return (await listExamDrafts()).map(row => row.updatedAt).sort().join(',');
      }, V);
      const exports = () => page.evaluate(() => window.__examExports);
      const edit = body => page.evaluate(async ({ V, body }) => {
        const { state } = await import('/js/state.js' + V);
        const { setActiveTool } = await import('/js/tools.js' + V);
        if (body === 'view') { setActiveTool('RECT'); state.update(s => { s.viewBox.x += 1; }); setActiveTool('V'); return; }
        state.update(s => { s.objects.push({ id: 'r' + Date.now(), type: 'rect', x: 0, y: 0, w: 3, h: 2, strokeWidth: 0.2 }); });
      }, { V, body });

      // 1) 5E_hwp를 열지 않은 채 그림을 고치고 화면을 옮긴다 → 초안도 내보내기도 없다.
      const before = await drafts();
      await edit('draw'); await edit('view');
      await page.waitForTimeout(CLOSED_SAVE_WAIT);
      assert.equal(await exports(), 0, `${name}: 5E_hwp를 열지 않았으면 HWPX를 내보내지 않는다`);
      assert.equal(await drafts(), before, `${name}: 5E_hwp를 열지 않았으면 시험지 초안을 쓰지 않는다`);

      // 2) 5E_hwp를 열고 새 문서를 만든 뒤 닫는다 → 한 번은 저장된다.
      await page.locator('.app-switch-image [data-app-switch="hwp"]').evaluate(b => b.click()); await h.idle(page);
      await h.action(page, 'new'); await h.idle(page);
      await page.waitForTimeout(2500);
      await h.action(page, 'close'); await h.idle(page);
      await page.waitForTimeout(1500);
      const opened = await drafts(), exportedOnce = await exports();
      assert.ok(opened && opened !== before, `${name}: 5E_hwp에서 고치면 초안이 저장된다`);
      assert.ok(exportedOnce >= 1, `${name}: 5E_hwp에서 고치면 HWPX를 내보낸다`);

      // 3) 화면만 옮긴다 → 초안을 다시 쓰지 않는다.
      await edit('view');
      await page.waitForTimeout(CLOSED_SAVE_WAIT);
      assert.equal(await drafts(), opened, `${name}: 화면 이동만으로는 초안을 다시 쓰지 않는다`);
      assert.equal(await exports(), exportedOnce, `${name}: 화면 이동만으로는 HWPX를 다시 내보내지 않는다`);

      // 4) 그림을 고친다 → 시험지가 빈 새 문서(그림 없음·문서 그대로)라 초안을 다시 쓰지 않는다(12-03 F056 — 그림은 자동 저장이 맡음).
      await edit('draw');
      await page.waitForTimeout(CLOSED_SAVE_WAIT);
      assert.equal(await drafts(), opened, `${name}: 빈 시험지면 그림이 바뀌어도 초안을 다시 쓰지 않는다(F056)`);
      assert.equal(await exports(), exportedOnce, `${name}: 한글 문서가 그대로면 HWPX를 다시 내보내지 않는다`);
      assert.deepEqual(errors, [], `${name}: 페이지 오류 없음`);
      console.log(`${name}: exam autosave idle ok (exports ${exportedOnce})`);
    } finally { await browser.close(); }
  }
}).catch(error => { console.error(error); process.exitCode = 1; });
