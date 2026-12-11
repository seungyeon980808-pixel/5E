// 1.7.3 밤샘 low12 갈래: 화면 글자·배치 낮음 항목 재현 검사(F043·F105·F109·F110·F111·F146·F149).
// 장면마다 함수 하나. 고치기 전 코드에서는 실패해야 한다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const only = process.env.LOW12_ONLY ? process.env.LOW12_ONLY.split(',') : null;

async function open(engine, origin, { width = 1024, height = 700 } = {}) {
  const browser = await engine.launch();
  const page = await (await browser.newContext({ viewport: { width, height } })).newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href); await h.ready(page);
  await h.declineRecovery(page, { quietMs: 500 }).catch(() => {});
  const rt = h.runtime(page);
  return { browser, page, errors, mod: name => new URL(`${rt.moduleBase}${name}${rt.moduleQuery}`, origin).href };
}
const run = (page, fn, arg) => page.evaluate(([src, arg]) => (new Function('arg', `return (${src})(arg)`))(arg), [fn.toString(), arg]);
const rect0 = (id, x) => ({ id, type: 'rect', x, y: 0, w: 20, h: 20, rotation: 0, strokeLevel: 0, strokeWidth: 0.35, layerId: 1, order: 0 });
async function scene(page, mod, objs) {
  await run(page, async ([m, objs]) => (await import(m)).state.update(s => {
    s.objects = objs; s.selectedIds = []; s.groups = []; s.artboard = { w: 100, h: 70 }; s.undoStack = []; s.redoStack = [];
    s.activeTool = 'V'; s.viewBox = { x: -10, y: -10, w: 110, h: 75 };
    s.layers = [1, 2, 3].map(id => ({ id, name: `레이어 ${id}`, visible: true })); s.activeLayerId = 1;
  }), [mod('state.js'), objs]);
}

const scenes = {
  // 실행 취소 / 다시 실행: 앱 전체 한 이름
  async F043(engine, origin) {
    const { browser, page, errors } = await open(engine, origin, { width: 1440, height: 800 });
    try {
      const t = await page.evaluate(() => [document.querySelector('#undo-btn').title, document.querySelector('#undo-btn').getAttribute('aria-label'), document.querySelector('#redo-btn').getAttribute('aria-label')]);
      assert.ok(/^실행 취소 \(/.test(t[0]) && t[1] === '실행 취소' && t[2] === '다시 실행', `undo/redo 이름 ${JSON.stringify(t)}`);
      assert.deepEqual(errors, []);
    } finally { await browser.close(); }
  },
  // 단축키 늘 보이기: 키 표가 이름 잘림에 가려지지 않는다
  async F105(engine, origin) {
    const { browser, page } = await open(engine, origin);
    try {
      // 1.8.0(A12): 켜는 곳은 설정 › 일반 하나 — 같은 값(shortcut-hints.js)을 바로 켠다.
      await page.evaluate(async () => { const m = await import('/js/shortcut-hints.js?v=1.7.0-four-session-integration'); m.setShortcutsAlwaysShown(true); }); await page.waitForTimeout(300);
      const bad = await page.evaluate(() => [...document.querySelectorAll('#tool-list .tool-btn > .ui-tool-name')].filter(n => n.getClientRects().length).flatMap(n => {
        const b = n.closest('.tool-btn').getBoundingClientRect(), k = n.querySelector('.ui-tool-key'), l = n.querySelector('.ui-tool-label');
        const out = [];
        if (k) { const r = k.getBoundingClientRect(); if (r.left < b.left - 1 || r.right > b.right + 1) out.push(`키 밖 ${l?.textContent}`); }
        if (l && l.scrollWidth > l.clientWidth + 1) out.push(`이름 잘림 ${l.textContent}`);
        return out;
      }));
      assert.deepEqual(bad, [], '키 표는 단추 안, 이름은 잘리지 않는다');
    } finally { await browser.close(); }
  },
  // 격자 상자가 오른쪽 속성 칸·눈금자를 덮지 않는다.
  // 1.8.0 개편(태그 8): 머리줄 격자 단추·떠 있는 진하기/간격 상자는 뺐다 — 격자는 ⌘'(설정 › image › 캔버스 스위치와 같은 함수),
  // 진하기·간격은 설정 창 안. 그래서 캔버스 위에 뜨는 상자 자체가 없고, 켜도 속성 칸·눈금자는 그대로여야 한다.
  async F110(engine, origin) {
    const { browser, page } = await open(engine, origin);
    try {
      const box = () => page.evaluate(() => { const p = document.querySelector('#panel-right').getBoundingClientRect(), ruler = document.querySelector('.ruler-top, #ruler-top, .ruler-h'); return { panel: [Math.round(p.left), Math.round(p.width)], ruler: ruler ? Math.round(ruler.getBoundingClientRect().bottom) : 0, popups: ['#grid-detail', '#grid-btn'].filter(s => document.querySelector(s)).length }; });
      const before = await box();
      await page.locator('#canvas').focus();
      const on0 = await page.evaluate(() => window.fiveEImageView.gridOn());
      await page.keyboard.press("Meta+Quote"); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => window.fiveEImageView.gridOn()), !on0, "⌘'로 격자가 바뀐다");
      assert.deepEqual(await box(), before, '격자를 켜도 속성 칸·눈금자가 그대로, 뜨는 상자 없음');
      assert.equal(before.popups, 0);
    } finally { await browser.close(); }
  },
  // 백업 창: 낮은 창에서도 저장·취소 단추가 처음부터 보임
  async F149(engine, origin) {
    const { browser, page } = await open(engine, origin, { width: 1024, height: 610 });
    try {
      await page.evaluate(() => window.fiveESettingsAction('backup')); await page.waitForTimeout(300);
      const r = await page.evaluate(() => { const ok = document.querySelector('#sx-ok').getBoundingClientRect(), no = document.querySelector('#sx-cancel').getBoundingClientRect(); return { okBottom: ok.bottom, cancelBottom: no.bottom, vh: innerHeight }; });
      assert.ok(r.okBottom <= r.vh && r.cancelBottom <= r.vh, `저장·취소 단추가 창 밖 ${JSON.stringify(r)}`);
    } finally { await browser.close(); }
  },
  // 지연 자르기: 속성 칸을 접어도 확정 키가 아래 안내줄에 늘 보인다
  async F109(engine, origin) {
    const { browser, page, mod } = await open(engine, origin, { width: 1024, height: 800 });
    try {
      await scene(page, mod, [rect0('r1', 0)]);
      await page.locator('#canvas').focus(); await page.keyboard.press('ControlOrMeta+e');
      await page.locator('#cut-mode-tabs [data-cut-mode=box]').click();
      await page.locator('#drawer-right-toggle').click(); await page.waitForTimeout(400);
      // 1.8.0 개편: Pro는 왼쪽 안내줄이 없어 도구 줄 위 확정 칩으로 본다(Lite는 아래 안내줄 그대로)
      const c = page.locator('#image-dock .dock-confirm');
      assert.equal(await c.isVisible(), true, '확정 키 칩이 보인다');
      assert.match(await c.textContent(), /(Enter|↩).*자르기 확정/);
    } finally { await browser.close(); }
  },
  // 아래 안내줄이 1280에서도 말줄임 없이 읽힌다(지우개·자르기)
  async F111(engine, origin) {
    const { browser, page, mod } = await open(engine, origin, { width: 1280, height: 800 });
    try {
      await scene(page, mod, [rect0('r1', 0)]);
      for (const key of ['e', 'Shift+e']) {
        await run(page, async ([m]) => (await import(m)).state.update(s => { s.selectedIds = ['r1']; }), [mod('state.js')]);
        await page.locator('#canvas').focus(); await page.keyboard.press(key); await page.waitForTimeout(300);
        const r = await page.evaluate(() => { const a = document.querySelector('#tool-hint .tool-hint-action'); return [a.textContent, a.scrollWidth, a.clientWidth, a.title]; });
        assert.ok(r[1] <= r[2] + 1, `안내가 잘림 ${JSON.stringify(r)}`);
        assert.ok(r[3].length >= r[0].length, '전문이 말풍선에 있다');
      }
    } finally { await browser.close(); }
  },
  // 5E_hwp 인쇄: 구역마다 제 용지 크기
  async F146(engine, origin) {
    const { browser, page } = await open(engine, origin, { width: 1440, height: 900 });
    try {
      const sizes = [[210, 297], [297, 210], [257, 364]], hu = sizes.map(([w, hh]) => [w / 25.4 * 7200, hh / 25.4 * 7200]);
      const modUrl = new URL(`${h.runtime(page).moduleBase}rhwp-exam-modes.js${h.runtime(page).moduleQuery}`, origin).href;
      const html = await page.evaluate(async ({ sizes, hu, modUrl }) => {
        const { printNativePages } = await import(modUrl);
        const d = { pageCount: () => sizes.length, getPageInfo: i => JSON.stringify({ sectionIndex: i }),
          getPageDef: sec => JSON.stringify({ width: hu[sec][0], height: hu[sec][1] }),
          renderPageSvg: i => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${sizes[i][0]} ${sizes[i][1]}"><rect width="10" height="10"/></svg>` };
        new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n.tagName === 'IFRAME') try { n.contentWindow.print = () => {}; } catch (e) {} }).observe(document.body, { childList: true });
        await printNativePages({ wasm: { borrowDocumentHandle: () => d } }, { message() {} }, true);
        const fr = [...document.querySelectorAll('body > iframe')].pop();
        return { css: fr.contentDocument.querySelector('style').textContent, classes: [...fr.contentDocument.querySelectorAll('.p')].map(p => p.className) };
      }, { sizes, hu, modUrl });
      assert.match(html.css, /@page paper1\{size:297\.0mm 210\.0mm/, '가로 구역 용지 규칙');
      assert.match(html.css, /@page paper2\{size:257\.0mm 364\.0mm/, 'B4 구역 용지 규칙');
      assert.equal(new Set(html.classes).size, 3, '쪽마다 제 용지 이름');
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
