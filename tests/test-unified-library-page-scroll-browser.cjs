const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, webkit } = require("playwright");

(async () => {
  const engine = process.env.LIBRARY_TEST_ENGINE === "webkit" ? webkit : chromium;
  const browser = await engine.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.route('**/fixture', (route) => route.fulfill({
      contentType: 'text/html',
      body: '<html><head><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/unified-library.css"></head><body></body></html>',
    }));
    await page.goto(new URL('/fixture', process.env.PREVIEW_URL).href);
    await page.evaluate(async () => {
      const { createUnifiedLibraryUi } = await import("/js/unified-library-ui.js");
      const image = (number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="80" y="400" font-size="150">${number}</text></svg>`)}`;
      const file = {
        id: "book", kind: "pdf", title: "Test book", pageCount: 3, sourceId: "source",
        sourceLabel: "Test book", documentId: "book",
        provenance: { provider: "pdf", documentId: "book", pageNumber: 1 },
        loadPreview: async (number, options = {}) => {
          if (options.thumbnail && window.thumbnailDelay?.number === number) await window.thumbnailDelay.promise;
          if (options.continuous && window.failContinuousPage === number) throw new Error('temporary page failure');
          if ((options.original || options.continuous) && window.pageDelay?.number === number) await window.pageDelay.promise;
          return ({
          dataUrl: image(number), provenance: { documentId: "book", pageNumber: number },
          result: { id: `page-${number}`, kind: "page", provenance: { provider: "pdf", documentId: "book", pageNumber: number } },
          });
        },
      };
      window.pageScrollFile = file;
      window.setPageDelay = (number) => {
        let release;
        const promise = new Promise((resolve) => { release = resolve; });
        window.pageDelay = { number, promise, release };
      };
      const question = {
        id: "question-1", kind: "crop", cropType:"question", variants:{ figures:[{source:{pageNumber:1,rect:[.22,.3,.3,.2]}}] }, title: "Test question", sourceId: "source",
        provenance: { provider: "pdf", documentId: "book", pageNumber: 1, rect: [0.1, 0.1, 0.6, 0.6] },
      };
      const provider = {
        revision: "page-scroll-test",
        getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }),
        search: ({ kinds } = {}) => kinds?.includes("crop") ? [question] : [], listPdfFiles: () => [file],
        searchPdfFiles: async () => [{ ...file, firstMatchingPage: 2, matches: [{ pageNumber: 2, source: { documentId: "book", pageNumber: 2 } }] }],
        materialize: async (result) => ({ dataUrl: image(result.provenance.pageNumber), provenance: result.provenance }),
      };
      window.pageScrollFixture = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
      await window.pageScrollFixture.open();
    });
    const ui = page.locator('.unified-library-overlay').last();
    await ui.locator('[data-unilib-type="pdf"]').click();
    await ui.locator('[data-result-id="book:page:1"]').waitFor();
    const find=ui.locator('[data-unilib-folders-open]');
    await find.click();
    assert.equal(await find.getAttribute('aria-expanded'),'false');
    await find.click();
    assert.equal(await find.getAttribute('aria-expanded'),'true');
    const edge=await ui.locator('[data-unilib-find-resize]').boundingBox();
    await page.mouse.move(edge.x+2,edge.y+96);await page.mouse.down();
    await page.mouse.move(edge.x+42,edge.y+96);await page.mouse.up();
    assert.equal((await ui.locator('.unilib-folders').boundingBox()).width,280);
    const stage = ui.locator('[data-unilib-stage]');
    await ui.locator('[data-unilib-stage][data-visible-pdf-page="1"]').waitFor();
    assert.equal(await stage.getAttribute("data-visible-pdf-page"), "1");
    await stage.hover();
    await page.mouse.wheel(0, 760);
    await ui.locator('[data-unilib-stage][data-visible-pdf-page="2"]').waitFor();
    assert.equal(await ui.locator('[data-result-id="book:page:2"]').getAttribute("aria-selected"), "true");
    assert.match(await ui.locator('[data-result-id="book:page:2"]').textContent(), /2쪽/);
    if (process.env.EVIDENCE_DIR) {
      fs.mkdirSync(process.env.EVIDENCE_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, "page-2-selected.png") });
    }
    for (const viewport of [{ width: 1280, height: 720 }, { width: 1600, height: 1000 }]) {
      await page.setViewportSize(viewport);
      await stage.evaluate((el) => {
        const extent = parseFloat(getComputedStyle(el.closest('.unilib')).getPropertyValue('--unilib-pdf-page-extent'));
        // 두 쪽이 한 화면에 들어가도 기준선은 한 쪽 높이의 절반까지만 내려간다.
        el.scrollTop = extent - Math.min(el.clientHeight, extent) / 2 - 20;
      });
      await ui.locator('[data-result-id="book:page:1"][aria-selected="true"]').waitFor();
      await stage.evaluate((el) => { el.scrollTop += 40; });
      await ui.locator('[data-result-id="book:page:2"][aria-selected="true"]').waitFor();
    }
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="2"]').waitFor({ state: "visible" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute("src"), /%3E2%3C/);
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: "hidden" });
    // 12-01 시안 23: 확대경 켜기·끄기는 영역 막대 끝 단추다.
    assert.equal(await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-mag]').count(), 1, 'crop region bar must offer a magnifier toggle');
    const cropBounds = await ui.locator('[data-unilib-crop-canvas]').boundingBox();
    assert.ok(cropBounds && cropBounds.width > 100 && cropBounds.height > 100);
    await page.mouse.move(cropBounds.x + cropBounds.width * 0.2, cropBounds.y + cropBounds.height * 0.2);
    await page.mouse.down();
    await page.mouse.move(cropBounds.x + cropBounds.width * 0.7, cropBounds.y + cropBounds.height * 0.7, { steps: 5 });
    await page.mouse.up();
    // 12-01 시안 23: 「추가」·「N개」 모음이 없어졌다 — 끌면 영역과 막대(「복사」)가 뜨는지까지만 보고 막대 「취소」로 영역을 버린다.
    // (이 검사의 쪽 그림은 %-인코딩 SVG 주소라, 「복사」를 누르면 복사 모션의 atob가 실패해 「넣지 못했습니다」가 뜬다 — 제품 쪽 확인 필요.)
    await ui.locator('[data-unilib-crop] .crop-region.has-region .crop-region-bar:not([hidden]) [data-crop-action="copy"]').waitFor();
    await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-cancel]').click();
    await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
    await ui.locator('[data-unilib-crop-cancel]').click();
    await stage.hover();
    await page.mouse.wheel(0, -760);
    await ui.locator('[data-unilib-stage][data-visible-pdf-page="1"]').waitFor();
    assert.equal(await ui.locator('[data-result-id="book:page:1"]').getAttribute("aria-selected"), "true");
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: "visible" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute("src"), /%3E1%3C/);
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('.unilib-search input[type="search"]').fill('found'); await ui.locator('.unilib-search input[type="search"]').press('Enter');
    await ui.locator('[data-result-id="book:page:2"][aria-selected="true"]').waitFor();
    assert.equal(await ui.locator('[data-unilib-results] [data-result-id]').count(), 1, 'search should initially show only matching pages');
    await ui.locator('[data-unilib-stage][data-visible-pdf-page="2"]').waitFor();
    await stage.hover();
    await page.mouse.wheel(0, 760);
    await ui.locator('[data-unilib-stage][data-visible-pdf-page="3"]').waitFor();
    assert.equal(await ui.locator('[data-result-id="book:page:3"]').getAttribute("aria-selected"), "true");
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="3"]').waitFor({ state: "visible" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute("src"), /%3E3%3C/);
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: "visible" });
    assert.equal(await ui.locator('[data-unilib-crop-page-controls]').isVisible(), true, 'question crop should expose document pages');
    const cropStage = ui.locator('[data-unilib-crop-stage]');
    await ui.locator('[data-unilib-crop] .crop-region.has-region').waitFor({timeout:4000});
    const zoomed=await ui.locator('[data-unilib-crop-canvas]').boundingBox();
    const viewport=await cropStage.boundingBox();
    assert.ok(zoomed.height > viewport.height, "문항은 쪽 전체보다 크게 연다");
    assert.ok(Math.abs(zoomed.y+.4*zoomed.height-viewport.y-viewport.height/2)<60, "선택 영역을 가운데에 둔다");
    await cropStage.hover();
    await page.mouse.wheel(0, 1200);
    await page.waitForTimeout(300);
    await ui.locator('[data-unilib-crop][data-pdf-page="2"]').waitFor({ state: "visible" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute("src"), /%3E2%3C/);
    assert.equal(await ui.locator('[data-result-id="book:page:2"]').getAttribute("aria-selected"), "true", 'left page preview should follow crop page');
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    const questionCropBounds = await ui.locator('[data-unilib-crop-canvas]').boundingBox();
    const cropViewport = await cropStage.boundingBox();
    const visibleTop = Math.max(questionCropBounds.y, cropViewport.y);
    const visibleHeight = Math.min(questionCropBounds.y + questionCropBounds.height, cropViewport.y + cropViewport.height) - visibleTop;
    assert.ok(visibleHeight > 100, 'scrolled page should be visible for cropping');
    await page.mouse.move(questionCropBounds.x + questionCropBounds.width * .2, visibleTop + visibleHeight * .2);
    await page.mouse.down();
    await page.mouse.move(questionCropBounds.x + questionCropBounds.width * .6, visibleTop + visibleHeight * .6, { steps: 5 });
    await page.mouse.up();
    // 12-01 시안 23: 「추가」·「N개」 모음이 없어졌다 — 끌면 영역과 막대(「복사」)가 뜨는지(굴린 문항 쪽도 자를 수 있는지)까지만 보고 막대 「취소」로 영역을 버린다.
    // (이 검사의 쪽 그림은 %-인코딩 SVG 주소라, 「복사」를 누르면 복사 모션의 atob가 실패해 「넣지 못했습니다」가 뜬다 — 제품 쪽 확인 필요.)
    await ui.locator('[data-unilib-crop] .crop-region.has-region .crop-region-bar:not([hidden]) [data-crop-action="copy"]').waitFor();
    await ui.locator('[data-unilib-crop] .crop-region-bar [data-crop-cancel]').click();
    await ui.locator('[data-unilib-crop] .crop-region:not(.has-region)').waitFor({ state: 'attached' });
    await ui.locator('[data-unilib-crop-page-prev]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: "visible" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute("src"), /%3E1%3C/);
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-unilib-type="pdf"]').click();
    await ui.locator('[data-result-id="book:page:2"]').click();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="2"]').waitFor({ state: "visible" });
    await cropStage.hover();
    await page.mouse.wheel(0, 1900);
    await ui.locator('[data-unilib-crop][data-pdf-page="3"]').waitFor({ state: "visible" });
    assert.equal(await ui.locator('[data-result-id="book:page:3"]').getAttribute("aria-selected"), "true", 'page search preview should follow crop scroll');
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click();
    await page.evaluate(() => window.setPageDelay(2));
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: "visible" });
    // 이웃 쪽은 자동으로 미리 읽는다. 1쪽에서 다음 단추를 누르기 전에 2쪽으로 스크롤하지 않는다.
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    await ui.locator('.unilib-crop-page[data-page="2"][data-loaded="loading"]').waitFor();
    assert.equal(await ui.locator('.unilib-crop-page[data-page="2"] .unilib-crop-page-placeholder').count(), 1, 'pending page should keep a neutral paper placeholder');
    await ui.locator('[data-unilib-crop-page-next]').click();
    // 12-08 사용자 「흐릿한 상황에서도 드래그」: 원본이 늦으면 대상 쪽 썸네일로 바로 준비된다(끌 수 있음) — 「고해상도 원본 준비 중」만 남는다.
    await ui.locator('[data-unilib-crop][data-pdf-page="2"]').waitFor({ state: "visible" });
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: "hidden" });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute('src'), /%3E2%3C/, 'the thumbnail stage must depict the target page, never the previous page');
    assert.equal(await ui.locator('[data-unilib-crop-quality]').isVisible(), true, 'original is still upgrading behind the thumbnail');
    assert.equal(await ui.locator('[data-unilib-crop-stage]').getAttribute('aria-busy'), 'false', 'regions can be drawn on the thumbnail');
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'crop-page-loading.png') });
    await page.evaluate(() => window.pageDelay.release());
    await ui.locator('[data-unilib-crop][data-pdf-page="2"]').waitFor({ state: "visible" });
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: "hidden" });
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'crop-page-settled.png') });
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    await page.evaluate(() => {
      window.setPageDelay(2);
      let release;
      window.thumbnailDelay = { number: 2, promise: new Promise((resolve) => { release = resolve; }) };
      window.thumbnailDelay.release = release;
    });
    await ui.locator('[data-unilib-crop-page-next]').click();
    await ui.locator('[data-unilib-crop-load-state][data-state="loading"]').waitFor({ state: 'visible' });
    // CI(11-17 44030425938)에서만 실패 — 로컬은 크롬 CPU 4·8배 느리게 해도 통과. 다음 CI에서 원인을 읽을 수 있게 상태를 함께 남긴다.
    const paperVisible = await ui.locator('.unilib-crop-load-paper').isVisible();
    const paperState = paperVisible ? null : await ui.evaluate((root) => {
      const paper = root.querySelector('.unilib-crop-load-paper'), canvas = root.querySelector('[data-unilib-crop-canvas]'), r = paper?.getBoundingClientRect(), c = canvas?.getBoundingClientRect();
      return { hidden: paper?.hidden, display: paper && getComputedStyle(paper).display, rect: r && [r.width, r.height], canvas: c && [c.width, c.height], canvasDisplay: canvas && getComputedStyle(canvas).display,
        preview: { hidden: root.querySelector('.unilib-crop-load-preview')?.hidden, src: root.querySelector('.unilib-crop-load-preview')?.getAttribute('src')?.slice(-40) },
        load: root.querySelector('[data-unilib-crop-load-state]')?.dataset.state, page: root.querySelector('[data-unilib-crop]')?.dataset.pdfPage, continuousPages: root.querySelectorAll('.unilib-crop-page').length };
    });
    assert.equal(paperVisible, true, `unavailable target thumbnail should leave a neutral paper placeholder ${JSON.stringify(paperState)}`);
    await page.evaluate(() => window.pageDelay.release());
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    // 썸네일은 아직 붙잡혀 있다(thumbnailDelay 미해제) — 그동안 원문 2쪽이 뜨면 「썸네일을 기다리지 않음」이 맞다.
    // 불러옴 표시가 사라진 바로 그 순간에 src를 읽으면 한 박자 앞서 1쪽을 읽는 때가 있어(4번 중 1번) 2쪽이 될 때까지 기다린다.
    await page.waitForFunction(() => /%3E2%3C/.test([...document.querySelectorAll('.unified-library-overlay')].at(-1)?.querySelector('[data-unilib-crop-image]')?.getAttribute('src') || ''), null, { timeout: 10_000 })
      .catch(() => {});
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute('src'), /%3E2%3C/, 'original must become ready without waiting for the thumbnail');
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop-load-state]').waitFor({ state: 'hidden' });
    await page.evaluate(async () => {
      window.thumbnailDelay.release();
      window.thumbnailDelay = null;
      for (let frame = 0; frame < 4; frame++) await new Promise(requestAnimationFrame);
    });
    assert.match(await ui.locator('[data-unilib-crop-image]').getAttribute('src'), /%3E1%3C/);
    assert.equal(await ui.locator('.unilib-crop-load-preview').getAttribute('src'), null, 'a stale thumbnail cannot replace the reopened page');
    await ui.locator('[data-unilib-crop-cancel]').click();
    await page.evaluate(() => { window.failContinuousPage = 2; window.pageDelay = null; });
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click();
    await ui.locator('[data-unilib-adjust]').click();
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: "visible" });
    // 1쪽을 편집하는 상태로 2쪽 머리가 보이게 한다. 고정 거리로 넘기면 2쪽으로 전환될 수 있다.
    await cropStage.evaluate(el => {
      const next = el.querySelector('.unilib-crop-page[data-page="2"]');
      el.scrollTop += next.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight / 3;
    });
    await ui.locator('.unilib-crop-page[data-page="2"][data-loaded="error"] .unilib-crop-page-status button').waitFor();
    const retryBounds = await ui.locator('.unilib-crop-page[data-page="2"] .unilib-crop-page-status button').boundingBox();
    const errorViewport = await cropStage.boundingBox();
    assert.ok(retryBounds && errorViewport && retryBounds.y < errorViewport.y + errorViewport.height && retryBounds.y + retryBounds.height > errorViewport.y, 'retry button should appear within the current crop viewport');
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'crop-page-error.png') });
    await page.evaluate(() => { window.failContinuousPage = null; });
    await ui.locator('.unilib-crop-page[data-page="2"] .unilib-crop-page-status button').click();
    await ui.locator('.unilib-crop-page[data-page="2"][data-loaded="ready"]').waitFor();
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-result-id="question-1"]').focus();
    await page.keyboard.press('Space');
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: 'visible' });
    await ui.locator('[data-unilib-crop-cancel]').click();
    await ui.locator('[data-result-id="question-1"]').focus();
    await page.keyboard.press('Enter');
    await ui.locator('[data-unilib-crop][data-pdf-page="1"]').waitFor({ state: 'visible' });
    await ui.locator('[data-unilib-crop-cancel]').click();
    await page.evaluate(() => {
      window.pageScrollFixture.close();
      const file = window.pageScrollFile;
      let release;
      const thumbnail = new Promise((resolve) => { release = resolve; });
      window.releaseFirstThumbnail = release;
      window.initialThumbnailLoads = [];
      const NativeObserver = window.IntersectionObserver;
      window.delayedThumbnailObservers = [];
      window.IntersectionObserver = class extends NativeObserver {
        constructor(callback, options) {
          super((entries, observer) => {
            if (options?.root?.classList.contains('unilib-result-scroll')) window.delayedThumbnailObservers.push(() => callback(entries, observer));
            else callback(entries, observer);
          }, options);
        }
      };
      const loadingProvider = {
        revision: 'slow-thumbnail', getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }),
        search: () => [], listPdfFiles: () => Array.from({ length: 20 }, (_, index) => ({
          ...file, id: index ? `book-${index}` : 'book', documentId: index ? `book-${index}` : 'book',
          title: `Test book ${index + 1}`, provenance: { ...file.provenance, documentId: index ? `book-${index}` : 'book' },
          loadPreview: async (number, options) => {
            if (options?.thumbnail) {
              window.initialThumbnailLoads.push(index);
              if (index === 1) await thumbnail;
              if (index === 2) throw new Error('thumbnail unavailable');
            }
            return file.loadPreview(number, options);
          },
        })),
        materialize: async () => { throw new Error('unexpected materialize'); },
      };
      let releaseProvider;
      const waitProvider = new Promise((resolve) => { releaseProvider = resolve; });
      window.releaseLoadingProvider = releaseProvider;
      window.loadingUiPromise = import('/js/unified-library-ui.js').then(({ createUnifiedLibraryUi }) => {
        window.loadingUi = createUnifiedLibraryUi({ getProvider: async () => { await waitProvider; return loadingProvider; }, insertMaterialized: async () => {} });
        return window.loadingUi.open();
      });
    });
    const loadingUi = page.locator('.unified-library-overlay').last();
    await loadingUi.locator('[data-unilib-result-state]').waitFor({ state: 'visible' });
    await loadingUi.locator('[data-unilib-stage] .unilib-preview-loading').waitFor({ state: 'visible' });
    await page.evaluate(() => window.releaseLoadingProvider());
    await loadingUi.locator('[data-result-id="book"]').waitFor();
    await page.evaluate(async () => { for (let frame = 0; frame < 8; frame++) await new Promise(requestAnimationFrame); });
    // 11-05(70bd7c98, 시안 v8): 결과 카드가 보이면 「불러오는 중」 띠는 CSS로 숨긴다(머리줄 아래 얇은 막대만) — 그래서 띠가 보이는지가
    // 아니라 상태(data-state·aria-busy)로 「두 번째 보이는 썸네일까지 기다리는 중」을 확인한다.
    // 썸네일이 뜰 때 blur-reveal(js/loading/blur-reveal.js)이 잠깐 같은 그림(.br-final)을 하나 더 얹으므로 카드 안 그림을 모두 본다.
    const loadingState = () => loadingUi.evaluate((root) => ({ hidden: root.querySelector('[data-unilib-result-state]').hidden, state: root.querySelector('[data-unilib-result-state]').dataset.state, busy: root.querySelector('[data-unilib-results]').getAttribute('aria-busy') }));
    assert.deepEqual(await loadingState(), { hidden: false, state: 'loading', busy: 'true' }, 'initial loading must wait for the second visible thumbnail even after the first is ready');
    assert.equal(await loadingUi.locator('[data-result-id="book"] img').evaluateAll((images) => images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)), true);
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'library-first-loading.png') });
    await page.evaluate(() => { window.releaseFirstThumbnail(); });
    await page.waitForFunction(() => [...document.querySelectorAll('.unified-library-overlay')].at(-1)?.querySelector('[data-unilib-result-state]')?.dataset.state === 'ready');
    assert.deepEqual(await loadingState(), { hidden: true, state: 'ready', busy: 'false' });
    assert.equal(await loadingUi.locator('[data-result-id="book"] img').evaluateAll((images) => images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)), true);
    assert.equal(await loadingUi.locator('[data-result-id="book-1"] img').evaluateAll((images) => images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0)), true);
    assert.equal(await loadingUi.locator('[data-result-id="book-2"] .unilib-thumb').getAttribute('data-thumbnail-state'), 'error', 'failed visible thumbnail should settle into its error placeholder');
    assert.equal(await page.evaluate(() => window.initialThumbnailLoads.includes(19)), false, 'offscreen thumbnails must remain lazy');
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: path.join(process.env.EVIDENCE_DIR, 'library-first-settled.png') });
    assert.equal(errors.length, 0, errors.join("\n"));
    console.log("PASS page scroll selects thumbnails and crop source follows both directions");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
