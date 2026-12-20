const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const { startServer, stopServer } = require('./run-browser-tests.cjs');

for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) {
  test(`real PDF image-mode lazy cards in ${engine.name()}`, { timeout: 90000 }, async t => {
    const out = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/library-real-image-scroll', engine.name());
    fs.mkdirSync(out, { recursive: true });
    let server, origin = process.env.PREVIEW_URL;
    if (!origin) { server = startServer(); origin = await server.ready; }
    const pdfPath = process.env.LIBRARY_REAL_PDF || path.join(out, 'p1_2027_11.pdf');
    if (!fs.existsSync(pdfPath)) {
      const response = await fetch('https://5e-exam-pdf.5e-desktop.workers.dev/v1/' + encodeURI('기출문제/물리1/p1_2027_11.pdf'));
      assert.ok(response.ok); fs.writeFileSync(pdfPath, Buffer.from(await response.arrayBuffer()));
    }
    const browser = await engine.launch();
    t.after(async () => { await browser.close(); if (server) await stopServer(server.child); });
    const page = await browser.newPage({ viewport: { width: 1512, height: 982 } });
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/real-scroll.pdf', route => route.fulfill({ path: pdfPath, contentType: 'application/pdf' }));
    await page.route('**/real-scroll-fixture', route => route.fulfill({ contentType: 'text/html', body: '<html data-theme="dark"><head><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/unified-library.css"><link rel="stylesheet" href="/css/loading/blur-reveal.css"><link rel="stylesheet" href="/css/loading/library-loading.css"><link rel="stylesheet" href="/css/button-design.css"></head><body></body></html>' }));
    if (process.env.LIBRARY_BASELINE_JS) await page.route('**/js/unified-library-ui.js*', route => route.fulfill({ path: process.env.LIBRARY_BASELINE_JS, contentType: 'text/javascript' }));
    await page.goto(new URL('/real-scroll-fixture', origin).href);
    await page.evaluate(async () => {
      const [{ createPdfRuntime }, { createPdfResultResolver }, { createUnifiedLibraryProvider, setLibraryExamTags }, { createUnifiedLibraryUi }] = await Promise.all([
        import('/js/pdf-library/pdf-runtime.js'), import('/js/pdf-library/pdf-library-ui.js'), import('/js/library/provider.js?v=1.7.0-four-session-integration'), import('/js/unified-library-ui.js'),
      ]);
      setLibraryExamTags(await (await fetch('/assets/exampool/convert/data/library-tags.json')).json());
      const runtime = createPdfRuntime();
      const doc = await runtime.openDocument({ id: 'real-scroll', title: 'p1_2027_11.pdf', url: new URL('/real-scroll.pdf', location.href).href, source: { kind: 'pack', displayName: 'p1_2027_11.pdf', locator: 'p1_2027_11.pdf' } });
      const resolver = createPdfResultResolver({ getIdentity: () => 'real-scroll', openDocument: async () => doc,
        ensurePageRecord: (...args) => runtime.ensurePageRecord(...args), detectCandidates: input => runtime.detectFigureCandidates(input), schedule: task => task() });
      const materializers = { pdf: async ({ source, options }) => {
        const value = await runtime.renderCrop({ source, dpi: 110, targetPixelWidth: options.previewPixelWidth || 400 });
        return { ...value, dataUrl: await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.readAsDataURL(new Blob([value.bytes], { type: 'image/png' })); }) };
      } };
      const provider = () => createUnifiedLibraryProvider({ pdfDocuments: [doc], resolvedPdfResults: resolver.values(), materializers });
      window.realScroll = { doc, resolver, provider, calls: [], errors: [], active: 0 };
      window.realScroll.ui = createUnifiedLibraryUi({ getProvider: async () => provider(), insertMaterialized: async () => {}, pdfUi: { resolveResult: async result => {
        window.realScroll.calls.push(result.id);
        window.realScroll.active++;
        try {
          return await resolver.resolve(result);
        } catch (error) { window.realScroll.errors.push(error.message); throw error; }
        finally { window.realScroll.active--; }
      } } });
      await window.realScroll.ui.open();
    });
    const ui = page.locator('.unified-library-overlay').last();
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-representation="image"]').waitFor();
    const initial = await page.evaluate(() => realScroll.provider().search({ kinds: ['crop'] }).map(r => ({ id: r.id, figures: r.variants.figures.length })));
    assert.ok(initial.length >= 15, 'real PDF supplies the question list');
    assert.ok(initial.some(r => r.figures === 0), 'unselected results begin without resolved figure coordinates');
    if (!process.env.LIBRARY_BASELINE_JS) {
      // 과학 도판은 PDF 영역 분석 대신 문항 JSON에서 가져온다. 응답이 늦어도 전체 보기로 돌아갈 수 있어야 한다.
      let release;
      const hold = new Promise(resolve => { release = resolve; });
      const question = /\/q\/p1_2027_11_\d+\.json$/;
      await page.route(question, async route => { await hold; await route.continue(); });
      const request = page.waitForRequest(question);
      await ui.locator('[data-representation="image"]').click();
      await request;
      await ui.locator('[data-representation="image"]').click();
      const response = page.waitForResponse(question);
      release();
      assert.ok((await response).ok());
      await page.waitForFunction(() => document.querySelector('[data-representation="image"]')?.getAttribute('aria-pressed') === 'false');
      assert.equal(await ui.locator('canvas[data-figure-thumb]').count(), 0, 'late figure analysis cannot overwrite full mode');
      await page.screenshot({ path: path.join(out, 'late-resolution-full-mode.png') });
    }
    await ui.locator('[data-representation="image"]').click();
    const scroller = ui.locator('.unilib-result-scroll');
    await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const last = ui.locator('[data-result-id]').last();
    await last.scrollIntoViewIfNeeded();
    await last.locator('.unilib-thumb img').first().waitFor().catch(async error => {
      await page.screenshot({ path: path.join(out, 'real-scroll-failure.png') });
      fs.writeFileSync(path.join(out, 'failure.json'), JSON.stringify({ initial, card: await last.innerHTML(), calls: await page.evaluate(() => realScroll.calls), error: error.message }, null, 2));
      throw error;
    });
    const late = await last.evaluate(el => ({ id: el.dataset.resultId, selected: el.getAttribute('aria-selected'), imageHidden: getComputedStyle(el.querySelector('img')).visibility, size: [el.querySelector('img').naturalWidth, el.querySelector('img').naturalHeight] }));
    assert.equal(late.selected, 'false');
    assert.equal(late.imageHidden, 'visible');
    assert.ok(late.size.every(n => n > 0));
    await page.screenshot({ path: path.join(out, 'real-scroll-image.png') });
    const buttons = await ui.locator('.unilib-actions > button').evaluateAll(es => es.filter(e => !e.hidden).map(e => {
      const s = getComputedStyle(e), r = e.getBoundingClientRect();
      return { label: e.textContent, borderWidth: s.borderTopWidth, color: s.borderTopColor, shadow: s.boxShadow, width: r.width, height: r.height };
    }));
    fs.writeFileSync(path.join(out, 'buttons.json'), JSON.stringify(buttons, null, 2));
    assert.equal(buttons.length, 4);
    assert.ok(buttons.every(b => b.borderWidth === '0px' && b.shadow === 'none'));
    await last.click();
    await page.waitForFunction(() => document.querySelector('[data-representation="image"]')?.getAttribute("aria-pressed") === "true", null, { timeout: 5000 });
    assert.equal(await ui.locator('[data-representation="image"]').getAttribute('aria-pressed'), 'true');
    await ui.locator('[data-representation="image"]').click();
    assert.equal(await ui.locator('canvas[data-figure-thumb]').count(), 0);
    const receipt = { engine: engine.name(), pdfSha256: require('node:crypto').createHash('sha256').update(fs.readFileSync(pdfPath)).digest('hex'), initial, late, buttons, lateResolutionFullMode: true, calls: await page.evaluate(() => realScroll.calls), errors: [...errors, ...await page.evaluate(() => realScroll.errors)] };
    fs.writeFileSync(path.join(out, 'real-scroll-receipt.json'), JSON.stringify(receipt, null, 2));
    assert.deepEqual(receipt.errors, []);
  });
}
