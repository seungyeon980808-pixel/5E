// 안정화 2차 ⑤: 창이 떠 있거나 초점이 다른 곳에 있을 때 그림(캔버스) 단축키가 새지 않는지.
// F004·F074·F090 ⇧⌘O 겹침 / F072 오브젝트 창 / F076 라이브러리 / F005·F087·F088·F142 ⌥P / F075 클립보드 띠 글자.
const assert = require('node:assert/strict');

const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');

const Mod = 'Meta';
const vis = (page, sel) => page.evaluate(s => [...document.querySelectorAll(s)].some(n => !n.hidden && n.getClientRects().length > 0), sel);
const snap = page => page.evaluate(async () => {
  const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
  const { state } = await import(stateUrl); const s = state.get();
  const shown = sel => [...document.querySelectorAll(sel)].some(n => !n.hidden && n.getClientRects().length > 0);
  return {
    tool: s.activeTool, objects: s.objects.length, undo: s.undoStack.length, selected: s.selectedIds.length,
    xs: s.objects.map(o => Math.round((o.x ?? o.x1 ?? 0) * 100)).join(','),
    fileMenu: shown('#file-menu-list'), library: shown('.unified-library-overlay'), ai: shown('#ai-image-panel'),
    exportDlg: shown('#export-overlay'), graph: shown('#graph-modal-overlay'),
    otherModals: [...document.querySelectorAll('.modal-overlay:not([hidden])')].filter(n => n.getClientRects().length > 0).map(n => n.id || n.className),
  };
});
async function closeAll(page) {
  for (let i = 0; i < 8; i++) {
    const open = await page.evaluate(() => [...document.querySelectorAll('.modal-overlay:not([hidden]), .ow-back:not([hidden]), .unified-library-overlay:not([hidden]), #file-menu-list:not([hidden])')].some(n => n.getClientRects().length > 0) || document.querySelector('.cbs.show'));
    if (!open) return;
    await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  }
}
async function drawRects(page) {
  const box = await page.locator('#canvas').boundingBox();
  for (const [dx, dy] of [[-260, -160], [-40, -160], [180, -160]]) {
    await page.keyboard.press('KeyS');
    const x = box.x + box.width / 2 + dx, y = box.y + box.height / 2 + dy;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 120, y + 90, { steps: 4 }); await page.mouse.up();
  }
  await page.keyboard.press('KeyV');
  await page.keyboard.press(`${Mod}+KeyA`);
}
const altP = (page, key) => page.evaluate(k => {
  const target = document.activeElement || document.body;
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: 'KeyP', altKey: true, bubbles: true, cancelable: true }));
}, key);

async function run(engineName, engine, origin) {
  const app = await flow.openApp(engine, origin, { ai: false });
  const { page } = app;
  try {
    await drawRects(page);
    const base = await snap(page);
    assert.equal(base.objects, 3, '도형 셋');

    // ⇧⌘O는 메뉴 표기대로 「이미지 불러오기(한 페이지에)」 — 파일 고르기가 뜨고 오브젝트 창은 열리지 않는다.
    await page.locator('#canvas').focus();
    const chooser = page.waitForEvent('filechooser', { timeout: 3000 }).then(() => true, () => false);
    await page.keyboard.press(`${Mod}+Shift+KeyO`);
    const leaks = [];
    if (!(await chooser)) leaks.push('⇧⌘O: 한 페이지에 넣기 파일 고르기가 안 뜸');
    if (await vis(page, '.ow-back')) leaks.push('⇧⌘O: 오브젝트 창이 열림');
    await closeAll(page);

    // 맥 자판의 ⌥P는 key가 「π」로 온다 — 자판 자리(code)로 받아야 한다.
    await page.locator('#canvas').focus();
    await altP(page, 'π');
    if (!(await vis(page, '#export-overlay'))) leaks.push('맥 ⌥P(π): 내보내기 창이 안 열림');
    await closeAll(page);

    // 오브젝트 창이 떠 있으면 뒤 그림 단축키가 먹지 않는다.
    for (const key of ['KeyE', 'Delete', `${Mod}+KeyZ`, 'ArrowRight', 'Alt+KeyF', 'Alt+KeyC', 'Alt+KeyL', 'Alt+KeyI', 'Alt+KeyP', `${Mod}+KeyF`, 'KeyF', `${Mod}+KeyO`]) { // ⌘K는 앱 공통 찾기(12-11 A09) — 어느 창 위에서도 열리는 게 맞아 뺐다
      await closeAll(page);
      await page.locator('#canvas').focus();
      await page.keyboard.press(`${Mod}+KeyA`);
      await page.keyboard.press(`${Mod}+KeyF`); // 12-11 A03: 오브젝트 창은 ⌘F 하나(옛 ⌥O 뺌)
      await page.locator('.ow-back:not([hidden])').waitFor();
      await page.evaluate(() => document.activeElement?.blur());
      const before = await snap(page);
      const chooserOpened = page.waitForEvent('filechooser', { timeout: 600 }).then(() => true, () => false);
      await page.keyboard.press(key); await page.waitForTimeout(300);
      const after = await snap(page);
      const changed = Object.keys(after).filter(k => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
      if (await chooserOpened) changed.push('filechooser');
      if (!(await vis(page, '.ow-back'))) changed.push('objectWindowClosed');
      if (changed.length) leaks.push(`오브젝트 창 + ${key}: ${changed.join(',')}`);
    }
    await closeAll(page);

    // 라이브러리가 떠 있으면 아래 줄 기능 키·⌥P가 뒤에 창을 열지 않는다.
    await page.locator('#canvas').focus();
    await page.keyboard.press(`${Mod}+Alt+KeyL`); // 12-11 A20: 라이브러리는 ⌥⌘L 하나(옛 ⌥L 뺌)
    await page.locator('.unified-library-overlay:not([hidden])').waitFor();
    for (const key of ['Alt+KeyO', 'Alt+KeyI', 'Alt+KeyG', 'Alt+KeyP', `${Mod}+Shift+KeyO`, `${Mod}+Shift+KeyI`]) {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press(key); await page.waitForTimeout(300);
      const s = await snap(page);
      if (await vis(page, '.ow-back')) leaks.push(`라이브러리 + ${key}: 오브젝트 창`);
      if (s.exportDlg) leaks.push(`라이브러리 + ${key}: 내보내기`);
      if (s.ai) leaks.push(`라이브러리 + ${key}: AI 창`);
      if (s.graph) leaks.push(`라이브러리 + ${key}: 그래프`);
      if (!s.library) { leaks.push(`라이브러리 + ${key}: 라이브러리가 닫힘`); break; }
    }
    await closeAll(page);

    // ⌥P: 다른 창(도구 기본값·설정 등)이 떠 있으면 내보내기 창을 그 뒤에 열지 않는다.
    await page.locator('#canvas').focus();
    await page.evaluate(() => window.fiveECommon?.run('settings') /* 1.8.0: 머리줄 설정 메뉴(도구 기본값 줄)는 빠짐 — 설정 창으로 */);
    await page.waitForTimeout(300);
    if ((await snap(page)).otherModals.length) {
      await altP(page, 'p'); await page.waitForTimeout(200);
      if (await vis(page, '#export-overlay')) leaks.push('도구 기본값 + ⌥P: 내보내기 창');
    } else leaks.push('도구 기본값 창이 열리지 않음(검사 준비 실패)');
    await closeAll(page);

    // 클립보드 띠에서 글자를 치면 검색칸으로만 간다 — 같은 글자가 그림 단축키로 실행되지 않는다.
    await page.locator('#canvas').focus();
    await page.keyboard.press('Alt+KeyV');
    await page.waitForFunction(() => document.querySelector('.cbs')?.classList.contains('show'));
    await page.waitForTimeout(300);
    const toolBefore = (await snap(page)).tool;
    await page.keyboard.press('KeyT'); await page.waitForTimeout(150);
    await page.keyboard.press('KeyF'); await page.waitForTimeout(300);
    const after = await snap(page);
    if (after.tool !== toolBefore) leaks.push(`클립보드 띠 + T: 도구 ${toolBefore}→${after.tool}`);
    if (after.graph) leaks.push('클립보드 띠 + F: 그래프 창');
    const q = await page.evaluate(() => document.querySelector('.cbs-search input')?.value);
    if (q !== 'tf') leaks.push(`클립보드 띠 검색칸 값 ${JSON.stringify(q)}`);
    await closeAll(page);

    assert.deepEqual(leaks, [], `${engineName}: ${leaks.join(' / ')}`);
    assert.deepEqual(app.errors, [], `${engineName}: 페이지 오류`);
    console.log(`PASS ${engineName} canvas shortcut leaks`);
  } finally {
    await app.browser.close();
  }
}

(async () => {
  await withServer(async origin => {
    for (const [name, engine] of [['chromium', chromium], ['webkit', webkit]]) {
      if (process.env.BROWSER_ENGINE && process.env.BROWSER_ENGINE !== name) continue;
      await run(name, engine, origin);
    }
  });
})().catch(error => { console.error(error); process.exitCode = 1; });
