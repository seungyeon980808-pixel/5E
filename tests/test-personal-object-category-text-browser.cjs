const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { URL } = require('node:url');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const ROOT = path.resolve(__dirname, '..');
const EVIDENCE = process.env.EVIDENCE_DIR || path.join(ROOT, '.omo/evidence/task5-input');
const MIME = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript', // 오브젝트 창이 .mjs 모듈을 부른다(1.8.0 개편: 내 오브젝트는 오브젝트 창에서 봄)
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  const server = http.createServer((request, response) => {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    const relative = pathname === '/' ? '/index.html' : pathname;
    const filePath = path.resolve(ROOT, `.${relative}`);
    if (!filePath.startsWith(`${ROOT}${path.sep}`)) {
      response.writeHead(403).end();
      return;
    }
    fs.readFile(filePath, (error, data) => {
      if (error) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
      response.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

// 1.8.0 개편(태그 5): 왼쪽 칸 「내 오브젝트」 묶음은 빠지고 오브젝트 창(아래 도구 줄 「오브젝트」) 「내 오브젝트」 탭이 그 자리.
async function waitForPersonalLibrary(page) {
  await page.locator('#object-window-open').waitFor({ state: 'visible' });
}
async function openMine(page) {
  for (let i = 0; i < 20 && !(await page.locator('[data-ow-tab="mine"]').isVisible().catch(() => false)); i++) {
    await page.locator('#object-window-open').click(); // 첫 화면 바로 뒤엔 창 모듈이 아직 붙지 않았을 수 있어 다시 누른다
    await page.locator('[data-ow-tab="mine"]').waitFor({ state: 'visible', timeout: 500 }).catch(() => {});
  }
  await page.locator('[data-ow-tab="mine"]').click();
  await page.locator('[data-ow-tab="mine"][aria-selected="true"]').waitFor();
}

async function initPersonalLibrary(page) {
  await page.evaluate(async () => {
    const { initPersonalObjects } = await import('/js/personal-objects.js?v=1.7.0-four-session-integration');
    // 1.8.0 개편: 오브젝트 창이 열릴 때 고른 것(state.objects)을 읽으므로 가짜 빈 상태 대신 실제 상태로 붙인다.
    const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
    await initPersonalObjects(state);
  });
}

async function importCategory(page, category) {
  await page.evaluate(async ({ category }) => {
    const { importLibraryString } = await import('/js/personal-objects.js?v=1.7.0-four-session-integration');
    await importLibraryString(JSON.stringify([{
      id: 'qa-personal-category',
      name: 'CJK \'name\' «angle»',
      category,
      subject: 'p',
      savedAt: '2026-09-26T00:00:00.000Z',
      objects: [],
    }]));
  }, { category });
}

async function observe(page, expected) {
  await openMine(page);
  return page.evaluate((expected) => {
    // 옆 목록 「내가 붙인 분류」 단추와 본문 묶음 제목(h3) — 둘 다 분류 글을 그대로 글자로 보여야 한다.
    const sides = [...document.querySelectorAll('[data-ow-cat^="cat:"]')];
    const side = sides.find(b => b.dataset.owCat === 'cat:' + expected) || sides[0];
    const category = side?.querySelector(':scope > span');
    const heads = [...document.querySelectorAll('.ow-grp h3')];
    return {
      probe: window.__categoryProbe,
      headerText: side?.textContent || null,
      categoryText: category?.textContent || null,
      categoryHtml: category?.innerHTML || null,
      nestedImages: (category?.querySelectorAll('img').length || 0) + heads.reduce((n, h) => n + h.querySelectorAll('img').length, 0),
      nestedElements: category?.children.length || 0,
      headTexts: heads.map(h => h.firstChild?.textContent || ''),
      stored: JSON.parse(localStorage.getItem('5e.preview:5e.personalObjects') || 'null'),
    };
  }, expected);
}

(async () => {
  fs.mkdirSync(EVIDENCE, { recursive: true });
  const server = await startStaticServer();
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await chromium.launch({ headless: process.env.HEADLESS !== '0' });
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const probeRequests = [];
  page.on('request', (request) => {
    if (request.url().includes('__missing-category-probe')) probeRequests.push(request.url());
  });
  await page.addInitScript(() => {
    localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true');
    localStorage.setItem('5e.tutorial.bannerSeen', 'true');
    window.__categoryProbe = 0;
  });

  try {
    const initialCategory = '역학 "인용" <각도>';
    const category = '역학 "인용" <img src="/__missing-category-probe" onerror="window.__categoryProbe += 1"> <각도>';
    await page.goto(`${origin}/index.html?mode=pro&mobile=0`, { waitUntil: 'domcontentloaded' });
    await waitForPersonalLibrary(page);
    await initPersonalLibrary(page);
    await importCategory(page, initialCategory);
    await page.waitForTimeout(50);
    const initial = await observe(page, initialCategory);
    assert.equal(initial.categoryText, initialCategory, 'CJK, quotes, and angle brackets must remain literal after import');
    assert.equal(initial.nestedElements, 0, 'Normal category punctuation must not create child elements');
    await importCategory(page, category);
    await page.waitForTimeout(150);
    const imported = await observe(page, category);
    assert.equal(imported.categoryText, category, 'Imported category must remain literal text in the library header');
    assert.equal(imported.nestedImages, 0, 'Markup-looking category text must not create an image element');
    assert.equal(imported.nestedElements, 0, 'Markup-looking category text must not create child elements');
    assert.equal(imported.probe, 0, 'Category markup must not execute an event handler');
    assert.deepEqual(probeRequests, [], 'Literal category text must not request a probe URL');

    assert.ok(imported.headTexts.includes(category), 'Object window group heading must keep the literal category label');
    // 분류 단추를 누르면 그 분류만 — 제목도 글자 그대로
    await page.locator('[data-ow-cat^="cat:"]').filter({ hasText: '역학' }).last().click();
    assert.ok((await observe(page, category)).headTexts.includes(category), 'Category filter keeps the literal label');
    await page.screenshot({ path: path.join(EVIDENCE, 'category-import-render.png'), fullPage: true });
    await page.keyboard.press('Escape');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForPersonalLibrary(page);
    await initPersonalLibrary(page);
    const reloaded = await observe(page, category);
    assert.equal(reloaded.categoryText, category, 'Persisted category must remain literal text after reload');
    assert.equal(reloaded.nestedImages, 0, 'Reload must not interpret persisted category markup');
    assert.equal(reloaded.probe, 0, 'Reload must not execute persisted category markup');
    await page.screenshot({ path: path.join(EVIDENCE, 'category-persisted-reload.png'), fullPage: true });
    assert.deepEqual(errors, [], 'Browser page must have no uncaught errors');

    const report = {
      scenario: 'import-markup-looking-category-render-persist-reload',
      invocation: `node ${path.relative(ROOT, __filename)} with isolated Chromium context`,
      origin,
      imported,
      initial,
      reloaded,
      probeRequests,
      screenshots: ['category-import-render.png', 'category-persisted-reload.png'],
      errors,
      passed: true,
    };
    fs.writeFileSync(path.join(EVIDENCE, 'category-text-browser.json'), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await context.close();
    await browser.close();
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
})().catch((error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
