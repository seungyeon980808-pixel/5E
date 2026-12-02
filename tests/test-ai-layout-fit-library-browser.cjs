// F182: 라이브러리 아래 단추 배치(data-ai-wide)는 「PDF에서 자르기」가 보이는지와 같은 박자로 계산돼야 한다.
const assert = require("node:assert/strict");
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

(async () => {
  const engine = process.env.LIBRARY_TEST_ENGINE === "webkit" ? webkit : chromium;
  const browser = await engine.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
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
      const question = {
        id: "question-1", kind: "crop", title: "Test question", sourceId: "source",
        provenance: { provider: "pdf", documentId: "book", pageNumber: 1, rect: [0.1, 0.1, 0.6, 0.6] },
      };
      const provider = {
        revision: "ai-wide-test",
        getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }),
        search: ({ kinds } = {}) => kinds?.includes("crop") || !kinds ? [question] : [], listPdfFiles: () => [],
        searchPdfFiles: async () => [],
        materialize: async (result) => ({ dataUrl: image(result.provenance.pageNumber), provenance: result.provenance }),
      };
      window.aiWideFixture = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
      await window.aiWideFixture.open();
    });
    const ui = page.locator('.unified-library-overlay').last();
    const aiWide = () => ui.locator('.unilib').getAttribute('data-ai-wide');
    const adjustHidden = () => ui.locator('[data-unilib-adjust]').evaluate((el) => el.hidden);
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').waitFor();
    await ui.locator('[data-result-id="question-1"]').click({ force: true });
    await page.waitForFunction(() => document.querySelector('.unified-library-overlay [data-unilib-adjust]') && !document.querySelector('.unified-library-overlay [data-unilib-adjust]').hidden);
    assert.equal(await adjustHidden(), false, 'PDF 문항을 고르면 「PDF에서 자르기」가 보인다');
    assert.equal(await aiWide(), 'true', 'PDF에서 자르기가 보이면 AI 단추가 둘째 줄을 다 쓴다');
    await ui.locator('[data-unilib-type="image"]').click();
    await page.waitForFunction(() => document.querySelector('.unified-library-overlay [data-unilib-adjust]')?.hidden === true);
    assert.equal(await adjustHidden(), true, '결과 없는 이미지 탭에서는 「PDF에서 자르기」가 숨는다');
    assert.equal(await aiWide(), 'false', '숨은 뒤에는 AI 단추도 반쪽 규칙(한 박자 늦지 않게)');
    await ui.locator('[data-unilib-type="question"]').click();
    await ui.locator('[data-result-id="question-1"]').click({ force: true });
    await page.waitForFunction(() => document.querySelector('.unified-library-overlay [data-unilib-adjust]')?.hidden === false);
    assert.equal(await aiWide(), 'true', '다시 PDF 문항을 고르면 곧바로 다시 넓다');
    assert.equal(errors.length, 0, errors.join("\n"));
    console.log("PASS F182 AI 단추 폭이 지금 결과 기준으로 계산된다");
  } finally {
    await browser.close();
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
