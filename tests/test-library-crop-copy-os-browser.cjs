// 안정화 2차 ⑤ F073: 라이브러리 자르기 창의 「복사」(↩·⌘C·단추)도 라이브러리 「클립보드에 복사」처럼
// 맥·윈도우 클립보드에 쓰고, 5E 클립보드 항목에 실제 크기(mm)를 적는다 — 알림의 「한글·PPT에서 ⌘V」가 참이 되게.
const { openLibrary } = require('./helpers/workspace-shortcuts.cjs');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');
const { setLibraryQuery } = require('./helpers/library-query.cjs');

function install() {
  window.__clipWrites = 0;
  try {
    const orig = navigator.clipboard.write.bind(navigator.clipboard);
    navigator.clipboard.write = async items => { window.__clipWrites++; try { return await orig(items); } catch { return undefined; } };
  } catch { }
}
const clipItems = page => page.evaluate(async () => {
  const url = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/drawer\.js(\?|$)/.test(n));
  return (await (await import(url)).clipList()).map(i => ({ name: i.name, source: i.source, mm: i.mm || null, w: i.w, h: i.h }));
});

(async () => {
  await withServer(async origin => {
    const app = await flow.openApp(chromium, origin, { ai: false });
    const { page, context } = app;
    try {
      await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin }).catch(() => {});
      await page.evaluate(install);
      await openLibrary(page);
      const ui = page.locator('.unified-library-overlay').last();
      await page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready', null, { timeout: 30000 });
      await ui.locator('[data-unilib-type="pdf"]').click();
      await setLibraryQuery(ui, 'circuit');
      await ui.locator('[data-result-id*="teacher-flow-textbook"]').first().click();
      await ui.locator('[data-unilib-adjust]').click();
      await ui.locator('[data-unilib-crop-image]').waitFor();
      await page.waitForFunction(() => { const image = document.querySelector('[data-unilib-crop-image]'), quality = document.querySelector('[data-unilib-crop-quality]'); return image?.naturalWidth >= 600 && quality?.hidden; }, null, { timeout: 30000 });
      const before = (await clipItems(page)).length;
      for (const [how, from, to] of [['Enter', [.14, .26], [.82, .62]], ['button', [.2, .3], [.6, .5]]]) {
        await page.evaluate(() => { window.__clipWrites = 0; });
        await flow.dragCropRegion(page, ui, from, to);
        if (how === 'Enter') {
          // 12-11: 끌기 뒤 초점이 가끔 검색 칸(INPUT)에 남아 Enter를 글자 입력으로 보고 놓쳤다(6번 중 4번). 자르기 칸으로 초점을 옮겨 놓고 누른다.
          await page.waitForFunction(() => document.querySelector('[data-unilib-crop-stage]'), null, { timeout: 8000 });
          await ui.locator('[data-unilib-crop-stage]').evaluate(stage => stage.focus({ preventScroll: true }));
          await page.keyboard.press('Enter');
        }
        else await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-action="copy"]').click();
        await page.waitForFunction(() => window.__clipWrites >= 1, null, { timeout: 8000 }).catch(() => {});
        await page.waitForTimeout(1500);
        assert.equal(await page.evaluate(() => window.__clipWrites), 1, `자르기 창 복사(${how})는 맥 클립보드에 한 번 쓴다`);
      }
      const items = await clipItems(page);
      assert.equal(items.length, before + 2, '5E 클립보드에도 둘 다 들어간다');
      const latest = items[0];
      assert.equal(latest.source, '라이브러리'); // 12-02 합침: 클립보드 띠에 그대로 보이는 출처 이름 — 옛 자르기 복사와 같은 「라이브러리」
      assert.ok(latest.mm?.w > 0 && latest.mm?.h > 0, `실제 크기(mm)를 적는다: ${JSON.stringify(latest)}`);
      assert.ok(latest.w > 0 && latest.h > 0, '화소 크기를 적는다');
      assert.equal(await ui.locator('[data-unilib-crop]').isVisible(), true, '자르기 창은 열어 둔다');
      assert.deepEqual(app.errors, []);
      console.log('PASS library crop copy writes OS clipboard');
    } finally { await app.browser.close(); }
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
