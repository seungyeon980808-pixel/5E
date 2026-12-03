// 1.7.3(사용자 11-29): 5E_hwp에서 5E 객체(라벨·글 등)가 든 그림의 「고치기」는 AI 직접 편집(한 장 그림으로 굳음)이 아니라
// 한글 위 5E 편집기(body.exam-editing)로 열린다. 객체는 그대로 고칠 수 있게 남는다. 보통 그림은 test-rhwp-direct-edit-browser.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const fixture = 'data:image/png;base64,' + fs.readFileSync(path.resolve(__dirname, 'fixtures/rights-clear-smoke.png')).toString('base64');

h.withServer(async origin => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 950 } });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.addInitScript(() => { localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); });
    await h.navigate(page, new URL('', origin).href + '?mode=pro&mobile=0&exam=1', { waitUntil: 'domcontentloaded' }); await h.ready(page);
    await h.action(page, 'close');
    await page.evaluate(async fixture => {
      const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
      const { prepareLoadedProject, serialize } = await import('/js/project-io.js?v=1.7.0-four-session-integration');
      state.update(s => {
        s.objects = [
          { id: 'fig-image', type: 'image', src: fixture, x: -20, y: -15, w: 40, h: 30, rotation: 0, mode: 'edit', opacity: 1, exportable: true, aspectLocked: true, cutouts: [], layerId: 1, order: 0 },
          { id: 'fig-label', type: 'text', text: '태양계', x: 0, y: 10, fontSize: 4, rotation: 0, layerId: 1, order: 1 },
        ];
        s.selectedIds = []; s.artboard = { w: 100, h: 100 }; s.viewBox = { x: -50, y: -50, w: 100, h: 100 };
        s.objects = prepareLoadedProject(serialize(s)).active.objects;
      });
    }, fixture);
    await h.crop(page); await h.place(page);
    const kinds = (await h.pictures(page))[0]?.figure?.source?.pages?.[0]?.objects?.map(object => object.type) || [];
    assert.ok(kinds.includes('text'), `5E 객체가 든 그림으로 들어간다: ${kinds}`);

    const pt = await h.point(page, 'image', 0); await page.mouse.click(pt.x, pt.y); await h.idle(page);
    await page.locator('#exam-picture-controls [data-picture-modify]').click();
    // 12-03 시안 38: 고치기는 언제나 수정 화면으로 — 5E 객체 그림은 「그림 편집」 하나가 보이고, 누르면 한글 위 5E 편집기(객체 그대로).
    await h.waitDirect(page);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('#ai-image-panel .ai-hwp-direct-row > button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim())), ['그림 편집'], '5E 객체 그림은 「그림 편집」 하나');
    await page.locator('#ai-image-panel [data-ai-hwp-original]').click();
    await page.waitForFunction(() => document.body.classList.contains('exam-editing'), null, { timeout: 30000 });
    await page.waitForFunction(() => document.querySelector('#ai-image-panel')?.hidden !== false, null, { timeout: 10000 });// 그림 편집으로 넘어가면 수정 화면은 닫힌다
    const editable = await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); return state.get().objects.map(object => object.type); });
    assert.ok(editable.includes('text'), `5E 편집기에 객체가 그대로: ${editable}`);
    assert.deepEqual(errors, []);
    await context.close();
    console.log('chromium: 5E 객체 그림의 고치기 = 수정 화면 → 그림 편집 → 한글 위 5E 편집기, 객체 그대로 통과');
  } finally { await browser.close(); }
}).catch(error => { console.error(error); process.exitCode = 1; });
