const { waitForCondition } = require('./helpers/wait-for-condition.cjs');
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

async function scenario(engine, origin, surface) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL(surface + '?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    const runtime = h.runtime(page);
    const moduleUrl = new URL('unified-library-ui.js' + runtime.moduleQuery, runtime.mainUrl).href;
    await page.evaluate(async moduleUrl => {
      const { createUnifiedLibraryUi } = await import(moduleUrl);
      // 실제 PDF 쪽처럼 base64 주소로 준다(12-01: 복사 모션이 base64만 풀어서, %-인코딩 SVG 주소면 클립보드에 넣고도 「넣지 못했습니다」가 뜬다 — 제품 쪽 확인 필요).
      const dataUrl = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><circle cx="300" cy="400" r="100" fill="black"/></svg>');
      const file = { id: 'confirm-book', kind: 'pdf', title: '확정 검수', pageCount: 1, sourceId: 'source', sourceLabel: '확정 검수', documentId: 'confirm-book',
        provenance: { provider: 'pdf', documentId: 'confirm-book', pageNumber: 1 },
        loadPreview: async () => ({ dataUrl, result: { id: 'page-1', kind: 'page', provenance: { provider: 'pdf', documentId: 'confirm-book', pageNumber: 1, rect: [0, 0, 1, 1] } } }) };
      window.delayCrop = () => { let release; window.cropGate = { promise: new Promise(resolve => { release = resolve; }), release: () => release() }; };
      const provider = { revision: 'confirm-test', getSources: () => [], getExamFilterOptions: () => ({}), search: () => [], listPdfFiles: () => [file],
        materialize: async (result, options) => { if (options.representation === 'manual') await window.cropGate.promise; return { dataUrl, provenance: result.provenance }; } };
      window.confirmUi = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
      await window.confirmUi.open();
    }, moduleUrl);
    const ui = page.locator('.unified-library-overlay').last();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    const stage = ui.locator('[data-unilib-crop-stage]');
    // 12-01 시안 23(자르기 통일): 「모음」(N개·추가)이 없어졌다. 영역이 없을 때 Enter = 보이는 쪽 가운데에 영역,
    // 영역이 있을 때 Enter·Space = 막대의 주 단추(라이브러리는 「복사」) — 그 영역 하나가 바로 5E 클립보드로 간다.
    const drawerUrl = new URL('drawer.js' + runtime.moduleQuery, runtime.mainUrl).href;
    const clips = () => page.evaluate(async url => (await (await import(url)).clipList()).length, drawerUrl);
    const region = ui.locator('[data-unilib-crop] .crop-region');
    const hasRegion = async () => (await region.getAttribute('class')).split(/\s+/).includes('has-region');
    const before = await clips();
    // 정확한 자르기가 아직 준비되지 않은 동안 누른 키: 한 번만 넘기고, 겹친 키는 버린다.
    await page.evaluate(() => window.delayCrop()); await stage.focus();
    await page.keyboard.press('Enter');
    assert.equal(await hasRegion(), true, 'Enter without a region makes one in the visible page');
    await page.keyboard.press('Space'); await page.keyboard.press('Space'); await page.keyboard.press('Enter');
    assert.equal(await clips(), before, 'nothing reaches the clipboard before the crop is ready');
    await page.evaluate(() => window.cropGate.release());
    await waitForCondition(page, async ([url, n]) => (await (await import(url)).clipList()).length > n, [drawerUrl, before]);
    await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
    for (let i = 0; i < 5; i++) await page.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await clips(), before + 1, 'duplicate keys while busy copy the region once');
    assert.equal(await ui.locator('[data-unilib-crop]').isVisible(), true, 'the crop window stays open after copying');

    // 넘기는 중에 창을 닫으면(Esc 두 번: 영역 버림 → 창 닫기) 늦게 끝난 자르기는 클립보드에 들어가지 않는다.
    await page.evaluate(() => window.delayCrop()); await stage.focus();
    await page.keyboard.press('Enter'); await page.keyboard.press('Space');
    await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    await ui.locator('[data-unilib-crop]').waitFor({ state: 'hidden' });
    await page.evaluate(() => window.cropGate.release());
    await page.waitForTimeout(300);
    assert.equal(await clips(), before + 1, 'closing cancels the pending copy');
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    assert.equal(await hasRegion(), false, 'a reopened crop starts without a region');
    assert.deepEqual(errors, []);
    console.log(engine.name() + ' ' + surface + ': keyboard region, gated copy once, duplicate keys and close cancellation passed');
  } finally { await browser.close(); }
}
(async () => h.withServer(async origin => {
  for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) for (const surface of ['/']) await scenario(engine, origin, surface);
}))().catch(error => { console.error(error); process.exitCode = 1; });
