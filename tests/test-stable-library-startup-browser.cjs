const { openLibrary } = require('./helpers/workspace-shortcuts.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium, webkit } = require('playwright');
const { setLibraryQuery } = require('./helpers/library-query.cjs');
const origin = process.env.RELEASE_URL || 'http://127.0.0.1:5173/';
const evidence = path.resolve(process.env.EVIDENCE_DIR || '.omo/evidence/library-startup/browser');
const snapshot = JSON.parse(fs.readFileSync('assets/pdf-library/catalog-bootstrap.json'));
const hash = value => crypto.createHash('sha256').update(value).digest('hex');
// 12-07: 교과서 PDF는 기본 제공 자료실에서 빠지므로(b8ef8127, 저작권) 기출문제 중 물리1 기출 PDF로 본다(검사 환경에서는 「물리1」로 찾으면 이 시험지가 맨 앞).
const book = snapshot.payload.catalog.documents.find(d => d.source.displayName === 'p1_2027_11.pdf');
const BOOK_PAGE = book.pageCount;
const titleExam = snapshot.payload.catalog.documents.find(d => d.source.displayName === 'p2_2027_06.pdf');
const titlePageCount = `${titleExam.pageCount}개`;
const encode = value => JSON.stringify(value);
const gate = () => { let release; const promise = new Promise(r => release = r); return { promise, release }; };
async function setup(browser, { changed = false, fallback = false, indexFailure = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage(); const errors = [], requests = [];
  page.on('pageerror', error => errors.push(error.message)); page.on('request', request => requests.push(request.url()));
  const metadata = gate(), indexGate = gate();
  const pack = structuredClone(snapshot.payload.pack), checksums = structuredClone(snapshot.payload.checksums), catalog = structuredClone(snapshot.payload.catalog);
  if (changed) { catalog.documents.find(d => d.id === book.id).title = '갱신된 물리1 기출'; pack.version += '-updated'; }
  if (changed || fallback) checksums.files[pack.paths.catalog] = hash(encode(catalog));
  checksums.pack = hash(encode(pack));
  const search = { schemaVersion: 'pdf-search-index-v1', entries: [{ documentId: book.id, pageNumber: BOOK_PAGE, text: '교과서 힘 운동', normalized: '교과서 힘 운동', documentTitle: book.title, source: { documentId: book.id, pageNumber: BOOK_PAGE, rect: [0,0,1,1], fullPageFallback: true } }] };
  checksums.files[pack.paths.searchIndex] = hash(encode(search));
  const state = { indexFailure, requests, errors, metadata, indexGate };
  if (fallback) await context.route('**/assets/pdf-library/catalog-bootstrap.json', route => route.fulfill({ status: 404, body: 'missing' }));
  await context.route('https://5e-exam-pdf.5e-desktop.workers.dev/v1/**', route => route.abort()); /* 11-05: 빠른 주소(static-mirror)는 막아 가짜 게이트웨이로 넘어가게 */ await context.route('https://5e-google-drive-gateway.5e-desktop.workers.dev/**', async route => {
    const pathname = new URL(route.request().url()).pathname;
    const name = pathname.split('/').at(-1);
    try {
      if (name === 'pack.json' || name === 'checksums.json') {
        await metadata.promise; await route.fulfill({ contentType: 'application/json', body: encode(name === 'pack.json' ? pack : checksums) });
      } else if (name === pack.paths.catalog) await route.fulfill({ contentType: 'application/json', body: encode(catalog) });
      else if (name === pack.paths.searchIndex) {
        await indexGate.promise; await route.fulfill(state.indexFailure ? { status: 503, body: 'offline' } : { contentType: 'application/json', body: encode(search) });
      } else await route.fulfill({ status: 503, body: 'original offline' });
    } catch (error) { if (!page.isClosed()) throw error; }
  });
  await page.goto(`${origin}?mode=pro&mobile=0`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const skip = page.getByRole('button', { name: '건너뛰기', exact: true }); if (await skip.isVisible()) await skip.click();
  const ui = page.locator('.unified-library-overlay').last();
  const open = async () => { await openLibrary(page); await ui.locator('[data-result-id]').first().waitFor(); };
  return { context, page, ui, open, state };
}
async function cropBook(f) {
  const { page, ui } = f;
  await ui.locator('[data-unilib-type="pdf"]').click();
  await setLibraryQuery(ui, '물리1');
  const card = ui.locator(`[data-result-id$="${book.source.displayName}:page:1"]`);
  await card.waitFor(); await card.scrollIntoViewIfNeeded(); await card.click();
  await page.waitForFunction(() => [...document.querySelectorAll('[data-unilib-stage] img')].some(img => img.complete && img.naturalWidth));
  await ui.locator('[data-unilib-adjust]').click(); await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
  await ui.locator('[data-unilib-crop-zoom-in]').click();
  const image = await ui.locator('[data-unilib-crop-image]').boundingBox();
  const stage = await ui.locator('[data-unilib-crop-stage]').boundingBox();
  const left = Math.max(image.x, stage.x) + 80, top = Math.max(image.y, stage.y) + 80;
  await page.mouse.move(left, top); await page.mouse.down(); await page.mouse.move(left + 120, top + 140, { steps: 6 }); await page.mouse.up();
  // 12-01 시안 23: 「추가」 단추가 없어졌다 — 끌어 놓은 영역(공통 자르기 영역 부품)이 생겼는지 본다.
  await page.waitForFunction(() => document.querySelector('[data-unilib-crop] .crop-region')?.classList.contains('has-region'));
}
const stateOfCrop = ui => ui.evaluate(el => ({ page: el.querySelector('[data-unilib-crop-page]').textContent, zoom: el.querySelector('[data-unilib-crop-zoom]').textContent, rect: el.querySelector('[data-unilib-crop] .crop-region-outline').getAttribute('d'), scroll: [el.querySelector('[data-unilib-crop-stage]').scrollLeft, el.querySelector('[data-unilib-crop-stage]').scrollTop], query: el.querySelector('[data-unilib-query]').value }));
(async () => {
  fs.mkdirSync(evidence, { recursive: true }); const results = [];
  for (const [name, engine] of Object.entries({chromium,webkit}).filter(([k])=>!process.env.BROWSER_ENGINE||k===process.env.BROWSER_ENGINE)) {
    const browser = await engine.launch({ headless: true }); const contexts = [];
    try {
      let f = await setup(browser); contexts.push(f.context);
      const started = performance.now(); await f.open();
      const listMs = Math.round(performance.now() - started);
      assert.equal(await f.ui.getAttribute('data-search-readiness'), 'loading');
      assert.equal(f.state.requests.filter(url => /search-index\.json|catalog\.json/.test(url)).length, 0, 'no remote catalog/index blocks first list');
      // 1.7.1: 첫 목록에서 자동으로 고른 문항 미리보기가 pdf-runtime을 뒤에서 불러오는 것은 허용(목록은 기다리지 않음 — 위 readiness 'loading' 상태로 이미 확인). 부품 manifest는 여전히 불러오지 않아야 한다.
      assert.equal(f.state.requests.filter(url => /parts-library\/manifest/.test(url)).length, 0, 'web listing has no parts gate: ' + JSON.stringify(f.state.requests.filter(url => /parts-library\/manifest/.test(url))));
      await f.ui.locator('[data-unilib-type="pdf"]').click();
      await setLibraryQuery(f.ui, '물리2 27년 6평');
      await f.page.waitForFunction(count => document.querySelector('[data-unilib-count]')?.textContent === count, titlePageCount);
      await f.ui.locator('[data-result-id]').filter({ hasText: '물리2 27년 6평' }).first().waitFor();
      assert.equal(await f.ui.locator('[data-unilib-count]').textContent(), titlePageCount, 'visible title is searchable before the body index arrives');
      await cropBook(f); const before = await stateOfCrop(f.ui);
      f.state.metadata.release(); f.state.indexGate.release();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
      await f.page.waitForTimeout(200); assert.deepEqual(await stateOfCrop(f.ui), before, 'index arrival preserves page, zoom, scroll, draft and query');
      await f.page.screenshot({ path: path.join(evidence, `${name}-crop-index-ready.png`) });
      await f.ui.locator('[data-unilib-crop-cancel]').click();
      await setLibraryQuery(f.ui, '물리2 27년 6평');
      await f.page.waitForFunction(count => document.querySelector('[data-unilib-count]')?.textContent === count, titlePageCount);
      await f.ui.locator('[data-result-id]').filter({ hasText: '물리2 27년 6평' }).first().waitFor();
      assert.equal(await f.ui.locator('[data-unilib-count]').textContent(), titlePageCount, 'visible title survives body-worker readiness');
      await setLibraryQuery(f.ui, '힘 운동');
      await f.ui.locator(`[data-result-id$="${book.source.displayName}:page:${BOOK_PAGE}"]`).waitFor();
      assert.equal(await f.ui.locator('[data-unilib-query]').inputValue(), '힘 운동');
      await setLibraryQuery(f.ui, '물리1');
      await f.ui.locator(`[data-result-id$="${book.source.displayName}:page:1"]`).waitFor();
      results.push({ engine: name, case: 'catalog-before-index-and-crop-preservation', listMs, before, errors: f.state.errors });
      assert.deepEqual(f.state.errors, []); await f.context.close();

      f = await setup(browser, { changed: true }); contexts.push(f.context); await f.open(); await cropBook(f);
      const oldCrop = await stateOfCrop(f.ui); f.state.metadata.release();
      await f.page.waitForTimeout(250); assert.deepEqual(await stateOfCrop(f.ui), oldCrop);
      assert.equal(f.state.requests.some(url => url.endsWith('search-index.json')), false, 'catalog replacement waits until crop closes');
      f.state.indexGate.release(); await f.ui.locator('[data-unilib-crop-cancel]').click();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
      await setLibraryQuery(f.ui, '힘 운동');
      await f.ui.locator(`[data-result-id$="${book.source.displayName}:page:${BOOK_PAGE}"]`).waitFor();
      assert.ok((await f.ui.locator(`[data-result-id$="${book.source.displayName}:page:${BOOK_PAGE}"]`).textContent()).length > 0);
      // 12-07: 기출 PDF 카드 제목은 파일 이름에서 만들어(「물리1 27년 수능」) 목록 제목 바꾼 것이 카드에 보이지 않는다(옛 교과서 카드는 보였음) → 자르기 창을 닫은 뒤에야 새 본문 색인을 받았는지로 본다.
      assert.equal(f.state.requests.some(url => url.endsWith('search-index.json')), true, 'updated catalog applies after crop closes');
      assert.deepEqual(f.state.errors, []); results.push({ engine: name, case: 'updated-catalog-deferred-during-crop', errors: f.state.errors }); await f.context.close();

      f = await setup(browser, { indexFailure: true }); contexts.push(f.context); await f.open();
      await f.ui.locator('[data-unilib-type="pdf"]').click();
      await setLibraryQuery(f.ui, '힘 운동'); await f.page.waitForTimeout(200);
      assert.ok((await f.ui.textContent()).includes('본문 검색 준비 중'));
      assert.equal(await f.ui.locator('[data-unilib-query]').inputValue(), '힘 운동');
      f.state.metadata.release(); f.state.indexGate.release();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'error');
      f.state.indexFailure = false; await f.ui.locator('[data-unilib-provided-retry]').click();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
      assert.equal(await f.ui.locator('[data-unilib-query]').inputValue(), '힘 운동');
      // PDF 탭에는 연 뒤 한가할 때 학평 PDF(약 140개, js/exam-library.js openLibrary preload 11-08)가 붙어 「힘 운동」 앞자리를 채운다
      // (11-17 확인: 결과 66개 중 앞 12개 모두 학평) — 재시도로 교과서 본문 색인이 살아났는지는 교과서 낱말을 더해 본다.
      await setLibraryQuery(f.ui, '교과서 힘 운동');
      await f.ui.locator(`[data-result-id$="${book.source.displayName}:page:${BOOK_PAGE}"]`).waitFor().catch(async error => {
        const seen = await f.ui.evaluate(ui => ({ ids: [...ui.querySelectorAll('[data-result-id]')].map(n => n.dataset.resultId).slice(0, 12), count: ui.querySelector('[data-unilib-count]')?.textContent }));
        throw new Error(`retry did not show page ${BOOK_PAGE}: ${JSON.stringify(seen)}\n${error.message}`);
      });
      assert.deepEqual(f.state.errors, []); results.push({ engine: name, case: 'search-failure-retry-retains-query', errors: f.state.errors }); await f.context.close();

      f = await setup(browser, { fallback: true }); contexts.push(f.context);
      await f.page.evaluate(async base => { const cache = await caches.open('5e-library-catalog-v1'); await cache.put(new URL('__5e_catalog_snapshot__', base).href, new Response('{"payload":"corrupt"}')); }, snapshot.payload.baseUrl);
      f.state.metadata.release(); f.state.indexGate.release(); await f.open();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
      assert.ok(f.state.requests.some(url => url.endsWith('/catalog.json')));
      assert.deepEqual(f.state.errors, []); results.push({ engine: name, case: 'corrupt-cache-missing-bootstrap-remote-fallback', errors: f.state.errors }); await f.context.close();

      f = await setup(browser); contexts.push(f.context); await f.open();
      await f.ui.locator('[data-unilib-close]').click(); await f.ui.waitFor({ state: 'hidden' });
      f.state.metadata.release(); f.state.indexGate.release();
      await f.page.waitForFunction(() => document.querySelector('.unified-library-overlay')?.dataset.searchReadiness === 'ready');
      assert.equal(await f.ui.isVisible(), false); await f.open();
      assert.equal(await f.ui.getAttribute('data-search-readiness'), 'ready');
      assert.equal(f.state.requests.filter(url => url.endsWith('google-drive.json')).length, 1, 'mount/config deduplicated across reopen');
      assert.deepEqual(f.state.errors, []); results.push({ engine: name, case: 'closed-view-not-reopened-late-and-reopen-deduplicated', errors: f.state.errors });

      // OmO 작성 · 학평은 첫 열기에 받지 않고, 고른 과목만 자동으로 연결한다.
      f = await setup(browser); contexts.push(f.context);
      // 770718f8(11-09 「처음 로딩에서 미리 다 불러 두고」): 시작 화면에서 기본 범위(물리Ⅰ·Ⅱ) 학평만 미리 읽는다 — 다른 과목은 고를 때만.
      const hakShards = () => f.state.requests.filter(url => /\/data\/hakpyeong\/.*\.json\.gz/.test(url));
      assert.ok(hakShards().every(url => /\/(p1|p2)\.json\.gz$/.test(url)), `only the default subjects are preloaded: ${JSON.stringify(hakShards())}`);
      // 1.8.0에서 라이브러리를 직접 열면 기본 검색 범위는 전체 과목이다.
      await f.open();
      await f.ui.locator('[data-unilib-type="question"]').click();
      // 시험은 문항 검색 조건에서도 고를 수 있고 폴더의 기본 범위와 동기화된다.
      await f.ui.locator('[data-unilib-cond-toggle]').click();
      await f.ui.locator('[data-exam-picker]').click();
      await f.ui.locator('.unilib-exam-picker [data-reset]').click();
      await f.ui.locator('[data-cond-exam="hak"]').check();
      await f.ui.locator('.unilib-exam-picker [data-apply]').click();
      await f.ui.locator('[data-find-folders]').click();
      const folders = f.ui.locator('[data-exam-folders]');
      assert.equal(await folders.getByRole('checkbox',{name:'전국연합학력평가 검색 포함'}).isChecked(),true);
      assert.equal(await folders.locator('input:checked').count(),1);
      await f.ui.locator('[data-unilib-cond-toggle]').click();
      await f.ui.locator('[data-section-name="과학"]').click();
      const beforePhysics = hakShards().length;
      await f.ui.locator('[data-unit-subject="물리학"]').click();
      await setLibraryQuery(f.ui, '물리1 27년 3월 학평');
      await f.ui.getByText('물리1 27년 3월 학평 1번', { exact: true }).first().waitFor({ timeout: 60000 });
      await f.ui.locator('[data-unilib-count]').filter({ hasText: /^20개$/ }).waitFor({ state: 'attached' }); // 11-05 시안 v8: 개수 글은 숨기고 종류 칸 숫자로 보인다
      assert.equal(await f.ui.locator('[data-result-kind="crop"]').count(), 20);
      const shards = hakShards();
      assert.ok(shards.some(url => url.endsWith('/p1.json.gz')), 'the chosen subject is read');
      assert.ok(shards.slice(beforePhysics).every(url => /\/(p1|p2)\.json\.gz$/.test(url)), `no other subject is read: ${JSON.stringify(shards)}`);
      // 기존 색인이 늦게 도착해도 방금 찾은 학평 문항을 덮어쓰지 않는다.
      f.state.metadata.release(); f.state.indexGate.release();
      await f.page.locator('.unified-library-overlay[data-search-readiness="ready"]').waitFor();
      await f.ui.getByText('물리1 27년 3월 학평 1번', { exact: true }).first().waitFor();
      await f.ui.locator('[data-unilib-count]').filter({ hasText: /^20개$/ }).waitFor({ state: 'attached' }); // 11-05 시안 v8: 개수 글은 숨기고 종류 칸 숫자로 보인다
      assert.equal(await f.ui.locator('[data-result-kind="crop"]').count(), 20);
      assert.deepEqual(f.state.errors, []);
      results.push({ engine: name, case: 'hakpyeong-lazy-subject-and-late-primary-index', errors: f.state.errors });
    } finally { for (const context of contexts) await context.close().catch(() => {}); await browser.close(); }
  }
  fs.writeFileSync(path.join(evidence, 'results.json'), JSON.stringify({ results, passed: results.length }, null, 2));
  console.log(`Stable library startup: ${results.length} Chromium/WebKit cases passed`);
})().catch(error => { console.error(error); process.exitCode = 1; });
