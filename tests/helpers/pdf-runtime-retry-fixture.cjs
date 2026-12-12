const { openLibrary } = require('./workspace-shortcuts.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { chromium, webkit } = require('playwright');
const { setLibraryQuery } = require('./library-query.cjs');

const hash = value => createHash('sha256').update(value).digest('hex');
const json = value => JSON.stringify(value);

// Original, deterministic PDF geometry/text; no textbook or external material.
function pdfBytes() {
  const content = '0 0 0 RG 3 w 40 40 220 320 re S\nBT /F1 22 Tf 60 300 Td (1. MODULE RETRY) Tj ET\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
  ];
  let pdf = '%PDF-1.4\n'; const offsets = [0];
  objects.forEach((body, i) => { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

function fixturePack() {
  const relative = '기출문제/물리1/p1_2025_11.pdf', id = 'module-retry-pdf';
  const source = { documentId: id, pageNumber: 1, rect: [.1, .1, .8, .8], fullPageFallback: false };
  const document = { schemaVersion: 'pdf-library-v1', id, title: 'p1_2025_11.pdf',
    source: { kind: 'pack', locator: `5e.shared.drive/${relative}`, displayName: 'p1_2025_11.pdf' },
    pageCount: 1, status: 'indexed', pages: [] };
  const metadata = { documentCode: 'p1_2025_11', academicYear: 2025, administration: '11', subject: 'p1' };
  const catalog = { schemaVersion: 'pdf-library-v1', documentMetadata: {}, documents: [document] };
  const search = { schemaVersion: 'pdf-search-index-v1', entries: [{ documentId: id, pageNumber: 1,
    itemId: 'q1', itemNumber: 1, text: 'MODULE RETRY', normalized: 'module retry', metadata, source }] };
  const pack = { schemaVersion: 1, id: '5e.shared.drive', version: 'test-module-retry', title: '5E 공유 자료',
    kind: 'exam', subjects: ['phy1'], academicYears: [2025], documentCount: 1, pageCount: 1,
    paths: { catalog: 'catalog.json', searchIndex: 'search-index.json', documents: [relative] } };
  const pdf = pdfBytes();
  const checksums = { algorithm: 'sha256', pack: hash(json(pack)), files: {
    'catalog.json': hash(json(catalog)), 'search-index.json': hash(json(search)), [relative]: hash(pdf),
  } };
  return { pack, checksums, catalog, search, pdf };
}

async function runPdfRuntimeRetryCases({ origin, evidence, sourceRoot = path.resolve(__dirname, '../..') }) {
  fs.mkdirSync(evidence, { recursive: true });
  const results = [], fixture = fixturePack();
  // A publication can preserve a stable root while replacing only preview.
  // Read the runtime we actually serve, rather than the test checkout's one.
  const root = path.resolve(sourceRoot);
  const loader = fs.readFileSync(path.join(root,'js/pdf-library/runtime-loader.js'),'utf8');
  const defaults = [...loader.matchAll(/moduleUrl\s*=\s*new URL\("([^"\n]+)", import\.meta\.url\)/g)];
  assert.equal(defaults.length,1,'the served PDF loader has one explicit default module URL');
  const expectedModule = new URL(defaults[0][1],new URL('js/pdf-library/runtime-loader.js',origin));
  for (const [name, engine] of Object.entries({ chromium, webkit })) {
    const browser = await engine.launch({ headless: true });
    try {
      for (const scenario of ['normal', 'automatic-retry', 'manual-retry']) {
        const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
        const page = await context.newPage();
        const errors = [], moduleRequests = []; let offline = scenario === 'manual-retry';
        await context.addInitScript(() => {
          // Stable tutorial settings currently use previewStorage too. Seed
          // both namespaces before startup so a delayed welcome cannot block
          // this experienced-user PDF workflow.
          for (const prefix of ['', '5e.preview:']) {
            localStorage.setItem(`${prefix}5e.tutorial.bannerSeen`, 'true');
          }
        });
        page.on('pageerror', error => errors.push(error.message));
        await context.route('**/assets/pdf-library/catalog-bootstrap.json', route => route.fulfill({ status: 404, body: 'force verified remote fixture' }));
        await context.route('https://5e-exam-pdf.5e-desktop.workers.dev/v1/**', route => route.abort()); /* 11-05: 빠른 주소(static-mirror)는 막아 가짜 게이트웨이로 넘어가게 */ await context.route('https://5e-google-drive-gateway.5e-desktop.workers.dev/**', route => {
          const url = decodeURIComponent(new URL(route.request().url()).pathname);
          const body = url.endsWith('/pack.json') ? json(fixture.pack)
            : url.endsWith('/checksums.json') ? json(fixture.checksums)
            : url.endsWith('/catalog.json') ? json(fixture.catalog)
            : url.endsWith('/search-index.json') ? json(fixture.search)
            : fixture.pdf;
          return route.fulfill({ contentType: url.endsWith('.pdf') ? 'application/pdf' : 'application/json', body });
        });
        await context.route('**/js/pdf-library/pdf-runtime.js?*', route => {
          moduleRequests.push(route.request().url());
          return offline || (scenario === 'automatic-retry' && moduleRequests.length === 1)
            ? route.abort('failed') : route.continue();
        });
        try {
          await page.goto(`${origin}?mode=pro&mobile=0`, { waitUntil: 'load' });
          await page.locator('#canvas').waitFor({ state: 'visible' });
          await openLibrary(page);
          const ui = page.locator('.unified-library-overlay').last();
          await page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
          await ui.locator('[data-unilib-type="question"]').click();
          // 11-15: 라이브러리에 학평이 들어와 맨 앞 결과가 학평 문항(가짜 자료 밖)이 되었다 — 가짜 평가원 문항을 찾아 고른다.
          await setLibraryQuery(ui, 'module retry');
          await ui.locator('[data-result-kind="crop"][data-result-id*="5e.shared.drive"]').first().click();
          const stage = ui.locator('[data-unilib-stage]');
          if (scenario === 'manual-retry') {
            const retry = stage.getByRole('button', { name: '다시 시도', exact: true });
            await retry.waitFor({ state: 'visible' });
            const before = moduleRequests.length;
            assert.ok(before >= 2, 'automatic retry was attempted before reporting failure');
            await page.screenshot({ path: path.join(evidence, `${name}-retry-visible.png`) });
            offline = false;
            await retry.click();
            await stage.locator('.unilib-preview-image img:not(.br-final)').waitFor();
            assert.ok(moduleRequests.length > before, 'manual retry actually fetches a fresh module');
          }
          const preview = stage.locator('.unilib-preview-image img:not(.br-final)');
          await preview.waitFor();
          await preview.evaluate(img => img.decode());
          assert.ok(await preview.evaluate(img => img.naturalWidth > 100));
          assert.equal(new Set(moduleRequests).size, moduleRequests.length, 'no failed module URL is reused');
          assert.equal(moduleRequests[0],expectedModule.href,'first request uses the actual served PDF loader default, independent of state module version');
          if (scenario === 'normal') assert.equal(moduleRequests.length, 1);
          if (scenario === 'automatic-retry') assert.equal(moduleRequests.length, 2);

          await ui.locator('[data-unilib-adjust]').click();
          const image = ui.locator('[data-unilib-crop-image]');
          await image.waitFor(); await image.evaluate(img => img.decode());
          // Poll synchronously: an async predicate can be mistaken for a truthy Promise.
          await page.waitForFunction(() => {
            const img = document.querySelector('[data-unilib-crop-image]');
            const quality = document.querySelector('[data-unilib-crop-quality]');
            return img?.naturalWidth >= 600 && quality?.hidden;
          });
          const originalWidth = await image.evaluate(img => img.naturalWidth);
          // Draw a new selection and copy it once from the region bar, as a pointer user does.
          const canvasBounds = await ui.locator('[data-unilib-crop-canvas]').boundingBox();
          const stageBounds = await ui.locator('[data-unilib-crop-stage]').boundingBox();
          assert.ok(canvasBounds && stageBounds, 'original PDF crop surface is visible');
          const left = Math.max(canvasBounds.x, stageBounds.x);
          const top = Math.max(canvasBounds.y, stageBounds.y);
          const width = Math.min(canvasBounds.x + canvasBounds.width, stageBounds.x + stageBounds.width) - left;
          const height = Math.min(canvasBounds.y + canvasBounds.height, stageBounds.y + stageBounds.height) - top;
          assert.ok(width > 80 && height > 80, 'original PDF has a usable crop area');
          await page.mouse.move(left + width * .2, top + height * .2);
          await page.mouse.down();
          await page.mouse.move(left + width * .6, top + height * .6, { steps: 6 });
          await page.mouse.up();
          // 12-01 시안 23: 「모음」이 없어졌다 — 영역 아래 막대의 「복사」로 그 영역 하나를 원본 PDF에서 떠 5E 클립보드에 넣는다.
          await ui.locator('[data-unilib-crop] .crop-region.has-region .crop-region-bar:not([hidden]) [data-crop-action="copy"]').click();
          await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
      // 12-02 ⑤: 맥 클립보드 쓰기가 막힌 검사 브라우저에서는 「5E 클립보드에는 넣었습니다」
      await ui.locator('[data-unilib-status]').evaluate(el => new Promise(done => { const ok = () => /클립보드에(는)? 넣었습니다/.test(el.textContent); if (ok()) return done(); const o = new MutationObserver(() => { if (ok()) { o.disconnect(); done(); } }); o.observe(el, { childList: true, characterData: true, subtree: true }); }));
          assert.deepEqual(errors, []);
          await page.screenshot({ path: path.join(evidence, `${name}-${scenario}-original-crop.png`) });
          results.push({ engine: name, scenario, originalWidth, moduleRequests, realPdfJsRender: true, crop: true, errors, passed: true });
        } catch (error) {
          await page.screenshot({ path: path.join(evidence, `${name}-${scenario}-failure.png`) }).catch(() => {});
          results.push({ engine: name, scenario, moduleRequests, passed: false, error: error.stack });
          throw error;
        } finally {
          await context.close();
          fs.writeFileSync(path.join(evidence, 'results.json'), json(results));
        }
      }
    } finally { await browser.close(); }
  }
  return results;
}

module.exports = { runPdfRuntimeRetryCases, fixturePack };
