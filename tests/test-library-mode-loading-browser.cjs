const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const { startServer, stopServer } = require('./run-browser-tests.cjs');

for (const engine of [chromium,webkit].filter(e=>!process.env.BROWSER_ENGINE||e.name()===process.env.BROWSER_ENGINE)) test(`library mode, loading and equal actions in ${engine.name()}`, { timeout: 45000 }, async t => {
  const evidence = path.join(process.env.EVIDENCE_DIR || require('node:os').tmpdir(), engine.name());
  fs.mkdirSync(evidence, { recursive: true });
  let server, origin = process.env.RELEASE_URL;
  if (!origin) { server = startServer(); origin = await server.ready; }
  const browser = await engine.launch({ headless: true });
  t.after(async () => { await browser.close(); if (server) await stopServer(server.child); });
  const page = await browser.newPage({ viewport: { width: 1512, height: 982 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/figure-appearance-fixture', route => route.fulfill({ contentType: 'text/html', body: '<html data-theme="dark"><head><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/unified-library.css"><link id="effect-css" rel="stylesheet" href="/css/button-design.css"></head><body></body></html>' }));
  if (process.env.LIBRARY_BASELINE_JS) await page.route('**/js/unified-library-ui.js*', route => route.fulfill({path:process.env.LIBRARY_BASELINE_JS,contentType:'text/javascript'}));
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
    window.searchCalls = 0; window.materializeCalls = 0; window.activeMaterializations = 0;
    const provider = { revision: 'figure-appearance', getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }), search: () => { window.searchCalls++; return [question, ...Array.from({length:70},(_,i)=>({...question,id:i===0?'second-question':`question-${i}`, ...(i===0?{variants:{full:{source},figures:[]}}:{})}))]; }, searchAsync: async function(options) { await new Promise(resolve=>setTimeout(resolve,500)); return this.search(options); }, listPdfFiles: () => [], materialize: async (result,opts) => {
      window.materializeCalls++; window.activeMaterializations++;
      await new Promise(resolve=>setTimeout(resolve,80));
      const [x,y,w,h]=result.provenance.rect;
      const part=opts?.preview && w<1 ? svg.replace('width="600" height="800"',`width="${1200*w}" height="${1600*h}" viewBox="${600*x} ${800*y} ${600*w} ${800*h}"`) : svg;
      window.activeMaterializations--;
      return {dataUrl:'data:image/svg+xml,'+encodeURIComponent(part),provenance:result.provenance};
    } };
    window.appearanceFixture = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
    await window.appearanceFixture.open();
  });
  const ui = page.locator('.unified-library-overlay').last();
  assert.ok(await ui.locator('.unilib-thumb[aria-busy="true"] .unilib-thumbnail-status').count()>0);
  await page.screenshot({path:path.join(evidence,'library-thumbnail-loading.png')});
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
  const callsBefore = await page.evaluate(()=>window.searchCalls);
  const buttons = ui.locator('.unilib-actions > button').filter({visible:true});
  const boxes = await buttons.evaluateAll(els=>els.filter(e=>!e.hidden).map(e=>{const r=e.getBoundingClientRect();return {label:e.textContent,x:r.x,y:r.y,w:r.width,h:r.height};}));
  assert.equal(boxes.length,4, JSON.stringify(boxes));
  assert.equal(boxes[0].y,boxes[1].y);
  assert.equal(boxes[2].y,boxes[3].y);
  assert.equal(boxes[0].x,boxes[2].x);
  assert.ok(boxes.every(b=>Math.abs(b.w-boxes[0].w)<1&&b.h===boxes[0].h));
  await ui.locator('[data-representation="image"]').click();
  assert.equal(await ui.locator('.unilib-stage > .unilib-preview-image').count(),0, 'old representation is cleared immediately');
  const crops=ui.locator('canvas[data-figure-thumb]');
  await page.waitForFunction(()=>document.querySelectorAll('canvas[data-quality=preview]').length>=2,null,{timeout:4000});
  assert.deepEqual(await crops.evaluateAll(nodes=>nodes.slice(0,2).map(n=>[n.width,n.height])),[[840,480],[840,480]]);
  await ui.locator('[data-figure-picker]').selectOption('figure:1');
  await page.waitForFunction(()=>document.querySelector('canvas[data-figure-thumb]')?.height===240,null,{timeout:4000});
  assert.equal(await crops.first().evaluate(n=>n.height),240);
  await ui.locator('[data-result-id="second-question"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-representation="full"]')?.getAttribute('aria-pressed')==='true');
  assert.equal(await ui.locator('[data-representation="full"]').getAttribute('aria-pressed'),'true', 'figureless question uses full preview without resetting list preference');
  await ui.locator('.unilib-result-scroll').evaluate(el=>{el.scrollTop=el.scrollHeight;el.dispatchEvent(new Event('scroll'));});
  await page.waitForFunction(()=>document.querySelector('[data-result-id="question-69"]'));
  await ui.locator('[data-result-id="question-69"]').scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>{ const scroller=document.querySelector('.unilib-result-scroll'); scroller.scrollTop=scroller.scrollHeight; return document.querySelector('[data-result-id="question-69"] canvas[data-figure-thumb]'); }).catch(async error=>{
    fs.writeFileSync(path.join(evidence,'late-debug.json'),JSON.stringify(await page.evaluate(()=>({card:document.querySelector('[data-result-id="question-69"]').outerHTML, calls:window.materializeCalls,rect:document.querySelector('[data-result-id="question-69"]').getBoundingClientRect().toJSON(),scroll:document.querySelector('.unilib-result-scroll').getBoundingClientRect().toJSON()})),null,2)); throw error;
  });
  await ui.locator('[data-result-id="question-69"]').click();
  await page.waitForFunction(()=>document.querySelector('[data-representation="image"]')?.getAttribute('aria-pressed')==='true');
  await page.screenshot({path:path.join(evidence,'image-mode-after-figureless-question.png')});
  await page.waitForFunction(()=>window.activeMaterializations===0);
  await page.evaluate(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
  await ui.locator('.unilib-result-scroll').evaluate(el=>{el.scrollTop=500;});
  const beforeToggle = await ui.locator('.unilib-result-scroll').evaluate(el=>el.scrollTop);
  await ui.locator('[data-representation="full"]').click();
  assert.equal(await ui.locator('.unilib-result-scroll').evaluate(el=>el.scrollTop),beforeToggle);
  assert.equal(await page.evaluate(()=>window.searchCalls),callsBefore);
  await page.screenshot({path:path.join(evidence,'library-mode-scroll.png')});
  fs.writeFileSync(path.join(evidence,'mode-loading-receipt.json'),JSON.stringify({boxes,searchCalls:callsBefore,lateCard:'question-69',scrollPreserved:true,oldPreviewCleared:true},null,2));
  assert.equal(await crops.count(),0);
  await ui.locator('[data-unilib-query-draft]').fill('loading-check');
  await ui.locator('[data-unilib-query-draft]').press('Enter');
  await page.waitForFunction(()=>document.querySelector('.unilib-result-list')?.getAttribute('aria-busy')==='true');
  assert.equal(await ui.locator('[data-unilib-result-state]').isVisible(),true,'search loading remains visible while old cards are hidden');
  assert.equal(await ui.locator('.unilib-result-row').first().evaluate(el=>getComputedStyle(el).visibility),'hidden');
  assert.equal(await ui.locator('.unilib-stage > .unilib-preview-image').count(),0);
  await page.screenshot({path:path.join(evidence,'library-search-loading.png')});
  await page.waitForFunction(()=>document.querySelector('.unilib-result-list')?.getAttribute('aria-busy')==='false');
  assert.deepEqual(errors, []);
});
