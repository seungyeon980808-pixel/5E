// 12-03: 묶음 전체를 고르면 선택 테두리가 초록(#2f9e44), 그냥 여러 개는 파랑.
// 묶음 크기를 50%로 줄이면 지시선 라벨 글자(labelSize)·대상 점도 같이 줄되 2.6mm 아래로는 안 내려간다.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

const PNG1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const GREEN = '#2f9e44', BLUE = '#0969da';

async function scenario(engine, origin) {
  const browser = await engine.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 950 } });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await h.navigate(page, new URL('/?mode=pro&mobile=0&exam=0', origin).href); await h.ready(page);
    const { stateUrl } = h.runtime(page);
    const field = label => page.locator('.insp-section-geometry .insp-row').filter({
      has: page.locator('label.insp-field-label', { hasText: new RegExp('^' + label + '$') }),
    }).locator('input');
    const read = async () => (await h.drawing(page, stateUrl)).objects;
    const byId = (objects, id) => objects.find(o => o.id === id);
    const near = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, message + ': ' + a + ' != ' + b);
    const select = async ids => {
      await page.evaluate(async ({ stateUrl, ids }) => {
        const { state } = await import(stateUrl); state.update(s => { s.selectedIds = ids; });
      }, { stateUrl, ids });
      await page.waitForTimeout(80);
    };
    const frames = async () => page.evaluate(() => ({
      outer: Array.from(document.querySelectorAll('#canvas [data-selection-frame="multi-outer"]')).map(el => el.getAttribute('stroke')),
      members: Array.from(document.querySelectorAll('#canvas [data-selection-frame="multi-member"]')).map(el => ({
        stroke: el.getAttribute('stroke'), dash: el.getAttribute('stroke-dasharray') })),
    }));

    await page.evaluate(async ({ stateUrl, PNG1 }) => {
      const { state } = await import(stateUrl); const layerId = state.get().activeLayerId;
      const lab = (id, labelSize, extra = {}) => ({ id, type: 'labeler', text: id, contentMode: 'plain', labelSize,
        p1: { x: 0, y: 0 }, p2: { x: 20, y: -10 }, strokeWidth: 0.2, strokeLevel: 0, layerId, groupId: 'g1', ...extra });
      state.update(s => {
        s.objects = [
          { id: 'img', type: 'image', src: PNG1, x: -20, y: -15, w: 40, h: 30, rotation: 0, layerId, groupId: 'g1' },
          lab('lab-big', 8, { targetMarker: 'dot', targetDotDiameter: 1.2 }),
          lab('lab-mid', 3, { p1: { x: -10, y: 5 }, p2: { x: -25, y: 12 } }),
          lab('lab-small', 2, { p1: { x: 10, y: 5 }, p2: { x: 25, y: 14 } }),
          { id: 'loose', type: 'rect', x: 40, y: 20, w: 10, h: 10, rotation: 0, strokeWidth: 0.3, strokeLevel: 0, layerId },
        ];
        s.groups = [{ id: 'g1', memberIds: ['img', 'lab-big', 'lab-mid', 'lab-small'] }];
        s.selectedIds = []; s.undoStack = []; s.redoStack = [];
      });
    }, { stateUrl, PNG1 });

    // 묶음 전체 → 초록 바깥 상자 + 초록 점선 구성원
    await select(['img', 'lab-big', 'lab-mid', 'lab-small']);
    let f = await frames();
    assert.deepEqual(f.outer, [GREEN], 'whole group outer box is green');
    assert.ok(f.members.length >= 4 && f.members.every(m => m.stroke === GREEN && m.dash), 'whole group members are green dashed');
    // 그냥 여러 개(묶음 밖 객체 섞임) → 파랑
    await select(['img', 'loose']);
    f = await frames();
    assert.deepEqual(f.outer, [BLUE], 'plain multi-select outer box stays blue');
    assert.ok(f.members.every(m => m.stroke === BLUE), 'plain multi-select members stay blue');
    // 묶음 일부만 → 파랑
    await select(['img', 'lab-big']);
    f = await frames();
    assert.deepEqual(f.outer, [BLUE], 'partial group selection stays blue');

    // 묶음 전체를 50%로 → labelSize 절반(2.6mm 최소, 원래 더 작으면 그대로)
    await select(['img', 'lab-big', 'lab-mid', 'lab-small']);
    const original = await read();
    const width = Number(await field('W').inputValue());
    await field('W').fill(String(width * 0.5)); await field('W').press('Enter');
    const resized = await read();
    near(byId(resized, 'img').w, 20, 'image width halves');
    near(byId(resized, 'lab-big').labelSize, 4, 'big label halves');
    near(byId(resized, 'lab-big').targetDotDiameter, 0.6, 'target dot halves');
    near(byId(resized, 'lab-mid').labelSize, 2.6, 'mid label clamps at 2.6mm');
    near(byId(resized, 'lab-small').labelSize, 2, 'already-small label is not enlarged');
    near(byId(resized, 'lab-big').strokeWidth, 0.2, 'leader stroke width unchanged (same as text)');
    await page.keyboard.press('Meta+z');
    assert.deepEqual(await read(), original, 'undo restores label sizes');
    assert.deepEqual(errors, []);
    console.log(engine.name() + ': group selection color and labeler resize passed');
  } finally { await browser.close(); }
}
(async () => h.withServer(async origin => {
  for (const engine of [chromium, webkit].filter(e => !process.env.BROWSER_ENGINE || e.name() === process.env.BROWSER_ENGINE)) await scenario(engine, origin);
}))().catch(error => { console.error(error); process.exitCode = 1; });
