// F014: 글자 단축키가 ⌥·⇧를 거르지 않아 ⌥K 잠금, ⌥⇧F 삼각형 뒤집기, ⇧S·⇧R 등이 도구를 켜던 것.
// 도구 키는 정해진 ⇧ 짝(⇧A·⇧E·⇧T·⇧C·⇧V·⇧G·⇧L)만 받고, F·K·G는 ⌥가 눌리면 듣지 않는다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const flow = require('./helpers/teacher-flow.cjs');
const { withServer } = require('./helpers/rhwp-exam.cjs');

const st = page => page.evaluate(async () => {
  const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
  const { state } = await import(stateUrl); const s = state.get();
  return { tool: s.activeTool, locked: s.objects.map(o => !!o.locked), flip: s.objects.map(o => !!o.flipY), groups: s.objects.map(o => o.groupId || '') };
});
const key = (page, code, k, mods) => page.evaluate(({ code, k, mods }) => {
  const init = { code, key: k, altKey: !!mods.alt, shiftKey: !!mods.shift, bubbles: true, cancelable: true };
  document.getElementById('canvas').dispatchEvent(new KeyboardEvent('keydown', init));
  document.getElementById('canvas').dispatchEvent(new KeyboardEvent('keyup', init));
}, { code, k, mods });

async function run(engineName, engine, origin) {
  const app = await flow.openApp(engine, origin, { ai: false });
  const { page } = app;
  const bad = [];
  try {
    await page.evaluate(async () => {
      const stateUrl = performance.getEntriesByType('resource').map(e => e.name).find(n => /\/state\.js(\?|$)/.test(n));
      const { state } = await import(stateUrl);
      state.update(s => {
        const base = { strokeLevel: 0, strokeWidth: 0.2, fillNone: true, layerId: s.activeLayerId, rotation: 0 };
        s.objects = [{ id: 'a', type: 'triangle', x: 0, y: 0, w: 10, h: 10, ...base }, { id: 'b', type: 'rect', x: 20, y: 0, w: 10, h: 10, ...base }];
        s.selectedIds = ['a', 'b']; s.activeTool = 'V';
      });
    });
    await page.locator('#canvas').focus();
    await key(page, 'KeyK', '˚', { alt: true });
    if ((await st(page)).locked.some(Boolean)) bad.push('⌥K가 잠금');
    await key(page, 'KeyF', 'Ï', { alt: true, shift: true });
    if ((await st(page)).flip.some(Boolean)) bad.push('⌥⇧F가 삼각형 뒤집기');
    await key(page, 'KeyG', 'Ó', { alt: true, shift: true });
    if ((await st(page)).groups.some(Boolean)) bad.push('⌥⇧G가 묶기');
    for (const [code, k] of [['KeyS', 'S'], ['KeyR', 'R'], ['KeyO', 'O'], ['KeyY', 'Y'], ['KeyP', 'P'], ['KeyN', 'N']]) {
      await key(page, code, k, { shift: true });
      const tool = (await st(page)).tool;
      if (tool !== 'V') { bad.push(`⇧${k}가 도구 ${tool}을 켬`); await page.evaluate(() => document.querySelector('[data-tool="V"]')?.click()); }
    }
    // E01에서 ⇧L은 직선과 같은 도구를 쓰는 화살표로 지정됐다.
    await key(page, 'KeyL', 'L', { shift: true });
    assert.equal((await st(page)).tool, 'L');
    assert.equal(await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(e => /\/tools\.js(\?|$)/.test(e.name)).name;
      return (await import(url)).getActiveSymbolId();
    }), 'arrowline');
    await key(page, 'KeyE', 'E', { shift: true });
    if ((await st(page)).tool !== 'ERASE') bad.push(`⇧E 지우개가 안 켜짐 (${(await st(page)).tool})`);

    assert.deepEqual(bad, [], `${engineName}: ${bad.join(' / ')}`);
    assert.deepEqual(app.errors, [], `${engineName}: 페이지 오류`);
    console.log(`PASS ${engineName} letter key modifiers`);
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
