const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

async function scenario(origin) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1512, height: 945 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    const tool = () => page.evaluate(async () => (await import('/js/state.js?v=1.7.0-four-session-integration')).state.get().activeTool);

    const dockBox = await page.locator('#image-dock').boundingBox();
    const canvas = await page.locator('#ruler-container').boundingBox();
    assert.ok(dockBox.width > dockBox.height);
    assert.ok(Math.abs(dockBox.x+dockBox.width/2-canvas.x-canvas.width/2)<20);
    assert.ok(dockBox.y>canvas.y+canvas.height*.7);
    // 4. 모든 도구 대조: DOCK_GROUPS + DOCK_MORE에 왼쪽 칸 도구가 모두 있다
    const coverage = await page.evaluate(async () => {
      const { DOCK_GROUPS, DOCK_MORE } = await import('/js/image-dock.js?v=1.8.0-1211');
      const covered = new Set([...DOCK_GROUPS.filter(Boolean).flatMap(g => g[2].map(i => i[0])), ...DOCK_MORE.filter(Boolean).map(i => i[0])]
        .flatMap(sel => [...document.querySelectorAll(sel)]));
      const key = el => el.dataset.tool || el.dataset.symbol || el.dataset.lineTool || el.dataset.arrangeCmd || el.id;
      const coveredKeys = new Set([...covered].map(key));
      const all = [...document.querySelectorAll('#tool-list .tool-btn:not(.is-group), #tool-list .tool-chooser-opt')];
      return { groups: document.querySelectorAll('#image-dock .dock-face').length, missing: [...new Set(all.map(key))].filter(k => !coveredKeys.has(k)) };
    });
    assert.ok(coverage.groups >= 6, `묶음 6개 이상: ${coverage.groups}`);
    assert.deepEqual(coverage.missing, [], `빠진 도구 없음`);

    // 5. 도구 선택 동작: 묶음 ◢ → 메뉴 → 도구 선택 → 활성화
    await page.locator('.dock-group[data-dock-group="shape"] .dock-caret').click();
    const menu = page.locator('.dock-menu');
    await menu.waitFor();

    const menuBox = await menu.boundingBox();
    assert.ok(menuBox.y+menuBox.height<=dockBox.y+1);


    await menu.getByRole('menuitem', { name: /타원/ }).click();
    assert.equal(await tool(), 'O');
    assert.match(await page.locator('.dock-face[data-dock-group="shape"]').getAttribute('aria-label'), /^타원/);

    // 도구 직접 클릭
    await page.locator('.dock-face[data-dock-group="select"]').click();
    assert.equal(await tool(), 'V');

    // 6. 핵심 셋이 도구 줄 안에 있다
    for (const id of ['object-window-open', 'graph-tool-open', 'ai-image-install-open']) {
      assert.ok(await page.locator(`#image-dock #${id}`).isVisible(), `핵심 셋 ${id} 보임`);
    }

    // 7. 콘솔 오류 없음
    assert.deepEqual(errors, [], `콘솔 오류: ${errors.join(', ')}`);
    console.log('✓ 하단 도구 줄 검증 통과: 배치·라벨·캔버스 위치·도구 대조·메뉴 위치·도구 선택·핵심 셋');
  } finally { await browser.close(); }
}
(async () => h.withServer(async origin => scenario(origin)))().catch(error => { console.error(error); process.exitCode = 1; });
