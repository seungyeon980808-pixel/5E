// 1.7.3 밤샘 narrow 갈래: 좁은 화면·창 넘침 재현 검사(F101·F102·F104·F147·F148·F155 …).
// 장면마다 함수 하나. 시안 29 추천안대로 겹침·잘림이 없어야 한다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const only = process.env.NARROW_ONLY ? process.env.NARROW_ONLY.split(',') : null;

async function open(engine, origin, { width = 1024, height = 700, query = '?mode=pro&mobile=0&exam=0' } = {}) {
  const browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, new URL('/' + query, origin).href);
  await h.ready(page);
  await h.declineRecovery(page, { quietMs: 500 }).catch(() => {});
  return { browser, page, errors };
}
const shot = async (page, name) => { const dir = process.env.NARROW_SHOTS; if (dir) await page.screenshot({ path: `${dir}/${name}.png` }); };


// 라이브러리: 실제 자료 없이 가짜 공급자로 창만 띄운다(page-scroll 검사와 같은 방식).
async function libraryFixture(engine, origin, { width = 1280, height = 800, screen = null, folders = 0 } = {}) {
  const browser = await engine.launch();
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/fixture', route => route.fulfill({ contentType: 'text/html',
    body: '<html><head><link rel="stylesheet" href="/css/style.css"><link rel="stylesheet" href="/css/unified-library.css"></head><body></body></html>' }));
  await page.goto(new URL('/fixture', origin).href);
  await page.evaluate(({ screen, folders }) => {
    if (screen) document.documentElement.setAttribute('data-screen', screen);
    const list = Array.from({ length: folders }, (_, i) => ({ id: 'f' + i, name: '폴더 ' + (i + 1), at: Date.now() - i }));
    for (const pre of ['', '5e.preview:']) try { localStorage.setItem(pre + '5e.library.bookmarkFolders.v1', JSON.stringify(list)); } catch {}
  }, { screen, folders });
  await page.evaluate(async () => {
    const { createUnifiedLibraryUi } = await import('/js/unified-library-ui.js');
    const image = n => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="white"/><text x="80" y="400" font-size="150">${n}</text></svg>`)}`;
    const file = { id: 'book', kind: 'pdf', title: 'Test book', pageCount: 3, sourceId: 'source', sourceLabel: 'Test book', documentId: 'book',
      provenance: { provider: 'pdf', documentId: 'book', pageNumber: 1 },
      loadPreview: async number => ({ dataUrl: image(number), provenance: { documentId: 'book', pageNumber: number }, result: { id: `page-${number}`, kind: 'page', provenance: { provider: 'pdf', documentId: 'book', pageNumber: number } } }) };
    const questions = Array.from({ length: 12 }, (_, i) => ({ id: `q-${i + 1}`, kind: 'crop', title: `문항 ${i + 1}`, sourceId: 'source', provenance: { provider: 'pdf', documentId: 'book', pageNumber: 1 + (i % 3), rect: [0.1, 0.1, 0.6, 0.6] } }));
    const provider = { revision: 'narrow-test', getSources: () => [], getExamFilterOptions: () => ({ academicYears: [] }),
      search: ({ kinds } = {}) => (!kinds || kinds.includes('crop')) ? questions : [], listPdfFiles: () => [file],
      materialize: async result => ({ dataUrl: image(result.provenance.pageNumber), provenance: result.provenance }) };
    window.narrowUi = createUnifiedLibraryUi({ getProvider: async () => provider, insertMaterialized: async () => {} });
    await window.narrowUi.open();
  });
  return { browser, page, errors, ui: page.locator('.unified-library-overlay').last() };
}

const scenes = {
  // F104: 페이지를 여러 개 추가해도 지금 페이지 탭이 탭 줄 안에 보인다.
  async pagesActiveTab(engine, origin) {
    for (const [w, hgt] of [[1024, 700], [1280, 800]]) {
      const { browser, page, errors } = await open(engine, origin, { width: w, height: hgt });
      try {
        for (let i = 0; i < 9; i++) await page.locator('#page-add').click();
        await page.waitForTimeout(150);
        const r = await page.evaluate(() => { const a = document.querySelector('#page-tabs .page-tab.is-active').getBoundingClientRect(), t = document.querySelector('#page-tabs').getBoundingClientRect(); return { a: [a.left, a.right], t: [t.left, t.right] }; });
        assert.ok(r.a[0] >= r.t[0] - 1 && r.a[1] <= r.t[1] + 1, `${w}: active tab inside strip ${JSON.stringify(r)}`);
        await shot(page, `F104-${engine.name()}-${w}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F179: 화면 크기 110%에서도 라이브러리 창이 화면 안에 있다(제목·닫기가 보인다). 80%에서는 둘레가 비지 않는다.
  async libraryZoomFits(engine, origin) {
    for (const screen of ['wide', 'small']) {
      const { browser, page, ui, errors } = await libraryFixture(engine, origin, { screen });
      try {
        await page.waitForSelector('.unilib [data-unilib-close]');
        const r = await page.evaluate(() => { const u = document.querySelector('.unilib').getBoundingClientRect(), c = document.querySelector('[data-unilib-close]').getBoundingClientRect(); return { u: [u.left, u.top, u.right, u.bottom].map(Math.round), c: [c.left, c.top, c.right, c.bottom].map(Math.round), W: innerWidth, H: innerHeight }; });
        assert.ok(r.u[0] >= 0 && r.u[1] >= 0 && r.u[2] <= r.W + 1 && r.u[3] <= r.H + 1, `${screen}: unilib inside viewport ${JSON.stringify(r)}`);
        if (screen === 'small') assert.ok(r.u[2] - r.u[0] >= r.W - 2 && r.u[3] - r.u[1] >= r.H - 2, `${screen}: unilib fills the window ${JSON.stringify(r)}`);
        assert.ok(r.c[1] >= 0 && r.c[2] <= r.W, `${screen}: close button visible ${JSON.stringify(r)}`);
        await shot(page, `F179-${engine.name()}-${screen}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F180·F184: 화면 크기가 100%가 아니어도 「PDF ⌄」 메뉴·별표 폴더 창이 단추 곁에 뜨고, 폴더가 많아도 창 안에 들어온다.
  async libraryPopupsAnchored(engine, origin) {
    for (const screen of ['small', 'wide']) {
      const { browser, page, ui, errors } = await libraryFixture(engine, origin, { screen, folders: 9, height: 700, width: 1024 });
      try {
        await ui.locator('[data-result-id]').first().waitFor();
        const pdf = ui.locator('[data-unilib-type="pdf"]'); await pdf.hover();
        await page.waitForSelector('.unilib-pdf-menu.is-open');
        const m = await page.evaluate(() => { const t = document.querySelector('[data-unilib-type="pdf"]').getBoundingClientRect(), x = document.querySelector('.unilib-pdf-menu').getBoundingClientRect(); return { dx: Math.round(x.left - t.left), dy: Math.round(x.top - t.bottom) }; });
        assert.ok(Math.abs(m.dx) <= 4 && m.dy >= 0 && m.dy <= 16, `${screen}: pdf menu next to trigger ${JSON.stringify(m)}`);
        await page.mouse.move(5, 5); await page.waitForTimeout(500);
        await page.keyboard.press('Escape'); await page.waitForTimeout(300);
        const stars = ui.locator('[data-unilib-results] [data-unilib-bm]');
        const pick = async n => {
          const star = stars.nth(n); await star.evaluate(e => e.scrollIntoView({ block: 'nearest' })); await page.waitForTimeout(150); const sb = await star.boundingBox();
          await star.click({ force: true }); await page.waitForSelector('.unilib-folder-pick');
          const p = await page.evaluate(() => { const b = document.querySelector('.unilib-folder-pick').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); });
          return { p, sb };
        };
        const top = await pick(0);
        assert.ok(Math.abs(top.p[1] - (top.sb.y + top.sb.height)) <= 14 || top.p[3] >= 700 - 24, `${screen}: folder picker sits under the star ${JSON.stringify(top)}`);
        await ui.dispatchEvent('pointerdown'); await page.waitForTimeout(200);
        const last = 4;
        const low = await pick(last);
        assert.ok(low.p[0] >= 0 && low.p[2] <= 1024 && low.p[1] >= 0 && low.p[3] <= 700, `${screen}: folder picker fits in window ${JSON.stringify(low)}`);
        await shot(page, `F180-${engine.name()}-${screen}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F183: 자르기 창에서 보이는 칸 아래 가까이 영역을 그려도 영역 막대가 무대 안에 온전히 보인다.
  async libraryCropBarInStage(engine, origin) {
    const { browser, page, ui, errors } = await libraryFixture(engine, origin, { width: 1024, height: 700 });
    try {
      await ui.locator('[data-unilib-type="pdf"]').click(); await page.waitForTimeout(300);
      await page.locator('[data-unilib-pdf-pick="page"]').click(); await page.waitForTimeout(600);
      await page.mouse.move(5, 5);
      await ui.locator('[data-result-id]').first().click(); await page.waitForTimeout(600);
      await ui.locator('[data-unilib-adjust]').click();
      await ui.locator('[data-unilib-crop-image]').waitFor();
      await page.waitForFunction(() => document.querySelector('[data-unilib-crop-image]')?.naturalWidth > 100);
      for (let i = 0; i < 3; i++) { await ui.locator('[data-unilib-crop-zoom-in]').click(); await page.waitForTimeout(150); }
      await page.waitForTimeout(500);
      const st = await ui.locator('[data-unilib-crop-stage]').evaluate(s => { s.scrollTop = 0; const r = s.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.left + s.clientWidth, b: r.top + s.clientHeight }; });
      await page.mouse.move(st.l + 200, st.b - 140); await page.mouse.down(); await page.mouse.move(st.l + 400, st.b - 28, { steps: 8 }); await page.mouse.up();
      await page.waitForTimeout(500);
      const v = await page.evaluate(() => { const bar = document.querySelector('[data-unilib-crop] .crop-region-bar'), s = document.querySelector('[data-unilib-crop-stage]').getBoundingClientRect(), r = bar.getBoundingClientRect(); const top = Math.max(r.top, s.top), bottom = Math.min(r.bottom, s.bottom); return { visible: Math.max(0, bottom - top) / r.height, bar: [r.top, r.bottom], stage: [s.top, s.bottom] }; });
      assert.ok(v.visible > 0.99, `crop bar fully inside the stage ${JSON.stringify(v)}`);
      await shot(page, `F183-${engine.name()}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
  // F148: 시작 창 「이어서 하기」 기록 지우기 확인 — 긴 이름만 「…」로 줄고 경고 글은 늘 다 보인다.
  async startAskKeepsWarning(engine, origin) {
    const V = '?v=1.7.0-four-session-integration';
    const long = '이차전지 양극재 결정구조와 전기화학적 특성 비교 실험 보고서 최종';
    const browser = await engine.launch();
    const page = await browser.newPage({ viewport: { width: 1024, height: 700 } });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    try {
      const url = new URL('/?mode=pro&mobile=0&exam=0&start=1', origin).href;
      await h.navigate(page, url);
      await page.waitForSelector('[data-ss-new="image"]', { state: 'visible', timeout: 90000 });
      await page.click('[data-ss-new="image"]');
      await page.evaluate(async ([V, long]) => { const { state } = await import('/js/state.js' + V); state.update(s => { s.pages.find(p => p.id === s.activePageId).name = long; s.objects.push({ id: 'ASK1', type: 'rect', x: 0, y: 0, w: 5, h: 5 }); }); }, [V, long]);
      const until = Date.now() + 30000; let saved = false;
      while (!saved && Date.now() < until) {
        saved = await page.evaluate(() => new Promise(resolve => { const rq = indexedDB.open('5e-preview-autosave', 1); rq.onsuccess = () => { const db = rq.result; if (!db.objectStoreNames.contains('snapshots')) { db.close(); return resolve(false); } const r = db.transaction('snapshots').objectStore('snapshots').getAll(); r.onsuccess = () => { db.close(); resolve(r.result.some(row => JSON.stringify(row.data || {}).includes('ASK1'))); }; r.onerror = () => { db.close(); resolve(false); }; }; rq.onerror = () => resolve(false); }));
        if (!saved) await page.waitForTimeout(300);
      }
      assert.ok(saved, 'autosaved');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-ss-item]', { timeout: 60000 });
      const row = page.locator('.ss-row').first(); await row.hover(); await row.locator('.ss-del').click();
      const r = await page.evaluate(() => { const ask = document.querySelector('.ss-ask'), warn = ask.querySelector('.ss-ask-warn'), name = ask.querySelector('.ss-ask-name'); const a = ask.getBoundingClientRect(), w = warn?.getBoundingClientRect(); return warn ? { warnText: warn.textContent, warnFull: warn.scrollWidth <= warn.clientWidth + 1, inside: w.left >= a.left && w.right <= a.right, color: getComputedStyle(warn).color, nameEllipsis: name.scrollWidth > name.clientWidth, h: a.height } : null; });
      assert.ok(r, 'ask has a separate warning span');
      assert.equal(r.warnText, '기록을 지우면 되돌릴 수 없습니다.');
      assert.ok(r.warnFull && r.inside, `warning fully visible ${JSON.stringify(r)}`);
      assert.ok(r.nameEllipsis, 'long name is the one that shrinks');
      assert.ok(r.h <= 40, 'stays one line');
      await shot(page, `F148-${engine.name()}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
  // F155: 5E_hwp 왼쪽 칸 접기 단추는 왼쪽 칸 안에 있고(리본·종이 위에 뜨지 않음), 「없음」 모드에서는 없다.
  async hwpPanelToggleInside(engine, origin) {
    for (const [w, hgt] of [[1024, 700], [1280, 800]]) {
      const { browser, page, errors } = await open(engine, origin, { width: w, height: hgt, query: '?mode=pro&mobile=0&exam=1' });
      try {
        await page.locator('#rhwp-exam-workspace').waitFor({ state: 'visible' }); await h.idle(page);
        for (const mode of ['basic', 'focus', 'none']) {
          await page.evaluate(m => document.querySelector(`[data-exam-mode="${m}"]`).click(), mode);
          await page.waitForFunction(m => document.querySelector('#rhwp-exam-workspace').dataset.toolMode === m, mode);
          await page.waitForTimeout(250);
          const r = await page.evaluate(() => {
            const t = document.querySelector('#rhwp-exam-workspace [data-exam-panel]'), s = document.querySelector('#rhwp-exam-workspace .exam-sidebar'), f = document.querySelector('#rhwp-exam-workspace iframe');
            const tr = t.getBoundingClientRect(), sr = s.getBoundingClientRect(), fr = f?.getBoundingClientRect();
            const shown = getComputedStyle(t).display !== 'none' && tr.width > 0;
            return { shown, tr: [tr.left, tr.top, tr.right, tr.bottom].map(Math.round), side: [sr.left, sr.right].map(Math.round), sideShown: getComputedStyle(s).display !== 'none', frameLeft: fr ? Math.round(fr.left) : null };
          });
          if (mode === 'none') { assert.equal(r.shown, false, `${w} none: no toggle ${JSON.stringify(r)}`); continue; }
          assert.ok(r.shown && r.tr[0] >= r.side[0] && r.tr[2] <= r.side[1], `${w} ${mode}: toggle inside left panel ${JSON.stringify(r)}`);
          await shot(page, `F155-${engine.name()}-${w}-${mode}`);
        }
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
};

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE))
    for (const [name, fn] of Object.entries(scenes)) {
      if (only && !only.includes(name)) continue;
      await fn(engine, origin); console.log(engine.name() + ' ' + name + ' passed');
    }
}))().catch(e => { console.error(e); process.exitCode = 1; });
