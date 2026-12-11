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


// 위 막대 안 눌리는 것들이 서로 포개지는 쌍을 찾는다(보이는 것만, 안고 있는 쌍은 제외).
const headerOverlaps = page => page.evaluate(() => {
  const els = [...document.querySelectorAll('.app-shell-header button, .app-shell-header a[href], .app-shell-header input, .app-shell-header select')].filter(el => {
    const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    if (el.closest('[hidden], .hdr-folded, [role="menu"], .canvas-zoom-menu, .canvas-lock-menu, .file-menu-list')) return false;
    const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0;
  });
  const out = [], name = el => el.id || el.getAttribute('aria-label') || el.className || el.tagName;
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j]; if (a.contains(b) || b.contains(a)) continue;
    const r = a.getBoundingClientRect(), q = b.getBoundingClientRect();
    const w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top);
    if (w > 2 && h > 2) out.push(`${name(a)} x ${name(b)} (${Math.round(w)}x${Math.round(h)})`);
  }
  return out;
});
const dragEdge = async (page, selector, dx) => {
  const b = await page.locator(selector).boundingBox();
  const x = b.x + b.width / 2, y = b.y + Math.min(b.height / 2, 200);
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(250);
};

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
        // 1.8.0 개편(태그 7): 아래 페이지 탭 줄은 Lite 몫 — Pro는 머리줄 「페이지 ▾」 목록. 지금 페이지 줄이 목록 안·창 안에 보여야 한다.
        for (let i = 0; i < 9; i++) { await page.locator('#page-menu-btn').click(); await page.locator('#page-menu-list [data-page-add]').click(); }
        await page.waitForTimeout(150);
        assert.equal((await page.locator('#page-menu-btn .page-menu-name').textContent()).trim(), '페이지 10');
        await page.locator('#page-menu-btn').click();
        const r = await page.evaluate(() => { const a = document.querySelector('#page-menu-list .page-menu-item.is-active').getBoundingClientRect(), t = document.querySelector('#page-menu-list').getBoundingClientRect(); return { a: [a.top, a.bottom], t: [t.top, t.bottom], H: innerHeight }; });
        assert.ok(r.a[0] >= r.t[0] - 1 && r.a[1] <= r.t[1] + 1 && r.t[1] <= r.H, `${w}: active page inside the menu ${JSON.stringify(r)}`);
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
        // 1.8.0 개편(태그 41): 찾기 칸 접기 단추는 뺐다(하네스 옆줄 ⌘B와 함께 접힘) — 펼친 칸(200px)의 PDF 단추로 본다.
        // 찾기 칸이 접혀 있으면 PDF 단추는 줄의 아이콘(data-unilib-rail-type)이다 — 보이는 쪽을 쓴다.
        const pdf = ui.locator('[data-unilib-type="pdf"]:visible, [data-unilib-rail-type="pdf"]:visible').first(); await pdf.hover();
        await page.waitForSelector('.unilib-pdf-menu.is-open');
        const m = await page.evaluate(() => { const t = [...document.querySelectorAll('[data-unilib-type="pdf"], [data-unilib-rail-type="pdf"]')].find(e => e.getClientRects().length).getBoundingClientRect(), x = document.querySelector('.unilib-pdf-menu').getBoundingClientRect(), side = document.querySelector('.unilib-pdf-menu').classList.contains('is-side'); return side ? { dx: Math.round(x.left - t.right) - 8, dy: Math.round(x.top - t.top) } : { dx: Math.round(x.left - t.left), dy: Math.round(x.top - t.bottom) }; });
        assert.ok(Math.abs(m.dx) <= 4 && m.dy >= -8 && m.dy <= 16, `${screen}: pdf menu next to trigger ${JSON.stringify(m)}`);
        await page.mouse.move(5, 5); await page.waitForTimeout(500); // 마우스를 떼면 메뉴가 닫힌다(Esc는 이제 창 자체를 닫으므로 누르지 않는다)
        assert.equal(await page.locator('.unilib-pdf-menu.is-open').count(), 0, `${screen}: pdf menu closes on leave`);
        const stars = ui.locator('[data-unilib-results] [data-unilib-bm]');
        const pick = async n => {
          const star = stars.nth(n); await star.evaluate(e => e.scrollIntoView({ block: 'nearest' })); await page.waitForTimeout(150); const sb = await star.boundingBox();
          await star.click({ force: true }); await page.waitForSelector('.unilib-folder-pick');
          const p = await page.evaluate(() => { const b = document.querySelector('.unilib-folder-pick').getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); });
          const ob = await page.evaluate(() => Math.round(document.querySelector('.unified-library-overlay').getBoundingClientRect().bottom));
          // 별표를 누르면 결과가 다시 그려져 별표 자리가 옮겨질 수 있다 — 고르개는 연 순간의 별표에 붙으므로 연 뒤의 별표 자리로 본다.
          const now = await star.boundingBox();
          return { p, sb: now || sb, ob };
        };
        const top = await pick(0);
        // 12-11 L1: 문항 카드 높이가 바뀌면 첫 별표가 화면 가운데쯤 온다 — 아래가 모자라면 고르개는 라이브러리 창 아래 끝(여백 8)에 붙는다.
        // 창 아래 끝은 700이 아니라 라이브러리 창(.unified-library-overlay) 아래 끝 — 작은 화면 배율·아래 상태 줄만큼 위다.
        assert.ok(Math.abs(top.p[1] - (top.sb.y + top.sb.height)) <= 14 || top.p[3] >= top.ob - 12, `${screen}: folder picker sits under the star ${JSON.stringify(top)}`);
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
      await ui.locator('[data-unilib-type="pdf"]:visible, [data-unilib-rail-type="pdf"]:visible').first().click(); await page.waitForTimeout(300);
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
  // F155(12-11 개편): 5E_hwp 「문서의 그림」 칸 접기 단추는 집중 모드에서 도구 띠 탭 줄 오른쪽 끝, 기본 모드(띠 없음)는 머리줄, 없음 모드에서는 없다.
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
            const vis = [...document.querySelectorAll('#rhwp-exam-workspace [data-exam-figs-toggle]')].filter(t => t.getClientRects().length && t.getBoundingClientRect().width > 0);
            const t = vis[0], s = document.querySelector('#rhwp-exam-workspace .er-tabs'), top = document.querySelector('#rhwp-exam-workspace .exam-topbar'), f = document.querySelector('#exam-studio');
            if (!t) return { shown: false, count: 0 };
            const tr = t.getBoundingClientRect(), sr = s.getBoundingClientRect(), br = top.getBoundingClientRect(), fr = f.getBoundingClientRect();
            return { shown: true, count: vis.length, inTabs: !!t.closest('.er-tabs'), inTop: !!t.closest('.exam-topbar'), tr: [tr.left, tr.top, tr.right, tr.bottom].map(Math.round), tabs: [sr.left, sr.top, sr.right, sr.bottom].map(Math.round), top: [br.top, br.bottom].map(Math.round), frameTop: Math.round(fr.top) };
          });
          if (mode === 'none') { assert.equal(r.shown, false, `${w} none: no toggle ${JSON.stringify(r)}`); continue; }
          assert.equal(r.count, 1, `${w} ${mode}: exactly one toggle ${JSON.stringify(r)}`);
          if (mode === 'focus') assert.ok(r.inTabs && r.tr[1] >= r.tabs[1] - 1 && r.tr[3] <= r.tabs[3] + 1, `${w} focus: toggle sits in the ribbon tab row ${JSON.stringify(r)}`);
          else assert.ok(r.inTop && r.tr[1] >= r.top[0] && r.tr[3] <= r.top[1], `${w} basic: toggle sits in the top bar (no ribbon) ${JSON.stringify(r)}`);
          await shot(page, `F155-${engine.name()}-${w}-${mode}`);
        }
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F147: 창이 좁아도 위 막대 단추가 서로 덮지 않는다 — 모자라는 만큼 오른쪽부터 「⋯」로 접힌다(되돌리기·설정·파일·배율은 그대로).
  async headerFoldsWhenNarrow(engine, origin) {
    for (const [w, hgt, screen] of [[853, 533], [968, 700], [1024, 700], [1280, 800], [1280, 800, 'wide'], [1024, 700, 'wide']]) {
      const { browser, page, errors } = await open(engine, origin, { width: w, height: hgt });
      try {
        if (screen) await page.evaluate(sc => document.documentElement.setAttribute('data-screen', sc), screen);
        await page.waitForTimeout(500);
        const ov = await headerOverlaps(page);
        assert.deepEqual(ov, [], `${w} ${screen || ''}: header controls overlap`);
        const info = await page.evaluate(() => ({ folded: +document.querySelector('.toolbar-document').dataset.hdrFolded, more: !document.querySelector('[data-hdr-more]').hidden || !!document.getElementById('app-more-btn')?.getClientRects().length, undo: !!document.querySelector('#undo-btn')?.getClientRects().length, zoom: !!document.querySelector('#zoom-readout').getClientRects().length }));
        // 12-11: 머리줄 간격 정리(g3)로 968에서는 단추가 다 들어가 접을 것이 없을 수 있다 — 겹침 없음(위)이면 충분. 853에서는 여전히 접혀야 한다.
        // 1.8.0(A10·A12·A14·A07·A08·A13·A17): 머리줄 공통 단추를 뺀 뒤로는 853에서도 다 들어갈 수 있다 — 겹침 없음(위)이 기준.
        assert.ok(info.zoom, `${w}: zoom chip stays`);
        if (info.folded) {
          // 1.8.0(A15·A02): 하네스 끔이면 넘친 단추는 오른쪽 끝 공통 「⋯」 하나에 담긴다.
          const merged = await page.locator('#app-more-btn').count() > 0;
          await page.locator(merged ? '#app-more-btn' : '#header-more-btn').click();
          const items = await page.locator(merged ? '#app-more-list .hdr-more-item:not([data-common])' : '#header-more-list [role^="menuitem"]').count();
          assert.ok(items >= info.folded, `${w}: menu lists the folded buttons (${items}/${info.folded})`);
          await shot(page, `F147-${engine.name()}-${w}x${hgt}${screen ? '-' + screen : ''}-open`);
          await page.keyboard.press('Escape');
        }
        await shot(page, `F147-${engine.name()}-${w}x${hgt}${screen ? '-' + screen : ''}`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F101·F102: 속성 패널을 끝까지 넓히거나 줄여도(왼쪽 칸도 끝까지) 위 막대가 겹치지 않고, 패널은 정해진 폭을 넘나들지 않는다.
  async panelLimitsKeepHeader(engine, origin) {
    for (const [w, hgt] of [[1024, 700], [1280, 800]]) {
      const { browser, page, errors } = await open(engine, origin, { width: w, height: hgt });
      try {
        const rightW = () => page.evaluate(() => Math.round(document.querySelector('.panel-right').getBoundingClientRect().width));
        const leftW = () => page.evaluate(() => Math.round(document.querySelector('.panel-left').getBoundingClientRect().width));
        // 1.8.0 개편: Pro image는 왼쪽 칸이 없다(폭 0·손잡이 없음) — 손잡이가 있을 때만 끈다.
        const hasLeft = await page.locator('.shell-left-grip:not([hidden])').count() > 0 && await page.locator('.shell-left-grip:not([hidden])').first().isVisible();
        if (hasLeft) await dragEdge(page, '.shell-left-grip:not([hidden])', 400);
        const lw = await leftW();
        await dragEdge(page, '#inspector-resize', -600);
        const rw = await rightW();
        assert.ok(rw <= 480 && w - lw - rw >= 380 - 1, `${w}: center keeps 380px (left ${lw}, right ${rw})`);
        if (w === 1024) assert.ok(lw === 320 ? rw <= 324 : true, `${w}: right max with left ${lw} is ${rw}`);
        assert.deepEqual(await headerOverlaps(page), [], `${w}: header overlap with widest panels (left ${lw}, right ${rw})`);
        await shot(page, `F101-${engine.name()}-${w}x${hgt}-wide`);
        if (hasLeft) await dragEdge(page, '.shell-left-grip:not([hidden])', -600);
        await dragEdge(page, '#inspector-resize', 900);
        const rmin = await rightW();
        assert.equal(rmin, 212, `${w}: narrowest right panel is 212 (got ${rmin})`);
        assert.deepEqual(await headerOverlaps(page), [], `${w}: header overlap with narrowest right panel`);
        await shot(page, `F102-${engine.name()}-${w}x${hgt}-narrow`);
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    }
  },
  // F181·F186: 1024×700에서 미리보기가 결과를 덮지 않고 나란히(찾기 칸은 아이콘 줄), 「전체」 탭 카드는 큰 그림 타일.
  async libraryTabletSideBySide(engine, origin) {
    const { browser, page, ui, errors } = await libraryFixture(engine, origin, { width: 1024, height: 700 });
    try {
      await ui.locator('[data-result-id]').first().waitFor();
      await page.waitForTimeout(700);
      // 1.8.0 개편(태그 41·23): 1024에서도 찾기 칸 200 · 가운데 · 미리보기 260이 나란히(접기 단추 없음).
      assert.equal(await page.evaluate(() => document.querySelector('.unilib').classList.contains('folders-collapsed')), false, 'search pane starts open at 1024');
      const r = await page.evaluate(() => {
        const q = s => document.querySelector(s), box = e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
        // 12-11 A5: 정렬 단추는 뺐다(검색어 있으면 정확도순·없으면 최신순 저절로) — 단추가 없어야 한다.
        const sortButtons = document.querySelectorAll('[data-unilib-sort], .unilib-sort').length;
        const card = q('.unilib-result-card'), thumb = card?.querySelector('.unilib-thumb');
        return { tab: q('.unilib').dataset.activeTab, collapsed: q('.unilib').classList.contains('folders-collapsed'), folders: box(q('.unilib-folders')), results: box(q('.unilib-results')), preview: box(q('.unilib-preview')), sortButtons, card: card && box(card), thumb: thumb && box(thumb) };
      });
      assert.ok(!r.collapsed && r.folders[2] - r.folders[0] === 200, `search pane stays 200px wide at 1024 ${JSON.stringify(r)}`);
      assert.ok(r.folders[2] <= r.results[0] + 1, `search pane does not cover results ${JSON.stringify(r)}`);
      assert.equal(r.preview[2] - r.preview[0], 260, `preview pane is 260px at 1024 ${JSON.stringify(r)}`);
      assert.ok(r.results[2] <= r.preview[0] + 1, `preview does not cover results ${JSON.stringify(r)}`);
      assert.equal(r.sortButtons, 0, 'sort buttons removed — order follows the query (score) or recency');
      assert.ok(r.preview[2] <= 1024 + 1, 'preview inside window');
      if (r.tab === 'all' || r.tab === 'question') { const cw = r.card[2] - r.card[0], tw = r.thumb[2] - r.thumb[0]; assert.ok(tw / cw > 0.8, `thumbnail uses most of the card width ${JSON.stringify(r)}`); }
      await shot(page, `F181-${engine.name()}-1024x700`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
  // F094: 내보내기 「영역 지정」·「미리보기」도 자르기 상자와 같은 부품 — 손잡이 8개, 방향키 이동, Esc 한 번=영역만 버림·두 번=나가기,
  //       크기 글을 눌러 숫자로 입력, 막대 주 단추는 글자(「이 영역 내보내기」·「이 영역 미리보기」).
  async areaCaptureIsCropBox(engine, origin) {
    const { browser, page, errors } = await open(engine, origin, { width: 1280, height: 800 });
    try {
      await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); state.update(s => { s.objects = [{ id: 'area-rect', type: 'rect', x: -20, y: -12, w: 40, h: 24, layerId: 1, order: 0, rotation: 0 }]; }); });
      const ensureOpen = async (buttonId, label) => {
        await page.evaluate(() => { document.querySelector('#image-export')?.click?.(); });
        await page.locator('#export-overlay').waitFor({ state: 'visible' });
        await page.locator(buttonId).click();
        await page.locator('.capture-overlay').waitFor();
        assert.equal(await page.locator('.capture-overlay .crop-region').count(), 1, 'uses the crop-region part');
        assert.equal(await page.locator('.capture-overlay [data-crop-handle]').count(), 8, 'eight handles exist');
        const box = await page.locator('#canvas').boundingBox();
        await page.mouse.move(box.x + box.width * .3, box.y + box.height * .3); await page.mouse.down();
        await page.mouse.move(box.x + box.width * .6, box.y + box.height * .6, { steps: 6 }); await page.mouse.up();
        const primary = page.locator('#capture-confirm');
        await primary.waitFor();
        assert.match(await primary.textContent(), new RegExp(label), 'primary button has text');
        assert.equal(await page.locator('.capture-overlay .crop-region-btn').count(), 2, 'bar = primary + cancel only');
        // 방향키 이동
        const before = await page.locator('.capture-overlay .crop-region-size-text').textContent();
        const outline = () => page.evaluate(() => document.querySelector('.capture-overlay .crop-region-outline').getAttribute('d'));
        const d0 = await outline(); await page.keyboard.press('ArrowRight'); assert.notEqual(await outline(), d0, 'arrow key moves the region');
        // 크기 글을 눌러 숫자 입력
        await page.locator('.capture-overlay .crop-region-size').click();
        const w = page.locator('.capture-overlay .capture-size-input').first(); await w.fill('25'); await w.press('Enter');
        const after = await page.locator('.capture-overlay .crop-region-size-text').textContent();
        assert.ok(parseFloat(after) === 25, `typed width applied: ${before} -> ${after}`);
        await shot(page, `F094-${engine.name()}-${buttonId.slice(1)}`);
        // Esc 한 번 = 영역만 버림, 두 번 = 나가기
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.capture-overlay').count(), 1, 'first Esc keeps the capture screen');
        assert.equal(await page.locator('#capture-confirm').isVisible(), false, 'first Esc drops only the region');
        await page.keyboard.press('Escape');
        await page.locator('.capture-overlay').waitFor({ state: 'detached' });
        await page.locator('#export-overlay').waitFor({ state: 'visible' });
        await page.keyboard.press('Escape').catch(() => {});
        await page.evaluate(() => { document.querySelector('#export-overlay').hidden = true; });
      };
      await ensureOpen('#export-area', '이 영역 내보내기');
      await ensureOpen('#export-preview', '이 영역 미리보기');
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
  // F156(12-11 개편): 「문서의 그림」 칸을 접어 둔 채 「한글에 넣기」 위치 고르기에 들어가도 위치 확인 줄이 보이고 접기 단추가 가리지 않는다.
  async hwpPlacingToggleClear(engine, origin) {
    const { browser, page, errors } = await open(engine, origin, { width: 1024, height: 700, query: '?mode=pro&mobile=0&exam=0' });
    try {
      await page.evaluate(() => { document.querySelector('#rhwp-exam-workspace').classList.add('exam-figs-collapsed'); });
      await page.evaluate(async () => { const { state } = await import('/js/state.js?v=1.7.0-four-session-integration'); state.update(s => { s.objects = [{ id: 'pl-line', type: 'line', p1: { x: -15, y: -10 }, p2: { x: 15, y: 10 }, layerId: 1, order: 0, rotation: 0, strokeWidth: .3, strokeLevel: 0, lineMode: 'solid', arrowHead: 'none' }]; s.selectedIds = []; }); });
      await h.crop(page);
      const dialog = page.locator('[data-dialog-purpose="hwp"]');
      await Promise.race([dialog.waitFor({ timeout: 20000 }), page.locator('.exam-placement:not([hidden])').waitFor({ timeout: 20000 })]).catch(() => {});
      if (await dialog.isVisible()) { await page.waitForTimeout(400); await page.keyboard.press('Enter'); }
      await page.locator('#rhwp-exam-workspace[data-placing]').waitFor({ state: 'attached', timeout: 30000 });
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => {
        const t = document.querySelector('#rhwp-exam-workspace .er-tabs [data-exam-figs-toggle]').getBoundingClientRect(), n = document.querySelector('#rhwp-exam-workspace .exam-placement').getBoundingClientRect();
        const hit = document.elementFromPoint(n.left + 8, n.top + n.height / 2);
        return { t: [t.left, t.right].map(Math.round), n: [n.left, n.right, n.width].map(Math.round), hitIsToggle: !!hit?.closest('[data-exam-figs-toggle]') };
      });
      assert.ok(r.n[2] > 0 && !r.hitIsToggle, `placement bar shows with the figures pane folded and the toggle does not cover it ${JSON.stringify(r)}`);
      await shot(page, `F156-${engine.name()}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
};

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE))
    for (const [name, fn] of Object.entries(scenes)) {
      if (only && !only.includes(name)) continue;
      await fn(engine, origin); console.log(engine.name() + ' ' + name + ' passed');
    }
}))().catch(e => { console.error(e); process.exitCode = 1; });
