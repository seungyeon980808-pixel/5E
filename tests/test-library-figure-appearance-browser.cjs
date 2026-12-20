const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { startServer, stopServer } = require('./run-browser-tests.cjs');

for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) test(`library figure selection preserves the visible diagram in ${engine.name()}`, { timeout: 45000 }, async t => {
  const evidence = path.join(process.env.EVIDENCE_DIR || '_work/feedback/parts/button-design-correction', engine.name());
  fs.mkdirSync(evidence, { recursive: true });
  let server, origin = process.env.RELEASE_URL;
  if (!origin) { server = startServer(); origin = await server.ready; }
  const browser = await engine.launch({ headless: true });
  t.after(async () => { await browser.close(); if (server) await stopServer(server.child); });
  const page = await browser.newPage({ viewport: { width: 1512, height: 982 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/figure-appearance-fixture', route => route.fulfill({ contentType: 'text/html', body: '<html data-theme="dark"><head><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/design-tokens.css"><link rel="stylesheet" href="/css/unified-library.css"><link rel="stylesheet" href="/css/graphite-shell.css"><link id="effect-css" rel="stylesheet" href="/css/button-design.css"></head><body></body></html>' }));
  await page.goto(origin + '/figure-appearance-fixture');
  await page.evaluate(async () => {
    const { initButtonDesign } = await import('/js/button-design.js');
    initButtonDesign();
    const { createUnifiedLibraryUi } = await import('/js/unified-library-ui.js');
    const source = { provider: 'pdf', documentId: 'appearance-fixture', pageNumber: 1, rect: [0, 0, 1, 1] };
    const question = {
      id: 'appearance-question', kind: 'crop', cropType: 'question', title: '그림 선택 확인', sourceId: 'fixture', provenance: source,
      variants: { full: { source }, figures: [
        { id: 'diagram-1', source: { ...source, rect: [.15, .22, .7, .3] } },
        { id: 'diagram-2', source: { ...source, rect: [.2, .65, .6, .15] } },
      ] },
    };
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="30" y="90" font-size="26">4. Library figure selection</text><g fill="none" stroke="black" stroke-width="4"><path d="M110 240h380v110H110zM210 240v110m180-110v110"/><circle cx="300" cy="295" r="35"/><path d="M130 570h340m-340 45h340"/></g><text x="30" y="450" font-size="26">The diagram must stay visible.</text></svg>';
    const provider = { revision: 'figure-appearance', getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }), getExamCatalog: () => [{exam:"imyong",code:"t_physics",label:"물리",years:new Set([2002,2018,2026])}],
      facetCounts: () => ({years:{2002:1,2018:2,2026:3}}),
      search: () => [question,{...question,id:'second-question'},{...question,id:'no-diagram',variants:{full:{source},figures:[]}}], listPdfFiles: () => [], materialize: async (result,opts) => {
      const [x,y,w,h]=result.provenance.rect;
      const part=(opts?.preview || opts?.thumbnail) && w<1 ? svg.replace('width="600" height="800"',`width="${1200*w}" height="${1600*h}" viewBox="${600*x} ${800*y} ${600*w} ${800*h}"`) : svg;
      return {dataUrl:'data:image/svg+xml,'+encodeURIComponent(part),provenance:result.provenance};
    } };
    window.appearanceFixture = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
    await window.appearanceFixture.open();
  });
  const ui = page.locator('.unified-library-overlay').last();
  await ui.locator('[data-result-id="appearance-question"]').click();
  const choices = ui.locator('.unilib-figure-choice');
  await choices.first().waitFor();
  await page.mouse.move(5, 5);
  const observe = () => choices.evaluateAll(els => els.map(el => {
    const style = getComputedStyle(el), canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
    ctx.fillStyle = style.backgroundColor; ctx.fillRect(0, 0, 1, 1);
    return { selected: el.getAttribute('aria-pressed'), background: style.backgroundColor, alpha: ctx.getImageData(0, 0, 1, 1).data[3], border: style.borderTopColor, radius: style.borderRadius };
  }));
  const actual = await observe();
  await page.screenshot({ path: path.join(evidence, 'library-figure-overlay.png') });
  await page.locator('#effect-css').evaluate(el => { el.sheet.disabled = true; });
  const original = await observe();
  fs.writeFileSync(path.join(evidence, 'figure-appearance-receipt.json'), JSON.stringify({ engine: engine.name(), actual, original, errors, providerCalls: 0, realLibraryUi: true }, null, 2));
  assert.deepEqual(actual, original, 'Core-button effects must not repaint library figure selection controls');
  assert.ok(actual.every(x => x.alpha <= 62), JSON.stringify(actual));
  await ui.locator('[data-representation="image"]').click();
  const toggle = ui.locator('[data-representation="image"]');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  const card = '[data-result-id="appearance-question"] .unilib-thumb img';
  await page.waitForFunction(selector=>document.querySelector(selector)?.naturalWidth===840,card);
  assert.equal(await ui.locator('[data-result-id="no-diagram"]').count(),0);
  const colors = await toggle.evaluate(el => {
    const style = getComputedStyle(el);
    return [style.backgroundColor,style.color];
  });
  assert.deepEqual(colors,['rgba(255, 255, 255, 0.16)','rgb(255, 255, 255)']);
  const crops=ui.locator('canvas[data-figure-thumb]');
  assert.equal(await ui.locator('[data-unilib-image-only], .unilib-header [data-representation="image"]').count(), 0);
  assert.equal(await ui.locator('.unilib-preview-zoom [data-representation="image"]').count(), 1);
  assert.equal(await crops.count(), 0);
  await ui.locator('[data-figure-picker]').selectOption('figure:1');
  assert.equal(await ui.locator('[data-figure-picker]').inputValue(), 'figure:1');
  await page.waitForFunction(selector=>document.querySelector(selector)?.naturalWidth===720,card);
  assert.equal(await crops.count(), 0);
  await ui.locator('[data-result-id="second-question"]').click();
  assert.equal(await ui.locator('[data-representation="image"]').getAttribute('aria-pressed'),'true');
  await ui.locator('[data-representation="image"]').click();
  assert.equal(await crops.count(),0);
  await ui.locator('[data-result-id="no-diagram"]').waitFor();
  await page.waitForFunction(selector=>document.querySelector(selector)?.naturalWidth===600,card);
  await ui.locator('[data-unilib-cond-toggle]').click();
  await ui.locator('.unilib-year-hist i').first().waitFor();
  assert.equal(await ui.locator('.unilib-year-hist i').count(),3);
  assert.equal(await ui.locator('select[data-cond-year]').count(),0);
  const start = ui.locator('input[type="range"][data-cond-year=start]');
  await start.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelector('[data-cond-year-label]')?.textContent==='2018 – 2026');
  await ui.locator('[data-unilib-cond-toggle]').click();
  await ui.locator('[data-unilib-grid-density]').selectOption('2');
  for (const width of [1050, 1512]) {
    await page.setViewportSize({width, height: 982});
    await ui.locator('.unilib-header .unilib-preview-heading').waitFor();
    const [header, heading, search, density, preview] = await Promise.all(
      ['.unilib-header','.unilib-preview-heading','.unilib-search','[data-unilib-grid-density]','.unilib-preview']
        .map(selector => ui.locator(selector).boundingBox()));
    assert.ok(Math.abs(header.y - heading.y) < 2);
    assert.ok(search.x + search.width < density.x);
    assert.ok(density.x + density.width <= heading.x);
    assert.ok(Math.abs(heading.x - preview.x) < 2);
    assert.equal(search.height, density.height);
  }
  assert.deepEqual(errors, []);
});
