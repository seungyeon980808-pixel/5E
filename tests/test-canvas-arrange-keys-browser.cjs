// 12-08 캔버스 정렬 단축키: W·H 좌우·상하 정렬(첫째로 고른 것 기준), ⇧W·⇧H 등간격(3개 이상),
// ⌃⌥W·⌃⌥H(윈도우 Ctrl+Alt) 간격 줄이기(1mm씩, 0에서 멈춤, 첫째로 고른 것 고정). 누를 때마다 되돌리기 한 번.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

async function scenario(engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href);
    await h.ready(page);
    const { stateUrl } = h.runtime(page);
    const objects = async () => (await h.drawing(page, stateUrl)).objects;
    const at = async id => (await objects()).find(o => o.id === id);
    const undo = async () => (await h.drawing(page, stateUrl)).undo;
    const seed = (list, selected) => page.evaluate(async ({ stateUrl, list, selected }) => {
      const { state } = await import(stateUrl);
      state.update(s => {
        s.objects = list.map((o, i) => ({ layerId: s.activeLayerId, order: i, strokeWidth: 0, strokeLevel: 0, fillLevel: 255, type: 'rect', ...o }));
        s.selectedIds = selected; s.targetedId = null; s.undoStack = []; s.redoStack = [];
      });
    }, { stateUrl, list, selected });
    await page.locator('#canvas').click({ position: { x: 20, y: 20 } });
    const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 0.05, `${msg}: ${a} ≠ ${b}`);

    // 간격 줄이기: b가 첫째(고정), a·c가 b 쪽으로 1mm씩
    const row = [{ id: 'a', x: -20, y: 0, w: 4, h: 4 }, { id: 'b', x: 0, y: 0, w: 4, h: 4 }, { id: 'c', x: 6, y: 0, w: 4, h: 4 }];
    await seed(row, ['b', 'a', 'c']);
    await page.keyboard.press('Control+Alt+KeyW');
    near((await at('b')).x, 0, 'b 고정'); near((await at('a')).x, -19, 'a 1mm 다가옴'); near((await at('c')).x, 5, 'c 1mm 다가옴');
    assert.equal(await undo(), 1, '한 번 누름 = 되돌리기 한 번');
    await page.keyboard.press('Control+Alt+KeyW'); await page.keyboard.press('Control+Alt+KeyW');
    near((await at('c')).x, 4, 'c는 0에서 멈춤');
    near((await at('a')).x, -17, 'a는 계속 1mm씩');

    // 상하 간격 줄이기
    await seed([{ id: 'p', x: 0, y: 0, w: 4, h: 4 }, { id: 'q', x: 0, y: 10, w: 4, h: 4 }], ['p', 'q']);
    await page.keyboard.press('Control+Alt+KeyH');
    near((await at('p')).y, 0, 'p 고정'); near((await at('q')).y, 9, 'q 1mm 위로');

    // 등간격 ⇧W: 양 끝 고정
    await seed(row, ['a', 'b', 'c']);
    await page.keyboard.press('Shift+KeyW');
    near((await at('a')).x, -20, 'a 고정'); near((await at('c')).x, 6, 'c 고정'); near((await at('b')).x, -7, 'b 가운데로');

    // W 좌우 정렬: 첫째로 고른 것과 같은 높이(가운데)
    await seed([{ id: 'm', x: 0, y: 10, w: 4, h: 4 }, { id: 'n', x: 10, y: 0, w: 4, h: 8 }], ['m', 'n']);
    await page.keyboard.press('KeyW');
    near((await at('m')).y, 10, 'm 고정'); near((await at('n')).y, 8, 'n 가운데 높이를 m에 맞춤');
    await page.keyboard.press('KeyH');
    near((await at('n')).x, 0, 'H: n 가로 가운데를 m에 맞춤');

    // 하나만 골랐으면 아무것도 안 함
    await seed(row, ['a']);
    await page.keyboard.press('Control+Alt+KeyW');
    assert.equal(await undo(), 0, '하나만 고르면 그대로');

    assert.deepEqual(errors, []);
    console.log(engine.name() + ': 캔버스 정렬·등간격·간격 줄이기 단축키 통과');
  } finally { await browser.close(); }
}

(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) await scenario(engine, origin);
}))().catch(error => { console.error(error); process.exitCode = 1; });
