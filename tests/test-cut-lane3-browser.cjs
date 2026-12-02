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

  test(`F039) 캔버스 직선 자르기: 끌기와 두 번 누르기 둘 다, 모양 기억 하나 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        const count = () => run(page, async m => (await import(m)).state.get().objects.filter(o => !o.delayedCut).length, mod('state.js'));
        const delayedCount = () => run(page, async m => (await import(m)).state.get().objects.filter(o => o.delayedCut).length, mod('state.js'));
        await seed(page, mod); await page.locator('#canvas').focus();
        await press(page, 'e');
        await page.locator('#cut-mode-tabs [data-cut-mode=line]').click();
        assert.equal(await page.evaluate(() => localStorage.getItem('5e.cut.shape')), 'line');
        // 끌기: 그림 (0..40 × 0..20)을 x=10에서 세로로 가른다
        await setSel(page, mod, ['img']);
        await drag(page, { x: 10, y: -4 }, { x: 10, y: 24 });
        assert.equal(await count(), 3, '끌어서 그림이 두 조각(+네모) — 3개');
        // 두 번 누르기: x=30
        await seed(page, mod); await page.locator('#canvas').focus(); await press(page, 'e');
        await click(page, { x: 30, y: -4 });
        assert.equal(await count(), 2, '첫 점만으로는 자르지 않는다');
        await click(page, { x: 30, y: 24 });
        assert.equal(await count(), 3, '두 번 누르면 잘린다');
        // 지연 자르기도 같은 모양(직선)을 이어받고, 끌기·두 번 누르기 둘 다
        await press(page, 'Escape'); await press(page, 'ControlOrMeta+e');
        assert.equal(await page.locator('#cut-mode-tabs .is-active').getAttribute('data-cut-mode'), 'line', '모양 기억 하나');
        await drag(page, { x: 5, y: -4 }, { x: 5, y: 24 });
        assert.equal(await delayedCount(), 1, '지연 자르기 끌기');
        await click(page, { x: 20, y: -4 }); await click(page, { x: 20, y: 24 });
        assert.equal(await delayedCount(), 2, '지연 자르기 두 번 누르기');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`F007) 자르기 묶음 Esc 사다리: 그리던 것 취소 → 선택 해제 → 선택 도구로 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        const ready = async (key, shapeId) => {
          await seed(page, mod); await page.locator('#canvas').focus(); await setSel(page, mod, ['img']);
          await press(page, key);
          if (shapeId) await page.locator(`#cut-mode-tabs [data-cut-mode=${shapeId}]`).click();
          await page.locator('#canvas').focus();
        };
        const ladder = async (label, expectTool, expectObjects = 2) => {
          let s = await st(page, mod);
          assert.equal(s.tool, expectTool, `${label}: 그리던 것 취소 뒤에도 도구 유지`);
          assert.deepEqual(s.sel, ['img'], `${label}: 첫 Esc는 선택을 건드리지 않는다`);
          assert.equal(s.n, expectObjects, `${label}: 아무것도 잘리지 않았다`);
          await press(page, 'Escape'); s = await st(page, mod);
          assert.equal(s.tool, expectTool, `${label}: 두 번째 Esc는 선택만 푼다`); assert.deepEqual(s.sel, []);
          await press(page, 'Escape'); s = await st(page, mod);
          assert.equal(s.tool, 'V', `${label}: 세 번째 Esc는 선택 도구로`);
        };
        // 상자: 영역 → 선택 → 도구
        await ready('e', 'box'); await drag(page, { x: 5, y: 3 }, { x: 20, y: 12 }); assert.ok(await hasRegion(page));
        await press(page, 'Escape'); assert.equal(await hasRegion(page), false, '상자: 첫 Esc는 영역만 버린다');
        await ladder('상자', 'CROP');
        // 직선: 첫 점만 누른 채
        await ready('e', 'line'); await click(page, { x: 10, y: -4 }); await press(page, 'Escape'); await ladder('직선', 'CROP');
        // 꺾은선: 점 두 개 찍은 채
        await ready('e', 'polyline'); await click(page, { x: 5, y: -4 }); await click(page, { x: 15, y: 24 }); await press(page, 'Escape'); await ladder('꺾은선', 'CROP');
        // 자유곡선: 끌던 중
        await ready('e', 'freehand');
        { const [a, b] = await w2s(page, [{ x: 10, y: -4 }, { x: 10, y: 24 }]); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await press(page, 'Escape'); await page.mouse.up(); await page.waitForTimeout(100); }
        await ladder('자유곡선', 'CROP');
        // 지연 자르기: 긋던 중
        await ready('ControlOrMeta+e', 'line'); await click(page, { x: 10, y: -4 }); await press(page, 'Escape'); await ladder('지연 자르기', 'DELAYED_CUT');
        // 지우개: 문지르던 중
        await seed(page, mod); await page.locator('#canvas').focus(); await setSel(page, mod, ['img']); await press(page, 'Shift+e');
        assert.equal((await st(page, mod)).tool, 'ERASE');
        { const [a, b] = await w2s(page, [{ x: 5, y: 5 }, { x: 30, y: 5 }]); await page.mouse.move(a.x, a.y); await page.mouse.down(); await page.mouse.move(b.x, b.y, { steps: 5 }); await press(page, 'Escape'); await page.mouse.up(); await page.waitForTimeout(100); }
        await ladder('지우개', 'ERASE');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`F133·F168·F011) 그룹 기록 맞춤, 지연 자르기 선 ⌘Z, 단축키 기준 설정 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        // F133: 그룹 안 그림·도형 위에서 상자 지우기 → 그룹 기록이 실제 조각과 맞는다
        await page.evaluate(() => localStorage.setItem('5e.cut.shape', 'box'));
        await page.reload(); await h.ready(page);
        await seed(page, mod);
        await run(page, async m => (await import(m)).state.update(s => { s.objects.forEach(o => { o.groupId = 'grp'; }); s.groups = [{ id: 'grp', memberIds: s.objects.map(o => o.id) }]; s.selectedIds = []; }), mod('state.js'));
        await page.locator('#canvas').focus(); await press(page, 'e');
        await drag(page, { x: 5, y: 3 }, { x: 20, y: 12 }); await press(page, 'Delete');
        const g = await run(page, async m => { const s = (await import(m)).state.get(); return { ids: s.objects.map(o => o.id), groups: s.groups, gids: s.objects.map(o => o.groupId || null) }; }, mod('state.js'));
        for (const grp of g.groups) for (const id of grp.memberIds) assert.ok(g.ids.includes(id), `그룹 기록이 없는 id(${id})를 가리키지 않는다`);
        const grouped = g.ids.filter((_, i) => g.gids[i] === 'grp');
        assert.deepEqual([...g.groups.find(x => x.id === 'grp').memberIds].sort(), grouped.sort(), '그룹 기록 = 실제 groupId');
        assert.ok(g.gids[g.ids.indexOf('img')] === 'grp', '원래 id를 이은 그림은 그룹에 남는다');

        // F168: 지연 자르기 선을 ⌘Z로 되돌리면 자를 목록·빨간 선도 같이 사라진다
        await seed(page, mod); await page.locator('#canvas').focus();
        await press(page, 'Escape'); await press(page, 'Escape');
        await press(page, 'ControlOrMeta+e');
        await page.locator('#cut-mode-tabs [data-cut-mode=line]').click();
        await click(page, { x: 5, y: -4 }); await click(page, { x: 5, y: 24 });
        const redLines = () => page.evaluate(() => [...document.querySelectorAll('#canvas polyline[stroke="#e0313c"], #canvas polyline[stroke="#8c959f"]')].length);
        assert.equal(await redLines(), 1);
        await page.locator('#canvas').focus(); await press(page, 'ControlOrMeta+z');
        assert.equal(await redLines(), 0, '되돌리면 안내선이 사라진다');
        assert.match(await page.locator('.delayed-cut-action-status').textContent(), /여러 개 그려 두고/, '패널도 빈 상태');
        assert.equal(await page.locator('.delayed-cut-confirm').isDisabled(), true);

        // F011: 단축키 기준을 윈도우로 바꾸면 막대·확정 단추 설명이 Ctrl 기준
        await run(page, async m => (await import(m)).state.update(s => { s.activeTool = 'V'; }), mod('state.js'));
        await page.evaluate(m => import(m).then(x => { x.setShortcutPlatform('windows'); localStorage.setItem('5e.cut.shape', 'box'); }), mod('platform.js'));
        await seed(page, mod); await page.locator('#canvas').focus(); await press(page, 'e');
        await page.locator('#cut-mode-tabs [data-cut-mode=box]').click(); await page.locator('#canvas').focus();
        await drag(page, { x: 5, y: 3 }, { x: 20, y: 12 });
        const titles = await page.evaluate(() => [...document.querySelectorAll('.crop-region-bar button')].map(b => b.title));
        assert.ok(titles.some(t => /복사 \(Ctrl\+C\)/.test(t)), `막대 복사 설명이 Ctrl 기준 ${titles}`);
        assert.ok(!titles.some(t => t.includes('⌘')), '막대에 ⌘가 남지 않는다');
        await page.evaluate(m => import(m).then(x => x.setShortcutPlatform('auto')), mod('platform.js'));
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });

  test(`확정 단추: 오므린 가위 + 연한 벽돌 바탕·벽돌 글자·테두리, ⌘ 누를 때만 키 표시, 세 테마 (${engine})`, { timeout: 180000 }, async () => {
    await h.withServer(async origin => {
      const { browser, page, errors, mod } = await open(engine, origin);
      try {
        await seed(page, mod); await page.locator('#canvas').focus();
        await press(page, 'ControlOrMeta+e');
        await page.locator('#cut-mode-tabs [data-cut-mode=line]').click();
        await click(page, { x: -5, y: 10 }); await click(page, { x: 45, y: 10 });
        const btn = page.locator('.delayed-cut-confirm');
        assert.ok(await btn.isVisible());
        assert.equal(await btn.locator('svg.cut-confirm-icon circle').count(), 2, '손잡이 둘(가위), 벽돌 아님');
        assert.equal(await btn.locator('svg.cut-confirm-icon rect').count(), 0, '벽돌 그림 없음');
        assert.match(await btn.locator('kbd').textContent(), /↩/);
        for (const [mode, brick] of [['white', 'rgb(194, 70, 60)'], ['graphite', 'rgb(208, 106, 95)'], ['navy', 'rgb(208, 106, 95)']]) {
          await page.evaluate(m => { const r = document.documentElement; r.setAttribute('data-theme', m === 'white' ? 'light' : 'dark'); if (m !== 'white') r.setAttribute('data-palette', m === 'navy' ? 'classic' : 'graphite'); }, mode);
          await page.waitForTimeout(150);
          const c = await btn.evaluate(el => { const cs = getComputedStyle(el); return { color: cs.color, border: cs.borderTopColor, bg: cs.backgroundColor, icon: getComputedStyle(el.querySelector('svg')).color }; });
          assert.equal(c.color, brick, `${mode} 글자 = 벽돌`); assert.equal(c.border, brick, `${mode} 테두리 = 벽돌`); assert.equal(c.icon, brick);
          assert.notEqual(c.bg, 'rgba(0, 0, 0, 0)');
          if (OUT) await page.locator('#panel-right').screenshot({ path: `${OUT}/confirm-${mode}-${engine}.png` }).catch(() => {});
        }
        // ⌘를 누를 때만 키 표시(평소 숨김)
        const shown = () => btn.locator('kbd').evaluate(k => getComputedStyle(k).display !== 'none');
        await page.evaluate(() => document.documentElement.removeAttribute('data-show-shortcuts'));
        assert.equal(await shown(), false, '평소에는 키 표시 없음');
        await page.evaluate(() => document.documentElement.setAttribute('data-show-shortcuts', ''));
        assert.equal(await shown(), true, '켜지면 보임');
        assert.deepEqual(errors, []);
      } finally { await browser.close(); }
    });
  });
}
