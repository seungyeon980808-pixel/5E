// 1.7.3 대조 검수(12-03) 1번: 캔버스 일반 도구(선택·도형·선·꺾은선·텍스트 등)의 Esc 「한 겹씩 벗기기」.
// ① 그리던 것 취소 → ② 선택 해제 → ③ 선택 도구로(js/escape-layers.js escapeLadder). 창·메뉴가 열려 있으면 그쪽이 먼저, 입력 칸의 Esc는 그 칸 몫.
const test = require('node:test'), assert = require('node:assert/strict');
const playwright = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const h = require('./helpers/rhwp-exam.cjs');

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
    state.update(s => {
      const L = s.layers[0].id;
      s.objects = [
        { id: 'r1', type: 'rect', x: 0, y: 0, w: 20, h: 15, strokeWidth: .3, strokeLevel: 0, fillLevel: 255, layerId: L },
        { id: 'r2', type: 'rect', x: 40, y: 0, w: 20, h: 15, strokeWidth: .3, strokeLevel: 0, fillLevel: 255, layerId: L },
      ];
      s.selectedIds = []; s.groups = []; s.undoStack = []; s.redoStack = []; s.activeTool = 'V'; s.draft = null; s.viewBox = { x: -10, y: -10, w: 110, h: 75 };
    });
  }, mod('state.js'));
}
const st = (page, mod) => run(page, async m => { const s = (await import(m)).state.get(); return { tool: s.activeTool, sel: s.selectedIds.slice(), n: s.objects.length, draft: !!s.draft }; }, mod('state.js'));
const setSel = (page, mod, ids) => run(page, async ([m, ids]) => { (await import(m)).state.update(s => { s.selectedIds = ids; }); }, [mod('state.js'), ids]);
const w2s = (page, pts) => page.evaluate(ps => { const m = document.querySelector('#canvas').getScreenCTM(); return ps.map(p => { const q = new DOMPoint(p.x, p.y).matrixTransform(m); return { x: q.x, y: q.y }; }); }, pts);
const press = async (page, k) => { await page.keyboard.press(k); await page.waitForTimeout(120); };

for (const engine of ['chromium', 'webkit']) {
  test(`캔버스 Esc 한 겹씩: 선택 해제 → 도구 끝내기, 그리는 중 취소 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        // 선택 도구에서 둘 고르고 Esc → 선택 해제(도구 그대로)
        await seed(page, mod); await page.locator('#canvas').focus(); await setSel(page, mod, ['r1', 'r2']);
        await press(page, 'Escape');
        let s = await st(page, mod);
        assert.deepEqual(s.sel, [], '선택 도구 + 고른 것 → Esc 한 번에 선택 해제');
        assert.equal(s.tool, 'V');
        // body에 초점이 있어도 같다
        await setSel(page, mod, ['r1']); await page.evaluate(() => document.activeElement?.blur?.());
        await press(page, 'Escape');
        assert.deepEqual((await st(page, mod)).sel, [], 'body 초점에서도 선택 해제');

        // 사각형 도구 + 고른 것: Esc 1 = 선택 해제, Esc 2 = 선택 도구로
        await page.locator('#canvas').focus(); await press(page, 's'); await setSel(page, mod, ['r1']);
        assert.equal((await st(page, mod)).tool, 'RECT');
        await press(page, 'Escape');
        s = await st(page, mod); assert.deepEqual(s.sel, []); assert.equal(s.tool, 'RECT', '한 번에 두 겹을 벗기지 않는다');
        await press(page, 'Escape');
        assert.equal((await st(page, mod)).tool, 'V', '사각형 도구 + Esc → 선택 도구');

        // 사각형을 끄는 중 Esc → 취소(손을 떼도 그려지지 않음), 도구는 그대로
        await press(page, 's');
        const [a, b] = await w2s(page, [{ x: 10, y: 30 }, { x: 40, y: 50 }]);
        await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 });
        assert.equal((await st(page, mod)).draft, true, '끄는 동안 미리보기');
        await press(page, 'Escape');
        await page.mouse.move(b.x + 5, b.y + 5); await page.mouse.up(); await page.waitForTimeout(120);
        s = await st(page, mod);
        assert.equal(s.n, 2, '그리던 사각형은 버려진다'); assert.equal(s.draft, false); assert.equal(s.tool, 'RECT', '취소는 한 겹만');

        // 꺾은선: 점을 찍는 중 Esc → 취소, 다시 Esc → 선택 도구
        await press(page, 'p');
        const [c, d] = await w2s(page, [{ x: 0, y: 30 }, { x: 30, y: 40 }]);
        await page.mouse.click(c.x, c.y); await page.waitForTimeout(80); await page.mouse.click(d.x, d.y); await page.waitForTimeout(80);
        await press(page, 'Escape');
        s = await st(page, mod); assert.equal(s.n, 2); assert.equal(s.draft, false); assert.equal(s.tool, 'P');
        await press(page, 'Escape');
        assert.equal((await st(page, mod)).tool, 'V');

        // 직선·텍스트 도구도 Esc → 선택 도구
        for (const key of ['l', 't', 'o', 'n']) {
          await page.locator('#canvas').focus(); await press(page, key);
          assert.notEqual((await st(page, mod)).tool, 'V', `${key} 도구가 켜진다`);
          await press(page, 'Escape');
          assert.equal((await st(page, mod)).tool, 'V', `${key} 도구 + Esc → 선택 도구`);
        }

        // 입력 칸에서 글을 쓰는 중 Esc는 그 칸 몫 — 선택이 풀리지 않는다
        await setSel(page, mod, ['r1']);
        const field = page.locator('#panel-right input[type=number]:visible, #panel-right input[type=text]:visible').first();
        assert.ok(await field.count(), '속성 칸에 입력 칸이 있다'); {
          await field.focus(); await press(page, 'Escape');
          assert.deepEqual((await st(page, mod)).sel, ['r1'], '입력 칸의 Esc는 선택을 풀지 않는다');
        }

        // 단축키 목록 창이 열려 있으면 창이 먼저 닫히고 선택은 남는다
        await page.locator('#canvas').focus(); await setSel(page, mod, ['r1']);
        const opened = await page.evaluate(() => { const b = document.querySelector('#open-shortcuts'); if (b) { b.click(); return true; } return false; });
        assert.ok(opened, '단축키 목록 열기 단추'); {
          await page.waitForTimeout(200);
          await press(page, 'Escape');
          assert.deepEqual((await st(page, mod)).sel, ['r1'], '창이 먼저 닫힌다(선택은 그대로)');
        }
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
