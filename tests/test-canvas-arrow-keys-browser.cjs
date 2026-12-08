// 12-07 시안 5 「캔버스 방향키」: 방향키 조금 옮기기 · ⇧방향키 크게 옮기기 · ⌘↑/⌘↓ 고른 것마다 제 가운데 기준
// 같은 비율 ±5%(⇧⌘ ±20%, 글자는 글자 크기만, 묶음은 하나로, 1초 안 이어 누르기는 되돌리기 한 번) · ⌥↑/⌥↓ 선 굵기 ±0.1 · ⌘←/⌘→ 비움.
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const pw = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const MIME = { '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json' };

async function fixture(t, engine) {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname;
    const file = path.join(root, pathname === '/' ? 'index.html' : decodeURIComponent(pathname));
    fs.readFile(file, (err, data) => { res.writeHead(err ? 404 : 200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' }); res.end(err ? '' : data); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await pw[engine].launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(10000);
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); });
  await page.addInitScript(() => { localStorage.setItem('5e.tutorial.bannerSeen', 'true'); localStorage.setItem('5e.preview:5e.tutorial.bannerSeen', 'true'); });
  await page.goto(`http://127.0.0.1:${server.address().port}/?mode=pro&mobile=0&exam=0`, { waitUntil: 'networkidle' });
  await page.waitForSelector('#rhwp-exam-workspace[data-exam-ready="true"]', { state: 'attached' });
  return { page, errors };
}
async function seed(page, objects, selectedIds, groups = []) {
  await page.evaluate(async ({ objects, selectedIds, groups }) => {
    const { state } = await import('/js/state.js?v=1.7.0-four-session-integration');
    window.__arrowState = state;
    state.update(s => { s.objects = objects; s.groups = groups; s.selectedIds = selectedIds; s.activeTool = 'V'; s.undoStack = []; s.redoStack = []; });
  }, { objects, selectedIds, groups });
  await page.locator('#canvas').hover();
  await page.evaluate(() => document.activeElement?.blur?.());
}
const objs = page => page.evaluate(() => structuredClone(window.__arrowState.get().objects));
const undoCount = page => page.evaluate(() => window.__arrowState.get().undoStack.length);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} ≠ ${b}`);
const center = o => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 });

for (const engine of ['webkit', 'chromium']) {
  test(`${engine}: 캔버스 방향키 — 옮기기·크기·선 굵기`, { timeout: 90000 }, async t => {
    const { page, errors } = await fixture(t, engine);
    const rectA = { id: 'a', type: 'rect', x: 10, y: 10, w: 40, h: 20, strokeWidth: 0.5, layerId: 1 };
    const rectB = { id: 'b', type: 'rect', x: 100, y: 50, w: 20, h: 20, strokeWidth: 0.3, layerId: 1 };
    await seed(page, [rectA, rectB], ['a', 'b']);

    // 방향키 = 0.5, ⇧방향키 = 5(예전 ⌘방향키 양)
    await page.keyboard.press('ArrowRight');
    let o = await objs(page); near(o[0].x, 10.5, '→ 조금 옮기기');
    await page.keyboard.press('Shift+ArrowDown');
    o = await objs(page); near(o[0].y, 15, '⇧↓ 크게 옮기기'); near(o[0].strokeWidth, 0.5, '⇧↓는 더 이상 선 굵기가 아님');

    // ⌘←/⌘→ = 아무것도 안 함
    const before = await objs(page);
    await page.keyboard.press('ControlOrMeta+ArrowLeft'); await page.keyboard.press('ControlOrMeta+ArrowRight');
    assert.deepEqual(await objs(page), before, '⌘←/⌘→는 비어 있다');

    // ⌥↑/⌥↓ = 선 굵기 ±0.1
    await page.keyboard.press('Alt+ArrowUp');
    o = await objs(page); near(o[0].strokeWidth, 0.6, '⌥↑ 선 굵기 +0.1'); near(o[1].strokeWidth, 0.4, '⌥↑ 둘 다');
    await page.keyboard.press('Alt+ArrowDown');
    o = await objs(page); near(o[0].strokeWidth, 0.5, '⌥↓ 선 굵기 -0.1'); near(o[0].x, 10.5, '⌥↓는 옮기지 않는다'); near(o[0].y, 15, '⌥↓는 옮기지 않는다');

    // ⌘↑ = 각자 제 가운데 기준 +5%, 비율 그대로
    const c0 = before.map(center), undo0 = await undoCount(page);
    await page.keyboard.press('ControlOrMeta+ArrowUp');
    o = await objs(page);
    near(o[0].w, 42, '⌘↑ 가로 +5%'); near(o[0].h, 21, '⌘↑ 세로 +5%(비율 고정)'); near(o[1].w, 21, '⌘↑ 둘째도 +5%');
    near(center(o[0]).x, c0[0].x, 'A 가운데 그대로'); near(center(o[0]).y, c0[0].y, 'A 가운데 그대로');
    near(center(o[1]).x, c0[1].x, 'B 가운데 그대로(제 가운데 기준)');
    // 1초 안에 이어 누르면 되돌리기 한 칸
    await page.keyboard.press('ControlOrMeta+ArrowUp');
    await page.keyboard.press('ControlOrMeta+ArrowDown');
    assert.equal(await undoCount(page), undo0 + 1, '이어 누른 크기 조절은 되돌리기 한 번');
    // ⇧⌘↓ = -20%
    const w1 = (await objs(page))[0].w;
    await page.keyboard.press('ControlOrMeta+Shift+ArrowDown');
    near((await objs(page))[0].w, w1 * 0.8, '⇧⌘↓ -20%');
    await page.keyboard.press('ControlOrMeta+z');
    near((await objs(page))[0].w, 40, '⌘Z 한 번이면 크기 조절 전체가 돌아간다');
    // 1초가 지나면 새 되돌리기 칸
    await page.waitForTimeout(1100);
    const undo1 = await undoCount(page);
    await page.keyboard.press('ControlOrMeta+ArrowUp');
    assert.equal(await undoCount(page), undo1 + 1, '1초 뒤에는 새 되돌리기 칸');

    // 묶음(⌘G)은 하나로: 묶음 가운데 기준
    const g1 = { id: 'g1', type: 'rect', x: 0, y: 0, w: 10, h: 10, groupId: 'G', layerId: 1 };
    const g2 = { id: 'g2', type: 'rect', x: 30, y: 0, w: 10, h: 10, groupId: 'G', layerId: 1 };
    await seed(page, [g1, g2], ['g1', 'g2'], [{ id: 'G', memberIds: ['g1', 'g2'] }]);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    o = await objs(page);
    near(o[0].x, -4, '묶음 가운데(20,5) 기준 +20%: 왼쪽 것 x'); near(o[1].x, 32, '오른쪽 것 x'); near(o[0].w, 12, '묶음 안 크기 +20%');

    // 글자: 늘이지 않고 글자 크기만
    const text = { id: 't', type: 'text', x: 50, y: 50, text: '가나다', fontSize: 4, layerId: 1 };
    await seed(page, [text], ['t']);
    await page.keyboard.press('ControlOrMeta+Shift+ArrowUp');
    o = await objs(page);
    near(o[0].fontSize, 4.8, '글자는 글자 크기 +20%');
    assert.equal(o[0].w, undefined, '글자에 w가 생기지 않는다(늘이지 않음)');
    assert.deepEqual(errors, []);
  });
}
