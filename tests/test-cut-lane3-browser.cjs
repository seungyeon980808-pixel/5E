// 1.7.3 밤샘 구현 「cut」 갈래: ⌘X 상자 안만(F006), 상자 없으면 Delete·⌘X 무동작, 자르기 묶음 Esc 사다리(F007), 직선 자르기 끌기·두 번 누르기(F039),
// 자르기 확정 단추 모양(오므린 가위·벽돌 색).
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');
const OUT = process.env.CUT_LANE_OUT || null;

async function open(engine, origin) {
  const browser = await playwright[engine].launch();
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await h.navigate(page, `${origin}/?mode=pro&mobile=0&exam=0`); await h.ready(page);
  const rt = h.runtime(page);
  const mod = name => new URL(`${rt.moduleBase}${name}${rt.moduleQuery}`, origin).href;
  return { browser, page, errors, mod };
}
const run = (page, fn, arg) => page.evaluate(([src, arg]) => (new Function('arg', `return (${src})(arg)`))(arg), [fn.toString(), arg]);
async function seed(page, mod) {
  await run(page, async m => {
    const { state } = await import(m);
    const c = document.createElement('canvas'); c.width = 400; c.height = 200; const ctx = c.getContext('2d'); ctx.fillStyle = '#111'; ctx.fillRect(0, 0, 400, 200);
    state.update(s => {
      const L = s.layers[0].id;
      s.objects = [
        { id: 'img', type: 'image', src: c.toDataURL(), x: 0, y: 0, w: 40, h: 20, rotation: 0, opacity: 1, layerId: L, mode: 'edit', exportable: true },
        { id: 'r1', type: 'rect', x: 50, y: 0, w: 20, h: 15, strokeWidth: .3, strokeLevel: 0, fillLevel: 255, layerId: L },
      ];
      s.selectedIds = []; s.groups = []; s.undoStack = []; s.redoStack = []; s.activeTool = 'V'; s.viewBox = { x: -10, y: -10, w: 110, h: 75 };
    });
  }, mod('state.js'));
}
const st = (page, mod) => run(page, async m => { const s = (await import(m)).state.get(); return { tool: s.activeTool, sel: s.selectedIds.slice(), ids: s.objects.map(o => o.id), n: s.objects.length, draft: !!s.draft }; }, mod('state.js'));
const setSel = (page, mod, ids) => run(page, async ([m, ids]) => { (await import(m)).state.update(s => { s.selectedIds = ids; }); }, [mod('state.js'), ids]);
const w2s = (page, pts) => page.evaluate(ps => { const m = document.querySelector('#canvas').getScreenCTM(); return ps.map(p => { const q = new DOMPoint(p.x, p.y).matrixTransform(m); return { x: q.x, y: q.y }; }); }, pts);
async function drag(page, a, b) {
  const [s, e] = await w2s(page, [a, b]);
  await page.mouse.move(s.x, s.y); await page.mouse.down(); await page.mouse.move((s.x + e.x) / 2, (s.y + e.y) / 2, { steps: 4 }); await page.mouse.move(e.x, e.y, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150);
}
async function click(page, a) { const [s] = await w2s(page, [a]); await page.mouse.click(s.x, s.y); await page.waitForTimeout(120); }
const press = async (page, k) => { await page.keyboard.press(k); await page.waitForTimeout(150); };
const hasRegion = page => page.evaluate(() => !!document.querySelector('.crop-region.has-region'));
const shot = async (page, name) => { if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` }); };

for (const engine of ['chromium', 'webkit']) {
  test(`⌘X: 상자를 잡은 채면 상자 안만 잘라낸다, 상자가 없으면 Delete·⌘X 무동작 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await page.evaluate(() => localStorage.setItem('5e.cut.mode.crop', 'box'));
        await page.reload(); await h.ready(page);
        await seed(page, mod); await page.locator('#canvas').focus(); await setSel(page, mod, ['img']); await press(page, 'e');
        await drag(page, { x: 5, y: 3 }, { x: 20, y: 12 });
        assert.ok(await hasRegion(page), '상자가 생긴다');
        await press(page, 'ControlOrMeta+x');
        const after = await st(page, mod);
        assert.ok(after.ids.includes('img'), '그림 전체가 잘려 나가지 않고 남는다(나머지)');
        assert.ok(after.ids.some(id => id.includes('cutout')), '잘라낸 조각이 생긴다');
        // 상자 없음: Delete·⌘X 무동작(그림 전체가 지워지거나 잘리지 않는다)
        await seed(page, mod); await page.locator('#canvas').focus(); await setSel(page, mod, ['img']); await press(page, 'e');
        assert.equal(await hasRegion(page), false);
        await press(page, 'Delete'); await press(page, 'Backspace'); await press(page, 'ControlOrMeta+x');
        const none = await st(page, mod);
        assert.deepEqual(none.ids, ['img', 'r1'], '상자가 없으면 아무 일도 없다');
        assert.equal(none.tool, 'CROP');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
