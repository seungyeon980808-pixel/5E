// 1.8.0 개편(시안 개편.html 2절 「image — 확정: 아래 떠 있는 도구 줄」): 떠 있는 도구 줄 · 머리줄 「페이지 ▾」 · 속성 칸 280 + 아래 단추 줄 · 설정 스위치.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

async function scenario(engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1512, height: 945 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    const tool = () => page.evaluate(async () => (await import('/js/state.js?v=1.7.0-four-session-integration')).state.get().activeTool);

    // 틀: 왼쪽 도구 칸·아래 두 줄·머리줄 스냅/격자/기준 좌표/클립보드 단추가 없다. 속성 칸 280.
    const frame = await page.evaluate(() => ({
      left: document.getElementById('panel-left').getClientRects().length,
      bottomTabs: !!document.querySelector('.canvas-bottom-bar'),
      pageTabs: document.getElementById('page-tab-bar').getClientRects().length,
      headerGone: ['#grid-btn', '#auto-snap-btn', '#center-view-btn', '.app-shell-header .clip-hbtn'].filter(s => document.querySelector(s)),
      right: Math.round(document.getElementById('panel-right').getBoundingClientRect().width),
      header: Math.round(document.querySelector('.app-shell-header').getBoundingClientRect().height),
    }));
    assert.deepEqual(frame, { left: 0, bottomTabs: false, pageTabs: 0, headerGone: [], right: 280, header: 44 });

    // 대조표: 왼쪽 칸에 있던 도구 단추가 모두 도구 줄 묶음이나 「⋯」에 있다(라이브러리 단추만 Lite 몫).
    const coverage = await page.evaluate(async () => {
      const { DOCK_GROUPS, DOCK_MORE } = await import('/js/image-dock.js?v=1.8.0-1211');
      const covered = new Set([...DOCK_GROUPS.filter(Boolean).flatMap(g => g[2].map(i => i[0])), ...DOCK_MORE.filter(Boolean).map(i => i[0])]
        .flatMap(sel => [...document.querySelectorAll(sel)]));
      const key = el => el.dataset.tool || el.dataset.symbol || el.dataset.lineTool || el.dataset.arrangeCmd || el.id;
      const coveredKeys = new Set([...covered].map(key));
      const all = [...document.querySelectorAll('#tool-list .tool-btn:not(.is-group), #tool-list .tool-chooser-opt')];
      return { groups: document.querySelectorAll('#image-dock .dock-face').length, missing: [...new Set(all.map(key))].filter(k => !coveredKeys.has(k)) };
    });
    assert.deepEqual(coverage, { groups: 6, missing: [] });

    // 도형 묶음: ◢로 펼치고 고르면 그 도구가 켜지고 단추 얼굴이 된다. 단축키로 바꿔도 얼굴이 따라온다.
    await page.locator('.dock-group[data-dock-group="shape"] .dock-caret').click();
    const menu = page.locator('.dock-menu');
    await menu.waitFor();
    await menu.getByRole('menuitem', { name: /타원/ }).click();
    assert.equal(await tool(), 'O');
    assert.match(await page.locator('.dock-face[data-dock-group="shape"]').getAttribute('aria-label'), /^타원/);
    await page.locator('#canvas').focus();
    await page.keyboard.press('Escape'); await page.keyboard.press('s');
    assert.equal(await tool(), 'RECT');
    assert.match(await page.locator('.dock-face[data-dock-group="shape"]').getAttribute('aria-label'), /^사각형/);
    await page.locator('.dock-face[data-dock-group="select"]').click();
    assert.equal(await tool(), 'V');
    // 핵심 셋이 줄 안에
    for (const id of ['object-window-open', 'graph-tool-open', 'ai-image-install-open']) assert.ok(await page.locator(`#image-dock #${id}`).isVisible(), id);

    // 머리줄 「페이지 ▾」: 새 페이지 → 목록에서 첫 페이지로
    await page.locator('#page-menu-btn').click();
    await page.locator('[data-page-add]').click();
    assert.equal((await page.locator('.page-menu-name').textContent()).trim(), '페이지 2');
    await page.locator('#page-menu-btn').click();
    await page.locator('.page-menu-item', { hasText: '페이지 1' }).click();
    assert.equal((await page.locator('.page-menu-name').textContent()).trim(), '페이지 1');

    // 이미지 객체화 스위치: 끄면 단추가 빠지고 「클립보드에 담기」가 줄을 채운다(막다른 경고 없음)
    assert.ok(await page.locator('#image-objectify-open').isVisible());
    await page.evaluate(() => window.fiveEImageView.setObjectify(false));
    assert.equal(await page.locator('#image-objectify-open').isVisible(), false);
    const put = await page.locator('#image-clip-put').boundingBox();
    assert.ok(put.width > 200, JSON.stringify(put));
    await page.evaluate(() => window.fiveEImageView.setObjectify(true));

    // 1024: 도구 줄이 캔버스 칸 안에 들어간다
    await page.setViewportSize({ width: 1024, height: 700 });
    await page.waitForTimeout(200);
    const fit = await page.evaluate(() => { const d = document.getElementById('image-dock').getBoundingClientRect(), c = document.querySelector('.canvas-wrap').getBoundingClientRect(); return { d: [d.left, d.right, d.height], c: [c.left, c.right] }; });
    assert.ok(fit.d[0] >= fit.c[0] && fit.d[1] <= fit.c[1] && fit.d[2] < 50, JSON.stringify(fit));
    assert.deepEqual(errors, []);
    console.log(engine.name() + ': image dock, page menu, objectify switch, 1024 fit passed');
  } finally { await browser.close(); }
}
(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) await scenario(engine, origin);
}))().catch(error => { console.error(error); process.exitCode = 1; });
